"""Verbindungs-Sitzung: Adapter öffnen, Werte zyklisch abfragen, aufzeichnen."""

import csv
import json
import threading
import time
from datetime import datetime
from pathlib import Path

from .elm327 import BAUDRATES, Elm327, ElmError
from .obd import Obd
from .performance import compute_power
from .pids import PIDS, TEXT_PIDS
from .simulator import PROFILES, SimulatedAdapter

SIM_PREFIX = "SIM:"


def list_ports() -> list:
    ports = []
    try:
        from serial.tools import list_ports as lp

        for p in lp.comports():
            desc = f"{p.description or ''} {p.manufacturer or ''}".strip()
            likely = any(k in desc.lower() for k in (
                "ftdi", "usb serial", "usb-serial", "ch340", "ch34", "cp210", "obd",
                "vlinker", "elm", "scantool", "uart", "pl2303"))
            if (p.hwid or "n/a") == "n/a":
                continue  # interne Anschlüsse ohne Gerät
            if p.device.startswith("/dev/tty.") or "bluetooth-incoming" in p.device.lower():
                continue  # am Mac nur die cu.*-Variante verwenden
            ports.append({"id": p.device, "label": f"{p.device} · {desc or 'serieller Anschluss'}",
                          "likely": likely})
    except ImportError:
        pass
    ports.sort(key=lambda x: not x["likely"])
    for key, prof in PROFILES.items():
        ports.append({"id": SIM_PREFIX + key, "label": prof["label"], "likely": False})
    return ports


def _open_serial(device: str, baud: int):
    import serial

    return serial.Serial(device, baudrate=baud, timeout=0.05, write_timeout=1)


class Session:
    def __init__(self, log_dir: Path):
        self.log_dir = log_dir
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.elm = None
        self.obd = None
        self.status = "getrennt"
        self.error = ""
        self.port_id = ""
        self.values = {}
        self.history = {}  # pid -> [(t, wert)] der letzten 120 s
        self.voltage = None
        self.rate = 0.0
        self.thread = None
        self.running = False
        self.paused = threading.Event()
        self.idle = threading.Event()
        self.log_file = None
        self.log_writer = None
        self.log_name = None
        self.log_start = 0.0
        self.log_rows = 0
        self.watch = []  # vom Nutzer gewählte PIDs, leer = alle
        self.perf_dir = log_dir.parent / "Messungen"
        self.perf_dir.mkdir(parents=True, exist_ok=True)
        self.perf = {"state": "aus", "msg": ""}

    # -- Verbinden -------------------------------------------------------
    def connect(self, port_id: str, baud: int = 0) -> None:
        self.disconnect()
        self.status, self.error, self.port_id = "verbinde", "", port_id
        try:
            if port_id.startswith(SIM_PREFIX):
                elm = Elm327(SimulatedAdapter(port_id[len(SIM_PREFIX):]))
                elm.initialize()
            else:
                elm = self._connect_serial(port_id, baud)
            obd = Obd(elm)
            obd.discover()
        except Exception as exc:  # noqa: BLE001 - Meldung an die Oberfläche
            self.status, self.error = "fehler", str(exc)
            raise
        self.elm, self.obd = elm, obd
        self.values, self.history = {}, {}
        self.status = "verbunden"
        self.running = True
        self.thread = threading.Thread(target=self._poll_loop, daemon=True)
        self.thread.start()

    def _connect_serial(self, device: str, baud: int) -> Elm327:
        last = None
        for rate in ([baud] if baud else BAUDRATES):
            port = None
            try:
                port = _open_serial(device, rate)
                elm = Elm327(port)
                elm.initialize()
                return elm
            except ElmError as exc:
                last = exc
                if port:
                    port.close()
                if "Fahrzeug" in str(exc):
                    raise  # Adapter antwortet, aber das Auto nicht
            except Exception as exc:  # noqa: BLE001
                last = exc
                if port:
                    port.close()
                if "Permission" in str(exc) or "Zugriff" in str(exc) or "busy" in str(exc).lower():
                    raise ElmError(f"Anschluss belegt oder kein Zugriff: {exc}") from exc
        raise ElmError(f"Adapter antwortet nicht ({last})")

    def disconnect(self) -> None:
        self.running = False
        if self.thread and self.thread.is_alive():
            self.thread.join(timeout=3)
        self.stop_log()
        if self.elm:
            self.elm.close()
        self.elm = self.obd = self.thread = None
        self.status = "getrennt"

    # -- Exklusiver Zugriff für Fehlerspeicher usw. ----------------------
    def exclusive(self, fn):
        if not self.obd:
            raise ElmError("Nicht verbunden")
        self.paused.set()
        self.idle.wait(timeout=5)
        try:
            return fn(self.obd)
        finally:
            self.paused.clear()

    # -- Abfrageschleife ------------------------------------------------
    PERF_PIDS = ("0C", "0D", "11", "49", "04", "0F", "33", "0B")

    def _live_pids(self) -> list:
        pids = [p for p in self.obd.supported if p in PIDS]
        if self.perf["state"] in ("bereit", "misst"):
            return [p for p in self.PERF_PIDS if p in pids]
        if self.watch:
            pids = [p for p in pids if p in self.watch]
        return pids

    def _poll_loop(self) -> None:
        cycle = 0
        failures = 0
        stamps = []
        while self.running:
            if self.paused.is_set():
                self.idle.set()
                time.sleep(0.05)
                continue
            self.idle.clear()
            pids = self._live_pids()
            fast = [p for p in pids if PIDS[p].fast]
            slow = [p for p in pids if not PIDS[p].fast]
            # Schnelle Werte jede Runde, langsame reihum (je Runde zwei)
            batch = fast + [slow[(cycle * 2 + i) % len(slow)] for i in range(min(2, len(slow)))]
            perf = self.perf["state"] in ("bereit", "misst")
            if cycle == 0:
                batch = pids
            elif perf and not self.obd.multi_pid and "0C" in pids:
                # Messfahrt: jede zweite Abfrage ist die Drehzahl, Rest reihum
                rest = [p for p in pids if p != "0C"]
                batch = []
                for p in rest:
                    batch += ["0C", p]
            elif perf:
                batch = pids
            elif not self.obd.multi_pid and "0C" in batch and len(batch) > 4:
                # K-Line ist langsam: Drehzahl zwischendurch öfter lesen, damit sie flüssig läuft
                rest = [p for p in batch if p != "0C"]
                batch = []
                for i in range(0, len(rest), 3):
                    batch += ["0C"] + rest[i : i + 3]
            try:
                results = self._read_batch(batch)
                failures = 0
            except ElmError as exc:
                failures += 1
                results = {}
                if failures >= 8:
                    self.status, self.error = "fehler", f"Verbindung verloren: {exc}"
                    self.running = False
                    break
            now = time.time()
            if self.obd.multi_pid:
                self._store(results, now)  # bei K-Line schon beim Lesen gespeichert
            if cycle % 10 == 0:
                with self.elm.lock:
                    self.voltage = self.elm.battery_voltage()
            stamps.append(time.monotonic())
            stamps = stamps[-20:]
            if len(stamps) > 1:
                n = len(batch) if results else 0
                self.rate = round(n / max(1e-3, (stamps[-1] - stamps[-2])), 1)
            self._write_log_row(now)
            cycle += 1
        self.idle.set()

    def _store(self, results: dict, now: float) -> None:
        for code, value in results.items():
            self.values[code] = value
            if self.perf["state"] in ("bereit", "misst"):
                self._perf_feed(code, value, now)
            if code not in TEXT_PIDS and isinstance(value, (int, float)):
                h = self.history.setdefault(code, [])
                h.append((now, value))
                while h and h[0][0] < now - 120:
                    h.pop(0)

    def _read_batch(self, batch: list) -> dict:
        results = {}
        if self.obd.multi_pid:
            numeric = [p for p in batch if p not in TEXT_PIDS]
            for i in range(0, len(numeric), 6):
                results.update(self.obd.read_many(numeric[i : i + 6]))
            batch = [p for p in batch if p in TEXT_PIDS]
        errors = 0
        for code in batch:
            if not self.running or self.paused.is_set():
                break
            try:
                results[code] = self.obd.read(code)
                if not self.obd.multi_pid:
                    self._store({code: results[code]}, time.time())  # genauer Zeitstempel
            except ElmError:
                errors += 1
        if batch and errors == len(batch) and not results:
            raise ElmError("keine Antwort")
        return results

    # -- Leistungsmessung -------------------------------------------------
    def perf_arm(self, vehicle: dict) -> None:
        if not self.obd:
            raise ElmError("Nicht verbunden")
        if "0C" not in self.obd.supported or "0D" not in self.obd.supported:
            raise ElmError("Das Fahrzeug liefert Drehzahl oder Geschwindigkeit nicht. Messung nicht möglich.")
        self.perf = {"state": "bereit", "msg": "Bereit. Gang einlegen und Vollgas geben, die Messung startet automatisch.",
                     "vehicle": vehicle, "rpm": [], "speed": [], "result": None}

    def _perf_public(self) -> dict:
        p = self.perf  # Referenz festhalten, der Messthread tauscht das Objekt aus
        out = {k: v for k, v in p.items() if k in ("state", "msg", "result")}
        if p.get("state") == "misst":
            out["points"] = len(p.get("rpm", []))
            out["seconds"] = round(time.time() - p.get("started", time.time()), 1)
            out["max_rpm"] = p.get("max_rpm")
        return out

    def perf_cancel(self) -> None:
        self.perf = {"state": "aus", "msg": "Messung abgebrochen."}

    def _throttle_full(self) -> bool:
        v = self.values
        if isinstance(v.get("11"), (int, float)) and v["11"] >= 60:
            return True
        if isinstance(v.get("49"), (int, float)) and v["49"] >= 60:
            return True
        if "11" not in v and "49" not in v and isinstance(v.get("04"), (int, float)):
            return v["04"] >= 75
        return False

    def _perf_feed(self, code: str, value, now: float) -> None:
        p = self.perf
        if code == "0D" and p["state"] == "misst":
            p["speed"].append((now, value))
            return
        if code != "0C":
            return
        full = self._throttle_full()
        if p["state"] == "bereit":
            if full and value >= 1100:
                p.update(state="misst", msg="Messung läuft … Vollgas halten bis kurz vor den Begrenzer.",
                         rpm=[(now, value)], speed=[], started=now, max_rpm=value, low_since=None)
                if isinstance(self.values.get("0D"), (int, float)):
                    p["speed"].append((now, self.values["0D"]))
            return
        # misst
        p["rpm"].append((now, value))
        p["max_rpm"] = max(p["max_rpm"], value)
        if not full:
            p["low_since"] = p["low_since"] or now
        else:
            p["low_since"] = None
        ended = (p["low_since"] and now - p["low_since"] > 0.6) or value < p["max_rpm"] - 300 \
            or now - p["started"] > 45
        if ended:
            threading.Thread(target=self._perf_finish, daemon=True).start()
            p["state"] = "berechne"
            p["msg"] = "Berechne Leistung …"

    def _perf_finish(self) -> None:
        p = self.perf
        rpm = p["rpm"]
        top = max(range(len(rpm)), key=lambda i: rpm[i][1])
        rpm = rpm[: top + 1]  # nur bis zur Höchstdrehzahl
        capture = {"rpm": rpm, "speed": [s for s in p["speed"] if s[0] <= rpm[-1][0] + 0.5],
                   "iat": self.values.get("0F") if isinstance(self.values.get("0F"), (int, float)) else None,
                   "baro": self.values.get("33") if isinstance(self.values.get("33"), (int, float)) else None}
        try:
            result = compute_power(capture, p.get("vehicle") or {})
        except ValueError as exc:
            self.perf = {"state": "fehler", "msg": str(exc)}
            return
        name = datetime.now().strftime("%Y-%m-%d_%H-%M-%S") + ".json"
        result["name"] = name
        result["created"] = datetime.now().strftime("%d.%m.%Y %H:%M")
        result["max_map"] = max((v for t, v in self.history.get("0B", []) if t >= rpm[0][0]), default=None)
        with open(self.perf_dir / name, "w", encoding="utf-8") as f:
            json.dump({**result, "capture": capture}, f, ensure_ascii=False)
        self.perf = {"state": "fertig", "msg": f"Gemessen: {str(result['peak_ps']).replace('.', ',')} PS bei {result['peak_ps_rpm']} 1/min.",
                     "result": result}

    # -- Aufzeichnung ---------------------------------------------------
    def start_log(self, label: str = "") -> str:
        if not self.obd:
            raise ElmError("Nicht verbunden")
        self.stop_log()
        safe = "".join(c for c in label if c.isalnum() or c in "-_ ").strip().replace(" ", "_")
        name = datetime.now().strftime("%Y-%m-%d_%H-%M-%S") + (f"_{safe}" if safe else "") + ".csv"
        self.log_file = open(self.log_dir / name, "w", newline="", encoding="utf-8")
        self.log_cols = [p for p in self._live_pids() if p not in TEXT_PIDS]
        self.log_writer = csv.writer(self.log_file, delimiter=";")
        self.log_writer.writerow(["zeit_s", "uhrzeit"] + self.log_cols + ["batterie_v"])
        self.log_writer.writerow(["", ""] + [f"{PIDS[p].name} [{PIDS[p].unit}]" for p in self.log_cols] + ["Batteriespannung [V]"])
        self.log_name, self.log_start, self.log_rows = name, time.time(), 0
        return name

    def _write_log_row(self, now: float) -> None:
        if not self.log_writer:
            return
        row = [f"{now - self.log_start:.2f}", datetime.fromtimestamp(now).strftime("%H:%M:%S")]
        row += [self.values.get(p, "") for p in self.log_cols]
        row.append(self.voltage if self.voltage is not None else "")
        self.log_writer.writerow(row)
        self.log_rows += 1
        if self.log_rows % 20 == 0:
            self.log_file.flush()

    def stop_log(self):
        name = self.log_name
        if self.log_file:
            self.log_file.close()
        self.log_file = self.log_writer = self.log_name = None
        return name

    # -- Zustand für die Oberfläche --------------------------------------
    def snapshot(self, since: float = 0) -> dict:
        info = {}
        if self.obd:
            info = {
                "adapter": self.elm.version,
                "protocol": self.elm.protocol_name(),
                "vin": self.obd.vin,
                "fast_mode": self.obd.multi_pid or self.elm.response_hint,
                "supported": [
                    {"code": p, "name": PIDS[p].name, "unit": PIDS[p].unit,
                     "lo": PIDS[p].lo, "hi": PIDS[p].hi, "group": PIDS[p].group,
                     "text": p in TEXT_PIDS}
                    for p in self.obd.supported if p in PIDS
                ],
            }
        hist = {}
        if since:
            for code, items in list(self.history.items()):
                hist[code] = [[round(t, 2), v] for t, v in list(items) if t > since]
        return {
            "status": self.status,
            "error": self.error,
            "port": self.port_id,
            "info": info,
            "values": dict(self.values),
            "history": hist,
            "voltage": self.voltage,
            "rate": self.rate,
            "now": time.time(),
            "perf": self._perf_public(),
            "log": {"name": self.log_name, "rows": self.log_rows,
                    "seconds": round(time.time() - self.log_start) if self.log_name else 0},
        }

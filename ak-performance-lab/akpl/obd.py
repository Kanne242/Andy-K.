"""OBD-II-Dienste: Messwerte, Fehlerspeicher, Bereitschaftstests, Fahrzeugdaten."""

from .dtc import describe, parse_dtc_bytes
from .elm327 import Elm327, ElmError, NoData, is_can
from .pids import PIDS, decode, supported_from_bitmask

MONITORS_SPARK = [
    "Katalysator", "Katalysator-Heizung", "Tankentlüftung", "Sekundärluft",
    "Klimaanlage (Kältemittel)", "Lambdasonden", "Lambdasonden-Heizung", "Abgasrückführung",
]
MONITORS_DIESEL = [
    "NMHC-Katalysator", "NOx-Nachbehandlung", None, "Ladedruck",
    None, "Abgassensor", "Partikelfilter", "Abgasrückführung",
]


class Obd:
    def __init__(self, elm: Elm327):
        self.elm = elm
        self.supported = []
        self.vin = None
        self.multi_pid = False

    @property
    def can(self) -> bool:
        return is_can(self.elm.protocol)

    def _first_payload(self, mode: str, pid: str, expect: int = 1):
        result = self.elm.query(mode, pid, expect=expect)
        for messages in result.values():
            for msg in messages:
                if len(msg) >= 2 and msg[0] == int(mode, 16) + 0x40 and f"{msg[1]:02X}" == pid:
                    return msg[2:]
        raise NoData(mode + pid)

    # -- Erkennung ------------------------------------------------------
    def discover(self) -> None:
        supported = []
        base = 0
        while base <= 0xC0:
            try:
                data = self._first_payload("01", f"{base:02X}")
            except ElmError:
                break
            if len(data) < 4:
                break
            chunk = supported_from_bitmask(base, data)
            supported.extend(chunk)
            if f"{base + 0x20:02X}" not in chunk:
                break
            base += 0x20
        self.supported = [p for p in supported if p in PIDS or p == "01"]

        if self.can:
            try:
                fast = [p for p in ("0C", "0D") if p in self.supported]
                if len(fast) == 2:
                    values = self.read_many(fast)
                    self.multi_pid = len(values) == 2
            except ElmError:
                self.multi_pid = False
        try:
            self.vin = self.read_vin()
        except ElmError:
            self.vin = None

    # -- Messwerte ------------------------------------------------------
    def read(self, code: str):
        return decode(code, self._first_payload("01", code))

    def read_many(self, codes: list) -> dict:
        """Mehrere PIDs in einer Anfrage (nur CAN, max. 6). Deutlich schneller."""
        result = self.elm.query("01", "".join(codes), expect=1)
        values = {}
        for messages in result.values():
            for msg in messages:
                if not msg or msg[0] != 0x41:
                    continue
                i = 1
                while i < len(msg):
                    code = f"{msg[i]:02X}"
                    pid = PIDS.get(code)
                    if pid is None or i + 1 + pid.size > len(msg):
                        break
                    values[code] = pid.decode(msg[i + 1 : i + 1 + pid.size])
                    i += 1 + pid.size
        return values

    # -- Fehlerspeicher -------------------------------------------------
    def _read_dtcs(self, mode: str) -> list:
        try:
            result = self.elm.query(mode, expect=0, timeout=6.0)
        except NoData:
            return []
        codes = []
        answer = int(mode, 16) + 0x40
        for ecu, messages in result.items():
            for msg in messages:
                if not msg or msg[0] != answer:
                    continue
                payload = msg[1:]
                if self.can and payload:
                    payload = payload[1:]  # erstes Byte = Anzahl Codes
                for code in parse_dtc_bytes(payload):
                    if code not in [c["code"] for c in codes]:
                        info = describe(code)
                        info["ecu"] = ecu
                        codes.append(info)
        return codes

    def read_dtcs(self) -> dict:
        status = self.readiness()
        return {
            "stored": self._read_dtcs("03"),
            "pending": self._read_dtcs("07"),
            "permanent": self._read_dtcs("0A") if self.can else [],
            "mil": status.get("mil") if status else None,
        }

    def clear_dtcs(self) -> bool:
        lines = self.elm.send("04", timeout=8.0)
        return any("44" in line.replace(" ", "")[:8] for line in lines)

    # -- Bereitschaft (AU / Abgasuntersuchung) --------------------------
    def readiness(self) -> dict:
        try:
            d = self._first_payload("01", "01")
        except ElmError:
            return {}
        if len(d) < 4:
            return {}
        a, b, c, dd = d[0], d[1], d[2], d[3]
        diesel = bool(b & 0x08)
        monitors = []

        def add(name, available, incomplete):
            if available:
                monitors.append({"name": name, "ready": not incomplete})

        add("Zündaussetzer", b & 0x01, b & 0x10)
        add("Kraftstoffsystem", b & 0x02, b & 0x20)
        add("Bauteile (allgemein)", b & 0x04, b & 0x40)
        names = MONITORS_DIESEL if diesel else MONITORS_SPARK
        for bit, name in enumerate(names):
            if name:
                add(name, c & (1 << bit), dd & (1 << bit))
        not_ready = [m["name"] for m in monitors if not m["ready"]]
        # Benziner: 1 offener Test bei der AU meist toleriert, Diesel: 0 (vereinfachte Faustregel)
        allowed = 0 if diesel else 1
        return {
            "mil": bool(a & 0x80),
            "dtc_count": a & 0x7F,
            "engine": "Diesel" if diesel else "Benziner",
            "monitors": monitors,
            "not_ready": not_ready,
            "au_ready": not (a & 0x80) and len(not_ready) <= allowed,
        }

    # -- Fahrzeugdaten --------------------------------------------------
    def read_vin(self):
        result = self.elm.query("09", "02", timeout=6.0)
        for messages in result.values():
            raw = bytearray()
            for msg in messages:
                if len(msg) < 2 or msg[0] != 0x49 or msg[1] != 0x02:
                    continue
                body = msg[2:]
                if self.can:
                    body = body[1:]  # Anzahl Datenelemente
                else:
                    body = body[1:]  # Laufende Nummer der Nachricht
                raw.extend(body)
            text = "".join(chr(x) for x in raw if 0x30 <= x <= 0x5A)
            if len(text) >= 17:
                return text[-17:]
        return None

    # -- Steuergerät --------------------------------------------------------
    def _mode09(self, pid: str) -> dict:
        """Mode-09-Daten je Steuergerät als Bytes (ohne Zähler/Laufnummer)."""
        result = self.elm.query("09", pid, timeout=6.0)
        out = {}
        for ecu, messages in result.items():
            raw = bytearray()
            for msg in messages:
                if len(msg) < 3 or msg[0] != 0x49 or f"{msg[1]:02X}" != pid:
                    continue
                raw.extend(msg[3:])  # CAN: Anzahl, K-Line: Laufnummer
            if raw:
                out[ecu] = bytes(raw)
        return out

    def read_ecu_info(self) -> dict:
        """Steuergeräte-Kennung: Adresse, Kalibrierungs-ID, CVN, Name (soweit vorhanden)."""
        def text(b):
            return "".join(chr(x) for x in b if 0x20 <= x < 0x7F).strip()

        ecus = {}
        for pid, key in (("04", "calibration"), ("06", "cvn"), ("0A", "name")):
            try:
                data = self._mode09(pid)
            except ElmError:
                continue
            for ecu, raw in data.items():
                entry = ecus.setdefault(ecu, {"address": ecu})
                if key == "cvn":
                    entry[key] = " ".join(raw[i:i + 4].hex().upper() for i in range(0, len(raw), 4))
                elif key == "calibration":
                    parts = [text(raw[i:i + 16]) for i in range(0, len(raw), 16)]
                    entry[key] = ", ".join(p for p in parts if p)
                else:
                    entry[key] = text(raw)
        if not ecus:
            # Mindestens die antwortende Adresse aus einer normalen Abfrage
            try:
                for ecu in self.elm.query("01", "00", expect=0):
                    ecus[ecu] = {"address": ecu}
            except ElmError:
                pass
        return {
            "protocol": self.elm.protocol_name(),
            "vin": self.vin,
            "ecus": list(ecus.values()),
            "extended": any(len(e) > 1 for e in ecus.values()),
        }

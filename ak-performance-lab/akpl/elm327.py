"""Verbindung zu ELM327-kompatiblen Adaptern (vLinker, OBDLink, ELM327 ...).

Eigene Umsetzung ohne GPL-Bibliotheken. Unterstützt alle OBD-II-Protokolle:
K-Line (ISO 9141-2, KWP2000), J1850 und CAN (11/29 Bit).
"""

import re
import threading
import time

PROTOCOLS = {
    "0": "Automatisch",
    "1": "SAE J1850 PWM (41,6 kBaud)",
    "2": "SAE J1850 VPW (10,4 kBaud)",
    "3": "ISO 9141-2 (K-Line, 10,4 kBaud)",
    "4": "ISO 14230-4 KWP2000 (K-Line, langsame Initialisierung)",
    "5": "ISO 14230-4 KWP2000 (K-Line, schnelle Initialisierung)",
    "6": "ISO 15765-4 CAN (11 Bit, 500 kBaud)",
    "7": "ISO 15765-4 CAN (29 Bit, 500 kBaud)",
    "8": "ISO 15765-4 CAN (11 Bit, 250 kBaud)",
    "9": "ISO 15765-4 CAN (29 Bit, 250 kBaud)",
    "A": "SAE J1939 CAN (29 Bit, 250 kBaud)",
}

BAUDRATES = [38400, 115200, 9600, 230400, 500000]

ERROR_MARKERS = (
    "UNABLE TO CONNECT", "BUS INIT: ...ERROR", "BUS ERROR", "CAN ERROR",
    "FB ERROR", "DATA ERROR", "BUFFER FULL", "STOPPED", "ACT ALERT", "LV RESET",
    "ERR",
)


class ElmError(Exception):
    pass


class NoData(ElmError):
    pass


def is_can(protocol: str) -> bool:
    return protocol in ("6", "7", "8", "9", "A")


class Elm327:
    def __init__(self, port):
        """`port` ist ein geöffnetes pyserial-Objekt oder der Simulator."""
        self.port = port
        self.lock = threading.RLock()
        self.version = ""
        self.protocol = ""
        self.response_hint = False  # Anzahl erwarteter Antworten anhängen (schneller)

    # -- unterste Ebene -------------------------------------------------
    def _read_until_prompt(self, timeout: float) -> str:
        deadline = time.monotonic() + timeout
        buf = bytearray()
        while time.monotonic() < deadline:
            chunk = self.port.read(self.port.in_waiting or 1)
            if chunk:
                buf.extend(chunk)
                if b">" in chunk:
                    break
        else:
            raise ElmError("Zeitüberschreitung: Adapter antwortet nicht")
        return buf.decode("ascii", errors="ignore")

    def send(self, cmd: str, timeout: float = 5.0) -> list:
        """Sendet einen Befehl und liefert die Antwortzeilen (ohne Echo und Prompt)."""
        with self.lock:
            self.port.reset_input_buffer()
            self.port.write((cmd + "\r").encode("ascii"))
            raw = self._read_until_prompt(timeout)
        lines = []
        for line in re.split(r"[\r\n]+", raw.replace(">", "")):
            line = line.strip()
            if not line or line == cmd or line.replace(" ", "") == cmd.replace(" ", ""):
                continue
            if line.startswith("SEARCHING") or line.startswith("BUS INIT"):
                if "ERROR" in line:
                    raise ElmError(line)
                continue
            lines.append(line)
        return lines

    # -- Verbindungsaufbau ---------------------------------------------
    def initialize(self, protocol: str = "0") -> None:
        self.port.timeout = 0.05
        try:
            self.send("ATZ", timeout=3.0)
        except ElmError:
            self.send("", timeout=2.0)  # manche Klone brauchen erst ein leeres Kommando
            self.send("ATZ", timeout=3.0)
        time.sleep(0.3)
        for cmd in ("ATE0", "ATL0", "ATS1", "ATH1", "ATAT1"):
            self.send(cmd, timeout=2.0)
        info = self.send("ATI", timeout=2.0)
        self.version = info[0] if info else "unbekannt"
        self.send(f"ATSP{protocol}", timeout=2.0)

        # Erste Abfrage startet die Protokollsuche (bei K-Line bis zu ~10 s)
        lines = self.send("0100", timeout=15.0)
        joined = " ".join(lines)
        if any(m in joined for m in ERROR_MARKERS) or "NO DATA" in joined or not lines:
            raise ElmError(
                "Keine Verbindung zum Fahrzeug. Zündung an? Adapter richtig eingesteckt? "
                f"(Antwort: {joined or 'leer'})"
            )
        dpn = self.send("ATDPN", timeout=2.0)
        self.protocol = (dpn[0] if dpn else "0").lstrip("A").strip() or "0"

        # Prüfen, ob der Adapter Antwortzahl-Hinweise beherrscht (spart Wartezeit).
        try:
            frames = self.query("01", "00")
            if len(frames) == 1:
                test = self.send("0100 1", timeout=3.0)
                if test and not any(m in " ".join(test) for m in ERROR_MARKERS + ("?",)):
                    self.response_hint = True
        except ElmError:
            self.response_hint = False

    def protocol_name(self) -> str:
        return PROTOCOLS.get(self.protocol, f"Protokoll {self.protocol}")

    def battery_voltage(self):
        try:
            lines = self.send("ATRV", timeout=2.0)
            m = re.search(r"(\d+(?:\.\d+)?)\s*V?", lines[0]) if lines else None
            return float(m.group(1)) if m else None
        except (ElmError, IndexError):
            return None

    # -- Abfragen --------------------------------------------------------
    def query(self, mode: str, pid: str = "", expect: int = 0, timeout: float = 5.0) -> dict:
        """Sendet eine OBD-Anfrage. Liefert {Steuergerät: [Nutzdaten-Bytes je Nachricht]}."""
        cmd = mode + pid
        if expect and self.response_hint:
            cmd += f" {expect}"
        lines = self.send(cmd, timeout=timeout)
        joined = " ".join(lines)
        if "NO DATA" in joined or not lines:
            raise NoData(cmd)
        if any(m in joined for m in ERROR_MARKERS) or joined.strip() == "?":
            raise ElmError(f"{cmd}: {joined}")
        return self.parse(lines)

    def parse(self, lines: list) -> dict:
        if is_can(self.protocol):
            return self._parse_can(lines)
        return self._parse_legacy(lines)

    def _parse_legacy(self, lines: list) -> dict:
        """K-Line / J1850 mit Kopfzeile: 3 Byte Header, Daten, 1 Byte Prüfsumme."""
        result = {}
        for line in lines:
            try:
                data = bytes.fromhex(line.replace(" ", ""))
            except ValueError:
                continue
            header_len = 3
            if self.protocol in ("4", "5") and data and data[0] & 0x80 and not data[0] & 0x3F:
                header_len = 4  # KWP: Längenbyte separat
            if len(data) < header_len + 2:
                continue
            ecu = f"{data[2]:02X}"
            result.setdefault(ecu, []).append(data[header_len:-1])
        return result

    def _parse_can(self, lines: list) -> dict:
        """ISO-TP-Nachrichten pro Steuergerät zusammensetzen."""
        frames = {}
        for line in lines:
            parts = line.split()
            if not parts:
                continue
            if len(parts[0]) == 3:  # 11 Bit
                ecu, payload = parts[0], parts[1:]
            else:  # 29 Bit: 4 Header-Bytes, Absender ist das letzte
                ecu, payload = parts[3] if len(parts) > 3 else "?", parts[4:]
            try:
                data = bytes.fromhex("".join(payload))
            except ValueError:
                continue
            if data:
                frames.setdefault(ecu, []).append(data)

        result = {}
        for ecu, items in frames.items():
            messages = []
            pending = None
            for data in items:
                kind = data[0] >> 4
                if kind == 0:  # Einzelnachricht
                    length = data[0] & 0x0F
                    messages.append(data[1 : 1 + length])
                elif kind == 1:  # Erste Nachricht einer Folge
                    length = ((data[0] & 0x0F) << 8) | data[1]
                    pending = [length, bytearray(data[2:])]
                elif kind == 2 and pending is not None:
                    pending[1].extend(data[1:])
                    if len(pending[1]) >= pending[0]:
                        messages.append(bytes(pending[1][: pending[0]]))
                        pending = None
            if pending is not None:
                messages.append(bytes(pending[1]))
            if messages:
                result[ecu] = messages
        return result

    def close(self) -> None:
        try:
            self.port.close()
        except Exception:
            pass

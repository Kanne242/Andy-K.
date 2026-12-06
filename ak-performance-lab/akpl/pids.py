"""OBD-II Modus-01-Messwerte (SAE J1979) mit deutschen Bezeichnungen.

Jeder Eintrag: Kennung (2 Hex-Zeichen) -> PID-Definition.
`size` ist die Anzahl Datenbytes. Damit lassen sich auch Sammelabfragen
(mehrere PIDs in einer Anfrage, nur CAN) zerlegen.
"""

from dataclasses import dataclass
from typing import Callable, Optional


@dataclass(frozen=True)
class Pid:
    code: str
    name: str
    unit: str
    size: int
    decode: Callable[[bytes], object]
    lo: float = 0
    hi: float = 100
    group: str = "motor"
    fast: bool = False  # in jeder Abfragerunde lesen (sonst seltener)


def _u16(d: bytes) -> int:
    return d[0] * 256 + d[1]


def _trim(d: bytes) -> float:
    return round((d[0] - 128) * 100 / 128, 1)


def _o2(d: bytes):
    volt = round(d[0] / 200, 3)
    return volt


FUEL_SYSTEM = {
    0: "aus",
    1: "Regelkreis offen (kalt)",
    2: "Regelkreis geschlossen (Lambda-Regelung)",
    4: "Regelkreis offen (Last / Schubabschaltung)",
    8: "Regelkreis offen (Fehler im System)",
    16: "Regelkreis geschlossen, Fehler in Rückmeldung",
}

OBD_STANDARD = {
    1: "OBD-II (CARB)", 2: "OBD (EPA)", 3: "OBD und OBD-II", 4: "OBD-I",
    5: "kein OBD", 6: "EOBD (Europa)", 7: "EOBD und OBD-II", 8: "EOBD und OBD",
    9: "EOBD, OBD und OBD-II", 10: "JOBD (Japan)", 11: "JOBD und OBD-II",
    12: "JOBD und EOBD", 13: "JOBD, EOBD und OBD-II", 17: "EMD", 18: "EMD+",
    19: "HD OBD-C", 20: "HD OBD", 21: "WWH OBD", 23: "HD EOBD-I",
    24: "HD EOBD-I N", 25: "HD EOBD-II", 26: "HD EOBD-II N", 28: "OBDBr-1",
    29: "OBDBr-2", 30: "KOBD", 31: "IOBD I", 32: "IOBD II", 33: "HD EOBD-IV",
}


def _fuel_system(d: bytes) -> str:
    return FUEL_SYSTEM.get(d[0], f"Status {d[0]}")


PIDS = {}


def _add(*args, **kw):
    p = Pid(*args, **kw)
    PIDS[p.code] = p


_add("03", "Kraftstoffsystem", "", 2, _fuel_system, group="status")
_add("04", "Motorlast", "%", 1, lambda d: round(d[0] * 100 / 255, 1), 0, 100, fast=True)
_add("05", "Kühlmitteltemperatur", "°C", 1, lambda d: d[0] - 40, -40, 130)
_add("06", "Kurzzeit-Gemischkorrektur Bank 1", "%", 1, _trim, -25, 25, group="gemisch", fast=True)
_add("07", "Langzeit-Gemischkorrektur Bank 1", "%", 1, _trim, -25, 25, group="gemisch")
_add("08", "Kurzzeit-Gemischkorrektur Bank 2", "%", 1, _trim, -25, 25, group="gemisch", fast=True)
_add("09", "Langzeit-Gemischkorrektur Bank 2", "%", 1, _trim, -25, 25, group="gemisch")
_add("0A", "Kraftstoffdruck", "kPa", 1, lambda d: d[0] * 3, 0, 765)
_add("0B", "Saugrohrdruck", "kPa", 1, lambda d: d[0], 0, 255, fast=True)
_add("0C", "Drehzahl", "1/min", 2, lambda d: round(_u16(d) / 4), 0, 8000, fast=True)
_add("0D", "Geschwindigkeit", "km/h", 1, lambda d: d[0], 0, 250, fast=True)
_add("0E", "Zündzeitpunkt", "° v. OT", 1, lambda d: round(d[0] / 2 - 64, 1), -20, 60, fast=True)
_add("0F", "Ansauglufttemperatur", "°C", 1, lambda d: d[0] - 40, -40, 100)
_add("10", "Luftmasse", "g/s", 2, lambda d: round(_u16(d) / 100, 2), 0, 300, fast=True)
_add("11", "Drosselklappe", "%", 1, lambda d: round(d[0] * 100 / 255, 1), 0, 100, fast=True)
for _i, _code in enumerate(["14", "15", "16", "17", "18", "19", "1A", "1B"]):
    _bank = 1 if _i < 4 else 2
    _sensor = _i % 4 + 1
    _add(_code, f"Lambdasonde B{_bank} S{_sensor}", "V", 2, _o2, 0, 1.275,
         group="gemisch", fast=(_sensor == 1))
_add("1C", "OBD-Norm", "", 1, lambda d: OBD_STANDARD.get(d[0], f"Typ {d[0]}"), group="status")
_add("1F", "Laufzeit seit Motorstart", "s", 2, _u16, 0, 65535, group="status")
_add("21", "Strecke mit Motorkontrollleuchte", "km", 2, _u16, 0, 65535, group="status")
_add("2C", "AGR Sollwert", "%", 1, lambda d: round(d[0] * 100 / 255, 1))
_add("2E", "Tankentlüftung Sollwert", "%", 1, lambda d: round(d[0] * 100 / 255, 1))
_add("2F", "Tankfüllstand", "%", 1, lambda d: round(d[0] * 100 / 255, 1), group="status")
_add("31", "Strecke seit Fehlerlöschen", "km", 2, _u16, 0, 65535, group="status")
_add("33", "Luftdruck (Umgebung)", "kPa", 1, lambda d: d[0], 0, 255)
_add("42", "Steuergerät-Spannung", "V", 2, lambda d: round(_u16(d) / 1000, 2), 0, 20)
_add("43", "Absolute Last", "%", 2, lambda d: round(_u16(d) * 100 / 255, 1), 0, 400)
_add("44", "Lambda Sollwert", "λ", 2, lambda d: round(_u16(d) * 2 / 65536, 3), 0.5, 1.5, group="gemisch")
_add("45", "Drosselklappe relativ", "%", 1, lambda d: round(d[0] * 100 / 255, 1))
_add("46", "Außentemperatur", "°C", 1, lambda d: d[0] - 40, -40, 60)
_add("49", "Gaspedal Stellung D", "%", 1, lambda d: round(d[0] * 100 / 255, 1), fast=True)
_add("4C", "Drosselklappe Sollwert", "%", 1, lambda d: round(d[0] * 100 / 255, 1))
_add("5A", "Gaspedal relativ", "%", 1, lambda d: round(d[0] * 100 / 255, 1))
_add("5C", "Öltemperatur", "°C", 1, lambda d: d[0] - 40, -40, 160)
_add("5E", "Kraftstoffverbrauch", "l/h", 2, lambda d: round(_u16(d) / 20, 2), 0, 50)

# Diese PIDs liefern Text bzw. Status und werden nicht als Kurve gezeichnet.
TEXT_PIDS = {"03", "1C"}


def decode(code: str, data: bytes) -> Optional[object]:
    pid = PIDS.get(code)
    if pid is None or len(data) < pid.size:
        return None
    return pid.decode(data[: pid.size])


def supported_from_bitmask(base: int, data: bytes) -> list:
    """Wertet die Antwort auf 0100/0120/0140/... aus (4 Bytes Bitmaske)."""
    result = []
    for byte_index in range(4):
        for bit in range(8):
            if data[byte_index] & (0x80 >> bit):
                result.append(f"{base + byte_index * 8 + bit + 1:02X}")
    return result

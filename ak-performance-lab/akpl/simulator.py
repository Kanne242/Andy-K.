"""Simulierter ELM327-Adapter mit Fahrzeug.

Verhält sich auf Byte-Ebene wie ein echter Adapter, damit die gesamte
Software ohne Auto getestet werden kann. Zwei Profile:

- "panda": Fiat Panda 1.1 (2003), K-Line ISO 9141-2, ohne Fahrgestellnummer
- "can":   modernes Fahrzeug mit CAN-Bus, Fahrgestellnummer, Sammelabfragen
"""

import math
import random
import time

PROFILES = {
    "panda": {
        "label": "SIMULATOR · Fiat Panda 1.1 (K-Line)",
        "protocol": "3",
        "pids": ["01", "03", "04", "05", "06", "07", "0B", "0C", "0D", "0E", "0F",
                 "11", "13", "14", "15", "1C", "20", "21"],
        "vin": None,
        "stored": [(0x01, 0x71)],          # P0171 Gemisch zu mager
        "pending": [(0x01, 0x35)],         # P0135 Lambdasonde Heizung
        "ltft": 8.6, "idle_leak": 4.5, "idle": 850, "max_rpm": 6000, "has_maf": False,
        # Fiat Panda 1.1 (Werk: 40 kW / 54 PS bei 5000, 88 Nm bei 2750)
        "torque": [(1000, 62), (2000, 80), (2750, 88), (3500, 86), (4250, 82), (5000, 76.4), (5500, 70), (6000, 62)],
        "mass": 940, "cwa": 0.65, "turbo": False,
        "ecu": None,
    },
    "can": {
        "label": "SIMULATOR · Modernes Fahrzeug (CAN)",
        "protocol": "6",
        "pids": ["01", "03", "04", "05", "06", "07", "0B", "0C", "0D", "0E", "0F",
                 "10", "11", "13", "15", "1C", "1F", "20", "21", "2F", "31", "33",
                 "40", "42", "46", "49", "5C"],
        "vin": "WSIM0000000AKPL01",
        "stored": [],
        "pending": [],
        "ltft": 1.6, "idle": 760, "max_rpm": 6500, "has_maf": True,
        # 1.4-Turbo-Benziner (ca. 135 PS / 200 Nm)
        "torque": [(1000, 120), (1500, 200), (4000, 200), (5000, 190), (6000, 155), (6500, 135)],
        "mass": 1350, "cwa": 0.68, "turbo": True,
        "ecu": {"cal": "AKSIM-CAL-0815", "cvn": bytes.fromhex("1A2B3C4D"), "name": "ECM-EngineControl"},
    },
}


def _bitmask(pids: list, base: int) -> bytes:
    value = 0
    for p in pids:
        n = int(p, 16) - base
        if 1 <= n <= 32:
            value |= 1 << (32 - n)
    return value.to_bytes(4, "big")


RATIOS = [0, 140, 75, 52, 40, 33]  # 1/min je km/h pro Gang


def _interp(table, x):
    if x <= table[0][0]:
        return table[0][1]
    for (x0, y0), (x1, y1) in zip(table, table[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return table[-1][1]


class Engine:
    """Motor- und Fahrzeugmodell mit Fahrphysik.

    Zyklus: Leerlauf, Anfahren, Volllast-Messfahrt im 3. Gang bis kurz vor den
    Begrenzer (für die Leistungsmessung), Konstantfahrt, Ausrollen.
    """

    def __init__(self, profile: dict):
        self.p = profile
        self.start = time.monotonic()
        self.coolant = 14.0
        self.last = self.start
        self.o2_phase = 0.0
        self.phase, self.phase_t = "idle", 0.0
        self.speed = 0.0
        self.fixed_gear = None

    def _set(self, phase):
        self.phase, self.phase_t = phase, 0.0

    def _physics(self, dt, gear):
        """Volllast-Beschleunigung in festem Gang (Euler-Integration)."""
        p = self.p
        ratio = RATIOS[gear]
        rpm = max(1000.0, self.speed * ratio)
        v = max(0.5, self.speed / 3.6)
        torque = _interp(p["torque"], rpm)
        f_drive = torque * 0.88 * (2 * math.pi / 60) * ratio * 3.6
        f_res = 0.013 * p["mass"] * 9.81 + 0.5 * 1.2 * p["cwa"] * v * v
        a = (f_drive - f_res) / (p["mass"] * 1.05)
        self.speed += a * dt * 3.6

    def state(self) -> dict:
        now = time.monotonic()
        dt = max(0.0, now - self.last)
        self.last = now
        t = now - self.start
        self.phase_t += dt
        ph, pt = self.phase, self.phase_t
        throttle, gear = 0.0, None
        if ph == "idle":
            self.speed = 0.0
            if pt > 18:
                self._set("launch")
        elif ph == "launch":
            self.speed, throttle = min(25.0, 25 * pt / 8), 35.0
            if pt >= 8:
                self._set("pull")
        elif ph == "pull":
            gear, throttle = 3, 90.0
            self._physics(dt, 3)
            if self.speed * RATIOS[3] >= self.p["max_rpm"] * 0.97:
                self._set("cruise")
        elif ph == "cruise":
            target = 90.0
            self.speed += (target - self.speed) * min(1.0, dt * 0.3)
            throttle = 22.0
            if pt > 25:
                self._set("coast")
        elif ph == "coast":
            self.speed = max(0.0, self.speed - 7.0 * dt)
            if self.speed <= 0:
                self._set("idle")
        speed = self.speed

        if gear is None:
            gear = 1 + sum(speed > v for v in (18, 35, 55, 75))
        if speed < 1:
            rpm = self.p["idle"] + (150 if self.coolant < 50 else 0) + random.uniform(-25, 25)
        else:
            rpm = max(self.p["idle"] + 200, speed * RATIOS[gear])
        rpm = min(rpm, self.p["max_rpm"])

        self.coolant += (90.5 - self.coolant) * min(1.0, dt * 0.02 * (1 + throttle / 40))
        load = min(100.0, 18 + throttle * 0.9 + random.uniform(-2, 2))
        map_kpa = 30 + throttle * 0.7 + random.uniform(-1, 1)
        if self.p.get("turbo") and throttle > 50:
            map_kpa += 70 * min(1.0, max(0.0, (rpm - 1300) / 600))
        closed_loop = self.coolant > 45 and throttle < 80
        self.o2_phase += dt * (2.5 if closed_loop else 0.0)
        o2 = 0.45 + 0.4 * math.sin(self.o2_phase * math.tau) if closed_loop else 0.1
        stft = 4 * math.sin(self.o2_phase * math.tau + 1) if closed_loop else 0.0
        if closed_loop and rpm < 1200:
            stft += self.p.get("idle_leak", 0.0)  # Falschluft wirkt im Leerlauf am stärksten
        return {
            "rpm": rpm, "speed": max(0.0, speed), "throttle": throttle, "load": load,
            "coolant": self.coolant, "iat": 18 + throttle * 0.1 + (self.coolant - 14) * 0.12,
            "map": map_kpa, "timing": 8 + rpm / 400 - throttle * 0.05, "o2": o2,
            "o2b": 0.68 + random.uniform(-0.03, 0.03), "stft": stft,
            "ltft": self.p["ltft"] if closed_loop else 0.0, "closed": closed_loop,
            "maf": rpm * load / 2000, "runtime": int(t), "volt": 14.1 if rpm > 400 else 12.5,
        }


class SimulatedAdapter:
    """Ersetzt das pyserial-Objekt (gleiche Methoden)."""

    def __init__(self, profile: str = "panda"):
        self.profile = PROFILES[profile]
        self.engine = Engine(self.profile)
        self.timeout = 0.05
        self.out = bytearray()
        self.inp = bytearray()
        self.echo = True
        self.headers = False
        self.spaces = True
        self.connected = False
        self.stored = list(self.profile["stored"])
        self.pending = list(self.profile["pending"])
        self.distance_since_clear = 1873

    # -- pyserial-Schnittstelle ----------------------------------------
    @property
    def in_waiting(self) -> int:
        return len(self.out)

    def reset_input_buffer(self) -> None:
        self.out.clear()

    def write(self, data: bytes) -> int:
        self.inp.extend(data)
        while b"\r" in self.inp:
            line, _, rest = self.inp.partition(b"\r")
            self.inp = bytearray(rest)
            self._handle(line.decode("ascii").strip())
        return len(data)

    def read(self, size: int = 1) -> bytes:
        if not self.out:
            time.sleep(min(self.timeout, 0.01))
            return b""
        chunk = bytes(self.out[:size])
        del self.out[:size]
        return chunk

    def close(self) -> None:
        pass

    # -- ELM327-Verhalten ----------------------------------------------
    def _reply(self, cmd: str, lines: list) -> None:
        text = ""
        if self.echo:
            text += cmd + "\r"
        text += "\r".join(lines) + "\r\r>"
        self.out.extend(text.encode("ascii"))

    def _handle(self, cmd: str) -> None:
        up = cmd.upper().replace(" ", "")
        if up.startswith("AT"):
            self._reply(cmd, self._at(up[2:]))
            return
        if not up:
            self._reply(cmd, [])
            return
        hint = None
        if " " in cmd.strip() and len(cmd.split()[-1]) == 1:
            hint = cmd.split()[-1]
            up = up[: -len(hint)]
        lines = []
        if not self.connected:
            lines.append("SEARCHING...")
            self.connected = True
        time.sleep(0.03 if self.profile["protocol"] == "6" else 0.09)
        lines.extend(self._obd(up))
        self._reply(cmd, lines)

    def _at(self, cmd: str) -> list:
        if cmd == "Z":
            self.echo, self.headers, self.spaces, self.connected = True, False, True, False
            return ["", "ELM327 v1.5"]
        if cmd == "I":
            return ["ELM327 v1.5"]
        if cmd.startswith("E"):
            self.echo = cmd == "E1"
        elif cmd.startswith("H"):
            self.headers = cmd == "H1"
        elif cmd.startswith("S") and cmd[1:] in ("0", "1"):
            self.spaces = cmd == "S1"
        elif cmd == "DPN":
            return [("A" if self.connected else "") + self.profile["protocol"]]
        elif cmd == "RV":
            return [f"{self.engine.state()['volt'] + random.uniform(-0.05, 0.05):.1f}V"]
        return ["OK"]

    # -- OBD-Antworten -------------------------------------------------
    def _fmt(self, data: bytes) -> list:
        """Antwort im Format des Protokolls, mit/ohne Kopfzeile."""
        sep = " " if self.spaces else ""
        if self.profile["protocol"] == "6":
            if len(data) <= 7:
                frames = [bytes([len(data)]) + data]
            else:
                frames = [bytes([0x10 | (len(data) >> 8), len(data) & 0xFF]) + data[:6]]
                rest, seq = data[6:], 1
                while rest:
                    frames.append(bytes([0x20 | (seq & 0xF)]) + rest[:7])
                    rest, seq = rest[7:], seq + 1
            out = []
            for f in frames:
                f = f + b"\x00" * (8 - len(f)) if len(f) < 8 else f
                body = sep.join(f"{x:02X}" for x in (f if self.headers else f[1:]))
                out.append(("7E8" + sep + body) if self.headers else body)
            return out
        frame = bytes([0x48, 0x6B, 0x10]) + data if self.headers else data
        if self.headers:
            frame += bytes([sum(frame) & 0xFF])
        return [sep.join(f"{x:02X}" for x in frame)]

    def _obd(self, cmd: str) -> list:
        mode = cmd[:2]
        try:
            if mode == "01":
                pids = [cmd[i : i + 2] for i in range(2, len(cmd), 2)]
                if len(pids) > 1 and self.profile["protocol"] != "6":
                    return ["NO DATA"]
                body = bytearray([0x41])
                for pid in pids:
                    data = self._pid(pid)
                    if data is None:
                        continue
                    body += bytes([int(pid, 16)]) + data
                return self._fmt(bytes(body)) if len(body) > 1 else ["NO DATA"]
            if mode in ("03", "07", "0A"):
                codes = {"03": self.stored, "07": self.pending, "0A": []}[mode]
                answer = int(mode, 16) + 0x40
                if self.profile["protocol"] == "6":
                    body = bytes([answer, len(codes)]) + b"".join(bytes(c) for c in codes)
                    return self._fmt(body)
                if not codes:
                    return self._fmt(bytes([answer, 0, 0, 0, 0, 0, 0]))
                body = b"".join(bytes(c) for c in codes)
                body += b"\x00" * (6 - len(body))
                return self._fmt(bytes([answer]) + body)
            if mode == "04":
                self.stored, self.pending = [], []
                self.distance_since_clear = 0
                return self._fmt(bytes([0x44]))
            if mode == "09" and cmd[2:4] == "02" and self.profile["vin"]:
                vin = self.profile["vin"].encode("ascii")
                return self._fmt(bytes([0x49, 0x02, 0x01]) + vin)
            ecu = self.profile.get("ecu")
            if mode == "09" and ecu:
                pid = cmd[2:4]
                if pid == "04":
                    return self._fmt(bytes([0x49, 0x04, 0x01]) + ecu["cal"].encode().ljust(16, b"\0"))
                if pid == "06":
                    return self._fmt(bytes([0x49, 0x06, 0x01]) + ecu["cvn"])
                if pid == "0A":
                    return self._fmt(bytes([0x49, 0x0A, 0x01]) + ecu["name"].encode().ljust(20, b"\0"))
        except ValueError:
            return ["?"]
        return ["NO DATA"]

    def _pid(self, pid: str):
        p = self.profile
        if pid in ("00", "20", "40"):
            base = int(pid, 16)
            if pid != "00" and pid not in p["pids"]:
                return None
            return _bitmask(p["pids"], base)
        if pid not in p["pids"]:
            return None
        s = self.engine.state()
        mil = 0x80 if self.stored else 0
        values = {
            "01": bytes([mil | len(self.stored), 0x07, 0x65, 0x04 if self.stored else 0x00]),
            "03": bytes([2 if s["closed"] else 1, 0]),
            "04": bytes([int(s["load"] * 255 / 100)]),
            "05": bytes([int(s["coolant"] + 40)]),
            "06": bytes([int(s["stft"] * 128 / 100 + 128)]),
            "07": bytes([int(s["ltft"] * 128 / 100 + 128)]),
            "0B": bytes([int(s["map"])]),
            "0C": int(s["rpm"] * 4).to_bytes(2, "big"),
            "0D": bytes([int(s["speed"])]),
            "0E": bytes([int((s["timing"] + 64) * 2)]),
            "0F": bytes([int(s["iat"] + 40)]),
            "10": int(s["maf"] * 100).to_bytes(2, "big"),
            "11": bytes([int(14 + s["throttle"] * 2.2)]),
            "13": bytes([0x03]),
            "14": bytes([int(s["o2"] * 200), int(s["stft"] * 128 / 100 + 128)]),
            "15": bytes([int(s["o2b"] * 200), 0xFF]),
            "1C": bytes([6]),
            "1F": s["runtime"].to_bytes(2, "big"),
            "21": bytes([0, 42 if self.stored else 0]),
            "2F": bytes([158]),
            "31": self.distance_since_clear.to_bytes(2, "big"),
            "33": bytes([101]),
            "42": int(s["volt"] * 1000).to_bytes(2, "big"),
            "46": bytes([47]),
            "49": bytes([int(s["throttle"] * 2.55)]),
            "5C": bytes([int(s["coolant"] + 35)]),
        }
        return values.get(pid)

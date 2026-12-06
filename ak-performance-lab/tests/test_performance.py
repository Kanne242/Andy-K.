import math
import time

import pytest

from akpl.elm327 import Elm327
from akpl.obd import Obd
from akpl.performance import DEFAULT_VEHICLE, compute_power, tuning_check
from akpl.session import Session
from akpl.simulator import SimulatedAdapter


def synthetic_pull(power_kw=40.0, mass=1000.0, k=0.019, hz=8, eta=0.88):
    """Fahrphysik vorwärts rechnen: konstante Motorleistung, 3. Gang."""
    veh = dict(DEFAULT_VEHICLE, mass=mass)
    rho = 101.3 * 1000 / (287.05 * 293.15)
    t, rpm, dt = 0.0, 1500.0, 0.002
    rpm_pts, spd_pts = [], []
    next_sample = 0.0
    while rpm < 5800:
        v = k * rpm / 3.6
        f_drive = power_kw * 1000 * eta / v
        f_res = mass * 9.81 * veh["crr"] + 0.5 * rho * veh["cwa"] * v * v
        a = (f_drive - f_res) / (mass * veh["inertia"])
        if t >= next_sample:
            rpm_pts.append((t, rpm))
            spd_pts.append((t + 0.5 / hz, k * rpm))
            next_sample += 1 / hz
        rpm += a * 3.6 / k * dt
        t += dt
    return {"rpm": rpm_pts, "speed": spd_pts, "iat": 20.0, "baro": 101.3}, veh


def test_compute_power_matches_physics():
    capture, veh = synthetic_pull(power_kw=40.0)
    r = compute_power(capture, veh)
    ps = 40.0 * 1.35962
    assert abs(r["peak_ps"] - ps) / ps < 0.04
    assert r["quality"] in ("gut", "mittel")
    assert r["curve"] and all(p["ps"] > 0 for p in r["curve"])
    # konstante Leistung -> Drehmoment fällt mit der Drehzahl
    assert r["curve"][0]["nm"] > r["curve"][-1]["nm"]


def test_compute_power_rejects_short_runs():
    capture, veh = synthetic_pull()
    capture["rpm"] = capture["rpm"][:5]
    with pytest.raises(ValueError):
        compute_power(capture, veh)


def test_factory_comparison():
    capture, veh = synthetic_pull(power_kw=40.0)
    veh["factory_ps"] = 54
    r = compute_power(capture, veh)
    assert r["vs_factory_pct"] == pytest.approx((r["peak_ps"] / 54 - 1) * 100, abs=0.1)


def test_tuning_check_verdicts():
    red = tuning_check(dtcs={"stored": [{"code": "P0171"}], "pending": []})
    assert red["verdict"] == "rot"
    green = tuning_check(analysis={"findings": [], "score": 95}, dtcs={"stored": [], "pending": []},
                         max_map=180, baro=100)
    assert green["turbo"] is True
    assert green["verdict"] in ("gruen", "grau")
    assert "§ 19" in green["legal"]
    sauger = tuning_check(max_map=95, baro=100)
    assert sauger["turbo"] is False


@pytest.mark.parametrize("profile,extended", [("panda", False), ("can", True)])
def test_ecu_info(profile, extended):
    elm = Elm327(SimulatedAdapter(profile))
    elm.initialize()
    o = Obd(elm)
    o.discover()
    info = o.read_ecu_info()
    assert info["ecus"]
    assert info["extended"] is extended
    if extended:
        assert info["ecus"][0]["calibration"]
        assert info["ecus"][0]["cvn"]


def test_session_perf_capture(tmp_path):
    """Automatischer Start/Stopp der Messung, gefüttert mit künstlichen Werten."""
    s = Session(tmp_path / "Aufzeichnungen")

    class FakeObd:
        supported = ["0C", "0D", "11"]
        multi_pid = False
    s.obd = FakeObd()
    s.perf_arm(dict(DEFAULT_VEHICLE, mass=1000))
    capture, _ = synthetic_pull(power_kw=40.0, hz=8)
    t0 = time.time() - 30
    s.values["11"] = 90
    speeds = iter(capture["speed"])
    for t, rpm in capture["rpm"]:
        st, sv = next(speeds)
        s._store({"0C": rpm}, t0 + t)
        s._store({"0D": sv}, t0 + st)
    assert s.perf["state"] == "misst"
    s.values["11"] = 5  # Gas weg
    last = capture["rpm"][-1][0]
    s._store({"0C": 5700}, t0 + last + 0.3)
    s._store({"0C": 5600}, t0 + last + 1.0)
    for _ in range(50):
        if s.perf["state"] in ("fertig", "fehler"):
            break
        time.sleep(0.05)
    assert s.perf["state"] == "fertig", s.perf.get("msg")
    assert abs(s.perf["result"]["peak_ps"] - 54.4) < 3
    assert list((tmp_path / "Messungen").glob("*.json"))

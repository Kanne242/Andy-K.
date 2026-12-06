import csv
import time

import pytest

from akpl.analysis import analyze, load_log
from akpl.dtc import decode_dtc, describe
from akpl.elm327 import Elm327
from akpl.obd import Obd
from akpl.session import Session
from akpl.simulator import SimulatedAdapter


@pytest.fixture(params=["panda", "can"])
def obd(request):
    elm = Elm327(SimulatedAdapter(request.param))
    elm.initialize()
    o = Obd(elm)
    o.discover()
    return o


def test_dtc_decoding():
    assert decode_dtc(0x01, 0x71) == "P0171"
    assert decode_dtc(0x41, 0x23) == "C0123"
    assert decode_dtc(0xC1, 0x00) == "U0100"
    assert describe("P0300")["known"]
    assert "Herstellerspezifisch" in describe("P1234")["text"]


def test_discovery_and_values(obd):
    assert "0C" in obd.supported and "05" in obd.supported
    rpm = obd.read("0C")
    assert 500 < rpm < 7000
    assert -40 <= obd.read("05") <= 130


def test_dtcs_and_clear(obd):
    before = obd.read_dtcs()
    assert obd.clear_dtcs()
    after = obd.read_dtcs()
    assert after["stored"] == [] and after["pending"] == []
    if obd.elm.protocol == "3":
        assert before["stored"][0]["code"] == "P0171"
        assert before["mil"] is True


def test_can_specifics():
    elm = Elm327(SimulatedAdapter("can"))
    elm.initialize()
    o = Obd(elm)
    o.discover()
    assert o.vin == "WSIM0000000AKPL01"
    assert o.multi_pid
    vals = o.read_many(["0C", "0D", "04", "05", "0B", "11"])
    assert set(vals) == {"0C", "0D", "04", "05", "0B", "11"}


def test_kwp_header_parsing():
    elm = Elm327(SimulatedAdapter("panda"))
    elm.protocol = "5"
    # KWP2000 mit Formatbyte 0x83 (Länge im Formatbyte) und Prüfsumme
    res = elm.parse(["83 F1 11 41 0C 0B B8 F8"])
    assert res == {"11": [bytes.fromhex("410C0BB8")]}


def test_session_logging_and_analysis(tmp_path):
    s = Session(tmp_path)
    s.connect("SIM:panda")
    try:
        s.start_log("test")
        time.sleep(6)
        name = s.stop_log()
        snap = s.snapshot(since=1)
        assert snap["status"] == "verbunden"
        assert "0C" in snap["values"]
    finally:
        s.disconnect()
    rows = list(csv.reader(open(tmp_path / name, encoding="utf-8"), delimiter=";"))
    assert rows[0][0] == "zeit_s" and len(rows) > 4
    result = analyze(load_log(tmp_path / name))
    assert result["findings"]

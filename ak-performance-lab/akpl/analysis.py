"""Auswertung von Aufzeichnungen: Befunde in Klartext und Motor-Zustandswert.

Die Grenzwerte sind praxisübliche Richtwerte für Ottomotoren. Sie ersetzen
keine Werkstattdiagnose, zeigen aber, wo man hinschauen sollte.
"""

import csv
import re
import statistics
from pathlib import Path


def load_log(path: Path) -> dict:
    with open(path, encoding="utf-8") as f:
        rows = list(csv.reader(f, delimiter=";"))
    if len(rows) < 3:
        return {"columns": [], "data": {}, "labels": {}}
    header, labels = rows[0], rows[1]
    data = {col: [] for col in header}
    for row in rows[2:]:
        for col, val in zip(header, row):
            try:
                data[col].append(float(val))
            except ValueError:
                data[col].append(None)
    return {"columns": header, "data": data, "labels": dict(zip(header, labels))}


def _series(log, code):
    return log["data"].get(code, [])


def _rows(log):
    n = len(log["data"].get("zeit_s", []))
    for i in range(n):
        yield {k: v[i] if i < len(v) else None for k, v in log["data"].items()}


def _clean(values):
    return [v for v in values if v is not None]


def _de(text: str) -> str:
    return re.sub(r"(\d)\.(\d)", r"\1,\2", text)


def _finding(level, title, text, tip=""):
    return {"level": level, "title": title, "text": _de(text), "tip": tip}


def summarize(log) -> dict:
    t = _clean(_series(log, "zeit_s"))
    out = {"dauer_s": round(t[-1] - t[0]) if len(t) > 1 else 0, "zeilen": len(t)}
    for code, key in (("0C", "drehzahl"), ("0D", "tempo"), ("05", "kuehlmittel"),
                      ("04", "last"), ("0E", "zuendung"), ("0B", "saugrohr")):
        vals = _clean(_series(log, code))
        if vals:
            out[key] = {"min": round(min(vals), 1), "max": round(max(vals), 1),
                        "mittel": round(statistics.mean(vals), 1)}
    return out


def analyze(log) -> dict:
    findings = []
    rows = list(_rows(log))
    t = _clean(_series(log, "zeit_s"))
    duration = (t[-1] - t[0]) if len(t) > 1 else 0

    def warm(r):
        return r.get("05") is not None and r["05"] >= 75

    def running(r):
        return r.get("0C") is not None and r["0C"] > 400

    # 1) Gemischkorrektur (Fuel Trims)
    trims_idle, trims_load = [], []
    for r in rows:
        if not (warm(r) and running(r)) or r.get("06") is None:
            continue
        total = r["06"] + (r.get("07") or 0)
        if (r.get("0D") or 0) < 3 and r["0C"] < 1200:
            trims_idle.append(total)
        elif r["0C"] > 1800:
            trims_load.append(total)
    if trims_idle or trims_load:
        idle = statistics.mean(trims_idle) if trims_idle else None
        load = statistics.mean(trims_load) if trims_load else None
        worst = max([abs(x) for x in (idle, load) if x is not None])
        sign = (idle if idle is not None and abs(idle) == worst else load) or 0
        txt = (f"Gesamtkorrektur Leerlauf: {idle:+.1f} %" if idle is not None else "") + \
              ("  ·  " if idle is not None and load is not None else "") + \
              (f"Teillast: {load:+.1f} %" if load is not None else "")
        if worst > 10 and sign > 0:
            if idle is not None and load is not None and idle > load + 4:
                tip = ("Typisch für Falschluft: im Leerlauf deutlich magerer als unter Last. "
                       "Unterdruckschläuche, Ansaugkrümmerdichtung und Bremskraftverstärker-Schlauch prüfen.")
            else:
                tip = ("Mager auch unter Last: eher zu wenig Kraftstoff. Kraftstofffilter, "
                       "Kraftstoffpumpe/-druck und Einspritzdüsen prüfen.")
            findings.append(_finding(3 if worst > 15 else 2, "Gemisch zu mager", txt, tip))
        elif worst > 10 and sign < 0:
            findings.append(_finding(3 if worst > 15 else 2, "Gemisch zu fett", txt,
                                     "Einspritzdüse undicht, Kraftstoffdruck zu hoch, Luftfilter verstopft "
                                     "oder Kühlmittelsensor meldet fälschlich kalten Motor."))
        else:
            findings.append(_finding(0, "Gemischregelung in Ordnung", txt,
                                     "Das Steuergerät muss kaum nachregeln (Richtwert: innerhalb ±10 %)."))

    # 2) Kühlmitteltemperatur / Thermostat
    coolant = _clean(_series(log, "05"))
    if coolant:
        cmax = max(coolant)
        if cmax > 108:
            findings.append(_finding(3, "Motor wird zu heiß", f"Höchstwert {cmax:.0f} °C.",
                                     "Kühlmittelstand, Kühlerlüfter, Thermostat und Wasserpumpe prüfen. "
                                     "Bei über 115 °C sofort anhalten."))
        elif duration > 900 and cmax < 75:
            findings.append(_finding(2, "Motor wird nicht warm", f"Nach {duration / 60:.0f} min nur {cmax:.0f} °C.",
                                     "Thermostat hängt vermutlich offen. Folgen: höherer Verbrauch, "
                                     "mehr Verschleiß, schwache Heizung."))
        elif cmax >= 80:
            findings.append(_finding(0, "Betriebstemperatur erreicht", f"Höchstwert {cmax:.0f} °C.", ""))
        else:
            findings.append(_finding(1, "Betriebstemperatur noch nicht erreicht",
                                     f"Höchstwert {cmax:.0f} °C. Für eine vollständige Auswertung "
                                     "mindestens 15 Minuten fahren.", ""))

    # 3) Lambdasonde vor Kat: Schaltfrequenz
    o2_rows = [r for r in rows if r.get("14") is not None and warm(r) and running(r)
               and (r.get("0D") or 0) > 20]
    if len(o2_rows) > 20:
        crossings = 0
        for a, b in zip(o2_rows, o2_rows[1:]):
            if (a["14"] - 0.45) * (b["14"] - 0.45) < 0:
                crossings += 1
        span = o2_rows[-1]["zeit_s"] - o2_rows[0]["zeit_s"]
        volts = [r["14"] for r in o2_rows]
        if span > 5:
            interval = span / (len(o2_rows) - 1)
            share = crossings / (len(o2_rows) - 1)
            freq = crossings / 2 / span
            if max(volts) < 0.3:
                findings.append(_finding(2, "Lambdasonde meldet dauerhaft mager",
                                         f"Spannung max. {max(volts):.2f} V.",
                                         "Falschluft/Abgasleck vor der Sonde oder Sonde defekt."))
            elif min(volts) > 0.6:
                findings.append(_finding(2, "Lambdasonde meldet dauerhaft fett",
                                         f"Spannung min. {min(volts):.2f} V.",
                                         "Gemisch zu fett oder Sonde defekt."))
            elif interval <= 0.25 and freq < 0.3:
                findings.append(_finding(1, "Lambdasonde reagiert träge",
                                         f"ca. {freq:.2f} Wechsel pro Sekunde (gesund: deutlich über 0.5).",
                                         "Hinweis auf alternde Sonde."))
            elif interval > 0.25 and share < 0.08:
                findings.append(_finding(1, "Lambdasonde kaum aktiv",
                                         "Die Spannung wechselt selten zwischen fett und mager.",
                                         "Hinweis auf alternde Sonde. Bei langsamen Fahrzeugverbindungen (K-Line) "
                                         "nur als Tendenz werten."))
            else:
                findings.append(_finding(0, "Lambdasonde arbeitet aktiv",
                                         f"Spannung pendelt zwischen {min(volts):.2f} und {max(volts):.2f} V.", ""))

    # 4) Leerlauf
    idle_rpm = [r["0C"] for r in rows if running(r) and warm(r)
                and (r.get("0D") or 0) < 1 and r["0C"] < 1300]
    if len(idle_rpm) > 15:
        mean, dev = statistics.mean(idle_rpm), statistics.pstdev(idle_rpm)
        if dev > 60:
            findings.append(_finding(2, "Unruhiger Leerlauf", f"Ø {mean:.0f} 1/min, Schwankung ±{dev:.0f}.",
                                     "Zündkerzen, Zündspule, Falschluft, verschmutzte Drosselklappe."))
        elif mean > 1050:
            findings.append(_finding(1, "Leerlauf erhöht", f"Ø {mean:.0f} 1/min bei warmem Motor.",
                                     "Falschluft oder Leerlaufregelung prüfen."))
        else:
            findings.append(_finding(0, "Leerlauf stabil", f"Ø {mean:.0f} 1/min, Schwankung ±{dev:.0f}.", ""))

    # 5) Saugrohrdruck im warmen Leerlauf
    idle_map = [r["0B"] for r in rows if r.get("0B") is not None and running(r) and warm(r)
                and (r.get("0D") or 0) < 1 and r["0C"] < 1300 and (r.get("11") or 0) < 20]
    if len(idle_map) > 10:
        m = statistics.median(idle_map)
        if m > 50:
            findings.append(_finding(2, "Hoher Saugrohrdruck im Leerlauf", f"Median {m:.0f} kPa (normal ca. 25–45).",
                                     "Hinweis auf Falschluft, falsche Steuerzeiten oder geringe Kompression."))
        else:
            findings.append(_finding(0, "Unterdruck im Leerlauf normal", f"Median {m:.0f} kPa.", ""))

    # 6) Bordspannung
    volts_run = [r["batterie_v"] for r in rows if r.get("batterie_v") and running(r)]
    volts_off = [r["batterie_v"] for r in rows if r.get("batterie_v") and r.get("0C") is not None and r["0C"] < 100]
    if volts_run:
        v = statistics.median(volts_run)
        if v < 13.2:
            findings.append(_finding(2, "Ladespannung zu niedrig", f"{v:.1f} V bei laufendem Motor (Soll 13,5–14,7).",
                                     "Lichtmaschine, Keilriemen und Masseverbindungen prüfen."))
        elif v > 14.9:
            findings.append(_finding(2, "Ladespannung zu hoch", f"{v:.1f} V.", "Laderegler der Lichtmaschine prüfen."))
        else:
            findings.append(_finding(0, "Ladespannung in Ordnung", f"{v:.1f} V.", ""))
    if volts_off and statistics.median(volts_off) < 12.2:
        findings.append(_finding(1, "Batterie schwach", f"{statistics.median(volts_off):.1f} V bei stehendem Motor.",
                                 "Batterie laden und testen lassen, besonders vor dem Winter."))

    # 7) Zündzeitpunkt unter Last (Klopfregelung)
    timing_load = [r["0E"] for r in rows if r.get("0E") is not None and (r.get("04") or 0) > 70 and running(r)]
    if len(timing_load) > 10:
        low = sum(1 for x in timing_load if x < 3) / len(timing_load)
        if low > 0.3:
            findings.append(_finding(1, "Zündung unter Last oft spät",
                                     f"{low * 100:.0f} % der Volllast-Messungen unter 3° v. OT.",
                                     "Kann auf Klopfregelung hindeuten: Kraftstoffqualität (Oktan), "
                                     "Ablagerungen, Ansauglufttemperatur. Wichtig vor jeder Leistungssteigerung."))

    # Zustandswert
    penalty = {0: 0, 1: 5, 2: 15, 3: 30}
    score = max(0, 100 - sum(penalty[f["level"]] for f in findings))
    findings.sort(key=lambda f: -f["level"])
    if not findings or duration < 300:
        findings.append(_finding(1, "Zu wenig Daten für eine Gesamtnote",
                                 f"Aufzeichnung: {duration / 60:.1f} min. Für eine aussagekräftige Auswertung "
                                 "mindestens 10–15 Minuten mit warmem Motor aufzeichnen.", ""))
        score = None
    return {"score": score, "findings": findings, "summary": summarize(log)}


def compare(log_a, log_b) -> dict:
    a, b = summarize(log_a), summarize(log_b)
    rows = []
    labels = {"drehzahl": "Drehzahl [1/min]", "tempo": "Geschwindigkeit [km/h]",
              "kuehlmittel": "Kühlmittel [°C]", "last": "Motorlast [%]",
              "zuendung": "Zündzeitpunkt [°]", "saugrohr": "Saugrohrdruck [kPa]"}
    for key, label in labels.items():
        if key in a or key in b:
            rows.append({"label": label, "a": a.get(key), "b": b.get(key)})
    return {"rows": rows, "a": analyze(log_a)["score"], "b": analyze(log_b)["score"]}

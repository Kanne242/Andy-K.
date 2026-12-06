"""Performance-Modul: Leistungsmessung aus einer Volllast-Fahrt und Tuning-Check.

Prinzip (wie ein Rollenprüfstand, nur auf der Straße):
Eine Volllast-Beschleunigung in einem festen Gang wird aufgezeichnet. Aus der
Drehzahl über der Zeit ergibt sich die Beschleunigung, mit Gewicht, Roll- und
Luftwiderstand die Kraft am Rad und daraus die Leistung. Ein Antriebs-
Wirkungsgrad rechnet auf Motorleistung zurück, die Korrektur nach DIN 70020
auf Normbedingungen (1013 hPa, 20 °C).

Die Ergebnisse sind Schätzwerte. Genauer wird es mit korrektem Gewicht, ebener
Strecke, Windstille und hoher Abtastrate (CAN-Fahrzeuge).
"""

import math
import statistics

PS_PER_KW = 1.35962
G = 9.81

DRIVETRAINS = {"front": 0.88, "heck": 0.86, "allrad": 0.82}
BODY_PRESETS = {  # Stirnfläche × cw-Wert [m²]
    "kleinwagen": 0.65, "kompakt": 0.68, "limousine": 0.66, "kombi": 0.70,
    "suv": 0.95, "transporter": 1.30,
}

DEFAULT_VEHICLE = {
    "name": "Mein Fahrzeug",
    "mass": 1000,          # kg inkl. Fahrer und Tank
    "body": "kleinwagen",
    "cwa": 0.65,
    "crr": 0.013,
    "drivetrain": "front",
    "inertia": 1.05,       # Zuschlag für drehende Massen (Räder, Getriebe)
    "factory_ps": None,
    "factory_nm": None,
}


# -- Mathematik (ohne externe Bibliotheken) ---------------------------------
def _solve(a, b):
    """Lineares Gleichungssystem (Gauß mit Pivotsuche)."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(m[r][c]))
        m[c], m[p] = m[p], m[c]
        if abs(m[c][c]) < 1e-12:
            raise ValueError("singulär")
        for r in range(n):
            if r != c:
                f = m[r][c] / m[c][c]
                for k in range(c, n + 1):
                    m[r][k] -= f * m[c][k]
    return [m[i][n] / m[i][i] for i in range(n)]


def polyfit(xs, ys, deg):
    n = deg + 1
    a = [[sum(x ** (i + j) for x in xs) for j in range(n)] for i in range(n)]
    b = [sum(y * x ** i for x, y in zip(xs, ys)) for i in range(n)]
    return _solve(a, b)


def polyval(c, x):
    return sum(ci * x ** i for i, ci in enumerate(c))


def polyder(c):
    return [i * c[i] for i in range(1, len(c))]


def _interp(points, t):
    """Lineare Interpolation in [(t, wert)]."""
    if t <= points[0][0]:
        return points[0][1]
    for (t0, v0), (t1, v1) in zip(points, points[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / ((t1 - t0) or 1e-9)
    return points[-1][1]


# -- Leistungsberechnung ----------------------------------------------------
def compute_power(capture: dict, vehicle: dict) -> dict:
    """capture: {"rpm": [(t, rpm)], "speed": [(t, kmh)], "iat": °C|None, "baro": kPa|None}"""
    veh = {**DEFAULT_VEHICLE, **(vehicle or {})}
    rpm_pts = sorted(capture.get("rpm", []))
    spd_pts = sorted(capture.get("speed", []))
    if len(rpm_pts) < 8:
        raise ValueError("Zu wenige Messpunkte. Die Volllast-Fahrt war zu kurz oder die Verbindung zu langsam.")
    t0 = rpm_pts[0][0]
    ts = [t - t0 for t, _ in rpm_pts]
    rpms = [r for _, r in rpm_pts]
    duration = ts[-1]
    if duration < 2.5:
        raise ValueError("Messfahrt zu kurz (unter 2,5 s). Länger Vollgas halten, am besten ab ca. 1.500 1/min.")

    # Übersetzung: km/h je 1/min aus Geschwindigkeit und interpolierter Drehzahl
    ratios = []
    for t, v in spd_pts:
        if v > 8 and rpm_pts[0][0] <= t <= rpm_pts[-1][0]:
            r = _interp(rpm_pts, t)
            if r > 900:
                ratios.append(v / r)
    if len(ratios) < 3:
        raise ValueError("Zu wenige Geschwindigkeitswerte für die Gang-Erkennung.")
    k = statistics.median(ratios)  # km/h pro 1/min
    spread = statistics.pstdev(ratios) / k if len(ratios) > 1 else 0
    gear_ok = spread < 0.06

    # Drehzahlverlauf glätten: Polynom 4. Grades über normierte Zeit
    span = duration / 2
    xs = [(t - span) / span for t in ts]
    deg = 4 if len(xs) >= 12 else 3
    c = polyfit(xs, rpms, deg)
    dc = polyder(c)

    baro = capture.get("baro") or 101.3
    iat = capture.get("iat")
    t_air = iat if iat is not None else 20.0
    rho = baro * 1000 / (287.05 * (273.15 + t_air))
    din = (101.3 / baro) * math.sqrt((273.15 + t_air) / 293.15)
    eta = DRIVETRAINS.get(veh["drivetrain"], 0.88)
    m_eff = veh["mass"] * veh["inertia"]

    r_lo = polyval(c, -1)
    r_hi = polyval(c, 1)
    lo, hi = min(r_lo, r_hi), max(r_lo, r_hi)
    margin = (hi - lo) * 0.06  # Randbereiche des Polynoms sind ungenau
    curve = []
    steps = 120
    for i in range(steps + 1):
        x = -1 + 2 * i / steps
        rpm = polyval(c, x)
        if not (lo + margin <= rpm <= hi - margin):
            continue
        drpm_dt = polyval(dc, x) / span
        v = k * rpm / 3.6               # m/s
        a = k * drpm_dt / 3.6           # m/s²
        force = m_eff * a + veh["mass"] * G * veh["crr"] + 0.5 * rho * veh["cwa"] * v * v
        p_wheel = force * v              # W
        p_engine = p_wheel / eta * din
        omega = rpm * 2 * math.pi / 60
        curve.append({
            "rpm": round(rpm),
            "kw": round(p_engine / 1000, 2),
            "ps": round(p_engine / 1000 * PS_PER_KW, 1),
            "nm": round(p_engine / omega, 1),
            "ps_wheel": round(p_wheel / 1000 * PS_PER_KW, 1),
        })
    curve.sort(key=lambda p: p["rpm"])
    # auf 100er-Schritte verdichten
    binned = {}
    for p in curve:
        binned.setdefault(round(p["rpm"] / 100) * 100, []).append(p)
    curve = [{**{kk: round(statistics.mean(q[kk] for q in pts), 1) for kk in ("kw", "ps", "nm", "ps_wheel")},
              "rpm": r} for r, pts in sorted(binned.items())]
    if not curve:
        raise ValueError("Keine auswertbare Kurve. Bitte die Messfahrt wiederholen.")
    peak_p = max(curve, key=lambda p: p["ps"])
    peak_t = max(curve, key=lambda p: p["nm"])

    rate = (len(rpm_pts) - 1) / duration
    quality, hints = _quality(rate, len(rpm_pts), gear_ok, duration, hi - lo, iat is not None)
    result = {
        "peak_ps": peak_p["ps"], "peak_ps_rpm": peak_p["rpm"], "peak_kw": peak_p["kw"],
        "peak_nm": peak_t["nm"], "peak_nm_rpm": peak_t["rpm"],
        "peak_ps_wheel": max(p["ps_wheel"] for p in curve),
        "curve": curve,
        "meta": {
            "duration_s": round(duration, 1), "samples": len(rpm_pts), "rate_hz": round(rate, 1),
            "rpm_from": round(lo), "rpm_to": round(hi), "kmh_per_1000": round(k * 1000, 1),
            "gear_constant": gear_ok, "din_factor": round(din, 3), "air_density": round(rho, 3),
            "iat": iat, "baro": baro,
        },
        "quality": quality, "hints": hints, "vehicle": veh,
    }
    if veh.get("factory_ps"):
        result["vs_factory_pct"] = round((peak_p["ps"] / veh["factory_ps"] - 1) * 100, 1)
    if veh.get("factory_nm"):
        result["vs_factory_nm_pct"] = round((peak_t["nm"] / veh["factory_nm"] - 1) * 100, 1)
    return result


def _quality(rate, samples, gear_ok, duration, rpm_span, has_iat):
    hints = []
    score = 3
    if rate < 3:
        score -= 1
        hints.append(f"Niedrige Abtastrate ({rate:.1f} Werte/s). Typisch für K-Line. Mehrere Messungen machen und den Mittelwert nehmen.")
    if samples < 20:
        score -= 1
        hints.append("Wenige Messpunkte. Messfahrt in einem höheren Gang verlängert die Messung.")
    if not gear_ok:
        score -= 1
        hints.append("Gang war nicht konstant oder Kupplung rutscht. Messfahrt komplett in einem Gang fahren.")
    if rpm_span < 2500:
        score -= 1
        hints.append("Kleiner Drehzahlbereich. Ab ca. 1.500 1/min bis kurz vor den Begrenzer messen.")
    if not has_iat:
        hints.append("Keine Ansauglufttemperatur verfügbar. Normkorrektur mit 20 °C gerechnet.")
    hints.append("Für vergleichbare Werte: gleiche Strecke in beide Richtungen, eben, Windstille, gleiches Gewicht.")
    label = {3: "gut", 2: "mittel", 1: "schwach"}.get(max(1, score), "schwach")
    return label, hints


# -- Tuning-Check -----------------------------------------------------------
def tuning_check(analysis: dict = None, dtcs: dict = None, log_summary: dict = None,
                 max_map: float = None, baro: float = None) -> dict:
    """Ampel: Ist der Motor in einem Zustand, in dem eine Leistungssteigerung sinnvoll ist?"""
    checks = []

    def add(state, title, text):
        checks.append({"state": state, "title": title, "text": text})

    if dtcs is not None:
        stored, pending = dtcs.get("stored", []), dtcs.get("pending", [])
        if stored:
            add("rot", "Fehlerspeicher", f"{len(stored)} gespeicherte(r) Fehler ({', '.join(d['code'] for d in stored)}). Erst Ursache beheben.")
        elif pending:
            add("gelb", "Fehlerspeicher", f"Vorgemerkte Fehler ({', '.join(d['code'] for d in pending)}). Beobachten und klären.")
        else:
            add("gruen", "Fehlerspeicher", "Keine Fehler gespeichert.")
    else:
        add("grau", "Fehlerspeicher", "Nicht geprüft (keine Verbindung).")

    if analysis and analysis.get("findings"):
        f = {x["title"]: x for x in analysis["findings"]}
        def lvl(prefix):
            return max((x["level"] for t, x in f.items() if t.startswith(prefix)), default=None)
        mix = lvl("Gemisch")
        if mix is None:
            add("grau", "Gemischregelung", "Keine Daten.")
        elif mix >= 2:
            add("rot", "Gemischregelung", "Gemisch weicht deutlich ab. Mehr Leistung braucht mehr Kraftstoff, zuerst Ursache beheben (z. B. Falschluft).")
        else:
            add("gruen", "Gemischregelung", "In Ordnung.")
        knock = lvl("Zündung unter Last")
        add("rot" if knock else "gruen", "Klopfregelung",
            "Zündung wird unter Last oft zurückgenommen. Tuning würde das verschärfen." if knock
            else "Keine Auffälligkeiten unter Last erkannt.")
        temp = lvl("Motor wird zu heiß")
        cold = lvl("Motor wird nicht warm")
        if temp:
            add("rot", "Kühlung", "Motor wird zu heiß. Kühlsystem zuerst instand setzen.")
        elif cold:
            add("gelb", "Kühlung", "Thermostat prüfen (Motor wird nicht warm).")
        else:
            add("gruen", "Kühlung", "Temperatur in Ordnung.")
        idle = lvl("Unruhiger Leerlauf") or lvl("Lambdasonde")
        if idle and idle >= 2:
            add("gelb", "Zündung und Sensoren", "Leerlauf oder Lambdasonde auffällig. Zündkerzen und Sonde prüfen.")
        if analysis.get("score") is None:
            add("grau", "Datengrundlage", "Aufzeichnung zu kurz. Mindestens 10–15 Minuten mit warmem Motor aufzeichnen.")
    else:
        add("grau", "Motor-Auswertung", "Keine Aufzeichnung ausgewählt. Erst eine Fahrt aufzeichnen.")

    turbo = None
    if max_map is not None:
        turbo = max_map > (baro or 101.3) + 15
        if turbo:
            add("info", "Motorart", "Turbomotor erkannt (Ladedruck über Umgebungsdruck). Hier bringt Software-Tuning typischerweise am meisten.")
        else:
            add("info", "Motorart", "Saugmotor erkannt. Per Software sind meist nur wenige Prozent mehr Leistung möglich (Größenordnung 3–7 %).")

    states = [c["state"] for c in checks]
    if "rot" in states:
        verdict, text = "rot", "Nicht bereit. Erst die rot markierten Punkte beheben."
    elif "gelb" in states:
        verdict, text = "gelb", "Bedingt bereit. Gelb markierte Punkte vorher klären."
    elif all(s in ("grau", "info") for s in states):
        verdict, text = "grau", "Zu wenig Daten für eine Einschätzung."
    else:
        verdict, text = "gruen", "Technisch gute Ausgangslage für eine Leistungssteigerung."
    return {"verdict": verdict, "text": text, "checks": checks, "turbo": turbo,
            "legal": "Jede Leistungssteigerung muss eingetragen werden (§ 19 StVZO). Eingriffe in die Abgasreinigung sind verboten."}

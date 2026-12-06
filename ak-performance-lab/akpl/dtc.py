"""Fehlercodes (DTC) dekodieren und auf Deutsch erklären.

Enthalten sind die herstellerübergreifenden Codes (SAE J2012), die in der
Praxis am häufigsten vorkommen. Codes, die hier fehlen, bekommen eine
Einordnung nach ihrem Nummernbereich.
"""

LETTERS = "PCBU"
SYSTEMS = {"P": "Antrieb", "C": "Fahrwerk", "B": "Karosserie", "U": "Netzwerk/Kommunikation"}


def decode_dtc(b1: int, b2: int) -> str:
    letter = LETTERS[b1 >> 6]
    return f"{letter}{(b1 >> 4) & 0x3}{b1 & 0xF:X}{b2 >> 4:X}{b2 & 0xF:X}"


def parse_dtc_bytes(data: bytes) -> list:
    codes = []
    for i in range(0, len(data) - 1, 2):
        if data[i] == 0 and data[i + 1] == 0:
            continue
        codes.append(decode_dtc(data[i], data[i + 1]))
    return codes


# Code -> (Beschreibung, Schwere 1-3, mögliche Ursachen / was tun)
# Schwere: 1 = beobachten, 2 = bald prüfen, 3 = zeitnah in die Werkstatt
DTC_DB = {
    "P0100": ("Luftmassenmesser: Stromkreis gestört", 2, "Stecker und Kabel am Luftmassenmesser prüfen, Sensor verschmutzt oder defekt."),
    "P0101": ("Luftmassenmesser: Messbereich/Funktion unplausibel", 2, "Falschluft nach dem Luftmassenmesser, verschmutzter Sensor, verstopfter Luftfilter."),
    "P0102": ("Luftmassenmesser: Signal zu niedrig", 2, "Kabelbruch, Stecker korrodiert, Sensor defekt."),
    "P0103": ("Luftmassenmesser: Signal zu hoch", 2, "Kurzschluss im Kabel, Sensor defekt."),
    "P0105": ("Saugrohrdrucksensor: Stromkreis gestört", 2, "Stecker, Kabel und Unterdruckschlauch zum Sensor prüfen."),
    "P0106": ("Saugrohrdrucksensor: Messbereich/Funktion unplausibel", 2, "Unterdruckleck, Schlauch zum Sensor rissig, Sensor defekt."),
    "P0107": ("Saugrohrdrucksensor: Signal zu niedrig", 2, "Kabelbruch oder Masseschluss, Sensor defekt."),
    "P0108": ("Saugrohrdrucksensor: Signal zu hoch", 2, "Kurzschluss nach Plus, Sensor defekt, Unterdruckschlauch abgezogen."),
    "P0110": ("Ansauglufttemperatursensor: Stromkreis gestört", 1, "Stecker und Kabel prüfen, Sensor defekt."),
    "P0112": ("Ansauglufttemperatursensor: Signal zu niedrig", 1, "Kurzschluss im Kabel, Sensor defekt."),
    "P0113": ("Ansauglufttemperatursensor: Signal zu hoch", 1, "Stecker abgezogen, Kabelbruch, Sensor defekt."),
    "P0115": ("Kühlmitteltemperatursensor: Stromkreis gestört", 2, "Stecker und Kabel prüfen, Sensor defekt."),
    "P0116": ("Kühlmitteltemperatursensor: Messbereich/Funktion unplausibel", 2, "Sensor defekt, Thermostat hängt, zu wenig Kühlmittel."),
    "P0117": ("Kühlmitteltemperatursensor: Signal zu niedrig", 2, "Kurzschluss im Kabel, Sensor defekt."),
    "P0118": ("Kühlmitteltemperatursensor: Signal zu hoch", 2, "Stecker korrodiert, Kabelbruch, Sensor defekt."),
    "P0120": ("Drosselklappenpotentiometer: Stromkreis gestört", 3, "Drosselklappeneinheit, Stecker und Kabel prüfen."),
    "P0121": ("Drosselklappenpotentiometer: Messbereich/Funktion unplausibel", 3, "Drosselklappe verschmutzt, Potentiometer verschlissen."),
    "P0122": ("Drosselklappenpotentiometer: Signal zu niedrig", 3, "Kabelbruch, Masseschluss, Potentiometer defekt."),
    "P0123": ("Drosselklappenpotentiometer: Signal zu hoch", 3, "Kurzschluss nach Plus, Potentiometer defekt."),
    "P0125": ("Kühlmitteltemperatur zu niedrig für Lambda-Regelung", 1, "Thermostat öffnet zu früh oder hängt offen, Kühlmittelsensor ungenau."),
    "P0128": ("Kühlmitteltemperatur unter Thermostat-Regeltemperatur", 1, "Thermostat hängt offen, häufigste Ursache. Kühlmittelsensor prüfen."),
    "P0130": ("Lambdasonde Bank 1 Sensor 1: Stromkreis gestört", 2, "Sonde, Stecker und Kabel prüfen, Abgasleck vor der Sonde."),
    "P0131": ("Lambdasonde Bank 1 Sensor 1: Spannung zu niedrig", 2, "Falschluft/Abgasleck, Sonde defekt, Gemisch zu mager."),
    "P0132": ("Lambdasonde Bank 1 Sensor 1: Spannung zu hoch", 2, "Kurzschluss nach Plus, Gemisch zu fett, Sonde defekt."),
    "P0133": ("Lambdasonde Bank 1 Sensor 1: Reaktion zu langsam", 2, "Sonde gealtert oder verrußt, Abgasleck. Meist Sonde tauschen."),
    "P0134": ("Lambdasonde Bank 1 Sensor 1: keine Aktivität", 2, "Sonde defekt, Kabelbruch, Heizung ausgefallen."),
    "P0135": ("Lambdasonde Bank 1 Sensor 1: Heizung gestört", 2, "Heizung der Sonde defekt (Widerstand messen), Sicherung, Relais, Kabel."),
    "P0136": ("Lambdasonde Bank 1 Sensor 2: Stromkreis gestört", 1, "Sonde nach Katalysator, Stecker und Kabel prüfen."),
    "P0137": ("Lambdasonde Bank 1 Sensor 2: Spannung zu niedrig", 1, "Abgasleck, Sonde defekt."),
    "P0138": ("Lambdasonde Bank 1 Sensor 2: Spannung zu hoch", 1, "Kurzschluss, Sonde defekt, Gemisch zu fett."),
    "P0140": ("Lambdasonde Bank 1 Sensor 2: keine Aktivität", 1, "Sonde defekt, Kabelbruch."),
    "P0141": ("Lambdasonde Bank 1 Sensor 2: Heizung gestört", 1, "Heizung der Sonde defekt, Sicherung, Kabel."),
    "P0150": ("Lambdasonde Bank 2 Sensor 1: Stromkreis gestört", 2, "Sonde, Stecker und Kabel prüfen."),
    "P0151": ("Lambdasonde Bank 2 Sensor 1: Spannung zu niedrig", 2, "Falschluft/Abgasleck, Sonde defekt."),
    "P0152": ("Lambdasonde Bank 2 Sensor 1: Spannung zu hoch", 2, "Gemisch zu fett, Sonde defekt."),
    "P0153": ("Lambdasonde Bank 2 Sensor 1: Reaktion zu langsam", 2, "Sonde gealtert."),
    "P0155": ("Lambdasonde Bank 2 Sensor 1: Heizung gestört", 2, "Heizung der Sonde defekt, Sicherung, Kabel."),
    "P0170": ("Gemischregelung Bank 1 gestört", 2, "Falschluft, Kraftstoffdruck, Einspritzdüsen, Lambdasonde."),
    "P0171": ("Gemisch zu mager (Bank 1)", 2, "Häufig Falschluft: Unterdruckschläuche, Ansaugkrümmerdichtung, Bremskraftverstärker. Außerdem schwache Kraftstoffpumpe, verstopfter Filter, Luftmassenmesser."),
    "P0172": ("Gemisch zu fett (Bank 1)", 2, "Einspritzdüse undicht, Kraftstoffdruck zu hoch, Luftfilter verstopft, Kühlmittelsensor meldet falsch kalt."),
    "P0173": ("Gemischregelung Bank 2 gestört", 2, "Falschluft, Kraftstoffdruck, Einspritzdüsen, Lambdasonde."),
    "P0174": ("Gemisch zu mager (Bank 2)", 2, "Falschluft, Kraftstoffdruck zu niedrig, Luftmassenmesser."),
    "P0175": ("Gemisch zu fett (Bank 2)", 2, "Einspritzdüse undicht, Kraftstoffdruck zu hoch."),
    "P0200": ("Einspritzdüsen: Stromkreis gestört", 3, "Kabelbaum und Stecker der Einspritzdüsen prüfen."),
    "P0201": ("Einspritzdüse Zylinder 1: Stromkreis gestört", 3, "Düse, Stecker und Kabel prüfen (Widerstand messen)."),
    "P0202": ("Einspritzdüse Zylinder 2: Stromkreis gestört", 3, "Düse, Stecker und Kabel prüfen (Widerstand messen)."),
    "P0203": ("Einspritzdüse Zylinder 3: Stromkreis gestört", 3, "Düse, Stecker und Kabel prüfen (Widerstand messen)."),
    "P0204": ("Einspritzdüse Zylinder 4: Stromkreis gestört", 3, "Düse, Stecker und Kabel prüfen (Widerstand messen)."),
    "P0217": ("Motor überhitzt", 3, "Sofort anhalten und Motor abstellen. Kühlmittelstand, Lüfter, Wasserpumpe, Thermostat prüfen."),
    "P0219": ("Drehzahlgrenze überschritten", 2, "Motor wurde überdreht. Bei Wiederholung Fahrweise bzw. Getriebe prüfen."),
    "P0230": ("Kraftstoffpumpe: Primärstromkreis gestört", 3, "Relais, Sicherung, Kabel zur Kraftstoffpumpe."),
    "P0261": ("Einspritzdüse Zylinder 1: Signal zu niedrig", 3, "Kabel, Stecker, Düse."),
    "P0300": ("Zündaussetzer: mehrere/wechselnde Zylinder", 3, "Zündkerzen, Zündspule, Zündkabel, Falschluft, Kraftstoffdruck. Bei blinkender Motorleuchte nicht weiterfahren (Katalysator-Schaden)."),
    "P0301": ("Zündaussetzer Zylinder 1", 3, "Zündkerze, Zündspule/Kabel von Zylinder 1, Einspritzdüse, Kompression."),
    "P0302": ("Zündaussetzer Zylinder 2", 3, "Zündkerze, Zündspule/Kabel von Zylinder 2, Einspritzdüse, Kompression."),
    "P0303": ("Zündaussetzer Zylinder 3", 3, "Zündkerze, Zündspule/Kabel von Zylinder 3, Einspritzdüse, Kompression."),
    "P0304": ("Zündaussetzer Zylinder 4", 3, "Zündkerze, Zündspule/Kabel von Zylinder 4, Einspritzdüse, Kompression."),
    "P0305": ("Zündaussetzer Zylinder 5", 3, "Zündkerze, Zündspule von Zylinder 5, Einspritzdüse, Kompression."),
    "P0306": ("Zündaussetzer Zylinder 6", 3, "Zündkerze, Zündspule von Zylinder 6, Einspritzdüse, Kompression."),
    "P0325": ("Klopfsensor 1: Stromkreis gestört", 2, "Stecker, Kabel, Anzugsmoment des Sensors, Sensor defekt."),
    "P0327": ("Klopfsensor 1: Signal zu niedrig", 2, "Kabelbruch, Sensor locker oder defekt."),
    "P0328": ("Klopfsensor 1: Signal zu hoch", 2, "Kurzschluss, mechanische Motorgeräusche, Sensor defekt."),
    "P0335": ("Kurbelwellensensor: Stromkreis gestört", 3, "Sensor, Stecker, Kabel, Geberrad. Motor kann ausgehen oder nicht anspringen."),
    "P0336": ("Kurbelwellensensor: Signal unplausibel", 3, "Sensor verschmutzt, Abstand zum Geberrad, Geberrad beschädigt."),
    "P0340": ("Nockenwellensensor: Stromkreis gestört", 3, "Sensor, Stecker, Kabel, Zahnriemen-Stellung."),
    "P0341": ("Nockenwellensensor: Signal unplausibel", 3, "Zahnriemen übergesprungen, Sensor defekt."),
    "P0351": ("Zündspule A (Zylinder 1): Stromkreis gestört", 3, "Zündspule, Stecker, Kabel."),
    "P0352": ("Zündspule B (Zylinder 2): Stromkreis gestört", 3, "Zündspule, Stecker, Kabel."),
    "P0353": ("Zündspule C (Zylinder 3): Stromkreis gestört", 3, "Zündspule, Stecker, Kabel."),
    "P0354": ("Zündspule D (Zylinder 4): Stromkreis gestört", 3, "Zündspule, Stecker, Kabel."),
    "P0400": ("Abgasrückführung: Durchfluss gestört", 2, "AGR-Ventil verkokt, Leitungen zugesetzt."),
    "P0401": ("Abgasrückführung: Durchfluss zu gering", 2, "AGR-Ventil oder Kanäle verkokt, Ventil reinigen bzw. tauschen."),
    "P0402": ("Abgasrückführung: Durchfluss zu hoch", 2, "AGR-Ventil hängt offen."),
    "P0403": ("Abgasrückführung: Stromkreis gestört", 2, "Ventil, Stecker, Kabel."),
    "P0410": ("Sekundärluftsystem gestört", 1, "Sekundärluftpumpe, Ventil, Schläuche."),
    "P0420": ("Katalysator Bank 1: Wirkungsgrad zu gering", 2, "Katalysator gealtert, Lambdasonde nach Kat defekt, Abgasleck. Vor teurem Kat-Tausch Sonden prüfen."),
    "P0421": ("Katalysator Bank 1 (Warmlauf): Wirkungsgrad zu gering", 2, "Katalysator gealtert, Lambdasonde."),
    "P0430": ("Katalysator Bank 2: Wirkungsgrad zu gering", 2, "Katalysator gealtert, Lambdasonde nach Kat, Abgasleck."),
    "P0440": ("Tankentlüftung: Fehlfunktion", 1, "Tankdeckel, Aktivkohlefilter, Schläuche, Regenerierventil."),
    "P0441": ("Tankentlüftung: Durchfluss unplausibel", 1, "Regenerierventil hängt, Schlauch geknickt."),
    "P0442": ("Tankentlüftung: kleines Leck", 1, "Tankdeckel nicht richtig zu oder Dichtung rissig, Schläuche."),
    "P0443": ("Tankentlüftungsventil: Stromkreis gestört", 1, "Ventil, Stecker, Kabel."),
    "P0446": ("Tankentlüftung: Belüftung gestört", 1, "Belüftungsventil, Aktivkohlefilter verstopft."),
    "P0455": ("Tankentlüftung: großes Leck", 1, "Tankdeckel fehlt oder offen, Schlauch abgerutscht."),
    "P0456": ("Tankentlüftung: sehr kleines Leck", 1, "Tankdeckel-Dichtung, feine Risse in Schläuchen."),
    "P0480": ("Kühlerlüfter 1: Stromkreis gestört", 2, "Lüfterrelais, Sicherung, Lüftermotor."),
    "P0500": ("Geschwindigkeitssensor: Fehlfunktion", 2, "Sensor am Getriebe, Kabel, ABS-Signal."),
    "P0501": ("Geschwindigkeitssensor: Signal unplausibel", 2, "Sensor, Kabel, Tacho."),
    "P0505": ("Leerlaufregelung: Fehlfunktion", 2, "Leerlaufsteller bzw. Drosselklappe verschmutzt, Falschluft."),
    "P0506": ("Leerlaufdrehzahl zu niedrig", 2, "Drosselklappe/Leerlaufsteller verschmutzt, Ansaugweg verstopft."),
    "P0507": ("Leerlaufdrehzahl zu hoch", 2, "Falschluft, Leerlaufsteller hängt."),
    "P0560": ("Bordspannung unplausibel", 2, "Batterie, Lichtmaschine, Masseverbindungen."),
    "P0562": ("Bordspannung zu niedrig", 2, "Batterie schwach, Lichtmaschine lädt nicht, Keilriemen."),
    "P0563": ("Bordspannung zu hoch", 2, "Laderegler der Lichtmaschine defekt."),
    "P0600": ("Datenbus-Verbindung gestört", 2, "Kabel, Stecker, Steuergeräte am Datenbus."),
    "P0601": ("Steuergerät: Speicher-Prüfsumme fehlerhaft", 3, "Software im Steuergerät beschädigt. Werkstatt."),
    "P0602": ("Steuergerät: Programmierfehler", 3, "Steuergerät nicht oder falsch programmiert. Werkstatt."),
    "P0604": ("Steuergerät: Arbeitsspeicher fehlerhaft", 3, "Steuergerät defekt."),
    "P0605": ("Steuergerät: Festwertspeicher fehlerhaft", 3, "Steuergerät defekt oder Software beschädigt."),
    "P0650": ("Motorkontrollleuchte: Stromkreis gestört", 1, "Lampe, Kabel, Kombiinstrument."),
    "P0700": ("Getriebesteuerung meldet Fehler", 2, "Fehlerspeicher des Getriebesteuergeräts gesondert auslesen."),
    "P0705": ("Getriebe-Wählhebelsensor gestört", 2, "Sensor, Einstellung, Kabel."),
    "P0715": ("Getriebe-Eingangsdrehzahlsensor gestört", 2, "Sensor, Kabel."),
    "P0720": ("Getriebe-Ausgangsdrehzahlsensor gestört", 2, "Sensor, Kabel."),
    "P0741": ("Wandlerkupplung: Funktion gestört", 2, "Getriebeöl, Magnetventil, Wandler."),
}

RANGES = [
    ("P00", "Luft- und Kraftstoffzumessung, Zusatz-Emissionen"),
    ("P01", "Luft- und Kraftstoffzumessung"),
    ("P02", "Luft- und Kraftstoffzumessung (Einspritzung)"),
    ("P03", "Zündsystem oder Zündaussetzer"),
    ("P04", "Abgasreinigung"),
    ("P05", "Geschwindigkeit, Leerlauf, Zusatzeingänge"),
    ("P06", "Steuergerät und Ausgangssignale"),
    ("P07", "Getriebe"),
    ("P08", "Getriebe"),
    ("P09", "Getriebe"),
    ("P0A", "Hybrid-Antrieb"),
]


def describe(code: str) -> dict:
    """Liefert Beschreibung, Schwere und Hinweis zu einem Fehlercode."""
    entry = DTC_DB.get(code)
    if entry:
        text, severity, hint = entry
        return {"code": code, "text": text, "severity": severity, "hint": hint, "known": True}

    system = SYSTEMS.get(code[0], "unbekannt")
    if code[1] in "13":
        text = f"Herstellerspezifischer Code ({system})"
        hint = "Bedeutung je nach Marke unterschiedlich. In der Werkstattliteratur der Marke nachschlagen."
    else:
        area = next((label for prefix, label in RANGES if code.startswith(prefix)), system)
        text = f"Allgemeiner Code, Bereich: {area}"
        hint = "Noch nicht in der Datenbank. Bereich gibt die Richtung vor."
    return {"code": code, "text": text, "severity": 2, "hint": hint, "known": False}

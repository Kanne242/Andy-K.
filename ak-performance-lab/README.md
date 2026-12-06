# AK PERFORMANCE//LAB

**Fahrzeugdiagnose und Motor-Auswertung für Windows und Mac.** Version 1.0
© 2026 AK Business. Alle Rechte vorbehalten.

Liest über einen OBD-Adapter Live-Daten, Fehlerspeicher und die AU-Bereitschaft aus und wertet
Aufzeichnungen automatisch aus. Funktioniert bei praktisch allen Autos mit OBD-Buchse
(Benziner ab 2001, Diesel ab 2004 in der EU) und mit allen Protokollen, auch der älteren K-Line
(z. B. Fiat Panda 2003).

## Funktionen

| Bereich | Was es kann |
|---|---|
| **Verbindung** | Erkennt Adapter, Geschwindigkeit und Fahrzeug-Protokoll automatisch. Turbo-Abfrage, wenn Adapter und Auto sie beherrschen (Sammelabfragen bei CAN, Antwort-Hinweis bei allen) |
| **Live** | Drehzahl- und Tachoanzeige, alle Messwerte, die das Auto liefert, Verlaufsdiagramm mit bis zu 4 Werten. Bei K-Line wird die Drehzahl bevorzugt abgefragt, damit sie flüssig läuft |
| **Fehlerspeicher** | Gespeicherte, vorgemerkte und permanente Fehler mit **deutscher Erklärung, Dringlichkeit und möglichen Ursachen**. Löschen mit Sicherheitsabfrage |
| **AU-Check** | Zeigt, ob alle Bereitschaftstests für die Abgasuntersuchung abgeschlossen sind |
| **Aufzeichnung** | Knopf **REC** oben rechts. Speichert als CSV (öffnet sich in Excel und Numbers) |
| **Auswertung** | Automatische Befunde in Klartext: Gemischregelung/Falschluft, Thermostat, Lambdasonde, Leerlauf, Unterdruck, Ladespannung, Batterie, Zündung unter Last. Dazu ein **Motor-Zustandswert von 0 bis 100** und ein **Vorher/Nachher-Vergleich** |
| **Performance** | **Leistungsmessung** (PS, kW, Nm, Rad-PS) aus einer Volllast-Fahrt im Gang, startet und stoppt automatisch, mit Normkorrektur nach DIN 70020 und Diagramm. Messungen speichern, benennen und **überlagern (vorher/nachher)**, Vergleich zur Werksangabe. **Tuning-Check** als Ampel (Fehler, Gemisch, Klopfregelung, Kühlung, Turbo/Sauger) und **Steuergeräte-Kennung** (Software-Stand, Prüfsumme CVN) |
| **Simulator** | Zwei eingebaute Testfahrzeuge (Fiat Panda K-Line und modernes CAN-Auto). So lässt sich alles ohne Auto ausprobieren |

Läuft komplett **offline** auf dem eigenen Rechner. Es werden keine Daten verschickt.

## Adapter

Empfohlen: **Vgate vLinker FS (USB)**, ca. 25–30 €. Alternativ: **OBDLink SX (USB)**.
Billige „ELM327 V1.5/V2.1"-Klone für unter 15 € funktionieren mit K-Line-Fahrzeugen oft nicht zuverlässig.

## Starten

### Windows 11
1. Einmalig **Python** installieren: https://www.python.org/downloads/. Beim Installieren unbedingt
   **„Add python.exe to PATH"** anhaken.
2. Den Ordner `ak-performance-lab` auf den Laptop kopieren.
3. Doppelklick auf **`Start-Windows.bat`**. Beim ersten Start richtet sich die Software kurz ein
   (Internet nötig), danach geht es auch offline. Die Oberfläche öffnet sich im Browser.

### Mac
1. Einmalig **Python** installieren: https://www.python.org/downloads/
2. Doppelklick auf **`Start-Mac.command`**. Falls macOS warnt: Rechtsklick → **Öffnen**.

### Fertige Programmdatei (ohne Python)
Bei jeder Änderung baut GitHub automatisch eine `.exe` für Windows und eine Programmdatei für den Mac
(GitHub → Reiter **Actions** → „AK PERFORMANCE//LAB bauen" → unten bei *Artifacts*).
Die Dateien sind nicht signiert. Windows zeigt deshalb evtl. „Der Computer wurde geschützt" →
**Weitere Informationen → Trotzdem ausführen**. Am Mac: Rechtsklick → **Öffnen**.

## Benutzung

1. Adapter in die OBD-Buchse stecken, **Zündung an** (für Live-Werte Motor starten).
2. Adapter per USB an den Rechner.
3. In der Software unter **Verbindung** den Anschluss wählen (★ = wahrscheinlich der Adapter) → **Verbinden**.
   - Mac: `/dev/cu.usbserial-…`, Windows: `COM3`, `COM4` …
4. Für eine gute Auswertung: **REC** drücken und 15 Minuten fahren, mit Leerlauf, Stadt und Landstraße.
   Danach unter **Auswertung** die Aufzeichnung anklicken.

5. Leistung messen: unter **Performance** Fahrzeugdaten eintragen (Gewicht inkl. Fahrer ist der
   wichtigste Wert), **Messung vorbereiten**, im 3. Gang ab ca. 1.500 1/min Vollgas bis kurz vor den
   Begrenzer. Nur auf abgesperrtem Gelände oder im Rahmen der Verkehrsregeln.

Aufzeichnungen liegen im Benutzerordner unter **`AK Performance Lab/Aufzeichnungen`**, Leistungsmessungen
unter **`AK Performance Lab/Messungen`**.

Die Leistungsmessung ist eine Berechnung aus Drehzahl, Tempo und Fahrzeugdaten (wie bei
Beschleunigungs-Messgeräten). Sie zeigt Veränderungen zuverlässig, ersetzt aber keinen Prüfstand.

## Aufbau (für Entwickler)

| Datei | Inhalt |
|---|---|
| `akpl/elm327.py` | Adapter-Kommunikation, alle OBD-Protokolle, ISO-TP-Zusammensetzung (eigene Umsetzung) |
| `akpl/obd.py` | Messwerte, Fehlerspeicher, Bereitschaftstests, Fahrgestellnummer |
| `akpl/pids.py` | Messwert-Definitionen mit deutschen Namen |
| `akpl/dtc.py` | Fehlercode-Datenbank (Deutsch) |
| `akpl/analysis.py` | Auswertung und Befunde |
| `akpl/session.py` | Verbindung, Abfrage-Planung, Aufzeichnung, Messfahrt-Erkennung |
| `akpl/performance.py` | Leistungsberechnung (Fahrphysik, DIN 70020) und Tuning-Check |
| `akpl/simulator.py` | Simulierter Adapter mit Fahrzeugmodell |
| `akpl/server.py` | Lokaler Webserver (nur 127.0.0.1) |
| `web/` | Oberfläche, ohne externe Bibliotheken |

Tests: `python -m pytest tests`. Einzige Abhängigkeit: `pyserial` (BSD-Lizenz). Es werden keine
GPL-Bibliotheken verwendet, die Software kann also auch kommerziell vertrieben werden.

## Ausblick

- Herstellerspezifische Daten (z. B. Fiat, VW, BMW): weitere Steuergeräte, Service-Rückstellung
- 0–100 km/h und Elastizitätsmessung (60–100 km/h)
- Bluetooth-Adapter und Handy-Version
- Kennfeld-Analyse für Tuning. Schreiben ins Steuergerät nur für ausgewählte, geprüfte Plattformen

> Hinweis: Die Auswertung liefert Richtwerte und ersetzt keine Werkstattdiagnose. Eine Leistungssteigerung
> muss in Deutschland eingetragen werden (§ 19 StVZO). Eingriffe in die Abgasreinigung sind verboten.

## Logo und Schrift

Logo-Schrift: **Alfa Slab One** (SIL Open Font License 1.1, `branding/fonts/OFL.txt`), im AK-Stil
mit Λ statt A. Im Logo als Pfade eingebettet, also ohne installierte Schrift nutzbar.
Neu erzeugen: `python branding/make_logo.py`.

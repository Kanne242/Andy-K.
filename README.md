# AKM Tube

Eine Video-App in der Art von SmartTube, für **Browser, Handy, Fire TV und Android TV**, mit **einer** gemeinsamen Codebasis.

- Steuerung per Fernbedienung: Steuerkreuz, OK, Zurück und Medientasten (Play/Pause, Vor-/Zurückspulen)
- Bereiche für die AKM-Projekte: **Andy Kay, Comrade East, AK UNIT, PHASE//FORGE**, plus eigene Bereiche
- Videos und Playlists per Link hinzufügen (auch über „Teilen“ aus der YouTube-App am Handy)
- „Weiterschauen“ mit gespeicherter Position, Favoriten, Autoplay, Abspielgeschwindigkeit
- Ohne Shorts, ohne Empfehlungs-Feed und ohne Kommentare, also keine Ablenkung
- Optional mit eigenem YouTube-API-Key: Suche und Kanal-Feeds (neueste Uploads)
- **Eigene Dateien abspielen:** WAV, FLAC, AIFF, MP3, M4A, MP4 … per Link (eigener Webspace, Dropbox) oder direkt vom Gerät
- **AKM-Katalog** (`web/catalog.json`): Releases einmal eintragen, dann erscheinen sie auf allen Geräten
- **Sync zwischen Handy, Browser und TV** über einen Kopplungscode (eigener kleiner Server, kostenlos bei Cloudflare)
- Datenschutz-Modus (youtube-nocookie.com), zusätzlich Backup per Export/Import
- **AKM Visualizer:** Beat-synchrone Musikvideos für Andy Kay, Comrade East, AK UNIT und PHASE//FORGE, gerendert auf der Grafikkarte, Menüpunkt „Visualizer“
- **AKM Zombie-Disco:** kindgerechte Zombie-Tanzfilme selbst erstellen (Szenen, Figuren, Tänze, eigene Musik), Menüpunkt „Zombie-Disco“
- **AKM Commerce Studio (Onlineshops):** Vorlage für jeden Kunden- oder Eigen-Shop mit Kennzahlen, Analyse, Maßnahmen, Launch-Check und Kundenbericht, Menüpunkt „Shop-Studio“
- **AKM Reader (E-Books):** EPUB-Dateien lesen und vorlesen lassen, mit Hörfassung (EPUB 3 Media Overlays), Menüpunkt „E-Books“

> Abgespielt wird über den **offiziellen YouTube-Player**. Werbung wird von YouTube gesteuert und
> nicht entfernt. Damit bleibt die App rechtlich sauber und kann auch als AKM-Produkt genutzt werden.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Die eigentliche App (HTML/CSS/JS, PWA, ohne Build-Schritt) |
| `android/` | Kleine Android-Hülle (WebView) für Fire TV, Android TV und Android-Handys |
| `desktop/` | Desktop-App „AKM Studio“ (Electron) für Windows, macOS und Linux |
| `server/` | Sync-Server: Cloudflare Worker (`worker.js`) oder Node.js zum Selbst-Hosten (`node-server.js`) |
| `.github/workflows/android.yml` | Baut die APK automatisch bei jedem Push |
| `.github/workflows/desktop.yml` | Baut die Desktop-Installer (Windows, macOS, Linux) bei jedem Push |

## Browser und Handy

Den Ordner `web/` auf einen beliebigen HTTPS-Webspace hochladen, z. B. GitHub Pages, Netlify oder den eigenen Hoster.
Am Handy die Seite öffnen und **„Zum Startbildschirm hinzufügen“** wählen. Dann läuft sie wie eine App.

Lokal testen: `cd web && python3 -m http.server 8080`, dann http://localhost:8080 öffnen.

## AKM Visualizer

Im Menü unter **Visualizer** oder direkt unter `…/visualizer/`.

- Track laden (WAV, FLAC, MP3, AIFF …) oder Live-Eingang (Mikro / Line-In) nutzen
- Vier Projekt-Looks nach den Brand-Bildern: Andy Kay (Rost, Kupferringe, Betonpfeiler), Comrade East (roter Stern mit Flügeln, Zahnrad, Beton), AK UNIT (Eklipse-Korridor, Rahmen-Tunnel, rotes Dreieck), PHASE//FORGE (Metallringe mit Bolzen, oranges Kreuz-Leuchten, Bunker)
- Wählbare Effekte: Waveform, Equalizer, Kreis-Spektrum, Partikel/Funken, Scanlines, Filmkorn, Kamera-Puls
- Logo-Overlay mit Größe, Position, Bass-Puls und Freistellen (runde Maske, Schwarz oder Weiß/Karo entfernen)
- Bassdrum-Erkennung steuert Ringe, Strobe, Glitch und Bildwechsel
- Optional Bild oder KI-Clip als Hintergrund, inkl. Prompt-Vorlagen je Projekt
- Export als Video in 16:9, 9:16, 1:1, 4:5 bis 4K / 60 fps; Ausschnitt per Start und Länge (z. B. 30 s ab dem Drop für Reels)
- Rendering per WebGL2 auf der GPU, Audio gestreamt, Export über den Hardware-Encoder direkt auf die Festplatte (Chrome / Edge). Der RAM wird kaum belastet.
- Während der Aufnahme den Tab im Vordergrund lassen, sonst drosselt der Browser das Rendern.

## Desktop-App „AKM Studio“ (Windows, macOS, Linux)

Visualizer, Zombie-Disco, AKM Tube und E-Books als eigenes Programm mit Startseite, ohne Browser und komplett offline
(Schriften sind lokal eingebunden).

- **Windows:** `AKM-Studio-…-Setup.exe` (Installer mit Desktop-Verknüpfung) oder `…-portable.exe` (ohne Installation).
  Alternativ die ZIP entpacken und `AKM Studio.exe` starten. Die App ist nicht signiert: Bei „Der Computer wurde durch
  Windows geschützt“ auf **Weitere Informationen → Trotzdem ausführen** klicken.
- **macOS:** `.dmg` öffnen, App in „Programme“ ziehen. Beim ersten Start Rechtsklick → **Öffnen** (nicht signiert).
- **Linux:** `.AppImage` ausführbar machen und starten.

Vorteile gegenüber dem Browser:
- Rendert auch weiter, wenn das Fenster im Hintergrund liegt, so bricht der Export nicht ein
- Nutzt bei Laptops mit zwei Grafikchips die starke GPU (Hilfe → Grafikkarte anzeigen)
- Mikrofon / Line-In ohne Nachfrage, Menü mit Kurztasten: Strg+1 Visualizer, Strg+2 Zombie-Disco, Strg+5 KI-Clips, Strg+3 AKM Tube, Strg+4 E-Books, Strg+0 Startseite, F11 Vollbild
- macOS meldet „AKM Studio ist beschädigt“: einmal im Terminal `xattr -cr "/Applications/AKM Studio.app"` eingeben (fehlende Signatur, die App ist in Ordnung)

Die Installer baut GitHub Actions bei jedem Push automatisch (Actions → „Desktop-App“ → Artefakte). Auf dem Haupt-Branch
erscheinen sie zusätzlich als Release „AKM Studio (Desktop)“.

Selbst bauen: `cd desktop && npm install`, dann `npm start` (testen) oder `npm run dist:win` / `dist:mac` / `dist:linux`.

## KI-Clips (lokale KI, Desktop-App)

In AKM Studio unter **KI-Clips** (Strg+5) oder im Visualizer unter 04 → „Lokal erzeugen“. Erzeugt kurze Video-Loops
per Text-Prompt direkt auf dem eigenen Rechner, ohne Cloud und ohne Kosten.

- Engine: [ComfyUI](https://github.com/comfyanonymous/ComfyUI) (fest auf eine getestete Version gepinnt), Modell **Wan 2.1 Text-zu-Video 1,3B**
  mit komprimiertem Text-Encoder (int8). Auf dem Mac rechnet es über Metal auf den Grafikkernen.
- Für Macs mit Apple Silicon und 16 GB gebaut. Die Engine läuft nur, während ein Clip entsteht, und wird danach beendet,
  dann ist der Arbeitsspeicher sofort wieder frei („Nach jedem Clip beenden“, Standard).
- Einrichten: einmal **„Engine einrichten“** klicken. Lädt ca. 9 GB (Engine + Modell), belegt ca. 13 GB im Ordner `~/AKM-KI`.
  Abgebrochene Downloads werden beim nächsten Klick fortgesetzt. Zum Entfernen einfach den Ordner löschen.
- Vorlagen für Andy Kay, Comrade East, AK UNIT, PHASE//FORGE und die Zombie-Disco (kindgerecht, ohne Grusel).
- Formate 16:9, 9:16, 1:1; Entwurf (schnell) oder Standard (480p); 1 bis 5 Sekunden bei 16 Bildern pro Sekunde.
- Fertige Clips: „Im Visualizer verwenden“ setzt den Clip dort als Hintergrund, „Speichern“ legt eine MP4-Datei ab.
- Schwarze oder fleckige Bilder: „Sicherer Modus“ anhaken (rechnet in voller Genauigkeit, braucht mehr Speicher).
- Das Skript dazu liegt in `desktop/ki/setup.sh` und kann auch im Terminal laufen: `bash desktop/ki/setup.sh`.

## AKM Zombie-Disco

Im Menü unter **Zombie-Disco** oder direkt unter `…/zombie/`. Ein kleines Filmstudio für Kinder, komplett aus Code, ohne KI.

- Vier Szenen: Friedhof, Spukschloss-Disco, Kürbisfeld, Mondstrand
- 1 bis 6 freundliche Cartoon-Zombies mit Hüten, Kronen und Kopfhörern; Name der Hauptfigur erscheint im Vorspann
- Sieben Tänze (Zombie-Arme, Wackel-Tanz, Hüpfen, Drehung, Klatschen, Kopf-Wackler, Seitenschritt), dazu Solo-Auftritte der Hauptfigur
- Ablauf: Vorspann → Zombies kommen aus dem Boden → Tanz → Finale mit Konfetti → Ende
- Eingebaute, frei nutzbare Gruselparty-Musik (live erzeugt) oder ein eigenes Lied mit „Tempo antippen“
- Export als Video in 16:9, 9:16 und 1:1, direkt auf die Festplatte
- Kindgerecht: kein Blut, keine Gruselgesichter, keine Lichtblitze

## AKM Commerce Studio (Onlineshops)

Im Menü unter **Shop-Studio** oder direkt unter `…/shop/` (z. B. https://kanne242.github.io/Andy-K./shop/).
Grundgerüst für jeden Shop, ob eigener (ESW Streetwear, Musik, Handwerker-Tools) oder Kundenshop. Ein Projekt pro Shop.

- **Vorlagen je Branche:** Streetwear/Fashion, Musik & Releases, Handwerk & Werkzeug, Digitale Produkte, Kundenshop allgemein.
  Jede bringt Kategorien, Richtwerte (Conversion, Bestellwert, Retouren) und Branchen-Tipps mit.
- **Shop-Aufbau:** Projektdaten, Kategorien, Produkte mit Preis, Einkauf, Bestand und Netto-Marge, Preis-Rechner für die Wunschmarge.
- **Kennzahlen:** Monatswerte eintragen (Besucher, Warenkörbe, Checkouts, Bestellungen, Umsatz, Werbung, Retouren, Besucherquellen)
  oder per CSV einfügen. Daraus: Conversion-Rate, Ø Bestellwert, Abbruchquoten, Umsatz je Werbe-Euro, Retourenquote.
- **Analyse & Maßnahmen:** Automatische Verbesserungsvorschläge nach Priorität mit geschätztem Umsatzpotenzial,
  Vergleich mit Richtwerten, Besucherquellen und Was-wäre-wenn-Rechner.
- **Launch-Check:** Checkliste mit deutschen/EU-Pflichten (Impressum, Widerruf, LUCID, GPSR, BFSG, Textilkennzeichnung,
  ElektroG …) plus Technik, Zahlung, Inhalte und Marketing. Keine Rechtsberatung.
- **Kundenbericht:** Präsentationsansicht zum Drucken oder als PDF, oder als Text kopieren.
- **Sichern / Laden:** Alle Projekte als JSON-Datei sichern und auf einem anderen Gerät wieder laden. Die Daten liegen nur im Browser.

## AKM Reader (EPUB)

Im Menü unter **E-Books** oder direkt unter `…/epub/` (z. B. https://kanne242.github.io/Andy-K./epub/).

- **EPUB öffnen** (oder Datei ins Fenster ziehen). Die Bücher bleiben auf dem Gerät, Leseposition wird gespeichert.
- Blättern: Pfeiltasten, Steuerkreuz der Fernbedienung, Wischen oder die Pfeile am Rand. Tippen in die Mitte blendet die Leisten aus.
- **▶ Vorlesen:** Enthält das Buch eine Hörfassung (EPUB 3 Media Overlays, ♪ am Cover), wird die Aufnahme abgespielt
  und der Text läuft markiert mit. Sonst liest die Sprachausgabe des Geräts Satz für Satz vor (Stimme und Tempo unter **Aa**).
- **Ab Kapitel 1:** Cover, Titel, Impressum, Inhaltsverzeichnis, Widmung und Vorwort werden übersprungen, beim ersten Öffnen
  und beim Vorlesen (umschaltbar unter **Aa → Vorspann überspringen**). Standardstimme: automatisch die beste männliche Stimme.
- Darstellung: Schriftgröße, Dunkel/Sepia/Hell, Schriftart, Seiten- oder Scroll-Ansicht.
- Nur DRM-freie EPUBs (z. B. eigene Bücher, Gutenberg, Verlage mit Wasserzeichen). Kopiergeschützte Shop-Bücher (Adobe DRM, Apple Books) lassen sich nicht öffnen.

**iPhone / iPad:** In Safari öffnen, Teilen → „Zum Home-Bildschirm“. EPUB-Dateien müssen in der **Dateien**-App liegen
(z. B. iCloud Drive oder „Auf meinem iPhone“). Bücher aus der Apple-Books-App sind dort nicht erreichbar.
Vorlesen funktioniert mit den deutschen iOS-Stimmen. Bessere Stimmen lassen sich unter Einstellungen → Bedienungshilfen →
Gesprochene Inhalte → Stimmen → Deutsch laden, z. B. eine männliche Stimme in der Variante „Erweitert“ oder „Premium“.
Der Reader wählt sie danach automatisch aus.

## Fire TV und Android TV

**Direkter Download (immer die neueste Version):**
https://github.com/Kanne242/Andy-K./releases/latest/download/AKMTube.apk

1. **Fire TV:** Einstellungen → Mein Fire TV → Entwickleroptionen → „Apps unbekannter Herkunft“ aktivieren.
   Falls die Entwickleroptionen fehlen: Einstellungen → Mein Fire TV → Info → 7× auf den Gerätenamen klicken.
2. Die App **Downloader** (von AFTVnews) aus dem Amazon App Store installieren.
3. In Downloader den Link oben eingeben, danach auf „Installieren“ klicken.
   Tipp: Unter aftv.news kannst du dir einen kurzen Zahlencode für den Link erstellen, das tippt sich am TV leichter.
4. **Android TV / Google TV:** genauso über Downloader, alternativ per `adb install AKMTube.apk`.
5. **Updates:** Den gleichen Link erneut laden und installieren. Die Bibliothek bleibt erhalten.

Die APK läuft auch auf Android-Handys.

### App-Schlüssel (einmalig, für reibungslose Updates)
Damit jede neue Version sich über die alte installieren lässt, braucht der Build einen festen Schlüssel.
Er liegt **nicht** im Repo, sondern als verschlüsseltes Secret:
Repo → Settings → Secrets and variables → Actions → „New repository secret“:
- `AKM_KEYSTORE_BASE64`: der Inhalt der Datei `akmtube.keystore.base64.txt`
- `AKM_KEYSTORE_PASSWORD`: das zugehörige Passwort

Ohne diese Secrets wird mit einem wechselnden Debug-Schlüssel signiert. Dann musst du vor jedem Update die alte App deinstallieren.

## Browser-Version (GitHub Pages)

Adresse: **https://kanne242.github.io/Andy-K./**
Einmalig aktivieren: Repo → Settings → Pages → „Build and deployment“ → Source: **GitHub Actions**.
Danach wird die Web-App bei jeder Änderung automatisch aktualisiert.
Am Handy die Adresse öffnen und „Zum Startbildschirm hinzufügen“ wählen.

## AKM-Katalog (deine Releases)

In `web/catalog.json` trägst du deine Releases ein. Beim nächsten Start erscheinen sie auf jedem Gerät:

```json
{ "id": "phaseforge", "name": "PHASE//FORGE", "items": [
    { "url": "https://youtu.be/VIDEO-ID" },
    { "url": "https://www.youtube.com/playlist?list=PL…", "title": "PHASE//FORGE – Alle Releases" },
    { "url": "https://deinserver.de/previews/track-01.mp3", "title": "Track 01 (Club Master Preview)" }
] }
```

Unter `"channels"` ist dein Kanal `@andykaymusic242` eingetragen. Die Uploads erscheinen, sobald ein Sync-Server oder API-Key eingerichtet ist.
Was du in der App löschst, kommt durch den Katalog nicht wieder zurück.

## Eigene Audio- und Videodateien

- **Per Link (auf allen Geräten):** Datei auf den eigenen Webspace (HTTPS) oder in Dropbox legen und den Link unter „Hinzufügen“ einfügen.
  Dropbox-Freigabelinks werden automatisch in Direktlinks umgewandelt.
- **Vom Gerät:** „Hinzufügen → Dateien auswählen…“. Die Datei bleibt auf diesem Gerät und wird nicht synchronisiert.
- Formate: MP3, M4A/AAC, WAV und MP4 laufen überall. FLAC, OGG und WebM laufen auf Android und Fire TV ab etwa Fire OS 6 sowie in Chrome und Firefox.
  AIFF spielt nur Safari ab. Für Pre-Vinyl- und Club-Master also am besten WAV oder FLAC.

## Sync zwischen Geräten einrichten (einmalig, ca. 10 Minuten)

**Variante A: Cloudflare (kostenlos, empfohlen)**
1. Ein kostenloses Konto auf cloudflare.com anlegen. Node.js muss auf dem PC installiert sein.
2. Im Ordner `server/` ausführen:
   ```bash
   npx wrangler login
   npx wrangler kv namespace create SYNC      # ausgegebene id in wrangler.toml eintragen
   npx wrangler deploy                         # zeigt die Adresse, z. B. https://akmtube-sync.<name>.workers.dev
   ```
3. Die Adresse in `web/config.js` bei `syncUrl` eintragen. Dann muss sie auf keinem Gerät mehr eingetippt werden.

**Variante B: eigener Server:** `node server/node-server.js` (Node 18+), betrieben hinter HTTPS.

**Geräte koppeln:** Am TV unter Einstellungen → Sync „Neuen Code erzeugen“ wählen. Den Code (z. B. `ABCD-EFGH-JKLM`) am Handy eingeben und „Verbinden“ drücken.
Danach gleichen sich Bibliothek, Favoriten, Weiterschauen und der API-Key automatisch ab. So musst du den langen API-Key nie am TV eintippen.
Der Code ist der Schlüssel zu deinen Daten, also nicht öffentlich teilen.

## Kanal-Uploads ohne API-Key

Ist ein Sync-Server eingerichtet, holt er die **neuesten 15 Uploads** deines Kanals über den öffentlichen YouTube-Feed. Dafür brauchst du **keinen API-Key**.
Die Uploads werden anhand des Titels automatisch auf Andy Kay, Comrade East, AK UNIT und PHASE//FORGE verteilt (Regeln in `web/catalog.json`).
Mit einem API-Key lädt die App stattdessen bis zu 50 Uploads, und die YouTube-Suche ist freigeschaltet.

## YouTube-API-Key (optional, kostenlos)

1. https://console.cloud.google.com → neues Projekt anlegen
2. „YouTube Data API v3“ aktivieren → Anmeldedaten → API-Schlüssel erstellen
3. In AKM Tube unter **Einstellungen** eintragen

Das kostenlose Kontingent reicht für den privaten Gebrauch locker aus (etwa 100 Suchen pro Tag).

## Bedienung am TV

| Taste | Übersicht | Player |
|---|---|---|
| Steuerkreuz | Navigieren | Leiste sichtbar: Buttons wählen. Leiste ausgeblendet: ◀ ▶ spult 10 s |
| OK | Öffnen | Play/Pause |
| Zurück | Zur Startseite / ins Menü | Player schließen |
| ⏯ ⏪ ⏩ | – | Play/Pause, ±30 s |

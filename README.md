# Shot Online Caddie

Rechner für Abschlag, Chip und Putt in Shot Online. Du gibst die Werte aus dem Spiel ein oder lädst einen Screenshot hoch. Die App nennt Schläger, Kraft in Prozent und wohin du zielen musst.

## Herunterladen

- **Windows:** `Shot-Online-Caddie.exe` unter **Releases** laden und starten, ohne Installation. Die Datei ist nicht signiert, deshalb kann Windows beim ersten Start warnen.
- **Handy oder Browser:** GitHub Pages für den Ordner `/docs` einschalten (Settings → Pages → Branch `main`, Ordner `/docs`), die Seite öffnen und „Zum Startbildschirm hinzufügen“ wählen.

## So geht's

1. Unter **Meine Werte** die Weite deiner Schläger bei 100 % eintragen. Fürs Putten ist das nicht nötig.
2. Im Spiel einen Screenshot machen und in der App mit Strg+V einfügen, hineinziehen oder über **Foto auslesen** laden.
3. Gelb umrandete Werte prüfen, vor allem das Minus bei der Höhe. Den Windpfeil selbst einstellen.
4. Den Schlag wie angezeigt spielen.

Damit die App Ziel-Klicks nennen kann, misst du sie einmal unter **Meine Werte**. In der Windows-App hält Strg+T das Fenster im Vordergrund. Im Spiel hilft dafür der Fenstermodus.

## Was gesichert ist und was geschätzt

| Wert | Herkunft |
| --- | --- |
| Putt-Kraft je Yard | Tabellen aus der [SOPedia](https://sopedia.mywikis.eu/wiki/Putter_Charts) |
| Putt bergauf +1 %, bergab −2 % je 0,1 m | SOPedia |
| Schlägerweiten | deine eigenen Werte |
| Wind, Höhe bei langen Schlägen, Quergefälle | **geschätzt**, unter „Meine Werte“ änderbar |

Mit **Schlag merken** gleicht die App Abweichungen je Schläger aus.

Fotos und Werte bleiben auf deinem Gerät. Die App greift nicht auf das Spiel zu.

## Entwickeln

```
npm install
npm test
npm start
npm run dist
```

Ein Tag wie `v1.0.0` baut die Windows-App und legt sie als Release ab.

Inoffizielles Fanprojekt, nicht mit den Betreibern von Shot Online verbunden. Texterkennung: [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0).

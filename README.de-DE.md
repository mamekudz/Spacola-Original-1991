# Spacola 1991

**[Spacola auf GitHub Pages im Browser spielen](https://mamekudz.github.io/Spacola-Original-1991/?lang=de-DE)**

Diese Browserfassung ist noch in Entwicklung. Einige Funktionen fehlen, und manche Spielabläufe weichen noch vom Atari-ST-Original von 1991 ab.

[English](README.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Русский](README.ru-RU.md) · [简体中文](README.zh-CN.md)

Fliege Frachtaufträge in 64 Sternsystemen. Diese Browserfassung rekonstruiert das monochrome Atari-ST-Spiel von 1991.

F1 öffnet die Systemkarte. Ziele mit der Maus, feuere mit der linken Taste und gib mit der rechten Schub. Auf Handy und Tablet ziehst du zum Zielen den Finger über das Flugfeld und nutzt die Tasten unter dem Cockpit.

Zum lokalen Spielen genügt ein statischer HTTP-Server mit `docs/` als Stammverzeichnis. GitHub Pages verwendet denselben Ordner auf `main`. Die Originaleffekte und der Triebwerkston sind enthalten. Klicke auf das Titelbild, um die Titelmusik zu starten, falls dein Browser die automatische Wiedergabe blockiert.

**Für eine Darstellung nahe am Atari-Original empfehlen wir 70 Hz, sofern dein Monitor diese Einstellung unterstützt.** Auf dem monochromen SM124 mit 71,2 Hz wechselte Spacola das Bild normalerweise bei jedem zweiten vertikalen Rücklauf. Das ergibt rund 35,6 Spielbilder pro Sekunde. Der Browser misst den Bildschirmtakt. Liegt ein ganzzahliges Vielfaches der gemessenen Bilddauer innerhalb von 2 % der ursprünglichen Spielbilddauer, übernimmt er diesen Rhythmus. Bei 70 Hz steht jedes Spielbild genau zwei Monitorbilder lang (35 Spielbilder/s, rund 1,7 % langsamer). Bei 60 Hz bleibt das Spieltempo bei 35,6 Bildern/s. Manche Bilder stehen einen, andere zwei Bildschirmtakte lang. Dadurch kann Bewegung leicht ungleichmäßig wirken.

Bei 60 Hz kannst du **Gleichmäßige 30 fps** einschalten. Jedes Spielbild bleibt genau zwei Bildschirmaktualisierungen sichtbar. Dadurch läuft das Spiel gleichmäßiger und rund 16 % langsamer. Ein weiterer Klick stellt das Originaltempo wieder her. Die Option ist anfangs aus. Der Browser merkt sich deine Wahl. Bei 70 Hz verwenden beide Einstellungen 35 Spielbilder pro Sekunde.

[Sternenatlas (PDF)](https://mamekudz.github.io/Spacola-Original-1991/)

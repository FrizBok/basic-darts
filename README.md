# Basic Darts

Darts-Zähler für zu Hause: Du tippst auf dem Handy, der Punktestand steht auf dem Tablet. Läuft als ein Docker-Container im eigenen Netz, ohne Benutzerkonten und ohne Internet.

![Anzeige auf dem Tablet](docs/anzeige-x01.png)

## Starten

Du brauchst Docker (Docker Desktop, Linux oder den Container Manager auf einer Synology).

```sh
git clone https://github.com/FrizBok/basic-darts.git
cd basic-darts
docker compose up -d --build
```

Danach ist das Tool unter `http://<IP-des-Computers>:8080` erreichbar. Die IP zeigt unter Windows `ipconfig` (IPv4-Adresse). Alle Geräte müssen im selben WLAN sein. Fragt die Windows-Firewall, erlaube den Zugriff für private Netzwerke.

1. **Tablet:** `http://<IP>:8080/anzeige` öffnen. Dort erscheint ein QR-Code.
2. **Handy:** QR-Code scannen, Spieler anlegen, Spiel starten.

Das Zeichen unten links schaltet die Anzeige auf Vollbild und zurück. Als App auf dem Startbildschirm läuft beides immer ohne Browserleiste:

- **iPhone und iPad:** in Safari „Teilen“ und „Zum Home-Bildschirm“.
- **Android:** in Chrome „Als App installieren“ antippen, auf dem Handy unter „Mehr“, auf dem Tablet unter dem QR-Code. Das geht nur über HTTPS mit gültigem Zertifikat, also zum Beispiel über die eigene Domain. Die Anzeige startet dann von selbst im Vollbild.

 Damit das Tablet über HTTP nicht einschläft, schalte in seinen Einstellungen die automatische Sperre aus. Über HTTPS hält die Seite den Bildschirm selbst wach.

## Was es kann

- **X01:** 101, 301, 501, 701 mit Single, Double oder Master out, Single oder Double in, Legs, Checkout nach den gängigen Profi-Wegen als einzelne Kacheln unter der Punktzahl, grau, wenn man gerade nicht checken kann
- **Cricket:** Standard und Cut-throat, mit Legs
- **Checkout-Training:** Jede Runde ein vorgegebener Rest (leicht bis 60, mittel bis 100, schwer bis 170), drei Darts zum Ausmachen, allein oder zu mehreren
- **Ansagen:** Das Tablet spricht Punkte und auf Wunsch den Rest, pro Board unter „Mehr“ einstellbar. Nach jedem Laden der Anzeige einmal „Ansagen einschalten“ antippen, vorher erlaubt der Browser keinen Ton
- **Stimmen:** Frau oder Mann, pro Board. Der Server spricht selbst (Supertonic 3, Lizenz OpenRAIL-M), ohne Cloud-Dienst. Das braucht rund 300 MB Arbeitsspeicher, sobald die Ansagen an sind. Zahlen werden einmal vorab erzeugt und gespeichert
- **Sprache:** Deutsch oder Englisch, auf jedem Gerät für sich unter „Mehr“, auf dem Tablet auf der Startseite der Anzeige. Die Ansagen folgen der Sprache des Tablets
- **Bestenliste und Vergleich:** Siege, Average, 180er, höchster Checkout, bestes Leg, Trainingsquote und direkter Vergleich zweier Spieler
- Mehrere Boards mit eigenen Spielen gleichzeitig, jedes Tablet zeigt sein Board
- Ist einer fertig, könnt ihr wählen: Die übrigen spielen um die weiteren Plätze weiter, oder ihr hört auf. Sieg und gewonnenes Leg zählen nur für Platz 1
- 1 bis 8 Spieler je Spiel, Zurück, Korrigieren des letzten Darts (im Menü), Revanche
- Jede Eingabe und jedes Zurück erscheint sofort auf allen Geräten
- **Statistik:** Average, erste 9 Darts, Doppelquote, höchster Checkout, bestes Leg, 180er, Treffer pro Runde, Trefferkarte und Verlauf
- **Farben:** Rot, Blau, Grün, Lila, Orange, Gold, für jedes Board einzeln

„Weiter“ beendet eine Aufnahme und zählt die übrigen Darts als daneben.

| Eingabe | Cricket | Statistik | Farben |
|---|---|---|---|
| ![Eingabe X01](docs/eingabe-x01.png) | ![Eingabe Cricket](docs/eingabe-cricket.png) | ![Statistik](docs/statistik.png) | ![Farben](docs/farben.png) |

## Mehrere Spiele gleichzeitig

Unter „Mehr“ fügst du Boards hinzu und benennst sie. An jedem Board läuft ein eigenes Spiel.

- **Tablet:** Beim ersten Öffnen von `/anzeige` das Board antippen. Das Tablet merkt es sich und zeigt danach jedes neue Spiel an diesem Board. Wechseln geht über den Namen oben rechts. Fest verlinken kannst du es mit `/anzeige?board=2`.
- **Handy:** Den QR-Code auf dem Tablet scannen, dann gehört es zum selben Board. Von Hand geht es im Spiel über „Menü“ und „Board wechseln“.

Gibt es nur ein Board, taucht die Auswahl nirgends auf. Jedes Board hat seine eigene Farbe, wählbar unter „Mehr“. Spieler und Statistik gelten für alle Boards.

## Kamera am Board (experimentell)

Ein Handy auf einem Stativ erkennt die Darts und trägt sie ein. Öffne dafür in der App „Mehr“ und dann „Kamera am Board“.

1. Etwa einen Meter vor dem Board aufstellen, **schräg von der Seite oder von unten**. Von vorn verdeckt der Dart seine eigene Spitze.
2. Darts ziehen, „Board suchen“ tippen und prüfen, ob das Netz auf den Drähten liegt. Sonst die vier Punkte verschieben.
3. Erkennung starten und werfen. Nach dem Ziehen der Darts ist automatisch der nächste Spieler dran.

Grenzen:

- Getestet wurde bisher **nur mit künstlich berechneten Bildern**, nicht an einem echten Board. Dort stimmten 46 von 48 Feldern. In echt ist die Quote vermutlich niedriger, je nach Licht, Winkel und Kamera.
- Das Board braucht rote und grüne Ringe, die 20 muss oben sein.
- Darts, die dicht hinter einem anderen stecken, kann eine einzelne Kamera nicht sehen. Einen falschen Dart berichtigst du im Menü mit „Letzten Dart korrigieren“.
- Fliegen alle drei Darts am Board vorbei, tippe „Weiter“.

### Zertifikat

Der Browser gibt die Kamera nur über HTTPS frei. Der Container stellt sich dafür selbst ein Zertifikat aus, vor dem der Browser warnt. In Safari genügt „Details einblenden“ und „diese Website öffnen“, in Chrome „Erweitert“ und „Weiter“.

Ohne Warnung geht es auf dem iPhone so: `http://<IP>:8080/zertifikat` öffnen, das Profil unter Einstellungen, Allgemein, VPN & Geräteverwaltung installieren und danach unter Allgemein, Info, Zertifikatsvertrauenseinstellungen einschalten. Auf Android die Datei laden und in den Einstellungen unter Sicherheit als CA-Zertifikat installieren, der genaue Weg hängt vom Hersteller ab. Der private Schlüssel dazu liegt nur im Datenspeicher deines Containers. Wer ihn hat, könnte sich gegenüber deinem Handy als beliebige Website ausgeben, also gib den Datenspeicher nicht weiter.

## Eigene Domain über nginx

Beispiel für `basic-darts.fl-tecmedia.de`. Der Proxy spricht den Container über HTTP auf Port 8080 an, Port 8443 wird dafür nicht gebraucht.

1. Im Ordner `basic-darts` eine Datei `.env` mit diesen Zeilen anlegen und den Container mit `docker compose up -d --build` neu starten. QR-Code und Kamera-Link zeigen dann auf die Domain.

   ```
   PUBLIC_URL=https://basic-darts.fl-tecmedia.de
   DARTS_PASSWORD='euer-gemeinsames-passwort'
   ```

2. Den Proxy einrichten.

   **Nginx Proxy Manager:** neuer Proxy Host mit der Domain, Schema `http`, Port `8080` und als Ziel die IP des Docker-Rechners. Läuft der Proxy Manager als Container auf demselben Server, ist das Ziel `172.17.0.1`. „Cache Assets“ bleibt aus. Unter SSL ein Let's-Encrypt-Zertifikat anfordern und „Force SSL“ einschalten. Eine „Access List“ ist nicht nötig.

   **nginx ohne Oberfläche:** Vorlage [docs/nginx.conf](docs/nginx.conf).

Setz bei einer öffentlich erreichbaren Domain immer ein Passwort. Ohne kann **jeder, der die Adresse kennt,** mitschreiben und Spiele löschen.

**Auf einem gemieteten Server** (Contabo, Hetzner und so weiter) gehört eine weitere Zeile in die `.env`:

```
BIND_ADDRESS=172.17.0.1
```

Docker öffnet Ports sonst für das ganze Internet, auch an einer Firewall wie `ufw` vorbei. Mit der Zeile kommt nur noch der Proxy auf demselben Server heran. Läuft nginx dort ohne Docker, gilt in der Vorlage ebenfalls `172.17.0.1` statt `127.0.0.1`. Zu Hause bleibt der Eintrag leer.

Mit dem gültigen Zertifikat der Domain entfällt die Warnung des Browsers bei der Kamera, und das Tablet bleibt von selbst wach.

## Passwort

Mit `DARTS_PASSWORD` in der `.env` fragt das Tool nach einem gemeinsamen Passwort, ohne Benutzernamen und Konten. Nimm mindestens 6 Zeichen, bei einer öffentlichen Domain besser 12 oder mehr, und lass die einfachen Anführungszeichen stehen.

- „Angemeldet bleiben“ gilt ein Jahr und verlängert sich bei jedem Öffnen. Ohne den Haken endet die Anmeldung mit dem Browser, spätestens nach zwölf Stunden.
- Eine App auf dem Home-Bildschirm fragt einmal selbst nach dem Passwort, auf dem iPhone und iPad auch dann, wenn Safari schon angemeldet ist.
- Ein neues Passwort meldet alle Geräte ab. So sperrst du jemanden aus.
- Nach 20 Fehlversuchen ist die Anmeldung zehn Minuten gesperrt. Wer schon angemeldet ist, spielt weiter.

Bleibt `DARTS_PASSWORD` leer, gibt es keine Anmeldung.

## Einstellungen

Ports oder eine feste Adresse änderst du in `.env` (Vorlage: `.env.example`).

Die Daten liegen im Docker-Volume `basic-darts_darts-data` und überstehen Updates. `docker compose down -v` löscht sie.

```sh
# Sicherung
docker cp basic-darts:/data ./darts-sicherung
# Update
git pull && docker compose up -d --build
```

Gib die Ports 8080 und 8443 nicht im Router nach außen frei, sondern nutze für den Zugriff von außen einen Proxy mit HTTPS und setz ein Passwort.

## Entwickeln

Node 22 oder neuer: `npm install`, `npm start`, `npm test`. `src/engine.js` enthält die Regeln, `public/vision.js` die Kameraerkennung.

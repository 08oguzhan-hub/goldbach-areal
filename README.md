# Goldbach Areal

Adresse: https://08oguzhan-hub.github.io/goldbach-areal/ (Gäste), personal.html (Personal), admin.html (Admin)

Eine App für alle Geschäfte am Goldbach Areal: Köz Steak & More, Köz Restaurant & Café, Eis Café am Goldbach, Goldbach Supermarkt, Rubin Gold Diamond, Köz Döner & Tantuni.

Drei Seiten:

| Seite | Für wen | Was |
|---|---|---|
| `index.html` | **Gäste** | Startseite mit Angeboten und Neuigkeiten aller Geschäfte, eigenes Feld pro Geschäft (Speisekarte bzw. Preise, Angebote, Info, Reservieren), Bestellen am Tisch. Deutsch und Türkisch. |
| `personal.html` | **Personal** (Tablet in Küche oder Theke) | Bestellungen des eigenen Geschäfts live mit Ton: annehmen, fertig melden, ablehnen. |
| `admin.html` | **Admin** | Angebote, Neuigkeiten, Speisekarten, Preise und Infos pflegen; Tisch-QR-Codes drucken; Schlüssel verwalten und Personal-Geräte einrichten. |

- `data.json`: alle Inhalte. Wird über admin.html gespeichert (GitHub-Schlüssel nötig). **Die Speisekarten und Preise sind Beispieldaten**, bis die Geschäfte sie ersetzen.
- `lib/`: gemeinsamer Code und Design für Personal und Admin, QR-Code-Bibliothek (MIT).

## Einrichten
1. admin.html öffnen → Zugang: GitHub-Schlüssel eintragen (zum Speichern).
2. Zugang: für jedes Restaurant „Erzeugen“ (Tisch-Schlüssel).
3. Zugang → „Personal-Gerät einrichten“: den QR-Code mit dem Tablet des Personals scannen. Die Personal-Seite öffnet sich fertig eingerichtet.
4. QR-Codes: Tische eingeben, drucken, auf die Tische stellen.

## Bestellen am Tisch
- Jeder Tisch bekommt einen QR-Code (admin.html → QR-Codes). Er ist mit einem Geheimschlüssel des Geschäfts unterschrieben.
- Nur wer den QR-Code scannt, kann bestellen, und nur beim Geschäft dieses Tisches. Die Freigabe gilt 3 Stunden (`bestellung.tischMinuten`). Ohne Scan lassen sich Speisekarten und Preise nur ansehen.
- Bestellungen gehen über [ntfy.sh](https://ntfy.sh) (kostenloser Push-Dienst, ohne Konto) an personal.html. Das Personal nimmt an, meldet „fertig“ oder lehnt ab, und der Gast sieht den Status live.
- personal.html prüft die Unterschrift: Bestellungen mit gefälschter Tischnummer werden als „Ungültiger QR-Code“ markiert. Jedes Personal-Gerät braucht dafür den Schlüssel (siehe „Einrichten“, Schritt 3).

## Angebote-Benachrichtigungen
Gäste folgen Geschäften (Glocke). Neue Angebote werden gemeldet, sobald die App geöffnet wird und live, solange sie offen ist. Wird die App installiert (Chrome/Android), prüft sie zusätzlich im Hintergrund. Echte Push-Nachrichten bei geschlossener App auf allen Handys (auch iPhone) brauchen später einen eigenen Push-Server.

## Später
Reservierung mit E-Mail-Bestätigung (das Feld „Reservieren“ ist schon da und zeigt „kommt bald“).

Hinweis: admin.html und personal.html sind nicht mit Passwort geschützt. Speichern geht nur mit GitHub-Schlüssel, Bestellungen enthalten keine persönlichen Daten. Die Adressen nicht an Gäste weitergeben.

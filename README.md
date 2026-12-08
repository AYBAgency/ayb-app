# AYB

Tablet-app voor vakmensen: meten, ontwerpen met de klant, offerte en handtekening aan tafel.

## Starten
```
npm install
npm run dev        # ontwikkelen in de browser
SINGLE=1 npm run build   # één los HTML-bestand in dist/ (voorbeeld om te delen)
```

## Opbouw
- `src/data/trades.ts` – vakgebieden met standaardprijzen
- `src/devices/` – adapterlaag voor meettoestellen (laser, scanner, drone, zelf ingeven). Nieuw merk = nieuwe adapter, de rest van de app blijft gelijk.
- `src/devices/ble/` – rechtstreekse Bluetooth-lasers: protocollen per merk (Leica, Bosch, Mileseey en klonen, Stanley), leermodus voor onbekende merken, gesimuleerde lasers en tests (`npm test`)
- `src/store.ts` – account en klanten (lokaal bewaard)
- `src/screens/` – schermen: aanmelden, start, klanten, instellingen, account

## Volgende stappen
1. Na het adres: luchtfoto (Digitaal Vlaanderen / PDOK) en 3D-dak of plattegrond
2. Meten met testlaser en zelf ingeven
3. Wensen, offerte, handtekening
4. Capacitor-verpakking voor iPad en Android (Bluetooth-lasers)

## Echte app (iPad en Android)
De app wordt verpakt met Capacitor. De browserversie is enkel een voorbeeld tijdens het bouwen.
```
npm run build && npx cap sync
npx cap open android   # Android Studio
npx cap open ios       # Xcode (enkel op een Mac)
```
- Android: GitHub bouwt bij elke wijziging een test-APK (tab Actions → "Android-app bouwen" → AYB-android-testversie).
- iPad: vraagt een Apple Developer-account (99 USD/jaar) en een Mac (of een Mac in de cloud) om te ondertekenen en via TestFlight te verdelen.
- Lasers: in de app zoekt `src/devices/detect.ts` voortdurend via Bluetooth en herkent de laser zodra hij aangaat.

## Prijslijsten van leveranciers
- In Leveranciers: Excel, CSV of PDF van de leverancier inlezen; de app herkent artikelcode, omschrijving, eenheid, prijs en korting en toont wat duurder, goedkoper, nieuw of weg is.
- Eigen mailadres per vakman (`<code>@prijzen.ayb.agency`): de AYB-server ontvangt de mail zelf (`server/api/src/inbox.ts`) en de app haalt ze op met de login. Eenmalig in Cloudflare: Email Routing aan op het subdomein `prijzen.ayb.agency`, catch-all → Worker `ayb-api`. (`server/mail-inbox` is de oude losse dienst, niet meer nodig.)

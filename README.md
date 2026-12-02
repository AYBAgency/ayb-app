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
- `src/store.ts` – account en klanten (lokaal bewaard)
- `src/screens/` – schermen: aanmelden, start, klanten, instellingen, account

## Volgende stappen
1. Na het adres: luchtfoto (Digitaal Vlaanderen / PDOK) en 3D-dak of plattegrond
2. Meten met testlaser en zelf ingeven
3. Wensen, offerte, handtekening
4. Capacitor-verpakking voor iPad en Android (Bluetooth-lasers)

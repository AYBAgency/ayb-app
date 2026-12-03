# AYB-server

Kleine server op Cloudflare Workers (gratis plan): D1-database, KV-opslag, mail via Resend, sms via Twilio.
Zonder server werkt de app gewoon lokaal; met server komen erbij: online account, ploeglogin (bedrijfscode + pincode),
een echte klantlink, mails en sms die vanzelf vertrekken en elke ochtend herinneringen voor late facturen.

## Hoe het werkt

- De vakman-app bewaart alles lokaal en stuurt een volledige kopie naar de server (`PUT /api/state`).
- Ploeg en klant sturen *gebeurtenissen* (inklokken, melding, handtekening, wijziging). De server bewaart die in D1
  en past ze toe op de kopie; de vakman-app haalt ze elke 20 seconden op (`/api/events`). Dezelfde code
  (`src/sync/events.ts`) draait op de server en in de app.
- De klant ziet geen inkoopprijzen of leveranciers; de ploeg ziet geen prijzen.
- Zonder `RESEND_KEY` of Twilio-sleutels komen berichten in testmodus in de lijst bij Account (niets verstuurd).

## Online zetten

Gebeurt vanzelf op GitHub bij elke nieuwe versie op `main` (`server/api/deploy.sh`), zodra deze GitHub-secrets bestaan:

| Secret | Waar |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → sjabloon "Edit Cloudflare Workers" + D1 Edit |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → Workers & Pages (rechts) |
| `RESEND_KEY` | resend.com → API Keys (domein ayb.agency eerst verifiëren) |
| `TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM` | twilio.com console; `TWILIO_FROM` is het nummer of de afzendernaam |

Optioneel: GitHub-variabele `API_URL` (bv. `https://api.ayb.agency`) als er een eigen domein aan de worker hangt.
Anders gebruikt de app het workers.dev-adres.

## Lokaal

```
cd server/api && npm ci
npx wrangler d1 execute ayb --local --file=schema.sql
VITE_API_URL=http://127.0.0.1:8787 npm run build --prefix ../..
npx wrangler dev --port 8787
```

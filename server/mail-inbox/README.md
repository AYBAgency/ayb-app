> **Niet meer nodig.** De AYB-server (`server/api/src/inbox.ts`) ontvangt de prijslijsten nu zelf. Zie de README in de hoofdmap.

# AYB mail-ontvangst voor prijslijsten

Elke vakman krijgt in de app een eigen adres: `prijzen+<code>@ayb.agency`.
Hij stuurt de mail met de prijslijst van zijn leverancier daarheen door.
Deze dienst bewaart de mail en bijlagen (Excel, CSV, PDF) 30 dagen.
De app haalt nieuwe mails op, leest de prijslijst in en toont wat er veranderd is.

## Eenmalig instellen (Cloudflare, gratis plan volstaat)
1. Domein `ayb.agency` in Cloudflare, met **Email Routing** aan.
2. In deze map: `npm install`, dan `npx wrangler kv namespace create INBOX` en het id in `wrangler.toml` zetten.
3. `npm run deploy` (geeft een adres zoals `https://ayb-mail-inbox.<naam>.workers.dev`).
4. Email Routing → Routing rules: adres `prijzen@ayb.agency` → actie **Send to a Worker** → `ayb-mail-inbox`.
   Zet onder Settings **Subaddressing** aan, zodat `prijzen+<code>@` ook binnenkomt.
5. In de app: bouwen met `VITE_INBOX_URL=<adres uit stap 3>`. Daarna verschijnt "Nu controleren" bij Leveranciers.

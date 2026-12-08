# AYB-server

Kleine server op Cloudflare Workers (gratis plan): D1-database en KV-opslag.
Zonder server werkt de app gewoon lokaal; met server komen erbij: online account, ploeglogin (bedrijfscode + pincode),
een echte klantlink en de koppeling met het facturatieprogramma van de vakman.

AYB verstuurt zelf niets (geen mails of sms van ayb.agency). Facturen en herinneringen vertrekken uit het eigen
facturatieprogramma van de vakman; andere berichten (klantlink, startdatum) uit zijn eigen mail- of sms-app.

## Hoe het werkt

- De vakman-app bewaart alles lokaal en stuurt een volledige kopie naar de server (`PUT /api/state`).
- Ploeg en klant sturen *gebeurtenissen* (inklokken, melding, handtekening, wijziging). De server bewaart die in D1
  en past ze toe op de kopie; de vakman-app haalt ze elke 20 seconden op (`/api/events`). Dezelfde code
  (`src/sync/events.ts`) draait op de server en in de app.
- De klant ziet geen inkoopprijzen of leveranciers; de ploeg ziet geen prijzen.

## Facturatieprogramma (`src/books.ts`)

Eerst (Boss: bijna alle vakmannen gebruiken Odoo of Billit): **Odoo** (BE en NL), **Billit** (BE), daarna **Teamleader** en **Moneybird**. Per programma:
- de vakman koppelt bij Instellingen: bij Odoo met zijn eigen adres + API-sleutel (geen partnerregistratie nodig;
  Odoo 19+ via JSON-2, ouder via /jsonrpc; alleen op het Odoo-abonnement "Custom"), bij de andere via OAuth;
- elke nieuwe factuur (voorschot na de handtekening, eindfactuur) wordt daar aangemaakt en verstuurd;
- herinneringen stelt de vakman in zijn eigen programma in;
- de server kijkt om de 3 uur overdag na wat betaald is en zet dat in AYB.

Odoo verstuurt de factuur met zijn eigen standaardmail (`account.email_template_edi_invoice`, pdf in bijlage); herinneringen via Odoo's opvolging.
Een Odoo-sleutel kan verlopen (max. 3 maanden in Odoo 19): dan toont Instellingen een melding om opnieuw te koppelen.

Toegangssleutels worden versleuteld bewaard (`BOOKS_KEY`, maakt `deploy.sh` één keer aan).
Facturen van vóór het koppelen gaan niet mee.

Nog na te kijken met een proefaccount per programma: exacte veldnamen van Teamleader (`invoices.send`),
het e-mailadres bij Billit (`Transporttype: SMTP`), en of Moneybird `prices_are_incl_tax` bij het aanmaken aanvaardt.
Volgende kandidaten: Exact Online (BE en NL), Robaws (bouw, BE), WeFact (NL), Octopus en Yuki (via de boekhouder).

## Ambassadeurs (`src/ambassadeurs.ts`)

Volgt de ambassadeursovereenkomst. Beheer > Ambassadeurs (alleen de oprichter): ambassadeur toevoegen (krijgt een code, bv. `JANP27`),
klanten per ambassadeur, maandafrekening en uitbetalingen.

- Website: `GET /api/ref/<CODE>` zegt of een code geldig is. Geef de onthouden `?ref=CODE` (90 dagen) mee bij `POST /api/register`
  als `ref` (en `refVia: 'link' | 'code'`). Achteraf kan een vakman die nog niets betaalde `POST /api/ref { code }` doen.
- Koppeling: laatste code telt zolang er niets betaald is; na de eerste betaling ligt ze vast. Eigen aanbreng (zelfde e-mail) telt niet.
- Commissie: 30% van wat de klant betaalt (excl. btw, na korting) in de eerste 24 maanden na zijn eerste betaling, daarna 10% zolang hij betaalt
  (instelbaar in `REGELS`). Geen commissie op hardware of eenmalige diensten. Klant langer dan 12 maanden weg: koppeling vervalt.
- Betalingen boeken: de Mollie-webhook van de website roept `recordPayment(env, { id: <mollie-id>, company, soort: 'abonnement', netto: <cent excl. btw>, betaaldOp, tot })`
  aan (dezelfde id twee keer telt één keer) en bij een terugbetaling `recordRefund(env, id, <cent>)`. Tot dan kan de oprichter een betaling met de hand boeken.
- Afrekening per maand: onder €50 schuift door, in december wordt alles uitbetaald.

## Online zetten

Gebeurt vanzelf op GitHub bij elke nieuwe versie op `main` (`server/api/deploy.sh`), zodra deze GitHub-secrets bestaan:

| Secret | Waar |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → sjabloon "Edit Cloudflare Workers" + D1 Edit |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → Workers & Pages (rechts) |
| `TEAMLEADER_ID`, `TEAMLEADER_SECRET` | marketplace.teamleader.eu → eigen integratie registreren |
| `BILLIT_ID`, `BILLIT_SECRET` | aanvragen bij support@billit.eu (eerst proefomgeving; `BILLIT_SANDBOX=1` als secret om daarmee te werken) |
| `MONEYBIRD_ID`, `MONEYBIRD_SECRET` | moneybird.com/user/applications/new |

Als terugkeeradres (redirect URI) geeft u bij elk programma: `https://<serveradres>/api/books/<teamleader|billit|moneybird>/callback`.

Optioneel: GitHub-variabele `API_URL` (bv. `https://api.ayb.agency`) als er een eigen domein aan de worker hangt.
Anders gebruikt de app het workers.dev-adres.

## Lokaal

```
cd server/api && npm ci
npx wrangler d1 execute ayb --local --file=schema.sql
VITE_API_URL=http://127.0.0.1:8787 npm run build --prefix ../..
npx wrangler dev --port 8787
```

Testen zonder echte programma's: zet in `.dev.vars` `BOOKS_KEY`, `TEAMLEADER_ID`/`_SECRET` en `BOOKS_MOCK=http://127.0.0.1:9999`
(een nepserver die de antwoorden nabootst).

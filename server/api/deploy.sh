#!/usr/bin/env bash
# Zet de AYB-server online op Cloudflare (gratis plan). Draait vanzelf op GitHub bij elke nieuwe versie op main.
# Nodig: CLOUDFLARE_API_TOKEN en CLOUDFLARE_ACCOUNT_ID.
# Optioneel, per facturatieprogramma: TEAMLEADER_ID/_SECRET, BILLIT_ID/_SECRET, MONEYBIRD_ID/_SECRET, EXACT_BE_ID/_SECRET, EXACT_NL_ID/_SECRET, OCTOPUS_SOFTWARE_HOUSE.
# Optioneel: RESEND_API_KEY (+ MAIL_FROM) om de bevestigingscode bij een nieuw account te mailen.
# Optioneel: APNS_KEY_P8 + APNS_KEY_ID (Apple-pushsleutel) voor pushmeldingen naar de iPhones.
# Optioneel: ANTHROPIC_API_KEY voor de AYB-assistent (pakket Bedrijf).
# Schrijft het serveradres naar $GITHUB_ENV (VITE_API_URL), zodat de app ermee gebouwd wordt.
set -euo pipefail
cd "$(dirname "$0")"
W="npx wrangler"

# 1. Database en opslag: aanmaken als ze er nog niet zijn, en hun id in wrangler.toml zetten
DB_ID=$($W d1 list --json | node -e 'const l=JSON.parse(require("fs").readFileSync(0));const d=l.find(x=>x.name==="ayb");process.stdout.write(d?d.uuid:"")')
if [ -z "$DB_ID" ]; then
  $W d1 create ayb >/dev/null
  DB_ID=$($W d1 list --json | node -e 'const l=JSON.parse(require("fs").readFileSync(0));process.stdout.write(l.find(x=>x.name==="ayb").uuid)')
fi
kv_id() { $W kv namespace list | node -e 'const l=JSON.parse(require("fs").readFileSync(0));const k=l.find(x=>x.title==="ayb-state");process.stdout.write(k?k.id:"")'; }
KV_ID=$(kv_id)
if [ -z "$KV_ID" ]; then $W kv namespace create ayb-state >/dev/null; KV_ID=$(kv_id); fi
sed -i "s/^database_id = .*/database_id = \"$DB_ID\"/; s/^id = .*/id = \"$KV_ID\"/" wrangler.toml

# 2. Tabellen (veilig om te herhalen)
$W d1 execute ayb --remote --file=schema.sql >/dev/null

# 3. Server online zetten (eerst met de app zonder adres, om het adres te kennen)
deploy() { $W deploy 2>&1 | tee /dev/stderr | grep -o 'https://[a-zA-Z0-9.-]*workers\.dev' | head -1; }
URL="${API_URL:-}"
if [ -z "$URL" ]; then
  (cd ../.. && npm run build >/dev/null)
  URL=$(deploy)
fi
[ -n "$URL" ] || { echo "Geen serveradres gevonden"; exit 1; }

# 4. Sleutels van de facturatieprogramma's (alleen wat er is; de rest staat in de app als "binnenkort")
for k in TEAMLEADER_ID TEAMLEADER_SECRET BILLIT_ID BILLIT_SECRET BILLIT_SANDBOX MONEYBIRD_ID MONEYBIRD_SECRET EXACT_BE_ID EXACT_BE_SECRET EXACT_NL_ID EXACT_NL_SECRET OCTOPUS_SOFTWARE_HOUSE RESEND_API_KEY MAIL_FROM APNS_KEY_P8 APNS_KEY_ID ANTHROPIC_API_KEY; do
  if [ -n "${!k:-}" ]; then printf '%s' "${!k}" | $W secret put "$k" >/dev/null; fi
done
# eigen sleutel om de toegang tot die programma's versleuteld te bewaren: één keer aanmaken, nooit vervangen
if ! $W secret list 2>/dev/null | grep -q 'BOOKS_KEY'; then
  node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64"))' | $W secret put BOOKS_KEY >/dev/null
fi

# 5. De app bouwen met het serveradres en opnieuw online zetten (de klantlink gebruikt dezelfde app)
(cd ../.. && VITE_API_URL="$URL" npm run build >/dev/null)
deploy >/dev/null
echo "Server online: $URL"
[ -n "${GITHUB_ENV:-}" ] && echo "VITE_API_URL=$URL" >> "$GITHUB_ENV"
exit 0

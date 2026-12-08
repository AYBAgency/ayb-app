// AYB mail-ontvangst voor prijslijsten (Cloudflare Email Worker).
// De vakman stuurt de mail van zijn leverancier door naar <bedrijfsnaam>-ayb-<code>@ayb.agency
// (oude adressen prijzen+<code>@ayb.agency blijven werken).
// Deze dienst bewaart de mail en bijlagen 30 dagen onder die code.
// De app haalt ze op via GET /inbox/<code>?since=<tijd>.
import PostalMime from 'postal-mime';

const MAX_FILE = 8 * 1024 * 1024; // 8 MB per bijlage
const KEEP = 60 * 60 * 24 * 30; // 30 dagen
const CODE = /^([a-z2-9]{10}|[a-z0-9-]{1,30}-ayb-[a-z2-9]{4}|ayb-[a-z2-9]{10})$/;

function codeFrom(address) {
  const local = String(address).split('@')[0].toLowerCase();
  const code = local.includes('+') ? local.split('+').pop() : local;
  return CODE.test(code) ? code : null;
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json',
};

export default {
  async email(message, env) {
    const code = codeFrom(message.to);
    if (!code) return message.setReject('Onbekend AYB-adres');
    const mail = await PostalMime.parse(message.raw);
    const files = (mail.attachments || [])
      .filter((a) => a.content && a.content.byteLength <= MAX_FILE)
      .map((a) => ({ name: a.filename || 'bijlage', type: a.mimeType || '', data: toBase64(a.content) }));
    const at = Date.now();
    const id = `${at}-${crypto.randomUUID().slice(0, 8)}`;
    const item = {
      id,
      at,
      from: message.from,
      subject: mail.subject || '',
      text: (mail.text || '').slice(0, 200000),
      files,
    };
    await env.INBOX.put(`${code}:${id}`, JSON.stringify(item), { expirationTtl: KEEP });
  },

  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/inbox\/([a-z2-9]{10})$/);
    if (!m || request.method !== 'GET') return new Response('{"error":"niet gevonden"}', { status: 404, headers: cors });
    const since = Number(url.searchParams.get('since') || 0);
    const list = await env.INBOX.list({ prefix: `${m[1]}:` });
    const mails = [];
    for (const k of list.keys) {
      const at = Number(k.name.split(':')[1].split('-')[0]);
      if (at <= since) continue;
      const v = await env.INBOX.get(k.name);
      if (v) mails.push(JSON.parse(v));
    }
    mails.sort((a, b) => a.at - b.at);
    return new Response(JSON.stringify({ mails }), { headers: cors });
  },
};

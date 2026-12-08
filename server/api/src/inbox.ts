/// <reference types="@cloudflare/workers-types" />
import PostalMime from 'postal-mime';

/**
 * Prijslijsten per mail: de vakman stuurt de mail van zijn leverancier door naar <code>@<inbox-domein>.
 * Cloudflare Email Routing (catch-all op dat domein → deze Worker) levert ze hier af.
 * We bewaren mail + bijlagen 30 dagen in KV; de app haalt ze op met zijn eigen login (GET /api/inbox).
 */
const MAX_FILE = 8 * 1024 * 1024; // 8 MB per bijlage
const KEEP = 60 * 60 * 24 * 30; // 30 dagen
const CODE = /^([a-z2-9]{10}|[a-z0-9-]{1,30}-ayb-[a-z2-9]{4}|ayb-[a-z2-9]{10})$/;

export interface InboxEnv { STATE: KVNamespace }
interface Mail { id: string; at: number; from: string; subject: string; text: string; files: { name: string; type: string; data: string }[] }

/** Code uit het adres; oude adressen prijzen+<code>@ blijven werken. */
export function codeFrom(address: string): string | null {
  const local = String(address).split('@')[0].toLowerCase();
  const code = local.includes('+') ? local.split('+').pop()! : local;
  return CODE.test(code) ? code : null;
}

const toBase64 = (buf: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof buf === 'string' ? new TextEncoder().encode(buf) : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const size = (c: ArrayBuffer | Uint8Array | string) => (typeof c === 'string' ? c.length : c.byteLength);

export async function receiveMail(message: ForwardableEmailMessage, env: InboxEnv) {
  const code = codeFrom(message.to);
  if (!code) { message.setReject('Onbekend AYB-adres'); return; }
  const mail = await PostalMime.parse(message.raw);
  const files = (mail.attachments ?? [])
    .filter((a) => a.content && size(a.content) <= MAX_FILE)
    .map((a) => ({ name: a.filename || 'bijlage', type: a.mimeType || '', data: toBase64(a.content) }));
  const at = Date.now();
  const id = `${at}-${crypto.randomUUID().slice(0, 8)}`;
  const item: Mail = { id, at, from: message.from, subject: mail.subject ?? '', text: (mail.text ?? '').slice(0, 200000), files };
  await env.STATE.put(`inbox:${code}:${id}`, JSON.stringify(item), { expirationTtl: KEEP });
}

export async function listInbox(env: InboxEnv, code: string, since: number): Promise<Mail[]> {
  const list = await env.STATE.list({ prefix: `inbox:${code}:` });
  const mails: Mail[] = [];
  for (const k of list.keys) {
    const at = Number(k.name.split(':')[2].split('-')[0]);
    if (at <= since) continue;
    const v = await env.STATE.get<Mail>(k.name, 'json');
    if (v) mails.push(v);
  }
  return mails.sort((a, b) => a.at - b.at);
}

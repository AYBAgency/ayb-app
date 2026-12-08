// Eigen AYB-mailadres per vakman voor prijslijsten.
// De vakman stuurt de mail van zijn leverancier door naar <code>@prijzen.ayb.agency.
// De AYB-server (server/api/src/inbox.ts) bewaart de bijlagen; de app haalt ze op met zijn login.
// Een subdomein, zodat de gewone mail van ayb.agency (info@…) onaangeroerd blijft.

export const INBOX_DOMAIN: string = import.meta.env?.VITE_INBOX_DOMAIN || 'prijzen.ayb.agency';
/** Oude losse ontvangstdienst (server/mail-inbox); leeg = via de AYB-server. */
export const INBOX_URL: string = import.meta.env?.VITE_INBOX_URL ?? '';

export interface InboxFile { name: string; type: string; data: string /* base64 */ }
export interface InboxMail { id: string; at: number; from: string; subject: string; text: string; files: InboxFile[] }

const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => alphabet[b % alphabet.length]).join('');

/** Naam voor in een mailadres: kleine letters, zonder accenten of spaties. */
export function slugName(name?: string): string {
  return (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' en ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, '');
}

/** Adrescode: bedrijfsnaam + ayb + 4 willekeurige tekens (uniek en niet te raden,
 *  want met de code kan men de doorgestuurde prijslijsten ophalen). */
export function newInboxCode(company?: string): string {
  const slug = slugName(company);
  return slug ? `${slug}-ayb-${rand(4)}` : `ayb-${rand(10)}`;
}

/** Oude codes (10 willekeurige tekens) krijgen de bedrijfsnaam erbij. */
export const oldInboxCode = (code?: string) => !!code && /^[a-z2-9]{10}$/.test(code);

export const addressFor = (code: string) => `${code}@${INBOX_DOMAIN}`;

/** server: AYB-server + login van de eigenaar (null = niet aangemeld). */
export interface InboxServer { api: string; token?: string }
export const inboxActive = (server?: InboxServer) => !!INBOX_URL || !!(server?.api && server.token);

/** Nieuwe doorgestuurde mails ophalen sinds de vorige keer. */
export async function fetchInbox(code: string, since: number, server?: InboxServer): Promise<InboxMail[]> {
  const viaApi = !INBOX_URL && server?.api && server.token;
  if (!INBOX_URL && !viaApi) return [];
  const r = viaApi
    ? await fetch(`${server!.api}/api/inbox?since=${since}`, { headers: { authorization: `Bearer ${server!.token}` } })
    : await fetch(`${INBOX_URL.replace(/\/$/, '')}/inbox/${code}?since=${since}`);
  if (!r.ok) throw new Error('Mailbox niet bereikbaar');
  return ((await r.json()) as { mails?: InboxMail[] }).mails ?? [];
}

export function fileBytes(f: InboxFile): ArrayBuffer {
  const bin = atob(f.data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

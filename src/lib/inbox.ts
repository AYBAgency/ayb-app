// Eigen AYB-mailadres per vakman voor prijslijsten.
// De vakman stuurt de mail van zijn leverancier door naar prijzen+<code>@ayb.agency.
// De ontvangstdienst (server/mail-inbox) bewaart de bijlagen; de app haalt ze hier op.

export const INBOX_DOMAIN = 'ayb.agency';
export const INBOX_URL: string = import.meta.env?.VITE_INBOX_URL ?? '';

export interface InboxFile { name: string; type: string; data: string /* base64 */ }
export interface InboxMail { id: string; at: number; from: string; subject: string; text: string; files: InboxFile[] }

const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newInboxCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(r, (b) => alphabet[b % alphabet.length]).join('');
}

export const addressFor = (code: string) => `prijzen+${code}@${INBOX_DOMAIN}`;

export const inboxActive = () => !!INBOX_URL;

/** Nieuwe doorgestuurde mails ophalen sinds de vorige keer. */
export async function fetchInbox(code: string, since: number): Promise<InboxMail[]> {
  if (!INBOX_URL) return [];
  const r = await fetch(`${INBOX_URL.replace(/\/$/, '')}/inbox/${code}?since=${since}`);
  if (!r.ok) throw new Error('Mailbox niet bereikbaar');
  return ((await r.json()) as { mails?: InboxMail[] }).mails ?? [];
}

export function fileBytes(f: InboxFile): ArrayBuffer {
  const bin = atob(f.data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

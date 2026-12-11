/**
 * Haalt sleutels uit wat de vakman plakt, wat het ook is: twee velden apart, "key:secret",
 * een hele "Authorization: Basic …"-regel van Robaws, of een Odoo-sleutel met spaties of uitleg errond.
 * Zo hoeft niemand te weten welk stuk waar moet.
 */
const decode = (b64: string): string => {
  try { return typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('utf8'); } catch { return ''; }
};

/** Robaws: access key + secret uit om het even welke plaktekst. */
export function robawsKeys(text: string): { key: string; secret: string } | null {
  const s = text.trim();
  if (!s) return null;
  const basic = s.match(/Basic\s+([A-Za-z0-9+/=]{8,})/i);
  if (basic) {
    const d = decode(basic[1]);
    const i = d.indexOf(':');
    if (i > 0 && i < d.length - 1) return { key: d.slice(0, i).trim(), secret: d.slice(i + 1).trim() };
  }
  const labelled = (name: RegExp) => s.match(new RegExp(`${name.source}\\s*[:=]?\\s*([A-Za-z0-9._~+/=-]{6,})`, 'i'))?.[1];
  const k = labelled(/(?:access[\s_-]*key|username|gebruikersnaam|key)/), sec = labelled(/(?:secret|password|wachtwoord)/);
  if (k && sec && k !== sec) return { key: k, secret: sec };
  const parts = s.split(/[\s:;,|]+/).filter((p) => /^[A-Za-z0-9._~+/=-]{6,}$/.test(p) && !/^(access|key|secret|basic|authorization|username|password)$/i.test(p));
  if (parts.length === 2) return { key: parts[0], secret: parts[1] };
  return null;
}

/** Eén sleutel (Odoo): het langste stuk zonder spaties. */
export function singleKey(text: string): string {
  const parts = text.trim().split(/\s+/).filter((p) => /^[A-Za-z0-9._~+/=-]{16,}$/.test(p));
  return parts.sort((a, b) => b.length - a.length)[0] ?? text.trim();
}

/** "mijnbedrijf", "mijnbedrijf.odoo.com/odoo/…", "https://…" → https://mijnbedrijf.odoo.com */
export function odooUrl(text: string): string {
  let s = text.trim().replace(/\s+/g, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!u.hostname.includes('.')) u.hostname += '.odoo.com';
    return `${u.protocol}//${u.host}`;
  } catch { return s; }
}

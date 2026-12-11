/**
 * Pushmeldingen naar iPhones via Apple (APNs). Sleutel "AYB push" staat sinds 11/12/2026 in de GitHub-secrets APNS_KEY_P8 + APNS_KEY_ID.
 * De sleutel maakt de oprichter zelf aan in zijn Apple Developer-account; hij staat nooit in de code.
 */
export interface PushEnv { APNS_KEY_P8?: string; APNS_KEY_ID?: string; APNS_TEAM_ID?: string; STATE: KVNamespace }
export interface Device { token: string; role: 'owner' | 'crew'; crew?: string; at: number }

const TOPIC = 'agency.ayb.app';
const TEAM = '33892J44BG';
let cached: { jwt: string; at: number } | null = null;

const b64u = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let s = ''; bytes.forEach((x) => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function jwt(env: PushEnv) {
  if (cached && Date.now() - cached.at < 45 * 60000) return cached.jwt;
  const pem = env.APNS_KEY_P8!.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: env.APNS_KEY_ID }));
  const body = b64u(JSON.stringify({ iss: env.APNS_TEAM_ID || TEAM, iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  cached = { jwt: `${head}.${body}.${b64u(sig)}`, at: Date.now() };
  return cached.jwt;
}

export const pushReady = (env: PushEnv) => !!(env.APNS_KEY_P8 && env.APNS_KEY_ID);
const key = (company: string) => `push:${company}`;

export async function pushCompanies(env: PushEnv) {
  const l = await env.STATE.list({ prefix: 'push:' });
  return l.keys.map((k) => k.name.slice(5));
}
export async function devices(env: PushEnv, company: string) {
  return (await env.STATE.get<Device[]>(key(company), 'json')) ?? [];
}
export async function register(env: PushEnv, company: string, d: Device) {
  const all = (await devices(env, company)).filter((x) => x.token !== d.token).slice(-40);
  await env.STATE.put(key(company), JSON.stringify([...all, d]));
}

/** Stuurt een melding naar de toestellen die passen (vakman, of één ploeg). Kapotte tokens vallen eruit. */
export async function push(env: PushEnv, company: string, to: { role: 'owner' } | { role: 'crew'; crew: string }, msg: { title: string; body: string; to?: string }) {
  if (!pushReady(env)) return;
  const all = await devices(env, company);
  const targets = all.filter((d) => d.role === to.role && (to.role === 'owner' || d.crew === (to as { crew: string }).crew));
  if (!targets.length) return;
  const auth = await jwt(env);
  const dead: string[] = [];
  for (const d of targets) {
    try {
      const r = await fetch(`https://api.push.apple.com/3/device/${d.token}`, {
        method: 'POST',
        headers: { authorization: `bearer ${auth}`, 'apns-topic': TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json' },
        body: JSON.stringify({ aps: { alert: { title: msg.title.slice(0, 120), body: msg.body.slice(0, 400) }, sound: 'default' }, ...(msg.to ? { to: msg.to } : {}) }),
      });
      if (r.status === 410 || r.status === 400) dead.push(d.token);
    } catch { /* volgende keer */ }
  }
  if (dead.length) await env.STATE.put(key(company), JSON.stringify(all.filter((d) => !dead.includes(d.token))));
}

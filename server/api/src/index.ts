/// <reference types="@cloudflare/workers-types" />
import type { Account, Customer } from '../../../src/store';
import { applyEvent, crewCustomer, publicAccount, publicCustomer, type Ev } from '../../../src/sync/events';
import { invoiceMail, invoiceState } from '../../../src/lib/invoice';

/**
 * AYB-server (Cloudflare Worker, gratis plan):
 * - login van de vakman (e-mail + wachtwoord) en back-up van al zijn gegevens;
 * - login per ploeg (bedrijfscode + pincode);
 * - een vaste link per klant;
 * - mails (Resend) en sms (Twilio) die vanzelf vertrekken, en elke ochtend herinneringen voor late facturen.
 */
export interface Env {
  DB: D1Database;
  STATE: KVNamespace;
  ASSETS?: Fetcher;
  MAIL_FROM: string;
  RESEND_KEY?: string;
  TWILIO_SID?: string;
  TWILIO_TOKEN?: string;
  TWILIO_FROM?: string; // nummer of afzendernaam (bv. "AYB")
}
interface Snapshot { rev: number; seen: number; account: Account; customers: Customer[] }
interface Who { company: string; role: 'owner' | 'crew'; crew?: string }

const H = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: H });
const fail = (msg: string, status = 400) => json({ error: msg }, status);

/* ---------------- hulpjes ---------------- */
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n = 24) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function hashPass(pass: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join('');

async function session(env: Env, company: string, role: Who['role'], crew?: string) {
  const token = random(32);
  await env.DB.prepare('INSERT INTO sessions (token, company, role, crew, created) VALUES (?, ?, ?, ?, ?)').bind(await sha(token), company, role, crew ?? null, Date.now()).run();
  return token;
}
async function who(env: Env, req: Request): Promise<Who | null> {
  const t = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!t) return null;
  const r = await env.DB.prepare('SELECT company, role, crew FROM sessions WHERE token = ?').bind(await sha(t)).first<{ company: string; role: Who['role']; crew: string | null }>();
  return r ? { company: r.company, role: r.role, crew: r.crew ?? undefined } : null;
}
/** Maximaal 8 pogingen per kwartier per sleutel (tegen raden van wachtwoorden en pincodes). */
async function tooMany(env: Env, key: string) {
  const since = Date.now() - 15 * 60000;
  await env.DB.prepare('DELETE FROM attempts WHERE at < ?').bind(since).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ?').bind(key).first<{ n: number }>();
  return (n?.n ?? 0) >= 8;
}
const attempt = (env: Env, key: string) => env.DB.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(key, Date.now()).run();

/* ---------------- gegevens van een bedrijf ---------------- */
async function snapshot(env: Env, company: string): Promise<Snapshot | null> {
  return env.STATE.get<Snapshot>(`state:${company}`, 'json');
}
/** De laatste versie: wat de vakman opstuurde, plus wat de ploeg en de klant sindsdien deden. */
async function current(env: Env, company: string): Promise<Snapshot | null> {
  const s = await snapshot(env, company);
  if (!s) return null;
  const { results } = await env.DB.prepare('SELECT id, body FROM events WHERE company = ? AND id > ? ORDER BY id').bind(company, s.seen).all<{ id: number; body: string }>();
  let st = { account: s.account, customers: s.customers };
  for (const r of results) st = applyEvent(st, JSON.parse(r.body) as Ev);
  return { ...s, ...st };
}
async function addEvent(env: Env, company: string, ev: Ev, source: string) {
  await env.DB.prepare('INSERT INTO events (company, body, source, at) VALUES (?, ?, ?, ?)').bind(company, JSON.stringify(ev), source, Date.now()).run();
}

/* ---------------- mail en sms ---------------- */
function phone(raw: string, country: string) {
  let n = raw.replace(/[^\d+]/g, '');
  if (n.startsWith('00')) n = '+' + n.slice(2);
  if (n.startsWith('0')) n = (country === 'NL' ? '+31' : '+32') + n.slice(1);
  return n;
}
/** mailto:-link uit de app omzetten naar een echte mail. */
export function parseMailto(href: string) {
  const [to, q = ''] = href.replace(/^mailto:/, '').split('?');
  const p = new URLSearchParams(q.replace(/\+/g, '%2B'));
  return { to: decodeURIComponent(to), subject: p.get('subject') ?? '', body: p.get('body') ?? '' };
}
async function sendMail(env: Env, company: string, a: Account, to: string, subject: string, body: string) {
  if (!to) return { ok: false, status: 'geen adres' };
  let status = 'test';
  if (env.RESEND_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${env.RESEND_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `${a.company} <${env.MAIL_FROM}>`, to: [to], reply_to: a.email || undefined, subject, text: body }),
    });
    status = r.ok ? 'verstuurd' : `fout ${r.status}`;
  }
  await env.DB.prepare('INSERT INTO outbox (company, kind, to_addr, subject, body, status, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(company, 'mail', to, subject, body, status, Date.now()).run();
  return { ok: status === 'verstuurd' || status === 'test', status };
}
async function sendSms(env: Env, company: string, a: Account, to: string, body: string) {
  if (!to) return { ok: false, status: 'geen nummer' };
  const nr = phone(to, a.country);
  let status = 'test';
  if (env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_FROM) {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_SID}/Messages.json`, {
      method: 'POST', headers: { authorization: 'Basic ' + btoa(`${env.TWILIO_SID}:${env.TWILIO_TOKEN}`), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: nr, From: env.TWILIO_FROM, Body: body }),
    });
    status = r.ok ? 'verstuurd' : `fout ${r.status}`;
  }
  await env.DB.prepare('INSERT INTO outbox (company, kind, to_addr, subject, body, status, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(company, 'sms', nr, null, body, status, Date.now()).run();
  return { ok: status === 'verstuurd' || status === 'test', status };
}

/** Na een actie van de klant: de vakman verwittigen, en bij een handtekening meteen de voorschotfactuur sturen. */
async function afterCustomer(env: Env, company: string, before: Snapshot, ev: Ev) {
  const now = await current(env, company);
  if (!now) return;
  const a = now.account, c = now.customers.find((x) => x.id === ev.cid)!;
  const tell = (what: string) => sendMail(env, company, a, a.email, `AYB: ${c.name} ${what}`, `${c.name} (${c.address}, ${c.city}) ${what}.\n\nOpen de AYB-app voor de details.`);
  if (ev.t === 'sign-quote') {
    await tell(`heeft offerte ${c.quote?.nr} getekend`);
    const old = before.customers.find((x) => x.id === ev.cid)?.invoices?.length ?? 0;
    const inv = c.invoices?.[old];
    if (inv && a.auto?.mail !== false && c.email) {
      const m = parseMailto(invoiceMail(a, c, inv));
      const r = await sendMail(env, company, a, m.to, m.subject, m.body);
      if (r.ok) await addEvent(env, company, { t: 'sent', cid: c.id, nr: inv.nr, at: Date.now() }, 'server');
    }
  }
  if (ev.t === 'sign-extra') await tell('heeft meerwerk goedgekeurd');
  if (ev.t === 'decline-extra') await tell('wil het meerwerk liever niet');
  if (ev.t === 'change') await tell('vraagt een aanpassing');
}

/** Elke ochtend: herinneringen voor late facturen, voor wie dat aanzette. */
async function reminders(env: Env) {
  const { results } = await env.DB.prepare('SELECT id FROM companies').all<{ id: string }>();
  for (const { id } of results) {
    const s = await current(env, id);
    if (!s || !s.account.auto?.reminders) continue;
    for (const c of s.customers) for (const inv of c.invoices ?? []) {
      const st = invoiceState(s.account, inv);
      if (!st.next || !c.email) continue;
      const m = parseMailto(invoiceMail(s.account, c, inv, st.next.step));
      const r = await sendMail(env, id, s.account, m.to, m.subject, m.body);
      if (r.ok) await addEvent(env, id, { t: 'reminder', cid: c.id, nr: inv.nr, at: Date.now() }, 'server');
    }
  }
}

/* ---------------- routes ---------------- */
async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/^\/api/, '');
  const body = async <T>() => (req.method === 'GET' ? ({} as T) : ((await req.json().catch(() => ({}))) as T));

  // --- vakman: account aanmaken en aanmelden
  if (path === '/register' && req.method === 'POST') {
    const b = await body<{ email: string; password: string; name?: string }>();
    const email = (b.email ?? '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || (b.password ?? '').length < 8) return fail('Geef een geldig e-mailadres en een wachtwoord van minstens 8 tekens.');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) return fail('Er bestaat al een account met dit e-mailadres. Meld u aan.', 409);
    const company = crypto.randomUUID(), salt = random(16);
    let c = code();
    while (await env.DB.prepare('SELECT 1 FROM companies WHERE code = ?').bind(c).first()) c = code();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO companies (id, code, created) VALUES (?, ?, ?)').bind(company, c, Date.now()),
      env.DB.prepare('INSERT INTO users (email, company, name, pass, salt) VALUES (?, ?, ?, ?, ?)').bind(email, company, b.name ?? '', await hashPass(b.password, salt), salt),
    ]);
    return json({ token: await session(env, company, 'owner'), code: c });
  }
  if (path === '/login' && req.method === 'POST') {
    const b = await body<{ email: string; password: string }>();
    const email = (b.email ?? '').trim().toLowerCase();
    if (await tooMany(env, `u:${email}`)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const u = await env.DB.prepare('SELECT u.company, u.pass, u.salt, c.code FROM users u JOIN companies c ON c.id = u.company WHERE u.email = ?').bind(email).first<{ company: string; pass: string; salt: string; code: string }>();
    if (!u || (await hashPass(b.password ?? '', u.salt)) !== u.pass) { await attempt(env, `u:${email}`); return fail('E-mailadres of wachtwoord klopt niet.', 401); }
    return json({ token: await session(env, u.company, 'owner'), code: u.code });
  }

  // --- ploeg: aanmelden met bedrijfscode + pincode
  if (path === '/crew/login' && req.method === 'POST') {
    const b = await body<{ code: string; pin: string }>();
    const cc = (b.code ?? '').trim().toUpperCase();
    if (await tooMany(env, `c:${cc}`)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const comp = await env.DB.prepare('SELECT id FROM companies WHERE code = ?').bind(cc).first<{ id: string }>();
    if (comp) {
      const { results } = await env.DB.prepare('SELECT id, pin, salt FROM crews WHERE company = ?').bind(comp.id).all<{ id: string; pin: string; salt: string }>();
      for (const r of results) if ((await hashPass(String(b.pin ?? ''), r.salt)) === r.pin) return json({ token: await session(env, comp.id, 'crew', r.id), crew: r.id });
    }
    await attempt(env, `c:${cc}`);
    return fail('Bedrijfscode of pincode klopt niet.', 401);
  }

  // --- klant: via zijn link, zonder login
  const pub = path.match(/^\/public\/([\w-]{20,})(\/event)?$/);
  if (pub) {
    const l = await env.DB.prepare('SELECT company, customer FROM links WHERE token = ?').bind(pub[1]).first<{ company: string; customer: string }>();
    if (!l) return fail('Deze link werkt niet (meer).', 404);
    const s = await current(env, l.company);
    const c = s?.customers.find((x) => x.id === l.customer);
    if (!s || !c) return fail('Deze link werkt niet (meer).', 404);
    if (!pub[2]) return json({ account: publicAccount(s.account), customer: publicCustomer(c) });
    if (req.method !== 'POST') return fail('Niet toegelaten.', 405);
    const ev = await body<Ev>();
    if (!['sign-quote', 'sign-extra', 'decline-extra', 'change', 'notify', 'lang'].includes(ev.t)) return fail('Niet toegelaten.', 403);
    ev.cid = l.customer; // een klant kan alleen zijn eigen werf aanpassen
    await addEvent(env, l.company, ev, 'klant');
    await afterCustomer(env, l.company, s, ev);
    const after = await current(env, l.company);
    return json({ account: publicAccount(after!.account), customer: publicCustomer(after!.customers.find((x) => x.id === l.customer)!) });
  }

  const me = await who(env, req);
  if (!me) return fail('Meld u eerst aan.', 401);

  // --- ploeg
  if (me.role === 'crew') {
    const s = await current(env, me.company);
    if (path === '/crew/today' && req.method === 'GET') {
      if (!s) return json({ account: null, customers: [] });
      const mine = s.customers.filter((c) => (c.job && !c.job.doneAt && c.job.crewId === me.crew) || (c.shifts ?? []).some((x) => x.crewId === me.crew && !x.out));
      return json({ crew: me.crew, account: publicAccount(s.account), customers: mine.map(crewCustomer) });
    }
    if (path === '/crew/event' && req.method === 'POST') {
      const ev = await body<Ev>();
      if (ev.t !== 'shift' && ev.t !== 'report') return fail('Niet toegelaten.', 403);
      const c = s?.customers.find((x) => x.id === ev.cid);
      if (!c || c.job?.crewId !== me.crew) return fail('Deze werf is niet van uw ploeg.', 403);
      if (ev.t === 'shift') ev.shift.crewId = me.crew!; else ev.report.crewId = me.crew!;
      await addEvent(env, me.company, ev, 'ploeg');
      return json({ ok: true });
    }
    return fail('Niet toegelaten.', 403);
  }

  // --- vakman
  if (path === '/state' && req.method === 'GET') {
    const s = await snapshot(env, me.company);
    const comp = await env.DB.prepare('SELECT code FROM companies WHERE id = ?').bind(me.company).first<{ code: string }>();
    return json({ ...(s ?? {}), code: comp?.code });
  }
  if (path === '/state' && req.method === 'PUT') {
    const b = await body<Snapshot>();
    if (!b.account || !Array.isArray(b.customers)) return fail('Ongeldige gegevens.');
    const old = await snapshot(env, me.company);
    if (old && b.rev < old.rev) return fail('Er is een nieuwere versie op de server. Haal die eerst op.', 409);
    await env.STATE.put(`state:${me.company}`, JSON.stringify({ rev: (old?.rev ?? 0) + 1, seen: b.seen ?? 0, account: b.account, customers: b.customers }));
    return json({ rev: (old?.rev ?? 0) + 1 });
  }
  if (path === '/events' && req.method === 'GET') {
    const since = Number(url.searchParams.get('since') ?? 0);
    const { results } = await env.DB.prepare('SELECT id, body, source, at FROM events WHERE company = ? AND id > ? ORDER BY id LIMIT 500').bind(me.company, since).all<{ id: number; body: string; source: string; at: number }>();
    return json(results.map((r) => ({ id: r.id, ev: JSON.parse(r.body), source: r.source, at: r.at })));
  }
  if (path === '/crews' && req.method === 'PUT') {
    const b = await body<{ crews: { id: string; pin?: string }[] }>();
    for (const c of b.crews ?? []) {
      if (!c.pin) continue;
      if (!/^\d{4,8}$/.test(c.pin)) return fail('Een pincode is 4 tot 8 cijfers.');
      const salt = random(16);
      await env.DB.prepare('INSERT INTO crews (company, id, pin, salt) VALUES (?, ?, ?, ?) ON CONFLICT (company, id) DO UPDATE SET pin = excluded.pin, salt = excluded.salt').bind(me.company, c.id, await hashPass(c.pin, salt), salt).run();
    }
    const { results } = await env.DB.prepare('SELECT id FROM crews WHERE company = ?').bind(me.company).all<{ id: string }>();
    return json({ withPin: results.map((r) => r.id) });
  }
  if (path === '/crews' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id FROM crews WHERE company = ?').bind(me.company).all<{ id: string }>();
    return json({ withPin: results.map((r) => r.id) });
  }
  if (path === '/link' && req.method === 'POST') {
    const b = await body<{ customer: string }>();
    if (!b.customer) return fail('Welke klant?');
    const old = await env.DB.prepare('SELECT token FROM links WHERE company = ? AND customer = ?').bind(me.company, b.customer).first<{ token: string }>();
    if (old) return json({ token: old.token });
    const token = random(18);
    await env.DB.prepare('INSERT INTO links (token, company, customer, created) VALUES (?, ?, ?, ?)').bind(token, me.company, b.customer, Date.now()).run();
    return json({ token });
  }
  if (path === '/send' && req.method === 'POST') {
    const b = await body<{ kind: 'mail' | 'sms'; to: string; subject?: string; body: string }>();
    const s = await snapshot(env, me.company);
    const a = s?.account ?? ({ company: 'AYB', email: '', country: 'BE' } as Account);
    const r = b.kind === 'sms' ? await sendSms(env, me.company, a, b.to, b.body) : await sendMail(env, me.company, a, b.to, b.subject ?? '', b.body);
    return r.ok ? json(r) : fail(`Niet verstuurd: ${r.status}`, 502);
  }
  if (path === '/outbox' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT kind, to_addr AS "to", subject, body, status, at FROM outbox WHERE company = ? ORDER BY id DESC LIMIT 50').bind(me.company).all();
    return json(results);
  }
  if (path === '/status' && req.method === 'GET') return json({ mail: !!env.RESEND_KEY, sms: !!(env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_FROM) });
  if (path === '/logout' && req.method === 'POST') {
    const t = req.headers.get('authorization')!.replace(/^Bearer /, '');
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(t)).run();
    return json({ ok: true });
  }
  return fail('Onbekend adres.', 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: H });
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url); } catch (e) { return fail(`Serverfout: ${(e as Error).message}`, 500); }
    }
    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('AYB', { status: 200 });
  },
  async scheduled(_c: ScheduledController, env: Env) { await reminders(env); },
};

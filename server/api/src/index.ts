/// <reference types="@cloudflare/workers-types" />
import type { Account, Customer } from '../../../src/store';
import { applyEvent, crewCustomer, publicAccount, publicCustomer, type Ev } from '../../../src/sync/events';
import { jobDays, jobEnd } from '../../../src/lib/planning';
import { demoAccount, demoCustomers } from '../../../src/lib/demo';
import { allows, crewLimit, effective, planById } from '../../../src/lib/plans';
import { invoiceState } from '../../../src/lib/invoice';
import { openTasks, setupSteps } from '../../../src/lib/setup';
import { assist, assistReady, type AssistEnv, type Item, type Msg } from './assistant';
import { logChanges, readLog } from './changelog';
import { completionMail, reminderMail } from './afronding';
import { shiftMsg } from './alerts';
import { push, pushCompanies, pushReady, register, type PushEnv } from './push';
import { BooksError, mock, PROVIDERS, providerById, withEnv, type BooksEnv, type Conn } from './books';

/**
 * AYB-server (Cloudflare Worker, gratis plan):
 * - login van de vakman (e-mail + wachtwoord) en back-up van al zijn gegevens;
 * - login per ploeg (bedrijfscode + pincode);
 * - een vaste link per klant;
 * - koppeling met het facturatieprogramma van de vakman: facturen en herinneringen vertrekken daaruit, niet uit AYB.
 * AYB verstuurt zelf geen mails of sms, behalve de bevestigingscode bij een nieuw account
 * (van noreply@getayb.io via Resend, alleen als RESEND_API_KEY is ingesteld).
 */
export interface Env extends BooksEnv, PushEnv, AssistEnv {
  DB: D1Database;
  STATE: KVNamespace;
  ASSETS?: Fetcher;
  BOOKS_KEY?: string; // versleutelt de sleutels van de facturatieprogramma's
  RESEND_API_KEY?: string; // mailt de bevestigingscode bij een nieuw account
  MAIL_FROM?: string; // afzender, standaard "AYB <noreply@getayb.io>"
}
interface Snapshot { rev: number; seen: number; account: Account; customers: Customer[] }
interface Who { company: string; role: 'owner' | 'crew'; crew?: string }

const H = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: H });
const fail = (msg: string, status = 400) => json({ error: msg }, status);

/** Kaartdiensten die de app via de server mag ophalen (luchtfoto, hoogtes, gebouwen, adressen). */
const GEO_HOSTS = new Set(['geoservices.wallonie.be', 'geoservices-urbis.irisnet.be']);

/* ---------------- hulpjes ---------------- */
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n = 24) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function hashPass(pass: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}
/** Twee hashes vergelijken zonder dat de duur iets verraadt. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
/** Oprichter van AYB (beheer). Alleen de hash van het e-mailadres staat hier, niet het adres zelf. */
const FOUNDERS = new Set(['ctvEFf1j3DvwvwnqkK3IR7utVrrDZC3fqOtLPGTcHjs']);
async function founder(env: Env, me: Who) {
  if (me.role !== 'owner') return false;
  const u = await env.DB.prepare('SELECT email FROM users WHERE company = ?').bind(me.company).first<{ email: string }>();
  return !!u && FOUNDERS.has(await sha(u.email.trim().toLowerCase()));
}
/** Pakket van een bedrijf (null = proefperiode of nog niets gekozen: alles open). */
async function planOf(env: Env, company: string) {
  const r = await env.DB.prepare('SELECT plan FROM plans WHERE company = ?').bind(company).first<{ plan: string }>().catch(() => null);
  return planById(r?.plan)?.id ?? null;
}
/** Leesbaar tijdelijk wachtwoord, zonder tekens die op elkaar lijken. */
const tempPass = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('').replace(/^(.{5})/, '$1-');
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join('');

const SESSION_IDLE = 180 * 86400000;
async function session(env: Env, company: string, role: Who['role'], crew?: string) {
  const token = random(32);
  await env.DB.prepare('INSERT INTO sessions (token, company, role, crew, created) VALUES (?, ?, ?, ?, ?)').bind(await sha(token), company, role, crew ?? null, Date.now()).run();
  return token;
}
async function who(env: Env, req: Request): Promise<Who | null> {
  const t = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!t) return null;
  const h = await sha(t);
  const r = await env.DB.prepare('SELECT company, role, crew, created FROM sessions WHERE token = ?').bind(h).first<{ company: string; role: Who['role']; crew: string | null; created: number }>();
  if (!r) return null;
  // Een toestel dat een half jaar niet gebruikt werd, moet opnieuw aanmelden (verloren of gestolen toestellen).
  // "created" schuift mee met het gebruik (hoogstens één keer per dag bijgewerkt).
  const now = Date.now();
  if (now - r.created > SESSION_IDLE) { await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(h).run(); return null; }
  if (now - r.created > 86400000) await env.DB.prepare('UPDATE sessions SET created = ? WHERE token = ?').bind(now, h).run();
  return { company: r.company, role: r.role, crew: r.crew ?? undefined };
}
/** Maximaal 8 pogingen per kwartier per sleutel (tegen raden van wachtwoorden en pincodes). */
async function tooMany(env: Env, key: string) {
  const since = Date.now() - 15 * 60000;
  await env.DB.prepare('DELETE FROM attempts WHERE at < ?').bind(since).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ?').bind(key).first<{ n: number }>();
  return (n?.n ?? 0) >= 8;
}
/** Per internetadres: ruimer, maar houdt wie veel accounts of codes tegelijk probeert tegen. */
async function ipLimited(env: Env, req: Request, kind: string, max: number) {
  const key = `ip:${kind}:${req.headers.get('cf-connecting-ip') ?? 'x'}`;
  const since = Date.now() - 15 * 60000;
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND at >= ?').bind(key, since).first<{ n: number }>();
  if ((n?.n ?? 0) >= max) return true;
  await env.DB.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(key, Date.now()).run();
  return false;
}
const attempt = (env: Env, key: string) => env.DB.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(key, Date.now()).run();

/** Nieuw bedrijf + login. Geeft het bedrijf terug, of null als het e-mailadres al bestaat. */
async function createUser(env: Env, email: string, pass: string, name: string) {
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) return null;
  const company = crypto.randomUUID(), salt = random(16);
  let c = code();
  while (await env.DB.prepare('SELECT 1 FROM companies WHERE code = ?').bind(c).first()) c = code();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO companies (id, code, created) VALUES (?, ?, ?)').bind(company, c, Date.now()),
    env.DB.prepare('INSERT INTO users (email, company, name, pass, salt) VALUES (?, ?, ?, ?, ?)').bind(email, company, name, await hashPass(pass, salt), salt),
  ]);
  return { company, code: c };
}
/* ---------------- bevestigingscode bij een nieuw account ---------------- */
interface Pending { h: string; n: number; ok?: boolean }
const VERIFY_TTL = 15 * 60; // 15 minuten
const vkey = async (email: string) => `verify:${await sha(email)}`;
const MAILS: Record<string, { subject: string; body: (c: string) => string }> = {
  nl: { subject: 'Uw AYB-code: {c}', body: (c) => `Welkom bij AYB.\n\nUw code om uw account te bevestigen is: ${c}\n\nDe code is 15 minuten geldig. Hebt u geen account aangemaakt? Dan mag u deze mail negeren.` },
  fr: { subject: 'Votre code AYB : {c}', body: (c) => `Bienvenue chez AYB.\n\nVotre code pour confirmer votre compte : ${c}\n\nLe code est valable 15 minutes. Vous n'avez pas créé de compte ? Ignorez ce message.` },
  en: { subject: 'Your AYB code: {c}', body: (c) => `Welcome to AYB.\n\nYour code to confirm your account is: ${c}\n\nThe code is valid for 15 minutes. Didn't create an account? You can ignore this email.` },
};
async function mailCode(env: Env, to: string, c: string, lang: string) {
  const m = MAILS[lang] ?? MAILS.nl;
  const text = m.body(c);
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#0d1626">
    <div style="font-size:22px;letter-spacing:8px;font-weight:600">A Y B</div>
    <p style="white-space:pre-line">${text.replace(c, '')}</p>
    <div style="font-size:34px;letter-spacing:10px;font-weight:700;background:#0d1626;color:#c9a96e;padding:16px;text-align:center">${c}</div></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'AYB <noreply@getayb.io>', to: [to], subject: m.subject.replace('{c}', c), text, html }),
  });
  if (!r.ok) throw new Error(`mail ${r.status}`);
}

/** Demo-account: een voorbeeldbedrijf met klanten, met een tijdelijk wachtwoord dat alleen de oprichter één keer ziet. */
async function demoUser(env: Env, email: string, naam: string) {
  const pass = tempPass();
  const u = await createUser(env, email, pass, naam);
  if (!u) return null;
  const account = { ...demoAccount(), email };
  await env.STATE.put(`state:${u.company}`, JSON.stringify({ rev: 1, seen: 0, account, customers: demoCustomers() }));
  return { ...u, password: pass };
}
const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const clip = (v: unknown, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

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
  if (pushReady(env)) { try { await notify(env, company, ev); } catch { /* melding is bijzaak */ } }
}

/** Pushmelding naar de vakman voor wat de klant, de ploeg of het facturatieprogramma deed. */
async function notify(env: Env, company: string, ev: Ev) {
  const s = await snapshot(env, company);
  const name = s?.customers.find((c) => c.id === ev.cid)?.name ?? 'Een klant';
  const msg = ev.t === 'sign-quote' ? { title: 'Offerte getekend', body: `${name} heeft de offerte getekend.` }
    : ev.t === 'sign-extra' ? { title: 'Meerwerk goedgekeurd', body: `${name} keurde meerwerk goed.` }
    : ev.t === 'decline-extra' ? { title: 'Meerwerk geweigerd', body: `${name} wil het meerwerk liever niet.` }
    : ev.t === 'change' ? { title: 'Aanpassing gevraagd', body: `${name} vraagt een aanpassing${ev.change.note ? `: ${ev.change.note}` : '.'}` }
    : ev.t === 'report' ? { title: `Melding van de ploeg · ${name}`, body: ev.report.text }
    : ev.t === 'paid' ? { title: 'Factuur betaald', body: `${name} betaalde factuur ${ev.nr}.`, to: '/betalingen' }
    : ev.t === 'shift' ? shiftMsg(s?.account, name, ev.shift)
    : null;
  if (msg) await push(env, company, { role: 'owner' }, msg);
}

/**
 * Meldingen voor de vakman die uit de klok komen (via de cron, alleen bij wie een toestel registreerde):
 * 10-11 uur: facturen die net te laat zijn; 19-20 uur: ploegen die vergaten uit te klokken.
 */
export async function ownerAlerts(env: Env, now = new Date()) {
  const h = now.getUTCHours(), wd = now.getUTCDay() > 0 && now.getUTCDay() < 6;
  if (!pushReady(env) || ![9, 18].includes(h)) return;
  const t = now.getTime(), DAYMS = 86400000;
  const once = async (k: string) => { if (await env.STATE.get(k)) return false; await env.STATE.put(k, '1', { expirationTtl: 30 * 86400 }); return true; };
  for (const company of await pushCompanies(env)) {
    try {
      const s = await current(env, company);
      if (!s) continue;
      const crew = (id?: string) => s.account.crews?.find((x) => x.id === id)?.name ?? 'Ploeg 1';
      if (h === 9 && wd) {
        for (const c of s.customers) for (const i of c.invoices ?? []) {
          if (i.paidAt || i.due > t || t - i.due > 3 * DAYMS || !(await once(`late:${company}:${i.nr}`))) continue;
          const auto = allows(await planOf(env, company), 'opvolgen') && s.account.autoRemind !== false && !s.account.books;
          await push(env, company, { role: 'owner' }, { title: 'Factuur te laat', body: `${c.name} betaalde factuur ${i.nr} nog niet.${auto ? ' AYB volgt het op.' : ' Stuur een herinnering.'}`, to: '/betalingen' });
        }
      }
      if (h === 18) {
        for (const c of s.customers) for (const sh of c.shifts ?? []) {
          if (sh.out || t - sh.in > 14 * 3600000 || !(await once(`open:${company}:${sh.id}`))) continue;
          await push(env, company, { role: 'owner' }, { title: `${crew(sh.crewId)} is nog ingeklokt`, body: `${c.name}: sinds ${new Date(sh.in).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })}. Vergeten uit te klokken? U kunt het zelf doen.`, to: '/ploeg' });
        }
      }
    } catch { /* volgende keer */ }
  }
}

/** Na een nieuwe versie van de vakman: elke ploeg met een nieuwe of verschoven werf krijgt een melding. */
async function notifyPlanning(env: Env, company: string, old: Snapshot | null, now: { customers: Customer[] }) {
  if (!pushReady(env) || !old) return;
  const fmt = (t: number) => new Date(t).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' });
  for (const c of now.customers) {
    const j = c.job, o = old.customers.find((x) => x.id === c.id)?.job;
    if (!j || j.doneAt || (o && o.crewId === j.crewId && o.start === j.start && o.days === j.days)) continue;
    const moved = o && o.crewId === j.crewId;
    await push(env, company, { role: 'crew', crew: j.crewId }, { title: moved ? 'Planning gewijzigd' : 'Nieuwe werf ingepland', body: `${c.address}, ${c.city}: start ${fmt(j.start)}, ${j.days} werkdag${j.days === 1 ? '' : 'en'}.` });
  }
}

/* ---------------- facturatieprogramma ---------------- */
async function aesKey(env: Env) {
  if (!env.BOOKS_KEY) throw new BooksError('De server is nog niet klaar om te koppelen (BOOKS_KEY ontbreekt).', 503);
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.BOOKS_KEY)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(env: Env, data: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), new TextEncoder().encode(JSON.stringify(data)));
  return `${b64u(iv)}.${b64u(ct)}`;
}
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function unseal<T>(env: Env, s: string): Promise<T> {
  const [iv, ct] = s.split('.');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, await aesKey(env), unb64u(ct)))) as T;
}
interface BooksRow { provider: string; data: string; since: number; error: string | null }
const booksRow = (env: Env, company: string) => env.DB.prepare('SELECT provider, data, since, error FROM books WHERE company = ?').bind(company).first<BooksRow>();
const redirectFor = (origin: string, p: string) => `${origin}/api/books/${p}/callback`;

/** De koppeling klaarzetten: sleutel vernieuwen als die (bijna) verlopen is. */
async function conn(env: Env, company: string, row: BooksRow, origin: string) {
  const p = withEnv(providerById(row.provider)!, env);
  const c = await unseal<Conn & { origin?: string }>(env, row.data);
  if (c.expires < Date.now() + 60000 && c.refresh) {
    const t = await p.token(env, { refresh: c.refresh }, redirectFor(c.origin ?? origin, p.id));
    Object.assign(c, t);
    await env.DB.prepare('UPDATE books SET data = ? WHERE company = ?').bind(await seal(env, c), company).run();
  }
  return { p, c };
}

/** Nieuwe facturen naar het facturatieprogramma sturen, en nakijken wat intussen betaald is. */
async function syncBooks(env: Env, company: string, origin = '', checkPaid = false) {
  const row = await booksRow(env, company);
  if (!row) return;
  try {
    const s = await current(env, company);
    if (!s) return;
    const { results: done } = await env.DB.prepare("SELECT local FROM book_refs WHERE company = ? AND provider = ? AND kind = 'invoice'").bind(company, row.provider).all<{ local: string }>();
    const known = new Set(done.map((r) => r.local));
    const todo = s.customers.flatMap((cu) => (cu.invoices ?? []).filter((inv) => !inv.paidAt && inv.at >= row.since && !known.has(`${cu.id}|${inv.nr}`)).map((inv) => ({ cu, inv })));
    if (!todo.length && !checkPaid) return;
    const { p, c } = await conn(env, company, row, origin);
    for (const { cu, inv } of todo) {
      const key = `${cu.id}|${inv.nr}`;
      // eerst "reserveren", zodat twee gelijktijdige rondes dezelfde factuur niet twee keer maken
      const claim = await env.DB.prepare('INSERT OR IGNORE INTO book_refs (company, provider, kind, local, ext, state, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(company, p.id, 'invoice', key, '', 'busy', Date.now()).run();
      if (!claim.meta.changes) continue;
      try {
        let contact = (await env.DB.prepare('SELECT ext FROM book_refs WHERE company = ? AND provider = ? AND kind = ? AND local = ?').bind(company, p.id, 'contact', cu.id).first<{ ext: string }>())?.ext;
        if (contact === undefined) {
          contact = await p.contact(c, s.account, cu);
          await env.DB.prepare('INSERT OR REPLACE INTO book_refs (company, provider, kind, local, ext, state, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(company, p.id, 'contact', cu.id, contact, 'ok', Date.now()).run();
        }
        const r = await p.invoice(c, s.account, cu, inv, contact);
        await env.DB.prepare('UPDATE book_refs SET ext = ?, state = ? WHERE company = ? AND provider = ? AND kind = ? AND local = ?').bind(r.id, r.sent ? 'sent' : 'open', company, p.id, 'invoice', key).run();
        if (r.sent) await addEvent(env, company, { t: 'sent', cid: cu.id, nr: inv.nr, at: Date.now(), via: p.name }, 'boekhouding');
      } catch (e) {
        await env.DB.prepare('DELETE FROM book_refs WHERE company = ? AND provider = ? AND kind = ? AND local = ?').bind(company, p.id, 'invoice', key).run();
        throw e;
      }
    }
    if (checkPaid) {
      const { results } = await env.DB.prepare("SELECT local, ext FROM book_refs WHERE company = ? AND provider = ? AND kind = 'invoice' AND state IN ('sent', 'open') AND ext != ''").bind(company, p.id).all<{ local: string; ext: string }>();
      for (const r of results) {
        if (!(await p.paid(c, r.ext))) continue;
        const [cid, nr] = r.local.split('|');
        await env.DB.prepare("UPDATE book_refs SET state = 'paid' WHERE company = ? AND provider = ? AND kind = 'invoice' AND local = ?").bind(company, p.id, r.local).run();
        await addEvent(env, company, { t: 'paid', cid, nr, at: Date.now() }, 'boekhouding');
      }
    }
    if (row.error) await env.DB.prepare('UPDATE books SET error = NULL WHERE company = ?').bind(company).run();
  } catch (e) {
    const msg = (e as BooksError).status === 401 ? 'De sleutel of toegang werkt niet meer (misschien verlopen). Koppel opnieuw bij Instellingen.' : (e as Error).message;
    await env.DB.prepare('UPDATE books SET error = ? WHERE company = ?').bind(msg.slice(0, 300), company).run();
  }
}

/** Afrondingsrapporten: vanaf deze dag automatisch, alleen voor nieuwe betalingen (geen oude projecten bestoken). */
const CLOSE_FROM = Date.UTC(2026, 11, 10, 22, 0);
/**
 * Eindfactuur betaald: het afrondingsrapport gaat automatisch naar de klant (via Resend, van noreply@getayb.io,
 * antwoorden gaan naar de vakman). Eén keer per klant; de app hoort het via een 'closed'-gebeurtenis.
 */
async function closeProjects(env: Env, company: string, origin = '') {
  if (!env.RESEND_API_KEY) return;
  const s = await current(env, company);
  if (!s) return;
  const now = Date.now();
  const todo = s.customers.filter((c) => !c.closedMailAt && c.email && emailOk(c.email) && !/@(voorbeeld|example)\./i.test(c.email)
    && c.invoices?.some((i) => i.kind === 'eind' && i.paidAt && i.paidAt >= CLOSE_FROM && now - i.paidAt < 7 * 86400000));
  if (!todo.length) return;
  const base = origin || (await env.STATE.get('origin')) || '';
  for (const c of todo) {
    const key = `afr:${company}:${c.id}`;
    if (await env.STATE.get(key)) continue;
    await env.STATE.put(key, String(now), { expirationTtl: 60 * 86400 });
    try {
      let token = (await env.DB.prepare('SELECT token FROM links WHERE company = ? AND customer = ?').bind(company, c.id).first<{ token: string }>())?.token;
      if (!token) { token = random(18); await env.DB.prepare('INSERT INTO links (token, company, customer, created) VALUES (?, ?, ?, ?)').bind(token, company, c.id, now).run(); }
      const m = completionMail(s.account, c, { logo: base && s.account.logo ? `${base}/public/${token}/logo` : undefined, page: base ? `${base}/#/k/${token}` : undefined });
      const from = `${s.account.company.replace(/["<>]/g, '').slice(0, 60) || 'AYB'} <${(env.MAIL_FROM || 'AYB <noreply@getayb.io>').match(/<([^>]+)>/)?.[1] ?? 'noreply@getayb.io'}>`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [c.email], reply_to: emailOk(s.account.email ?? '') ? s.account.email : undefined, subject: m.subject, html: m.html, text: m.text }),
      });
      if (!r.ok) throw new Error(`mail ${r.status}`);
      await addEvent(env, company, { t: 'closed', cid: c.id, at: Date.now(), to: c.email! }, 'server');
    } catch { await env.STATE.delete(key); }
  }
}
/** Automatisch opvolgen: alleen facturen die vanaf deze dag gemaakt zijn (geen oude klanten bestoken). */
const REMIND_FROM = Date.UTC(2026, 11, 11, 0, 0);
const mailFrom = (env: Env, a: Account) => `${a.company.replace(/["<>]/g, '').slice(0, 60) || 'AYB'} <${(env.MAIL_FROM || 'AYB <noreply@getayb.io>').match(/<([^>]+)>/)?.[1] ?? 'noreply@getayb.io'}>`;
/**
 * Vanaf Pro: te late facturen volgt AYB zelf op. Op werkdagen rond 10 uur gaat de volgende stap (1e herinnering,
 * 2e herinnering, aanmaning) op de dagen die de vakman koos, via Resend van noreply@getayb.io met antwoorden naar de vakman.
 * Wie een facturatieprogramma koppelde: dat programma stuurt de herinneringen, AYB niet.
 */
export async function chaseLate(env: Env, now = new Date()) {
  if (!env.RESEND_API_KEY || now.getUTCHours() !== 9 || now.getUTCDay() === 0 || now.getUTCDay() === 6) return;
  const { results } = await env.DB.prepare('SELECT DISTINCT company FROM users').all<{ company: string }>();
  const base = (await env.STATE.get('origin')) || '';
  for (const { company } of results) {
    try {
      if (!allows(await planOf(env, company), 'opvolgen')) continue;
      const s = await current(env, company);
      if (!s || s.account.autoRemind === false || s.account.books) continue;
      for (const c of s.customers) {
        if (!c.email || !emailOk(c.email) || /@(voorbeeld|example)\./i.test(c.email)) continue;
        for (const inv of c.invoices ?? []) {
          if (inv.paidAt || inv.via || inv.at < REMIND_FROM) continue;
          const st = invoiceState(s.account, inv, now.getTime());
          if (!st.next) continue;
          const key = `rem:${company}:${inv.nr}:${st.next.step}`;
          if (await env.STATE.get(key)) continue;
          await env.STATE.put(key, String(now.getTime()), { expirationTtl: 120 * 86400 });
          try {
            const token = (await env.DB.prepare('SELECT token FROM links WHERE company = ? AND customer = ?').bind(company, c.id).first<{ token: string }>())?.token;
            const m = reminderMail(s.account, c, inv, st.next.step, { logo: base && token && s.account.logo ? `${base}/public/${token}/logo` : undefined, page: base && token ? `${base}/#/k/${token}` : undefined });
            const r = await fetch('https://api.resend.com/emails', {
              method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
              body: JSON.stringify({ from: mailFrom(env, s.account), to: [c.email], reply_to: emailOk(s.account.email ?? '') ? s.account.email : undefined, subject: m.subject, html: m.html, text: m.text }),
            });
            if (!r.ok) throw new Error(`mail ${r.status}`);
            await addEvent(env, company, { t: 'reminder', cid: c.id, nr: inv.nr, at: now.getTime() }, 'server');
            if (pushReady(env)) await push(env, company, { role: 'owner' }, { title: 'Herinnering verstuurd', body: `${c.name}: ${['1e herinnering', '2e herinnering', 'aanmaning'][st.next.step]} voor factuur ${inv.nr}.`, to: '/betalingen' }).catch(() => {});
          } catch { await env.STATE.delete(key); }
        }
      }
    } catch { /* volgende keer */ }
  }
}

/** Na elke wijziging: facturen naar het programma, en afgeronde projecten afsluiten. */
async function afterChange(env: Env, company: string, origin = '', checkPaid = false) {
  await syncBooks(env, company, origin, checkPaid);
  await closeProjects(env, company, origin);
}

/** Elke ochtend en elke paar uur: betalingen nakijken bij iedereen die een programma koppelde. */
async function cron(env: Env) {
  // elk uur (voor het gekozen uur van de ochtendmelding); de facturatieprogramma's om de 3 uur
  if (new Date().getUTCHours() % 3 === 0) {
    const { results } = await env.DB.prepare('SELECT company FROM books').all<{ company: string }>();
    for (const { company } of results) await afterChange(env, company, '', true);
  }
  await morningPush(env);
  await chaseLate(env);
  await ownerAlerts(env);
}

/** Uur in België (zomer- en wintertijd). */
const brusselsHour = (d: Date) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Brussels' }).format(d)) % 24;
const brusselsDay = (x: number) => new Date(x).toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels' });
/**
 * Werkdagen, op het uur dat de vakman koos (standaard 7 uur Belgische tijd): de werven van vandaag en de open taken.
 * In Bedrijf opent een tik de assistent. Draait de server dit, dan plant de app zelf geen ochtendmelding.
 */
async function morningPush(env: Env, now = new Date()) {
  const wd = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/Brussels' }).format(now);
  if (!pushReady(env) || wd === 'Sat' || wd === 'Sun') return;
  const h = brusselsHour(now);
  for (const company of await pushCompanies(env)) {
    try {
      const s = await current(env, company);
      if (!s || s.account.morning === false || (s.account.morningHour ?? 7) !== h) continue;
      const key = `morning:${company}:${brusselsDay(now.getTime())}`;
      if (await env.STATE.get(key)) continue;
      await env.STATE.put(key, '1', { expirationTtl: 3 * 86400 });
      const plan = await planOf(env, company);
      const n = openTasks(s.account, s.customers, plan, now.getTime());
      const crew = (id?: string) => s.account.crews?.find((x) => x.id === id)?.name ?? 'Ploeg 1';
      const today = brusselsDay(now.getTime());
      const sitesToday = s.customers.filter((c) => c.job && !c.job.doneAt && now.getTime() >= c.job.start - 86400000 && now.getTime() <= jobEnd(c.job) + 86400000 && jobDays(c.job).some((d) => brusselsDay(d) === today));
      if (!n && !sitesToday.length) continue;
      const ai = effective(plan) === 'bedrijf' && n > 0;
      const lines = [
        ...sitesToday.slice(0, 3).map((c) => `${crew(c.job!.crewId)}: ${c.address}, ${c.city}${brusselsDay(c.job!.start) === today ? ' (start)' : ''}`),
        ...(n ? [n === 1 ? '1 taak open' : `${n} taken open`] : []),
        ...(ai ? ['Tik hier en laat de AYB-assistent alles in orde zetten.'] : []),
      ];
      await push(env, company, { role: 'owner' }, {
        title: sitesToday.length ? `Vandaag: ${sitesToday.length} ${sitesToday.length === 1 ? 'werf' : 'werven'}` : 'Uw dag bij AYB',
        body: lines.join(' · '),
        to: ai ? '/?assistent=1' : sitesToday.length ? '/planning' : '/',
      });
    } catch { /* volgende keer */ }
  }
}

const page = (title: string, text: string) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AYB</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#080B12;color:#E8EAED;font-family:system-ui,sans-serif;text-align:center">
<div style="max-width:420px;padding:24px"><div style="font-size:32px;letter-spacing:.2em;margin-bottom:16px">A<span style="color:#C8A56B">Y</span>B</div><h2>${escHtml(title)}</h2><p style="color:#9EA5B0">${escHtml(text)}</p></div></body>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });

/** Alles van één bedrijf wissen: login, ploegen, klantlinks, gebeurtenissen, koppeling, pakket en de gegevens in KV. */
async function wipeCompany(env: Env, company: string, email: string) {
  const q = (sql: string, ...v: unknown[]) => env.DB.prepare(sql).bind(...v);
  await env.DB.batch([
    q('DELETE FROM sessions WHERE company = ?', company),
    q('DELETE FROM crews WHERE company = ?', company),
    q('DELETE FROM links WHERE company = ?', company),
    q('DELETE FROM events WHERE company = ?', company),
    q('DELETE FROM books WHERE company = ?', company),
    q('DELETE FROM book_refs WHERE company = ?', company),
    q('DELETE FROM plans WHERE company = ?', company),
    q('DELETE FROM attempts WHERE key = ? OR key = ?', `u:${email}`, `p:${company}`),
    q('UPDATE demo_requests SET company = NULL WHERE company = ?', company),
    q('DELETE FROM users WHERE company = ?', company),
    q('DELETE FROM companies WHERE id = ?', company),
  ]);
  for (const k of [`state:${company}`, `push:${company}`, `log:${company}`]) await env.STATE.delete(k);
  // merktekens van herinneringen, te-laat- en ploegmeldingen en de ochtendmelding (company:...)
  for (const pre of ['rem', 'late', 'open', 'morning']) {
    let cursor: string | undefined;
    do {
      const r: KVNamespaceListResult<unknown> = await env.STATE.list({ prefix: `${pre}:${company}:`, cursor });
      for (const k of r.keys) await env.STATE.delete(k.name);
      cursor = r.list_complete ? undefined : r.cursor;
    } while (cursor);
  }
}

const LANGS = ['nl', 'fr', 'en', 'de'];
/** Wat een klant via zijn link mag insturen, nagekeken en ingekort (nooit vrije velden van de server). */
function cleanPublic(ev: Ev): Ev | null {
  if (!ev || typeof ev !== 'object') return null;
  const sig = (v: unknown) => (typeof v === 'string' && /^data:image\/(png|jpeg|svg\+xml);base64,[\w+/=]+$/.test(v) && v.length < 900000 ? v : null);
  switch (ev.t) {
    case 'sign-quote': {
      const s = sig(ev.sig);
      if (!s || !clip(ev.name, 120)) return null;
      return { t: 'sign-quote', cid: '', name: clip(ev.name, 120), sig: s, email: clip(ev.email, 160) || undefined, phone: clip(ev.phone, 40) || undefined };
    }
    case 'sign-extra': {
      const s = sig(ev.sig);
      if (!s || !clip(ev.name, 120) || !clip(ev.extraId, 80)) return null;
      return { t: 'sign-extra', cid: '', extraId: clip(ev.extraId, 80), name: clip(ev.name, 120), sig: s };
    }
    case 'decline-extra': return clip(ev.extraId, 80) ? { t: 'decline-extra', cid: '', extraId: clip(ev.extraId, 80) } : null;
    case 'notify': return ['alles', 'belangrijk', 'sms'].includes(ev.notify) ? { t: 'notify', cid: '', notify: ev.notify } : null;
    case 'lang': return LANGS.includes(ev.lang) ? { t: 'lang', cid: '', lang: ev.lang } : null;
    case 'change': {
      const c = ev.change;
      if (!c || typeof c !== 'object' || !clip(c.id, 80)) return null;
      // alleen de keuzes en de notitie van de klant; wat de vakman zet (meerwerk, geweigerd, besteld) niet
      const wishes: Record<string, string> = {};
      for (const [k, v] of Object.entries(c.wishes && typeof c.wishes === 'object' ? c.wishes : {}).slice(0, 100)) if (typeof v === 'string') wishes[k.slice(0, 80)] = v.slice(0, 200);
      return { t: 'change', cid: '', change: { id: clip(c.id, 80), at: Date.now(), wishes, note: clip(c.note, 2000) } };
    }
    default: return null;
  }
}

/* ---------------- routes ---------------- */
async function api(req: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const path = url.pathname.replace(/^\/api/, '');
  const body = async <T>() => (req.method === 'GET' ? ({} as T) : ((await req.json().catch(() => ({}))) as T));
  // Grote berichten alleen voor de back-up van de vakman; al de rest is klein.
  const size = Number(req.headers.get('content-length') ?? 0);
  if (size > (path === '/state' ? 24 * 1024 * 1024 : 1024 * 1024)) return fail('Te groot.', 413);

  // --- kaartdiensten van Wallonië en Brussel doorgeven (sommige laten de app niet rechtstreeks toe)
  if (path === '/geo' && req.method === 'GET') {
    let u: URL;
    try { u = new URL(url.searchParams.get('u') ?? ''); } catch { return fail('Ongeldig adres.'); }
    if (u.protocol !== 'https:' || !GEO_HOSTS.has(u.hostname)) return fail('Deze kaartdienst is niet toegelaten.', 403);
    const r = await fetch(u.toString(), { cf: { cacheTtl: 60 * 60 * 24 * 30, cacheEverything: true } });
    const h = new Headers({ 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=2592000' });
    const ct = r.headers.get('content-type'); if (ct) h.set('content-type', ct);
    return new Response(r.body, { status: r.status, headers: h });
  }

  // --- vakman: account aanmaken en aanmelden
  // stap 1: code mailen (zonder maildienst: geen code nodig)
  if (path === '/register/code' && req.method === 'POST') {
    const b = await body<{ email: string; lang?: string }>();
    const email = (b.email ?? '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Geef een geldig e-mailadres.');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) return fail('Er bestaat al een account met dit e-mailadres. Meld u aan.', 409);
    if (!env.RESEND_API_KEY) return json({ needed: false });
    if (await ipLimited(env, req, 'mail', 10)) return fail('Te veel codes gevraagd. Probeer het over een kwartier opnieuw.', 429);
    if (await tooMany(env, `m:${email}`)) return fail('Te veel codes gevraagd. Probeer het over een kwartier opnieuw.', 429);
    await attempt(env, `m:${email}`);
    const c = Array.from(crypto.getRandomValues(new Uint32Array(1)), (x) => String(x % 1000000).padStart(6, '0'))[0];
    await env.STATE.put(await vkey(email), JSON.stringify({ h: await sha(`${email}:${c}`), n: 0 } satisfies Pending), { expirationTtl: VERIFY_TTL });
    try { await mailCode(env, email, c, b.lang ?? 'nl'); } catch { return fail('De mail met de code kon niet vertrekken. Probeer het zo meteen opnieuw.', 502); }
    return json({ needed: true });
  }
  // stap 2: code nakijken (max. 5 pogingen per code)
  if (path === '/register/check' && req.method === 'POST') {
    const b = await body<{ email: string; code: string }>();
    const email = (b.email ?? '').trim().toLowerCase();
    if (!env.RESEND_API_KEY) return json({ ok: true });
    if (await ipLimited(env, req, 'check', 30)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const k = await vkey(email);
    const p = await env.STATE.get<Pending>(k, 'json');
    if (!p || p.n >= 5) return fail('Deze code is verlopen. Vraag een nieuwe code.', 410);
    if (!same(p.h, await sha(`${email}:${String(b.code ?? '').replace(/\D/g, '')}`))) {
      await env.STATE.put(k, JSON.stringify({ ...p, n: p.n + 1 }), { expirationTtl: VERIFY_TTL });
      return fail('Deze code klopt niet.', 401);
    }
    await env.STATE.put(k, JSON.stringify({ ...p, ok: true }), { expirationTtl: VERIFY_TTL });
    return json({ ok: true });
  }
  if (path === '/register' && req.method === 'POST') {
    const b = await body<{ email: string; password: string; name?: string }>();
    const email = (b.email ?? '').trim().toLowerCase();
    if (await ipLimited(env, req, 'register', 10)) return fail('Te veel nieuwe accounts. Probeer het later opnieuw.', 429);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || (b.password ?? '').length < 8) return fail('Geef een geldig e-mailadres en een wachtwoord van minstens 8 tekens.');
    if (env.RESEND_API_KEY && !(await env.STATE.get<Pending>(await vkey(email), 'json'))?.ok) return fail('Bevestig eerst uw e-mailadres met de code uit de mail.', 403);
    const u = await createUser(env, email, b.password, b.name ?? '');
    if (!u) return fail('Er bestaat al een account met dit e-mailadres. Meld u aan.', 409);
    await env.STATE.delete(await vkey(email));
    return json({ token: await session(env, u.company, 'owner'), code: u.code });
  }
  if (path === '/login' && req.method === 'POST') {
    const b = await body<{ email: string; password: string }>();
    const email = (b.email ?? '').trim().toLowerCase();
    if (await tooMany(env, `u:${email}`) || await ipLimited(env, req, 'login', 40)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const u = await env.DB.prepare('SELECT u.company, u.pass, u.salt, c.code FROM users u JOIN companies c ON c.id = u.company WHERE u.email = ?').bind(email).first<{ company: string; pass: string; salt: string; code: string }>();
    if (!u || !same(await hashPass(String(b.password ?? ''), u.salt), u.pass)) { await attempt(env, `u:${email}`); return fail('E-mailadres of wachtwoord klopt niet.', 401); }
    return json({ token: await session(env, u.company, 'owner'), code: u.code });
  }

  // --- website: een demo aanvragen (de oprichter keurt goed in Beheer)
  if (path === '/demo-aanvragen' && req.method === 'POST') {
    const b = await body<Record<string, unknown>>();
    if (clip(b.website)) return json({ ok: true, id: '0' }, 201); // honingpot: bots vullen dit in
    const ip = req.headers.get('cf-connecting-ip') ?? 'x';
    if (await tooMany(env, `demo:${ip}`)) return json({ ok: false, error: 'Te veel aanvragen. Probeer het later opnieuw.' }, 429);
    await attempt(env, `demo:${ip}`);
    const naam = clip(b.naam, 120), email = clip(b.email, 160).toLowerCase(), telefoon = clip(b.telefoon, 40);
    if (!naam || !emailOk(email) || telefoon.replace(/\D/g, '').length < 8) return json({ ok: false, error: 'Vul uw naam, een geldig e-mailadres en uw telefoonnummer in.' }, 400);
    const open = await env.DB.prepare("SELECT id FROM demo_requests WHERE email = ? AND status = 'nieuw'").bind(email).first<{ id: number }>();
    if (open) return json({ ok: true, id: String(open.id) }, 201);
    const r = await env.DB.prepare("INSERT INTO demo_requests (naam, email, telefoon, bedrijf, vak, land, bericht, ref, bron, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'nieuw', ?)")
      .bind(naam, email, telefoon, clip(b.bedrijf, 120), clip(b.vak, 60), clip(b.land, 40), clip(b.bericht, 1000), clip(b.ref, 60), clip(b.bron, 40) || 'website', Date.now()).run();
    return json({ ok: true, id: String(r.meta.last_row_id) }, 201);
  }

  // --- ploeg: aanmelden met bedrijfscode + pincode
  if (path === '/crew/login' && req.method === 'POST') {
    const b = await body<{ code: string; pin: string }>();
    const cc = (b.code ?? '').trim().toUpperCase();
    if (await tooMany(env, `c:${cc}`) || await ipLimited(env, req, 'crew', 30)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const comp = await env.DB.prepare('SELECT id FROM companies WHERE code = ?').bind(cc).first<{ id: string }>();
    if (comp) {
      const { results } = await env.DB.prepare('SELECT id, pin, salt FROM crews WHERE company = ?').bind(comp.id).all<{ id: string; pin: string; salt: string }>();
      for (const r of results) if (same(await hashPass(String(b.pin ?? ''), r.salt), r.pin)) {
        if (crewLimit(await planOf(env, comp.id)) === 0) return fail('Het ploegportaal staat niet aan voor dit bedrijf. Vraag het aan uw werkgever.', 403);
        return json({ token: await session(env, comp.id, 'crew', r.id), crew: r.id });
      }
    }
    await attempt(env, `c:${cc}`);
    return fail('Bedrijfscode of pincode klopt niet.', 401);
  }

  // --- klant: via zijn link, zonder login
  const pub = path.match(/^\/public\/([\w-]{20,})(\/event|\/logo)?$/);
  if (pub) {
    const l = await env.DB.prepare('SELECT company, customer FROM links WHERE token = ?').bind(pub[1]).first<{ company: string; customer: string }>();
    if (!l) return fail('Deze link werkt niet (meer).', 404);
    const s = await current(env, l.company);
    const c = s?.customers.find((x) => x.id === l.customer);
    if (!s || !c) return fail('Deze link werkt niet (meer).', 404);
    if (!pub[2]) return json({ account: publicAccount(s.account), customer: publicCustomer(c) });
    if (pub[2] === '/logo') { // logo van de vakman voor de afrondingsmail (mailprogramma's tonen geen data-URL's)
      const m = s.account.logo?.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
      if (!m) return fail('Geen logo.', 404);
      return new Response(Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0)), { headers: { 'content-type': m[1], 'cache-control': 'public, max-age=86400' } });
    }
    if (req.method !== 'POST') return fail('Niet toegelaten.', 405);
    if (await ipLimited(env, req, 'klant', 120)) return fail('Te veel aanvragen. Probeer het over een kwartier opnieuw.', 429);
    const ev = cleanPublic(await body<Ev>());
    if (!ev) return fail('Niet toegelaten.', 403);
    ev.cid = l.customer; // een klant kan alleen zijn eigen werf aanpassen
    await addEvent(env, l.company, ev, 'klant');
    if (ev.t === 'sign-quote') await syncBooks(env, l.company, url.origin); // voorschotfactuur meteen via het eigen programma
    const after = await current(env, l.company);
    return json({ account: publicAccount(after!.account), customer: publicCustomer(after!.customers.find((x) => x.id === l.customer)!) });
  }

  // --- terug van het facturatieprogramma na het koppelen (in de browser, zonder login)
  const cb = path.match(/^\/books\/(\w+)\/callback$/);
  if (cb && req.method === 'GET') {
    const p = providerById(cb[1]);
    const st = url.searchParams.get('state') ?? '';
    const company = st && (await env.STATE.get(`oauth:${st}`));
    if (!p || !company) return page('Koppelen mislukt', 'Deze link is verlopen. Probeer opnieuw vanuit AYB, bij Instellingen.');
    await env.STATE.delete(`oauth:${st}`);
    const code = url.searchParams.get('code');
    if (!code) return page('Niet gekoppeld', `U gaf AYB geen toegang tot ${p.name}. U kan het later opnieuw proberen bij Instellingen.`);
    try {
      const pe = withEnv(p, env);
      const t = await pe.token(env, { code }, redirectFor(url.origin, p.id));
      const c: Conn & { origin: string } = { ...t, extra: {}, origin: url.origin };
      c.extra = await pe.setup(c);
      await env.DB.prepare('INSERT OR REPLACE INTO books (company, provider, data, since, error) VALUES (?, ?, ?, ?, NULL)').bind(company, p.id, await seal(env, c), Date.now()).run();
    } catch (e) {
      return page('Koppelen mislukt', `${p.name} gaf een fout: ${(e as Error).message.slice(0, 160)}`);
    }
    return page(`Gekoppeld met ${p.name}`, 'Vanaf nu vertrekken uw facturen en herinneringen uit uw eigen programma. U mag dit venster sluiten en teruggaan naar AYB.');
  }

  const me = await who(env, req);
  if (!me) return fail('Meld u eerst aan.', 401);

  // --- pushmeldingen: dit toestel aanmelden (vakman of ploeg)
  if (path === '/push/register' && req.method === 'POST') {
    const b = await body<{ token?: string }>();
    if (!b.token || !/^[0-9a-f]{32,200}$/i.test(b.token)) return fail('Ongeldig toestel.');
    await register(env, me.company, { token: b.token, role: me.role, crew: me.crew, at: Date.now() });
    return json({ ok: true, ready: pushReady(env) });
  }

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
      if (ev.t === 'crew') { // de ploeg past haar eigen samenstelling aan
        await addEvent(env, me.company, { t: 'crew', cid: '', crewId: me.crew!, members: clip(ev.members, 300), size: Number(ev.size) || undefined }, 'ploeg');
        return json({ ok: true });
      }
      if (ev.t !== 'shift' && ev.t !== 'report') return fail('Niet toegelaten.', 403);
      const c = s?.customers.find((x) => x.id === ev.cid);
      if (!c || c.job?.crewId !== me.crew) return fail('Deze werf is niet van uw ploeg.', 403);
      if (ev.t === 'shift' && (!ev.shift || typeof ev.shift !== 'object')) return fail('Ongeldige gegevens.');
      if (ev.t === 'report' && (!ev.report || typeof ev.report !== 'object' || typeof ev.report.text !== 'string')) return fail('Ongeldige gegevens.');
      if (ev.t === 'shift') ev.shift.crewId = me.crew!; else { ev.report.crewId = me.crew!; ev.report.text = ev.report.text.slice(0, 2000); }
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
    ctx.waitUntil(afterChange(env, me.company, url.origin));
    ctx.waitUntil(notifyPlanning(env, me.company, old, b));
    ctx.waitUntil(logChanges(env.STATE, me.company, old, b).catch(() => {}));
    if ((await env.STATE.get('origin')) !== url.origin) ctx.waitUntil(env.STATE.put('origin', url.origin));
    return json({ rev: (old?.rev ?? 0) + 1 });
  }
  if (path === '/events' && req.method === 'GET') {
    const since = Number(url.searchParams.get('since') ?? 0);
    const { results } = await env.DB.prepare('SELECT id, body, source, at FROM events WHERE company = ? AND id > ? ORDER BY id LIMIT 500').bind(me.company, since).all<{ id: number; body: string; source: string; at: number }>();
    return json(results.map((r) => ({ id: r.id, ev: JSON.parse(r.body), source: r.source, at: r.at })));
  }
  if (path === '/crews' && req.method === 'PUT') {
    const b = await body<{ crews: { id: string; pin?: string }[] }>();
    const max = crewLimit(await planOf(env, me.company));
    const { results: had } = await env.DB.prepare('SELECT id FROM crews WHERE company = ?').bind(me.company).all<{ id: string }>();
    const fresh = new Set((b.crews ?? []).filter((c) => c.pin && !had.some((h) => h.id === c.id)).map((c) => c.id));
    if (fresh.size && had.length + fresh.size > max) return fail(max === 0 ? 'Ploeglogins zitten niet in uw pakket.' : `Uw pakket heeft tot ${max} ploeglogins.`, 403);
    for (const c of b.crews ?? []) {
      if (!c.pin) continue;
      if (!/^\d{4,8}$/.test(c.pin)) return fail('Een pincode is 4 tot 8 cijfers.');
      const salt = random(16);
      await env.DB.batch([
        env.DB.prepare('INSERT INTO crews (company, id, pin, salt) VALUES (?, ?, ?, ?) ON CONFLICT (company, id) DO UPDATE SET pin = excluded.pin, salt = excluded.salt').bind(me.company, c.id, await hashPass(c.pin, salt), salt),
        // nieuwe pincode: toestellen met de oude pincode moeten opnieuw aanmelden
        env.DB.prepare("DELETE FROM sessions WHERE company = ? AND role = 'crew' AND crew = ?").bind(me.company, c.id),
      ]);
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
  // --- facturatieprogramma
  if (path === '/books' && req.method === 'GET') {
    const row = await booksRow(env, me.company);
    let connected;
    if (row) {
      const { results } = await env.DB.prepare("SELECT state, COUNT(*) AS n FROM book_refs WHERE company = ? AND provider = ? AND kind = 'invoice' GROUP BY state").bind(me.company, row.provider).all<{ state: string; n: number }>();
      const n = (k: string) => results.find((r) => r.state === k)?.n ?? 0;
      connected = { id: row.provider, name: providerById(row.provider)?.name ?? row.provider, since: row.since, error: row.error ?? undefined, sent: n('sent') + n('paid'), paid: n('paid') };
    }
    return json({ providers: PROVIDERS.map((p) => ({ id: p.id, name: p.name, countries: p.countries, kind: p.kind ?? 'oauth', ready: !!p.creds(env) && !!env.BOOKS_KEY })), connected });
  }
  const start = path.match(/^\/books\/(\w+)\/start$/);
  if (start && req.method === 'POST') {
    const p = providerById(start[1]);
    if (!p || !p.creds(env)) return fail('Dit programma kan nog niet gekoppeld worden.', 400);
    await aesKey(env);
    const st = random(18);
    await env.STATE.put(`oauth:${st}`, me.company, { expirationTtl: 900 });
    return json({ url: withEnv(p, env).authUrl(env, st, redirectFor(url.origin, p.id)) });
  }
  const key = path.match(/^\/books\/(\w+)\/key$/);
  if (key && req.method === 'POST') {
    const p = providerById(key[1]);
    if (!p?.connectKey) return fail('Dit programma koppelt u niet met een sleutel.', 400);
    const b = await body<{ url?: string; db?: string; login: string; key: string }>();
    if (!b.key || !b.login) return fail('Vul alle gegevens in.');
    await aesKey(env);
    const c = await p.connectKey({ ...b, url: b.url ?? '' }, env);
    c.extra = { ...c.extra, ...(await p.setup(c)) };
    await env.DB.prepare('INSERT OR REPLACE INTO books (company, provider, data, since, error) VALUES (?, ?, ?, ?, NULL)').bind(me.company, p.id, await seal(env, c), Date.now()).run();
    return json({ ok: true });
  }
  if (path === '/books' && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM books WHERE company = ?').bind(me.company).run();
    return json({ ok: true });
  }
  if (path === '/books/sync' && req.method === 'POST') {
    await afterChange(env, me.company, url.origin, true);
    const row = await booksRow(env, me.company);
    return row?.error ? fail(row.error, 502) : json({ ok: true });
  }
  // --- eigen wachtwoord wijzigen
  if (path === '/password' && req.method === 'POST') {
    const b = await body<{ old: string; new: string }>();
    if (await tooMany(env, `p:${me.company}`)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const u = await env.DB.prepare('SELECT email, pass, salt FROM users WHERE company = ?').bind(me.company).first<{ email: string; pass: string; salt: string }>();
    if (!u || !same(await hashPass(String(b.old ?? ''), u.salt), u.pass)) { await attempt(env, `p:${me.company}`); return fail('Uw huidige wachtwoord klopt niet.', 401); }
    if ((b.new ?? '').length < 8) return fail('Het nieuwe wachtwoord moet minstens 8 tekens hebben.');
    const salt = random(16);
    const t = req.headers.get('authorization')!.replace(/^Bearer /, '');
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pass = ?, salt = ? WHERE email = ?').bind(await hashPass(b.new, salt), salt, u.email),
      // andere toestellen afmelden, dit toestel blijft aangemeld
      env.DB.prepare("DELETE FROM sessions WHERE company = ? AND role = 'owner' AND token != ?").bind(me.company, await sha(t)),
    ]);
    return json({ ok: true });
  }

  // --- AYB-assistent (alleen pakket Bedrijf; tijdens de proefperiode staat alles open)
  if (path === '/assistant' && req.method === 'POST') {
    if (effective(await planOf(env, me.company)) !== 'bedrijf') return fail('De assistent zit in het pakket Bedrijf.', 403);
    if (!assistReady(env)) return fail('De assistent staat nog niet aan.', 503);
    const day = new Date().toISOString().slice(0, 10), key = `ai:${me.company}:${day}`;
    const used = Number((await env.STATE.get(key)) ?? 0);
    if (used >= 60) return fail('Genoeg gevraagd voor vandaag. Morgen kan het weer.', 429);
    await env.STATE.put(key, String(used + 1), { expirationTtl: 2 * 86400 });
    const b = await body<{ messages: Msg[]; todo?: Item[]; setup?: Item[]; lang?: string }>();
    const items = (l?: Item[]) => (Array.isArray(l) ? l : []).slice(0, 40).map((x) => ({ text: clip(x.text, 160), sub: clip(x.sub, 200), to: clip(x.to, 200) }));
    const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' as const : 'user' as const, text: clip(m.text, 3000) })).filter((m) => m.text);
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return fail('Geen vraag.');
    const s = await current(env, me.company);
    if (!s) return fail('Bewaar eerst uw gegevens (even online gaan).', 409);
    try { return json(await assist(env, s.account, s.customers, msgs, items(b.todo), items(b.setup), clip(b.lang, 5) || 'nl')); }
    catch { return fail('De assistent is even niet bereikbaar. Probeer het straks opnieuw.', 502); }
  }

  // --- abonnement van de vakman (betalen gebeurt op de website; facturen komen later van daar)
  if (path === '/abonnement' && req.method === 'GET') {
    const c = await env.DB.prepare('SELECT created FROM companies WHERE id = ?').bind(me.company).first<{ created: number }>();
    const created = c?.created ?? Date.now();
    const p = planById(await planOf(env, me.company));
    return json({ plan: p ? { id: p.id, name: p.name, price: p.price } : null, created, trialEnds: created + 14 * 86400000, invoices: [] });
  }

  // --- beheer (alleen de oprichter van AYB)
  if (path === '/admin/me' && req.method === 'GET') return json({ founder: await founder(env, me) });
  if (path.startsWith('/admin/')) {
    if (!(await founder(env, me))) return fail('Niet toegelaten.', 403);
    if (path === '/admin/accounts' && req.method === 'GET') {
      const { results } = await env.DB.prepare(`SELECT u.email, u.name, c.id, c.code, c.created,
          (SELECT MAX(created) FROM sessions s WHERE s.company = c.id) AS seen,
          (SELECT COUNT(*) FROM crews k WHERE k.company = c.id) AS crews,
          EXISTS (SELECT 1 FROM demo_requests d WHERE d.company = c.id) AS demo,
          (SELECT p.plan FROM plans p WHERE p.company = c.id) AS plan
        FROM users u JOIN companies c ON c.id = u.company ORDER BY c.created DESC`).all<{ email: string; name: string; id: string; code: string; created: number; seen: number | null; crews: number; demo: number; plan: string | null }>();
      const { results: pins } = await env.DB.prepare('SELECT company, id FROM crews').all<{ company: string; id: string }>();
      const list = await Promise.all(results.map(async (r) => {
        const s = await snapshot(env, r.id);
        const a = s?.account;
        const steps = a ? setupSteps(a, r.plan, pins.filter((p) => p.company === r.id).map((p) => p.id)) : [];
        return { email: r.email, name: a?.name || r.name || '', company: a?.company ?? '', phone: a?.phone ?? '', trade: a?.trade ?? '', country: a?.country ?? '',
          code: r.code, created: r.created, seen: r.seen ?? undefined, crews: r.crews, demo: !!r.demo, plan: r.plan ?? null, customers: s?.customers.length ?? 0,
          setup: { done: steps.filter((x) => x.done).length, total: steps.length } };
      }));
      return json({ accounts: list });
    }
    if (path === '/admin/account' && req.method === 'GET') {
      // profiel van één vakman: gegevens, cijfers, startlijst en recente aanpassingen
      const u = await env.DB.prepare('SELECT u.email, c.id, c.code, c.created FROM users u JOIN companies c ON c.id = u.company WHERE u.email = ?')
        .bind((url.searchParams.get('email') ?? '').trim().toLowerCase()).first<{ email: string; id: string; code: string; created: number }>();
      if (!u) return fail('Dit account bestaat niet.', 404);
      const s = await current(env, u.id);
      const plan = await planOf(env, u.id);
      const { results: pins } = await env.DB.prepare('SELECT id FROM crews WHERE company = ?').bind(u.id).all<{ id: string }>();
      const { results: evs } = await env.DB.prepare('SELECT body, source, at FROM events WHERE company = ? ORDER BY id DESC LIMIT 25').bind(u.id).all<{ body: string; source: string; at: number }>();
      const seen = await env.DB.prepare('SELECT MAX(created) AS at, COUNT(*) AS n FROM sessions WHERE company = ?').bind(u.id).first<{ at: number | null; n: number }>();
      const a = s?.account, cs = s?.customers ?? [];
      const names = new Map(cs.map((c) => [c.id, c.name]));
      const inv = cs.flatMap((c) => c.invoices ?? []);
      const sum = (l: { incl: number }[]) => Math.round(l.reduce((x, i) => x + i.incl, 0));
      return json({
        email: u.email, code: u.code, created: u.created, plan, seen: seen?.at ?? null, devices: seen?.n ?? 0, rev: s?.rev ?? 0,
        profile: a ? { name: a.name, company: a.company, vat: a.vat, email: a.email, phone: a.phone, address: [a.street, [a.postcode, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
          trade: a.trade, country: a.country, lang: a.lang ?? 'nl', logo: !!a.logo, reviewUrl: a.reviewUrl ?? '', books: a.books?.name ?? '', device: a.deviceId,
          hourly: a.hourly, marginMaterial: a.marginMaterial, marginLabour: a.marginLabour, deposit: a.deposit, paymentDays: a.paymentDays ?? 14,
          suppliers: (a.suppliers ?? []).length, articles: (a.suppliers ?? []).reduce((x, p) => x + p.articles.length, 0), orderEmail: a.orderEmail ?? '',
          crews: (a.crews ?? []).map((c) => ({ name: c.name, members: c.members, size: c.size ?? null, pin: pins.some((p) => p.id === c.id) })) } : null,
        stats: { customers: cs.length, measured: cs.filter((c) => c.survey).length, quotes: cs.filter((c) => c.quote).length, signed: cs.filter((c) => c.quote?.signedAt).length,
          jobs: cs.filter((c) => c.job && !c.job.doneAt).length, done: cs.filter((c) => c.job?.doneAt).length,
          invoiced: sum(inv), paid: sum(inv.filter((i) => i.paidAt)), open: sum(inv.filter((i) => !i.paidAt)), late: inv.filter((i) => !i.paidAt && i.due < Date.now()).length },
        setup: a ? setupSteps(a, plan, pins.map((p) => p.id)).map((x) => ({ id: x.id, text: x.text, done: x.done })) : [],
        log: (await readLog(env.STATE, u.id)).slice(0, 30),
        events: evs.map((r) => { const ev = JSON.parse(r.body) as Ev; return { t: ev.t, who: r.source, at: r.at, name: names.get(ev.cid) ?? '' }; }),
      });
    }
    if (path === '/admin/demo' && req.method === 'GET') {
      const { results } = await env.DB.prepare('SELECT id, naam, email, telefoon, bedrijf, vak, land, bericht, ref, bron, status, created, decided FROM demo_requests ORDER BY id DESC LIMIT 300').all();
      return json({ requests: results });
    }
    if (path === '/admin/demo/approve' && req.method === 'POST') {
      const b = await body<{ id: number }>();
      const r = await env.DB.prepare('SELECT id, naam, email, status FROM demo_requests WHERE id = ?').bind(b.id).first<{ id: number; naam: string; email: string; status: string }>();
      if (!r) return fail('Deze aanvraag bestaat niet.', 404);
      if (r.status === 'goedgekeurd') return fail('Deze aanvraag is al goedgekeurd. Vergat de persoon het wachtwoord? Maak dan een tijdelijk wachtwoord bij Accounts.');
      const u = await demoUser(env, r.email, r.naam);
      if (!u) return fail('Er bestaat al een account met dit e-mailadres.', 409);
      await env.DB.prepare("UPDATE demo_requests SET status = 'goedgekeurd', decided = ?, company = ? WHERE id = ?").bind(Date.now(), u.company, r.id).run();
      return json({ email: r.email, password: u.password });
    }
    if (path === '/admin/demo/reject' && req.method === 'POST') {
      const b = await body<{ id: number }>();
      await env.DB.prepare("UPDATE demo_requests SET status = 'afgewezen', decided = ? WHERE id = ? AND status = 'nieuw'").bind(Date.now(), b.id).run();
      return json({ ok: true });
    }
    if (path === '/admin/demo/account' && req.method === 'POST') {
      // zelf een demo-account maken (bv. voor Apple of Google die de app nakijken)
      const b = await body<{ email: string; naam?: string }>();
      const email = clip(b.email, 160).toLowerCase(), naam = clip(b.naam, 120) || 'Demo';
      if (!emailOk(email)) return fail('Geef een geldig e-mailadres.');
      const u = await demoUser(env, email, naam);
      if (!u) return fail('Er bestaat al een account met dit e-mailadres.', 409);
      await env.DB.prepare("INSERT INTO demo_requests (naam, email, telefoon, bron, status, created, decided, company) VALUES (?, ?, '', 'beheer', 'goedgekeurd', ?, ?, ?)").bind(naam, email, Date.now(), Date.now(), u.company).run();
      return json({ email, password: u.password });
    }
    if (path === '/admin/plan' && req.method === 'POST') {
      // pakket van een vakman zetten, tot de website dit zelf doet ('' = terug naar proefperiode)
      const b = await body<{ email: string; plan: string }>();
      const u = await env.DB.prepare('SELECT company FROM users WHERE email = ?').bind((b.email ?? '').trim().toLowerCase()).first<{ company: string }>();
      if (!u) return fail('Dit account bestaat niet.', 404);
      const p = planById(b.plan);
      if (b.plan && !p) return fail('Onbekend pakket.');
      if (p) await env.DB.prepare('INSERT INTO plans (company, plan, since) VALUES (?, ?, ?) ON CONFLICT (company) DO UPDATE SET plan = excluded.plan, since = excluded.since').bind(u.company, p.id, Date.now()).run();
      else await env.DB.prepare('DELETE FROM plans WHERE company = ?').bind(u.company).run();
      return json({ ok: true, plan: p?.id ?? null });
    }
    if (path === '/admin/reset' && req.method === 'POST') {
      const b = await body<{ email: string }>();
      const email = (b.email ?? '').trim().toLowerCase();
      const u = await env.DB.prepare('SELECT company FROM users WHERE email = ?').bind(email).first<{ company: string }>();
      if (!u) return fail('Dit account bestaat niet.', 404);
      if (u.company === me.company) return fail('Uw eigen wachtwoord wijzigt u bij Account.');
      const pass = tempPass(), salt = random(16);
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET pass = ?, salt = ? WHERE email = ?').bind(await hashPass(pass, salt), salt, email),
        env.DB.prepare("DELETE FROM sessions WHERE company = ? AND role = 'owner'").bind(u.company),
        env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind(`u:${email}`),
      ]);
      // het tijdelijke wachtwoord wordt nergens bewaard: alleen nu één keer getoond
      return json({ password: pass });
    }
    return fail('Onbekend adres.', 404);
  }
  // --- account volledig verwijderen (Apple 5.1.1(v), Google Play, GDPR): alles van dit bedrijf wordt gewist
  if (path === '/account' && req.method === 'DELETE') {
    const b = await body<{ password?: string }>();
    if (await tooMany(env, `p:${me.company}`)) return fail('Te veel pogingen. Probeer het over een kwartier opnieuw.', 429);
    const u = await env.DB.prepare('SELECT email, pass, salt FROM users WHERE company = ?').bind(me.company).first<{ email: string; pass: string; salt: string }>();
    if (!u || !same(await hashPass(String(b.password ?? ''), u.salt), u.pass)) { await attempt(env, `p:${me.company}`); return fail('Uw wachtwoord klopt niet.', 401); }
    await wipeCompany(env, me.company, u.email);
    return json({ ok: true });
  }
  if (path === '/logout' && req.method === 'POST') {
    const t = req.headers.get('authorization')!.replace(/^Bearer /, '');
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(t)).run();
    return json({ ok: true });
  }
  return fail('Onbekend adres.', 404);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    mock.base = env.BOOKS_MOCK ?? '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: H });
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url, ctx); } catch (e) {
        if (e instanceof BooksError) return fail(e.message, e.status);
        console.error(e); // in de logs van Cloudflare, niet naar buiten
        return fail('Er ging iets mis op de server. Probeer het zo meteen opnieuw.', 500);
      }
    }
    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('AYB', { status: 200 });
  },
  async scheduled(_c: ScheduledController, env: Env) { mock.base = env.BOOKS_MOCK ?? ''; await cron(env); },
};

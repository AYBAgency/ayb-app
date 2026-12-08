/// <reference types="@cloudflare/workers-types" />
/**
 * Abonnementen via Mollie. Betalen gebeurt alleen op de website (getayb.io), nooit in de app.
 *
 * Verloop:
 * 1. De website maakt (of meldt aan) een account en roept POST /api/billing/start op.
 * 2. De vakman betaalt €0,01 om zijn rekening of kaart te bevestigen (Bancontact, iDEAL, kaart, Apple Pay,
 *    Google Pay, PayPal). Zo krijgt Mollie een machtiging en hoeft hij niets meer te doen.
 * 3. Mollie meldt de betaling op /api/billing/webhook. Dan maakt de server het abonnement aan,
 *    dat pas start na de 14 gratis dagen.
 * 4. Elke maand (of elk jaar) belt Mollie opnieuw de webhook; de status komt in de tabel billing,
 *    en de app toont het pakket via GET /api/abonnement.
 *
 * Prijzen (Boss, 7/12/2026): €200 / €499 / €899 / €1.499 per maand excl. btw. Jaarbetaling: 1 maand gratis bij
 * de twee kleinste, 3 maanden bij de twee grootste. België: 21% btw. Nederland: btw verlegd (0%) met een geldig
 * btw-nummer. De pakketnamen zijn voorlopig (agent 5 beslist met Boss): enkel de naam hieronder aanpassen.
 */

export interface BillingEnv { DB: D1Database; MOLLIE_API_KEY?: string; MOLLIE_MOCK?: string /* alleen voor tests: nepserver */ }

export type PlanId = 'p1' | 'p2' | 'p3' | 'p4';
export type Period = 'month' | 'year';
export const PLANS: Record<PlanId, { name: string; month: number; freeMonths: number }> = {
  p1: { name: 'Start', month: 200, freeMonths: 1 },
  p2: { name: 'Vakman', month: 499, freeMonths: 1 },
  p3: { name: 'Ploeg', month: 899, freeMonths: 3 },
  p4: { name: 'Bedrijf', month: 1499, freeMonths: 3 },
};
export const TRIAL_DAYS = 14;
const DAY = 86400000;

/** Prijs excl. btw voor één periode. */
export const net = (p: PlanId, period: Period) => (period === 'month' ? PLANS[p].month : PLANS[p].month * (12 - PLANS[p].freeMonths));
/** Btw-tarief: NL met btw-nummer = verlegd. */
export const vatRate = (country: string, vat: string) => (country === 'NL' && /^NL\d{9}B\d{2}$/.test(vat) ? 0 : 0.21);
const money = (n: number) => ({ currency: 'EUR', value: n.toFixed(2) });
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export class MollieError extends Error { constructor(msg: string, public status = 502) { super(msg); } }

async function mollie<T>(env: BillingEnv, method: string, path: string, body?: unknown): Promise<T> {
  if (!env.MOLLIE_API_KEY) throw new MollieError('Online betalen staat nog niet aan.', 503);
  const r = await fetch(`${env.MOLLIE_MOCK || 'https://api.mollie.com'}/v2${path}`, {
    method,
    headers: { authorization: `Bearer ${env.MOLLIE_API_KEY}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return {} as T;
  const j = (await r.json().catch(() => ({}))) as T & { detail?: string };
  if (!r.ok) throw new MollieError(`Betaalprovider: ${j.detail ?? r.status}`);
  return j;
}

export interface BillingRow {
  company: string; plan: PlanId; period: Period; country: string; vat: string; customer: string | null;
  mandate: string | null; subscription: string | null; status: string; ref: string | null; trial_ends: number; next: number | null; updated: number;
}
const row = (env: BillingEnv, company: string) => env.DB.prepare('SELECT * FROM billing WHERE company = ?').bind(company).first<BillingRow>();

/** Waar de website na het betalen naar terug mag (geen willekeurige adressen). */
const RETURN_OK = /^https:\/\/([a-z0-9-]+\.)*(getayb\.io|ayb\.agency|lovable\.app|workers\.dev)(\/|$)/;

/** Stap 1: betaling van €0,01 om de machtiging te krijgen. Geeft het adres van de betaalpagina terug. */
export async function start(env: BillingEnv, origin: string, company: string, email: string, b: { plan?: string; period?: string; country?: string; vat?: string; ref?: string; name?: string; redirect?: string }) {
  const plan = b.plan as PlanId, period = b.period === 'year' ? 'year' : 'month';
  if (!(plan in PLANS)) throw new MollieError('Kies een pakket.', 400);
  const country = b.country === 'NL' ? 'NL' : 'BE';
  const vat = String(b.vat ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const redirect = String(b.redirect ?? '');
  if (!RETURN_OK.test(redirect)) throw new MollieError('Ongeldig terugkeeradres.', 400);
  const c = await env.DB.prepare('SELECT created FROM companies WHERE id = ?').bind(company).first<{ created: number }>();
  const trialEnds = (c?.created ?? Date.now()) + TRIAL_DAYS * DAY;
  const old = await row(env, company);
  if (old?.subscription && old.status !== 'canceled') throw new MollieError('U hebt al een abonnement. Wijzig het bij uw account op de website.', 409);
  const customer = old?.customer ?? (await mollie<{ id: string }>(env, 'POST', '/customers', { name: String(b.name ?? '').slice(0, 120) || email, email, metadata: { company } })).id;
  await env.DB.prepare(`INSERT INTO billing (company, plan, period, country, vat, customer, status, ref, trial_ends, updated) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    ON CONFLICT(company) DO UPDATE SET plan = excluded.plan, period = excluded.period, country = excluded.country, vat = excluded.vat, customer = excluded.customer, status = 'pending', ref = COALESCE(billing.ref, excluded.ref), updated = excluded.updated`)
    .bind(company, plan, period, country, vat, customer, String(b.ref ?? '').slice(0, 60) || null, trialEnds, Date.now()).run();
  const p = await mollie<{ id: string; _links: { checkout?: { href: string } } }>(env, 'POST', '/payments', {
    amount: money(0.01), description: 'AYB: rekening bevestigen (proefperiode 14 dagen gratis)', sequenceType: 'first', customerId: customer,
    redirectUrl: redirect, webhookUrl: `${origin}/api/billing/webhook`, metadata: { company, kind: 'first' },
  });
  const url = p._links.checkout?.href;
  if (!url) throw new MollieError('De betaalpagina kon niet geopend worden.');
  return { checkoutUrl: url };
}

async function subscribe(env: BillingEnv, origin: string, r: BillingRow, mandate: string, startAt: number) {
  const gross = Math.round(net(r.plan, r.period) * (1 + vatRate(r.country, r.vat)) * 100) / 100;
  const s = await mollie<{ id: string; nextPaymentDate?: string }>(env, 'POST', `/customers/${r.customer}/subscriptions`, {
    amount: money(gross), interval: r.period === 'year' ? '12 months' : '1 month', startDate: ymd(Math.max(startAt, Date.now() + DAY)),
    description: `AYB ${PLANS[r.plan].name} (${r.period === 'year' ? 'jaarlijks' : 'maandelijks'}) ${Date.now().toString(36)}`,
    mandateId: mandate, webhookUrl: `${origin}/api/billing/webhook`, metadata: { company: r.company },
  });
  await env.DB.prepare("UPDATE billing SET mandate = ?, subscription = ?, status = ?, next = ?, updated = ? WHERE company = ?")
    .bind(mandate, s.id, r.status === 'active' || r.status === 'past_due' || startAt <= Date.now() ? 'active' : 'trial', s.nextPaymentDate ? Date.parse(s.nextPaymentDate) : startAt, Date.now(), r.company).run();
}

/** Mollie meldt een betaling. We vertrouwen enkel wat we zelf bij Mollie opvragen. */
export async function webhook(env: BillingEnv, origin: string, id: string) {
  if (!/^tr_\w+$/.test(id)) return;
  const p = await mollie<{ id: string; status: string; sequenceType: string; mandateId?: string; subscriptionId?: string; customerId?: string; amount: { value: string }; paidAt?: string; metadata?: { company?: string; kind?: string } }>(env, 'GET', `/payments/${id}`);
  const company = p.metadata?.company
    ?? (p.subscriptionId ? (await env.DB.prepare('SELECT company FROM billing WHERE subscription = ?').bind(p.subscriptionId).first<{ company: string }>())?.company : undefined);
  if (!company) return;
  await env.DB.prepare('INSERT INTO billing_payments (id, company, amount, status, kind, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = excluded.status, at = excluded.at')
    .bind(p.id, company, Number(p.amount.value), p.status, p.sequenceType, p.paidAt ? Date.parse(p.paidAt) : Date.now()).run();
  const r = await row(env, company);
  if (!r) return;
  if (p.sequenceType === 'first') {
    if (p.status === 'paid' && p.mandateId && r.status === 'pending' && r.customer === p.customerId) await subscribe(env, origin, r, p.mandateId, r.trial_ends);
    else if (['failed', 'canceled', 'expired'].includes(p.status) && r.status === 'pending') await env.DB.prepare("UPDATE billing SET status = 'unpaid', updated = ? WHERE company = ?").bind(Date.now(), company).run();
    return;
  }
  if (p.subscriptionId !== r.subscription) return;
  if (p.status === 'paid') {
    const s = await mollie<{ nextPaymentDate?: string }>(env, 'GET', `/customers/${r.customer}/subscriptions/${r.subscription}`).catch(() => ({} as { nextPaymentDate?: string }));
    await env.DB.prepare("UPDATE billing SET status = 'active', next = ?, updated = ? WHERE company = ?").bind(s.nextPaymentDate ? Date.parse(s.nextPaymentDate) : r.next, Date.now(), company).run();
  } else if (['failed', 'expired', 'canceled'].includes(p.status)) {
    await env.DB.prepare("UPDATE billing SET status = 'past_due', updated = ? WHERE company = ?").bind(Date.now(), company).run();
  }
}

/** Van pakket of betaalritme wisselen: oud abonnement stoppen, nieuw starten op de volgende betaaldatum. */
export async function change(env: BillingEnv, origin: string, company: string, b: { plan?: string; period?: string }) {
  const r = await row(env, company);
  if (!r?.mandate || !r.customer) throw new MollieError('Start eerst een abonnement.', 409);
  const plan = b.plan as PlanId;
  if (!(plan in PLANS)) throw new MollieError('Kies een pakket.', 400);
  const period: Period = b.period === 'year' ? 'year' : 'month';
  if (r.subscription && r.status !== 'canceled') await mollie(env, 'DELETE', `/customers/${r.customer}/subscriptions/${r.subscription}`).catch(() => undefined);
  await env.DB.prepare('UPDATE billing SET plan = ?, period = ? WHERE company = ?').bind(plan, period, company).run();
  await subscribe(env, origin, { ...r, plan, period }, r.mandate, Math.max(r.next ?? 0, r.trial_ends));
}

/** Opzeggen: er wordt niets meer afgeschreven; de betaalde periode loopt uit. */
export async function cancel(env: BillingEnv, company: string) {
  const r = await row(env, company);
  if (!r) return;
  if (r.subscription && r.customer && r.status !== 'canceled') await mollie(env, 'DELETE', `/customers/${r.customer}/subscriptions/${r.subscription}`).catch((e) => { if (env.MOLLIE_API_KEY) throw e; });
  await env.DB.prepare("UPDATE billing SET status = 'canceled', updated = ? WHERE company = ?").bind(Date.now(), company).run();
}

/** Wat de app en de website tonen. Prijs = per maand excl. btw (bij jaarbetaling omgerekend). */
export async function status(env: BillingEnv, company: string) {
  const c = await env.DB.prepare('SELECT created FROM companies WHERE id = ?').bind(company).first<{ created: number }>();
  const created = c?.created ?? Date.now();
  const r = await row(env, company);
  const live = r && ['trial', 'active', 'past_due'].includes(r.status);
  return {
    plan: live ? { id: r.plan, name: PLANS[r.plan].name, price: Math.round((net(r.plan, r.period) / (r.period === 'year' ? 12 : 1)) * 100) / 100, period: r.period, renews: r.next ?? undefined } : null,
    status: r?.status ?? 'none', created, trialEnds: r?.trial_ends ?? created + TRIAL_DAYS * DAY,
    invoices: [] as unknown[], // facturen van AYB agency volgen via het facturatieprogramma van AYB (Peppol)
  };
}

/** Publieke prijslijst voor de website (excl. btw). */
export const plans = () => Object.entries(PLANS).map(([id, p]) => ({ id, name: p.name, month: p.month, year: net(id as PlanId, 'year'), freeMonths: p.freeMonths }));

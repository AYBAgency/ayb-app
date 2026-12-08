/// <reference types="@cloudflare/workers-types" />
/**
 * Ambassadeursprogramma (zie de ambassadeursovereenkomst, art. 1, 4, 5, 6 en 7).
 *
 * - Elke ambassadeur heeft een eigen code (?ref=CODE op de website, 90 dagen onthouden).
 * - Een nieuw bedrijf dat zich met een code registreert, wordt aan die ambassadeur gekoppeld.
 *   Zolang er nog niets betaald is, telt de laatste code (art. 4.2); na de eerste betaling ligt het vast (art. 4.3).
 * - Elke ontvangen abonnementsbetaling (excl. btw, na korting) geeft commissie:
 *   30% in de eerste 24 maanden na de eerste betaling van die klant, daarna 10% zolang de klant betaalt.
 *   Stopt de klant langer dan 12 maanden, dan vervalt de koppeling (art. 5.3).
 * - Terugbetalingen worden met dezelfde commissievoet verrekend (art. 7).
 * - Maandafrekening: onder €50 schuift het door, in december wordt alles uitbetaald (art. 6.4).
 *
 * Bedragen altijd in eurocent. Betalingen komen binnen via recordPayment (later de Mollie-webhook van de website).
 */

export const REGELS = {
  start: 0.3, // commissie in de beginperiode
  startMaanden: 24, // lengte van de beginperiode, vanaf de eerste betaling van de klant
  daarna: 0.1, // commissie na de beginperiode, zolang de klant betaalt (0 = stopt)
  terugkeerMaanden: 12, // klant die binnen deze termijn terugkomt, blijft gekoppeld
  minUitbetaling: 5000, // €50
};
export type Regels = typeof REGELS;

export type Soort = 'abonnement' | 'andere'; // andere = hardware, opleiding, eenmalig: geen commissie (art. 5.4)
export type Status = 'actief' | 'gestopt' | 'beeindigd'; // gestopt = zelf opgezegd (commissie loopt door), beeindigd = zware fout (art. 12.3)

/** Kalendermaand in Belgische tijd, bv. "2027-01". */
export const maandVan = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit' }).format(ms).slice(0, 7);
export function plusMaanden(ms: number, n: number) {
  const d = new Date(ms);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.getTime();
}

export interface CommissieVraag {
  soort: Soort;
  netto: number; // ontvangen bedrag excl. btw, in cent
  betaaldOp: number;
  eersteBetaling: number | null; // eerste betaling van deze klant (null = dit is de eerste)
  betaaldTot: number | null; // einde van de laatst betaalde periode (null = nog niets betaald)
  ambassadeur: { status: Status; einde?: number | null };
}
export interface CommissieAntwoord { voet: number; bedrag: number; reden?: string }

export function commissie(v: CommissieVraag, r: Regels = REGELS): CommissieAntwoord {
  if (v.soort !== 'abonnement') return { voet: 0, bedrag: 0, reden: 'Geen abonnement (art. 5.4).' };
  if (v.netto <= 0) return { voet: 0, bedrag: 0, reden: 'Niets ontvangen.' };
  if (v.ambassadeur.status === 'beeindigd' && (v.ambassadeur.einde ?? 0) <= v.betaaldOp) return { voet: 0, bedrag: 0, reden: 'Overeenkomst beëindigd wegens zware fout (art. 12.3).' };
  if (v.betaaldTot != null && v.betaaldOp > plusMaanden(v.betaaldTot, r.terugkeerMaanden)) return { voet: 0, bedrag: 0, reden: `Klant was langer dan ${r.terugkeerMaanden} maanden weg (art. 5.3).` };
  const eerste = v.eersteBetaling ?? v.betaaldOp;
  const voet = v.betaaldOp < plusMaanden(eerste, r.startMaanden) ? r.start : r.daarna;
  return { voet, bedrag: Math.round(v.netto * voet) };
}

export interface Lijn { ambassadeur: string; maand: string; bedrag: number }
export interface AfrekeningRij { ambassadeur: string; overgedragen: number; dezeMaand: number; totaal: number; uitbetalen: boolean; reedsBetaald: number }

/**
 * Afrekening van één maand per ambassadeur (art. 6).
 * overgedragen = wat uit vorige maanden nog openstaat; uitbetalen = vanaf €50, of in december elk positief saldo.
 */
export function afrekening(lijnen: Lijn[], uitbetaald: Lijn[], maand: string, r: Regels = REGELS): AfrekeningRij[] {
  const ids = new Set([...lijnen, ...uitbetaald].filter((l) => l.maand <= maand).map((l) => l.ambassadeur));
  const som = (ls: Lijn[], id: string, f: (m: string) => boolean) => ls.filter((l) => l.ambassadeur === id && f(l.maand)).reduce((s, l) => s + l.bedrag, 0);
  return [...ids].sort().map((id) => {
    const overgedragen = som(lijnen, id, (m) => m < maand) - som(uitbetaald, id, (m) => m < maand);
    const dezeMaand = som(lijnen, id, (m) => m === maand);
    const totaal = overgedragen + dezeMaand;
    const reedsBetaald = som(uitbetaald, id, (m) => m === maand);
    return { ambassadeur: id, overgedragen, dezeMaand, totaal, reedsBetaald, uitbetalen: totaal >= r.minUitbetaling || (maand.endsWith('-12') && totaal > 0) };
  });
}

/** Code zoals JANP27: letters uit de naam + 2 cijfers. */
export function maakCode(naam: string, rnd = Math.random) {
  const letters = naam.normalize('NFD').replace(/[^A-Za-z ]/g, '').toUpperCase().split(/\s+/).filter(Boolean);
  const basis = ((letters[0] ?? 'AYB').slice(0, 4) + (letters[1] ?? '').slice(0, 1)).padEnd(3, 'X');
  return basis + String(10 + Math.floor(rnd() * 90));
}
export const codeOk = (c: string) => /^[A-Z0-9]{3,16}$/.test(c);
export const normCode = (c: unknown) => (typeof c === 'string' ? c.trim().toUpperCase() : '');

/* ---------------- database ---------------- */
export interface Ambassadeur { id: string; code: string; naam: string; bedrijf: string | null; email: string; kbo: string | null; btw: number; iban: string | null; status: Status; created: number; ended: number | null }
interface DbEnv { DB: D1Database }

/**
 * Koppel een bedrijf aan de ambassadeur met deze code (art. 4). Geeft true als het gelukt is.
 * Niet bij een ongeldige of niet-actieve code, eigen aanbreng (zelfde e-mail), of als het bedrijf al betaalde.
 */
export async function koppel(env: DbEnv, company: string, code: string, via: 'code' | 'link', email?: string) {
  const c = normCode(code);
  if (!codeOk(c)) return false;
  const a = await env.DB.prepare("SELECT id, email FROM ambassadors WHERE code = ? AND status = 'actief'").bind(c).first<{ id: string; email: string }>();
  if (!a || (email && a.email.trim().toLowerCase() === email.trim().toLowerCase())) return false;
  if (await env.DB.prepare('SELECT 1 FROM payments WHERE company = ? LIMIT 1').bind(company).first()) return false;
  await env.DB.prepare(`INSERT INTO referrals (company, ambassador, via, at) VALUES (?, ?, ?, ?)
      ON CONFLICT(company) DO UPDATE SET ambassador = excluded.ambassador, via = excluded.via, at = excluded.at WHERE referrals.first_paid IS NULL`)
    .bind(company, a.id, via, Date.now()).run();
  return true;
}

export interface Betaling { id: string; company: string; soort: Soort; netto: number; betaaldOp: number; tot?: number }

/** Een ontvangen betaling boeken (idempotent: dezelfde id twee keer telt één keer). Geeft de commissie terug, of null. */
export async function recordPayment(env: DbEnv, p: Betaling, r: Regels = REGELS) {
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO payments (id, company, kind, net, paid_at, until) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(p.id, p.company, p.soort, Math.round(p.netto), p.betaaldOp, p.tot ?? null).run();
  if (!ins.meta.changes) return null;
  const ref = await env.DB.prepare('SELECT r.ambassador, r.first_paid, r.paid_until, a.status, a.ended FROM referrals r JOIN ambassadors a ON a.id = r.ambassador WHERE r.company = ?')
    .bind(p.company).first<{ ambassador: string; first_paid: number | null; paid_until: number | null; status: Status; ended: number | null }>();
  if (!ref) return null;
  const c = commissie({ soort: p.soort, netto: p.netto, betaaldOp: p.betaaldOp, eersteBetaling: ref.first_paid, betaaldTot: ref.paid_until, ambassadeur: { status: ref.status, einde: ref.ended } }, r);
  const lapsed = ref.paid_until != null && p.betaaldOp > plusMaanden(ref.paid_until, r.terugkeerMaanden);
  if (lapsed) {
    await env.DB.prepare('DELETE FROM referrals WHERE company = ?').bind(p.company).run();
    return c;
  }
  if (p.soort === 'abonnement') {
    const tot = p.tot ?? plusMaanden(p.betaaldOp, 1);
    await env.DB.prepare('UPDATE referrals SET first_paid = COALESCE(first_paid, ?), paid_until = MAX(COALESCE(paid_until, 0), ?) WHERE company = ?').bind(p.betaaldOp, tot, p.company).run();
  }
  if (c.bedrag) {
    await env.DB.prepare('INSERT INTO commissions (ambassador, company, payment, maand, basis, rate, cents, note, created) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)')
      .bind(ref.ambassador, p.company, p.id, maandVan(p.betaaldOp), Math.round(p.netto), c.voet, c.bedrag, Date.now()).run();
  }
  return c;
}

/** Terugbetaling of terugboeking van (een deel van) een betaling: commissie verrekenen in de lopende maand (art. 7.1). */
export async function recordRefund(env: DbEnv, paymentId: string, netto: number, op = Date.now()) {
  const pay = await env.DB.prepare('SELECT net, refunded FROM payments WHERE id = ?').bind(paymentId).first<{ net: number; refunded: number }>();
  if (!pay) return null;
  const bedrag = Math.min(Math.round(netto), pay.net - pay.refunded);
  if (bedrag <= 0) return null;
  await env.DB.prepare('UPDATE payments SET refunded = refunded + ? WHERE id = ?').bind(bedrag, paymentId).run();
  const c = await env.DB.prepare('SELECT ambassador, company, rate, maand FROM commissions WHERE payment = ? AND cents > 0 LIMIT 1').bind(paymentId).first<{ ambassador: string; company: string; rate: number; maand: string }>();
  if (!c) return null;
  const terug = -Math.round(bedrag * c.rate);
  await env.DB.prepare("INSERT INTO commissions (ambassador, company, payment, maand, basis, rate, cents, note, created) VALUES (?, ?, ?, ?, ?, ?, ?, 'terugbetaling', ?)")
    .bind(c.ambassador, c.company, paymentId, [maandVan(op), c.maand].sort()[1], -bedrag, c.rate, terug, Date.now()).run();
  return terug;
}

export async function maandAfrekening(env: DbEnv, maand: string) {
  const l = await env.DB.prepare('SELECT ambassador AS ambassadeur, maand, SUM(cents) AS bedrag FROM commissions WHERE maand <= ? GROUP BY ambassador, maand').bind(maand).all<Lijn>();
  const u = await env.DB.prepare('SELECT ambassador AS ambassadeur, maand, cents AS bedrag FROM payouts WHERE maand <= ?').bind(maand).all<Lijn>();
  const rijen = afrekening(l.results, u.results, maand);
  const amb = await env.DB.prepare('SELECT id, code, naam, bedrijf, email, kbo, btw, iban FROM ambassadors').all<Ambassadeur>();
  const byId = new Map(amb.results.map((a) => [a.id, a]));
  const detail = await env.DB.prepare('SELECT m.ambassador, k.code AS bedrijfscode, m.basis, m.rate, m.cents, m.note FROM commissions m LEFT JOIN companies k ON k.id = m.company WHERE m.maand = ? ORDER BY m.id').bind(maand).all<{ ambassador: string; bedrijfscode: string | null; basis: number; rate: number; cents: number; note: string | null }>();
  return rijen.map((r) => ({ ...r, ...pick(byId.get(r.ambassadeur)), lijnen: detail.results.filter((d) => d.ambassador === r.ambassadeur) }));
}
const pick = (a?: Ambassadeur) => (a ? { code: a.code, naam: a.naam, bedrijf: a.bedrijf, email: a.email, kbo: a.kbo, btw: a.btw, iban: a.iban } : {});

/**
 * Pakketten van AYB en wat erin zit.
 * Betalen en van pakket wisselen gebeurt op de website, nooit in de app.
 * Tijdens de gratis proefperiode (en zolang er nog geen pakket gekozen is) staat alles open.
 * Dit bestand wordt ook door de server gebruikt (ploeglogins).
 */
export type PlanId = 'meten' | 'vakman' | 'pro' | 'bedrijf';

/** customers = nieuwe klanten per kalendermaand. */
export interface Plan { id: PlanId; name: string; price: number; crews: number; customers: number }
export const PLANS: Plan[] = [
  { id: 'meten', name: 'Meten', price: 200, crews: 0, customers: 5 },
  { id: 'vakman', name: 'Vakman', price: 499, crews: 0, customers: 10 },
  { id: 'pro', name: 'Pro', price: 899, crews: 1, customers: Infinity },
  { id: 'bedrijf', name: 'Bedrijf', price: 1499, crews: Infinity, customers: Infinity },
];
export const planById = (id?: string | null) => PLANS.find((p) => p.id === id);
const rank = (id: PlanId) => PLANS.findIndex((p) => p.id === id);

export type Feature = 'offerte' | 'facturen' | 'premies' | 'klantportaal' | 'leveranciers' | 'meerwerk' | 'nazorg' | 'planning' | 'ploeg' | 'uren' | 'opvolgen';

/** Vanaf welk pakket een functie erbij zit. Meten (opmeten, grondplan, 3D) zit overal in. */
export const FEATURE_FROM: Record<Feature, PlanId> = {
  offerte: 'vakman', facturen: 'vakman', premies: 'vakman', klantportaal: 'vakman',
  leveranciers: 'vakman', meerwerk: 'vakman', nazorg: 'vakman',
  planning: 'pro', ploeg: 'pro', uren: 'pro', opvolgen: 'pro',
};

export const FEATURE_NAME: Record<Feature, string> = {
  offerte: 'Offertes en handtekening', facturen: 'Facturen en betalingen', premies: 'Premies',
  klantportaal: 'Klantenpagina', leveranciers: 'Leveranciers en bestellingen', meerwerk: 'Meerwerk',
  nazorg: 'Nazorg', planning: 'Planning met sms', ploeg: 'Ploegportaal en ploeglogins', uren: 'Uren en winst', opvolgen: 'Te late betalingen automatisch opvolgen',
};

/** Wat in het pakket zit, in de volgorde van de pakketten (voor het scherm Abonnement). */
export const PLAN_LINES: Record<PlanId, string[]> = {
  meten: ['Opmeten met laser, scanner of luchtfoto', 'Grondplan en dakvlakken', '3D-maquette van het huis', 'Tot 5 nieuwe klanten per maand'],
  vakman: ['Alles van Meten', 'Wat wil de klant, offertes en handtekening', 'Facturen, betalingen en premies', 'Leveranciers en bestellingen', 'Klantenpagina, meerwerk en nazorg', 'Tot 10 nieuwe klanten per maand'],
  pro: ['Alles van Vakman', 'Onbeperkt nieuwe klanten', 'Ploegportaal met 1 ploeglogin', 'Planning met sms', 'Uren en winst', 'Te late betalingen automatisch opgevolgd'],
  bedrijf: ['Alles van Pro', 'Alles zonder limiet, ook ploeglogins'],
};

/** Het pakket waarmee de app werkt: zonder gekozen pakket (proefperiode) staat alles open. */
export const effective = (plan?: string | null): PlanId => (planById(plan)?.id ?? 'bedrijf');
export const allows = (plan: string | null | undefined, f: Feature) => rank(effective(plan)) >= rank(FEATURE_FROM[f]);
export const crewLimit = (plan?: string | null) => planById(effective(plan))!.crews;
export const customerLimit = (plan?: string | null) => planById(effective(plan))!.customers;
/** Hoeveel nieuwe klanten er deze kalendermaand nog bij mogen (Infinity = geen limiet). */
export function customersLeft(plan: string | null | undefined, created: number[], now = Date.now()) {
  const max = customerLimit(plan);
  if (max === Infinity) return Infinity;
  const d = new Date(now), start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return Math.max(0, max - created.filter((t) => t >= start).length);
}

/** Welke functie bij een scherm hoort (adres in de app). */
export function featureOf(path: string): Feature | null {
  if (/^\/klant\/[^/]+\/(wensen|offerte)$/.test(path) || path === '/offertes') return 'offerte';
  if (path === '/betalingen' || path === '/boekhouding' || path.startsWith('/factuur/')) return 'facturen';
  if (path === '/premies') return 'premies';
  if (path.startsWith('/portaal')) return 'klantportaal';
  if (path === '/leveranciers') return 'leveranciers';
  if (path === '/meerwerk') return 'meerwerk';
  if (path === '/nazorg') return 'nazorg';
  if (path === '/planning') return 'planning';
  if (path === '/ploeg') return 'ploeg';
  if (path === '/uren') return 'uren';
  return null;
}

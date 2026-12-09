/**
 * Pakketten van AYB en wat erin zit.
 * Betalen en van pakket wisselen gebeurt op de website, nooit in de app.
 * Tijdens de gratis proefperiode (en zolang er nog geen pakket gekozen is) staat alles open.
 * Dit bestand wordt ook door de server gebruikt (ploeglogins).
 */
export type PlanId = 'meten' | 'vakman' | 'pro' | 'bedrijf';

export interface Plan { id: PlanId; name: string; price: number; crews: number; users: number }
export const PLANS: Plan[] = [
  { id: 'meten', name: 'Meten', price: 200, crews: 0, users: 1 },
  { id: 'vakman', name: 'Vakman', price: 499, crews: 0, users: 1 },
  { id: 'pro', name: 'Pro', price: 899, crews: 5, users: 4 },
  { id: 'bedrijf', name: 'Bedrijf', price: 1499, crews: Infinity, users: Infinity },
];
export const planById = (id?: string | null) => PLANS.find((p) => p.id === id);
const rank = (id: PlanId) => PLANS.findIndex((p) => p.id === id);

export type Feature = 'offerte' | 'facturen' | 'premies' | 'klantportaal' | 'leveranciers' | 'meerwerk' | 'nazorg' | 'planning' | 'ploeg' | 'uren';

/** Vanaf welk pakket een functie erbij zit. Meten (opmeten, grondplan, 3D) zit overal in. */
export const FEATURE_FROM: Record<Feature, PlanId> = {
  offerte: 'vakman', facturen: 'vakman', premies: 'vakman', klantportaal: 'vakman',
  leveranciers: 'vakman', meerwerk: 'vakman', nazorg: 'vakman',
  planning: 'pro', ploeg: 'pro', uren: 'pro',
};

export const FEATURE_NAME: Record<Feature, string> = {
  offerte: 'Offertes en handtekening', facturen: 'Facturen en betalingen', premies: 'Premies',
  klantportaal: 'Klantenpagina', leveranciers: 'Leveranciers en bestellingen', meerwerk: 'Meerwerk',
  nazorg: 'Nazorg', planning: 'Planning met sms', ploeg: 'Ploegportaal en ploeglogins', uren: 'Uren en winst',
};

/** Wat in het pakket zit, in de volgorde van de pakketten (voor het scherm Abonnement). */
export const PLAN_LINES: Record<PlanId, string[]> = {
  meten: ['Opmeten met laser, scanner of luchtfoto', 'Grondplan en dakvlakken', '3D-maquette van het huis'],
  vakman: ['Alles van Meten', 'Wat wil de klant, offertes en handtekening', 'Facturen, betalingen en premies', 'Leveranciers en bestellingen', 'Klantenpagina, meerwerk en nazorg'],
  pro: ['Alles van Vakman', 'Ploegportaal met tot 5 ploeglogins', 'Planning met sms', 'Uren en winst', 'Tot 3 extra accounts'],
  bedrijf: ['Alles van Pro', 'Onbeperkt ploeglogins en accounts'],
};

/** Het pakket waarmee de app werkt: zonder gekozen pakket (proefperiode) staat alles open. */
export const effective = (plan?: string | null): PlanId => (planById(plan)?.id ?? 'bedrijf');
export const allows = (plan: string | null | undefined, f: Feature) => rank(effective(plan)) >= rank(FEATURE_FROM[f]);
export const crewLimit = (plan?: string | null) => planById(effective(plan))!.crews;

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

import type { Account, Customer } from '../store';
import { allows, type Feature } from './plans';

/**
 * Startlijst van een vakman: wat in orde moet zijn zodat alles werkt waarvoor hij betaalt.
 * Alleen stappen voor functies die in zijn pakket zitten. Vinkt vanzelf af uit de gegevens.
 * Ook gebruikt door de server (Beheer van de oprichter): daarom geen vertaling hier, de app vertaalt de teksten.
 */
export interface SetupStep { id: string; text: string; sub: string; to: string; done: boolean; optional?: boolean }

const filled = (...v: (string | undefined)[]) => v.every((x) => !!x && !!x.trim());

/** crewPins: ploegen met een pincode (van de server); weglaten als dat niet gekend is. */
export function setupSteps(a: Account, plan: string | null | undefined, crewPins?: string[]): SetupStep[] {
  const skip = new Set(a.setupSkip ?? []);
  const has = (f: Feature) => allows(plan, f);
  const crews = a.crews ?? [];
  const out: (SetupStep & { need?: Feature })[] = [
    { id: 'bedrijf', text: 'Bedrijfsgegevens aanvullen', sub: 'Btw-nummer, adres en contact staan op uw offertes en facturen', to: '/instellingen?sectie=bedrijf',
      done: filled(a.company, a.vat, a.street, a.postcode, a.city, a.phone, a.email) },
    { id: 'logo', need: 'offerte', text: 'Uw logo toevoegen', sub: 'Op uw offertes, facturen en het afrondingsrapport', to: '/instellingen?sectie=bedrijf', done: !!a.logo, optional: true },
    { id: 'prijzen', need: 'offerte', text: 'Uw prijzen en marges nakijken', sub: 'Arbeidsprijzen, marges en verplaatsing', to: '/instellingen?sectie=prijzen', done: !!a.pricesSetAt },
    { id: 'toestel', text: 'Uw meettoestel kiezen', sub: 'Uw laser verbinden, of "Met de hand" als u zonder laser meet', to: '/instellingen?sectie=toestellen', done: !!a.deviceId && a.deviceId !== 'sim-laser' },
    { id: 'prijslijst', need: 'leveranciers', text: 'Prijslijst van uw leverancier laden', sub: 'Dan rekent de offerte met uw eigen inkoopprijzen', to: '/leveranciers', done: (a.suppliers ?? []).some((s) => s.articles.length > 0) },
    { id: 'bestelmail', need: 'leveranciers', text: 'E-mailadres voor bestellingen invullen', sub: 'Nodig om bestellingen naar uw leverancier te mailen', to: '/leveranciers', done: filled(a.orderEmail) },
    { id: 'facturatie', need: 'facturen', text: 'Uw facturatieprogramma koppelen', sub: 'Facturen en herinneringen vertrekken dan uit uw eigen programma', to: '/instellingen?sectie=facturatie', done: !!a.books, optional: true },
    { id: 'review', need: 'nazorg', text: 'Link voor reviews toevoegen', sub: 'Klanten krijgen hem in het afrondingsrapport', to: '/instellingen?sectie=bedrijf', done: filled(a.reviewUrl), optional: true },
    { id: 'ploegen', need: 'ploeg', text: 'Uw ploegen invullen', sub: 'Naam, wie erin werkt en hoeveel man', to: '/instellingen?sectie=ploegen',
      done: crews.length > 0 && crews.every((c) => filled(c.members) || (c.size ?? 0) > 0) },
  ];
  if (crewPins) out.push({ id: 'pincodes', need: 'ploeg', text: 'Pincode per ploeg instellen', sub: 'Zo meldt uw ploeg zich aan in de app', to: '/instellingen?sectie=ploegen',
    done: crews.length > 0 && crews.every((c) => crewPins.includes(c.id)) });
  return out.filter((s) => !s.need || has(s.need)).map(({ need: _n, ...s }) => ({ ...s, done: s.done || (!!s.optional && skip.has(s.id)) })); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** Aantal openstaande taken voor de ochtendmelding (ook op de server): startlijst, op te volgen offertes, te plannen werven, te late facturen. */
export function openTasks(a: Account, customers: Customer[], plan: string | null | undefined, now = Date.now()) {
  const DAY = 86400000;
  let n = setupSteps(a, plan).filter((s) => !s.done).length;
  for (const c of customers) {
    if (c.quote && !c.quote.signedAt && now - c.quote.createdAt > 7 * DAY) n++;
    if (c.quote?.signedAt && !c.job && now - c.quote.signedAt < 45 * DAY) n++;
    n += (c.invoices ?? []).filter((i) => !i.paidAt && i.due < now).length;
  }
  return n;
}

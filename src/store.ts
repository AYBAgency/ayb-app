import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LabourMode, LabourRate, TradeId } from './data/trades';
import type { Survey } from './lib/survey';
import type { Quote } from './lib/quote';
import type { Supplier, PriceLink } from './lib/suppliers';
import type { Invoice } from './lib/invoice';
import type { CalcInput } from './lib/premies';
import type { Extra, Shift, Report, Change } from './lib/werf';
import type { Lang } from './lib/i18n';
import { applyEvent, type Ev } from './sync/events';
import { quoteLines } from './lib/stats';

export type Country = 'BE' | 'NL';

export interface Account {
  name: string;
  company: string;
  morning?: boolean; // ochtendmelding met de dag (standaard aan)
  morningHour?: number; // uur van de ochtendmelding, 5 tot 10 (standaard 7)
  reviewUrl?: string; // link waar klanten een review achterlaten (bv. Google), in de afrondingsmail
  logo?: string; // eigen bedrijfslogo (klein data-URL-beeld), op offertes en tijdens het laden
  vat: string;
  email: string;
  phone: string;
  country: Country;
  trade: TradeId;
  service: string;
  labourMode: LabourMode;
  hourly: number;
  rates: LabourRate[];
  marginMaterial: number; // % op leveranciersprijs
  marginLabour: number; // % extra op arbeid
  deposit: number; // % voorschotfactuur na handtekening
  travel: number; // vaste verplaatsingskost
  deviceId: string;
  suppliers?: Supplier[];
  orderName?: string; // vaste leverancier voor bestellingen (als een product aan geen prijslijst hangt)
  orderEmail?: string;
  orderTemplate?: string; // eigen sjabloon van de bestelmail, met {producten}, {leveradres}, ...
  priceLinks?: Record<string, PriceLink>;
  inboxCode?: string; // eigen AYB-mailadres voor prijslijsten
  inboxCheckedAt?: number;
  // facturatie
  street?: string;
  postcode?: string;
  city?: string;
  iban?: string;
  paymentDays?: number; // betaaltermijn
  reminderDays?: [number, number, number]; // herinnering 1, 2 en aanmaning, in dagen te laat
  autoRemind?: boolean; // vanaf Pro: AYB stuurt de herinneringen zelf (standaard aan)
  crews?: Crew[];
  leadDays?: number; // werkdagen tussen handtekening en start (levertijd)
  aftercareMonths?: number; // nazorg: na hoeveel maanden bellen
  lang?: Lang; // standaardtaal voor klanten
  accounting?: string; // boekhoudprogramma
  accountantEmail?: string;
  books?: { id: string; name: string }; // gekoppeld facturatieprogramma: facturen en herinneringen vertrekken daaruit
  pricesSetAt?: number; // prijzen nagekeken bij Instellingen
  setupSkip?: string[]; // startlijst: stappen die de vakman niet nodig heeft (bv. geen logo)
  costHour?: number; // loonkost per uur (voor uren en winst)
  createdAt: number;
}

export interface Crew { id: string; name: string; members: string; size?: number } // members: namen, gescheiden door komma's
export interface Job { start: number; days: number; crewId: string; smsAt?: number; doneAt?: number }

import type { RidgeAnswer } from './lib/roofSketch';

export interface Customer {
  id: string;
  name: string;
  address: string;
  postcode: string;
  city: string;
  country: Country;
  lat?: number;
  lon?: number;
  survey?: Survey;
  wishes?: Record<string, string>;
  note?: string; // andere wensen en afspraken, in eigen woorden (mag ingesproken)
  quote?: Quote;
  email?: string;
  phone?: string;
  invoices?: Invoice[];
  calc?: CalcInput; // premie, besparing en lening
  job?: Job; // planning van de werf
  ridge?: RidgeAnswer; // nok en dakvorm bevestigd of aangepast door de vakman (per dakdeel)
  linkSentAt?: number; // klantlink gedeeld (mail, sms, delen of gekopieerd)
  closedMailTo?: string; // naar dit adres automatisch gemaild
  closedMailAt?: number; // afrondingsmail (met reviewlink) klaargezet na betaling van de eindfactuur
  orderSentAt?: number; // bestelmail geopend door de vakman (knop in het profiel)
  orderedAt?: number; // bestelling bij de leverancier klaargezet (na het tekenen)
  callAt?: number; // nazorg: wanneer bellen voor onderhoud
  lang?: Lang; // taal van de klant
  notify?: 'alles' | 'belangrijk' | 'sms'; // wat de klant wil ontvangen
  extras?: Extra[]; // meerwerk
  shifts?: Shift[]; // gewerkte uren
  reports?: Report[]; // meldingen van de ploeg
  changes?: Change[]; // aanpassingen gevraagd door de klant
  premieStep?: number; // 0 dossier klaar, 1 klant bevestigt, 2 ingediend, 3 uitbetaald
  createdAt: number;
  status: 'nieuw' | 'gemeten' | 'offerte' | 'getekend';
}

interface State {
  account: Account | null;
  customers: Customer[];
  /** Pakket van de vakman, zoals de server het meldt (niet in de gedeelde gegevens: de vakman kan het niet zelf wijzigen). */
  sub?: { plan: string | null; trialEnds?: number; at: number };
  setSub: (sub: State['sub']) => void;
  setAccount: (a: Account) => void;
  updateAccount: (p: Partial<Account>) => void;
  addCustomer: (c: Omit<Customer, 'id' | 'createdAt' | 'status'>) => Customer;
  updateCustomer: (id: string, p: Partial<Customer>) => void;
  apply: (ev: Ev) => void; // gebeurtenis van de ploeg of de klant
  replace: (account: Account, customers: Customer[]) => void;
  reset: () => void;
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      account: null,
      customers: [],
      setSub: (sub) => set({ sub }),
      setAccount: (account) => set({ account }),
      updateAccount: (p) => set((s) => (s.account ? { account: { ...s.account, ...p } } : s)),
      addCustomer: (c) => {
        const customer: Customer = { ...c, id: crypto.randomUUID(), createdAt: Date.now(), status: 'nieuw' };
        set((s) => ({ customers: [customer, ...s.customers] }));
        return customer;
      },
      updateCustomer: (id, p) => set((s) => ({ customers: s.customers.map((c) => (c.id === id ? { ...c, ...p } : c)) })),
      apply: (ev) => set((s) => (s.account ? applyEvent({ account: s.account, customers: s.customers }, ev, quoteLines) : s)),
      replace: (account, customers) => set({ account, customers }),
      reset: () => { try { localStorage.removeItem('ayb-voorbeeld'); } catch { /* geen opslag */ } set({ account: null, customers: [], sub: undefined }); },
    }),
    {
      name: 'ayb-app',
      // Opslag kan ontbreken (privévenster); de app moet dan gewoon blijven werken.
      storage: {
        getItem: (k) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
        setItem: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* geen opslag */ } },
        removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* geen opslag */ } },
      },
    },
  ),
);

export { euro, euro0 } from './lib/format';

/// <reference types="@cloudflare/workers-types" />
import type { Account, Customer } from '../../../src/store';
import { invoiceRows, type Invoice } from '../../../src/lib/invoice';

/**
 * Koppeling met het facturatieprogramma van de vakman. AYB maakt de factuur daarin aan en laat het programma
 * ze versturen; herinneringen stelt de vakman in zijn eigen programma in. AYB haalt enkel terug of er betaald is.
 *
 * Elk programma vraagt een eenmalige registratie van AYB als partner (client id + secret, als secrets op de server).
 * Zonder die sleutels staat het programma in de app als "binnenkort".
 */
export interface Conn { access: string; refresh: string; expires: number; extra: Record<string, string> }
export interface BooksEnv {
  TEAMLEADER_ID?: string; TEAMLEADER_SECRET?: string;
  MONEYBIRD_ID?: string; MONEYBIRD_SECRET?: string;
  BILLIT_ID?: string; BILLIT_SECRET?: string; BILLIT_SANDBOX?: string;
  BOOKS_MOCK?: string;
}
type Tokens = { access: string; refresh: string; expires: number };
export interface KeyInput { url: string; db?: string; login: string; key: string }
export interface Provider {
  id: string;
  name: string;
  countries: ('BE' | 'NL')[];
  /** 'key': de vakman geeft zelf het adres en een sleutel uit zijn programma (geen partnerregistratie nodig). */
  kind?: 'oauth' | 'key';
  connectKey?(input: KeyInput): Promise<Conn>;
  creds(env: BooksEnv): { id: string; secret: string } | null;
  authUrl(env: BooksEnv, state: string, redirect: string): string;
  token(env: BooksEnv, grant: { code: string } | { refresh: string }, redirect: string): Promise<Tokens>;
  /** Eenmalig na het koppelen: administratie, afdeling, btw-tarieven… */
  setup(c: Conn): Promise<Record<string, string>>;
  /** Klant aanmaken (of terugvinden). Geeft het id in het programma. */
  contact(c: Conn, a: Account, cu: Customer): Promise<string>;
  /** Factuur aanmaken en (als er een e-mailadres is) laten versturen. Geeft het id in het programma. */
  invoice(c: Conn, a: Account, cu: Customer, inv: Invoice, contactId: string): Promise<{ id: string; sent: boolean }>;
  paid(c: Conn, id: string): Promise<boolean>;
}

/* ---------------- hulpjes ---------------- */
export class BooksError extends Error { status: number; constructor(msg: string, status: number) { super(msg); this.status = status; } }
/** Alleen voor tests: alle verkeer naar een nepserver sturen (BOOKS_MOCK). */
export const mock = { base: '' };
const req = <T>(method: string, url: string, token: string | null, body?: unknown, form = false) => reqH<T>(method, url, token, body, {}, form);
async function reqH<T>(method: string, url: string, token: string | null, body: unknown, extra: Record<string, string>, form = false): Promise<T> {
  const target = mock.base ? `${mock.base}/${new URL(url).hostname}${new URL(url).pathname}` : url;
  const r = await fetch(target, {
    method,
    headers: { accept: 'application/json', ...extra, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' } : {}) },
    body: body ? (form ? new URLSearchParams(body as Record<string, string>).toString() : JSON.stringify(body)) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new BooksError(`${new URL(url).hostname} antwoordde ${r.status}: ${text.slice(0, 200)}`, r.status);
  try { return JSON.parse(text) as T; } catch { return text as T; }
}
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const split = (name: string) => { const i = name.trim().lastIndexOf(' '); return i < 0 ? { first: '', last: name.trim() } : { first: name.slice(0, i).trim(), last: name.slice(i + 1).trim() }; };
const street = (address: string) => { const m = address.match(/^(.*?)\s+(\d+\S*)$/); return m ? { street: m[1], nr: m[2] } : { street: address, nr: '' }; };
const toTokens = (r: { access_token: string; refresh_token?: string; expires_in?: number }, old = ''): Tokens => ({ access: r.access_token, refresh: r.refresh_token ?? old, expires: Date.now() + (r.expires_in ?? 3600) * 1000 });
const lang = (a: Account, cu: Customer) => (cu.lang ?? a.lang ?? 'nl').toUpperCase();
const mailText = (a: Account, cu: Customer, inv: Invoice) => ({
  subject: `${inv.kind === 'voorschot' ? 'Voorschotfactuur' : 'Factuur'} ${inv.nr} – ${a.company}`,
  body: `Beste ${cu.name},\n\nIn bijlage vindt u ${inv.kind === 'voorschot' ? 'de voorschotfactuur' : 'de factuur'} voor de werken aan ${cu.address}, ${cu.city}.\n\nMet vriendelijke groeten,\n${a.name}\n${a.company}`,
});

/* ---------------- Teamleader Focus (België, ook Nederland) ---------------- */
const TL = 'https://api.focus.teamleader.eu';
const teamleader: Provider = {
  id: 'teamleader', name: 'Teamleader', countries: ['BE', 'NL'],
  creds: (e) => (e.TEAMLEADER_ID && e.TEAMLEADER_SECRET ? { id: e.TEAMLEADER_ID, secret: e.TEAMLEADER_SECRET } : null),
  authUrl: (e, state, redirect) => `https://focus.teamleader.eu/oauth2/authorize?${new URLSearchParams({ client_id: e.TEAMLEADER_ID!, response_type: 'code', redirect_uri: redirect, state })}`,
  async token(e, g, redirect) {
    const body = 'code' in g
      ? { client_id: e.TEAMLEADER_ID!, client_secret: e.TEAMLEADER_SECRET!, code: g.code, grant_type: 'authorization_code', redirect_uri: redirect }
      : { client_id: e.TEAMLEADER_ID!, client_secret: e.TEAMLEADER_SECRET!, refresh_token: g.refresh, grant_type: 'refresh_token' };
    return toTokens(await req('POST', 'https://focus.teamleader.eu/oauth2/access_token', null, body, true));
  },
  async setup(c) {
    const deps = await req<{ data: { id: string }[] }>('POST', `${TL}/departments.list`, c.access, {});
    const department = deps.data[0]?.id;
    if (!department) throw new BooksError('Geen afdeling gevonden in Teamleader.', 400);
    const rates = await req<{ data: { id: string; rate: number }[] }>('POST', `${TL}/taxRates.list`, c.access, { filter: { department_id: department } });
    return { department, ...Object.fromEntries(rates.data.map((r) => [`tax${Math.round(r.rate * 100)}`, r.id])) };
  },
  async contact(c, a, cu) {
    const n = split(cu.name);
    const r = await req<{ data: { id: string } }>('POST', `${TL}/contacts.add`, c.access, {
      first_name: n.first || undefined, last_name: n.last, language: lang(a, cu).toLowerCase(),
      emails: cu.email ? [{ type: 'primary', email: cu.email }] : undefined,
      telephones: cu.phone ? [{ type: 'mobile', number: cu.phone }] : undefined,
      addresses: [{ type: 'invoicing', address: { line_1: cu.address, postal_code: cu.postcode, city: cu.city, country: cu.country } }],
    });
    return r.data.id;
  },
  async invoice(c, a, cu, inv, contactId) {
    const tax = c.extra[`tax${inv.vat}`];
    if (!tax) throw new BooksError(`Btw-tarief ${inv.vat}% niet gevonden in Teamleader.`, 400);
    const draft = await req<{ data: { id: string } }>('POST', `${TL}/invoices.draft`, c.access, {
      invoicee: { customer: { type: 'contact', id: contactId } },
      department_id: c.extra.department,
      invoice_date: day(inv.at),
      payment_term: { type: 'after_invoice_date', days: Math.max(0, Math.round((inv.due - inv.at) / 86400000)) },
      purchase_order_number: inv.nr,
      grouped_lines: [{ line_items: invoiceRows(a, cu, inv).map((r) => ({ quantity: 1, description: r.description, unit_price: { amount: r.amount, tax: 'excluding' }, tax_rate_id: tax })) }],
    });
    const id = draft.data.id;
    await req('POST', `${TL}/invoices.book`, c.access, { id, on: day(inv.at) });
    if (!cu.email) return { id, sent: false };
    const m = mailText(a, cu, inv);
    await req('POST', `${TL}/invoices.send`, c.access, { id, content: m, recipients: { to: [{ email: cu.email, customer: { type: 'contact', id: contactId } }] } });
    return { id, sent: true };
  },
  async paid(c, id) {
    const r = await req<{ data: { paid?: boolean; status?: string } }>('POST', `${TL}/invoices.info`, c.access, { id });
    return !!r.data.paid || r.data.status === 'matched';
  },
};

/* ---------------- Moneybird (Nederland) ---------------- */
const MB = 'https://moneybird.com/api/v2';
const moneybird: Provider = {
  id: 'moneybird', name: 'Moneybird', countries: ['NL'],
  creds: (e) => (e.MONEYBIRD_ID && e.MONEYBIRD_SECRET ? { id: e.MONEYBIRD_ID, secret: e.MONEYBIRD_SECRET } : null),
  authUrl: (e, state, redirect) => `https://moneybird.com/oauth/authorize?${new URLSearchParams({ client_id: e.MONEYBIRD_ID!, response_type: 'code', redirect_uri: redirect, scope: 'sales_invoices settings', state })}`,
  async token(e, g, redirect) {
    const body = 'code' in g
      ? { client_id: e.MONEYBIRD_ID!, client_secret: e.MONEYBIRD_SECRET!, code: g.code, grant_type: 'authorization_code', redirect_uri: redirect }
      : { client_id: e.MONEYBIRD_ID!, client_secret: e.MONEYBIRD_SECRET!, refresh_token: g.refresh, grant_type: 'refresh_token' };
    return toTokens(await req('POST', 'https://moneybird.com/oauth/token', null, body, true));
  },
  async setup(c) {
    const adm = await req<{ id: string }[]>('GET', `${MB}/administrations.json`, c.access);
    const admin = String(adm[0]?.id ?? '');
    if (!admin) throw new BooksError('Geen administratie gevonden in Moneybird.', 400);
    const rates = await req<{ id: string; percentage: string; active: boolean; tax_rate_type: string }[]>('GET', `${MB}/${admin}/tax_rates.json`, c.access);
    const sales = rates.filter((r) => r.active && r.tax_rate_type === 'sales_invoice');
    return { admin, ...Object.fromEntries(sales.map((r) => [`tax${Math.round(Number(r.percentage))}`, String(r.id)])) };
  },
  async contact(c, _a, cu) {
    const n = split(cu.name);
    const r = await req<{ id: string }>('POST', `${MB}/${c.extra.admin}/contacts.json`, c.access, {
      contact: { firstname: n.first, lastname: n.last, address1: cu.address, zipcode: cu.postcode, city: cu.city, country: cu.country, email: cu.email, send_invoices_to_email: cu.email, phone: cu.phone },
    });
    return String(r.id);
  },
  async invoice(c, a, cu, inv, contactId) {
    const tax = c.extra[`tax${inv.vat}`];
    if (!tax) throw new BooksError(`Btw-tarief ${inv.vat}% niet gevonden in Moneybird.`, 400);
    const r = await req<{ id: string }>('POST', `${MB}/${c.extra.admin}/sales_invoices.json`, c.access, {
      sales_invoice: {
        contact_id: contactId, reference: inv.nr, invoice_date: day(inv.at), due_date: day(inv.due), currency: 'EUR', prices_are_incl_tax: false,
        details_attributes: invoiceRows(a, cu, inv).map((x) => ({ description: x.description, price: x.amount.toFixed(2), amount: '1', tax_rate_id: tax })),
      },
    });
    const id = String(r.id);
    if (!cu.email) return { id, sent: false };
    await req('PATCH', `${MB}/${c.extra.admin}/sales_invoices/${id}/send_invoice.json`, c.access, { sales_invoice_sending: { delivery_method: 'Email', email_address: cu.email, email_message: mailText(a, cu, inv).body } });
    return { id, sent: true };
  },
  async paid(c, id) {
    const r = await req<{ state: string }>('GET', `${MB}/${c.extra.admin}/sales_invoices/${id}.json`, c.access);
    return r.state === 'paid';
  },
};


/* ---------------- Odoo (België en Nederland) ----------------
 * Eigen Odoo van de vakman: adres + e-mail + API-sleutel (Voorkeuren > Accountbeveiliging > Nieuwe API-sleutel).
 * Odoo 19 en later: JSON-2 (/json/2/<model>/<methode>). Ouder: /jsonrpc (verdwijnt in Odoo 20).
 * Let op: Odoo laat dit alleen toe op het "Custom"-abonnement, niet op Standard of One App Free.
 */
async function odooCall<T>(c: Conn, model: string, method: string, o: { ids?: number[]; args?: unknown[]; kw?: Record<string, unknown> }): Promise<T> {
  const x = c.extra;
  if (x.mode === 'json2') {
    const named: Record<string, unknown> = { ...(o.ids ? { ids: o.ids } : {}), ...(o.kw ?? {}) };
    // JSON-2 kent alleen benoemde argumenten
    if (method === 'search_read') named.domain = o.args?.[0] ?? [];
    if (method === 'create') named.vals_list = o.args?.[0];
    return reqH<T>('POST', `${x.url}/json/2/${model}/${method}`, c.access, named, x.db ? { 'x-odoo-database': x.db } : {});
  }
  const args = [...(o.ids ? [o.ids] : []), ...(o.args ?? [])];
  const r = await reqH<{ result?: T; error?: { data?: { message?: string }; message?: string } }>('POST', `${x.url}/jsonrpc`, null,
    { jsonrpc: '2.0', method: 'call', id: 1, params: { service: 'object', method: 'execute_kw', args: [x.db, Number(x.uid), c.access, model, method, args, o.kw ?? {}] } }, {});
  if (r.error) throw new BooksError(`Odoo: ${r.error.data?.message ?? r.error.message}`, 400);
  return r.result as T;
}
const odoo: Provider = {
  id: 'odoo', name: 'Odoo', countries: ['BE', 'NL'], kind: 'key',
  creds: () => ({ id: '', secret: '' }),
  authUrl: () => { throw new BooksError('Odoo koppelt u met een sleutel.', 400); },
  token: () => { throw new BooksError('Odoo koppelt u met een sleutel.', 400); },
  async connectKey(i) {
    let url = i.url.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(url)) url = `https://${url}`;
    if (!/\./.test(new URL(url).hostname)) url = `https://${new URL(url).hostname}.odoo.com`; // enkel "bedrijf" ingetypt
    const host = new URL(url).hostname;
    const db = (i.db ?? '').trim() || (host.endsWith('.odoo.com') ? host.split('.')[0] : '');
    const c: Conn = { access: i.key.trim(), refresh: '', expires: 8.64e15, extra: { url, db, login: i.login.trim() } };
    // eerst de nieuwe manier (Odoo 19+), anders de oude
    try {
      await reqH('POST', `${url}/json/2/res.users/context_get`, c.access, {}, db ? { 'x-odoo-database': db } : {});
      c.extra.mode = 'json2';
    } catch (e) {
      if ((e as BooksError).status === 401) throw new BooksError('Odoo aanvaardt deze sleutel niet. Kijk de sleutel en het e-mailadres na.', 401);
      if ((e as BooksError).status !== 404) throw new BooksError(`Odoo niet bereikbaar op ${url}. Kijk het adres na.`, 400);
      const r = await reqH<{ result?: number | false }>('POST', `${url}/jsonrpc`, null, { jsonrpc: '2.0', method: 'call', id: 1, params: { service: 'common', method: 'authenticate', args: [db, c.extra.login, c.access, {}] } }, {});
      if (!r.result) throw new BooksError('Odoo aanvaardt deze gegevens niet. Kijk het e-mailadres, de database en de sleutel na.', 401);
      c.extra.mode = 'rpc'; c.extra.uid = String(r.result);
    }
    return c;
  },
  async setup(c) {
    const taxes = await odooCall<{ id: number; amount: number; name: string; price_include?: boolean }[]>(c, 'account.tax', 'search_read',
      { args: [[['type_tax_use', '=', 'sale'], ['amount_type', '=', 'percent'], ['active', '=', true]]], kw: { fields: ['amount', 'name', 'price_include'] } });
    const out: Record<string, string> = {};
    // per percentage de eerste btw "excl." (niet inbegrepen in de prijs); diensten (S) gaan voor in België
    for (const t of [...taxes].sort((a, b) => Number(/\bS\b|dienst|service/i.test(b.name)) - Number(/\bS\b|dienst|service/i.test(a.name)))) {
      const k = `tax${Math.round(t.amount)}`;
      if (!out[k] && !t.price_include) out[k] = String(t.id);
    }
    const tpl = await odooCall<{ res_id: number }[]>(c, 'ir.model.data', 'search_read', { args: [[['module', '=', 'account'], ['name', '=', 'email_template_edi_invoice']]], kw: { fields: ['res_id'] } });
    if (tpl[0]) out.template = String(tpl[0].res_id);
    return out;
  },
  async contact(c, _a, cu) {
    const country = await odooCall<{ id: number }[]>(c, 'res.country', 'search_read', { args: [[['code', '=', cu.country]]], kw: { fields: ['id'] } });
    const r = await odooCall<number | number[]>(c, 'res.partner', 'create', { args: [[{ name: cu.name, email: cu.email || false, phone: cu.phone || false, street: cu.address, zip: cu.postcode, city: cu.city, country_id: country[0]?.id ?? false }]] });
    return String(Array.isArray(r) ? r[0] : r);
  },
  async invoice(c, a, cu, inv, contactId) {
    const tax = c.extra[`tax${inv.vat}`];
    if (!tax) throw new BooksError(`Btw-tarief ${inv.vat}% niet gevonden in Odoo.`, 400);
    const r = await odooCall<number | number[]>(c, 'account.move', 'create', { args: [[{
      move_type: 'out_invoice', partner_id: Number(contactId), invoice_date: day(inv.at), invoice_date_due: day(inv.due), ref: inv.nr,
      invoice_line_ids: invoiceRows(a, cu, inv).map((x) => [0, 0, { name: x.description, quantity: 1, price_unit: x.amount, tax_ids: [[6, 0, [Number(tax)]]] }]),
    }]] });
    const id = Array.isArray(r) ? r[0] : r;
    await odooCall(c, 'account.move', 'action_post', { ids: [id] });
    if (!cu.email || !c.extra.template) return { id: String(id), sent: false };
    // de standaardmail "Factuur" van Odoo zelf, met de pdf in bijlage
    await odooCall(c, 'mail.template', 'send_mail', { ids: [Number(c.extra.template)], kw: { res_id: id, force_send: true } });
    return { id: String(id), sent: true };
  },
  async paid(c, id) {
    const r = await odooCall<{ payment_state: string }[]>(c, 'account.move', 'read', { ids: [Number(id)], kw: { fields: ['payment_state'] } });
    return ['paid', 'in_payment'].includes(r[0]?.payment_state);
  },
};

/* ---------------- Billit (België) ---------------- */
const billitHost = (e: BooksEnv) => (e.BILLIT_SANDBOX ? { my: 'https://my.sandbox.billit.be', api: 'https://api.sandbox.billit.be' } : { my: 'https://my.billit.be', api: 'https://api.billit.be' });
const billit: Provider = {
  id: 'billit', name: 'Billit', countries: ['BE'],
  creds: (e) => (e.BILLIT_ID && e.BILLIT_SECRET ? { id: e.BILLIT_ID, secret: e.BILLIT_SECRET } : null),
  authUrl: (e, state, redirect) => `${billitHost(e).my}/Account/Logon?${new URLSearchParams({ client_id: e.BILLIT_ID!, redirect_uri: redirect, state })}`,
  async token(e, g, redirect) {
    const body = 'code' in g
      ? { grant_type: 'authorization_code', code: g.code, client_id: e.BILLIT_ID!, client_secret: e.BILLIT_SECRET!, redirect_uri: redirect }
      : { grant_type: 'refresh_token', refresh_token: g.refresh, client_id: e.BILLIT_ID!, client_secret: e.BILLIT_SECRET! };
    return toTokens(await req('POST', `${billitHost(e).api}/OAuth2/token`, null, body));
  },
  async setup() { return {}; },
  // Billit zoekt of maakt de klant zelf bij de factuur
  async contact() { return ''; },
  async invoice(c, a, cu, inv) {
    const s = street(cu.address);
    const order = await req<number | { OrderID?: number }>('POST', `${c.extra.api}/v1/orders`, c.access, {
      OrderType: 'Invoice', OrderDirection: 'Income', OrderNumber: inv.nr, OrderDate: day(inv.at), ExpiryDate: day(inv.due), Currency: 'EUR',
      Customer: {
        Name: cu.name, PartyType: 'Customer', Email: cu.email, Phone: cu.phone, Language: lang(a, cu), Nr: cu.id.slice(0, 20),
        Addresses: [{ AddressType: 'InvoiceAddress', Name: cu.name, Street: s.street, StreetNumber: s.nr, City: cu.city, Zipcode: cu.postcode, CountryCode: cu.country }],
      },
      OrderLines: invoiceRows(a, cu, inv).map((r) => ({ Quantity: 1, UnitPriceExcl: r.amount, Description: r.description, VATPercentage: inv.vat })),
    });
    const id = String(typeof order === 'object' ? order.OrderID : order);
    if (!cu.email) return { id, sent: false };
    await req('POST', `${c.extra.api}/v1/orders/commands/send`, c.access, { Transporttype: 'SMTP', OrderIDs: [Number(id)] });
    return { id, sent: true };
  },
  async paid(c, id) {
    const r = await req<{ OrderStatus?: string; Paid?: boolean; IsPaid?: boolean }>('GET', `${c.extra.api}/v1/orders/${id}`, c.access);
    return r.OrderStatus === 'Paid' || !!r.Paid || !!r.IsPaid;
  },
};
// Billit: welke server (proef of echt) hoort bij deze koppeling
const billitSetup = billit.setup;
export function withEnv(p: Provider, env: BooksEnv): Provider {
  return p.id === 'billit' ? { ...p, setup: async (c) => ({ ...(await billitSetup(c)), api: billitHost(env).api }) } : p;
}

// volgorde in de app: wat de vakmannen het meest gebruiken eerst (Boss, 2026-12-03: Odoo en Billit)
export const PROVIDERS: Provider[] = [odoo, billit, teamleader, moneybird];
export const providerById = (id: string) => PROVIDERS.find((p) => p.id === id);

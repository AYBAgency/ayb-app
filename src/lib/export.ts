import type { Account, Customer } from '../store';
import { KIND_LABEL, ogm, type Invoice } from './invoice';
import { extraTotal, signedExtras } from './werf';

/** Boekhouding: facturen als UBL (Peppol BIS 3.0) en als CSV, samen in één zip. */
export interface Row { c: Customer; inv: Invoice }
export const rowsIn = (customers: Customer[], from: number, to: number): Row[] =>
  customers.flatMap((c) => (c.invoices ?? []).map((inv) => ({ c, inv }))).filter((r) => r.inv.at >= from && r.inv.at < to).sort((a, b) => a.inv.at - b.inv.at);

const x = (s: string | number | undefined) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const d = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const m = (n: number) => n.toFixed(2);
const digits = (s: string) => s.replace(/\D/g, '');

function party(name: string, street: string, postcode: string, city: string, country: string, vat?: string, endpoint?: [string, string]) {
  return `<cac:Party>${endpoint ? `<cbc:EndpointID schemeID="${endpoint[0]}">${x(endpoint[1])}</cbc:EndpointID>` : ''}
      <cac:PartyName><cbc:Name>${x(name)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress><cbc:StreetName>${x(street)}</cbc:StreetName><cbc:CityName>${x(city)}</cbc:CityName><cbc:PostalZone>${x(postcode)}</cbc:PostalZone><cac:Country><cbc:IdentificationCode>${country}</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
      ${vat ? `<cac:PartyTaxScheme><cbc:CompanyID>${x(vat)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ''}
      <cac:PartyLegalEntity><cbc:RegistrationName>${x(name)}</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>`;
}

/** Eén factuur als UBL 2.1 volgens Peppol BIS Billing 3.0 (in te lezen door Exact, Yuki, Octopus, Teamleader, Billit…). */
export function ubl(a: Account, c: Customer, inv: Invoice): string {
  const vat = a.vat.replace(/[\s.]/g, '').toUpperCase();
  const vatId = vat ? (/^[A-Z]{2}/.test(vat) ? vat : `${a.country}${vat}`) : '';
  const endpoint: [string, string] | undefined = !vatId ? undefined : a.country === 'BE' ? ['0208', digits(vatId).padStart(10, '0')] : ['9944', vatId];
  const tax = Math.round((inv.incl - inv.excl) * 100) / 100;
  const ref = a.country === 'BE' ? ogm(inv.nr) : inv.nr;
  const lines: { name: string; amount: number }[] = inv.kind === 'voorschot'
    ? [{ name: `Voorschot ${a.deposit}% offerte ${c.quote?.nr ?? ''}`, amount: inv.excl }]
    : [{ name: `Werken volgens offerte ${c.quote?.nr ?? ''}${signedExtras(c).length ? ' en meerwerk' : ''}`, amount: inv.excl }];
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>${x(inv.nr)}</cbc:ID>
  <cbc:IssueDate>${d(inv.at)}</cbc:IssueDate>
  <cbc:DueDate>${d(inv.due)}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:Note>${x(`${KIND_LABEL[inv.kind]} – ${c.address}, ${c.city}`)}</cbc:Note>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>${x(c.quote?.nr ?? c.name)}</cbc:BuyerReference>
  <cac:AccountingSupplierParty>
    ${party(a.company, a.street ?? '', a.postcode ?? '', a.city ?? '', a.country, vatId, endpoint)}
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    ${party(c.name, c.address, c.postcode, c.city, c.country)}
  </cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode><cbc:PaymentID>${x(ref)}</cbc:PaymentID>${a.iban ? `<cac:PayeeFinancialAccount><cbc:ID>${x(a.iban.replace(/\s/g, ''))}</cbc:ID></cac:PayeeFinancialAccount>` : ''}</cac:PaymentMeans>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">${m(tax)}</cbc:TaxAmount>
    <cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${m(inv.excl)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">${m(tax)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${inv.vat}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">${m(inv.excl)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">${m(inv.excl)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">${m(inv.incl)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">${m(inv.incl)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${lines.map((l, i) => `  <cac:InvoiceLine>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="C62">1</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">${m(l.amount)}</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>${x(l.name)}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${inv.vat}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">${m(l.amount)}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`).join('\n')}
</Invoice>
`;
}

/** Verkoopdagboek als CSV (puntkomma, komma als decimaal: opent zo in Excel in België en Nederland). */
export function csv(a: Account, rows: Row[]): string {
  const n = (v: number) => v.toFixed(2).replace('.', ',');
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const head = ['Factuurnummer', 'Soort', 'Datum', 'Vervaldag', 'Klant', 'Adres', 'Postcode', 'Gemeente', 'Land', 'Offerte', 'Excl. btw', 'Btw %', 'Btw', 'Incl. btw', 'Meerwerk excl. btw', 'Mededeling', 'Betaald op'];
  const body = rows.map(({ c, inv }) => [q(inv.nr), q(KIND_LABEL[inv.kind]), d(inv.at), d(inv.due), q(c.name), q(c.address), q(c.postcode), q(c.city), c.country, q(c.quote?.nr ?? ''),
    n(inv.excl), String(inv.vat), n(inv.incl - inv.excl), n(inv.incl), inv.kind === 'eind' ? n(signedExtras(c).reduce((s, e) => s + extraTotal(e), 0)) : '', q(a.country === 'BE' ? ogm(inv.nr) : inv.nr), inv.paidAt ? d(inv.paidAt) : ''].join(';'));
  return '﻿' + [head.join(';'), ...body].join('\r\n') + '\r\n';
}

/* ---------- kleine zip (zonder compressie), zodat alles in één bestand gaat ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const v of b) c = CRC[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files: { name: string; text: string }[]): Blob {
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let off = 0;
  const now = new Date(); const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1); const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46)); cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
    cd.setUint16(12, time, true); cd.setUint16(14, date, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, name.length, true); cd.setUint32(42, off, true);
    central.push(new Uint8Array(cd.buffer), name);
    off += 30 + name.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' });
}

/** Bestand bewaren: op de tablet via delen (mail, Drive, boekhoudapp), anders gewoon downloaden. */
export async function save(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await nav.share({ files: [file], title: name }); return; } catch { /* geannuleerd: dan toch downloaden */ }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

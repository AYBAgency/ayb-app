import type { Account, Customer } from '../../../src/store';
import { invoiceText, KIND_LABEL, type Invoice } from '../../../src/lib/invoice';
import { jobEnd } from '../../../src/lib/planning';
import { signedExtras } from '../../../src/lib/werf';
import { euro } from '../../../src/lib/format';
import { dateL, term, translator, unit } from '../../../src/lib/i18n';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
const qty = (n: number) => n.toFixed(2).replace('.', ',');

/** Afrondingsrapport als nette HTML-mail: logo van de vakman bovenaan, onderaan klein "powered by AYB". */
export function completionMail(a: Account, c: Customer, o: { logo?: string; page?: string }) {
  const L = c.lang ?? a.lang ?? 'nl', T = translator(L), d = (t: number) => dateL(L, t); // nooit de taal van de server
  const fin = c.invoices?.find((i) => i.kind === 'eind');
  const done = c.job?.doneAt ?? fin?.at;
  const paid = (c.invoices ?? []).filter((i) => i.paidAt);
  const review = a.reviewUrl && /^https:\/\//.test(a.reviewUrl) ? a.reviewUrl : '';
  const gold = '#8A6A2E', ink = '#121A2A', soft = '#5b6170', line = '#ece7dc';
  const lbl = (t: string) => `<div style="font:600 10px/1.4 Helvetica,Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${gold};margin:0 0 6px">${esc(t)}</div>`;
  const row = (l: string, r: string, sub = '') => `<tr><td style="padding:10px 0;border-bottom:1px solid ${line};vertical-align:top">${l}${sub ? `<div style="font-size:12px;color:${soft}">${sub}</div>` : ''}</td><td style="padding:10px 0;border-bottom:1px solid ${line};text-align:right;white-space:nowrap;vertical-align:top">${r}</td></tr>`;
  const works = (c.quote?.lines ?? []).filter((l) => l.id !== 'verplaatsing').map((l) => row(esc(term(L, l.label)), esc(l.unit === 'forfait' ? T('forfait') : `${l.unit === 'stuk' ? l.qty : qty(l.qty)} ${unit(L, l.unit)}`), esc(term(L, l.group))))
    .concat(signedExtras(c).map((e) => row(`${esc(T('Meerwerk'))}: ${esc(e.label)}`, `${e.qty} ${esc(unit(L, e.unit))}`))).join('');
  const invs = paid.map((i) => row(`${esc(T(KIND_LABEL[i.kind]))} ${esc(i.nr)}`, esc(euro(i.incl)), `${esc(T('Betaald'))} · ${esc(d(i.paidAt!))}`)).join('');
  const fact = (k: string, v: string, s: string) => `<td style="padding:12px;border:1px solid ${line};vertical-align:top;width:33%">${lbl(k)}<div style="font:600 15px Georgia,serif;color:${ink}">${esc(v)}</div><div style="font-size:12px;color:${soft}">${esc(s)}</div></td>`;
  const facts = [
    c.quote?.signedAt ? fact(T('Offerte'), c.quote.nr, T('getekend op {d}', { d: d(c.quote.signedAt) })) : '',
    c.job ? fact(T('Uitvoering'), d(c.job.start), T('tot {d}', { d: d(done ?? jobEnd(c.job)) })) : '',
    fact(T('Betaald'), euro(paid.reduce((s, i) => s + i.incl, 0)), T('incl. btw')),
  ].join('');
  const subject = T('Uw project is afgerond – {c}', { c: a.company });
  const html = `<!doctype html><html><body style="margin:0;background:#EEEAE0;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:${ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FBFAF6;border-collapse:collapse">
<tr><td style="padding:32px 32px 20px;border-bottom:2px solid ${gold}">
  ${o.logo ? `<img src="${esc(o.logo)}" alt="${esc(a.company)}" style="display:block;max-width:180px;max-height:80px;margin-bottom:10px">` : `<div style="font:600 26px Georgia,serif;margin-bottom:6px">${esc(a.company)}</div>`}
  ${o.logo ? `<div style="font-weight:700">${esc(a.company)}</div>` : ''}
  <div style="font-size:12px;color:${soft}">${esc([a.street && `${a.street}, ${a.postcode} ${a.city}`, a.phone, a.email].filter(Boolean).join(' · '))}</div>
  <div style="font:600 28px Georgia,serif;color:${gold};margin-top:18px">${esc(T('Afrondingsrapport'))}</div>
  ${fin?.paidAt ? `<div style="font-size:13px;color:${soft}">${esc(d(fin.paidAt))}</div>` : ''}
</td></tr>
<tr><td style="padding:24px 32px 0">${lbl(T('Voor'))}<b>${esc(c.name)}</b><br>${esc(c.address)}<br>${esc(`${c.postcode} ${c.city}`)}</td></tr>
<tr><td style="padding:20px 32px 0"><table role="presentation" width="100%" style="background:#F1EDE2;border-left:3px solid ${gold}"><tr>
  <td style="padding:16px;width:40px;vertical-align:top"><div style="width:32px;height:32px;border-radius:16px;background:#2E7D5B;color:#fff;text-align:center;line-height:32px;font-weight:700">&#10003;</div></td>
  <td style="padding:16px 16px 16px 0"><div style="font:600 20px Georgia,serif">${esc(T('Project afgerond'))}</div><div style="color:#4a5263;font-size:14px;line-height:1.5">${esc(T('Wij hebben uw betaling van de eindfactuur goed ontvangen. Daarmee is het project aan {a} volledig afgerond.', { a: `${c.address}, ${c.city}` }))}</div></td>
</tr></table></td></tr>
<tr><td style="padding:20px 32px 0"><table role="presentation" width="100%" cellspacing="0" style="border-collapse:separate;border-spacing:6px 0"><tr>${facts}</tr></table></td></tr>
${works ? `<tr><td style="padding:24px 32px 0">${lbl(T('Uitgevoerde werken'))}<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">${works}</table></td></tr>` : ''}
${invs ? `<tr><td style="padding:24px 32px 0">${lbl(T('Facturen'))}<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">${invs}</table></td></tr>` : ''}
<tr><td style="padding:24px 32px 0;font-size:14px;line-height:1.6;color:#4a5263">
  <p style="margin:0 0 10px">${esc(T('Hartelijk dank voor uw vertrouwen. Het was fijn om voor u te werken.'))}</p>
  ${review ? `<p style="margin:0 0 14px">${esc(T('Bent u tevreden? Dan helpt u ons enorm met een korte review:'))}</p>
  <a href="${esc(review)}" style="display:inline-block;padding:13px 20px;background:${ink};color:#E6C887;text-decoration:none;font-weight:700">&#9733;&#9733;&#9733;&#9733;&#9733; ${esc(T('Review achterlaten voor {c}', { c: a.company }))}</a>` : ''}
  ${o.page ? `<p style="margin:16px 0 0"><a href="${esc(o.page)}" style="color:${gold}">${esc(T('Bekijk uw rapport online'))} &rarr;</a></p>` : ''}
  <p style="margin:16px 0 0;font-size:12px;color:${soft}">${esc(T('Heeft u later nog vragen, bel of mail ons gerust.'))}</p>
  <p style="margin:14px 0 0"><b style="color:${ink}">${esc(a.name)}</b><br><span style="font-size:12px;color:${soft}">${esc(a.company)}</span></p>
</td></tr>
<tr><td style="padding:28px 32px 22px"><div style="border-top:1px solid ${line};padding-top:12px;text-align:center;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#8b909b">powered by <b style="color:${gold};letter-spacing:4px">AYB</b></div></td></tr>
</table></td></tr></table></body></html>`;
  const text = [T('Beste {n},', { n: c.name }), '', T('Wij hebben uw betaling van de eindfactuur goed ontvangen. Daarmee is het project aan {a} volledig afgerond.', { a: `${c.address}, ${c.city}` }),
    T('Hartelijk dank voor uw vertrouwen. Het was fijn om voor u te werken.'), '', ...(review ? [T('Bent u tevreden? Dan helpt u ons enorm met een korte review:'), review, ''] : []),
    ...(o.page ? [T('Uw afrondingsrapport met een overzicht van de werken en facturen:'), o.page, ''] : []),
    T('Met vriendelijke groeten,'), a.name, a.company, '', 'powered by AYB'].join('\n');
  return { subject, html, text };
}

/** Herinnering voor een te late factuur, als nette mail met het logo van de vakman. Tekst = dezelfde als in de app. */
export function reminderMail(a: Account, c: Customer, inv: Invoice, step: number, o: { logo?: string; page?: string }) {
  const L = c.lang ?? a.lang ?? 'nl', T = translator(L);
  const { subject, body } = invoiceText(a, c, inv, step);
  const gold = '#8A6A2E', ink = '#121A2A', soft = '#5b6170', line = '#ece7dc';
  // body: aanhef, leeg, tekst, leeg, betaalgegevens..., leeg, groet, naam, bedrijf, telefoon
  const greet = body.indexOf(T('Met vriendelijke groeten,'));
  const pay = body.slice(4, greet - 1).filter(Boolean);
  const html = `<!doctype html><html><body style="margin:0;background:#EEEAE0;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:${ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FBFAF6;border-collapse:collapse">
<tr><td style="padding:28px 32px 18px;border-bottom:2px solid ${gold}">
  ${o.logo ? `<img src="${esc(o.logo)}" alt="${esc(a.company)}" style="display:block;max-width:180px;max-height:80px;margin-bottom:8px">` : `<div style="font:600 24px Georgia,serif">${esc(a.company)}</div>`}
  <div style="font-size:12px;color:${soft}">${esc([a.street && `${a.street}, ${a.postcode} ${a.city}`, a.phone, a.email].filter(Boolean).join(' · '))}</div>
</td></tr>
<tr><td style="padding:24px 32px 0;font-size:15px;line-height:1.6">
  <p style="margin:0 0 12px">${esc(body[0])}</p>
  <p style="margin:0 0 16px">${esc(body[2])}</p>
  <table role="presentation" width="100%" style="background:#F1EDE2;border-left:3px solid ${gold};font-size:14px"><tr><td style="padding:14px 16px">${pay.map((x) => esc(x)).join('<br>')}</td></tr></table>
  ${o.page ? `<p style="margin:16px 0 0"><a href="${esc(o.page)}" style="color:${gold}">${esc(T('Bekijk uw facturen online'))} &rarr;</a></p>` : ''}
  <p style="margin:18px 0 0">${esc(T('Met vriendelijke groeten,'))}<br><b>${esc(a.name)}</b><br><span style="font-size:12px;color:${soft}">${esc(a.company)}${a.phone ? ` · ${esc(a.phone)}` : ''}</span></p>
</td></tr>
<tr><td style="padding:26px 32px 20px"><div style="border-top:1px solid ${line};padding-top:12px;text-align:center;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#8b909b">powered by <b style="color:${gold};letter-spacing:4px">AYB</b></div></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html, text: [...body, ...(o.page ? ['', o.page] : [])].join('\n') };
}

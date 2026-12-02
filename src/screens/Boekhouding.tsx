import { useState } from 'react';
import { useStore, euro, euro0 } from '../store';
import { KIND_LABEL } from '../lib/invoice';
import { csv, rowsIn, save, ubl, zip } from '../lib/export';
import { fmtDate } from '../lib/stats';

const PROGRAMS: { id: string; name: string; how: string }[] = [
  { id: 'exact', name: 'Exact Online', how: 'Lees de UBL-bestanden in bij het importeren van verkoopfacturen (e-facturen).' },
  { id: 'yuki', name: 'Yuki', how: 'Stuur de UBL-bestanden naar uw Yuki-mailbox voor verkoopfacturen, of laad ze op in Yuki.' },
  { id: 'octopus', name: 'Octopus', how: 'Importeer de UBL-bestanden als verkoopfacturen in Octopus.' },
  { id: 'teamleader', name: 'Teamleader', how: 'Gebruik het CSV-bestand of de UBL-bestanden bij het importeren van facturen.' },
  { id: 'billit', name: 'Billit', how: 'Laad de UBL-bestanden op als verkoopfacturen in Billit.' },
  { id: 'boekhouder', name: 'Mijn boekhouder', how: 'Stuur de zip naar uw boekhouder: daar zitten de UBL-bestanden en een verkoopdagboek in Excel-formaat in.' },
];
const ym = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** Boekhouding: facturen per maand naar het boekhoudprogramma of de boekhouder. */
export function Boekhouding() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const updateA = useStore((s) => s.updateAccount);
  const update = useStore((s) => s.updateCustomer);
  const [month, setMonth] = useState(() => ym(Date.now()));
  const [busy, setBusy] = useState(false);
  const [y, mo] = month.split('-').map(Number);
  const from = new Date(y, mo - 1, 1).getTime(), to = new Date(y, mo, 1).getTime();
  const rows = rowsIn(customers, from, to);
  const tot = rows.reduce((a, r) => ({ excl: a.excl + r.inv.excl, incl: a.incl + r.inv.incl }), { excl: 0, incl: 0 });
  const prog = PROGRAMS.find((p) => p.id === account.accounting);
  const fresh = rows.filter((r) => !r.inv.exportedAt).length;
  const label = new Date(from).toLocaleDateString('nl-BE', { month: 'long', year: 'numeric' });
  const name = `${account.company.replace(/[^\w-]+/g, '-')}-facturen-${month}`;

  const download = async () => {
    setBusy(true);
    const files = [{ name: `verkoopdagboek-${month}.csv`, text: csv(account, rows) }, ...rows.map((r) => ({ name: `ubl/${r.inv.nr}.xml`, text: ubl(account, r.c, r.inv) }))];
    await save(zip(files), `${name}.zip`);
    const now = Date.now();
    for (const c of new Set(rows.map((r) => r.c))) update(c.id, { invoices: c.invoices!.map((i) => (rows.some((r) => r.inv === i) ? { ...i, exportedAt: i.exportedAt ?? now } : i)) });
    setBusy(false);
  };
  const mail = `mailto:${account.accountantEmail ?? ''}?subject=${encodeURIComponent(`Facturen ${label} – ${account.company}`)}&body=${encodeURIComponent([
    'Dag,', '', `In bijlage de verkoopfacturen van ${label}: ${rows.length} facturen, samen ${euro(tot.excl)} excl. btw (${euro(tot.incl)} incl. btw).`,
    `Het bestand ${name}.zip bevat de facturen als UBL (Peppol) en een verkoopdagboek in CSV.`, '', 'Met vriendelijke groeten,', account.name, account.company].join('\n'))}`;

  return (
    <section className="panel">
      <div>
        <div className="lbl">Boekhouding</div>
        <h1>Naar uw <em>boekhouding</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>Elke maand met één tik al uw facturen naar uw boekhoudprogramma of uw boekhouder: als UBL-bestanden (het Peppol-formaat dat elk Belgisch en Nederlands boekhoudprogramma inleest) en als verkoopdagboek voor Excel.</p>
      </div>

      <div>
        <div className="lbl">Uw boekhoudprogramma</div>
        <div className="wish-opts">{PROGRAMS.map((p) => (
          <button key={p.id} className={'choice' + (account.accounting === p.id ? ' on' : '')} onClick={() => updateA({ accounting: p.id })}><b>{p.name}</b></button>))}</div>
        {prog && <p className="muted" style={{ margin: '10px 0 0' }}>{prog.how}</p>}
        <label className="field" style={{ maxWidth: 420, marginTop: 12 }}><span>E-mail van uw boekhouder (mag leeg)</span>
          <input className="input" type="email" value={account.accountantEmail ?? ''} onChange={(e) => updateA({ accountantEmail: e.target.value })} placeholder="boekhouder@kantoor.be" /></label>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <label className="field" style={{ maxWidth: 220 }}><span>Maand</span><input className="input" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <a className="btn small" href={mail}>Mail naar boekhouder</a>
          <button className="btn small primary" disabled={!rows.length || busy} onClick={download}>Facturen downloaden (zip)</button>
        </div>
      </div>

      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{rows.length}</b><span>{rows.length === 1 ? "Factuur" : "Facturen"} in {label}</span><small>{fresh ? `${fresh} nog niet doorgestuurd` : rows.length ? 'alles doorgestuurd' : ''}</small></div>
        <div className="kpi"><b>{euro0(tot.excl)}</b><span>Omzet excl. btw</span><small>&nbsp;</small></div>
        <div className="kpi"><b>{euro0(tot.incl - tot.excl)}</b><span>Btw</span><small>incl. btw {euro0(tot.incl)}</small></div>
      </div>

      {rows.length === 0 ? <div className="empty">Geen facturen in {label}.</div>
        : <table className="tbl"><thead><tr><th>Factuur</th><th>Klant</th><th>Datum</th><th className="n">Excl. btw</th><th className="n">Btw</th><th className="n">Incl. btw</th><th /></tr></thead><tbody>
          {rows.map(({ c, inv }) => <tr key={inv.nr}><td>{inv.nr}<br /><small className="muted">{KIND_LABEL[inv.kind]}</small></td><td>{c.name}</td><td>{fmtDate(inv.at)}</td><td className="n">{euro(inv.excl)}</td><td className="n">{inv.vat}%</td><td className="n">{euro(inv.incl)}</td>
            <td>{inv.exportedAt ? <span className="tag st-getekend">Doorgestuurd</span> : <span className="tag st-open">Nieuw</span>}</td></tr>)}
        </tbody></table>}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Een rechtstreekse koppeling, waarbij elke factuur vanzelf in uw programma komt, volgt later. Daarvoor is per programma een akkoord met de leverancier nodig.</p>
    </section>
  );
}

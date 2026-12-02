import { useMemo, useState } from 'react';
import { euro } from '../store';
import { compareLists, parseFile, parseText, type ParseResult } from '../lib/pricelist';
import { optionKey, type Article, type PriceLink, type Supplier, type PriceUpdate } from '../lib/suppliers';
import type { Group, Option } from '../data/catalog';

/** Bestand kiezen, slepen of tekst plakken -> herkende artikels. */
export function ImportSource({ onResult, onCancel }: { onResult: (r: ParseResult, fileName: string) => void; onCancel: () => void }) {
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const readFile = async (f?: File) => {
    if (!f) return;
    setErr(''); setBusy(true);
    try {
      const r = await parseFile(f.name, await f.arrayBuffer());
      if (!r.articles.length) setErr(`In "${f.name}" werden geen producten met een prijs herkend.`);
      else onResult(r, f.name);
    } catch (e) { setErr((e as Error).message || 'Dit bestand kon niet gelezen worden.'); }
    setBusy(false);
  };
  const usePaste = () => {
    const r = parseText(paste);
    if (!r.articles.length) setErr('Geen producten met een prijs herkend in de geplakte tekst.');
    else onResult(r, 'geplakte tekst');
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label className={'drop' + (drag ? ' on' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}>
        <input type="file" accept=".xlsx,.xlsm,.xls,.csv,.txt,.tsv,.pdf" onChange={(e) => readFile(e.target.files?.[0])} hidden />
        <b>{busy ? 'Bezig met lezen…' : 'Kies of sleep de prijslijst'}</b>
        <span className="muted">Excel, CSV of PDF</span>
      </label>
      <textarea className="input mono" style={{ minHeight: 90, fontSize: 12 }} value={paste} onChange={(e) => setPaste(e.target.value)}
        placeholder="Of plak hier de lijst, bv. uit Excel of uit de mail van uw leverancier" />
      {err && <span style={{ color: 'var(--warn)' }}>{err}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn small" onClick={onCancel}>Annuleren</button>
        {paste.trim() && <button className="btn small primary" onClick={usePaste}>Lezen</button>}
      </div>
    </div>
  );
}

/** Nakijken: wat is er herkend, en wat is er veranderd ten opzichte van de vorige lijst. */
export function ImportReview({ result, fileName, supplierId, suppliers, links, options, onApply, onCancel }: {
  result: ParseResult; fileName: string; supplierId?: string; suppliers: Supplier[];
  links: Record<string, PriceLink>; options: { group: Group; opt: Option }[];
  onApply: (supplierId: string, articles: Article[], entry: PriceUpdate) => void; onCancel: () => void;
}) {
  const [sid, setSid] = useState(supplierId ?? '');
  const [showAll, setShowAll] = useState(false);
  const supplier = suppliers.find((s) => s.id === sid);
  const diff = useMemo(() => (supplier?.articles.length ? compareLists(supplier.articles, result.articles) : null), [supplier, result]);

  // welke van mijn producten veranderen mee
  const affected = supplier ? options.flatMap(({ group, opt }) => {
    const l = links[optionKey(group.id, opt.id)];
    if (!l || !('supplierId' in l) || l.supplierId !== supplier.id) return [];
    const before = supplier.articles.find((a) => a.code === l.code);
    const after = result.articles.find((a) => a.code === l.code);
    if (!before) return [];
    return [{ label: `${opt.label}${opt.sub ? ' · ' + opt.sub : ''}`, before: before.price, after: after?.price }];
  }).filter((x) => x.after !== x.before) : [];

  const apply = () => {
    if (!sid) return;
    onApply(sid, result.articles, {
      at: Date.now(), source: `${result.source} · ${fileName}`,
      changed: diff?.changed.length ?? 0, added: diff ? diff.added.length : result.articles.length,
      removed: diff?.removed.length ?? 0, avgPct: diff?.avgPct ?? 0,
    });
  };
  const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`;

  return (
    <div className="card review" style={{ display: 'grid', gap: 14, borderColor: 'var(--accent)' }}>
      <div>
        <span className="eyebrow">{result.source}{result.sheet ? ` · blad "${result.sheet}"` : ''} · {fileName}</span>
        <h3>{result.articles.length} producten met prijs herkend</h3>
      </div>
      {!supplierId && (
        <label className="field"><span>Van welke leverancier?</span>
          <select className="input" value={sid} onChange={(e) => setSid(e.target.value)}>
            <option value="">Kies leverancier…</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      )}

      {diff ? (
        <>
          <div className="chips">
            <span className="chip up">{diff.changed.filter((c) => c.pct > 0).length} duurder</span>
            <span className="chip down">{diff.changed.filter((c) => c.pct < 0).length} goedkoper</span>
            <span className="chip">{diff.added.length} nieuw</span>
            <span className="chip">{diff.removed.length} niet meer in de lijst</span>
            <span className="chip">{diff.same} ongewijzigd</span>
            {diff.changed.length > 0 && <span className="chip gold">gemiddeld {pct(diff.avgPct)}</span>}
          </div>
          {affected.length > 0 && (
            <div className="note">
              <b>Dit verandert in uw offertes:</b>
              {affected.map((a) => <div key={a.label}>{a.label}: {euro(a.before)} → {a.after != null ? euro(a.after) : <i>niet meer in de lijst, terug naar voorbeeldprijs</i>}</div>)}
            </div>
          )}
          {diff.changed.length > 0 && (
            <table className="mini">
              <thead><tr><th>Product</th><th className="n">Was</th><th className="n">Nu</th><th className="n">Verschil</th></tr></thead>
              <tbody>{diff.changed.slice(0, showAll ? undefined : 8).map((c) => (
                <tr key={c.article.code + c.article.name}><td>{c.article.name}<span className="muted"> · {c.article.code !== c.article.name ? c.article.code : ''}</span></td>
                  <td className="n">{euro(c.old)}</td><td className="n">{euro(c.article.price)}</td>
                  <td className={'n ' + (c.pct > 0 ? 'up' : 'down')}>{pct(c.pct)}</td></tr>))}</tbody>
            </table>
          )}
          {diff.changed.length > 8 && !showAll && <button className="btn small" onClick={() => setShowAll(true)}>Alle {diff.changed.length} wijzigingen tonen</button>}
        </>
      ) : (
        <table className="mini">
          <thead><tr><th>Code</th><th>Product</th><th>Eenheid</th><th className="n">Prijs</th></tr></thead>
          <tbody>{result.articles.slice(0, showAll ? undefined : 8).map((a, i) => (
            <tr key={i}><td className="mono">{a.code !== a.name ? a.code : ''}</td><td>{a.name}</td><td>{a.unit}</td><td className="n">{euro(a.price)}</td></tr>))}</tbody>
        </table>
      )}
      {!diff && result.articles.length > 8 && !showAll && <button className="btn small" onClick={() => setShowAll(true)}>Alle {result.articles.length} tonen</button>}

      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn small" onClick={onCancel}>Annuleren</button>
        <button className="btn small primary" disabled={!sid} onClick={apply}>{diff ? 'Prijzen bijwerken' : 'Prijslijst bewaren'}</button>
      </div>
    </div>
  );
}

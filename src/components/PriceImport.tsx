import { useMemo, useState } from 'react';
import { euro } from '../store';
import { compareLists, parseFile, parseText, type ParseResult } from '../lib/pricelist';
import { optionKey, type Article, type PriceLink, type Supplier, type PriceUpdate } from '../lib/suppliers';
import type { Group, Option } from '../data/catalog';
import { t } from '../lib/ui';

/** Eén knop: bestand kiezen of slepen. Plakken kan ook, maar zit achter een kleine knop. */
export function ImportSource({ onResult, onCancel, big }: { onResult: (r: ParseResult, fileName: string) => void; onCancel?: () => void; big?: boolean }) {
  const [paste, setPaste] = useState('');
  const [pasting, setPasting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const readFile = async (f?: File) => {
    if (!f) return;
    setErr(''); setBusy(true);
    try {
      const r = await parseFile(f.name, await f.arrayBuffer());
      if (!r.articles.length) setErr(t('In "{name}" vonden we geen producten met een prijs. Is dit de prijslijst?', { name: f.name }));
      else onResult({ ...r, text: `${f.name}\n${r.text ?? ''}` }, f.name);
    } catch (e) { setErr((e as Error).message || t('Dit bestand kon niet gelezen worden.')); }
    setBusy(false);
  };
  const usePaste = () => {
    const r = parseText(paste);
    if (!r.articles.length) setErr(t('Geen producten met een prijs gevonden in de geplakte tekst.'));
    else onResult(r, 'geplakte tekst');
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label className={'drop' + (drag ? ' on' : '') + (big ? ' big' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}>
        <input type="file" accept=".xlsx,.xlsm,.xls,.csv,.txt,.tsv,.pdf" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} hidden />
        <span className="btn primary">{busy ? t('Even lezen…') : t('Prijslijst opladen')}</span>
        <span className="muted">{t('Het bestand dat u van uw leverancier kreeg: Excel, CSV of PDF')}</span>
      </label>
      {pasting && <textarea className="input mono" style={{ minHeight: 90, fontSize: 12 }} value={paste} onChange={(e) => setPaste(e.target.value)} autoFocus
        placeholder={t('Plak hier de lijst, bv. uit Excel of uit de mail van uw leverancier')} />}
      {err && <span style={{ color: 'var(--warn)' }}>{err}</span>}
      <div className="row" style={{ gap: 8 }}>
        {onCancel && <button className="btn small" onClick={onCancel}>{t('Annuleren')}</button>}
        {!pasting && <button className="btn small ghost" onClick={() => setPasting(true)}>{t('Geen bestand? Tekst plakken')}</button>}
        {pasting && paste.trim() && <button className="btn small primary" onClick={usePaste}>{t('Lezen')}</button>}
      </div>
    </div>
  );
}

/** Nakijken: wat is er herkend, en wat is er veranderd ten opzichte van de vorige lijst. */
export function ImportReview({ result, fileName, supplierId, guess, known, suppliers, links, options, onApply, onCancel }: {
  result: ParseResult; fileName: string; supplierId?: string; guess?: { id?: string; name: string } | null; known: string[]; suppliers: Supplier[];
  links: Record<string, PriceLink>; options: { group: Group; opt: Option }[];
  /** target: id van een bestaande leverancier, of de naam van een nieuwe */
  onApply: (target: { id?: string; name: string }, articles: Article[], entry: PriceUpdate) => void; onCancel: () => void;
}) {
  const start = supplierId ? suppliers.find((s) => s.id === supplierId) : guess?.id ? suppliers.find((s) => s.id === guess.id) : undefined;
  const [sid, setSid] = useState(start?.id ?? '');
  const [newName, setNewName] = useState(start ? '' : guess?.name ?? '');
  const [choosing, setChoosing] = useState(!start && !guess);
  const [other, setOther] = useState(false);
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

  const target = sid ? { id: sid, name: supplier!.name } : newName.trim() ? { name: newName.trim() } : null;
  const pickName = (n: string) => {
    const ex = suppliers.find((s) => s.name.toLowerCase() === n.toLowerCase());
    if (ex) { setSid(ex.id); setNewName(''); } else { setSid(''); setNewName(n); }
    setChoosing(false); setOther(false);
  };
  const choices = [...new Set([...suppliers.map((s) => s.name), ...known])];
  const apply = () => {
    if (!target) return;
    onApply(target, result.articles, {
      at: Date.now(), source: `${result.source} · ${fileName}`,
      changed: diff?.changed.length ?? 0, added: diff ? diff.added.length : result.articles.length,
      removed: diff?.removed.length ?? 0, avgPct: diff?.avgPct ?? 0,
    });
  };
  const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`;

  return (
    <div className="card review" style={{ display: 'grid', gap: 14, borderColor: 'var(--accent)' }}>
      <div>
        <span className="eyebrow">{result.source}{result.sheet ? t(' · blad "{sheet}"', { sheet: result.sheet }) : ''} · {fileName}</span>
        <h3>{t('{length} producten met prijs herkend', { length: result.articles.length })}</h3>
      </div>
      {!supplierId && !choosing && target && (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span>{t('Leverancier:')}{' '}<b>{target.name}</b>{!target.id && <span className="muted">{' '}{t('(wordt toegevoegd)')}</span>}</span>
          <button className="btn small ghost" onClick={() => setChoosing(true)}>{t('Andere leverancier?')}</button>
        </div>
      )}
      {!supplierId && choosing && (
        <div style={{ display: 'grid', gap: 8 }}>
          <b>{t('Van welke leverancier is deze lijst? Tik erop.')}</b>
          <div className="chips">
            {choices.map((n) => <button key={n} className={'chip pick' + (target?.name === n ? ' gold' : '')} onClick={() => pickName(n)}>{n}</button>)}
            <button className="chip pick" onClick={() => setOther(true)}>{t('Andere…')}</button>
          </div>
          {other && (
            <div className="row" style={{ gap: 8 }}>
              <input className="input" style={{ maxWidth: 280 }} placeholder={t('Naam van uw leverancier')} value={newName} onChange={(e) => { setNewName(e.target.value); setSid(''); }} autoFocus />
              <button className="btn small" disabled={!newName.trim()} onClick={() => pickName(newName.trim())}>{t('OK')}</button>
            </div>
          )}
        </div>
      )}

      {diff ? (
        <>
          <div className="chips">
            <span className="chip up">{t('{length} duurder', { length: diff.changed.filter((c) => c.pct > 0).length })}</span>
            <span className="chip down">{t('{length} goedkoper', { length: diff.changed.filter((c) => c.pct < 0).length })}</span>
            <span className="chip">{t('{length} nieuw', { length: diff.added.length })}</span>
            <span className="chip">{t('{length} niet meer in de lijst', { length: diff.removed.length })}</span>
            <span className="chip">{t('{same} ongewijzigd', { same: diff.same })}</span>
            {diff.changed.length > 0 && <span className="chip gold">{t('gemiddeld {v}', { v: pct(diff.avgPct) })}</span>}
          </div>
          {affected.length > 0 && (
            <div className="note">
              <b>{t('Dit verandert in uw offertes:')}</b>
              {affected.map((a) => <div key={a.label}>{a.label}: {euro(a.before)} → {a.after != null ? euro(a.after) : <i>{t('niet meer in de lijst, terug naar voorbeeldprijs')}</i>}</div>)}
            </div>
          )}
          {diff.changed.length > 0 && (
            <table className="mini">
              <thead><tr><th>{t('Product')}</th><th className="n">{t('Was')}</th><th className="n">{t('Nu')}</th><th className="n">{t('Verschil')}</th></tr></thead>
              <tbody>{diff.changed.slice(0, showAll ? undefined : 8).map((c) => (
                <tr key={c.article.code + c.article.name}><td>{c.article.name}<span className="muted"> · {c.article.code !== c.article.name ? c.article.code : ''}</span></td>
                  <td className="n">{euro(c.old)}</td><td className="n">{euro(c.article.price)}</td>
                  <td className={'n ' + (c.pct > 0 ? 'up' : 'down')}>{pct(c.pct)}</td></tr>))}</tbody>
            </table>
          )}
          {diff.changed.length > 8 && !showAll && <button className="btn small" onClick={() => setShowAll(true)}>{t('Alle {length} wijzigingen tonen', { length: diff.changed.length })}</button>}
        </>
      ) : (
        <table className="mini">
          <thead><tr><th>{t('Code')}</th><th>{t('Product')}</th><th>{t('Eenheid')}</th><th className="n">{t('Prijs')}</th></tr></thead>
          <tbody>{result.articles.slice(0, showAll ? undefined : 8).map((a, i) => (
            <tr key={i}><td className="mono">{a.code !== a.name ? a.code : ''}</td><td>{a.name}</td><td>{a.unit}</td><td className="n">{euro(a.price)}</td></tr>))}</tbody>
        </table>
      )}
      {!diff && result.articles.length > 8 && !showAll && <button className="btn small" onClick={() => setShowAll(true)}>{t('Alle {length} tonen', { length: result.articles.length })}</button>}

      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn small" onClick={onCancel}>{t('Annuleren')}</button>
        <button className="btn primary" disabled={!target || choosing} onClick={apply}>{diff ? t('Prijzen bijwerken') : t('Bewaren')}</button>
      </div>
    </div>
  );
}

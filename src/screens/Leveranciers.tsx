import { useState } from 'react';
import { useStore, euro } from '../store';
import { BASIS_UNIT } from '../data/catalog';
import { parsePriceList, purchasePrice, suggest, tradeOptions, optionKey, type Article, type Supplier, type PriceLink } from '../lib/suppliers';
import { uid } from '../lib/survey';

export function Leveranciers() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const suppliers = account.suppliers ?? [];
  const links = account.priceLinks ?? {};
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '' });
  const [importFor, setImportFor] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [picking, setPicking] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [own, setOwn] = useState('');
  const [msg, setMsg] = useState('');
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2200); };

  const setSuppliers = (s: Supplier[]) => update({ suppliers: s });
  const setLinks = (l: Record<string, PriceLink>) => update({ priceLinks: l });
  const preview = paste ? parsePriceList(paste) : [];

  const addSupplier = () => {
    if (!form.name.trim()) return;
    const s: Supplier = { id: uid(), name: form.name.trim(), email: form.email.trim(), articles: [] };
    setSuppliers([...suppliers, s]); setForm({ name: '', email: '' }); setAdding(false); setImportFor(s.id);
  };
  const readFile = async (f?: File) => { if (f) setPaste(await f.text()); };
  const saveImport = () => {
    if (!importFor || !preview.length) return;
    setSuppliers(suppliers.map((s) => (s.id === importFor ? { ...s, articles: preview, importedAt: Date.now() } : s)));
    flash(`${preview.length} artikels ingeladen`); setImportFor(null); setPaste('');
  };
  const allArticles = suppliers.flatMap((s) => s.articles.map((a) => ({ s, a })));
  const autoLink = () => {
    const next = { ...links }; let n = 0;
    for (const { group, opt } of tradeOptions(account.trade)) {
      const k = optionKey(group.id, opt.id);
      if (next[k]) continue;
      for (const s of suppliers) { const a = suggest(opt, s.articles); if (a) { next[k] = { supplierId: s.id, code: a.code }; n++; break; } }
    }
    setLinks(next); flash(n ? `${n} producten automatisch gekoppeld. Kijk ze even na.` : 'Geen duidelijke overeenkomsten gevonden. Koppel ze met de hand.');
  };
  const link = (k: string, l: PriceLink | null) => {
    const next = { ...links }; if (l) next[k] = l; else delete next[k];
    setLinks(next); setPicking(null); setQ(''); setOwn('');
  };
  const matches = (term: string): { s: Supplier; a: Article }[] =>
    allArticles.filter(({ a }) => `${a.code} ${a.name}`.toLowerCase().includes(term.toLowerCase())).slice(0, 8);

  const options = tradeOptions(account.trade);
  const linkedCount = options.filter(({ group, opt }) => !purchasePrice(group.id, opt, links, suppliers).example).length;

  return (
    <>
      <div><div className="eyebrow">Bedrijf</div><h1>Leveranciers</h1>
        <p className="muted">Laad de prijslijst van uw leverancier in. Uw offertes rekenen dan met uw echte aankoopprijzen, plus uw eigen winstpercentage ({account.marginMaterial}%).</p></div>

      <section style={{ display: 'grid', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Uw leveranciers</h2>
          {!adding && <button className="btn small" onClick={() => setAdding(true)}>+ Leverancier</button>}</div>
        {adding && (
          <div className="card grid3" style={{ alignItems: 'end' }}>
            <label className="field"><span>Naam</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></label>
            <label className="field"><span>E-mail voor bestellingen</span><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => setAdding(false)}>Annuleren</button><button className="btn primary" disabled={!form.name.trim()} onClick={addSupplier}>Toevoegen</button></div>
          </div>
        )}
        {suppliers.length === 0 && !adding && <div className="empty">Nog geen leverancier. Tot dan rekent de app met voorbeeldprijzen.</div>}
        {suppliers.map((s) => (
          <div key={s.id} className="card" style={{ display: 'grid', gap: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div><h3>{s.name}</h3><span className="muted">{s.email || 'geen e-mail'} · {s.articles.length ? `${s.articles.length} artikels, ingeladen ${new Date(s.importedAt!).toLocaleDateString('nl-BE')}` : 'nog geen prijslijst'}</span></div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn small" onClick={() => { setImportFor(s.id); setPaste(''); }}>{s.articles.length ? 'Nieuwe prijslijst' : 'Prijslijst inladen'}</button>
                <button className="x" title="Verwijderen" onClick={() => setSuppliers(suppliers.filter((x) => x.id !== s.id))}>✕</button>
              </div>
            </div>
            {importFor === s.id && (
              <div style={{ display: 'grid', gap: 10 }}>
                <input type="file" accept=".csv,.txt,.tsv" onChange={(e) => readFile(e.target.files?.[0])} />
                <textarea className="input mono" style={{ minHeight: 120, fontSize: 12 }} value={paste} onChange={(e) => setPaste(e.target.value)}
                  placeholder={'Of plak hier rechtstreeks uit Excel, bv.:\nCode\tOmschrijving\tPrijs\tEenheid\nKP-ANT\tKeramische pan antraciet mat\t31,20\tm²'} />
                {paste && <span className={preview.length ? '' : 'muted'}>{preview.length ? `${preview.length} artikels gevonden, bv. "${preview[0].name}" aan ${euro(preview[0].price)}` : 'Geen artikels herkend. Zorg voor kolommen met omschrijving en prijs.'}</span>}
                <div className="row" style={{ gap: 8 }}><button className="btn small" onClick={() => setImportFor(null)}>Annuleren</button>
                  <button className="btn small primary" disabled={!preview.length} onClick={saveImport}>Inladen</button></div>
              </div>
            )}
          </div>
        ))}
      </section>

      <section style={{ display: 'grid', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div><h2>Uw producten</h2><span className="muted">{linkedCount} van {options.length} met een echte prijs</span></div>
          {allArticles.length > 0 && <button className="btn small" onClick={autoLink}>Automatisch koppelen</button>}
        </div>
        <div className="list prices">
          {options.map(({ group, opt }) => {
            const k = optionKey(group.id, opt.id);
            const pp = purchasePrice(group.id, opt, links, suppliers);
            return (
              <div key={k}>
                <div>
                  <span className="sheet-label" style={{ color: 'var(--accent)' }}>{group.title}</span>
                  <div><b>{opt.label}</b>{opt.sub && <span className="muted"> · {opt.sub}</span>}</div>
                  <span className="muted" style={{ fontSize: 12 }}>{pp.example ? 'Voorbeeldprijs' : pp.article ? `${pp.supplier!.name} · ${pp.article.code} · ${pp.article.name}` : 'Eigen prijs'}</span>
                  {picking === k && (
                    <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                      {allArticles.length > 0 && <input className="input" placeholder="Zoek artikel van uw leverancier" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />}
                      {q && matches(q).map(({ s, a }) => (
                        <button key={s.id + a.code} className="choice" style={{ padding: 10 }} onClick={() => link(k, { supplierId: s.id, code: a.code })}>
                          <span>{a.name} <span className="muted">· {s.name} · {a.code}</span></span><b className="mono">{euro(a.price)}{a.unit && ` / ${a.unit}`}</b>
                        </button>))}
                      <div className="row" style={{ gap: 8 }}>
                        <input className="input mono" style={{ maxWidth: 160 }} inputMode="decimal" placeholder="Eigen prijs" value={own} onChange={(e) => setOwn(e.target.value)} />
                        <button className="btn small" disabled={!(parseFloat(own.replace(',', '.')) >= 0)} onClick={() => link(k, { price: parseFloat(own.replace(',', '.')) })}>Bewaren</button>
                        {links[k] && <button className="btn small" onClick={() => link(k, null)}>Terug naar voorbeeldprijs</button>}
                        <button className="btn small" onClick={() => setPicking(null)}>Sluiten</button>
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ display: 'grid', justifyItems: 'end', gap: 6 }}>
                  <b className="mono">{euro(pp.price)} <span className="muted">/ {BASIS_UNIT[group.basis] === 'stuk' ? 'stuk' : BASIS_UNIT[group.basis]}</span></b>
                  <span className={'tag' + (pp.example ? '' : ' ok')}>{pp.example ? 'Voorbeeld' : 'Echt'}</span>
                  {picking !== k && <button className="btn small" onClick={() => { setPicking(k); setQ(''); setOwn(''); }}>Koppelen</button>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {msg && <div className="toast">{msg}</div>}
    </>
  );
}

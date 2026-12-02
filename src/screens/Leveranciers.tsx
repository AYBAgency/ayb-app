import { useEffect, useState } from 'react';
import { ImportReview, ImportSource } from '../components/PriceImport';
import { parseFile, parseText, type ParseResult } from '../lib/pricelist';
import { addressFor, fetchInbox, fileBytes, inboxActive, newInboxCode, type InboxMail } from '../lib/inbox';
import { useStore, euro } from '../store';
import { BASIS_UNIT } from '../data/catalog';
import { purchasePrice, suggest, tradeOptions, optionKey, type Article, type Supplier, type PriceLink, type PriceUpdate } from '../lib/suppliers';
import { uid } from '../lib/survey';

export function Leveranciers() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const suppliers = account.suppliers ?? [];
  const links = account.priceLinks ?? {};
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '' });
  const [importFor, setImportFor] = useState<string | null>(null);
  const [pending, setPending] = useState<null | { result: ParseResult; fileName: string; supplierId?: string; mailId?: string }>(null);
  const [mails, setMails] = useState<InboxMail[]>([]);
  const [checking, setChecking] = useState(false);
  const address = account.inboxCode ? addressFor(account.inboxCode) : '…';
  const [picking, setPicking] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [own, setOwn] = useState('');
  const [msg, setMsg] = useState('');
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2200); };

  const setSuppliers = (s: Supplier[]) => update({ suppliers: s });
  const setLinks = (l: Record<string, PriceLink>) => update({ priceLinks: l });

  // doorgestuurde prijslijsten ophalen
  const checkInbox = async () => {
    if (!inboxActive() || !account.inboxCode) return;
    setChecking(true);
    try {
      const got = await fetchInbox(account.inboxCode, account.inboxCheckedAt ?? 0);
      if (got.length) setMails((m) => [...m, ...got]);
      update({ inboxCheckedAt: Date.now() });
      if (!got.length) flash('Geen nieuwe prijslijsten.');
    } catch { flash('De mailbox is nu niet bereikbaar.'); }
    setChecking(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!account.inboxCode) update({ inboxCode: newInboxCode() }); else void checkInbox(); }, [account.inboxCode]);

  /** Leverancier raden uit de doorgestuurde mail (adres, domein of naam). */
  const guessSupplier = (m: InboxMail) => {
    const hay = `${m.from}\n${m.subject}\n${m.text}`.toLowerCase();
    return suppliers.find((s) => (s.email && (hay.includes(s.email.toLowerCase()) || hay.includes('@' + s.email.split('@')[1]?.toLowerCase())))
      || hay.includes(s.name.toLowerCase()))?.id;
  };
  const openMail = async (m: InboxMail) => {
    let best: { r: ParseResult; name: string } | null = null;
    for (const f of m.files) {
      try { const r = await parseFile(f.name, fileBytes(f)); if (!best || r.articles.length > best.r.articles.length) best = { r, name: f.name }; } catch { /* volgend bestand */ }
    }
    const fromText = parseText(m.text);
    if (!best || fromText.articles.length > best.r.articles.length) best = { r: { ...fromText, source: 'tekst' }, name: 'tekst van de mail' };
    if (!best.r.articles.length) { flash('In deze mail werden geen prijzen herkend.'); return; }
    setPending({ result: best.r, fileName: best.name, supplierId: guessSupplier(m), mailId: m.id });
  };
  const applyImport = (sid: string, articles: Article[], entry: PriceUpdate) => {
    setSuppliers(suppliers.map((s) => (s.id === sid ? { ...s, articles, importedAt: entry.at, history: [entry, ...(s.history ?? [])].slice(0, 20) } : s)));
    if (pending?.mailId) setMails((ms) => ms.filter((m) => m.id !== pending.mailId));
    flash(entry.changed ? `${entry.changed} prijzen bijgewerkt` : `${articles.length} producten bewaard`);
    setPending(null); setImportFor(null);
  };

  const addSupplier = () => {
    if (!form.name.trim()) return;
    const s: Supplier = { id: uid(), name: form.name.trim(), email: form.email.trim(), articles: [] };
    setSuppliers([...suppliers, s]); setForm({ name: '', email: '' }); setAdding(false); setImportFor(s.id);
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

      <section className="card" style={{ display: 'grid', gap: 12 }}>
        <div><span className="eyebrow">Uw AYB-mailadres voor prijslijsten</span>
          <h3>Stuur nieuwe prijslijsten gewoon door</h3></div>
        <div className="inbox-addr">
          <code>{address}</code>
          <button className="btn small" onClick={() => { navigator.clipboard?.writeText(address).then(() => flash('Adres gekopieerd'), () => flash(address)); }}>Kopiëren</button>
          {inboxActive() && <button className="btn small" disabled={checking} onClick={checkInbox}>{checking ? 'Kijken…' : 'Nu controleren'}</button>}
        </div>
        <span className="muted" style={{ fontSize: 14 }}>Krijgt u een nieuwe prijslijst van uw leverancier? Stuur die mail door naar dit adres. AYB leest de bijlage (Excel, CSV of PDF) of de tekst van de mail en toont u wat er duurder of goedkoper werd. U kan het adres ook aan uw leverancier geven, dan komt de lijst er vanzelf.</span>
        {!inboxActive() && <span className="tag" style={{ justifySelf: 'start' }}>Mailbox wordt binnenkort geactiveerd</span>}
        {mails.map((m) => (
          <div key={m.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
            <div><b>{m.subject || 'Prijslijst'}</b><div className="muted" style={{ fontSize: 13 }}>{m.from} · {new Date(m.at).toLocaleString('nl-BE', { dateStyle: 'short', timeStyle: 'short' })} · {m.files.map((f) => f.name).join(', ') || 'geen bijlage'}</div></div>
            <button className="btn small primary" onClick={() => openMail(m)}>Bekijken</button>
          </div>
        ))}
        {pending?.mailId && (
          <ImportReview {...pending} suppliers={suppliers} links={links} options={options} onApply={applyImport} onCancel={() => setPending(null)} />
        )}
      </section>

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
                <button className="btn small" onClick={() => { setImportFor(s.id); setPending(null); }}>{s.articles.length ? 'Nieuwe prijslijst' : 'Prijslijst inladen'}</button>
                <button className="x" title="Verwijderen" onClick={() => setSuppliers(suppliers.filter((x) => x.id !== s.id))}>✕</button>
              </div>
            </div>
            {importFor === s.id && !pending && (
              <ImportSource onCancel={() => setImportFor(null)} onResult={(result, fileName) => setPending({ result, fileName, supplierId: s.id })} />
            )}
            {pending && pending.supplierId === s.id && !pending.mailId && (
              <ImportReview {...pending} suppliers={suppliers} links={links} options={options} onApply={applyImport} onCancel={() => { setPending(null); setImportFor(null); }} />
            )}
            {s.history && s.history.length > 0 && (
              <div className="muted" style={{ fontSize: 12 }}>Laatste update: {new Date(s.history[0].at).toLocaleDateString('nl-BE')} via {s.history[0].source}
                {s.history[0].changed ? ` · ${s.history[0].changed} prijzen gewijzigd (gemiddeld ${s.history[0].avgPct > 0 ? '+' : ''}${s.history[0].avgPct.toFixed(1).replace('.', ',')}%)` : ''}</div>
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

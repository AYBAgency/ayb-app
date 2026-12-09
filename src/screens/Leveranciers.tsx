import { useEffect, useState } from 'react';
import { ImportReview, ImportSource } from '../components/PriceImport';
import { parseFile, parseText, type ParseResult } from '../lib/pricelist';
import { addressFor, fetchInbox, fileBytes, inboxActive, newInboxCode, oldInboxCode, type InboxMail } from '../lib/inbox';
import { useStore, euro } from '../store';
import { ORDER_TEMPLATE } from './Offerte';
import { BASIS_UNIT } from '../data/catalog';
import { purchasePrice, suggest, tradeOptions, optionKey, type Article, type Supplier, type PriceLink, type PriceUpdate } from '../lib/suppliers';
import { uid } from '../lib/survey';
import { detectSupplier, wholesalersFor } from '../data/wholesalers';
import { t, uiLocale } from '../lib/ui';

export function Leveranciers() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const suppliers = account.suppliers ?? [];
  const links = account.priceLinks ?? {};
  const [importFor, setImportFor] = useState<string | null>(null);
  const [pending, setPending] = useState<null | { result: ParseResult; fileName: string; supplierId?: string; guess?: { id?: string; name: string } | null; mailId?: string }>(null);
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
      if (!got.length) flash(t('Geen nieuwe prijslijsten.'));
    } catch { flash(t('De mailbox is nu niet bereikbaar.')); }
    setChecking(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!account.inboxCode || oldInboxCode(account.inboxCode)) update({ inboxCode: newInboxCode(account.company) }); else void checkInbox(); }, [account.inboxCode]);

  const openMail = async (m: InboxMail) => {
    let best: { r: ParseResult; name: string } | null = null;
    for (const f of m.files) {
      try { const r = await parseFile(f.name, fileBytes(f)); if (!best || r.articles.length > best.r.articles.length) best = { r, name: f.name }; } catch { /* volgend bestand */ }
    }
    const fromText = parseText(m.text);
    if (!best || fromText.articles.length > best.r.articles.length) best = { r: { ...fromText, source: 'tekst' }, name: 'tekst van de mail' };
    if (!best.r.articles.length) { flash(t('In deze mail werden geen prijzen herkend.')); return; }
    setPending({ result: best.r, fileName: best.name, guess: detectSupplier(`${m.from}\n${m.subject}\n${m.text}\n${best.r.text ?? ''}`, suppliers), mailId: m.id });
  };
  const applyImport = (target: { id?: string; name: string }, articles: Article[], entry: PriceUpdate) => {
    let list = suppliers;
    let sid = target.id;
    if (!sid) { const n: Supplier = { id: uid(), name: target.name, email: '', articles: [] }; sid = n.id; list = [...list, n]; }
    list = list.map((s) => (s.id === sid ? { ...s, articles, importedAt: entry.at, history: [entry, ...(s.history ?? [])].slice(0, 20) } : s));
    // producten die nog geen echte prijs hebben, meteen koppelen
    const next = { ...links }; let n = 0;
    for (const { group, opt } of tradeOptions(account.trade)) {
      const k = optionKey(group.id, opt.id);
      if (next[k]) continue;
      const a = suggest(opt, articles); if (a) { next[k] = { supplierId: sid, code: a.code }; n++; }
    }
    update({ suppliers: list, priceLinks: next });
    if (pending?.mailId) setMails((ms) => ms.filter((m) => m.id !== pending.mailId));
    flash(entry.changed ? t('Klaar: {changed} prijzen bijgewerkt', { changed: entry.changed }) : t('Klaar: {length} producten bewaard{v}', { length: articles.length, v: n ? t(', {n} gekoppeld aan uw offertes', { n }) : '' }));
    setPending(null); setImportFor(null);
  };
  const known = wholesalersFor(account.country, account.trade).map((w) => w.name);
  const onFile = (result: ParseResult, fileName: string, supplierId?: string) =>
    setPending({ result, fileName, supplierId, guess: supplierId ? undefined : detectSupplier(result.text ?? fileName, suppliers) });

  const allArticles = suppliers.flatMap((s) => s.articles.map((a) => ({ s, a })));
  const autoLink = () => {
    const next = { ...links }; let n = 0;
    for (const { group, opt } of tradeOptions(account.trade)) {
      const k = optionKey(group.id, opt.id);
      if (next[k]) continue;
      for (const s of suppliers) { const a = suggest(opt, s.articles); if (a) { next[k] = { supplierId: s.id, code: a.code }; n++; break; } }
    }
    setLinks(next); flash(n ? t('{n} producten automatisch gekoppeld. Kijk ze even na.', { n }) : t('Geen duidelijke overeenkomsten gevonden. Koppel ze met de hand.'));
  };
  const link = (k: string, l: PriceLink | null) => {
    const next = { ...links }; if (l) next[k] = l; else delete next[k];
    setLinks(next); setPicking(null); setQ(''); setOwn('');
  };
  const matches = (term: string): { s: Supplier; a: Article }[] =>
    allArticles.filter(({ a }) => `${a.code} ${a.name}`.toLowerCase().includes(term.toLowerCase())).slice(0, 8);

  const options = tradeOptions(account.trade);
  const linkedCount = options.filter(({ group, opt }) => !purchasePrice(group.id, opt, links, suppliers).example).length;

  const review = (extra: { supplierId?: string }) => pending && (
    <ImportReview {...pending} {...extra} known={known} suppliers={suppliers} links={links} options={options} onApply={applyImport}
      onCancel={() => { setPending(null); setImportFor(null); }} />
  );
  const copy = () => navigator.clipboard?.writeText(address).then(() => flash('Adres gekopieerd'), () => flash(address));
  const topReview = pending && !pending.mailId && !importFor;

  return (
    <>
      <div><div className="eyebrow">{t('Bedrijf')}</div><h1>{t('Leveranciers')}</h1>
        <p className="muted">{t('Laad de prijslijst van uw leverancier op. AYB vindt zelf de producten en prijzen en rekent uw offertes daarmee, plus uw winst.')}</p></div>

      <section className="card" style={{ display: 'grid', gap: 16 }}>
        {topReview ? review({}) : <ImportSource big onResult={(r, f) => { setImportFor(null); onFile(r, f); }} />}
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'grid', gap: 8 }}>
          <span><b>{t('Of nog makkelijker:')}</b>{' '}{t('stuur de mail van uw leverancier door naar uw eigen AYB-adres.')}</span>
          <div className="inbox-addr">
            <code>{address.split('@')[0]}<wbr />@{address.split('@')[1]}</code>
            <button className="btn small" onClick={copy}>{t('Kopiëren')}</button>
            {inboxActive() && <button className="btn small" disabled={checking} onClick={checkInbox}>{checking ? t('Kijken…') : t('Nu controleren')}</button>}
          </div>
          <span className="muted" style={{ fontSize: 14 }}>{t('U kan dit adres ook aan uw leverancier geven. Dan komt elke nieuwe prijslijst vanzelf binnen en ziet u hier wat er duurder of goedkoper werd.')}</span>
          {!inboxActive() && <span className="tag" style={{ justifySelf: 'start' }}>{t('Mailbox wordt binnenkort geactiveerd')}</span>}
        </div>
        {mails.map((m) => (
          <div key={m.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
            <div><b>{t('Nieuwe prijslijst: {v}', { v: m.subject || m.from })}</b><div className="muted" style={{ fontSize: 13 }}>{m.from} · {new Date(m.at).toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short' })}</div></div>
            <button className="btn small primary" onClick={() => openMail(m)}>{t('Bekijken')}</button>
          </div>
        ))}
        {pending?.mailId && review({})}
      </section>

      <section className="card order-card" id="bestellen">
        <div><h2 style={{ margin: 0 }}>{t('Bestellingen')}</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>{t('Als de klant tekent, opent de bestelling meteen in uw mail, met het adres van uw leverancier al ingevuld. Hier stelt u in naar wie en hoe.')}</p></div>
        <div className="grid2">
          <label className="field"><span>{t('Uw leverancier')}</span>
            <input className="input" defaultValue={account.orderName ?? ''} placeholder={t('Naam van de leverancier')} onBlur={(e) => update({ orderName: e.target.value.trim() || undefined })} /></label>
          <label className="field"><span>{t('E-mail voor bestellingen')}</span>
            <input className="input" type="email" inputMode="email" defaultValue={account.orderEmail ?? ''} placeholder={t('bestellingen@leverancier.be')} onBlur={(e) => update({ orderEmail: e.target.value.trim() || undefined })} /></label>
        </div>
        <label className="field"><span>{t('Sjabloon van uw bestelmail')}</span>
          <textarea key={account.orderTemplate ? 'eigen' : 'std'} className="input order-tpl" rows={12} defaultValue={account.orderTemplate || ORDER_TEMPLATE()}
            onBlur={(e) => { const v = e.target.value.trim(); update({ orderTemplate: v && v !== ORDER_TEMPLATE().trim() ? v : undefined }); flash(t('Sjabloon bewaard')); }} /></label>
        <div className="tpl-vars">
          <span className="muted">{t('Wordt vanzelf ingevuld:')}</span>
          {['{producten}', '{leveradres}', '{klant}', '{offerte}', '{startdatum}', '{leverancier}', '{handtekening}'].map((v) => <code key={v}>{v}</code>)}
        </div>
        {account.orderTemplate && <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => update({ orderTemplate: undefined })}>{t('Standaard sjabloon terugzetten')}</button>}
        <span className="muted" style={{ fontSize: 13 }}>{t('Hangt een product aan de prijslijst van een andere leverancier met een e-mailadres, dan gaat dat deel naar die leverancier.')}</span>
      </section>

      {suppliers.length > 0 && (
        <section style={{ display: 'grid', gap: 12 }}>
          <h2>{t('Uw leveranciers')}</h2>
          {suppliers.map((s) => (
            <div key={s.id} className="card" style={{ display: 'grid', gap: 12 }}>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div><h3>{s.name}</h3>
                  <span className="muted">{s.articles.length ? t('{length} producten · prijzen van {v}', { length: s.articles.length, v: new Date(s.importedAt!).toLocaleDateString(uiLocale()) }) : t('nog geen prijslijst')}</span>
                  {s.history && s.history[0]?.changed > 0 && <span className="muted">{' '}{t('· laatste keer {changed} prijzen gewijzigd ({v}{v2}%)', { changed: s.history[0].changed, v: s.history[0].avgPct > 0 ? '+' : '', v2: s.history[0].avgPct.toFixed(1).replace('.', ',') })}</span>}
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn small" onClick={() => { setImportFor(s.id); setPending(null); }}>{t('Nieuwe prijslijst')}</button>
                  <button className="x" title={t('Verwijderen')} onClick={() => setSuppliers(suppliers.filter((x) => x.id !== s.id))}>✕</button>
                </div>
              </div>
              <label className="field" style={{ maxWidth: 360 }}><span>{t('E-mail voor bestellingen (mag ook later)')}</span>
                <input className="input" type="email" defaultValue={s.email} placeholder={t('bestellingen@leverancier.be')}
                  onBlur={(e) => e.target.value !== s.email && setSuppliers(suppliers.map((x) => (x.id === s.id ? { ...x, email: e.target.value.trim() } : x)))} /></label>
              {importFor === s.id && !pending && (
                <ImportSource onCancel={() => setImportFor(null)} onResult={(r, f) => onFile(r, f, s.id)} />
              )}
              {pending && importFor === s.id && review({ supplierId: s.id })}
            </div>
          ))}
        </section>
      )}

      <details className="more" style={{ display: 'grid', gap: 12 }}>
        <summary className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div><h2>{t('Uw producten nakijken')}</h2><span className="muted">{t('{linkedCount} van {length} rekenen met een echte prijs. AYB koppelt ze zelf; hier kan u dat nakijken of aanpassen.', { linkedCount, length: options.length })}</span></div>
          <span className="btn small">{t('Openen')}</span>
        </summary>
        <div className="row" style={{ justifyContent: 'flex-end', margin: '12px 0' }}>
          {allArticles.length > 0 && <button className="btn small" onClick={autoLink}>{t('Opnieuw automatisch koppelen')}</button>}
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
                  <span className="muted" style={{ fontSize: 12 }}>{pp.example ? t('Voorbeeldprijs') : pp.article ? `${pp.supplier!.name} · ${pp.article.code} · ${pp.article.name}` : t('Eigen prijs')}</span>
                  {picking === k && (
                    <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                      {allArticles.length > 0 && <input className="input" placeholder={t('Zoek artikel van uw leverancier')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />}
                      {q && matches(q).map(({ s, a }) => (
                        <button key={s.id + a.code} className="choice" style={{ padding: 10 }} onClick={() => link(k, { supplierId: s.id, code: a.code })}>
                          <span>{a.name} <span className="muted">· {s.name} · {a.code}</span></span><b className="mono">{euro(a.price)}{a.unit && ` / ${a.unit}`}</b>
                        </button>))}
                      <div className="row" style={{ gap: 8 }}>
                        <input className="input mono" style={{ maxWidth: 160 }} inputMode="decimal" placeholder={t('Eigen prijs')} value={own} onChange={(e) => setOwn(e.target.value)} />
                        <button className="btn small" disabled={!(parseFloat(own.replace(',', '.')) >= 0)} onClick={() => link(k, { price: parseFloat(own.replace(',', '.')) })}>{t('Bewaren')}</button>
                        {links[k] && <button className="btn small" onClick={() => link(k, null)}>{t('Terug naar voorbeeldprijs')}</button>}
                        <button className="btn small" onClick={() => setPicking(null)}>{t('Sluiten')}</button>
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ display: 'grid', justifyItems: 'end', gap: 6 }}>
                  <b className="mono">{euro(pp.price)} <span className="muted">/ {BASIS_UNIT[group.basis] === 'stuk' ? t('stuk') : BASIS_UNIT[group.basis]}</span></b>
                  <span className={'tag' + (pp.example ? '' : ' ok')}>{pp.example ? t('Voorbeeld') : t('Echt')}</span>
                  {picking !== k && <button className="btn small" onClick={() => { setPicking(k); setQ(''); setOwn(''); }}>{t('Koppelen')}</button>}
                </div>
              </div>
            );
          })}
        </div>
      </details>
      {msg && <div className="toast">{msg}</div>}
    </>
  );
}

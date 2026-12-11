import { useEffect, useState } from 'react';
import { getTheme, setTheme, type Theme } from '../lib/theme';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore, euro, type Account } from '../store';
import { tradeById } from '../data/trades';
import { DeviceStep } from '../components/DeviceStep';
import { shrinkLogo } from '../lib/logo';
import { payDays } from '../lib/invoice';
import { crewSize, crewsOf } from '../lib/planning';
import { LANGS, type Lang } from '../lib/i18n';
import { LangPicker } from '../components/LangPicker';
import { call, cloudOn, owner } from '../sync/cloud';
import { BooksCard } from '../components/BooksCard';
import { t, uiLang } from '../lib/ui';
import { usePlan } from '../components/Gate';
import { crewLimit, planById } from '../lib/plans';

/** De categorieën van het bedrijfsaccount (menu op Account). */
export const SECTIONS: { id: string; label: string; sub: string; to?: string }[] = [
  { id: 'abonnement', label: t('Abonnement'), sub: t('Uw pakket en facturen van AYB'), to: '/abonnement' },
  { id: 'bedrijf', label: t('Bedrijfsgegevens'), sub: t('Naam, adres, btw, contact') },
  { id: 'prijzen', label: t('Prijzen en percentages'), sub: t('Marges, verplaatsing, arbeidsprijzen') },
  { id: 'leveranciers', label: t('Leveranciers'), sub: t('Prijslijsten en bestellen'), to: '/leveranciers' },
  { id: 'facturatie', label: t('Facturatie'), sub: t('Voorschot, betaaltermijn, koppeling') },
  { id: 'toestellen', label: t('Meettoestellen'), sub: t('Laser, scanner, verbinden') },
  { id: 'ploegen', label: t('Ploegen'), sub: t('Ploegen en pincodes') },
  { id: 'ploegportaal', label: t('Ploegportaal bekijken'), sub: t('Zo ziet uw ploeg de app'), to: '/ploeg' },
  { id: 'klantportaal', label: t('Klantenpagina bekijken'), sub: t('Zo ziet uw klant zijn pagina'), to: '/portaal' },
  { id: 'planning', label: t('Planning en opvolging'), sub: t('Levertijd, loonkost, nazorg') },
  { id: 'taal', label: t('Taal'), sub: t('App en klanten') },
  { id: 'meldingen', label: t('Meldingen'), sub: t('Ochtendmelding en wat u krijgt') },
  { id: 'weergave', label: t('Weergave'), sub: t('Licht of donker') },
];

export function Instellingen() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const trade = tradeById(account.trade)!;
  const [saved, setSaved] = useState(false);
  const [params] = useSearchParams();
  const sec = params.get('sectie');
  const show = (k: string) => !sec || sec === k;
  const [devices, setDevices] = useState(!!sec && sec === 'toestellen');
  const flash = () => { setSaved(true); setTimeout(() => setSaved(false), 1400); };
  const plan = usePlan(), maxCrews = Math.max(1, crewLimit(plan)); // aantal ploegen volgens het pakket (proefperiode: onbeperkt)
  // prijzen gelden als nagekeken zodra de vakman de prijzen open had (startlijst)
  const prices = !sec || sec === 'prijzen';
  const set = (p: Partial<Account>) => { update(prices ? { ...p, pricesSetAt: account.pricesSetAt ?? Date.now() } : p); flash(); };
  useEffect(() => { if (prices && !account.pricesSetAt) update({ pricesSetAt: Date.now() }); }, [prices]); // eslint-disable-line react-hooks/exhaustive-deps
  const num = (k: 'hourly' | 'marginMaterial' | 'marginLabour' | 'deposit' | 'travel' | 'paymentDays') =>
    (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: +e.target.value });
  const txt = (k: 'name' | 'company' | 'vat' | 'street' | 'postcode' | 'city' | 'iban' | 'email' | 'phone' | 'service') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: e.target.value });

  return (
    <section className="panel settings">
      {sec ? <div><Link className="btn small" to="/account">{t('← Account')}</Link><h1 style={{ marginTop: 12 }}>{SECTIONS.find((x) => x.id === sec)?.label ?? t('Instellingen')}</h1></div> : <div>
        <div className="lbl">{t('Instellingen')}</div>
        <h1>{t('Bedrijf, prijzen en')}{' '}<em>{t('facturatie')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 640 }}>{t('Dit stelt u één keer in. Elke offerte rekent ermee: de prijs van uw leverancier plus uw percentages, en uw arbeidsprijzen. Uw leveranciers kiest u onder')}{' '}<Link to="/leveranciers">{t('Leveranciers')}</Link>.</p>
      </div>}

      {show('bedrijf') && <>
      <div className="lbl">{t('Uw bedrijf')}</div>
      <div className="grid2">
        <label className="field"><span>{t('Uw naam')}</span><input className="input" value={account.name} onChange={txt('name')} /></label>
        <label className="field"><span>{t('Bedrijfsnaam')}</span><input className="input" value={account.company} onChange={txt('company')} /></label>
        <div className="field"><span>{t('Uw logo')}</span>
          <div className="logo-pick">
            <div className="logo-prev">{account.logo ? <img src={account.logo} alt="" /> : <span className="logo">A<i>Y</i>B</span>}</div>
            <label className="btn small">{account.logo ? t('Ander logo') : t('Logo kiezen')}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) set({ logo: await shrinkLogo(f) }); }} /></label>
            {account.logo && <button className="btn small ghost" onClick={() => set({ logo: undefined })}>{t('Wissen')}</button>}
          </div>
          <small className="muted">{t('Staat op uw offertes en facturen, en draait tijdens het berekenen van de offerte.')}</small>
        </div>
        <label className="field"><span>{account.country === 'BE' ? t('Btw-nummer') : t('Btw- of KvK-nummer')}</span><input className="input" value={account.vat} onChange={txt('vat')} placeholder={account.country === 'BE' ? t('BE 0123.456.789') : t('NL123456789B01')} /></label>
        <label className="field"><span>{t('Straat en nummer')}</span><input className="input" value={account.street ?? ''} onChange={txt('street')} /></label>
        <div className="grid2" style={{ gridTemplateColumns: '120px 1fr' }}>
          <label className="field"><span>{t('Postcode')}</span><input className="input" value={account.postcode ?? ''} onChange={txt('postcode')} /></label>
          <label className="field"><span>{t('Gemeente')}</span><input className="input" value={account.city ?? ''} onChange={txt('city')} /></label>
        </div>
        <label className="field"><span>{t('E-mail')}</span><input className="input" type="email" value={account.email} onChange={txt('email')} /></label>
        <label className="field"><span>{t('Telefoon')}</span><input className="input" type="tel" value={account.phone} onChange={txt('phone')} /></label>
        <label className="field"><span>{t('Link voor reviews')}</span><input className="input" type="url" inputMode="url" value={account.reviewUrl ?? ''} onChange={(e) => set({ reviewUrl: e.target.value.trim() || undefined })} placeholder="https://g.page/r/..." />
          <small className="muted">{t('Bv. uw Google-reviewlink. Na betaling van de eindfactuur krijgt de klant een afrondingsmail met deze link, en ziet hij een knop op zijn pagina.')}</small></label>
      </div>

      </>}
      {show('taal') && <>
      <div className="lbl">{t('Taal van de app')}</div>
      <LangPicker />
      <p className="muted" style={{ margin: '-8px 0 0', fontSize: 13 }}>{t('Alle schermen, knoppen en de spraakherkenning bij het meten volgen deze taal. Uw ploeg kiest zelf de taal op zijn eigen toestel.')}</p>

      <div className="lbl">{t('Taal voor uw klanten')}</div>
      <div className="seg" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
        {(Object.keys(LANGS) as Lang[]).map((l) => <button key={l} className={(account.lang ?? uiLang()) === l ? 'on' : ''} onClick={() => set({ lang: l })}>{LANGS[l]}</button>)}
      </div>
      <p className="muted" style={{ margin: '-8px 0 0', fontSize: 13 }}>{t('Offertes, facturen, mails, sms en de klantenpagina komen in deze taal. Per klant kiest u een andere taal bovenaan de offerte, of de klant kiest zelf op zijn pagina. Uw eigen tekst hierboven en wat u zelf typt, vertaalt AYB niet.')}</p>

      </>}
      {show('meldingen') && <>
      <div className="lbl">{t('Ochtendmelding')}</div>
      <label className="row" style={{ gap: 10 }}><input type="checkbox" checked={account.morning !== false} onChange={(e) => set({ morning: e.target.checked })} />{t('Elke werkdag een melding met wat u die dag te wachten staat')}</label>
      {account.morning !== false && <div className="seg" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
        {[5, 6, 7, 8, 9, 10].map((h) => <button key={h} className={(account.morningHour ?? 7) === h ? 'on' : ''} onClick={() => set({ morningHour: h })}>{h}:00</button>)}
      </div>}
      <div className="lbl">{t('U krijgt ook een melding als')}</div>
      <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 14 }}>
        {['een klant de offerte of meerwerk tekent, of nee zegt', 'een klant iets wil aanpassen', 'een ploeg start, klaar is of iets meldt', 'een ploeg om 19 uur nog ingeklokt is', 'een factuur betaald is of net te laat is', 'AYB een herinnering stuurde (vanaf Pro)'].map((x) => <li key={x}>{t(x)}</li>)}
      </ul>
      </>}
      {show('weergave') && <ThemePicker />}
      {show('prijzen') && <>
      <div className="lbl">{t('Uw percentages')}</div>
      <p className="muted" style={{ margin: '-8px 0 0' }}>{t('De prijs voor de klant is de prijs van uw leverancier plus deze percentages. De klant ziet nooit uw leveranciers of percentages.')}</p>
      <div className="grid3">
        <label className="field"><span>{t('Marge op materiaal (%)')}</span><input className="input mono" type="number" value={account.marginMaterial} onChange={num('marginMaterial')} /></label>
        <label className="field"><span>{t('Opslag op arbeidsprijzen (%)')}</span><input className="input mono" type="number" value={account.marginLabour} onChange={num('marginLabour')} /></label>
        <label className="field"><span>{t('Vaste verplaatsing per werf (€)')}</span><input className="input mono" type="number" value={account.travel} onChange={num('travel')} /></label>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Voorbeeld: materiaal van {v} bij uw leverancier komt op de offerte als {v2}.', { v: euro(1000), v2: euro(1000 * (1 + account.marginMaterial / 100)) })}</p>

      <div className="lbl">{t('Uw arbeidsprijzen voor {v}', { v: trade.name.toLowerCase() })}</div>
      <div className="seg" style={{ justifySelf: 'start' }}>
        <button className={account.labourMode === 'stuk' ? 'on' : ''} onClick={() => set({ labourMode: 'stuk' })}>{t('Prijs per eenheid')}</button>
        <button className={account.labourMode === 'uur' ? 'on' : ''} onClick={() => set({ labourMode: 'uur' })}>{t('Uurloon')}</button>
      </div>
      <div>
        <div className="rate" style={{ borderTop: '1px solid var(--line)' }}><span>{t('Uurloon')}</span><input className="input mono" type="number" value={account.hourly} onChange={num('hourly')} /><span className="muted">{t('€ / uur')}</span></div>
        {account.labourMode === 'stuk' && account.rates.map((r, i) => (
          <div className="rate" key={r.id}>
            <span>{r.label}</span>
            <input className="input mono" type="number" value={r.price} onChange={(e) => set({ rates: account.rates.map((x, j) => (j === i ? { ...x, price: +e.target.value } : x)) })} />
            <span className="muted">€ / {r.unit}</span>
          </div>))}
      </div>

      </>}
      {show('facturatie') && <>
      <div className="lbl">{t('Facturatie')}</div>
      <p className="muted" style={{ margin: '-8px 0 0' }}>{t('Na de handtekening maakt AYB meteen de voorschotfactuur. Als de werf af is, maakt u met één tik de eindfactuur.')}</p>
      <div className="grid3">
        <label className="field"><span>{t('Voorschot bij handtekening (%)')}</span><input className="input mono" type="number" value={account.deposit} onChange={num('deposit')} /></label>
        <label className="field"><span>{t('Betaaltermijn (dagen)')}</span><input className="input mono" type="number" value={payDays(account)} onChange={num('paymentDays')} /></label>
      </div>
      {account.books
        ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Facturen en herinneringen vertrekken uit {name}. De herinneringen stelt u daar in.', { name: account.books.name })}</p>
        : <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Herinneringen voor late betalingen stelt u in onder')}{' '}<Link to="/betalingen">{t('Betalingen')}</Link>.</p>}
      <BooksCard />

      </>}
      {show('planning') && <>
      <div className="lbl">{t('Planning en opvolging')}</div>
      <div className="grid3">
        <label className="field"><span>{t('Levertijd: werkdagen na de handtekening')}</span><input className="input mono" type="number" min={0} value={account.leadDays ?? 10} onChange={(e) => set({ leadDays: +e.target.value })} /></label>
        <label className="field"><span>{t('Loonkost per uur (€, voor uren en winst)')}</span><input className="input mono" type="number" min={0} value={account.costHour ?? 42} onChange={(e) => set({ costHour: +e.target.value })} /></label>
        <label className="field"><span>{t('Nazorg: bellen na (maanden)')}</span><input className="input mono" type="number" min={1} value={account.aftercareMonths ?? 12} onChange={(e) => set({ aftercareMonths: +e.target.value })} /></label>
      </div>
      </>}
      {show('ploegen') && <>
      <div className="lbl">{t('Ploegen')}</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {crewsOf(account).map((c, i, all) => (
          <div key={c.id} className="crew-row">
            <input className="input" value={c.name} onChange={(e) => set({ crews: all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} aria-label={t('Naam van de ploeg')} />
            <label className="row" style={{ gap: 6, whiteSpace: 'nowrap' }}><input className="input mono" style={{ width: 64 }} type="number" min={1} max={99} inputMode="numeric" value={c.size ?? ''} placeholder={String(crewSize(c) || '')} onChange={(e) => set({ crews: all.map((x, j) => (j === i ? { ...x, size: +e.target.value || undefined } : x)) })} />{t('man')}</label>
            {all.length > 1 ? <button className="x" title={t('Verwijderen')} onClick={() => set({ crews: all.filter((_, j) => j !== i) })}>✕</button> : <span />}
            <input className="input crew-names" placeholder={t('Namen, bv. Tom, Yannick')} value={c.members} onChange={(e) => set({ crews: all.map((x, j) => (j === i ? { ...x, members: e.target.value } : x)) })} />
            {i >= maxCrews && <span className="note-warn crew-names" style={{ fontSize: 13 }}>{t('Deze ploeg valt buiten uw pakket: ze kan geen ploeglogin krijgen.')}</span>}
          </div>))}
        {crewsOf(account).length < maxCrews
          ? <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => { const all = crewsOf(account); set({ crews: [...all, { id: crypto.randomUUID(), name: t('Ploeg {v}', { v: all.length + 1 }), members: '' }] }); }}>{t('Ploeg toevoegen')}</button>
          : <p className="muted" style={{ margin: 0, fontSize: 13 }}>{maxCrews === 1 ? t('Uw pakket {p} heeft 1 ploeg. Meer ploegen kan met een groter pakket op de website.', { p: planById(plan)?.name ?? '' }) : t('Uw pakket {p} heeft tot {n} ploegen. Meer ploegen kan met een groter pakket op de website.', { p: planById(plan)?.name ?? '', n: maxCrews })}</p>}
      </div>

      {show('ploegen') && cloudOn && owner.get() && <CrewPins />}

      </>}
      {show('toestellen') && <>
      <div className="lbl">{t('Meettoestellen')}</div>
      {devices
        ? <DeviceStep trade={trade} value={account.deviceId} onChange={(id) => set({ deviceId: id })} />
        : <button className="btn" style={{ justifySelf: 'start' }} onClick={() => setDevices(true)}>{t('Toestellen kiezen en verbinden')}</button>}
      </>}
      {saved && <div className="toast">{t('Opgeslagen')}</div>}
    </section>
  );
}

/** Pincode per ploeg: daarmee meldt de ploeg zich aan in de app (met de bedrijfscode). */
function CrewPins() {
  const account = useStore((s) => s.account)!;
  const sess = owner.get()!;
  const [pins, setPins] = useState<Record<string, string>>({});
  const [has, setHas] = useState<string[] | null>(null);
  const [msg, setMsg] = useState('');
  const plan = usePlan(), max = crewLimit(plan);
  useEffect(() => { call<{ withPin: string[] }>('/crews', { token: sess.token }).then((r) => setHas(r.withPin), () => setHas([])); }, [sess.token]);
  const save = async () => {
    try { const r = await call<{ withPin: string[] }>('/crews', { method: 'PUT', body: { crews: Object.entries(pins).map(([id, pin]) => ({ id, pin })) }, token: sess.token }); setHas(r.withPin); setPins({}); setMsg(t('Pincodes bewaard.')); }
    catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Aanmelden voor de ploeg')}</div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Elke ploeg installeert de AYB-app, tikt op "Ik werk in een ploeg" en vult de bedrijfscode')}{' '}<b className="mono" style={{ color: 'var(--accent)' }}>{sess.code}</b>{' '}{t('en de pincode van de ploeg in. De ploeg ziet alleen haar eigen werven, zonder prijzen.')}</p>
      {max === 0 && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Ploeglogins zitten niet in uw pakket {p}. Ze horen bij Pro (1 ploeglogin) en Bedrijf (onbeperkt).', { p: planById(plan)?.name ?? '' })}</p>}
      {max > 0 && max < Infinity && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{(max === 1 ? t('Uw pakket {p} heeft 1 ploeglogin.', { p: planById(plan)?.name ?? '' }) : t('Uw pakket {p} heeft tot {n} ploeglogins.', { p: planById(plan)?.name ?? '', n: max }))}</p>}
      {max > 0 && crewsOf(account).filter((c, i, all) => has?.includes(c.id) || all.slice(0, i).filter((x) => !has?.includes(x.id)).length + (has?.length ?? 0) < max).map((c) => (
        <div key={c.id} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span style={{ minWidth: 120 }}>{c.name}</span>
          <input className="input mono" style={{ maxWidth: 140 }} inputMode="numeric" placeholder={has?.includes(c.id) ? t('•••• (ingesteld)') : t('Nieuwe pincode')} value={pins[c.id] ?? ''} onChange={(e) => setPins({ ...pins, [c.id]: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
          {has?.includes(c.id) && <span className="tag st-getekend">{t('Pincode ingesteld')}</span>}
        </div>))}
      {max > 0 && <div className="row" style={{ gap: 10 }}><button className="btn small primary" disabled={!Object.values(pins).some((p) => p.length >= 4)} onClick={save}>{t('Pincodes bewaren')}</button>{msg && <span className="muted">{msg}</span>}</div>}
    </div>
  );
}

/** Licht, donker of zoals het toestel. */
function ThemePicker() {
  const [th, setTh] = useState<Theme>(getTheme);
  const pick = (v: Theme) => { setTheme(v); setTh(v); };
  const opts: [Theme, string][] = [['auto', t('Automatisch')], ['licht', t('Licht')], ['donker', t('Donker')]];
  return <>
    <div className="lbl">{t('Weergave')}</div>
    <div className="seg" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
      {opts.map(([v, l]) => <button key={v} className={th === v ? 'on' : ''} onClick={() => pick(v)}>{l}</button>)}
    </div>
    <p className="muted" style={{ margin: '-8px 0 0', fontSize: 13 }}>{t("Automatisch volgt uw iPhone of iPad: overdag licht, 's avonds donker als u dat zo instelde. Licht leest beter buiten in de zon. Dit geldt alleen op dit toestel.")}</p>
  </>;
}

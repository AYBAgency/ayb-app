import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, euro, type Account } from '../store';
import { tradeById } from '../data/trades';
import { DeviceStep } from '../components/DeviceStep';
import { payDays } from '../lib/invoice';
import { crewsOf } from '../lib/planning';
import { LANGS, type Lang } from '../lib/i18n';

export function Instellingen() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const trade = tradeById(account.trade)!;
  const [saved, setSaved] = useState(false);
  const [devices, setDevices] = useState(false);
  const flash = () => { setSaved(true); setTimeout(() => setSaved(false), 1400); };
  const set = (p: Partial<Account>) => { update({ ...p, pricesSetAt: account.pricesSetAt ?? Date.now() }); flash(); };
  useEffect(() => { if (!account.pricesSetAt) update({ pricesSetAt: Date.now() }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const num = (k: 'hourly' | 'marginMaterial' | 'marginLabour' | 'deposit' | 'travel' | 'paymentDays') =>
    (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: +e.target.value });
  const txt = (k: 'company' | 'vat' | 'street' | 'postcode' | 'city' | 'iban' | 'email' | 'phone' | 'service') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: e.target.value });

  return (
    <section className="panel settings">
      <div>
        <div className="lbl">Instellingen</div>
        <h1>Bedrijf, prijzen en <em>facturatie</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 640 }}>Dit stelt u één keer in. Elke offerte rekent ermee: de prijs van uw leverancier plus uw percentages, en uw arbeidsprijzen. Uw leveranciers kiest u onder <Link to="/leveranciers">Leveranciers</Link>.</p>
      </div>

      <div className="lbl">Uw bedrijf</div>
      <div className="grid2">
        <label className="field"><span>Bedrijfsnaam</span><input className="input" value={account.company} onChange={txt('company')} /></label>
        <label className="field"><span>{account.country === 'BE' ? 'Btw-nummer' : 'Btw- of KvK-nummer'}</span><input className="input" value={account.vat} onChange={txt('vat')} placeholder={account.country === 'BE' ? 'BE 0123.456.789' : 'NL123456789B01'} /></label>
        <label className="field"><span>Straat en nummer</span><input className="input" value={account.street ?? ''} onChange={txt('street')} /></label>
        <div className="grid2" style={{ gridTemplateColumns: '120px 1fr' }}>
          <label className="field"><span>Postcode</span><input className="input" value={account.postcode ?? ''} onChange={txt('postcode')} /></label>
          <label className="field"><span>Gemeente</span><input className="input" value={account.city ?? ''} onChange={txt('city')} /></label>
        </div>
        <label className="field"><span>E-mail</span><input className="input" type="email" value={account.email} onChange={txt('email')} /></label>
        <label className="field"><span>Telefoon</span><input className="input" type="tel" value={account.phone} onChange={txt('phone')} /></label>
      </div>

      <div className="lbl">Leg uw dienst uit</div>
      <label className="field"><span>Deze tekst staat op elke offerte, zodat de klant weet wie u bent en wat u doet.</span>
        <textarea className="input" value={account.service} onChange={txt('service')} placeholder={trade.serviceExample} /></label>

      <div className="lbl">Taal voor uw klanten</div>
      <div className="seg" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
        {(Object.keys(LANGS) as Lang[]).map((l) => <button key={l} className={(account.lang ?? 'nl') === l ? 'on' : ''} onClick={() => set({ lang: l })}>{LANGS[l]}</button>)}
      </div>
      <p className="muted" style={{ margin: '-8px 0 0', fontSize: 13 }}>Offertes, facturen, mails, sms en de klantenpagina komen in deze taal. Per klant kiest u een andere taal bovenaan de offerte, of de klant kiest zelf op zijn pagina. Uw eigen tekst hierboven en wat u zelf typt, vertaalt AYB niet.</p>

      <div className="lbl">Uw percentages</div>
      <p className="muted" style={{ margin: '-8px 0 0' }}>De prijs voor de klant is de prijs van uw leverancier plus deze percentages. De klant ziet nooit uw leveranciers of percentages.</p>
      <div className="grid3">
        <label className="field"><span>Marge op materiaal (%)</span><input className="input mono" type="number" value={account.marginMaterial} onChange={num('marginMaterial')} /></label>
        <label className="field"><span>Opslag op arbeidsprijzen (%)</span><input className="input mono" type="number" value={account.marginLabour} onChange={num('marginLabour')} /></label>
        <label className="field"><span>Vaste verplaatsing per werf (€)</span><input className="input mono" type="number" value={account.travel} onChange={num('travel')} /></label>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Voorbeeld: materiaal van {euro(1000)} bij uw leverancier komt op de offerte als {euro(1000 * (1 + account.marginMaterial / 100))}.</p>

      <div className="lbl">Uw arbeidsprijzen voor {trade.name.toLowerCase()}</div>
      <div className="seg" style={{ justifySelf: 'start' }}>
        <button className={account.labourMode === 'stuk' ? 'on' : ''} onClick={() => set({ labourMode: 'stuk' })}>Prijs per eenheid</button>
        <button className={account.labourMode === 'uur' ? 'on' : ''} onClick={() => set({ labourMode: 'uur' })}>Uurloon</button>
      </div>
      <div>
        <div className="rate" style={{ borderTop: '1px solid var(--line)' }}><span>Uurloon</span><input className="input mono" type="number" value={account.hourly} onChange={num('hourly')} /><span className="muted">€ / uur</span></div>
        {account.labourMode === 'stuk' && account.rates.map((r, i) => (
          <div className="rate" key={r.id}>
            <span>{r.label}</span>
            <input className="input mono" type="number" value={r.price} onChange={(e) => set({ rates: account.rates.map((x, j) => (j === i ? { ...x, price: +e.target.value } : x)) })} />
            <span className="muted">€ / {r.unit}</span>
          </div>))}
      </div>

      <div className="lbl">Facturatie</div>
      <p className="muted" style={{ margin: '-8px 0 0' }}>Na de handtekening maakt AYB meteen de voorschotfactuur. Als de werf af is, maakt u met één tik de eindfactuur.</p>
      <div className="grid3">
        <label className="field"><span>Voorschot bij handtekening (%)</span><input className="input mono" type="number" value={account.deposit} onChange={num('deposit')} /></label>
        <label className="field"><span>Betaaltermijn (dagen)</span><input className="input mono" type="number" value={payDays(account)} onChange={num('paymentDays')} /></label>
        <label className="field"><span>Rekeningnummer (IBAN)</span><input className="input mono" value={account.iban ?? ''} onChange={txt('iban')} placeholder={account.country === 'BE' ? 'BE00 0000 0000 0000' : 'NL00 BANK 0000 0000 00'} /></label>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Herinneringen voor late betalingen stelt u in onder <Link to="/betalingen">Betalingen</Link>. Koppelen met uw boekhoudprogramma (Teamleader, Exact, Yuki, Octopus) volgt later.</p>

      <div className="lbl">Planning en opvolging</div>
      <div className="grid3">
        <label className="field"><span>Levertijd: werkdagen na de handtekening</span><input className="input mono" type="number" min={0} value={account.leadDays ?? 10} onChange={(e) => set({ leadDays: +e.target.value })} /></label>
        <label className="field"><span>Loonkost per uur (€, voor uren en winst)</span><input className="input mono" type="number" min={0} value={account.costHour ?? 42} onChange={(e) => set({ costHour: +e.target.value })} /></label>
        <label className="field"><span>Nazorg: bellen na (maanden)</span><input className="input mono" type="number" min={1} value={account.aftercareMonths ?? 12} onChange={(e) => set({ aftercareMonths: +e.target.value })} /></label>
      </div>
      <div className="lbl">Ploegen</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {crewsOf(account).map((c, i, all) => (
          <div key={c.id} className="row" style={{ gap: 8 }}>
            <input className="input" style={{ maxWidth: 160 }} value={c.name} onChange={(e) => set({ crews: all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <input className="input" placeholder="Wie zit in deze ploeg?" value={c.members} onChange={(e) => set({ crews: all.map((x, j) => (j === i ? { ...x, members: e.target.value } : x)) })} />
            {all.length > 1 && <button className="x" title="Verwijderen" onClick={() => set({ crews: all.filter((_, j) => j !== i) })}>✕</button>}
          </div>))}
        <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => { const all = crewsOf(account); set({ crews: [...all, { id: crypto.randomUUID(), name: `Ploeg ${all.length + 1}`, members: '' }] }); }}>Ploeg toevoegen</button>
      </div>

      <div className="lbl">Meettoestellen</div>
      {devices
        ? <DeviceStep trade={trade} value={account.deviceId} onChange={(id) => set({ deviceId: id })} />
        : <button className="btn" style={{ justifySelf: 'start' }} onClick={() => setDevices(true)}>Toestellen kiezen en verbinden</button>}
      {saved && <div className="toast">Opgeslagen</div>}
    </section>
  );
}

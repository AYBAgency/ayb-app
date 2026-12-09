import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, type Country } from '../store';
import { suggestAddress, split, type AddressHit } from '../lib/address';
import { tradeById } from '../data/trades';
import { deviceById } from '../devices/registry';
import { t, uiLocale } from '../lib/ui';
import { usePlan, Lock } from '../components/Gate';
import { customerLimit, customersLeft, planById } from '../lib/plans';

export function NieuweKlus() {
  const account = useStore((s) => s.account)!;
  const addCustomer = useStore((s) => s.addCustomer);
  const [country, setCountry] = useState<Country>(account.country);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [picked, setPicked] = useState<AddressHit | null>(null);
  const nav = useNavigate();
  const ctrl = useRef<AbortController | null>(null);
  const trade = tradeById(account.trade)!;
  const plan = usePlan();
  const left = customersLeft(plan, useStore((s) => s.customers).map((c) => c.createdAt));
  const device = deviceById(account.deviceId);

  useEffect(() => {
    if (picked && picked.label === q) return;
    const id = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setHits(await suggestAddress(q, country, ctrl.current.signal));
    }, 250);
    return () => clearTimeout(id);
  }, [q, country, picked]);

  const choose = (h: AddressHit) => { setPicked(h); setQ(h.label); setHits([]); };
  const go = () => {
    const a = picked ?? split(q);
    const c = addCustomer({ name: name.trim() || 'Nieuwe klant', address: a.street, postcode: a.postcode, city: a.city, country, ...(phone.trim() ? { phone: phone.trim() } : {}), ...(email.trim() ? { email: email.trim() } : {}) });
    nav(`/klant/${c.id}`);
  };

  if (left === 0) {
    const d = new Date(), next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return (
      <section className="card locked">
        <div className="locked-ic"><Lock /></div>
        <h2 style={{ margin: 0 }}>{t('Nieuwe klanten deze maand')}</h2>
        <p className="muted" style={{ margin: 0 }}>{t('U maakte deze maand al {n} nieuwe klanten. Dat is het maximum van uw pakket {p}.', { n: customerLimit(plan), p: planById(plan)?.name ?? '' })}</p>
        <p className="muted" style={{ margin: 0 }}>{t('Vanaf {d} kunt u weer nieuwe klanten maken. Onbeperkt nieuwe klanten zit in Pro en Bedrijf.', { d: next.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long' }) })}</p>
      </section>
    );
  }
  return (
    <>
      {left !== Infinity && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Nog {n} van {max} nieuwe klanten deze maand in uw pakket {p}.', { n: left, max: customerLimit(plan), p: planById(plan)?.name ?? '' })}</p>}
      <section className="hero">
        <div style={{ position: 'relative', display: 'grid', gap: 22 }}>
          <div>
            <div className="eyebrow">{t('Nieuwe klus')}</div>
            <h1 style={{ maxWidth: 640 }}>{t('Waar gaan we')}{' '}<em>{t('meten?')}</em></h1>
          </div>
          <div className="seg" style={{ justifySelf: 'start' }}>
            {(['BE', 'NL'] as Country[]).map((c) => (
              <button key={c} className={country === c ? 'on' : ''} onClick={() => { setCountry(c); setHits([]); }}>{c === 'BE' ? t('België') : t('Nederland')}</button>
            ))}
          </div>
          <div className="addr">
            <input className="input" value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }}
              placeholder={country === 'BE' ? t('Straat en nummer, gemeente') : t('Straat en huisnummer, plaats')} autoFocus />
            <button className="btn primary" disabled={q.trim().length < 5} onClick={go}>{t('Start')}</button>
            {hits.length > 0 && (
              <div className="sugg">{hits.map((h) => <button key={h.label} onClick={() => choose(h)}>{h.label}</button>)}</div>
            )}
          </div>
          {/* klantprofiel: naam, telefoon en e-mail meteen bij het begin */}
          <div className="new-profile">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Naam van de klant')} autoComplete="off" />
            <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('Telefoon')} autoComplete="off" />
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('E-mail')} autoComplete="off" />
          </div>
          <span className="muted" style={{ fontSize: 13 }}>{t('{v}{v2}Meettoestel: {v3}.', { v: trade.module === '3d-dak' ? t('Na het adres zoekt AYB de luchtfoto en de hoogtedata van het dak op.') : t('Na het adres ziet u de luchtfoto en kiest u hoe u meet.'), v2: ' ', v3: device?.model ?? t('niet gekozen') })}</span>
        </div>
      </section>


    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, type Country } from '../store';
import { suggestAddress, split, type AddressHit } from '../lib/address';
import { tradeById } from '../data/trades';
import { deviceById } from '../devices/registry';
import { t } from '../lib/ui';

export function NieuweKlus() {
  const account = useStore((s) => s.account)!;
  const addCustomer = useStore((s) => s.addCustomer);
  const [country, setCountry] = useState<Country>(account.country);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<AddressHit | null>(null);
  const nav = useNavigate();
  const ctrl = useRef<AbortController | null>(null);
  const trade = tradeById(account.trade)!;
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
    const c = addCustomer({ name: name.trim() || 'Nieuwe klant', address: a.street, postcode: a.postcode, city: a.city, country });
    nav(`/klant/${c.id}`);
  };

  return (
    <>
      <section className="hero">
        <div className="globe" />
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
          <input className="input" style={{ maxWidth: 340 }} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Naam klant (mag ook later)')} />
          <span className="muted" style={{ fontSize: 13 }}>{t('{v}{v2}Meettoestel: {v3}.', { v: trade.module === '3d-dak' ? t('Na het adres zoekt AYB de luchtfoto en de hoogtedata van het dak op.') : t('Na het adres ziet u de luchtfoto en kiest u hoe u meet.'), v2: ' ', v3: device?.model ?? t('niet gekozen') })}</span>
        </div>
      </section>


    </>
  );
}

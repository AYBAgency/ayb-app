import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { fmtDate } from '../lib/stats';
import { t } from '../lib/ui';

const LABEL: Record<string, string> = { nieuw: t('Nieuw'), gemeten: t('Opgemeten'), offerte: t('Offerte'), getekend: t('Getekend') };

export function Klanten() {
  const customers = useStore((s) => s.customers);
  const [q, setQ] = useState('');
  const list = customers.filter((c) => `${c.name} ${c.address} ${c.city}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.createdAt - a.createdAt);
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="lbl">{t('Klanten')}</div>
          <h1>{t('Uw')}{' '}<em>{t('klanten')}</em></h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>{t('{length} klanten. Zoek op naam of adres.', { length: customers.length })}</p>
        </div>
        <Link to="/nieuw" className="btn primary arrow">{t('Nieuwe klus')}</Link>
      </div>
      <input className="input" style={{ maxWidth: 420 }} placeholder={t('Zoek op naam of adres')} value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length === 0
        ? <div className="empty">{customers.length ? t('Geen klant gevonden.') : t('Nog geen klanten. Tik op Nieuwe klus en vul het adres in.')}</div>
        : <div className="rl">{list.map((c) => (
            <Link key={c.id} to={`/klant/${c.id}`} className="rr">
              <div><b>{c.name}</b><small>{c.country === 'BE' ? t('België') : t('Nederland')}</small></div>
              <div className="hm">{c.address}<small>{c.postcode} {c.city}</small></div>
              <div className="hm">{fmtDate(c.createdAt)}</div>
              <div className="num">{c.quote ? t('OF-{nr}', { nr: c.quote.nr }) : ''}</div>
              <span className={`tag st-${c.status === 'getekend' ? 'getekend' : c.status === 'offerte' ? 'open' : 'concept'}`}>{LABEL[c.status]}</span>
            </Link>))}</div>}
    </section>
  );
}

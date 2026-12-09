import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { DEVICES, KIND_LABEL } from '../devices/registry';
import { geocode, aerialUrl, aerialSource } from '../lib/geo';
import { loadSite } from '../lib/site';
import { t as tx } from '../lib/ui';
import { RidgeQuestion, RoofSketchView, useAutoFaces, useRoofSketch } from '../components/RoofSketch';
import { Globe } from '../components/Globe';

type Phase = 'zoeken' | 'inzoomen' | 'klaar' | 'niet-gevonden' | 'geen-net';
const WIDE = 600; // m op de grond
const CLOSE = 80;

export function Werf() {
  const { id } = useParams();
  const account = useStore((s) => s.account)!;
  const customer = useStore((s) => s.customers.find((c) => c.id === id));
  const updateCustomer = useStore((s) => s.updateCustomer);
  const trade = tradeById(account.trade)!;
  const [phase, setPhase] = useState<Phase>('zoeken');
  const [loaded, setLoaded] = useState({ wide: false, close: false });
  // eerst de draaiende aardbol die naar het adres vliegt, dan de luchtfoto (tik om over te slaan)
  const [globeDone, setGlobeDone] = useState(false);
  const [area, setArea] = useState<'binnen' | 'buiten' | 'tuin'>(trade.id === 'tuin' ? 'tuin' : 'binnen');
  const [method, setMethod] = useState(account.deviceId);
  const nav = useNavigate();
  const sk = useRoofSketch(customer ?? ({} as never));
  useAutoFaces(customer ?? ({} as never), sk);

  const lat = customer?.lat;
  const lon = customer?.lon;
  const pos = useMemo(() => (lat != null && lon != null ? { lat, lon } : null), [lat, lon]);

  useEffect(() => {
    if (!customer || pos) return;
    let stop = false;
    geocode(`${customer.address}, ${customer.postcode} ${customer.city}`, customer.country).then((p) => {
      if (stop) return;
      if (p) updateCustomer(customer.id, p); else setPhase('niet-gevonden');
    }, () => { if (!stop) setPhase('geen-net'); });
    return () => { stop = true; };
  }, [customer, pos, updateCustomer]);

  // het echte huis en de straat alvast ophalen en op de tablet bewaren: aan tafel werkt de 3D dan ook zonder internet
  const country = customer?.country, postcode = customer?.postcode;
  useEffect(() => { if (pos && country) void loadSite(pos.lat, pos.lon, country, postcode); }, [pos, country, postcode]);


  useEffect(() => {
    if (!pos || !loaded.wide || !globeDone) return;
    setPhase((p) => (p === 'zoeken' ? 'inzoomen' : p));
    const t = setTimeout(() => setPhase('klaar'), 1900);
    return () => clearTimeout(t);
  }, [pos, loaded.wide, globeDone]);
  const failed = phase === 'niet-gevonden' || phase === 'geen-net';

  if (!customer) return <div className="empty">{tx('Klant niet gevonden.')}{' '}<Link to="/klanten">{tx('Terug naar klanten')}</Link></div>;

  const methods = [
    ...(trade.module === '3d-dak' ? [{ id: 'online-3d', label: tx('Online 3D-data'), sub: tx('Dak uit de officiële hoogtekaart, zonder ladder'), tag: 'Binnenkort', off: true }] : []),
    ...DEVICES.filter((d) => trade.devices.includes(d.kind)).map((d) => ({
      id: d.id,
      label: d.brand !== 'AYB' ? `${d.brand} ${d.model}` : d.model,
      sub: `${KIND_LABEL[d.kind]} · ${d.accuracy}`,
      tag: d.status === 'binnenkort' ? 'Binnenkort' : d.status === 'simulatie' ? 'Test' : 'Klaar',
      off: d.status === 'binnenkort',
    })),
  ];

  const zoom = phase === 'inzoomen' || phase === 'klaar' ? WIDE / CLOSE : 1;

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">{customer.name}</div>
          <h1>{customer.address}</h1>
          <span className="muted">{customer.postcode} {customer.city} · {customer.country === 'BE' ? tx('België') : tx('Nederland')}</span>
        </div>
        <Link className="btn small" to="/klanten">{tx('Alle klanten')}</Link>
      </div>

      <div className="werf">
        <div className="aerial">
          {pos && (
            <>
              <img className="wide" src={aerialUrl(pos, customer.country, WIDE, 768, customer.postcode)} alt="" onLoad={() => setLoaded((l) => ({ ...l, wide: true }))}
                onError={() => setPhase('geen-net')} style={{ transform: `scale(${zoom})`, opacity: phase === 'klaar' && loaded.close ? 0 : 1 }} />
              <img className="close" src={aerialUrl(pos, customer.country, CLOSE, 1024, customer.postcode)} alt={tx('Luchtfoto')}
                onLoad={() => setLoaded((l) => ({ ...l, close: true }))} style={{ opacity: phase === 'klaar' && loaded.close ? 1 : 0 }} />
            </>
          )}
          {!failed && (
            <div className={'globe-stage' + (globeDone ? ' gone' : '')} onClick={() => pos && setGlobeDone(true)}>
              <Globe target={pos} onDone={() => setGlobeDone(true)} />
            </div>
          )}
          {globeDone && pos && !loaded.wide && !failed && (
            <div className="aerial-msg"><div className="globe-mini" /><span>{tx('Luchtfoto laden…')}</span></div>
          )}
          {phase === 'niet-gevonden' && (
            <div className="aerial-msg"><span>{tx('Geen luchtfoto gevonden voor dit adres.')}</span>
              <span className="muted" style={{ fontSize: 13 }}>{tx('Voorlopig werkt dit voor Vlaanderen en Nederland. Wallonië en Brussel volgen. U kan wel gewoon meten.')}</span></div>
          )}
          {phase === 'geen-net' && (
            <div className="aerial-msg">{import.meta.env.VITE_DEMO
              ? <><span>{tx('In deze preview kan de luchtfoto niet laden.')}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{tx('De preview mag geen kaartdiensten van buitenaf bereiken. In de app op de tablet en op de website verschijnt hier de echte luchtfoto. U kan wel gewoon verder met meten.')}</span></>
              : <><span>{tx('De luchtfoto kan nu niet laden.')}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{tx('Geen verbinding met de kaartdienst. Kijk uw internet na; u kan wel gewoon meten.')}</span></>}</div>
          )}
          {/* ingezoomd op het huis van de klant: scherpe luchtfoto, omgeving gedimd, omtrek in goud */}
          {phase === 'klaar' && sk && <RoofSketchView sketch={sk.sketch} photo={sk.photo} north />}
          {phase === 'klaar' && (
            <>
              {!sk && <div className="pin" />}
              <div className="north">N</div>
              {!sk && <div className="scale"><i style={{ width: `${(10 / CLOSE) * 100}cqw` }} /><span>10 m</span></div>}
              <div className="credit">{aerialSource(customer.country, pos, customer.postcode)}</div>
            </>
          )}
        </div>

        <div className="werf-panel">
          {trade.module === '3d-dak' && phase === 'klaar' && sk && <RidgeQuestion customer={customer} sketch={sk.sketch} />}
          {trade.module === 'plattegrond' && (
            <div className="field"><span>{tx('Wat meet u?')}</span>
              <div className="seg">{(['binnen', 'buiten', 'tuin'] as const).map((a) => (
                <button key={a} className={area === a ? 'on' : ''} onClick={() => setArea(a)}>{a[0].toUpperCase() + a.slice(1)}</button>))}
              </div></div>
          )}
          <div className="field"><span>{tx('Hoe meet u {v}?', { v: trade.module === '3d-dak' ? tx('het dak') : tx('deze ruimte') })}</span>
            {/* uitklaplijst: alle toestellen in één keuzevak, met uitleg van het gekozen toestel eronder */}
            <select className="input dev-select" value={method} onChange={(e) => setMethod(e.target.value)} aria-label={tx('Meettoestel')}>
              {methods.map((m) => <option key={m.id} value={m.id} disabled={m.off}>{m.label}{m.off ? ` (${tx('binnenkort')})` : ''}</option>)}
            </select>
            {(() => { const m = methods.find((x) => x.id === method); return m && (
              <div className="dev-sel"><span className="muted">{m.sub}</span><span className={'tag' + (m.tag === 'Test' ? ' gold' : m.tag === 'Klaar' ? ' ok' : '')}>{tx(m.tag)}</span></div>); })()}
          </div>
          <button className="btn primary" onClick={() => { if (method !== account.deviceId && !methods.find((m) => m.id === method)?.off) useStore.getState().updateAccount({ deviceId: method }); nav(`/klant/${customer.id}/meten?waar=${area}`); }}>
            {customer.survey ? tx('Verder meten') : tx('Begin met meten')}
          </button>
        </div>
      </div>
    </>
  );
}

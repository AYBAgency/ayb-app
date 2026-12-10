import { useEffect, useState } from 'react';
import { useStore, type Account, type Crew, type Customer } from '../store';
import type { Ev } from '../sync/events';
import { crewSize, crewsOf, jobDays, midnight, DAY } from '../lib/planning';
import { classify, fmtHM, newId, REPORT_LABEL, shiftMinutes, type Shift } from '../lib/werf';
import { MicButton } from '../components/MicButton';
import { WeatherCard, useWeather } from '../components/WeatherCard';
import { crewAlerts, scheduleCrewAlerts } from '../lib/crewAlerts';
import { ViewAs } from '../components/ViewAs';
import { CrewOwnerBar } from '../components/OwnerBar';
import { pauseMinutes } from '../lib/weekReport';
import { fmtM } from '../lib/survey';
import { t as tx, uiLocale } from '../lib/ui';

/** Lichte versie voor de ploeg: werf van vandaag, in- en uitklokken, pauzes en meldingen. Geen prijzen. */
/** In de app van de vakman ("Bekijk als: Ploeg"). */
export function Ploeg() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const apply = useStore((s) => s.apply);
  return <PloegView account={account} customers={customers} send={apply} />;
}

/** Wat de ploeg ziet. Met een eigen login (remote) ligt de ploeg vast en gaat alles naar de server. */
export function PloegView({ account, customers, send, crewFixed, onLogout }: { account: Account; customers: Customer[]; send: (ev: Ev) => void; crewFixed?: string; onLogout?: () => void }) {
  const crews = crewsOf(account);
  const [crewId, setCrew] = useState(() => { if (crewFixed) return crewFixed; try { return localStorage.getItem('ayb-ploeg') ?? crews[0].id; } catch { return crews[0].id; } });
  const crew = crews.find((c) => c.id === crewId) ?? crews[0];
  const pickCrew = (id: string) => { setCrew(id); try { localStorage.setItem('ayb-ploeg', id); } catch { /* */ } };
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(id); }, []);
  const today = midnight(Date.now());

  const mine = customers.filter((c) => c.job && !c.job.doneAt && c.job.crewId === crew.id).sort((a, b) => a.job!.start - b.job!.start);
  const open = customers.find((c) => (c.shifts ?? []).some((s) => s.crewId === crew.id && !s.out));
  const site = open ?? mine.find((c) => jobDays(c.job!).includes(today)) ?? mine[0];
  const shift = site?.shifts?.find((s) => s.crewId === crew.id && !s.out);
  const paused = !!shift?.pauses.some((p) => !p.end);

  /** De vakman kijkt mee (geen eigen ploeglogin): alleen bekijken. Uitzondering: klokken voor de ploeg als ze het vergeten. */
  const view = !crewFixed;
  const setShift = (c: Customer, s: Shift) => send({ t: 'shift', cid: c.id, shift: s });
  const act = {
    in: () => site && !shift && setShift(site, { id: newId(), crewId: crew.id, in: Date.now(), pauses: [], ...(view ? { byOwner: true } : {}) }),
    pause: () => site && shift && !paused && setShift(site, { ...shift, pauses: [...shift.pauses, { start: Date.now() }] }),
    resume: () => site && shift && paused && setShift(site, { ...shift, pauses: shift.pauses.map((p) => (p.end ? p : { ...p, end: Date.now() })) }),
    out: () => site && shift && setShift(site, { ...shift, out: Date.now(), pauses: shift.pauses.map((p) => (p.end ? p : { ...p, end: Date.now() })) }),
  };
  const report = (text: string) => { if (view || !site || !text.trim()) return; send({ t: 'report', cid: site.id, report: { id: newId(), at: Date.now(), crewId: crew.id, kind: classify(text), text: text.trim() } }); };

  /** Ingesproken tekst: eerst kijken of het een opdracht is, anders is het een melding. */
  const said = (raw: string) => {
    const t = raw.toLowerCase().trim();
    if (/^(stop|einde) (de )?pauze|pauze (stop|voorbij|gedaan)|verder werken/.test(t)) return act.resume(), 'Pauze gestopt';
    if (/^pauze/.test(t)) return act.pause(), 'Pauze gestart';
    if (/^uitklokken|^ik stop|^klaar voor vandaag/.test(t)) return act.out(), tx('Uitgeklokt');
    if (/^inklokken|^ik begin|^start/.test(t)) return act.in(), tx('Ingeklokt');
    report(raw); return tx('Gemeld als {v}', { v: REPORT_LABEL[classify(raw)].toLowerCase() });
  };

  // uren deze week
  const mon = today - ((new Date(today).getDay() + 6) % 7) * DAY;
  const week = [0, 1, 2, 3, 4, 5].map((i) => mon + i * DAY).map((d) => ({ d, min: customers.flatMap((c) => c.shifts ?? []).filter((s) => s.crewId === crew.id && midnight(s.in) === d).reduce((a, s) => a + shiftMinutes(s), 0) }));
  const todayMin = week.find((x) => x.d === today)?.min ?? 0;
  const todayShifts = customers.flatMap((c) => c.shifts ?? []).filter((s) => s.crewId === crew.id && midnight(s.in) === today).sort((a, b) => a.in - b.in);
  const todayPause = todayShifts.reduce((a, s) => a + pauseMinutes(s), 0);
  const hm = (t: number) => new Date(t).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });

  // weermeldingen voor deze ploeg, per vak; op de telefoon van de ploeg ingepland als melding
  const { w } = useWeather(site?.lat, site?.lon);
  const place = site ? `${site.address}, ${site.city}` : '';
  const alerts = w && site ? crewAlerts(w, account.trade, place) : [];
  const alertKey = alerts.map((a) => `${a.id}@${a.at}`).join(',');
  useEffect(() => { if (crewFixed && w) scheduleCrewAlerts(alerts); }, [alertKey, crewFixed]); // eslint-disable-line react-hooks/exhaustive-deps

  const myReports = site ? (site.reports ?? []).filter((r) => r.crewId === crew.id && midnight(r.at) === today) : [];

  return (
    <div className="portal">
      <header className="portal-top">
        <div className="brand">A Y B <small>{tx('Ploeg')}</small></div>
        {onLogout ? <button className="btn small" onClick={onLogout}>{tx('Afmelden')}</button> : <ViewAs />}
      </header>
      <main className="portal-main">
        {!crewFixed && <CrewOwnerBar part="kies" crewId={crew.id} onCrew={pickCrew} />}
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="lbl">{new Date().toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
            <h1>{tx('Goeiedag,')}{' '}<em>{crew.name}</em></h1>
            <CrewPeople crew={crew} edit={!!crewFixed} onSave={(members, size) => send({ t: 'crew', cid: '', crewId: crew.id, members, size })} />
          </div>
        </div>

        {!site ? <div className="empty">{tx('Geen werf gepland voor {name}. De planning komt van {name2}.', { name: crew.name, name2: account.name })}</div> : <>
          <div className="card site">
            <div className="lbl">{site.job && jobDays(site.job).includes(today) ? tx('Werf van vandaag') : tx('Volgende werf · {v}', { v: new Date(site.job?.start ?? Date.now()).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) })}</div>
            <h2 style={{ margin: '4px 0' }}>{site.address}, {site.city}</h2>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <a className="btn small" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${site.address}, ${site.postcode} ${site.city}`)}`} target="_blank" rel="noreferrer">{tx('Route')}</a>
              {site.phone && <a className="btn small" href={`tel:${site.phone}`}>{tx('Klant bellen ({name})', { name: site.name })}</a>}
              {account.phone && <a className="btn small" href={`tel:${account.phone}`}>{tx('{name} bellen', { name: account.name })}</a>}
            </div>
            <div className="lbl" style={{ marginTop: 14 }}>{tx('Wat moet er gebeuren')}</div>
            <ul className="todo">{(site.quote?.lines ?? []).filter((l) => l.id !== 'verplaatsing').map((l) => (
              <li key={l.id}><b>{l.label}</b><span className="muted">{l.group} · {l.unit === 'forfait' ? tx('forfait') : `${l.unit === 'stuk' ? l.qty : fmtM(l.qty)} ${l.unit}`}</span></li>))}</ul>
          </div>

          <div className={'clock ' + (!shift ? 'st-uit' : paused ? 'st-pauze' : 'st-in')}>
            <div className="clock-state"><i />{!shift ? tx('Niet ingeklokt') : paused
              ? tx('Pauze sinds {v}', { v: hm(shift.pauses.find((p) => !p.end)!.start) })
              : tx('Ingeklokt sinds {v}', { v: hm(shift.in) })}</div>
            <div className="clock-sum">
              <div><span>{tx('Gewerkt vandaag')}</span><b>{fmtHM(todayMin)}</b><small>{tx('na aftrek van pauzes')}</small></div>
              <div><span>{tx('Pauzes')}</span><b>{fmtHM(todayPause)}</b><small>{todayShifts.reduce((a, s) => a + s.pauses.length, 0)} {tx('keer')}</small></div>
            </div>
            {todayShifts.length > 0 && <ol className="clock-log">{todayShifts.flatMap((s) => [
              <li key={s.id + 'in'}><b>{hm(s.in)}</b>{tx('Ingeklokt')}{s.byOwner && <span className="muted">{' '}({tx('door {n}', { n: account.name })})</span>}</li>,
              ...s.pauses.map((p, k) => <li key={s.id + 'p' + k} className="p"><b>{hm(p.start)}{p.end ? `–${hm(p.end)}` : ''}</b>{tx('Pauze')}{' '}<span className="muted">({fmtHM(Math.round(((p.end ?? Date.now()) - p.start) / 60000))}{p.end ? '' : `, ${tx('loopt nog')}`})</span></li>),
              ...(s.out ? [<li key={s.id + 'out'}><b>{hm(s.out)}</b>{tx('Uitgeklokt')}</li>] : []),
            ])}</ol>}
            {view && <div className="view-note">{tx('Vergeet de ploeg te klokken? Dan kunt u hier voor hen in- en uitklokken. Verder kunt u hier niets aanpassen.')}</div>}
            <div className="clock-btns">
              {!shift && <button className="btn primary big" onClick={act.in}>{tx('Inklokken')}</button>}
              {shift && !paused && <button className="btn big" onClick={act.pause}>{tx('Pauze')}</button>}
              {shift && paused && <button className="btn primary big" onClick={act.resume}>{tx('Stop pauze')}</button>}
              {shift && <button className="btn big" onClick={act.out}>{tx('Uitklokken')}</button>}
            </div>
          </div>

          {!view && <Speak onText={said} />}

          {myReports.length > 0 && <div className="rl">{myReports.map((r) => (
            <div key={r.id} className="rr rep"><span className={`tag rk-${r.kind}`}>{REPORT_LABEL[r.kind]}</span><div>“{r.text}”<small>{new Date(r.at).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })}{r.doneAt ? tx(' · gezien door ') + account.name : ''}</small></div><span /></div>))}</div>}

          {alerts.length > 0 && <div className="card alerts">
            <div className="lbl" style={{ margin: 0 }}>{tx('Meldingen voor de ploeg')}</div>
            {alerts.map((a) => <div key={a.id} className={'alert al-' + a.kind}><b>{a.title}</b><span>{a.body}</span></div>)}
            {crewFixed && <small className="muted">{tx('U krijgt deze meldingen ook op uw telefoon, een halfuur op voorhand.')}</small>}
          </div>}

          <WeatherCard lat={site.lat} lon={site.lon} place={`${site.address}, ${site.city}`} roof={account.trade === 'dak'} />
        </>}

        <div>
          <div className="lbl">{tx('Uw uren deze week')}</div>
          <div className="wk-hours">{week.map((x) => (
            <div key={x.d} className={x.d === today ? 'on' : ''}><span>{new Date(x.d).toLocaleDateString(uiLocale(), { weekday: 'short' })}</span><b>{x.min ? fmtHM(x.min) : '–'}</b></div>))}
            <div className="tot"><span>{tx('Totaal')}</span><b>{fmtHM(week.reduce((a, x) => a + x.min, 0))}</b></div></div>
        </div>

        {!crewFixed && <CrewOwnerBar part="code" crewId={crew.id} onCrew={pickCrew} />}
      </main>
    </div>
  );
}

/** Wie zit in de ploeg en hoeveel man. De ploeg past het zelf aan; de vakman doet het bij Instellingen › Ploegen. */
function CrewPeople({ crew, edit, onSave }: { crew: Crew; edit: boolean; onSave: (members: string, size?: number) => void }) {
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState(crew.members);
  const [size, setSize] = useState(crew.size ? String(crew.size) : '');
  const n = crewSize(crew);
  if (open) return (
    <div className="crew-edit">
      <input className="input" autoFocus value={names} onChange={(e) => setNames(e.target.value)} placeholder={tx('Namen, bv. Tom, Yannick')} />
      <label className="row" style={{ gap: 6 }}><input className="input mono" style={{ width: 70 }} type="number" min={1} max={99} inputMode="numeric" value={size} onChange={(e) => setSize(e.target.value)} />{tx('man')}</label>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn small primary" onClick={() => { onSave(names.trim(), +size || undefined); setOpen(false); }}>{tx('Bewaren')}</button>
        <button className="btn small" onClick={() => setOpen(false)}>{tx('Annuleren')}</button>
      </div>
    </div>
  );
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <span className="muted">{n ? `${n} ${tx('man')}${crew.members ? ` · ${crew.members}` : ''}` : tx('Nog niet ingevuld wie in de ploeg zit.')}</span>
      {edit && <button className="btn small ghost" onClick={() => { setNames(crew.members); setSize(crew.size ? String(crew.size) : ''); setOpen(true); }}>{tx('Ploeg aanpassen')}</button>}
    </div>
  );
}

function Speak({ onText }: { onText: (t: string) => string }) {
  const [txt, setTxt] = useState('');
  const [msg, setMsg] = useState('');
  const send = (t: string) => { if (!t.trim()) return; setMsg(onText(t)); setTxt(''); setTimeout(() => setMsg(''), 3000); };
  return (
    <div className="card speak">
      <div className="lbl" style={{ margin: 0 }}>{tx('Melden of zeggen')}</div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tx('Zeg "pauze", "stop pauze" of "uitklokken". Of meld iets: een probleem, vertraging, materiaal dat op is of meerwerk. De baas ziet het meteen.')}</p>
      <div className="row" style={{ gap: 8 }}>
        <div className="mic-field" style={{ flex: 1 }}>
          <input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(txt)} placeholder={tx('Bv. twee panlatten zijn rot, klant wil ze vervangen')} />
          <MicButton icon label={tx('Inspreken')} onText={send} />
        </div>
        <button className="btn primary" disabled={!txt.trim()} onClick={() => send(txt)}>{tx('Melden')}</button>
      </div>
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}

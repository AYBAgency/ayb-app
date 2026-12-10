import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useStore, type Customer } from '../store';
import { tradeById } from '../data/trades';
import { deviceById } from '../devices/registry';
import { currentSession, onLaserReading, pushReading, useLaser } from '../devices/detect';
import type { Measurement } from '../devices/types';
import {
  emptySurvey, uid, parseMeters, fmtM, closeRoom, floorArea, perimeter, wallArea, closingGap, faceArea,
  type Area, type Room, type RoofFace, type Survey, type Opening, type Covering,
} from '../lib/survey';
import { PlanSvg } from '../components/PlanSvg';
import { MicButton } from '../components/MicButton';
import { RidgeQuestion, RoofSketchView, facesFrom, useAutoFaces, useRoofSketch, withSpots } from '../components/RoofSketch';
import { spokenMeters, spokenDegrees, normalizeSpoken, DEG, SAY } from '../lib/speech';
import { t as tx } from '../lib/ui';
import { LaserStatus } from '../components/LaserStatus';

export function Meten() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const account = useStore((s) => s.account)!;
  const customer = useStore((s) => s.customers.find((c) => c.id === id));
  const updateCustomer = useStore((s) => s.updateCustomer);
  const trade = tradeById(account.trade)!;
  if (!customer) return <div className="empty">{tx('Klant niet gevonden.')}{' '}<Link to="/klanten">{tx('Terug naar klanten')}</Link></div>;

  const survey = customer.survey ?? emptySurvey();
  const save = (s: Survey) => updateCustomer(customer.id, {
    survey: { ...s, updatedAt: Date.now() },
    status: customer.status === 'nieuw' ? 'gemeten' : customer.status,
  });

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">{tx('Meten · {name}', { name: customer.name })}</div>
          <h1>{customer.address}</h1>
          <span className="muted">{customer.postcode} {customer.city}</span>
        </div>
      </div>
      {trade.module === '3d-dak'
        ? <DakMeten survey={survey} save={save} customer={customer} />
        : <PlanMeten survey={survey} save={save} defaultArea={(params.get('waar') as Area) || 'binnen'} customer={customer} />}
      {/* eerst meten, dan verder: de knoppen staan onderaan */}
      <div className="page-next">
        {customer.survey && (customer.survey.rooms.some((r) => r.walls.length) || customer.survey.roof.length > 0) &&
          <Link className="btn primary big" to={`/klant/${customer.id}/wensen`}>{tx('Wensen van de klant')} →</Link>}
        <Link className="btn small" to={`/klant/${customer.id}`}>{tx('Luchtfoto')}</Link>
      </div>
    </>
  );
}

/** Gedeeld: laser vult het actieve veld; testlaser-knop voor wie geen laser heeft. */
function useLaserInput(onValue: (m: Measurement) => void) {
  const cb = useRef(onValue);
  useEffect(() => { cb.current = onValue; });
  const lastAt = useRef(0);
  useEffect(() => onLaserReading((m) => { lastAt.current = Date.now(); cb.current(m); }), []);
  const account = useStore((s) => s.account)!;
  // In de preview kan iedereen de testlaser gebruiken, ook als er een echte laser gekozen is.
  const device = deviceById(account.deviceId === 'sim-laser' || import.meta.env.VITE_DEMO ? 'sim-laser' : account.deviceId);
  const [busy, setBusy] = useState(false);
  const simulate = device?.id === 'sim-laser' ? async () => {
    setBusy(true);
    try { await device.connect(); const m = await device.measure!(); pushReading(m); } finally { setBusy(false); }
  } : undefined;
  /** true als de laser zonet een waarde gaf (dan Enter van de laser niet nog eens tellen) */
  const justMeasured = () => Date.now() - lastAt.current < 600;
  return { simulate, busy, justMeasured };
}

function LaserButton({ simulate, busy }: { simulate?: () => void; busy: boolean }) {
  const direct = useLaser((s) => s.direct && !s.needsLearning);
  const [waiting, setWaiting] = useState(false);
  const s = direct ? currentSession() : null;
  if (!simulate && s?.canTrigger) {
    // De laser kan vanaf de tablet meten (Leica, Bosch): de maat komt binnen zoals bij de knop op de laser.
    const go = async () => { setWaiting(true); try { await s.measure(15000); } catch { /* knop op de laser werkt ook */ } finally { setWaiting(false); } };
    return <button className="btn small" disabled={waiting} onClick={go}>{waiting ? tx('Meten…') : tx('Meet vanaf tablet')}</button>;
  }
  if (!simulate) return <span className="muted" style={{ fontSize: 12 }}>{tx('Druk op de meetknop van uw laser, typ de maat of spreek ze in.')}</span>;
  return <button className="btn small" disabled={busy} onClick={simulate}>{busy ? tx('Meten…') : tx('Meet met testlaser')}</button>;
}

/* ---------------------------- Plattegrond ---------------------------- */

function PlanMeten({ survey, save, defaultArea, customer }: { survey: Survey; save: (s: Survey) => void; defaultArea: Area; customer: Customer }) {
  const [roomId, setRoomId] = useState(survey.rooms[0]?.id);
  const [len, setLen] = useState('');
  const [turn, setTurn] = useState(90);
  const [opening, setOpening] = useState<null | { kind: 'raam' | 'deur'; wallId: string; offset: string; width: string; height: string; field: 'offset' | 'width' | 'height' }>(null);
  const [flash, setFlash] = useState('');
  const [heard, setHeard] = useState('');
  const room = survey.rooms.find((r) => r.id === roomId);

  const setRoom = (r: Room) => save({ ...survey, rooms: survey.rooms.map((x) => (x.id === r.id ? r : x)) });
  const newRoom = () => {
    const n = survey.rooms.length + 1;
    const r: Room = { id: uid(), name: defaultArea === 'tuin' ? tx('Tuin {n}', { n }) : defaultArea === 'buiten' ? tx('Gevel {n}', { n }) : tx('Ruimte {n}', { n }), area: defaultArea, height: defaultArea === 'binnen' ? 2.5 : 0, walls: [], closed: false, openings: [] };
    save({ ...survey, rooms: [...survey.rooms, r] });
    setRoomId(r.id);
  };
  const toast = (t: string) => { setFlash(t); setTimeout(() => setFlash(''), 1500); };

  const addWall = useCallback((meters: number) => {
    if (!room || room.closed) return;
    setRoom({ ...room, walls: [...room.walls, { id: uid(), length: meters, turn }] });
    setLen('');
    toast(tx('Muur {v}: {v2} m', { v: room.walls.length + 1, v2: fmtM(meters, 3) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, turn, survey]);

  const laser = useLaserInput((m) => {
    if (opening) { setOpening({ ...opening, [opening.field]: fmtM(m.distance, 3) }); return; }
    addWall(m.distance);
  });

  /** Inspreken: "vier meter twintig", "linksaf", "ruimte sluiten", bij raam/deur: "breedte 1,20". */
  const voice = (t: string) => {
    setHeard('');
    if (!room) return;
    const low = t.toLowerCase();
    if (opening) {
      const f = SAY.offset.test(low) ? 'offset' : SAY.width.test(low) ? 'width' : SAY.height.test(low) ? 'height' : opening.field;
      const v = spokenMeters(t.replace(SAY.words, ''));
      if (v == null) { toast(tx('Niet verstaan: "{t}"', { t })); return; }
      const order = ['offset', 'width', 'height'] as const;
      const next = order[Math.min(order.indexOf(f) + 1, 2)];
      setOpening({ ...opening, [f]: fmtM(v, 3), field: next });
      return;
    }
    if (SAY.close.test(low) && room.walls.length >= 2) { setRoom(closeRoom(room)); toast(tx('Ruimte gesloten')); return; }
    if (SAY.left.test(low)) setTurn(-90); else if (SAY.right.test(low)) setTurn(90);
    const v = spokenMeters(t);
    if (v != null) addWall(v);
    else if (!SAY.left.test(low) && !SAY.right.test(low)) toast(tx('Niet verstaan: "{t}"', { t }));
  };

  const pending = parseMeters(len);
  const submit = () => { if (!laser.justMeasured() && pending) addWall(pending); };

  if (!room) {
    return (
      <div className="empty" style={{ display: 'grid', gap: 14, justifyItems: 'center' }}>
        <span>{tx('Nog niets gemeten bij {name}.', { name: customer.name })}</span>
        <button className="btn primary" onClick={newRoom}>{tx('Eerste {v} meten', { v: defaultArea === 'tuin' ? tx('tuin') : defaultArea === 'buiten' ? tx('gevel') : tx('ruimte') })}</button>
      </div>
    );
  }

  const gap = room.walls.length >= 2 ? closingGap(room.walls) : null;
  const saveOpening = () => {
    if (!opening) return;
    const o: Opening = { id: uid(), kind: opening.kind, wallId: opening.wallId, offset: parseMeters(opening.offset) ?? 0, width: parseMeters(opening.width) ?? 0, height: parseMeters(opening.height) ?? 0 };
    if (!o.width) return;
    setRoom({ ...room, openings: [...room.openings, o] });
    setOpening(null);
  };

  return (
    <div className="meten">
      <div className="plan-wrap">
        <div className="tabs">
          {survey.rooms.map((r) => <button key={r.id} className={r.id === room.id ? 'on' : ''} onClick={() => setRoomId(r.id)}>{r.name}</button>)}
          <button onClick={newRoom}>{tx('+ Nieuw')}</button>
        </div>
        {room.walls.length === 0 && !pending
          ? <div className="plan-empty">{tx('Begin in een hoek. Meet de eerste muur, draai mee met de klok en meet de volgende.')}</div>
          : <PlanSvg room={room} activeWall={room.walls[room.walls.length - 1]?.id} pending={pending} />}
        <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div><span className="muted">{tx('Vloer')}</span><b>{room.closed ? `${fmtM(floorArea(room))} m²` : '—'}</b></div>
          <div><span className="muted">{tx('Omtrek')}</span><b>{fmtM(perimeter(room))} m</b></div>
          <div><span className="muted">{tx('Wanden')}</span><b>{room.height ? `${fmtM(wallArea(room))} m²` : '—'}</b></div>
        </div>
      </div>

      <div className="werf-panel">
        <div className="row" style={{ gap: 8 }}>
          <input className="input" value={room.name} onChange={(e) => setRoom({ ...room, name: e.target.value })} />
          <label className="field" style={{ width: 110 }}><span>{tx('Hoogte (m)')}</span>
            <input className="input mono" inputMode="decimal" defaultValue={room.height ? fmtM(room.height) : ''} key={room.id + 'h'}
              onBlur={(e) => setRoom({ ...room, height: parseMeters(e.target.value) ?? 0 })} /></label>
        </div>

        {!room.closed && !opening && (
          <div className="field">
            <span>{tx('Muur {v}', { v: room.walls.length + 1 })}</span>
            <div className="addr" style={{ gridTemplateColumns: '1fr auto' }}>
              <input className="input mono big" inputMode="decimal" placeholder="0,000" value={len} autoFocus
                onChange={(e) => setLen(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
              <button className="btn primary" disabled={!pending} onClick={submit}>{tx('Toevoegen')}</button>
            </div>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div className="seg">
                <button className={turn === 90 ? 'on' : ''} onClick={() => setTurn(90)}>{tx('Daarna rechtsaf')}</button>
                <button className={turn === -90 ? 'on' : ''} onClick={() => setTurn(-90)}>{tx('Linksaf')}</button>
              </div>
              <LaserButton simulate={laser.simulate} busy={laser.busy} />
            </div>
            <MicButton auto onText={voice} onPartial={setHeard} label={tx('Maat inspreken')} />
            <span className="muted" style={{ fontSize: 12 }}>{heard ? `"${heard}"` : tx('Spreek gewoon: "vier meter twintig", "linksaf" of "ruimte sluiten".')}</span>
          </div>
        )}

        {!room.closed && room.walls.length >= 2 && !opening && (
          <button className="btn" onClick={() => setRoom(closeRoom(room))}>{tx('Ruimte sluiten{v}', { v: gap && gap > 0.02 ? tx(' (laatste muur {v} m berekend)', { v: fmtM(gap) }) : '' })}</button>
        )}

        {room.walls.length > 0 && !opening && (
          <div className="list walls">
            {room.walls.map((w, i) => (
              <div key={w.id}>
                <span>{tx('Muur')}{' '}{i + 1}{w.auto && <span className="muted">{' '}{tx('· berekend')}</span>}</span>
                <span className="row" style={{ gap: 8 }}>
                  <b className="mono">{fmtM(w.length, 3)} m</b>
                  {i === room.walls.length - 1 && !room.closed && <button className="x" onClick={() => setRoom({ ...room, walls: room.walls.slice(0, -1), openings: room.openings.filter((o) => o.wallId !== w.id) })}>✕</button>}
                </span>
              </div>
            ))}
          </div>
        )}

        {room.closed && (
          <button className="btn small" onClick={() => setRoom({ ...room, closed: false, walls: room.walls.filter((w) => !w.auto) })}>{tx('Ruimte terug openen')}</button>
        )}

        {room.walls.length > 0 && (opening ? (
          <div className="card" style={{ display: 'grid', gap: 12, padding: 16 }}>
            <div className="seg">
              <button className={opening.kind === 'raam' ? 'on' : ''} onClick={() => setOpening({ ...opening, kind: 'raam' })}>{tx('Raam')}</button>
              <button className={opening.kind === 'deur' ? 'on' : ''} onClick={() => setOpening({ ...opening, kind: 'deur' })}>{tx('Deur')}</button>
            </div>
            <label className="field"><span>{tx('In muur')}</span>
              <select className="input" value={opening.wallId} onChange={(e) => setOpening({ ...opening, wallId: e.target.value })}>
                {room.walls.map((w, i) => <option key={w.id} value={w.id}>{tx('Muur {v} ({v2} m)', { v: i + 1, v2: fmtM(w.length) })}</option>)}
              </select></label>
            <div className="grid3" style={{ gap: 8 }}>
              {(['offset', 'width', 'height'] as const).map((f) => (
                <label key={f} className="field"><span>{f === 'offset' ? tx('Vanaf hoek') : f === 'width' ? tx('Breedte') : tx('Hoogte')}</span>
                  <input className={'input mono' + (opening.field === f ? ' active' : '')} inputMode="decimal" value={opening[f]}
                    onFocus={() => setOpening({ ...opening, field: f })} onChange={(e) => setOpening({ ...opening, [f]: e.target.value })} /></label>
              ))}
            </div>
            <MicButton auto onText={voice} onPartial={setHeard} small label={tx('Maat inspreken')} />
            {heard && <span className="muted" style={{ fontSize: 12 }}>"{heard}"</span>}
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <LaserButton simulate={laser.simulate} busy={laser.busy} />
              <div className="row" style={{ gap: 8 }}>
                <button className="btn small" onClick={() => setOpening(null)}>{tx('Annuleren')}</button>
                <button className="btn small primary" disabled={!parseMeters(opening.width)} onClick={saveOpening}>{tx('Bewaren')}</button>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            <button className="btn small" onClick={() => setOpening({ kind: 'raam', wallId: room.walls[room.walls.length - 1].id, offset: '', width: '', height: '', field: 'width' })}>{tx('+ Raam of deur')}</button>
            {room.openings.length > 0 && (
              <div className="list walls">{room.openings.map((o) => (
                <div key={o.id}>
                  <span>{tx('{v} · muur {v2}', { v: o.kind === 'raam' ? tx('Raam') : tx('Deur'), v2: room.walls.findIndex((w) => w.id === o.wallId) + 1 })}</span>
                  <span className="row" style={{ gap: 8 }}><b className="mono">{fmtM(o.width)} × {fmtM(o.height)}</b>
                    <button className="x" onClick={() => setRoom({ ...room, openings: room.openings.filter((x) => x.id !== o.id) })}>✕</button></span>
                </div>
              ))}</div>
            )}
          </div>
        ))}
      </div>
      {flash && <div className="toast">{flash}</div>}
    </div>
  );
}

/* ---------------------------- Dak ---------------------------- */

const COVERINGS: { id: Covering; label: string }[] = [
  { id: 'pannen', label: tx('Pannen') }, { id: 'leien', label: tx('Leien') }, { id: 'plat', label: tx('Plat dak') }, { id: 'zink', label: tx('Zink') },
];

function DakMeten({ survey, save, customer }: { survey: Survey; save: (s: Survey) => void; customer: Customer }) {
  const sk = useRoofSketch(customer);
  useAutoFaces(customer, sk);
  const blank = { name: tx('Dakvlak {v}', { v: survey.roof.length + 1 }), width: '', length: '', slope: '35', covering: 'pannen' as Covering };
  const [form, setForm] = useState(blank);
  const [field, setField] = useState<'width' | 'length'>('width');
  const laserState = useLaser((s) => s.status);
  // laser: eerst de breedte langs de goot, dan van de goot tot de nok; daarna bewaart de app het vlak en gaat naar het volgende
  const laser = useLaserInput((m) => {
    const v = fmtM(m.distance, 3);
    if (field === 'width') { setForm((f) => ({ ...f, width: v })); setField('length'); setNote(tx('Breedte {v} m. Meet nu van de goot tot de nok.', { v })); return; }
    const f2 = { ...form, length: v };
    if (!parseMeters(f2.width)) { setForm(f2); setField('width'); return; }
    const no = curNo;
    const roof = commit(f2);
    if (!roof) { setForm(f2); return; }
    const next = roof[no]; // het vlak na dit (nummers beginnen bij 1)
    if (editId && next) { pick(next); setNote(tx('Dakvlak {n} bewaard. Nu dakvlak {m}: meet de breedte langs de goot.', { n: no, m: no + 1 })); }
    else setNote(tx('Dakvlak {n} bewaard.', { n: no }));
  });

  // dakvlakken uit de luchtfoto: meteen en vanzelf overnemen, zodat de dakdekker ze meteen ziet
  const takeOver = () => {
    if (!sk) return;
    save({ ...survey, roofAuto: true, roof: facesFrom(sk.sketch, form.covering) });
    setForm({ ...blank, name: tx('Dakvlak {v}', { v: sk.sketch.faces.length + 1 }) });
  };
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !sk || !customer.ridge?.ok || survey.roof.length > 0 || !sk.sketch.faces.length) return;
    auto.current = true; takeOver();
  }, [sk]); // eslint-disable-line react-hooks/exhaustive-deps

  const [heard, setHeard] = useState('');
  const [note, setNote] = useState('');
  const w = parseMeters(form.width), l = parseMeters(form.length), s = Number(form.slope.replace(',', '.'));
  // welk dakvlak wordt nu gemeten: een bestaand (aangetikt op de tekening) of een nieuw
  const [editId, setEditId] = useState<string | null>(null);
  const editIdx = editId ? survey.roof.findIndex((f) => f.id === editId) : -1;
  const curNo = editIdx >= 0 ? editIdx + 1 : survey.roof.length + 1;
  const pick = (f: RoofFace) => {
    setEditId(f.id); setField('width');
    // een standaardnaam ("Dakvlak 3") volgt het nummer op de tekening, zodat er nooit twee nummers staan
    const no = survey.roof.findIndex((x) => x.id === f.id) + 1;
    const name = /^(Dakvlak|Pan|Roof face) \d+$/i.test((f.name ?? '').trim()) || !f.name ? tx('Dakvlak {v}', { v: no }) : f.name;
    setForm({ name, width: fmtM(f.width, 3), length: fmtM(f.length, 3), slope: String(f.slope), covering: f.covering });
    setNote(tx('{name} gekozen: meet opnieuw of pas aan.', { name }));
  };
  const fresh = (n = survey.roof.length, keep = form) => { setEditId(null); setField('width'); setForm({ ...blank, name: tx('Dakvlak {v}', { v: n + 1 }), slope: keep.slope, covering: keep.covering }); };
  /** Bewaren: een gekozen dakvlak bijwerken, of een nieuw toevoegen. */
  const commit = (f2: typeof form): RoofFace[] | null => {
    const fw = parseMeters(f2.width), fl = parseMeters(f2.length), fs = Number(f2.slope.replace(',', '.'));
    if (!fw || !fl) return null;
    const old = editId ? survey.roof.find((x) => x.id === editId) : undefined;
    const face: RoofFace = { id: editId ?? uid(), name: f2.name, width: fw, length: fl, slope: isFinite(fs) ? fs : 0, covering: (isFinite(fs) ? fs : 0) < 10 ? 'plat' : f2.covering === 'plat' ? 'pannen' : f2.covering, ...(old?.spot ? { spot: old.spot } : {}) };
    const roof = editId ? survey.roof.map((x) => (x.id === editId ? face : x)) : [...survey.roof, face];
    save({ ...survey, roof, roofAuto: false });
    fresh(roof.length, f2);
    return roof;
  };
  const add = () => { commit(form); };
  // tikken op de luchtfoto: op een nummer = dat vlak kiezen; elders = het gekozen vlak daar leggen
  const onSpot = ([x, y]: [number, number]) => {
    const near = withSpots(survey.roof, sk?.sketch).filter((f) => f.spot).map((f) => ({ f, d: Math.hypot(f.spot![0] - x, f.spot![1] - y) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 1.6 && near.f.id !== editId) { pick(near.f); return; }
    if (!editId) { setNote(tx('Kies eerst een dakvlak (tik op een nummer of in de lijst), tik dan op de foto waar het ligt.')); return; }
    save({ ...survey, roofAuto: false, roof: withSpots(survey.roof, sk?.sketch).map((f) => (f.id === editId ? { ...f, spot: [x, y] } : f)) });
    setNote(tx('Nummer {n} staat nu op het huis.', { n: curNo }));
  };
  const unplaced = withSpots(survey.roof, sk?.sketch).findIndex((f) => !f.spot);
  /** Inspreken: "breedte acht meter twintig", "lengte vijf meter", "35 graden", "leien", "toevoegen". Zonder woord vooraan vult het het actieve vak. */
  const voice = (t: string) => {
    setHeard('');
    const low = t.toLowerCase();
    let f = { ...form };
    let target: 'width' | 'length' | null = SAY.width.test(low) ? 'width' : SAY.length.test(low) ? 'length' : null;
    const deg = spokenDegrees(t);
    if (deg != null && deg <= 70) f.slope = String(deg);
    const cov = COVERINGS.find((c) => SAY.covering[c.id]?.test(low));
    if (cov) f.covering = cov.id;
    const rest = deg != null ? normalizeSpoken(low).replace(DEG, '') : low;
    const v = spokenMeters(rest.replace(SAY.words, ''));
    if (v != null) {
      target ??= field;
      f = { ...f, [target]: fmtM(v, 3) };
      if (target === 'width') setField('length');
    }
    const said = [v != null && `${target === 'width' ? tx('breedte') : tx('lengte')} ${fmtM(v!, 3)} m`, deg != null && `${deg}°`, cov && cov.label.toLowerCase()].filter(Boolean).join(', ');
    setNote(said ? tx('Verstaan: {said}', { said }) : SAY.add.test(low) ? '' : tx('Niet verstaan: "{t}"', { t }));
    setForm(f);
    if (SAY.add.test(low)) {
      if (commit(f)) setNote(tx('{name} bewaard', { name: f.name }));
    }
  };
  const total = survey.roof.reduce((a, f) => a + faceArea(f), 0);
  const laserOk = laserState === 'herkend' || !!laser.simulate;
  const goot = survey.roof.filter((f) => f.covering !== 'plat').reduce((a, f) => a + f.width, 0);

  // eenvoudige tekening: vlakken naast elkaar, op schaal
  // het gekozen vlak toont meteen wat u invult; een nieuw vlak verschijnt gestreept
  const live = { name: form.name, width: w ?? 0, length: l ?? 0, slope: s, covering: form.covering };
  const faces = [...survey.roof.map((f) => (f.id === editId && w && l ? { ...f, ...live } : f)), ...(!editId && w && l ? [{ id: 'nieuw', ...live }] : [])];
  // op schaal, in rijen van twee zodat het ook op een telefoon groot genoeg is
  const perRow = faces.length > 2 ? 2 : Math.max(1, faces.length);
  const GAP = 0.8;
  const rows: (typeof faces)[] = [];
  faces.forEach((f, i) => { (rows[Math.floor(i / perRow)] ??= []).push(f); });
  const rowW = Math.max(...rows.map((r) => r.reduce((a, f) => a + f.width, 0) + GAP * (r.length - 1)), 6);
  const rowH = rows.map((r) => Math.max(...r.map((f) => f.length), 2));
  const placed: { f: (typeof faces)[number]; x: number; y: number; no: number }[] = [];
  { let y = 0, k = 0; rows.forEach((r, ri) => { let x = 0; r.forEach((f) => { placed.push({ f, x, y: y + rowH[ri] - f.length, no: ++k }); x += f.width + GAP; }); y += rowH[ri] + 1.6; }); }
  const totalH = rowH.reduce((a, h) => a + h + 1.6, 0);

  return (
    <div className="meten">
      <div className="plan-wrap">
        {faces.length === 0 && sk && (
          <div className="sketch-wrap">
            <RoofSketchView sketch={sk.sketch} photo={sk.photo} />
            {!customer.ridge?.ok ? <RidgeQuestion customer={customer} sketch={sk.sketch} compact /> : <div className="sketch-bar">
              <span className="muted">{tx('Dit is een schatting uit de luchtfoto. Neem ze over als start en meet daarna elk vlak met de laser.')}</span>
              <button className="btn small primary" onClick={takeOver}>{tx('Dakvlakken overnemen')}</button>
            </div>}
          </div>
        )}
        {faces.length === 0 && !sk && (
          <svg className="plan" viewBox="0 0 40 30" role="img" aria-label={tx('Voorbeeld van een dak van bovenaf')}>
            <rect x="7" y="7" width="26" height="16" fill="#7a3b2a" stroke="#C8A56B" strokeWidth=".2" />
            {Array.from({ length: 15 }, (_, i) => <line key={i} x1="7" x2="33" y1={8 + i} y2={8 + i} stroke="rgba(0,0,0,.25)" strokeWidth=".08" />)}
            <line x1="7" y1="15" x2="33" y2="15" stroke="#F3F0E8" strokeWidth=".18" strokeDasharray=".8 .5" />
            <text x="20" y="11.6" fontSize="1.2" fill="#F3F0E8" textAnchor="middle" fontFamily="Manrope">{tx('Dakvlak 1')}</text>
            <text x="20" y="19.6" fontSize="1.2" fill="#F3F0E8" textAnchor="middle" fontFamily="Manrope">{tx('Dakvlak 2')}</text>
            <text x="20" y="25.4" fontSize="1" fill="#9EA5B0" textAnchor="middle" fontFamily="IBM Plex Mono">{tx('breedte langs de goot')}</text>
            <text x="5.6" y="11" fontSize="1" fill="#9EA5B0" textAnchor="middle" fontFamily="IBM Plex Mono" transform="rotate(-90 5.6 11)">{tx('goot → nok')}</text>
            <text x="20" y="4" fontSize="1.1" fill="#C8A56B" textAnchor="middle" fontFamily="Manrope" letterSpacing=".1">{sk === undefined ? tx('LUCHTFOTO VAN HET DAK OPHALEN…') : tx('MEET ELK DAKVLAK')}</text>
          </svg>
        )}
        {survey.roof.length > 0 && sk && (
          <div className="sketch-wrap">
            <RoofSketchView sketch={sk.sketch} photo={sk.photo} faces={withSpots(survey.roof, sk.sketch)} numbers active={editId} onSpot={onSpot} />
            <div className="sketch-bar">
              <span className="muted">{editId
                ? (withSpots(survey.roof, sk.sketch).find((f) => f.id === editId)?.spot
                  ? tx('Nummer {n} staat op het huis. Ligt het verkeerd? Tik op de juiste plek op de foto.', { n: curNo })
                  : tx('Tik op de foto waar dakvlak {n} ligt. Zo ziet de klant welk vlak welk is.', { n: curNo }))
                : unplaced >= 0 ? tx('Dakvlak {n} staat nog niet op het huis: kies het en tik op de foto.', { n: unplaced + 1 })
                  : tx('Elk nummer staat op het huis. De klant ziet dezelfde nummers in de offerte.')}</span>
            </div>
          </div>
        )}
        {/* inspreken meteen onder de foto van het dak */}
        <div className="mic-under">
          <MicButton auto onText={voice} onPartial={setHeard} label={tx('Maten inspreken')} />
          <span className="muted" style={{ fontSize: 12 }}>{heard ? `"${heard}"` : note || tx('Spreek gewoon: "breedte acht meter twintig", "lengte vijf meter", "35 graden, leien" en daarna "toevoegen".')}</span>
        </div>
        {faces.length > 0 && (
            <svg className="plan roof-plan" viewBox={`-1.2 -1.6 ${rowW + 2.4} ${totalH + 1.8}`}>
              {placed.map(({ f, x, y, no }) => {
                const sel = f.id === 'nieuw' ? !editId : f.id === editId;
                const fsz = Math.max(0.42, Math.min(0.75, f.width / 7));
                return (
                  <g key={f.id} className={'rf' + (sel ? ' sel' : '')} opacity={editId && !sel ? 0.45 : 1}
                    onClick={() => { const real = survey.roof.find((r) => r.id === f.id); if (real) (sel ? fresh() : pick(real)); }}>
                    <rect x={x} y={y} width={f.width} height={f.length} fill={f.covering === 'leien' ? '#2b3446' : f.covering === 'plat' ? '#1b2230' : f.covering === 'zink' ? '#59606b' : '#7a3b2a'}
                      stroke={sel ? '#E6C88E' : '#C8A56B'} strokeWidth={sel ? 0.16 : 0.05} strokeDasharray={f.id === 'nieuw' ? '0.25 0.15' : undefined} />
                    {f.covering === 'pannen' && Array.from({ length: Math.floor(f.length / 0.35) }, (_, i) => (
                      <line key={i} x1={x} x2={x + f.width} y1={y + f.length - i * 0.35} y2={y + f.length - i * 0.35} stroke="rgba(0,0,0,.25)" strokeWidth={0.03} />))}
                    {/* nummer: hetzelfde als op de invoerkaart */}
                    <circle cx={x + 0.75} cy={y + 0.75} r={0.52} fill={sel ? '#C8A56B' : 'rgba(8,11,18,.85)'} stroke="#C8A56B" strokeWidth={0.06} />
                    <text x={x + 0.75} y={y + 0.95} fontSize={0.58} fill={sel ? '#121A2A' : '#C8A56B'} textAnchor="middle" fontFamily="IBM Plex Mono" fontWeight={700}>{no}</text>
                    <text x={x + f.width / 2} y={y + f.length / 2} fontSize={fsz} fill="#F3F0E8" textAnchor="middle" fontFamily="Manrope">{f.name}</text>
                    <text x={x + f.width / 2} y={y + f.length / 2 + fsz * 1.3} fontSize={fsz * 0.85} fill="#E6C88E" textAnchor="middle" fontFamily="IBM Plex Mono">{fmtM(faceArea(f))} m²</text>
                    <text x={x + f.width / 2} y={y + f.length + 0.6} fontSize={0.42} fill="#9EA5B0" textAnchor="middle" fontFamily="IBM Plex Mono">{fmtM(f.width)} m</text>
                    <text x={x - 0.3} y={y + f.length / 2} fontSize={0.42} fill="#9EA5B0" textAnchor="middle" fontFamily="IBM Plex Mono" transform={`rotate(-90 ${x - 0.3} ${y + f.length / 2})`}>{fmtM(f.length)} m · {f.slope}°</text>
                  </g>
                );
              })}
            </svg>
          )}
        <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div><span className="muted">{tx('Dakoppervlakte')}</span><b>{fmtM(total)} m²</b></div>
          <div><span className="muted">{tx('Dakvlakken')}</span><b>{survey.roof.length}</b></div>
          <div><span className="muted">{tx('Goot')}</span><b>{fmtM(goot)} m</b></div>
        </div>
      </div>

      <div className="werf-panel">
        <div className="face-head">
          <span className="face-no">{curNo}</span>
          <input className="face-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label={tx('Naam van het dakvlak')} />
          {w && l ? <span className="face-area mono">{fmtM(w * l)} m²</span> : null}
        </div>
        <ol className="msteps">
          <li className={laserOk ? 'done' : 'now'}><b>{tx('Laser')}</b>{laser.simulate ? <span className="muted">{tx('Testlaser klaar om te meten')}</span> : <LaserStatus />}</li>
          <li className={editId || !survey.roof.length ? 'done' : 'now'}><b>{tx('Kies het dakvlak')}</b>
            <span className="muted">{editId ? tx('U meet nu dakvlak {n}, goud op de tekening.', { n: curNo }) : survey.roof.length ? tx('Tik op een nummer op de foto of in de lijst.') : tx('Nieuw dakvlak {n}.', { n: curNo })}</span>
            {editId && <button className="linkbtn" onClick={() => fresh()}>{tx('+ Nieuw dakvlak')}</button>}</li>
          <li className={laserOk && (editId || !survey.roof.length) ? 'now' : ''}><b>{field === 'width' ? tx('Meet de breedte langs de goot') : tx('Meet van de goot tot de nok')}</b>
            <span className="muted">{field === 'width' ? tx('Daarna vraagt de app de lengte.') : tx('Daarna bewaart de app het vlak en gaat naar het volgende.')}</span></li>
        </ol>
        <div className="mtiles">
          <label className={'mtile' + (field === 'width' ? ' active' : '')}>
            <span>{tx('Breedte')}<small>{tx('langs de goot')}</small></span>
            <span className="mval"><input className="mono" inputMode="decimal" placeholder="0,000" value={form.width}
              onFocus={() => setField('width')} onChange={(e) => setForm({ ...form, width: e.target.value })} /><i>m</i></span>
          </label>
          <label className={'mtile' + (field === 'length' ? ' active' : '')}>
            <span>{tx('Lengte')}<small>{tx('goot tot nok')}</small></span>
            <span className="mval"><input className="mono" inputMode="decimal" placeholder="0,000" value={form.length}
              onFocus={() => setField('length')} onChange={(e) => setForm({ ...form, length: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && !laser.justMeasured() && add()} /><i>m</i></span>
          </label>
        </div>
        <div className="slope">
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="lbl" style={{ margin: 0 }}>{tx('Helling')}</span><b className="mono">{form.slope}°</b></div>
          <input type="range" min={0} max={70} value={form.slope} onChange={(e) => setForm({ ...form, slope: e.target.value })} />
          <div className="slope-quick">{[0, 15, 25, 35, 45].map((v) => <button key={v} className={form.slope === String(v) ? 'on' : ''} onClick={() => setForm({ ...form, slope: String(v) })}>{v}°</button>)}</div>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <LaserButton simulate={laser.simulate} busy={laser.busy} />
          <button className="btn primary" disabled={!w || !l} onClick={add}>{editId ? tx('Dakvlak {n} bewaren', { n: curNo }) : tx('Dakvlak toevoegen')}</button>
        </div>
        {survey.roof.length > 0 && (
          <div className="list walls faces">{survey.roof.map((f, i) => (
            <div key={f.id} className={f.id === editId ? 'sel' : ''} onClick={() => (f.id === editId ? fresh() : pick(f))}>
              <span><b className="fno">{i + 1}</b>{f.name} <span className="muted">· {f.covering === 'plat' ? tx('plat') : `${f.slope}°`}</span></span>
              <span className="row" style={{ gap: 8 }}><b className="mono">{fmtM(f.width)} × {fmtM(f.length)}</b>
                <button className="x" onClick={(e) => { e.stopPropagation(); save({ ...survey, roofAuto: false, roof: survey.roof.filter((x) => x.id !== f.id) }); if (f.id === editId) fresh(survey.roof.length - 1); }}>✕</button></span>
            </div>
          ))}</div>
        )}
      </div>
    </div>
  );
}

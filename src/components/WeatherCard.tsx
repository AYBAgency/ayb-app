import { useEffect, useState } from 'react';
import { fetchWeather, wIcon, wText, type Weather } from '../lib/planning';

/** Weer op de werf, ververst elk kwartier. Rukwind vanaf 50 km/u is gevaarlijk op een dak. */
export function useWeather(lat?: number, lon?: number) {
  const [w, setW] = useState<Weather | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (lat == null || lon == null) return;
    let alive = true;
    const load = () => fetchWeather(lat, lon).then((x) => { if (alive) { setW(x); setErr(false); } }, () => alive && setErr(true));
    load();
    const id = setInterval(load, 15 * 60000);
    return () => { alive = false; clearInterval(id); };
  }, [lat, lon]);
  return { w, err };
}

export function WeatherCard({ lat, lon, place, roof }: { lat?: number; lon?: number; place: string; roof?: boolean }) {
  const { w, err } = useWeather(lat, lon);
  if (lat == null || lon == null) return null;
  return (
    <div className="card wx">
      <div className="lbl">Weer op de werf · {place}</div>
      {!w ? <p className="muted" style={{ margin: 0 }}>{err ? 'Het weer is nu niet bereikbaar (geen internet?).' : 'Weer ophalen…'}</p> : <>
        <div className="row" style={{ gap: 14 }}>
          <span className="wx-big">{wIcon(w.now.code)}</span>
          <div><b>{Math.round(w.now.temp)}° · {wText(w.now.code)} · wind {Math.round(w.now.wind)} km/u, rukwind {Math.round(w.now.gust)}</b>
            <div className="muted">{(() => { const r = w.hours.find((h) => h.pop >= 60); return r ? `Regen verwacht rond ${new Date(r.t).getHours()}:00.` : 'Droog de komende 12 uur.'; })()}</div></div>
        </div>
        {roof && w.hours.some((h) => h.gust >= 50) && <div className="wx-warn">Let op: rukwind van 50 km/u of meer verwacht. Niet op het dak werken tijdens die uren.</div>}
        <div className="wx-hours">{w.hours.map((h) => (
          <span key={h.t} className={h.pop >= 60 || h.gust >= 50 ? 'bad' : ''}><small>{new Date(h.t).getHours()}u</small><b>{wIcon(h.code)} {Math.round(h.temp)}°</b><small>{h.pop}% · {Math.round(h.gust)}</small></span>))}</div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Live weer · bijgewerkt {new Date(w.at).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' })} · ververst elk kwartier · per uur: kans op regen en rukwind in km/u · bron Open-Meteo</p>
      </>}
    </div>
  );
}

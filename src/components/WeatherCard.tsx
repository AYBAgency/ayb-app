import { useEffect, useState } from 'react';
import { fetchWeather, wIcon, wText, type Weather } from '../lib/planning';
import { t, uiLocale } from '../lib/ui';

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
      <div className="lbl">{t('Weer op de werf · {place}', { place })}</div>
      {!w ? <p className="muted" style={{ margin: 0 }}>{err ? t('Het weer is nu niet bereikbaar (geen internet?).') : t('Weer ophalen…')}</p> : <>
        <div className="row" style={{ gap: 14 }}>
          <span className="wx-big">{wIcon(w.now.code)}</span>
          <div><b>{t('{v}° · {v2} · wind {v3} km/u, rukwind {v4}', { v: Math.round(w.now.temp), v2: wText(w.now.code), v3: Math.round(w.now.wind), v4: Math.round(w.now.gust) })}</b>
            <div className="muted">{(() => { const r = w.hours.find((h) => h.pop >= 60); return r ? t('Regen verwacht rond {v}:00.', { v: new Date(r.t).getHours() }) : t('Droog de komende 12 uur.'); })()}</div></div>
        </div>
        {roof && w.hours.some((h) => h.gust >= 50) && <div className="wx-warn">{t('Let op: rukwind van 50 km/u of meer verwacht. Niet op het dak werken tijdens die uren.')}</div>}
        <div className="wx-hours">{w.hours.map((h) => (
          <span key={h.t} className={h.pop >= 60 || h.gust >= 50 ? 'bad' : ''}><small>{new Date(h.t).getHours()}u</small><b>{wIcon(h.code)} {Math.round(h.temp)}°</b><small>{h.pop}% · {Math.round(h.gust)}</small></span>))}</div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>{t('Live weer · bijgewerkt {v} · ververst elk kwartier · per uur: kans op regen en rukwind in km/u · bron Open-Meteo', { v: new Date(w.at).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) })}</p>
      </>}
    </div>
  );
}

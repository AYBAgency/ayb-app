import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useStore, euro } from '../store';
import { thumbnail, wantsSite } from '../lib/model3d';
import { siteFor } from '../lib/site3d';
import { Viewer3D } from '../components/Viewer3D';
import { fmtDate, quoteLines } from '../lib/stats';
import { totals } from '../lib/quote';

const measured = (c: { survey?: { rooms: unknown[]; roof: unknown[] } }) => !!c.survey && (c.survey.rooms.length + c.survey.roof.length) > 0;

/** Alle 3D-maquettes: één per gemeten werf. */
export function Maquettes() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const list = customers.filter(measured).sort((a, b) => (b.survey!.updatedAt ?? 0) - (a.survey!.updatedAt ?? 0));
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let stop = false; const out: Record<string, string | null> = {};
    // omgevingen alvast samen ophalen; daarna één voor één tekenen, zodat het scherm meteen verschijnt
    for (const c of list) if (wantsSite(account, c)) void siteFor(c);
    (async () => { for (const c of list) { if (stop) return; await new Promise((r) => setTimeout(r, 0)); out[c.id] = await thumbnail(account, c); setThumbs({ ...out }); } })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customers, account]);

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="lbl">3D-maquettes</div>
          <h1>Alle <em>3D-maquettes</em></h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: 640 }}>Elke werf die u gemeten hebt, als draaibaar model in de kleuren die de klant koos. Toon het aan tafel, dan ziet de klant meteen het resultaat.</p>
        </div>
        <Link to="/nieuw" className="btn primary arrow">Nieuwe klus</Link>
      </div>
      {list.length === 0
        ? <div className="empty">Nog geen maquettes. Meet een werf, dan verschijnt het model hier vanzelf.</div>
        : <div className="mq-grid">{list.map((c) => {
            const t = totals(quoteLines(account, c), c.quote?.vat ?? 21, account.deposit);
            return (
              <Link key={c.id} to={`/maquette/${c.id}`} className="mq">
                <div className="mq-img">{thumbs[c.id] ? <img src={thumbs[c.id]!} alt={`Maquette ${c.name}`} /> : <span className="muted">{c.id in thumbs ? '3D niet beschikbaar' : 'Model laden…'}</span>}</div>
                <div className="mq-body">
                  <b>{c.name}</b>
                  <small>{c.address}, {c.city}</small>
                  <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                    <span className="muted" style={{ fontSize: 12 }}>Gemeten {fmtDate(c.survey!.updatedAt || c.createdAt)}</span>
                    {t.incl > 0 && <span className="num">{euro(t.incl)}</span>}
                  </div>
                </div>
              </Link>);
          })}</div>}
    </section>
  );
}

/** Eén maquette groot, om te draaien en te zoomen. */
export function Maquette() {
  const { id } = useParams();
  const account = useStore((s) => s.account)!;
  const c = useStore((s) => s.customers.find((x) => x.id === id));
  if (!c || !measured(c)) return <div className="empty">Geen maquette gevonden. <Link to="/maquettes">Terug</Link></div>;
  const signed = !!c.quote?.signedAt;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="lbl">3D-maquette · {c.address}, {c.city}</div>
          <h1>{c.name}</h1>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn small" to="/maquettes">Alle maquettes</Link>
          {!signed && <Link className="btn small" to={`/klant/${c.id}/wensen`}>Kleuren aanpassen</Link>}
          {c.quote && <Link className="btn small primary" to={`/klant/${c.id}/offerte`}>Offerte</Link>}
        </div>
      </div>
      <Viewer3D account={account} customer={c} height={560} />
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>De maquette volgt de maten die u gemeten hebt en de keuzes van de klant. Kiest de klant een andere kleur, dan past het model zich meteen aan.</p>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { setupSteps } from '../lib/setup';
import { allows } from '../lib/plans';
import { usePlan } from './Gate';
import { call, cloudOn, owner } from '../sync/cloud';
import { t } from '../lib/ui';

/** Startlijst op het startscherm: wat de vakman één keer in orde brengt zodat alles in zijn pakket werkt. Verdwijnt als alles klaar is. */
export function SetupCard() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const plan = usePlan();
  const sess = cloudOn ? owner.get() : null;
  const [pins, setPins] = useState<string[] | undefined>();
  useEffect(() => {
    if (sess && allows(plan, 'ploeg')) call<{ withPin: string[] }>('/crews', { token: sess.token }).then((r) => setPins(r.withPin), () => {});
  }, [sess?.token, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const steps = setupSteps(account, plan, pins);
  const left = steps.filter((s) => !s.done);
  if (!left.length) return null;
  const n = steps.length - left.length;
  return (
    <section className="todo-card setup-card">
      <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
        <div className="lbl" style={{ margin: 0 }}>{t('Uw account in orde')}</div>
        <small className="muted">{t('{n} van {m} klaar', { n, m: steps.length })}</small>
      </div>
      <div className="bar"><i style={{ width: `${Math.round((n / steps.length) * 100)}%` }} /></div>
      <small className="muted">{t('Eén keer instellen, dan werkt alles in uw pakket zoals het hoort.')}</small>
      <ul className="todo-list">
        {left.map((x) => (
          <li key={x.id} className="setup-li">
            <Link to={x.to}><i className="box" /><span><b>{t(x.text)}</b><small>{t(x.sub)}</small></span><em>→</em></Link>
            {x.optional && <button className="linkbtn" onClick={() => update({ setupSkip: [...(account.setupSkip ?? []), x.id] })}>{t('Niet nodig')}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

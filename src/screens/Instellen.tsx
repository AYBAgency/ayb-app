import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore, type Account } from '../store';
import { setupSteps, type SetupStep } from '../lib/setup';
import { allows } from '../lib/plans';
import { shrinkLogo } from '../lib/logo';
import { tradeById } from '../data/trades';
import { DeviceStep } from '../components/DeviceStep';
import { usePlan } from '../components/Gate';
import { call, cloudOn, owner } from '../sync/cloud';
import { t } from '../lib/ui';

/** Hoeveel van de startlijst klaar is, met de pincodes van de ploegen als de server die kent. */
export function useSetup() {
  const account = useStore((s) => s.account)!;
  const plan = usePlan();
  const sess = cloudOn ? owner.get() : null;
  const [pins, setPins] = useState<string[] | undefined>();
  useEffect(() => {
    if (sess && allows(plan, 'ploeg')) call<{ withPin: string[] }>('/crews', { token: sess.token }).then((r) => setPins(r.withPin), () => {});
  }, [sess?.token, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const steps = setupSteps(account, plan, pins);
  const done = steps.filter((s) => s.done).length;
  return { steps, done, pct: steps.length ? Math.round((done / steps.length) * 100) : 100, next: steps.find((s) => !s.done) };
}

/** Ring met het percentage dat klaar is. */
export function Ring({ pct, size = 64 }: { pct: number; size?: number }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 64 64" aria-label={`${pct}%`}>
      <circle cx="32" cy="32" r={r} className="ring-bg" />
      <circle cx="32" cy="32" r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 32 32)" />
      <text x="32" y="37" textAnchor="middle">{pct}%</text>
    </svg>
  );
}

/** Uw account instellen: elk onderdeel in korte stappen, met een vinkje zodra het klaar is. */
export function Instellen() {
  const { steps, done, pct } = useSetup();
  const [params] = useSearchParams();
  const [open, setOpen] = useState<string | null>(() => params.get('stap') ?? steps.find((s) => !s.done)?.id ?? null);
  const nextAfter = (id: string) => steps.find((s) => !s.done && s.id !== id)?.id ?? null;
  const finish = (id: string) => { setOpen(nextAfter(id)); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <section className="panel instellen">
      <div className="inst-head">
        <Ring pct={pct} size={76} />
        <div>
          <div className="eyebrow">{t('Uw account')}</div>
          <h1 style={{ margin: '2px 0 4px' }}>{pct === 100 ? t('Alles klaar') : t('Instellen')}</h1>
          <span className="muted">{t('{n} van {m} klaar', { n: done, m: steps.length })}</span>
        </div>
      </div>
      {pct === 100 && <div className="note"><b>{t('Uw account staat volledig in orde. Alles in uw pakket werkt.')}</b><Link className="btn small primary" style={{ justifySelf: 'start' }} to="/">{t('Naar het startscherm')}</Link></div>}
      <ol className="inst-list">
        {steps.map((s) => (
          <li key={s.id} className={(s.done ? 'done ' : '') + (open === s.id ? 'open' : '')}>
            <button className="inst-row" onClick={() => setOpen(open === s.id ? null : s.id)}>
              <i className="inst-mark">{s.done ? '✓' : ''}</i>
              <b>{t(s.text)}</b>
              <em>{open === s.id ? '−' : '+'}</em>
            </button>
            {open === s.id && <div className="inst-body"><StepPanel step={s} onDone={() => finish(s.id)} /></div>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Eén onderdeel, eventueel in een paar kleine stappen. */
function StepPanel({ step, onDone }: { step: SetupStep; onDone: () => void }) {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const nav = useNavigate();
  const [part, setPart] = useState(0);
  const [warn, setWarn] = useState('');
  const set = (p: Partial<Account>) => { setWarn(''); update(p); };
  const field = (label: string, k: 'company' | 'vat' | 'street' | 'postcode' | 'city' | 'email' | 'phone' | 'orderEmail' | 'reviewUrl', extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field"><span>{label}</span><input className="input" value={(account[k] as string | undefined) ?? ''} onChange={(e) => set({ [k]: e.target.value })} {...extra} /></label>
  );
  const num = (label: string, k: 'hourly' | 'marginMaterial' | 'deposit', unit: string) => (
    <label className="field"><span>{label}</span><div className="row" style={{ gap: 8 }}><input className="input mono" type="number" inputMode="decimal" value={account[k]} onChange={(e) => set({ [k]: +e.target.value })} style={{ maxWidth: 140 }} /><span className="muted">{unit}</span></div></label>
  );
  const skip = () => { update({ setupSkip: [...(account.setupSkip ?? []), step.id] }); onDone(); };
  const later = <button className="btn ghost" onClick={onDone}>{t('Later')}</button>;
  const notNeeded = step.optional && <button className="btn ghost" onClick={skip}>{t('Niet nodig')}</button>;

  // onderdelen met meerdere kleine stappen
  const parts: { body: React.ReactNode; ok?: () => boolean }[] | null =
    step.id === 'bedrijf' ? [
      { body: <>{field(t('Bedrijfsnaam'), 'company')}{field(account.country === 'BE' ? t('Btw-nummer') : t('Btw- of KvK-nummer'), 'vat', { placeholder: account.country === 'BE' ? 'BE 0123.456.789' : 'NL123456789B01' })}</>, ok: () => !!account.company?.trim() && !!account.vat?.trim() },
      { body: <>{field(t('Straat en nummer'), 'street')}<div className="grid2" style={{ gridTemplateColumns: '110px 1fr' }}>{field(t('Postcode'), 'postcode', { inputMode: 'numeric' })}{field(t('Gemeente'), 'city')}</div></>, ok: () => !!account.street?.trim() && !!account.postcode?.trim() && !!account.city?.trim() },
      { body: <>{field(t('E-mail'), 'email', { type: 'email', inputMode: 'email' })}{field(t('Telefoon'), 'phone', { type: 'tel', inputMode: 'tel' })}</>, ok: () => !!account.email?.trim() && !!account.phone?.trim() },
    ]
    : step.id === 'prijzen' ? [
      { body: <>{num(t('Uurloon'), 'hourly', t('€ / uur'))}<p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Prijzen per eenheid (per m², per stuk) past u aan bij Account › Prijzen en percentages.')}</p></> },
      { body: <>{num(t('Marge op materiaal'), 'marginMaterial', '%')}{num(t('Voorschot bij handtekening'), 'deposit', '%')}</> },
    ]
    : null;

  if (parts) {
    const p = parts[part];
    const last = part === parts.length - 1;
    const next = () => {
      if (p.ok && !p.ok()) { setWarn(t('Vul eerst alles in.')); return; }
      if (!last) { setPart(part + 1); return; }
      if (step.id === 'prijzen') update({ pricesSetAt: Date.now() });
      onDone();
    };
    return (
      <div className="inst-step">
        <div className="inst-dots">{parts.map((_, i) => <i key={i} className={i <= part ? 'on' : ''} />)}<span className="muted">{t('Stap {n} van {m}', { n: part + 1, m: parts.length })}</span></div>
        {p.body}
        {warn && <div className="err">{warn}</div>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {part > 0 && <button className="btn ghost" onClick={() => setPart(part - 1)}>{t('Terug')}</button>}
          <button className="btn primary" onClick={next}>{last ? t('Klaar') : t('Volgende')}</button>
        </div>
      </div>
    );
  }

  // onderdelen in één stap
  const go = (to: string) => <button className="btn primary" onClick={() => nav(to)}>{t('Openen')}</button>;
  const doneBtn = (ok: boolean) => <button className="btn primary" onClick={() => (ok ? onDone() : setWarn(t('Vul eerst alles in.')))}>{t('Klaar')}</button>;
  return (
    <div className="inst-step">
      <p className="muted" style={{ margin: 0 }}>{t(step.sub)}</p>
      {step.id === 'logo' && <div className="logo-pick">
        <div className="logo-prev">{account.logo ? <img src={account.logo} alt="" /> : <span className="logo">A<i>Y</i>B</span>}</div>
        <label className="btn">{account.logo ? t('Ander logo') : t('Logo kiezen')}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { update({ logo: await shrinkLogo(f) }); onDone(); } }} /></label>
      </div>}
      {step.id === 'toestel' && <DeviceStep trade={tradeById(account.trade)!} value={account.deviceId} onChange={(id) => { set({ deviceId: id }); if (id !== 'sim-laser') onDone(); }} />}
      {step.id === 'bestelmail' && field(t('E-mailadres van uw leverancier'), 'orderEmail', { type: 'email', inputMode: 'email', placeholder: 'bestellingen@leverancier.be' })}
      {step.id === 'review' && field(t('Link voor reviews'), 'reviewUrl', { type: 'url', inputMode: 'url', placeholder: 'https://g.page/r/...' })}
      {warn && <div className="err">{warn}</div>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {step.id === 'bestelmail' && doneBtn(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(account.orderEmail ?? ''))}
        {step.id === 'review' && doneBtn(/^https?:\/\/\S+$/.test(account.reviewUrl ?? ''))}
        {['prijslijst', 'facturatie', 'ploegen', 'pincodes'].includes(step.id) && go(step.to)}
        {notNeeded}
        {!step.optional && later}
      </div>
    </div>
  );
}

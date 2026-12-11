import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore, type Account } from '../store';
import { effective } from '../lib/plans';
import { setupSteps } from '../lib/setup';
import type { Todo } from '../lib/todo';
import { usePlan } from './Gate';
import { MicButton } from './MicButton';
import { call, cloudOn, owner, type ApiError } from '../sync/cloud';
import { t, uiLang } from '../lib/ui';

type Action =
  | { kind: 'open'; label: string; path: string }
  | { kind: 'mail'; label: string; to: string; subject: string; body: string; customerId: string | null }
  | { kind: 'setting'; label: string; field: string; value: string };
interface Msg { role: 'user' | 'assistant'; text: string; actions?: Action[] }

const emailOk = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
const NUM: Record<string, [number, number]> = { paymentDays: [1, 120], deposit: [0, 100], leadDays: [0, 200], aftercareMonths: [1, 60] };

/** Wat een instelling-actie mag wijzigen, gecontroleerd in de app (de assistent stelt alleen voor). */
export function settingPatch(field: string, value: string): Partial<Account> | null {
  const v = value.trim();
  if (field === 'orderEmail' || field === 'accountantEmail') return emailOk(v) ? { [field]: v } : null;
  if (field === 'reviewUrl') return /^https:\/\/\S+$/.test(v) ? { reviewUrl: v } : null;
  const r = NUM[field];
  if (!r) return null;
  const n = Math.round(Number(v.replace(',', '.').replace(/[^\d.]/g, '')));
  return Number.isFinite(n) && n >= r[0] && n <= r[1] ? { [field]: n } : null;
}

/**
 * AYB-assistent op het startscherm, alleen in het pakket Bedrijf (en tijdens de proefperiode).
 * Stelt acties voor; de vakman tikt zelf op elke actie. Mails gaan via zijn eigen mailprogramma.
 */
export function Assistant({ todo }: { todo: Todo[] }) {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateAccount);
  const plan = usePlan();
  const nav = useNavigate();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [used, setUsed] = useState<Set<string>>(new Set());
  const [params, setParams] = useSearchParams();
  const box = useRef<HTMLElement>(null);
  const on = effective(plan) === 'bedrijf';
  // geopend vanuit de ochtendmelding: meteen alles laten klaarzetten
  useEffect(() => {
    if (!on || params.get('assistent') !== '1') return;
    setParams({}, { replace: true });
    setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    if (!msgs.length) ask(t('Zet mijn to-do\'s en mijn account in orde.'));
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null;
  const sess = cloudOn ? owner.get() : null;

  const known = new Set([...customers.map((c) => c.email), account.orderEmail, account.accountantEmail].filter(Boolean).map((e) => e!.toLowerCase()));
  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', text: q.trim() }];
    setMsgs(next); setTxt(''); setErr('');
    if (!sess) { setErr(t('Meld u online aan om de assistent te gebruiken.')); return; }
    setBusy(true);
    try {
      const setup = setupSteps(account, plan).filter((s) => !s.done).map((s) => ({ text: s.text, sub: s.sub, to: s.to }));
      const r = await call<{ text: string; actions: Action[] }>('/assistant', { body: {
        messages: next.map((m) => ({ role: m.role, text: m.actions?.length ? `${m.text}\n[${t('Voorgesteld')}: ${m.actions.map((a) => a.label).join('; ')}]` : m.text })),
        todo: todo.map((x) => ({ text: x.text, sub: x.sub, to: x.to })), setup, lang: uiLang() }, token: sess.token });
      const actions = r.actions.filter((a) => (a.kind === 'mail' ? known.has(a.to.toLowerCase()) : a.kind === 'setting' ? !!settingPatch(a.field, a.value) : true));
      setMsgs([...next, { role: 'assistant', text: r.text, actions }]);
    } catch (e) { setErr((e as ApiError).message); }
    setBusy(false);
  };
  const run = (a: Action, key: string) => {
    if (a.kind === 'open') { nav(a.path); return; }
    if (a.kind === 'mail') {
      window.location.href = `mailto:${encodeURIComponent(a.to)}?subject=${encodeURIComponent(a.subject)}&body=${encodeURIComponent(a.body)}`;
    } else {
      const p = settingPatch(a.field, a.value);
      if (p) update(p);
    }
    setUsed(new Set(used).add(key));
  };

  return (
    <section className="card assistant" ref={box}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div><div className="lbl" style={{ margin: 0 }}>{t('AYB-assistent')}</div>
          <small className="muted">{t('Zet uw to-do\'s en uw account in orde. U tikt zelf op elke actie: niets vertrekt vanzelf.')}</small></div>
        {!msgs.length && <button className="btn primary small" disabled={busy} onClick={() => ask(t('Zet mijn to-do\'s en mijn account in orde.'))}>{t('Alles in orde laten maken')}</button>}
      </div>
      {msgs.map((m, i) => (
        <div key={i} className={`ai-msg ${m.role}`}>
          <p>{m.text}</p>
          {!!m.actions?.length && <div className="ai-actions">
            {m.actions.map((a, j) => {
              const key = `${i}-${j}`, done = used.has(key);
              return (
                <button key={key} className={`btn small ${done ? 'ghost' : ''}`} onClick={() => run(a, key)}>
                  {done ? '✓ ' : ''}{a.label}{a.kind === 'mail' ? ` · ${t('mail')}` : a.kind === 'setting' ? ` · ${t('toepassen')}` : ' →'}
                </button>);
            })}
          </div>}
        </div>
      ))}
      {busy && <p className="muted ai-msg">{t('Even nadenken…')}</p>}
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ gap: 8 }}>
        <div className="mic-field" style={{ flex: 1 }}>
          <input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask(txt)} placeholder={t('Vraag iets, bv. welke facturen staan nog open?')} />
          <MicButton icon label={t('Inspreken')} onText={ask} />
        </div>
        <button className="btn" disabled={busy || !txt.trim()} onClick={() => ask(txt)}>{t('Vragen')}</button>
      </div>
    </section>
  );
}

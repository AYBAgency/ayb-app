import { useState } from 'react';
import { TRADES, tradeById, type LabourRate, type TradeId, type LabourMode } from '../data/trades';
import { useStore, type Country } from '../store';
import { DeviceStep } from '../components/DeviceStep';
import { newInboxCode } from '../lib/inbox';
import { call, cloudOn, owner, type ApiError } from '../sync/cloud';
import { checkCode, sendCode } from '../lib/verify';
import { offerBiometric } from '../lib/biometric';
import { askMicrophone, setMicMuted, type Perm } from '../lib/speech';
import { t as tx } from '../lib/ui';
import { LangPicker } from '../components/LangPicker';


// Prijzen en percentages staan op gangbare waarden per vak; de vakman past ze later aan bij Instellingen.
// Landcodes voor het telefoonnummer
const CODES = [['+32', '🇧🇪 +32'], ['+31', '🇳🇱 +31'], ['+33', '🇫🇷 +33'], ['+49', '🇩🇪 +49'], ['+352', '🇱🇺 +352'], ['+44', '🇬🇧 +44'], ['+34', '🇪🇸 +34'], ['+39', '🇮🇹 +39'], ['+351', '🇵🇹 +351'], ['+48', '🇵🇱 +48'], ['+40', '🇷🇴 +40'], ['+90', '🇹🇷 +90'], ['+212', '🇲🇦 +212'], ['+1', '🇺🇸 +1']] as const;
const STEP_KEY = 'ayb-onb-step';

const STEPS = [tx('Taal'), tx('Uw vak'), tx('Uw bedrijf'), tx('Meettoestel'), tx('Toestemming')];

/** signedIn: al ingelogd met een account zonder gegevens (bv. aangemaakt op getayb.io): enkel het bedrijf nog invullen. */
export function Onboarding({ onBack, signedIn }: { onBack?: () => void; signedIn?: string }) {
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // bevestigingscode per mail: voor welk adres is ze gevraagd / bevestigd
  const [codeFor, setCodeFor] = useState('');
  const [okFor, setOkFor] = useState('');
  const [vcode, setVcode] = useState('');
  const setAccount = useStore((s) => s.setAccount);
  // na het kiezen van een taal laadt de app opnieuw: dan meteen verder bij stap 2
  const [step, setStep] = useState(() => { try { const v = sessionStorage.getItem(STEP_KEY); sessionStorage.removeItem(STEP_KEY); return v ? Number(v) : 0; } catch { return 0; } });
  const [dial, setDial] = useState('+32');
  const [trade, setTrade] = useState<TradeId | undefined>();
  const [form, setForm] = useState({ name: '', company: '', vat: '', email: signedIn ?? '', phone: '', country: 'BE' as Country, service: '' });
  const [mode, setMode] = useState<LabourMode>('stuk');
  const [hourly, setHourly] = useState(50);
  const [rates, setRates] = useState<LabourRate[]>([]);
  const marginMaterial = 25, marginLabour = 0, deposit = 30, travel = 45;
  const [deviceId, setDeviceId] = useState('sim-laser');
  const [perm, setPerm] = useState<{ mic?: Perm; asking?: boolean }>({});
  const askAll = async () => {
    setPerm({ asking: true });
    const mic = await askMicrophone();
    if (mic === 'granted') setMicMuted(false);
    setPerm({ mic });
  };

  const t = tradeById(trade);
  const pickTrade = (id: TradeId) => {
    const tr = tradeById(id)!;
    setTrade(id);
    setMode(tr.defaultMode);
    setHourly(tr.hourly);
    setRates(tr.rates.map((r) => ({ ...r })));
    setTimeout(() => setStep(2), 250); // keuze gemaakt: vanzelf naar de volgende stap
  };
  const f = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const mail = form.email.trim().toLowerCase();
  const asking = cloudOn && !signedIn && codeFor === mail && okFor !== mail;
  const okEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim());
  const canNext = [true, !!trade, !!form.name.trim() && !!form.company.trim() && (!cloudOn || !!signedIn || (okEmail && pass.length >= 8)) && (!asking || vcode.length === 6), !!deviceId, true][step];

  /** Stap 3 → 4: eerst het e-mailadres bevestigen met een code. */
  const nextFromCompany = async () => {
    if (!cloudOn || signedIn || okFor === mail) { setStep(3); return; }
    setBusy(true); setErr('');
    try {
      if (codeFor !== mail) {
        if (await sendCode(mail)) { setCodeFor(mail); setVcode(''); }
        else { setOkFor(mail); setStep(3); }
      } else {
        await checkCode(mail, vcode); setOkFor(mail); setStep(3);
      }
    } catch (e) {
      if ((e as ApiError).status === 0) setStep(3); // geen internet: bij het aanmaken opnieuw
      else { setErr((e as Error).message); if ((e as ApiError).status === 410) setCodeFor(''); }
    }
    setBusy(false);
  };
  const resend = async () => { setErr(''); setVcode(''); try { await sendCode(mail); setErr(tx('Er is een nieuwe code verstuurd.')); } catch (e) { setErr((e as Error).message); } };

  const finish = async () => {
    // met de server: meteen een online account, zodat de ploeg en de klanten kunnen meedoen
    if (cloudOn && !signedIn) {
      setBusy(true); setErr('');
      try {
        const r = await call<{ token: string; code: string }>('/register', { body: { email: form.email.trim(), password: pass, name: form.name.trim() } });
        owner.set({ token: r.token, code: r.code, email: form.email.trim().toLowerCase(), rev: 0, seen: 0 });
        await offerBiometric(form.email.trim().toLowerCase(), pass);
      } catch (e) {
        setBusy(false);
        if ((e as { status?: number }).status !== 0) { setErr((e as Error).message); setStep(2); return; }
        // geen internet: gewoon verder, koppelen kan later bij Account
      }
    }
    const local = form.phone.trim().replace(/^0+/, '');
    setAccount({
      ...form, phone: local ? (local.startsWith('+') ? local : `${dial} ${local}`) : '', trade: trade!, labourMode: mode, hourly, rates, marginMaterial, marginLabour,
      deposit, travel, deviceId, inboxCode: newInboxCode(form.company), createdAt: Date.now(),
    });
  };

  return (
    <div className="onb">
      <aside>
        <div className="logo">A<i>Y</i>B</div>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>
              <b>{i < step ? '✓' : i + 1}</b><span>{s}</span>
            </li>
          ))}
        </ol>
        {onBack && <button className="linkbtn" style={{ justifySelf: 'start', textAlign: 'left' }} onClick={onBack}>{tx('← Terug naar aanmelden')}</button>}
        <p className="muted" style={{ fontSize: 13, marginTop: 'auto' }}>{tx('Alles wat u hier invult, kan u later altijd aanpassen bij Instellingen.')}</p>
      </aside>

      <main>
        {step === 0 && (
          <>
            <div><div className="eyebrow">{tx('Stap 1 van 5')}</div><h1>{tx('Kies uw taal')}</h1>
              <p className="muted">{tx('De app, de knoppen en het inspreken bij het meten komen in deze taal. U kan dit altijd aanpassen bij Instellingen.')}</p></div>
            <LangPicker big onPick={() => { try { sessionStorage.setItem('ayb-welkom', signedIn ? `afmaken:${signedIn}` : 'nieuw'); sessionStorage.setItem(STEP_KEY, '1'); } catch { /* geen opslag */ } }} onSame={() => setStep(1)} />
          </>
        )}

        {step === 1 && (
          <>
            <div><div className="eyebrow">{tx('Stap 2 van 5')}</div><h1>{tx('Wat is uw vak?')}</h1>
              <p className="muted">{tx('U krijgt enkel wat u nodig hebt. Een dakdekker ziet een 3D-dak, de andere vakken een plattegrond.')}</p></div>
            <div className="grid2 trade-grid">
              {TRADES.map((tr) => (
                <button key={tr.id} className={'choice' + (trade === tr.id ? ' on' : '')} onClick={() => pickTrade(tr.id)}>
                  <span className="tag gold">{tr.module === '3d-dak' ? tx('3D-dak') : tx('Plattegrond')}</span>
                  <h3>{tr.name}</h3>
                  <span className="muted">{tr.description}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div><div className="eyebrow">{tx('Stap 3 van 5')}</div><h1>{tx('Uw bedrijf')}</h1>
              <p className="muted">{tx('Dit komt op uw offertes en facturen.')}</p></div>
            <div className="grid2">
              <label className="field"><span>{tx('Uw naam')}</span><input className="input" value={form.name} onChange={f('name')} placeholder={tx('Jan Peeters')} /></label>
              <label className="field"><span>{tx('Bedrijfsnaam')}</span><input className="input" value={form.company} onChange={f('company')} placeholder={tx('Peeters {v}', { v: t?.name ?? '' })} /></label>
              <label className="field"><span>{form.country === 'BE' ? tx('Ondernemingsnummer') : tx('KvK- of btw-nummer')}</span>
                <input className="input" value={form.vat} onChange={f('vat')} placeholder={form.country === 'BE' ? tx('BE 0123.456.789') : tx('NL123456789B01')} /></label>
              <label className="field"><span>{tx('Land')}</span>
                <div className="seg">{(['BE', 'NL'] as Country[]).map((c) => (
                  <button key={c} className={form.country === c ? 'on' : ''} onClick={() => { setForm({ ...form, country: c }); if (!form.phone) setDial(c === 'BE' ? '+32' : '+31'); }}>{c === 'BE' ? tx('België') : tx('Nederland')}</button>))}
                </div></label>
              <label className="field"><span>{tx('E-mail')}</span><input className="input" type="email" value={form.email} onChange={f('email')} readOnly={!!signedIn} /></label>
              <label className="field"><span>{tx('Telefoon')}</span>
                <div className="phone-row">
                  <select className="input" aria-label={tx('Landcode')} value={dial} onChange={(e) => setDial(e.target.value)}>{CODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <input className="input" type="tel" inputMode="tel" autoComplete="tel-national" value={form.phone} onChange={f('phone')} placeholder={dial === '+31' ? '6 12345678' : '470 12 34 56'} />
                </div></label>
              {cloudOn && !signedIn && <label className="field"><span>{tx('Kies een wachtwoord (minstens 8 tekens)')}</span><input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></label>}
            </div>
            {cloudOn && <span className="muted" style={{ fontSize: 13, marginTop: -8 }}>{tx('Met uw e-mail en wachtwoord meldt u zich ook aan op een ander toestel. Uw gegevens worden veilig bewaard.')}</span>}
            {asking && <div className="card code-ask">
              <b>{tx('Bevestig uw e-mailadres')}</b>
              <span className="muted">{tx('We stuurden een code van 6 cijfers naar {e}. Vul ze hier in.', { e: mail })}</span>
              <input className="input mono code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={vcode} autoFocus
                onChange={(e) => setVcode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" aria-label={tx('Code uit de mail')} />
              <button className="linkbtn" style={{ justifySelf: 'start' }} onClick={resend}>{tx('Geen mail gekregen? Nieuwe code sturen')}</button>
            </div>}
            {err && <div className="err">{err}</div>}
          </>
        )}

        {step === 3 && t && (
          <>
            <div><div className="eyebrow">{tx('Stap 4 van 5')}</div><h1>{tx('Met welk toestel meet u?')}</h1>
              <p className="muted">{tx('Elke laser met Bluetooth werkt met AYB. Hebt u nog geen toestel? Kies de testlaser of zelf ingeven: u kan later altijd een toestel toevoegen.')}</p></div>
            <DeviceStep trade={t} value={deviceId} onChange={setDeviceId} />
          </>
        )}

        {step === 4 && (
          <>
            <div><div className="eyebrow">{tx('Stap 5 van 5')}</div><h1>{tx('Toestemming')}</h1>
              <p className="muted">{tx('AYB vraagt één keer toegang tot de microfoon. Zo kan u tijdens het meten gewoon spreken: zeg de maat en ze staat erin, zonder te typen.')}</p></div>
            <div className="perm-list">
              {([['mic', '🎙️', tx('Microfoon'), tx('Maten, wensen en afspraken inspreken. Bij het meten luistert AYB vanzelf; u kan de microfoon altijd uitzetten.')],
] as const).map(([k, icon, title, sub]) => {
                const v = perm[k];
                return (
                  <div key={k} className="perm">
                    <span className="perm-icon">{icon}</span>
                    <div><b>{title}</b><div className="muted" style={{ fontSize: 13 }}>{sub}</div></div>
                    <span className={'tag' + (v === 'granted' ? ' ok' : v === 'denied' ? ' bad' : '')}>
                      {v === 'granted' ? tx('Toegestaan') : v === 'denied' ? tx('Geweigerd') : v === 'unavailable' ? tx('Niet beschikbaar') : perm.asking ? tx('Even geduld…') : tx('Nog vragen')}</span>
                  </div>
                );
              })}
            </div>
            {!perm.mic && <button className="btn primary" disabled={perm.asking} onClick={askAll}>{tx('Toestemming geven')}</button>}
            {perm.mic === 'denied' && <span className="muted" style={{ fontSize: 13 }}>{tx('Geweigerd? U kan het later aanzetten bij de instellingen van de tablet, onder AYB.')}</span>}
            {perm.mic === 'unavailable' && <span className="muted" style={{ fontSize: 13 }}>{import.meta.env.VITE_DEMO ? tx('In deze preview kan de app dit niet vragen. In de app op de tablet verschijnt hier de vraag van de tablet zelf.') : tx('Dit toestel gaf geen toegang. U kan wel gewoon typen.')}</span>}
          </>
        )}

        <div className="onb-foot">
          <button className="btn" onClick={() => (step ? setStep(step - 1) : onBack?.())} style={{ visibility: step || onBack ? 'visible' : 'hidden' }}>{tx('Terug')}</button>
          {step < 4
            ? <button className="btn primary" disabled={!canNext || busy} onClick={() => (step === 2 ? nextFromCompany() : setStep(step + 1))}>{busy && step === 2 ? tx('Even geduld…') : asking && step === 2 ? tx('Bevestigen') : tx('Volgende')}</button>
            : <button className="btn primary" disabled={!canNext || busy} onClick={finish}>{busy ? tx('Even geduld…') : tx('Account aanmaken')}</button>}
        </div>
      </main>
    </div>
  );
}


import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSR } from '@capacitor-community/speech-recognition';
import { SPEECH_LOCALE, uiLang } from './ui';

/**
 * Inspreken, op drie manieren:
 * - in de app op iPad/Android: de spraakherkenning van het toestel (plugin);
 * - in de preview op claude.ai: de dicteerfunctie van die pagina;
 * - in de browser: Web Speech (Chrome, Edge, Safari).
 * Waar niets werkt, verdwijnt de microfoonknop en typt men gewoon.
 */

export interface Dictation { stop: () => void }
export interface DictateOpts {
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  onEnd: (error?: string) => void;
}

/** Taal van de spraakherkenning: volgt de taal van de app. */
const LANG_NOW = () => SPEECH_LOCALE[uiLang()];

/* ---------- Web Speech ---------- */
type Rec = {
  lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void; onerror: (e: { error?: string }) => void;
};
const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
const WebSR = W.SpeechRecognition ?? W.webkitSpeechRecognition;

/* ---------- Dicteren in de preview op claude.ai ---------- */
type ClaudeDictation = {
  start: () => Promise<unknown>; stop: () => Promise<unknown>;
  onPartial: (f: (e: { text: string }) => void) => unknown;
  onFinal: (f: (e: { text: string }) => void) => unknown;
  onState: (f: (e: { state: string; reason?: string }) => void) => unknown;
};
let claudeDict: ClaudeDictation | null = null;
const listeners = new Set<() => void>();
const claudeHandlers: { cur: DictateOpts | null } = { cur: null };

if (import.meta.env?.VITE_DEMO) {
  const cl = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
  cl?.use?.('dictation').then((d) => {
    if (!d) return;
    claudeDict = d as ClaudeDictation;
    // één keer inschrijven; de huidige ontvanger wisselt per knop
    claudeDict.onPartial(({ text }) => claudeHandlers.cur?.onPartial?.(text));
    claudeDict.onFinal(({ text }) => claudeHandlers.cur?.onFinal(text));
    claudeDict.onState(({ state }) => {
      if (state === 'idle' && claudeHandlers.cur) { const h = claudeHandlers.cur; claudeHandlers.cur = null; h.onEnd(); }
    });
    listeners.forEach((f) => f());
  }, () => {});
}

const native = Capacitor.isNativePlatform();

export function canDictate() {
  return native || !!claudeDict || !!WebSR;
}

/** Laat een component weten wanneer inspreken beschikbaar wordt (de preview meldt dat iets later). */
export function onDictationReady(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

/** Start inspreken. Moet rechtstreeks vanuit een tik op een knop komen. */
export function dictate(o: DictateOpts): Dictation {
  if (native) return nativeDictate(o);
  if (claudeDict) {
    const d = claudeDict;
    claudeHandlers.cur = o;
    d.start().catch((e: { code?: string }) => {
      if (claudeHandlers.cur === o) { claudeHandlers.cur = null; o.onEnd(e?.code === 'not_granted' ? 'geweigerd' : 'mislukt'); }
    });
    return { stop: () => { void d.stop().catch(() => {}); } };
  }
  if (WebSR) {
    const r = new WebSR();
    r.lang = LANG_NOW(); r.continuous = false; r.interimResults = true;
    let ended = false;
    const end = (err?: string) => { if (!ended) { ended = true; o.onEnd(err); } };
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) o.onFinal(res[0].transcript); else interim += res[0].transcript;
      }
      if (interim) o.onPartial?.(interim);
    };
    r.onerror = (e) => end(e.error === 'not-allowed' ? 'geweigerd' : e.error === 'no-speech' ? undefined : 'mislukt');
    r.onend = () => end();
    try { r.start(); } catch { end('mislukt'); }
    return { stop: () => r.stop() };
  }
  o.onEnd('niet');
  return { stop: () => {} };
}

/*
 * Op iPhone/iPad mag de microfoon nooit starten voordat de vorige helemaal gestopt is,
 * anders kan de app crashen. Daarom gaat elke start en stop netjes na elkaar in een rij.
 */
let nativeQueue: Promise<unknown> = Promise.resolve();
function inQueue<T>(f: () => Promise<T>): Promise<T> {
  const p = nativeQueue.then(f, f);
  nativeQueue = p.catch(() => {});
  return p;
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function nativeDictate(o: DictateOpts): Dictation {
  let last = '';
  let done = false;
  let started = false;
  let silence: ReturnType<typeof setTimeout> | undefined;
  const handles: { remove: () => Promise<void> }[] = [];
  const finish = (err?: string) => {
    if (done) return;
    done = true;
    clearTimeout(silence);
    handles.splice(0).forEach((h) => void h.remove().catch(() => {}));
    if (last && !err) o.onFinal(last);
    o.onEnd(err);
  };
  const stop = () => {
    if (done) return;
    const wasStarted = started;
    finish();
    // stoppen in de rij: de volgende start wacht tot de microfoon echt vrij is
    if (wasStarted) void inQueue(async () => { await NativeSR.stop().catch(() => {}); await pause(400); });
  };
  void inQueue(async () => {
    if (done) return; // al gestopt voor hij kon beginnen
    try {
      const p = await NativeSR.checkPermissions();
      if (p.speechRecognition !== 'granted') {
        const r = await NativeSR.requestPermissions();
        if (r.speechRecognition !== 'granted') return finish('geweigerd');
      }
      if (done) return;
      const { listening } = await NativeSR.isListening().catch(() => ({ listening: false }));
      if (listening) { await NativeSR.stop().catch(() => {}); await pause(400); }
      handles.push(await NativeSR.addListener('partialResults', ({ matches }) => {
        if (done || !matches?.[0]) return;
        last = matches[0];
        o.onPartial?.(last);
        // even stil na een zin = klaar
        clearTimeout(silence);
        silence = setTimeout(stop, 1400);
      }));
      handles.push(await NativeSR.addListener('listeningState', ({ status }) => { if (status === 'stopped' && started) finish(); }));
      if (done) { handles.splice(0).forEach((h) => void h.remove().catch(() => {})); return; }
      started = true;
      await NativeSR.start({ language: LANG_NOW(), maxResults: 1, partialResults: true, popup: false });
      // niets gezegd: na een halve minuut rustig herbeginnen (iOS luistert maximaal een minuut)
      if (!silence) silence = setTimeout(stop, 30000);
    } catch {
      if (started) { await NativeSR.stop().catch(() => {}); await pause(400); }
      finish('mislukt');
    }
  });
  return { stop };
}

/* ---------- Gesproken maten (Nederlands, Frans, Engels) ---------- */

const UNITS: Record<string, number> = {
  nul: 0, een: 1, één: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9,
  tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, zeventien: 17, achttien: 18, negentien: 19,
};
const TENS: Record<string, number> = { twintig: 20, dertig: 30, veertig: 40, vijftig: 50, zestig: 60, zeventig: 70, tachtig: 80, negentig: 90 };
/** Frans (ook Belgisch: septante, huitante, nonante) en Engels. */
const OTHER: Record<string, number> = {
  zéro: 0, zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40,
  cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90, cent: 100, cents: 100,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

/** Telwoorden na elkaar samenvoegen: "quatre vingt dix" 90, "two hundred thirty" 230, "vingt-deux" 22. */
function combine(parts: number[]): number | null {
  let cur = 0, last = -1;
  for (const n of parts) {
    if (n === 100) { cur = (cur || 1) * 100; }
    else if (n === 20 && cur > 1 && cur < 10 && last === cur) { cur *= 20; } // quatre-vingt
    else if (cur === 0 || (last >= 10 && n < last) || (last % 100 === 0 && n < 100) || (cur % 10 === 0 && n < 10) || (cur === 60 || cur === 80) && n < 20) { cur += n; }
    else return null;
    last = n;
  }
  return cur;
}

/** Eén telwoord (tot 999) naar een getal, of null. */
function word(w: string): number | null {
  if (w in UNITS) return UNITS[w];
  if (w in TENS) return TENS[w];
  if (w in OTHER) return OTHER[w];
  if (w === 'honderd') return 100;
  let m = w.match(/^(.*?)honderd(.*)$/);
  if (m) {
    const h = m[1] ? word(m[1]) : 1;
    const rest = m[2] ? word(m[2]) : 0;
    return h != null && h < 10 && rest != null && rest < 100 ? h * 100 + rest : null;
  }
  m = w.match(/^(een|één|twee|drie|vier|vijf|zes|zeven|acht|negen)(?:en|ën)(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig)$/);
  if (m) return UNITS[m[1]] + TENS[m[2]];
  if (w.includes('-')) { // vingt-deux, quatre-vingt-dix, twenty-one
    const ps = w.split('-').filter((p) => p && p !== 'et').map((p) => OTHER[p] ?? null);
    return ps.length && ps.every((p) => p != null) ? combine(ps as number[]) : null;
  }
  return null;
}

/** Zet telwoorden om naar cijfers, "komma" / "virgule" / "point" naar een komma. */
export function normalizeSpoken(text: string): string {
  const toks = text.toLowerCase()
    .replace(/(\d)\s*[.,]\s*(\d)/g, '$1,$2')
    .replace(/\b(vingt|trente|quarante|cinquante|soixante)\s+et\s+(un|une|onze)\b/g, '$1-$2')
    .split(/\s+/)
    .map((t) => t.replace(/[.!?;:]$/, ''));
  const out: string[] = [];
  let run: number[] = [];
  const flush = () => {
    if (!run.length) return;
    // lukt samenvoegen niet, dan elk getal apart
    const c = run.length > 1 ? combine(run) : run[0];
    if (c != null) out.push(String(c)); else out.push(...run.map(String));
    run = [];
  };
  for (const w of toks) {
    if (w === 'komma' || w === 'punt' || w === 'virgule' || w === 'point' || w === 'comma') { flush(); out.push(','); continue; }
    const n = word(w);
    if (n == null) { flush(); out.push(w); continue; }
    run.push(n);
  }
  flush();
  return out.join(' ').replace(/(\d+)\s*,\s*(\d+)/g, '$1,$2');
}

const M = '(?:meters?|metres?|mètres?|m)';
const CM = '(?:centimeters?|centimetres?|centimètres?|cm)';
const MM = '(?:millimeters?|millimetres?|millimètres?|mm)';

/**
 * Een gesproken maat naar meter. Voorbeelden:
 * "vier komma twee" 4,2 · "4,20 m" 4,2 · "vier meter twintig" 4,2 · "drie meter vijf" 3,05 ·
 * "420 centimeter" 4,2 · "3450 millimeter" 3,45 · "vier en een halve meter" 4,5 · "zeshonderd" 6 (cm) ·
 * "quatre mètres vingt" 4,2 · "trois virgule cinq" 3,5 · "four point two" 4,2 · "two and a half metres" 2,5.
 */
export function spokenMeters(text: string): number | null {
  const t = normalizeSpoken(text);
  const num = (s: string) => Number(s.replace(',', '.'));
  let m = t.match(new RegExp(`(\\d+(?:,\\d+)?)\\s*${MM}(?![a-zé])`));
  if (m) return round(num(m[1]) / 1000);
  m = t.match(new RegExp(`(\\d+(?:,\\d+)?)\\s*${CM}(?![a-zé])`));
  if (m) return round(num(m[1]) / 100);
  m = t.match(new RegExp(`(\\d+)\\s*${M}(?![a-zé])\\s*(?:en\\s*|et\\s*|and\\s*)?(\\d{1,3})\\b`));
  if (m) return round(Number(m[1]) + Number(m[2]) / (m[2].length === 3 ? 1000 : 100));
  m = t.match(/(\d+)\s*(?:meters?|metres?|mètres?\s*)?(?:en|et|and)?\s*(?:een\s*|a\s*|1\s*)?(?:half|halve|demie?)\b/);
  if (m) return round(Number(m[1]) + 0.5);
  m = t.match(/(\d+,\d+)/);
  if (m) return round(num(m[1]));
  m = t.match(/(\d+)/);
  if (m) {
    const n = Number(m[1]);
    if (n <= 0) return null;
    return round(n <= 40 ? n : n < 1000 ? n / 100 : n / 1000);
  }
  return null;
}

/** Hoek in graden uit "35 graden" / "vijfendertig graden" / "trente-cinq degrés" / "35 degrees". */
export function spokenDegrees(text: string): number | null {
  const m = normalizeSpoken(text).match(DEG);
  return m ? Number(m[1]) : null;
}
export const DEG = /(\d+)\s*(?:graden|degrés|degres|degrees|°)/;

/** Gesproken opdrachten bij het meten, in de drie talen. */
export const SAY = {
  left: /links|gauche|\bleft\b/,
  right: /rechts|droite|\bright\b/,
  close: /sluit|ferme|\bclose\b/,
  offset: /vanaf|hoek|depuis|\bcoin\b|\bangle\b|\bfrom\b|corner/,
  width: /breed|largeur|\bwidth\b|\bwide\b/,
  height: /hoog|hauteur|height|\bhigh\b/,
  length: /lengte|\blang\b|longueur|\blong\b|length/,
  add: /toevoeg|klaar|volgende|ajout|suivant|termin|\badd\b|\bnext\b|\bdone\b/,
  /** woorden die geen maat zijn, weg voor het lezen van het getal */
  words: /hoogte|breedte|lengte|\blang\b|vanaf|hoek|hauteur|largeur|longueur|depuis|\bcoin\b|\bangle\b|height|width|length|\bfrom\b|corner/gi,
  covering: { pannen: /pan|tuile|\btiles?\b/, leien: /lei|ardoise|slate/, plat: /plat|\bflat\b/, zink: /zink|zinc/ } as Record<string, RegExp>,
};

const round = (n: number) => (isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null);

/* ---------- Toestemming bij het aanmaken van het account ---------- */

export type Perm = 'granted' | 'denied' | 'unavailable';

async function media(kind: 'audio'): Promise<Perm> {
  if (!navigator.mediaDevices?.getUserMedia) return 'unavailable';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: kind === 'audio' });
    s.getTracks().forEach((t) => t.stop()); // alleen toestemming vragen, niets opnemen
    return 'granted';
  } catch (e) {
    const n = (e as { name?: string }).name;
    return n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'unavailable';
  }
}

/** Microfoon + spraakherkenning. */
export async function askMicrophone(): Promise<Perm> {
  if (native) {
    try {
      const r = await NativeSR.requestPermissions();
      if (r.speechRecognition !== 'granted') return 'denied';
    } catch { return 'unavailable'; }
  }
  return media('audio');
}

/* ---------- Altijd luisteren tijdens het meten ---------- */
const MUTE_KEY = 'ayb-mic-uit';
export function micMuted() { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } }
export function setMicMuted(v: boolean) { try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch { /* niets */ } }

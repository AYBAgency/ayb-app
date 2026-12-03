import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSR } from '@capacitor-community/speech-recognition';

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

const LANG = 'nl-BE';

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

if (import.meta.env.VITE_DEMO) {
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
    r.lang = LANG; r.continuous = false; r.interimResults = true;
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

function nativeDictate(o: DictateOpts): Dictation {
  let last = '';
  let done = false;
  let silence: ReturnType<typeof setTimeout> | undefined;
  const handles: { remove: () => Promise<void> }[] = [];
  const finish = (err?: string) => {
    if (done) return;
    done = true;
    clearTimeout(silence);
    handles.forEach((h) => void h.remove());
    if (last && !err) o.onFinal(last);
    o.onEnd(err);
  };
  const stop = () => { void NativeSR.stop().catch(() => {}); finish(); };
  (async () => {
    try {
      const p = await NativeSR.checkPermissions();
      if (p.speechRecognition !== 'granted') {
        const r = await NativeSR.requestPermissions();
        if (r.speechRecognition !== 'granted') return finish('geweigerd');
      }
      handles.push(await NativeSR.addListener('partialResults', ({ matches }) => {
        if (!matches?.[0]) return;
        last = matches[0];
        o.onPartial?.(last);
        // even stil = klaar
        clearTimeout(silence);
        silence = setTimeout(stop, 1600);
      }));
      handles.push(await NativeSR.addListener('listeningState', ({ status }) => { if (status === 'stopped') finish(); }));
      const res = await NativeSR.start({ language: LANG, maxResults: 1, partialResults: true, popup: false });
      if (res?.matches?.[0]) last = res.matches[0];
      if (!silence) silence = setTimeout(stop, 8000); // niets gezegd
    } catch {
      finish('mislukt');
    }
  })();
  return { stop };
}

/* ---------- Gesproken maten ---------- */

const UNITS: Record<string, number> = {
  nul: 0, een: 1, één: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9,
  tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, zeventien: 17, achttien: 18, negentien: 19,
};
const TENS: Record<string, number> = { twintig: 20, dertig: 30, veertig: 40, vijftig: 50, zestig: 60, zeventig: 70, tachtig: 80, negentig: 90 };

/** Eén Nederlands telwoord (tot 999) naar een getal, of null. */
function word(w: string): number | null {
  if (w in UNITS) return UNITS[w];
  if (w in TENS) return TENS[w];
  if (w === 'honderd') return 100;
  let m = w.match(/^(.*?)honderd(.*)$/);
  if (m) {
    const h = m[1] ? word(m[1]) : 1;
    const rest = m[2] ? word(m[2]) : 0;
    return h != null && h < 10 && rest != null && rest < 100 ? h * 100 + rest : null;
  }
  m = w.match(/^(een|één|twee|drie|vier|vijf|zes|zeven|acht|negen)(?:en|ën)(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig)$/);
  if (m) return UNITS[m[1]] + TENS[m[2]];
  return null;
}

/** Zet telwoorden om naar cijfers, "komma" naar een komma. */
export function normalizeSpoken(text: string): string {
  return text.toLowerCase()
    .replace(/(\d)\s*[.,]\s*(\d)/g, '$1,$2')
    .split(/\s+/)
    .map((t) => {
      const w = t.replace(/[.!?;:]$/, '');
      if (w === 'komma' || w === 'punt') return ',';
      const n = word(w);
      return n == null ? w : String(n);
    })
    .join(' ')
    .replace(/(\d+)\s*,\s*(\d+)/g, '$1,$2');
}

/**
 * Een gesproken maat naar meter. Voorbeelden:
 * "vier komma twee" 4,2 · "4,20 m" 4,2 · "vier meter twintig" 4,2 · "drie meter vijf" 3,05 ·
 * "420 centimeter" 4,2 · "3450 millimeter" 3,45 · "vier en een halve meter" 4,5 · "zeshonderd" 6 (cm).
 */
export function spokenMeters(text: string): number | null {
  const t = normalizeSpoken(text);
  const num = (s: string) => Number(s.replace(',', '.'));
  let m = t.match(/(\d+(?:,\d+)?)\s*(?:millimeter|mm)\b/);
  if (m) return round(num(m[1]) / 1000);
  m = t.match(/(\d+(?:,\d+)?)\s*(?:centimeter|cm)\b/);
  if (m) return round(num(m[1]) / 100);
  m = t.match(/(\d+)\s*(?:meter|m)\s*(?:en\s*)?(\d{1,3})\b/);
  if (m) return round(Number(m[1]) + Number(m[2]) / (m[2].length === 3 ? 1000 : 100));
  m = t.match(/(\d+)\s*(?:en\s*)?(?:een\s*|1\s*)?(?:half|halve)/);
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

/** Hoek in graden uit "35 graden" / "vijfendertig graden". */
export function spokenDegrees(text: string): number | null {
  const m = normalizeSpoken(text).match(/(\d+)\s*(?:graden|°)/);
  return m ? Number(m[1]) : null;
}

const round = (n: number) => (isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null);

/* ---------- Toestemming bij het aanmaken van het account ---------- */

export type Perm = 'granted' | 'denied' | 'unavailable';

async function media(kind: 'audio' | 'video'): Promise<Perm> {
  if (!navigator.mediaDevices?.getUserMedia) return 'unavailable';
  try {
    const s = await navigator.mediaDevices.getUserMedia(kind === 'audio' ? { audio: true } : { video: true });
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

/** Camera (voor scannen en markers; AYB neemt geen foto's). */
export function askCamera(): Promise<Perm> { return media('video'); }

/* ---------- Altijd luisteren tijdens het meten ---------- */
const MUTE_KEY = 'ayb-mic-uit';
export function micMuted() { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } }
export function setMicMuted(v: boolean) { try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch { /* niets */ } }

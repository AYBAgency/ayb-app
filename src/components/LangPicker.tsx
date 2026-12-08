import { setUiLang, uiLang, UI_LANGS, type UiLang } from '../lib/ui';

/** Taal van de app kiezen: Nederlands, Français, English. De app laadt daarna opnieuw in die taal. */
export function LangPicker({ short, big, onPick, onSame }: { short?: boolean; big?: boolean; onPick?: () => void; onSame?: () => void }) {
  const cur = uiLang();
  return (
    <div className={'seg lang-pick' + (big ? ' big' : '')} role="group" aria-label="Taal · Langue · Language">
      {(Object.keys(UI_LANGS) as UiLang[]).map((l) => (
        <button key={l} lang={l} className={cur === l ? 'on' : ''} aria-pressed={cur === l} onClick={() => { if (l === cur) { onSame?.(); return; } onPick?.(); setUiLang(l); }}>
          {short ? l.toUpperCase() : UI_LANGS[l]}
        </button>
      ))}
    </div>
  );
}

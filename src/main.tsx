import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { Intro } from './components/Intro';
import { startLaserDetection } from './devices/detect';
import { useStore } from './store';
import { setBundledSites } from './lib/site';
import { justSwitchedLang, uiLang } from './lib/ui';
import { initTheme } from './lib/theme';
import { inPreview, loadExampleSites } from './lib/preview';

initTheme();
startLaserDetection();
// demo: elke keer opnieuw van bij het begin (animatie, aanmelden, dashboard)
const langSwitch = justSwitchedLang(); // na het wisselen van taal: gewoon verder waar men was
if (import.meta.env.VITE_DEMO && !langSwitch) useStore.getState().reset();
// demo: luchtfoto en hoogtes van de voorbeeldklanten zitten in de app (de preview mag niet naar buiten)
// demo: voor de automatische schermafbeeldingen (scripts/google3d-check.cjs)
if (import.meta.env.VITE_DEMO) (window as unknown as { __ayb: typeof useStore }).__ayb = useStore;
if (import.meta.env.VITE_DEMO) setBundledSites(import('./lib/demoSites').then((m) => m.loadDemoSite));
// oprichter bekijkt een sector met voorbeeldklanten: ook dan alleen de verzonnen voorbeeldhuizen
else if (inPreview()) loadExampleSites();

function Root() {
  // bij elke start van de app; niet opnieuw bij herladen binnen dezelfde sessie
  // in de demo altijd tonen, in de app één keer per sessie
  const [intro, setIntro] = useState(() => { try { return !langSwitch && (!!import.meta.env.VITE_DEMO || !sessionStorage.getItem('ayb-intro')); } catch { return true; } });
  const done = () => { setIntro(false); try { sessionStorage.setItem('ayb-intro', '1'); } catch { /* geen opslag */ } };
  // "Animatie opnieuw" op het aanmeldscherm
  useEffect(() => { const f = () => setIntro(true); addEventListener('ayb-intro', f); return () => removeEventListener('ayb-intro', f); }, []);
  // nieuwe taal zonder opnieuw te laden (als het toestel niets kan bewaren)
  const [lang, setLang] = useState(uiLang);
  useEffect(() => { const f = () => setLang(uiLang()); addEventListener('ayb-taal', f); return () => removeEventListener('ayb-taal', f); }, []);
  return <><App key={lang} />{intro && <Intro onDone={done} />}</>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);

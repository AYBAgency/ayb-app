import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { Intro } from './components/Intro';
import { startLaserDetection } from './devices/detect';

startLaserDetection();

function Root() {
  // bij elke start van de app; niet opnieuw bij herladen binnen dezelfde sessie
  // in de demo altijd tonen, in de app één keer per sessie
  const [intro, setIntro] = useState(() => { try { return !!import.meta.env.VITE_DEMO || !sessionStorage.getItem('ayb-intro'); } catch { return true; } });
  const done = () => { setIntro(false); try { sessionStorage.setItem('ayb-intro', '1'); } catch { /* geen opslag */ } };
  return <><App />{intro && <Intro onDone={done} />}</>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);

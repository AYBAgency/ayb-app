import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { cloudOn, crewSess, owner } from './sync/cloud';
import { CrewApp, PublicPortal } from './screens/Remote';
import { Gate } from './components/Gate';
import { CloudSync } from './components/CloudSync';
import { PreviewBar } from './components/SectorPreview';
import { useStore } from './store';
import { Welkom } from './screens/Welkom';
import { Shell } from './components/Shell';
import { Start } from './screens/Start';
import { Klanten } from './screens/Klanten';
import { Instellingen } from './screens/Instellingen';
import { Abonnement } from './screens/Abonnement';
import { Account } from './screens/Account';
import { Beheer } from './screens/Beheer';
import { Werf } from './screens/Werf';
import { Meten } from './screens/Meten';
import { Wensen } from './screens/Wensen';
import { Offerte } from './screens/Offerte';
import { Offertes } from './screens/Offertes';
import { Leveranciers } from './screens/Leveranciers';
import { NieuweKlus } from './screens/NieuweKlus';
import { Dashboard } from './screens/Dashboard';
import { Betalingen } from './screens/Betalingen';
import { Afronding } from './screens/Afronding';
import { Factuur } from './screens/Factuur';
import { Premies } from './screens/Premies';
import { Planning } from './screens/Planning';
import { Nazorg } from './screens/Nazorg';
import { Maquettes, Maquette } from './screens/Maquettes';
import { Meerwerk } from './screens/Meerwerk';
import { Uren } from './screens/Uren';
import { Ploeg } from './screens/Ploeg';
import { Portaal } from './screens/Portaal';
import { Boekhouding } from './screens/Boekhouding';
import { Profiel } from './screens/Profiel';
import { Instellen } from './screens/Instellen';

export default function App() {
  const account = useStore((s) => s.account);
  const [hash, setHash] = useState(location.hash);
  const [crew, setCrew] = useState(() => !!crewSess.get());
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const link = hash.match(/^#\/k\/([\w-]+)/);
  if (link) return <PublicPortal token={link[1]} />; // klant via zijn link
  if (crew) return <CrewApp onLogout={() => setCrew(false)} />; // ploeg met eigen login
  // de echte app werkt alleen aangemeld: oude gegevens zonder online account (bv. de vroegere demo) tonen het aanmeldscherm
  if (!account || (cloudOn && !import.meta.env.VITE_DEMO && !owner.get())) return <Welkom onCrew={() => setCrew(true)} />;
  return (
    <HashRouter>
      <div className="safe-top" aria-hidden />
      <CloudSync />
      <PreviewBar />
      <Routes>
        <Route path="ploeg" element={<Gate bare><Ploeg /></Gate>} />
        <Route path="portaal" element={<Gate bare><Portaal /></Gate>} />
        <Route path="portaal/:id" element={<Gate bare><Portaal /></Gate>} />
        <Route element={<Shell />}>
          <Route index element={<Start />} />
          <Route path="nieuw" element={<NieuweKlus />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="klanten" element={<Klanten />} />
          <Route path="klant/:id" element={<Werf />} />
          <Route path="klant/:id/profiel" element={<Profiel />} />
          <Route path="klant/:id/meten" element={<Meten />} />
          <Route path="klant/:id/wensen" element={<Wensen />} />
          <Route path="klant/:id/offerte" element={<Offerte />} />
          <Route path="offertes" element={<Offertes />} />
          <Route path="betalingen" element={<Betalingen />} />
          <Route path="premies" element={<Premies />} />
          <Route path="boekhouding" element={<Boekhouding />} />
          <Route path="planning" element={<Planning />} />
          <Route path="nazorg" element={<Nazorg />} />
          <Route path="meerwerk" element={<Meerwerk />} />
          <Route path="uren" element={<Uren />} />
          <Route path="factuur/:id/:nr" element={<Factuur />} />
          <Route path="afronding/:id" element={<Afronding />} />
          <Route path="maquettes" element={<Maquettes />} />
          <Route path="maquette/:id" element={<Maquette />} />
          <Route path="leveranciers" element={<Leveranciers />} />
          <Route path="instellingen" element={<Instellingen />} />
          <Route path="instellen" element={<Instellen />} />
          <Route path="account" element={<Account />} />
          <Route path="abonnement" element={<Abonnement />} />
          <Route path="beheer" element={<Beheer />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

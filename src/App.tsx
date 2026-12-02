import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { useStore } from './store';
import { Onboarding } from './screens/Onboarding';
import { Shell } from './components/Shell';
import { Start } from './screens/Start';
import { Klanten } from './screens/Klanten';
import { Instellingen } from './screens/Instellingen';
import { Account } from './screens/Account';
import { Placeholder } from './screens/Placeholder';
import { Werf } from './screens/Werf';
import { Meten } from './screens/Meten';
import { Wensen } from './screens/Wensen';
import { Offerte } from './screens/Offerte';
import { Offertes } from './screens/Offertes';
import { Leveranciers } from './screens/Leveranciers';
import { NieuweKlus } from './screens/NieuweKlus';
import { Dashboard } from './screens/Dashboard';
import { Betalingen } from './screens/Betalingen';
import { Factuur } from './screens/Factuur';
import { Premies } from './screens/Premies';
import { Planning } from './screens/Planning';
import { Nazorg } from './screens/Nazorg';

export default function App() {
  const account = useStore((s) => s.account);
  if (!account) return <Onboarding />;
  return (
    <HashRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Start />} />
          <Route path="nieuw" element={<NieuweKlus />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="klanten" element={<Klanten />} />
          <Route path="klant/:id" element={<Werf />} />
          <Route path="klant/:id/meten" element={<Meten />} />
          <Route path="klant/:id/wensen" element={<Wensen />} />
          <Route path="klant/:id/offerte" element={<Offerte />} />
          <Route path="offertes" element={<Offertes />} />
          <Route path="betalingen" element={<Betalingen />} />
          <Route path="premies" element={<Premies />} />
          <Route path="planning" element={<Planning />} />
          <Route path="nazorg" element={<Nazorg />} />
          <Route path="factuur/:id/:nr" element={<Factuur />} />
          <Route path="maquettes" element={<Placeholder group="Ontwerp" title="3D-maquettes" text="Hier komen de 3D-modellen van daken en ruimtes die u gemeten hebt." />} />
          <Route path="leveranciers" element={<Leveranciers />} />
          <Route path="instellingen" element={<Instellingen />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

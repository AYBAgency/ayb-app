import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useLaser, canScanBluetooth, pairBluetoothLaser } from '../devices/detect';

/** Klein statuslabel: zoekt de laser, of toont welke laser herkend is + laatste maat. */
export function LaserStatus({ compact = false }: { compact?: boolean }) {
  const { status, laser, last, needsLearning, warning } = useLaser();
  const [err, setErr] = useState('');
  const pair = async () => { setErr(''); try { await pairBluetoothLaser(); } catch (e) { if ((e as Error).name !== 'NotFoundError') setErr((e as Error).message); } };
  return (
    <div className={'laser-status ' + status} title={err}>
      <i />
      <div style={{ minWidth: 0 }}>
        <b>{status === 'herkend' ? `${laser?.brand} herkend` : 'Laser zoeken…'}</b>
        {!compact && <span>{status === 'herkend'
          ? (warning || (needsLearning ? 'Nog aan te leren: zie Instellingen, Meettoestel' : last ? `Laatste meting ${last.distance.toFixed(3).replace('.', ',')} m` : 'Klaar om te meten'))
          : 'Zet uw laser aan of druk op de meetknop'}</span>}
      </div>
      {status === 'zoeken' && (canScanBluetooth() || Capacitor.isNativePlatform()) && !compact && <button className="btn small" onClick={pair}>Koppelen</button>}
    </div>
  );
}

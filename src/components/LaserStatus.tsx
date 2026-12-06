import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useLaser, canScanBluetooth, pairBluetoothLaser } from '../devices/detect';
import { t } from '../lib/ui';

/** Klein statuslabel: zoekt de laser, of toont welke laser herkend is + laatste maat. */
export function LaserStatus({ compact = false }: { compact?: boolean }) {
  const { status, laser, last, needsLearning, warning } = useLaser();
  const [err, setErr] = useState('');
  const pair = async () => { setErr(''); try { await pairBluetoothLaser(); } catch (e) { if ((e as Error).name !== 'NotFoundError') setErr((e as Error).message); } };
  return (
    <div className={'laser-status ' + status} title={err}>
      <i />
      <div style={{ minWidth: 0 }}>
        <b>{status === 'herkend' ? t('{brand} herkend', { brand: laser?.brand }) : t('Laser zoeken…')}</b>
        {!compact && <span>{status === 'herkend'
          ? (warning || (needsLearning ? t('Nog aan te leren: zie Instellingen, Meettoestel') : last ? t('Laatste meting {v} m', { v: last.distance.toFixed(3).replace('.', ',') }) : t('Klaar om te meten')))
          : t('Zet uw laser aan of druk op de meetknop')}</span>}
      </div>
      {status === 'zoeken' && (canScanBluetooth() || Capacitor.isNativePlatform()) && !compact && <button className="btn small" onClick={pair}>{t('Koppelen')}</button>}
    </div>
  );
}

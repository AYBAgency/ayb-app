import { useRef, useState } from 'react';
import { importScanFile } from '../devices/registry';
import { uid, type Area, type Room } from '../lib/survey';
import { t } from '../lib/ui';

/**
 * Scanbestand inladen (Owl, Leica BLK, Polycam, iPhone-lidar, …): de app maakt er zelf
 * een ruimte van met muren en hoogte. De vakman kijkt na en vult ramen en deuren aan.
 */
export function ScanImport({ area, name, onRoom, className = 'btn' }: { area: Area; name: string; onRoom: (r: Room, note: string) => void; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const res = await importScanFile(file);
      const s = res.room!;
      const room: Room = {
        id: uid(), name, area, height: s.height, closed: true, openings: [],
        walls: s.walls.map((w) => ({ id: uid(), length: w.length, turn: w.turn })),
      };
      const note = [t('{n} muren uit de scan. Kijk ze na en voeg ramen en deuren toe.', { n: s.walls.length }), ...s.warnings].join(' ');
      onRoom(room, note);
    } catch (e) {
      setErr((e as Error).message || t('Dit scanbestand konden we niet lezen.'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <>
      <button className={className} disabled={busy} onClick={() => input.current?.click()}>{busy ? t('Scan verwerken…') : t('Scan inladen')}</button>
      <input ref={input} type="file" accept=".e57,.ply,.las,.obj" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {err && <span style={{ color: 'var(--warn)', fontSize: 13 }}>{err}</span>}
    </>
  );
}

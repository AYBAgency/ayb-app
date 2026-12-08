/**
 * Drones: welke DJI-modellen mag een andere app (zoals AYB) automatisch laten vliegen?
 *
 * Dat kan enkel via de officiële DJI Mobile SDK (MSDK v5). Zonder SDK-steun vliegt een drone
 * alleen met de DJI Fly-app, en dan kan AYB enkel de foto's achteraf inlezen.
 * Bron: developer.dji.com, MSDK 5.21.0 (1 december 2026). Nakijken bij elke nieuwe MSDK-versie.
 */
export type DroneSupport = 'automatisch' | 'enkel-fotos';

export interface DroneModel {
  model: string;
  support: DroneSupport;
  /** wat de vakman moet weten, in gewone taal */
  note: string;
}

export const DJI_CHECKED = '2026-12-08 (MSDK 5.21.0)';

export const DJI_MODELS: DroneModel[] = [
  { model: 'Mini 4 Pro', support: 'automatisch', note: 'Enkel met de afstandsbediening RC-N2 (zonder scherm). Met de RC 2 (met scherm) kan het niet.' },
  { model: 'Mini 3 Pro', support: 'automatisch', note: 'Met de afstandsbediening RC-N1 (zonder scherm).' },
  { model: 'Mini 3', support: 'automatisch', note: 'Met de afstandsbediening RC-N1 (zonder scherm).' },
  { model: 'Mavic 3 Enterprise, 3T, 3M', support: 'automatisch', note: 'Professionele drones, met de DJI RC Pro Enterprise.' },
  { model: 'Matrice 4E, 4T, 30, 350 RTK, 400', support: 'automatisch', note: 'Professionele drones.' },
  { model: 'Mini 5 Pro', support: 'enkel-fotos', note: 'DJI heeft nog geen SDK voor dit model. Vlieg met DJI Fly en laad de foto\'s in.' },
  { model: 'Mini 4K, Mini 2, Mini SE', support: 'enkel-fotos', note: 'Geen SDK-steun. Vlieg met DJI Fly en laad de foto\'s in.' },
  { model: 'Air 3, Air 3S', support: 'enkel-fotos', note: 'Geen SDK-steun. Vlieg met DJI Fly en laad de foto\'s in.' },
  { model: 'Mavic 3, Mavic 3 Pro, Mavic 4 Pro', support: 'enkel-fotos', note: 'De gewone (niet-Enterprise) Mavic heeft geen SDK-steun.' },
  { model: 'Neo, Flip, Avata', support: 'enkel-fotos', note: 'Geen SDK-steun en niet geschikt om een dak op te meten.' },
];

/** Zoekt een model op naam ("DJI Mini 4 Pro", "mini4pro", …). */
export function droneSupport(name: string): DroneModel | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/dji|\s|-/g, '');
  const n = norm(name);
  // langste naam eerst, zodat "Mini 3 Pro" niet als "Mini 3" telt
  const parts = DJI_MODELS.flatMap((m) => m.model.split(/,\s*/).map((p, i, all) => {
    // "Mavic 3 Enterprise, 3T, 3M" → "Mavic 3T", "Mavic 3M"
    const full = i > 0 && /^\d/.test(p) ? all[0].split(' ')[0] + ' ' + p : p;
    return { key: norm(full), m };
  })).sort((a, b) => b.key.length - a.key.length);
  return parts.find((p) => n.includes(p.key))?.m;
}

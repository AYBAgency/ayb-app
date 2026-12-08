import { Capacitor } from '@capacitor/core';
import { AccessControl, BiometryType, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { t } from './ui';

/**
 * Inloggen met Face ID / Touch ID / vingerafdruk.
 * E-mail en wachtwoord worden in de sleutelhanger van het toestel bewaard, en komen er
 * alleen uit na Face ID (of de vingerafdruk). AYB zelf ziet of bewaart niets extra.
 */
const SERVER = 'agency.ayb.app';
const native = () => Capacitor.isNativePlatform();

export interface BioInfo { available: boolean; label: string }
export async function bioInfo(): Promise<BioInfo> {
  if (!native()) return { available: false, label: '' };
  try {
    const r = await NativeBiometric.isAvailable();
    const type = r.biometryType;
    const label = type === BiometryType.FACE_ID ? 'Face ID' : type === BiometryType.TOUCH_ID ? 'Touch ID'
      : type === BiometryType.FINGERPRINT ? t('vingerafdruk') : t('gezichtsherkenning');
    return { available: r.isAvailable, label };
  } catch { return { available: false, label: '' }; }
}

export async function bioSaved(): Promise<boolean> {
  if (!native()) return false;
  try { return (await NativeBiometric.isCredentialsSaved({ server: SERVER })).isSaved; } catch { return false; }
}

/** Bewaren, na een geslaagde controle met Face ID. */
export async function bioSave(email: string, pass: string, label: string): Promise<boolean> {
  try {
    await NativeBiometric.verifyIdentity({ reason: t('Inloggen met {b} aanzetten', { b: label }), title: 'AYB' });
    await NativeBiometric.setCredentials({ username: email, password: pass, server: SERVER, accessControl: AccessControl.BIOMETRY_CURRENT_SET });
    return true;
  } catch { return false; }
}

/** E-mail en wachtwoord ophalen (het toestel vraagt zelf Face ID). */
export async function bioLogin(label: string): Promise<{ email: string; pass: string } | null> {
  try {
    const c = await NativeBiometric.getSecureCredentials({ server: SERVER, reason: t('Inloggen bij AYB'), title: t('Inloggen met {b}', { b: label }) });
    return { email: c.username, pass: c.password };
  } catch { return null; }
}

export async function bioOff() {
  try { await NativeBiometric.deleteCredentials({ server: SERVER }); } catch { /* niets bewaard */ }
}

/** Na een nieuw wachtwoord: bewaarde gegevens bijwerken zonder opnieuw te vragen. */
export async function bioUpdate(email: string, pass: string) {
  if (!(await bioSaved())) return;
  try { await NativeBiometric.setCredentials({ username: email, password: pass, server: SERVER, accessControl: AccessControl.BIOMETRY_CURRENT_SET }); } catch { /* laat zo */ }
}

/** Eenvoudige vraag op het scherm (zonder React), geeft true bij "Ja". */
function ask(title: string, text: string, yes: string, no: string): Promise<boolean> {
  return new Promise((done) => {
    const wrap = document.createElement('div');
    wrap.className = 'bio-ask';
    const box = document.createElement('div'); box.className = 'bio-box';
    const h = document.createElement('b'); h.textContent = title;
    const p = document.createElement('p'); p.textContent = text;
    const row = document.createElement('div'); row.className = 'bio-row';
    const bYes = document.createElement('button'); bYes.className = 'btn primary'; bYes.textContent = yes;
    const bNo = document.createElement('button'); bNo.className = 'btn'; bNo.textContent = no;
    row.append(bYes, bNo); box.append(h, p, row); wrap.append(box); document.body.append(wrap);
    const end = (v: boolean) => { wrap.remove(); done(v); };
    bYes.onclick = () => end(true); bNo.onclick = () => end(false);
  });
}

/** Na aanmelden of een nieuw account: vragen of men voortaan met Face ID wil inloggen. */
export async function offerBiometric(email: string, pass: string) {
  const info = await bioInfo();
  if (!info.available || (await bioSaved())) return;
  try { if (localStorage.getItem('ayb-bio-nee') === email) return; } catch { /* geen opslag */ }
  const yes = await ask(t('Voortaan inloggen met {b}?', { b: info.label }),
    t('Dan hoeft u uw wachtwoord niet meer te typen. Uw wachtwoord blijft veilig op dit toestel.'), t('Ja, graag'), t('Nee, bedankt'));
  if (yes) await bioSave(email, pass, info.label);
  else { try { localStorage.setItem('ayb-bio-nee', email); } catch { /* geen opslag */ } }
}

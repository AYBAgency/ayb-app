import { call } from '../sync/cloud';
import { uiLang } from './ui';

/** Bevestigingscode bij een nieuw account. Geeft true als er een code gemaild werd (anders is er geen nodig). */
export async function sendCode(email: string): Promise<boolean> {
  const r = await call<{ needed: boolean }>('/register/code', { body: { email: email.trim(), lang: uiLang() } });
  return r.needed;
}
export async function checkCode(email: string, code: string): Promise<void> {
  await call('/register/check', { body: { email: email.trim(), code: code.replace(/\D/g, '') } });
}

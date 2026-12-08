import { describe, expect, it } from 'vitest';
import { codeFrom, listInbox, receiveMail } from './inbox';

const kv = () => {
  const m = new Map<string, string>();
  return {
    put: async (k: string, v: string) => { m.set(k, v); },
    get: async (k: string) => JSON.parse(m.get(k) ?? 'null'),
    list: async ({ prefix }: { prefix: string }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  } as unknown as KVNamespace;
};

const raw = [
  'From: Leverancier <prijzen@groothandel.be>', 'To: janssens-dakwerken-ayb-k7m2@prijzen.ayb.agency', 'Subject: Prijslijst 2027',
  'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="X"', '', '--X', 'Content-Type: text/plain', '', 'In bijlage de nieuwe prijzen.',
  '--X', 'Content-Type: text/csv; name="prijzen.csv"', 'Content-Disposition: attachment; filename="prijzen.csv"', '', 'art;prijs', 'A1;12,50', '--X--', '',
].join('\r\n');

describe('prijslijsten per mail', () => {
  it('haalt de code uit het adres', () => {
    expect(codeFrom('janssens-dakwerken-ayb-k7m2@prijzen.ayb.agency')).toBe('janssens-dakwerken-ayb-k7m2');
    expect(codeFrom('prijzen+abcdefghjk@ayb.agency')).toBe('abcdefghjk');
    expect(codeFrom('info@ayb.agency')).toBeNull();
  });
  it('bewaart de mail met bijlage en geeft ze terug aan het juiste bedrijf', async () => {
    const env = { STATE: kv() };
    let rejected = '';
    const msg = (to: string) => ({ to, from: 'prijzen@groothandel.be', raw: new Response(raw).body!, setReject: (r: string) => { rejected = r; } }) as unknown as ForwardableEmailMessage;
    await receiveMail(msg('janssens-dakwerken-ayb-k7m2@prijzen.ayb.agency'), env);
    await receiveMail(msg('onbekend@prijzen.ayb.agency'), env);
    expect(rejected).toBe('Onbekend AYB-adres');
    const mails = await listInbox(env, 'janssens-dakwerken-ayb-k7m2', 0);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe('Prijslijst 2027');
    expect(mails[0].files[0].name).toBe('prijzen.csv');
    expect(atob(mails[0].files[0].data)).toContain('A1;12,50');
    expect(await listInbox(env, 'ander-bedrijf-ayb-aaaa', 0)).toHaveLength(0);
    expect(await listInbox(env, 'janssens-dakwerken-ayb-k7m2', Date.now() + 1)).toHaveLength(0);
  });
});

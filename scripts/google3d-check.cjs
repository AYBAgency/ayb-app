// Controle van het echte Google 3D-beeld (draait op GitHub met de sleutel; maakt schermafbeeldingen).
// Gebruik: node scripts/google3d-check.cjs <url> <uitmap>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [url = 'http://localhost:5199/', out = 'g3d'] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, locale: 'nl-BE', isMobile: true, hasTouch: true });
  const p = await c.newPage();
  const log = [];
  p.on('console', (m) => log.push(`${m.type()}: ${m.text()}`));
  p.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  p.on('requestfailed', (r) => { if (/googleapis/.test(r.url())) log.push(`failed: ${r.url().replace(/key=[^&]+/, 'key=…')} ${r.failure()?.errorText}`); });
  p.on('response', (r) => { if (/tile\.googleapis/.test(r.url()) && r.status() >= 400) log.push(`http ${r.status()}: ${r.url().replace(/key=[^&]+/, 'key=…').slice(0, 160)}`); });
  await p.goto(url); await p.waitForTimeout(7000);
  await p.click('text=Demo bekijken met voorbeeldklanten'); await p.waitForTimeout(1500);
  // echte klant toevoegen (adres in Tongeren)
  const [street, pc, city, country] = (process.env.ADRES || 'Montgomerylaan 6|3700|Tongeren|BE').split('|');
  const id = 'g3dtest';
  await p.evaluate(() => localStorage.setItem('ayb-g3d-wacht', '170000'));
  if (process.env.ET) await p.evaluate(() => localStorage.setItem('ayb-g3d-force', '1'));
  if (process.env.ET) await p.evaluate((et) => localStorage.setItem('ayb-g3d-et', et), process.env.ET);
  await p.evaluate(([id, street, pc, city, country]) => {
    const st = window.__ayb.getState();
    window.__ayb.setState({ customers: [{ id, name: 'Test Google 3D', address: street, postcode: pc, city, country, status: 'concept', createdAt: Date.now() }, ...st.customers.filter((x) => x.id !== id)] });
  }, [id, street, pc, city, country]);
  await p.evaluate((id) => { location.hash = `/klant/${id}`; }, id);
  await p.waitForTimeout(9000);
  await p.screenshot({ path: `${out}/0-werf.png` });
  log.push('klant: ' + JSON.stringify(await p.evaluate((id) => { const c = window.__ayb.getState().customers.find((x) => x.id === id); return { lat: c.lat, lon: c.lon }; }, id)));
  await p.evaluate((id) => { location.hash = `/klant/${id}/meten`; }, id);
  await p.waitForTimeout(25000);
  await p.screenshot({ path: `${out}/0-meten.png`, fullPage: true });
  await p.evaluate((id) => { location.hash = `/klant/${id}/wensen`; }, id);
  await p.screenshot({ path: `${out}/1a-meteen.png` });
  await p.waitForTimeout(180000);
  const v = p.locator('.v3d').first();
  await v.scrollIntoViewIfNeeded().catch(() => {});
  await p.screenshot({ path: `${out}/1-voorkant.png` });
  for (const [name, f] of [['Achterkant', '2-achterkant'], ['Boven', '3-boven']]) {
    await p.getByRole('button', { name }).click().catch(() => {});
    await p.waitForTimeout(15000);
    await p.screenshot({ path: `${out}/${f}.png` });
  }
  fs.writeFileSync(`${out}/log.txt`, log.join('\n'));
  await b.close();
})();

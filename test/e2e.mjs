// ───────────────────────────────────────────────────────────────
// e2e.mjs — kouřový test Projekt manageru v prohlížeči (Playwright) proti `wrangler dev`
// (stejný Worker, lokální D1, cron přes /__scheduled): přihlášení, přehled na
// desktopu i mobilu, formulář zpětné vazby, chyba z webu, signál serveru,
// hlavičky, bez chyb v konzoli a bez přetékání do šířky.
//
//   make e2e      (nebo: npm run dev & BASE=http://localhost:8787 npm run e2e)
// Stejný přístup jako e2e testy ostatních projektů.
// ───────────────────────────────────────────────────────────────
import { chromium, devices } from 'playwright';

const BASE = (process.env.BASE || 'http://localhost:8787').replace(/\/$/, '');
const HESLO = process.env.PM_HESLO || 'e2e-heslo';
const TOKEN = process.env.INGEST_TOKEN || 'e2e-token';
let chyby = 0;
const check = (ok, nazev) => { console.log(`${ok ? '✓' : '✗'} ${nazev}`); if (!ok) chyby++; };

const prohlizec = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});

// rozhraní pro weby a servery
{
  const ctx = await prohlizec.newContext();
  const r = await ctx.request.get(`${BASE}/`);
  const h = r.headers();
  check(r.status() === 200 && (await r.text()).includes('Heslo'), 'bez přihlášení: přihlašovací stránka');
  check((h['content-security-policy'] || '').includes("default-src 'none'"), 'Content-Security-Policy');
  check(h['x-frame-options'] === 'DENY' && h['x-content-type-options'] === 'nosniff', 'X-Frame-Options a nosniff');
  check((await ctx.request.get(`${BASE}/api/prehled`)).status() === 401, 'API přehledu bez přihlášení 401');
  check((await ctx.request.get(`${BASE}/hc/${TOKEN}/akcni-kuchar-server`)).ok(), 'signál serveru');
  check((await ctx.request.get(`${BASE}/hc/spatny/akcni-kuchar-server`)).status() === 403, 'signál se špatným tokenem 403');
  const ch = await ctx.request.post(`${BASE}/api/chyba`, {
    headers: { origin: 'https://kdyzapnout.tachynous.workers.dev', 'content-type': 'text/plain' },
    data: JSON.stringify({ zprava: 'TypeError: e2e', zdroj: 'https://kdyzapnout.tachynous.workers.dev/assets/index-abc.js:1:1' }),
  });
  check(ch.status() === 204, 'chyba z povoleného webu přijata');
  check((await ctx.request.get(`${BASE}/__scheduled?cron=*/5+*+*+*+*`)).ok(), 'cron (kontrola webů) proběhl');
  // cron běží na pozadí (waitUntil) a kontrola webu opakuje nepovedené požadavky → počkat, až doběhne
  let zdravi = {};
  for (let i = 0; i < 60 && !zdravi.cron; i++) {
    zdravi = await (await ctx.request.get(`${BASE}/health`)).json();
    if (!zdravi.cron) await new Promise((r) => { setTimeout(r, 1000); });
  }
  check(zdravi.ok === true && typeof zdravi.cron?.pred_s === 'number', '/health: cron zaznamenaný');
  await ctx.close();
}

// instalace jako aplikace: manifest, ikony, service worker
{
  const ctx = await prohlizec.newContext();
  const m = await ctx.request.get(`${BASE}/manifest.webmanifest`);
  const manifest = m.ok() ? await m.json() : {};
  check(manifest.display === 'standalone' && manifest.icons?.some((i) => i.sizes === '512x512'), 'manifest aplikace');
  for (const cesta of ['/ikona-192.png', '/ikona-512.png', '/sw.js', '/app.js', '/offline.html']) {
    check((await ctx.request.get(`${BASE}${cesta}`)).ok(), `soubor aplikace ${cesta}`);
  }
  await ctx.close();
}

// formulář zpětné vazby (jak ho uvidí návštěvník webu)
{
  const ctx = await prohlizec.newContext(devices['iPhone 13']);
  const page = await ctx.newPage();
  const konzole = [];
  page.on('console', (m) => { if (m.type() === 'error') konzole.push(m.text()); });
  await page.goto(`${BASE}/f/kdy-zapnout`);
  await page.getByLabel('Zpráva').fill('Zpráva z e2e testu <b>tučně</b>');
  await page.getByLabel('E-mail (nepovinné)').fill('test@example.com');
  await page.getByRole('button', { name: 'Odeslat' }).click();
  await page.waitForURL(/diky=1/);
  check(await page.getByRole('heading', { name: 'Děkujeme!' }).isVisible(), 'formulář: odesláno, poděkování');
  check(konzole.length === 0, `formulář: bez chyb v konzoli ${konzole.join(' | ')}`);
  await ctx.close();
}

for (const [nazev, nastaveni] of [['desktop', { viewport: { width: 1366, height: 900 } }], ['mobil', devices['iPhone 13']]]) {
  for (const schema of ['light', 'dark']) {
    const ctx = await prohlizec.newContext({ ...nastaveni, colorScheme: schema });
    const page = await ctx.newPage();
    const konzole = [];
    page.on('console', (m) => { if (m.type() === 'error') konzole.push(m.text()); });
    await page.goto(`${BASE}/`);
    await page.getByLabel('Heslo').fill(HESLO);
    await page.getByRole('button', { name: 'Přihlásit' }).click();
    await page.getByRole('heading', { name: /K vyřízení/ }).waitFor();
    const t = `${nazev}/${schema}`;
    for (const p of ['Fotbal AI', 'Akční kuchař', 'Kdy zapnout']) check(await page.getByRole('heading', { name: p, exact: true }).isVisible(), `${t}: karta ${p}`);
    check(await page.getByText('Zpráva z e2e testu <b>tučně</b>').isVisible(), `${t}: zpětná vazba (escapovaná)`);
    check(await page.getByText('TypeError: e2e').isVisible(), `${t}: chyba z prohlížeče`);
    check(await page.locator('#pozornost h2').isVisible(), `${t}: stav nahoře`);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${t}: nepřetéká do šířky`);
    check(konzole.length === 0, `${t}: bez chyb v konzoli ${konzole.join(' | ')}`);
    await ctx.close();
  }
}

// akce v přehledu (POST formuláře)
{
  const ctx = await prohlizec.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`);
  await page.getByLabel('Heslo').fill(HESLO);
  await page.getByRole('button', { name: 'Přihlásit' }).click();
  await page.locator('#feedback').getByRole('button', { name: 'Vyřízeno' }).first().click();
  await page.getByText('Vyřízená zpětná vazba').waitFor();
  check(true, 'feedback: vyřízeno');
  await page.locator('#chyby').getByRole('button', { name: 'Vyřešeno' }).first().click();
  await page.getByText(/Nic dalšího nečeká/).waitFor();
  check(true, 'chyba: vyřešeno');
  await page.locator('#system > summary').click();
  check(await page.getByRole('button', { name: 'Poslat zkušební' }).isVisible(), 'sekce Systém (rozbalená)');
  const karta = page.locator('#p-kdy-zapnout');
  await karta.getByText('Údržba (ztlumit upozornění)…').click();
  await karta.getByRole('button', { name: 'Ztlumit' }).click();
  await page.locator('#p-kdy-zapnout').getByRole('button', { name: 'Ukončit údržbu' }).waitFor();
  check(await page.locator('#pozornost').getByText(/upozornění ztlumená/).isVisible(), 'údržba: zapnutá a vidět v pozornosti');
  await page.locator('#p-kdy-zapnout').getByRole('button', { name: 'Ukončit údržbu' }).click();
  await page.locator('#p-kdy-zapnout').getByText('Údržba (ztlumit upozornění)…').waitFor();
  check(true, 'údržba: ukončená');
  await page.locator('#p-kdy-zapnout').getByRole('link', { name: 'Detail' }).click();
  await page.waitForURL(/\/p\/kdy-zapnout$/);
  check(await page.getByText(/Posledních \d+ kontrol/).isVisible(), 'detail projektu');
  await page.goto(`${BASE}/`);
  await page.getByLabel('Další akce').click();
  const [stazeni] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Stáhnout chyby pro AI' }).click()]);
  const obsah = await (await import('node:fs/promises')).readFile(await stazeni.path(), 'utf8');
  check(/^chyby-\d{4}-\d\d-\d\d\.md$/.test(stazeni.suggestedFilename()) && obsah.includes('# Chyby k opravě'), 'stažení chyb pro AI');
  if (!(await page.getByRole('button', { name: 'Odhlásit' }).isVisible())) await page.getByLabel('Další akce').click();
  await page.getByRole('button', { name: 'Odhlásit' }).click();
  check(await page.getByLabel('Heslo').isVisible(), 'odhlášení');
  await ctx.close();
}

await prohlizec.close();
console.log(chyby ? `\n${chyby} kontrol selhalo` : '\nvše v pořádku');
process.exit(chyby ? 1 : 0);

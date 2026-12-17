// Testy Projekt manageru: čisté funkce + celý Worker nad databází v paměti (test/d1.mjs) a falešným fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from './d1.mjs';
import worker from '../src/index.js';
import { OPAKOVANI, hodnotFotbal, hodnotKdyZapnout, hodnotKuchar, zkontroluj } from '../src/kontroly.js';
import { prechod } from '../src/stav.js';
import { shrnBehy, zmenyWorkflow } from '../src/github.js';
import { overFeedback } from '../src/api.js';
import { vyhodnotNasazeni, vyhodnotServer } from '../src/souhrn.js';
import { overRelaci, vytvorRelaci } from '../src/bezpecnost.js';
import { e } from '../src/html.js';
import { prahaDatum } from '../src/cas.js';
import { kontrolujWeby } from '../src/hlidani.js';
import { PROJEKTY } from '../src/projekty.js';

const NYNI = Math.floor(Date.UTC(2026, 11, 2, 12, 0) / 1000);   // 13:00 Praha
OPAKOVANI.pauzy = [0, 0];                                         // opakování požadavků bez čekání
const iso = (ts) => new Date(ts * 1000).toISOString();

// ── čisté funkce ──
test('fotbal: stáří dat', () => {
  assert.equal(hodnotFotbal({ gen: iso(NYNI - 600), days: [{ n: 5 }] }, NYNI).stav, 'ok');
  assert.equal(hodnotFotbal({ gen: iso(NYNI - 4 * 3600), days: [{ n: 5 }] }, NYNI).stav, 'varovani');
  assert.equal(hodnotFotbal({ gen: iso(NYNI - 9 * 3600) }, NYNI).stav, 'varovani');               // stará data ≠ nefunkční web
  assert.equal(hodnotFotbal({}, NYNI).stav, 'vypadek');
  assert.equal(hodnotFotbal({ gen: iso(NYNI), days: [{ n: 0 }] }, NYNI).stav, 'varovani');
});

test('kuchař: recepty, akce, solver', () => {
  assert.equal(hodnotKuchar({ recipes: 5000, offers: 300, solver: { ok: true } }, NYNI).stav, 'ok');
  assert.equal(hodnotKuchar({ recipes: 20, offers: 300 }, NYNI).stav, 'vypadek');
  assert.equal(hodnotKuchar({ recipes: 5000, offers: 0 }, NYNI).stav, 'varovani');
  assert.equal(hodnotKuchar({ recipes: 5000, offers: 9, solver: { ok: false } }, NYNI).stav, 'varovani');
  assert.equal(hodnotKuchar(null, NYNI).stav, 'vypadek');
});

test('kdy-zapnout: dnešní a zítřejší ceny', () => {
  const hodiny = Array(24).fill(100);
  const dnes = prahaDatum(NYNI);
  const zitra = prahaDatum(NYNI, 1);
  assert.equal(hodnotKdyZapnout({ days: { [dnes]: { eur: hodiny } } }, NYNI).stav, 'ok');            // 13:00 – zítřek ještě není
  assert.equal(hodnotKdyZapnout({ days: {} }, NYNI).stav, 'vypadek');
  const vecer = NYNI + 4 * 3600;                                                                  // 17:00
  assert.equal(hodnotKdyZapnout({ days: { [dnes]: { eur: hodiny } } }, vecer).stav, 'varovani');
  assert.equal(hodnotKdyZapnout({ days: { [dnes]: { eur: hodiny }, [zitra]: { eur: hodiny } } }, vecer).stav, 'ok');
});

test('přechody stavu: výpadek až po 10 min, varování po 30 min, zlepšení po 2 kontrolách, nejisté nic nemění', () => {
  let r = prechod(null, 'vypadek', 0);
  assert.equal(r.zmena, null);
  r = prechod(r.stav, 'vypadek', 300);
  assert.equal(r.zmena, null);                                                                     // 5 min – ještě ne
  r = prechod(r.stav, 'nejiste', 450);
  assert.equal(r.zmena, null);
  r = prechod(r.stav, 'vypadek', 600);
  assert.deepEqual(r.zmena, { z: 'ok', na: 'vypadek', od: 0, ohlaseno: false });
  assert.equal(r.stav.od, 0);                                                                     // výpadek trvá od první neúspěšné kontroly
  r = prechod({ ...r.stav, ohlaseno: true }, 'ok', 900);
  assert.equal(r.zmena, null);                                                                     // jedna dobrá kontrola nestačí
  r = prechod(r.stav, 'ok', 1200);
  assert.equal(r.zmena.na, 'ok');
  assert.equal(r.zmena.ohlaseno, true);
  // výkyv: chvilku dole, pak zase nahoře – žádná změna
  r = prechod(r.stav, 'vypadek', 1500);
  r = prechod(r.stav, 'ok', 1800);
  r = prechod(r.stav, 'vypadek', 2100);
  r = prechod(r.stav, 'vypadek', 2400);
  assert.equal(r.zmena, null);
  // varování musí trvat 30 min
  let v = prechod(null, 'varovani', 0);
  for (const t of [300, 600, 900, 1200, 1500]) { v = prechod(v.stav, 'varovani', t); assert.equal(v.zmena, null); }
  v = prechod(v.stav, 'varovani', 1800);
  assert.equal(v.zmena.na, 'varovani');
});

test('zkontroluj: přechodná chyba se zopakuje; chyba Cloudflaru = nejisté; stará data ≠ výpadek webu', async () => {
  let pokusu = 0;
  const kolisavy = async (url) => {
    if (url.endsWith('.net/') && pokusu++ < 2) throw new Error('connection reset');
    if (url.includes('/data/meta.json')) return Response.json({ gen: iso(NYNI - 10 * 3600), days: [{ n: 3 }] });
    return new Response('{}');
  };
  const k = await zkontroluj(PROJEKTY[0], NYNI, kolisavy);
  assert.equal(pokusu, 3);
  assert.equal(k.stav, 'varovani');
  assert.equal(k.druh, 'data');
  const cf = await zkontroluj(PROJEKTY[2], NYNI, async () => new Response('error code: 1042', { status: 403 }));
  assert.equal(cf.stav, 'nejiste');
});

test('GitHub: nejnovější běh každého workflow, bez PR', () => {
  const behy = shrnBehy([
    { name: 'CI', event: 'push', status: 'completed', conclusion: 'failure', head_sha: 'abcdef12', updated_at: iso(NYNI) },
    { name: 'CI', event: 'push', status: 'completed', conclusion: 'success', head_sha: '1234567', updated_at: iso(NYNI - 99) },
    { name: 'CI', event: 'pull_request', status: 'completed', conclusion: 'failure' },
    { name: 'Dependabot Updates', event: 'dynamic', status: 'completed', conclusion: 'failure' },
  ]);
  assert.equal(behy.length, 1);
  assert.equal(behy[0].stav, 'chyba');
  const { zmeny, stav } = zmenyWorkflow([{ repo: 'a/b', workflowy: behy }], { 'a/b|CI': 'ok' });
  assert.equal(zmeny.length, 1);
  assert.equal(stav['a/b|CI'], 'chyba');
  assert.equal(zmenyWorkflow([{ repo: 'a/b', workflowy: behy }], stav).zmeny.length, 0);
});

test('feedback: kontrola vstupu', () => {
  assert.equal(overFeedback({ projekt: 'kdy-zapnout', zprava: 'Super web' }).ok, true);
  assert.equal(overFeedback({ projekt: 'neni', zprava: 'Super web' }).ok, false);
  assert.equal(overFeedback({ projekt: 'kdy-zapnout', zprava: 'x' }).ok, false);
  assert.equal(overFeedback({ projekt: 'kdy-zapnout', zprava: 'ahoj', web: 'spam' }).spam, true);
  assert.equal(overFeedback({ projekt: 'kdy-zapnout', zprava: 'ahoj', email: 'neni-email' }).ok, false);
  assert.equal(overFeedback({ projekt: 'kdy-zapnout', zprava: 'ahoj', druh: 'nesmysl' }).data.druh, 'jine');
});

test('nasazení: commit (compare) / release (semver)', () => {
  const kdy = PROJEKTY.find((p) => p.id === 'kdy-zapnout');
  const repo = { commit: { sha: 'abcdef1', kdy: NYNI - 600 } };
  assert.equal(vyhodnotNasazeni(kdy, { revize: 'abcdef1234' }, repo, NYNI).stav, 'ok');
  assert.equal(vyhodnotNasazeni(kdy, { revize: '9999999' }, repo, NYNI).stav, 'nevi');          // zatím bez porovnání
  const jenData = { ...repo, nasazeni: { revize: '9999999', aktualni: true, jenData: true, pocet: 3 } };
  assert.match(vyhodnotNasazeni(kdy, { revize: '9999999' }, jenData, NYNI).text, /jen data/);
  const pozadu = { ...repo, nasazeni: { revize: '9999999', aktualni: false, pocet: 2, od: NYNI - 3 * 3600 } };
  assert.equal(vyhodnotNasazeni(kdy, { revize: '9999999' }, pozadu, NYNI).stav, 'varovani');
  assert.equal(vyhodnotNasazeni(kdy, { revize: '9999999' }, { ...pozadu, nasazeni: { ...pozadu.nasazeni, od: NYNI - 60 } }, NYNI).stav, 'bezi');
  const fotbal = PROJEKTY.find((p) => p.id === 'fotbal-ai');
  const rel = { vydani: { tag: 'v13.2.0', kdy: NYNI - 9000 } };
  assert.equal(vyhodnotNasazeni(fotbal, { verze: '13.2.0' }, rel, NYNI).stav, 'ok');
  assert.equal(vyhodnotNasazeni(fotbal, { verze: '13.1.0' }, rel, NYNI).stav, 'varovani');
  assert.match(vyhodnotNasazeni(fotbal, { verze: '13.2.1' }, { vydani: { tag: 'v13.1.0', kdy: NYNI } }, NYNI).text, /Release/);
});

test('GitHub: aktuální selhání (main na posledním commitu, otevřené PR, Dependabot 24 h, poslední vydání)', async () => {
  const { analyzujBehy } = await import('../src/github.js');
  const run = (o) => ({ status: 'completed', created_at: iso(NYNI - 600), updated_at: iso(NYNI - 600), head_sha: 'aaa', event: 'push', ...o });
  const a = analyzujBehy([
    run({ id: 1, name: 'CI', head_branch: 'dependabot/x', event: 'pull_request', conclusion: 'failure' }),
    run({ id: 2, name: 'Nasazení', head_branch: 'main', conclusion: 'startup_failure' }),
    run({ id: 3, name: 'CI', head_branch: 'main', conclusion: 'failure', head_sha: 'stary', updated_at: iso(NYNI - 3 * 86400) }),
    run({ id: 4, name: 'uv in /. for soupsieve - Update #2', head_branch: 'main', event: 'dynamic', conclusion: 'failure' }),
    run({ id: 5, name: 'uv in /. for soupsieve - Update #1', head_branch: 'main', event: 'dynamic', conclusion: 'failure' }),
    run({ id: 6, name: 'Vydání', head_branch: 'v1.1.2', conclusion: 'startup_failure' }),
    run({ id: 7, name: 'Vydání', head_branch: 'v1.1.1', conclusion: 'failure' }),
    run({ id: 8, name: 'CI', head_branch: 'zavreny-pr', event: 'pull_request', conclusion: 'failure' }),
  ], { prs: [{ number: 17, title: 'bump uv', head: { ref: 'dependabot/x' } }], hlavniSha: 'aaa', nyni: NYNI });
  assert.deepEqual(a.selhane.map((x) => x.id).sort(), [1, 2, 4, 6]);
  assert.equal(a.prCi['dependabot/x'], 'chyba');
  assert.equal(a.selhane.find((x) => x.id === 1).pr, 17);
  assert.equal(a.selhane.find((x) => x.id === 4).jmeno, 'uv in /. for soupsieve');
});

test('server: ticho a problém', () => {
  assert.equal(vyhodnotServer({ ts: NYNI - 60, ok: 1 }, 20, NYNI).stav, 'ok');
  assert.equal(vyhodnotServer({ ts: NYNI - 60, ok: 0 }, 20, NYNI).stav, 'varovani');
  assert.equal(vyhodnotServer({ ts: NYNI - 3600, ok: 1 }, 20, NYNI).stav, 'vypadek');
});

test('relace: podpis a platnost', async () => {
  const r = await vytvorRelaci('klic', NYNI);
  assert.equal(await overRelaci('klic', r, NYNI + 60), true);
  assert.equal(await overRelaci('jiny', r, NYNI + 60), false);
  assert.equal(await overRelaci('klic', r, NYNI + 31 * 86400), false);
  assert.equal(await overRelaci('klic', `${r}x`, NYNI), false);
});

test('escapování HTML', () => {
  assert.equal(e('<script>"&\''), '&lt;script&gt;&quot;&amp;&#39;');
});

// ── celý Worker ──
const URL_V = 'https://projekt-manager.test';
function prostredi(extra = {}) {
  return { DB: d1(), PM_HESLO: 'tajne-heslo', PM_KLIC: 'klic-pro-test', INGEST_TOKEN: 'tok', PM_URL: URL_V, ...extra };
}
const pozadavek = (cesta, init = {}) => new Request(`${URL_V}${cesta}`, init);
const formData = (o) => new URLSearchParams(o).toString();
async function prihlas(env) {
  const r = await worker.fetch(pozadavek('/prihlaseni', {
    method: 'POST', headers: { origin: URL_V, 'content-type': 'application/x-www-form-urlencoded' }, body: formData({ heslo: 'tajne-heslo' }),
  }), env);
  assert.equal(r.status, 303);
  return r.headers.get('set-cookie').split(';')[0];
}

test('Worker: health, přihlášení, přehled', async () => {
  const env = prostredi();
  assert.equal((await worker.fetch(pozadavek('/health'), env)).status, 200);
  const bez = await worker.fetch(pozadavek('/'), env);
  assert.match(await bez.text(), /Heslo/);
  assert.equal((await worker.fetch(pozadavek('/api/prehled'), env)).status, 401);
  const spatne = await worker.fetch(pozadavek('/prihlaseni', {
    method: 'POST', headers: { origin: URL_V, 'content-type': 'application/x-www-form-urlencoded' }, body: 'heslo=x',
  }), env);
  assert.equal(spatne.status, 401);
  const cizi = await worker.fetch(pozadavek('/prihlaseni', {
    method: 'POST', headers: { origin: 'https://zlo.example', 'content-type': 'application/x-www-form-urlencoded' }, body: 'heslo=tajne-heslo',
  }), env);
  assert.equal(cizi.status, 403);
  const c = await prihlas(env);
  const r = await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  const t = await r.text();
  for (const p of PROJEKTY) assert.ok(t.includes(p.nazev), p.nazev);
  assert.equal((await worker.fetch(pozadavek('/api/prehled', { headers: { cookie: c } }), env)).status, 200);
});

test('Worker: feedback z formuláře, z webu i ze serveru; XSS', async () => {
  const env = prostredi();
  const f = await worker.fetch(pozadavek('/f/kdy-zapnout'), env);
  assert.match(await f.text(), /Napište nám/);
  const odeslano = await worker.fetch(pozadavek('/api/feedback', {
    method: 'POST', headers: { origin: URL_V, 'content-type': 'application/x-www-form-urlencoded' },
    body: formData({ projekt: 'kdy-zapnout', druh: 'napad', zprava: '<img src=x onerror=alert(1)> nápad', email: 'a@b.cz' }),
  }), env);
  assert.equal(odeslano.status, 303);
  assert.match(odeslano.headers.get('location'), /diky=1/);
  const zWebu = await worker.fetch(pozadavek('/api/feedback', {
    method: 'POST', headers: { origin: 'https://kdyzapnout.tachynous.workers.dev', 'content-type': 'application/json' },
    body: JSON.stringify({ projekt: 'kdy-zapnout', zprava: 'z webu' }),
  }), env);
  assert.equal(zWebu.status, 200);
  assert.equal(zWebu.headers.get('access-control-allow-origin'), 'https://kdyzapnout.tachynous.workers.dev');
  const cizi = await worker.fetch(pozadavek('/api/feedback', {
    method: 'POST', headers: { origin: 'https://zlo.example', 'content-type': 'application/json' }, body: JSON.stringify({ projekt: 'kdy-zapnout', zprava: 'x x x' }),
  }), env);
  assert.equal(cizi.status, 403);
  const server = await worker.fetch(pozadavek('/api/feedback', {
    method: 'POST', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' },
    body: JSON.stringify({ projekt: 'akcni-kuchar', kind: 'bug', message: 'ze serveru kuchaře' }),
  }), env);
  assert.equal(server.status, 200);
  const c = await prihlas(env);
  const t = await (await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env)).text();
  assert.ok(t.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!t.includes('<img src=x'));
  assert.ok(t.includes('ze serveru kuchaře'));
  const vyr = await worker.fetch(pozadavek('/feedback/1/vyrizeno', { method: 'POST', headers: { cookie: c, origin: URL_V } }), env);
  assert.equal(vyr.status, 303);
  assert.equal((await env.DB.prepare('SELECT vyrizeno FROM feedback WHERE id = 1').first()).vyrizeno, 1);
  const csrf = await worker.fetch(pozadavek('/feedback/2/vyrizeno', { method: 'POST', headers: { cookie: c, origin: 'https://zlo.example' } }), env);
  assert.equal(csrf.status, 403);
});

test('Worker: chyby z prohlížeče se slučují', async () => {
  const env = prostredi();
  const posli = () => worker.fetch(pozadavek('/api/chyba', {
    method: 'POST', headers: { origin: 'https://kdyzapnout.tachynous.workers.dev', 'content-type': 'text/plain' },
    body: JSON.stringify({ zprava: 'TypeError: x is undefined', zdroj: 'https://kdyzapnout.tachynous.workers.dev/assets/index-abc123.js:1:200' }),
  }), env);
  assert.equal((await posli()).status, 204);
  assert.equal((await posli()).status, 204);
  const r = await env.DB.prepare('SELECT pocet, projekt FROM chyby').all();
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].pocet, 2);
  assert.equal(r.results[0].projekt, 'kdy-zapnout');
  const cizi = await worker.fetch(pozadavek('/api/chyba', { method: 'POST', headers: { origin: 'https://zlo.example' }, body: '{}' }), env);
  assert.equal(cizi.status, 403);
});

test('Worker: signály ze serverů a události nasazení', async () => {
  const env = prostredi();
  assert.equal((await worker.fetch(pozadavek('/hc/spatny/akcni-kuchar-server'), env)).status, 403);
  assert.equal((await worker.fetch(pozadavek('/hc/tok/akcni-kuchar-server'), env)).status, 200);
  assert.equal((await worker.fetch(pozadavek('/hc/tok/fotbal-server/fail', { method: 'POST', body: 'CRIT disk' }), env)).status, 200);
  const s = await env.DB.prepare('SELECT * FROM signaly WHERE zdroj = ?').bind('fotbal-server').first();
  assert.equal(s.ok, 0);
  assert.equal(s.zprava, 'CRIT disk');
  assert.equal((await worker.fetch(pozadavek('/api/udalost', { method: 'POST', body: '{}' }), env)).status, 401);
  const u = await worker.fetch(pozadavek('/api/udalost', {
    method: 'POST', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' },
    body: JSON.stringify({ projekt: 'akcni-kuchar', druh: 'nasazeni', stav: 'navrat', revize: 'abc1234', zprava: 'health selhal' }),
  }), env);
  assert.equal(u.status, 200);
  assert.equal((await env.DB.prepare('SELECT stav FROM udalosti').first()).stav, 'navrat');
});

test('kontroly webů: upozornění až po 10 min výpadku, konec po 2 dobrých kontrolách; ntfy', async () => {
  const ntfy = [];
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const puvodni = globalThis.fetch;
  globalThis.fetch = async (url, init) => { ntfy.push({ url, ...JSON.parse(init.body) }); return new Response('{}'); };
  let dole = true;
  const falesny = async (url) => {
    if (url.includes('kdyzapnout') && dole) return new Response('chyba', { status: 502 });
    if (url.includes('/version.json')) return new Response(JSON.stringify({ verze: '1.2.0', revize: 'abcdef1' }));
    if (url.includes('/data/meta.json')) return new Response(JSON.stringify({ gen: iso(NYNI), days: [{ n: 3 }] }));
    if (url.includes('/data/latest.json')) return new Response(JSON.stringify({ days: { [prahaDatum(NYNI)]: { eur: Array(24).fill(90) } } }));
    if (url.includes('/backend/api/status')) return new Response(JSON.stringify({ recipes: 5000, offers: 100 }));
    return new Response('<html>');
  };
  try {
    const { zajistiSchema } = await import('../src/db.js');
    await zajistiSchema(env.DB);
    await kontrolujWeby(env, NYNI, falesny);
    await kontrolujWeby(env, NYNI + 300, falesny);
    assert.equal(ntfy.length, 0);                                                                 // 5 min – jen se zapisuje
    await kontrolujWeby(env, NYNI + 600, falesny);
    assert.equal(ntfy.length, 1);
    assert.match(ntfy[0].title, /Kdy zapnout: web je nedostupný/);
    assert.equal(ntfy[0].topic, 'kanal');
    dole = false;
    await kontrolujWeby(env, NYNI + 900, falesny);
    assert.equal(ntfy.length, 1);
    await kontrolujWeby(env, NYNI + 1200, falesny);
    assert.equal(ntfy.length, 2);
    assert.match(ntfy[1].title, /zase funguje/);
    const inc = await env.DB.prepare('SELECT * FROM incidenty').all();
    assert.equal(inc.results.length, 1);
    assert.equal(inc.results[0].zacatek, NYNI);
    assert.equal(inc.results[0].konec, NYNI + 1200);
  } finally {
    globalThis.fetch = puvodni;
  }
});

test('kontroly webů: když nejde žádný web, je to problém Projekt manageru – nic se nehlásí', async () => {
  const ntfy = [];
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const { zajistiSchema } = await import('../src/db.js');
  await zajistiSchema(env.DB);
  const nic = async (url, init) => {
    if (String(url).startsWith('https://ntfy.example')) { ntfy.push(JSON.parse(init.body)); return new Response('{}'); }
    throw new Error('network unreachable');
  };
  await sInternetem(nic, async () => { for (let i = 0; i < 6; i++) await kontrolujWeby(env, NYNI + i * 300, nic); });
  assert.equal(ntfy.length, 0);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM incidenty').first()).n, 0);
  assert.equal((await env.DB.prepare(`SELECT stav FROM kontroly LIMIT 1`).first()).stav, 'nejiste');
});

test('kontroly webů: varování (stará data) do mobilu nechodí', async () => {
  const ntfy = [];
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const { zajistiSchema } = await import('../src/db.js');
  await zajistiSchema(env.DB);
  const fake = internet({ ntfy });
  const stara = async (url, init) => {
    const u = String(url);
    if (u.includes('/data/meta.json')) return Response.json({ gen: iso(NYNI - 10 * 3600), days: [{ n: 3 }] });
    if (u.includes('/data/latest.json')) return Response.json({ days: { [prahaDatum(NYNI)]: { eur: Array(24).fill(90) }, [prahaDatum(NYNI, 1)]: { eur: Array(24).fill(90) } } });
    if (u.includes('/backend/api/status')) return Response.json({ recipes: 5000, offers: 100, offers_generated_at: iso(NYNI) });
    return fake(url, init);
  };
  await sInternetem(stara, async () => { for (let i = 0; i <= 8; i++) await kontrolujWeby(env, NYNI + i * 300, stara); });
  assert.deepEqual(ntfy.map((n) => n.title), []);
  assert.equal(JSON.parse((await env.DB.prepare(`SELECT v FROM meta WHERE k = 'stav:fotbal-ai'`).first()).v).potvrzeny, 'varovani');
});

test('zkontroluj: nedostupný web', async () => {
  const k = await zkontroluj(PROJEKTY[0], NYNI, async () => { throw new Error('connection refused'); });
  assert.equal(k.stav, 'vypadek');
  assert.match(k.detail[0], /connection refused/);
});

test('návštěvnost: GoatCounter podle projektu, bez událostí', async () => {
  const { navstevnost } = await import('../src/navstevnost.js');
  const puvodni = globalThis.fetch;
  const dotazy = [];
  globalThis.fetch = async (url, init) => {
    dotazy.push({ url, auth: init.headers.authorization });
    if (url.includes('spatny')) return new Response('', { status: 401 });
    return new Response(JSON.stringify({ total: url.includes('start=2026-11-25') ? 700 : 120, total_events: 20 }));
  };
  try {
    const env = { GOATCOUNTER: JSON.stringify({ 'kdy-zapnout': { kod: 'kdy-zapnout', token: 't1' }, 'fotbal-ai': { kod: 'spatny', token: 't2' }, x: {} }) };
    const n = await navstevnost(env, NYNI);
    assert.deepEqual(n['kdy-zapnout'], { kod: 'kdy-zapnout', den: 100, tyden: 680 });
    assert.match(n['fotbal-ai'].chyba, /401/);
    assert.ok(n.x.chyba);
    assert.ok(dotazy.every((d) => d.auth.startsWith('Bearer ')));
    assert.ok(dotazy[0].url.startsWith('https://kdy-zapnout.goatcounter.com/api/v0/stats/total?start='));
  } finally {
    globalThis.fetch = puvodni;
  }
});

// ── stažení chyb pro AI ──
test('export: log se ořízne kolem chyby, bez časů a úklidu', async () => {
  const { orizniLog } = await import('../src/export.js');
  const log = [
    ...Array.from({ length: 200 }, (_, i) => `2026-12-03T01:00:00.0000000Z řádek ${i}`),
    '2026-12-03T01:00:01.0000000Z FAILED tests/test_repo.py::test_x - AssertionError',
    '2026-12-03T01:00:01.0000000Z ##[error]Process completed with exit code 1.',
    '2026-12-03T01:00:01.0000000Z Post job cleanup.',
    '2026-12-03T01:00:01.0000000Z git version 2.56.1',
  ].join('\n');
  const o = orizniLog(log);
  assert.match(o, /FAILED tests\/test_repo.py/);
  assert.doesNotMatch(o, /2026-12-03T/);
  assert.doesNotMatch(o, /git version/);
  assert.ok(o.split('\n').length <= 70);
});

test('Worker: /export/chyby.md stáhne Markdown s GitHub logem', async () => {
  const env = prostredi({ GITHUB_TOKEN: 'gh' });
  const c = await prihlas(env);
  const puvodni = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/actions/runs?')) {
      return Response.json({ workflow_runs: u.includes('akcni-kuchar') ? [{
        id: 9, name: 'CI', head_branch: 'main', event: 'push', status: 'completed', conclusion: 'failure',
        head_sha: 'abcdef123', html_url: 'https://github.com/x/run/9', created_at: '2026-12-03T01:00:00Z', updated_at: '2026-12-03T01:05:00Z',
      }] : [] });
    }
    if (u.includes('/pulls?')) return Response.json([]);
    if (u.includes('/commits/main')) return Response.json({ sha: 'abcdef123' });
    if (u.includes('/runs/9/jobs')) return Response.json({ jobs: [{ id: 77, name: 'Testy (Python 3.12)', conclusion: 'failure', steps: [{ name: 'pytest', conclusion: 'failure' }] }] });
    if (u.includes('/jobs/77/logs')) return new Response('2026-12-03T01:00:00Z FAILED tests/test_repo.py::test_dependencies\n##[error]Process completed with exit code 1.');
    return new Response('nenalezeno', { status: 404 });
  };
  try {
    const r = await worker.fetch(pozadavek('/export/chyby.md', { headers: { cookie: c } }), env);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="chyby-\d{4}-\d\d-\d\d\.md"/);
    const t = await r.text();
    assert.match(t, /# Chyby k opravě/);
    assert.match(t, /### MatejSev\/akcni-kuchar/);
    assert.match(t, /selhal job:\*\* Testy \(Python 3.12\) → krok: pytest/);
    assert.match(t, /FAILED tests\/test_repo.py::test_dependencies/);
  } finally {
    globalThis.fetch = puvodni;
  }
  assert.equal((await worker.fetch(pozadavek('/export/chyby.md'), env)).status, 401);
});

test('Worker: detail projektu, graf odezvy, CSP', async () => {
  const env = prostredi();
  const c = await prihlas(env);
  const { zajistiSchema } = await import('../src/db.js');
  await zajistiSchema(env.DB);
  const nyni = Math.floor(Date.now() / 1000);
  for (let i = 0; i < 5; i++) {
    await env.DB.prepare('INSERT INTO kontroly (projekt, ts, stav, ms, detail, verze) VALUES (?, ?, ?, ?, ?, ?)')
      .bind('kdy-zapnout', nyni - i * 300, i === 2 ? 'vypadek' : 'ok', 200 + i * 10, 'ceny na dnes', '1.2.1').run();
  }
  const r = await worker.fetch(pozadavek('/p/kdy-zapnout', { headers: { cookie: c } }), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  const t = await r.text();
  assert.match(t, /<svg class="graf"/);
  assert.match(t, /class="t-vypadek"/);
  assert.match(t, /Posledních 5 kontrol/);
  assert.match(t, /rel="manifest"/);
  assert.equal((await worker.fetch(pozadavek('/p/neexistuje', { headers: { cookie: c } }), env)).status, 404);
  const p = await (await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env)).text();
  assert.match(p, /K vyřízení/);
  assert.match(p, /href="\/p\/kdy-zapnout"/);
});

// ── 1.3.0: spolehlivost cronu, údržba, souhrny, systém ──
const praguePoUtc = (r, m, d, h, min = 0) => Math.floor(Date.UTC(r, m - 1, d, h, min) / 1000);   // UTC → sekundy

/** Falešný internet: weby (volitelně dole), ntfy (zapisuje do pole), GitHub (volitelně padá). */
function internet({ dole = () => false, ntfy = [], github = 'ok', ntfyStav = 200 } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://ntfy.example')) { ntfy.push(JSON.parse(init.body)); return new Response('{}', { status: ntfyStav }); }
    if (u.startsWith('https://api.github.com')) {
      if (github === 'chyba') throw new Error('GitHub spadl');
      if (u.includes('/actions/runs?')) return Response.json({ workflow_runs: [] }, { headers: { 'x-ratelimit-remaining': '4990', 'x-ratelimit-reset': '1800000000' } });
      if (u.includes('/commits/main')) return Response.json({ sha: 'abcdef1234', commit: { message: 'x', committer: { date: '2026-12-01T00:00:00Z' } } });
      return Response.json([]);
    }
    const p = PROJEKTY.find((x) => u.startsWith(x.web));
    if (p && dole(p.id)) return new Response('chyba', { status: 502 });
    if (u.includes('/version.json')) return Response.json({ verze: '1.0.0', revize: 'abcdef1' });
    if (u.includes('/data/meta.json')) return Response.json({ gen: new Date().toISOString(), days: [{ n: 3 }] });
    if (u.includes('/data/latest.json')) {
      const t = Math.floor(Date.now() / 1000);
      return Response.json({ days: Object.fromEntries([-1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [prahaDatum(t, i), { eur: Array(24).fill(90) }])) });
    }
    if (u.includes('/backend/api/status')) return Response.json({ recipes: 5000, offers: 100, offers_generated_at: new Date().toISOString() });
    return new Response('<html>');
  };
}

async function sInternetem(fake, fn) {
  const puvodni = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = puvodni; }
}

test('migrace 2: hodinové souhrny se doplní ze starých kontrol', async () => {
  const { MIGRACE, zajistiSchema } = await import('../src/db.js');
  const db = d1();
  for (const sql of MIGRACE[0]) await db.prepare(sql).run();
  await db.prepare(`INSERT INTO meta (k, v) VALUES ('schema', '1')`).run();
  for (const [ts, stav] of [[NYNI, 'ok'], [NYNI + 300, 'vypadek'], [NYNI + 600, 'varovani'], [NYNI + 7200, 'ok']]) {
    await db.prepare('INSERT INTO kontroly (projekt, ts, stav, ms) VALUES (?, ?, ?, ?)').bind('kdy-zapnout', ts, stav, 100).run();
  }
  await zajistiSchema(db);
  const r = (await db.prepare('SELECT * FROM dostupnost ORDER BY hodina').all()).results;
  assert.deepEqual(r.map((x) => [x.n, x.ok, x.ms]), [[3, 2, 300], [1, 1, 100]]);
  assert.equal((await db.prepare(`SELECT v FROM meta WHERE k = 'schema'`).first()).v, String(MIGRACE.length));
  assert.ok(await db.prepare(`SELECT v FROM meta WHERE k = 'zalozeno'`).first());
});

test('dostupnost po pražských dnech (zima +1 h, léto +2 h)', async () => {
  const { poDnech } = await import('../src/souhrn.js');
  const h = (ts) => Math.floor(ts / 3600);
  const dny = poDnech([
    { hodina: h(praguePoUtc(2026, 12, 1, 22, 30)), n: 12, ok: 12 },   // 23:30 Praha 1. 12.
    { hodina: h(praguePoUtc(2026, 12, 1, 23, 30)), n: 12, ok: 6 },    // 0:30 Praha 2. 12.
    { hodina: h(praguePoUtc(2026, 7, 1, 22, 30)), n: 12, ok: 12 },    // 0:30 Praha 2. 7. (letní čas)
  ]);
  assert.deepEqual(dny.map((d) => [d.den, d.dostupnost]), [['2026-12-01', 1], ['2026-12-02', 0.5], ['2026-07-02', 1]]);
});

test('cron: chyba GitHubu nezastaví kontroly; běh se zaznamená; /health', async () => {
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal', GITHUB_TOKEN: 'gh' });
  const { hlidej } = await import('../src/hlidani.js');
  const ntfy = [];
  const t = praguePoUtc(2026, 12, 2, 14, 0);                                                    // 15:00 Praha
  await sInternetem(internet({ ntfy, github: 'chyba' }), () => hlidej(env, t * 1000));
  const cron = JSON.parse((await env.DB.prepare(`SELECT v FROM meta WHERE k = 'cron'`).first()).v);
  assert.equal(cron.ts, t);
  assert.ok(cron.chyby.length >= 1);
  assert.match(cron.chyby.join(), /GitHub/);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM kontroly').first()).n, PROJEKTY.length);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM dostupnost').first()).n, PROJEKTY.length);
  // /health: cron je čerstvý (v testu „teď“ = skutečný čas, proto cron zapíšeme na teď)
  const { zapis } = await import('../src/db.js');
  await zapis(env.DB, 'cron', { ts: Math.floor(Date.now() / 1000), ms: 10, chyby: [] });
  const ok = await worker.fetch(pozadavek('/health'), env);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
  await zapis(env.DB, 'cron', { ts: Math.floor(Date.now() / 1000) - 3600, ms: 10, chyby: [] });
  const mlci = await worker.fetch(pozadavek('/health'), env);
  assert.equal(mlci.status, 503);
  assert.match((await mlci.json()).chyba, /cron naposledy/);
  const c = await prihlas(env);
  const prehled = await (await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env)).text();
  assert.match(prehled, /class="banner"/);
  assert.match(prehled, /id="system"/);
});

test('/health: čerstvě nasazený bez cronu je v pořádku, po 20 min bez cronu ne', async () => {
  const env = prostredi();
  assert.equal((await worker.fetch(pozadavek('/health'), env)).status, 200);
  await env.DB.prepare(`UPDATE meta SET v = ? WHERE k = 'zalozeno'`).bind(String(Math.floor(Date.now() / 1000) - 3600)).run();
  const r = await worker.fetch(pozadavek('/health'), env);
  assert.equal(r.status, 503);
  assert.match((await r.json()).chyba, /nikdy neproběhl/);
  assert.equal((await worker.fetch(pozadavek('/health'), { ...env, DB: undefined })).status, 503);
});

test('cron: ranní přehled jednou denně (dožene do 12:00), v pondělí i týdenní souhrn; úklid jednou denně', async () => {
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const { hlidej } = await import('../src/hlidani.js');
  const ntfy = [];
  const beh = (t) => sInternetem(internet({ ntfy }), () => hlidej(env, t * 1000));
  await beh(praguePoUtc(2026, 12, 2, 5, 55));                                                   // 6:55 – ještě ne
  assert.equal(ntfy.filter((n) => /☀️/.test(n.title)).length, 0);
  await beh(praguePoUtc(2026, 12, 2, 8, 10));                                                   // 9:10 – 7:00 vypadlo, dožene
  await beh(praguePoUtc(2026, 12, 2, 8, 15));
  assert.equal(ntfy.filter((n) => /☀️/.test(n.title)).length, 1);
  assert.equal(ntfy.filter((n) => /📊/.test(n.title)).length, 0);                                // středa
  await beh(praguePoUtc(2026, 12, 3, 11, 0));                                                   // čtvrtek 12:00 – pozdě
  assert.equal(ntfy.filter((n) => /☀️/.test(n.title)).length, 1);
  await beh(praguePoUtc(2026, 12, 7, 6, 0));                                                    // pondělí 7:00
  assert.equal(ntfy.filter((n) => /☀️/.test(n.title)).length, 2);
  const tyden = ntfy.find((n) => /📊/.test(n.title));
  assert.ok(tyden);
  for (const p of PROJEKTY) assert.match(tyden.message, new RegExp(`${p.nazev}: dostupnost`));
  assert.equal(JSON.parse((await env.DB.prepare(`SELECT v FROM meta WHERE k = 'uklid_den'`).first()).v), '2026-12-07');
});

test('údržba: výpadek se zapíše, ale nehlásí; po skončení jedno upozornění', async () => {
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const c = await prihlas(env);
  const r = await worker.fetch(pozadavek('/udrzba', {
    method: 'POST', headers: { cookie: c, origin: URL_V, 'content-type': 'application/x-www-form-urlencoded' },
    body: formData({ projekt: 'kdy-zapnout', minut: '60', zpet: '//zlo.example' }),
  }), env);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/#projekty');                                       // žádné přesměrování ven
  const { hlidej } = await import('../src/hlidani.js');
  const ntfy = [];
  const nyni = Math.floor(Date.now() / 1000);
  const dole = (id) => id === 'kdy-zapnout';
  await sInternetem(internet({ ntfy, dole }), () => hlidej(env, nyni * 1000));
  await sInternetem(internet({ ntfy, dole }), () => hlidej(env, (nyni + 300) * 1000));
  await sInternetem(internet({ ntfy, dole }), () => hlidej(env, (nyni + 600) * 1000));
  assert.equal(ntfy.filter((n) => /Kdy zapnout/.test(n.title)).length, 0);
  assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS n FROM incidenty WHERE projekt = 'kdy-zapnout' AND konec IS NULL`).first()).n, 1);
  const t = await (await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env)).text();
  assert.match(t, /Ukončit údržbu/);
  assert.match(t, /upozornění ztlumená/);
  await sInternetem(internet({ ntfy, dole }), () => hlidej(env, (nyni + 3900) * 1000));          // údržba skončila
  const konec = ntfy.filter((n) => /Kdy zapnout/.test(n.title));
  assert.equal(konec.length, 1);
  assert.match(konec[0].title, /údržba skončila, ale není v pořádku/);
  assert.equal(await (await import('../src/udrzba.js')).vUdrzbe(env.DB, 'kdy-zapnout', nyni + 3900), false);
});

test('dlouhý výpadek: připomenutí po 6 h, ne dřív', async () => {
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const { zajistiSchema } = await import('../src/db.js');
  await zajistiSchema(env.DB);
  const { PRIPOMENOUT_S } = await import('../src/hlidani.js');
  const ntfy = [];
  const fake = internet({ ntfy, dole: (id) => id === 'fotbal-ai' });
  await sInternetem(fake, async () => {
    for (let i = 0; i <= PRIPOMENOUT_S / 300 + 2; i++) await kontrolujWeby(env, NYNI + i * 300, fake);
  });
  const tituly = ntfy.filter((n) => /Fotbal AI/.test(n.title)).map((n) => n.title);
  assert.equal(tituly.length, 2);
  assert.match(tituly[0], /web je nedostupný$/);
  assert.match(tituly[1], /stále nefunguje/);
});

test('chyby JS: do mobilu max. 5 nových za hodinu na projekt', async () => {
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const ntfy = [];
  await sInternetem(internet({ ntfy }), async () => {
    for (let i = 0; i < 8; i++) {
      await worker.fetch(pozadavek('/api/chyba', {
        method: 'POST', headers: { origin: 'https://kdyzapnout.tachynous.workers.dev', 'content-type': 'text/plain' },
        body: JSON.stringify({ zprava: `Chyba ${'abcdefgh'[i]}`, zdroj: `/app-${i}.js` }),
      }), env);
    }
  });
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM chyby').first()).n, 8);
  assert.equal(ntfy.length, 5);
});

test('hromadné vyřešení chyb a vyřízení feedbacku (i jen pro projekt)', async () => {
  const env = prostredi();
  const { zajistiSchema } = await import('../src/db.js');
  await zajistiSchema(env.DB);
  for (const [i, p] of [[1, 'kdy-zapnout'], [2, 'kdy-zapnout'], [3, 'fotbal-ai']].entries()) {
    await env.DB.prepare('INSERT INTO chyby (otisk, projekt, zprava, prvni, posledni) VALUES (?, ?, ?, ?, ?)').bind(`o${i}`, p[1], 'x', NYNI, NYNI).run();
    await env.DB.prepare('INSERT INTO feedback (projekt, ts, druh, zprava) VALUES (?, ?, ?, ?)').bind(p[1], NYNI, 'napad', 'x').run();
  }
  const c = await prihlas(env);
  const post = (cesta, telo) => worker.fetch(pozadavek(cesta, {
    method: 'POST', headers: { cookie: c, origin: URL_V, 'content-type': 'application/x-www-form-urlencoded' }, body: formData(telo),
  }), env);
  const r = await post('/chyby/vse/vyreseno', { projekt: 'kdy-zapnout', zpet: '/p/kdy-zapnout' });
  assert.equal(r.headers.get('location'), '/p/kdy-zapnout#chyby');
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM chyby WHERE vyreseno = 0').first()).n, 1);
  await post('/feedback/vse/vyrizeno', {});
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM feedback WHERE vyrizeno = 0').first()).n, 0);
  assert.equal((await post('/feedback/1/vyreseno', {})).status, 404);                            // nesmyslná kombinace
});

test('přihlášení: limit počítá jen špatná hesla; nové heslo odhlásí všechna zařízení', async () => {
  const env = prostredi();
  const zkus = (heslo) => worker.fetch(pozadavek('/prihlaseni', {
    method: 'POST', headers: { origin: URL_V, 'content-type': 'application/x-www-form-urlencoded' }, body: formData({ heslo }),
  }), env);
  for (let i = 0; i < 10; i++) assert.equal((await zkus('tajne-heslo')).status, 303);
  for (let i = 0; i < 6; i++) assert.equal((await zkus('spatne')).status, 401);
  assert.equal((await zkus('tajne-heslo')).status, 429);
  const env2 = prostredi();
  const c = await prihlas(env2);
  assert.equal((await worker.fetch(pozadavek('/api/prehled', { headers: { cookie: c } }), env2)).status, 200);
  assert.equal((await worker.fetch(pozadavek('/api/prehled', { headers: { cookie: c } }), { ...env2, PM_HESLO: 'nove-heslo' })).status, 401);
});

test('ntfy: nedoručené upozornění se ukáže v přehledu; zkušební upozornění', async () => {
  const env = prostredi({ NTFY_URL: 'https://ntfy.example/kanal' });
  const c = await prihlas(env);
  const ntfy = [];
  const r = await sInternetem(internet({ ntfy, ntfyStav: 503 }), () => worker.fetch(pozadavek('/test-upozorneni', {
    method: 'POST', headers: { cookie: c, origin: URL_V },
  }), env));
  assert.equal(r.headers.get('location'), '/?ntfy=chyba#system');
  assert.equal(ntfy.length, 2);                                                                 // 5xx → jeden nový pokus
  const t = await (await worker.fetch(pozadavek('/?ntfy=chyba', { headers: { cookie: c } }), env)).text();
  assert.match(t, /upozornění do mobilu se nedaří poslat: HTTP 503/);
  assert.match(t, /nepodařilo odeslat/);
  await sInternetem(internet({ ntfy }), () => worker.fetch(pozadavek('/test-upozorneni', { method: 'POST', headers: { cookie: c, origin: URL_V } }), env));
  const t2 = await (await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env)).text();
  assert.doesNotMatch(t2, /nedaří poslat/);
});

test('přehled: odkazy na odpovědi z Google Formulářů (jen po přihlášení)', async () => {
  const env = prostredi();
  const c = await prihlas(env);
  const t = await (await worker.fetch(pozadavek('/', { headers: { cookie: c } }), env)).text();
  for (const p of PROJEKTY) assert.ok(t.includes(p.odpovedi.replace('#', '#')), p.id);
  assert.match(t, /Zpětná vazba z formulářů/);
  assert.doesNotMatch(t, /formuláře zpětné vazby:/);
  const d = await (await worker.fetch(pozadavek('/p/akcni-kuchar', { headers: { cookie: c } }), env)).text();
  assert.match(d, /Odpovědi z formuláře/);
  const verejny = await (await worker.fetch(pozadavek('/f/akcni-kuchar'), env)).text();
  assert.doesNotMatch(verejny, /docs\.google\.com/);
});

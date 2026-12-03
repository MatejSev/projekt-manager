// ───────────────────────────────────────────────────────────────
// Projekt manager — monitoring, návštěvnost, zpětná vazba a chyby všech projektů
// na jednom místě. Cloudflare Worker + D1 (SQLite), zdarma.
//
// Veřejné:   /health  /f/<projekt>  /api/feedback  /api/chyba
// Token:     /api/udalost  /hc/<token>/<zdroj>[/fail]
// Přihlášení: /  /api/prehled  (a tlačítka v přehledu)
// Cron:      každých 5 min → hlidani.js
// Architektura a provoz: docs/ARCHITECTURE.md, docs/RUNBOOK.md
// ───────────────────────────────────────────────────────────────
import { limit, zajistiSchema } from './db.js';
import { prahaDatum, ted } from './cas.js';
import { chyba, cors, feedback, signal, udalost } from './api.js';
import { cookie, nastavCookie, overRelaci, otiskNavstevnika, stejne, stejnyPuvod, vytvorRelaci } from './bezpecnost.js';
import { detail, formular, prehled, prihlaseni } from './html.js';
import { hlidej, kontrolujWeby } from './hlidani.js';
import { povolenyPuvod, projekt } from './projekty.js';
import { detailProjektu, souhrn } from './souhrn.js';
import { vypisChyb } from './export.js';
import { VERZE } from './verze.js';

const BEZPECNOST = {
  // skript jen z vlastní domény (/app.js: instalace aplikace, obnovování); žádné cizí zdroje
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',              // no-referrer by u formulářů posílal Origin: null
  'strict-transport-security': 'max-age=31536000',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

const html = (telo, status = 200, extra = {}) => new Response(telo, {
  status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...BEZPECNOST, ...extra },
});
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
const presmeruj = (kam, extra = {}) => new Response(null, { status: 303, headers: { location: kam, ...extra } });

async function prihlasen(request, env) {
  return overRelaci(env.PM_KLIC, cookie(request), ted());
}

async function zpracuj(request, env) {
  const url = new URL(request.url);
  const cesta = url.pathname.replace(/\/+$/, '') || '/';
  const m = request.method;

  if (cesta === '/health') return json({ ok: true, verze: VERZE });
  if (cesta === '/favicon.ico' || cesta === '/robots.txt') {
    return cesta === '/robots.txt' ? new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } }) : new Response(null, { status: 204 });
  }
  if (!env.DB) return json({ ok: false, chyba: 'chybí databáze D1 (binding DB)' }, 500);
  await zajistiSchema(env.DB);

  // ── veřejné rozhraní pro weby a servery ──
  if (m === 'OPTIONS' && (cesta === '/api/feedback' || cesta === '/api/chyba')) {
    const o = request.headers.get('origin');
    return new Response(null, { status: povolenyPuvod(o) ? 204 : 403, headers: povolenyPuvod(o) ? cors(o) : {} });
  }
  if (m === 'POST' && cesta === '/api/feedback') return feedback(request, env);
  if (m === 'POST' && cesta === '/api/chyba') return chyba(request, env);
  if (m === 'POST' && cesta === '/api/udalost') return udalost(request, env);
  const hc = cesta.match(/^\/hc\/([^/]+)\/([^/]+)(\/fail)?$/);
  if (hc && (m === 'GET' || m === 'POST' || m === 'HEAD')) return signal(request, env, decodeURIComponent(hc[1]), hc[2], Boolean(hc[3]));

  const f = cesta.match(/^\/f\/([a-z0-9-]+)$/);
  if (f && m === 'GET') {
    const p = projekt(f[1]);
    if (!p) return html('<p>Neznámý projekt.</p>', 404);
    const odkud = url.searchParams.get('stranka') || request.headers.get('referer') || '';
    return html(formular(p, { diky: url.searchParams.has('diky'), chyba: url.searchParams.get('chyba') || '', stranka: odkud.slice(0, 300) }));
  }

  // ── přihlášení ──
  if (cesta === '/prihlaseni' && m === 'POST') {
    if (!env.PM_HESLO || !env.PM_KLIC) return html(prihlaseni('Projekt manager nemá nastavené heslo (tajemství PM_HESLO a PM_KLIC).'), 500);
    if (!stejnyPuvod(request)) return html(prihlaseni('Neplatný požadavek.'), 403);
    const nyni = ted();
    const kdo = await otiskNavstevnika(request, env, prahaDatum(nyni));
    if (!(await limit(env.DB, `login:${kdo}`, 6, 900, nyni))) return html(prihlaseni('Moc pokusů – zkuste to za 15 minut.'), 429);
    const heslo = new URLSearchParams(await request.text()).get('heslo') || '';
    if (!stejne(heslo, env.PM_HESLO)) return html(prihlaseni('Špatné heslo.'), 401);
    return presmeruj('/', { 'set-cookie': nastavCookie(await vytvorRelaci(env.PM_KLIC, nyni)) });
  }
  if (cesta === '/odhlaseni' && m === 'POST') return presmeruj('/', { 'set-cookie': nastavCookie('', 0) });

  if (!(await prihlasen(request, env))) {
    if (cesta.startsWith('/api/')) return json({ ok: false, chyba: 'nepřihlášen' }, 401);
    return html(prihlaseni(), cesta === '/' ? 200 : 401);
  }

  // ── jen pro přihlášeného ──
  if (cesta === '/' && m === 'GET') {
    const nyni = ted();
    return html(prehled({ ...(await souhrn(env, nyni)), verze: VERZE }, nyni));
  }
  const pd = cesta.match(/^\/p\/([a-z0-9-]+)$/);
  if (pd && m === 'GET') {
    const p = projekt(pd[1]);
    if (!p) return html('<p>Neznámý projekt.</p>', 404);
    const nyni = ted();
    return html(detail({ ...(await detailProjektu(env, p, nyni)), verze: VERZE }, nyni));
  }
  if (cesta === '/export/chyby.md' && m === 'GET') {
    const nyni = ted();
    const text = await vypisChyb(env, nyni, { bezGithubu: url.searchParams.get('github') === '0' });
    return new Response(text, { headers: {
      'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
      'content-disposition': `attachment; filename="chyby-${prahaDatum(nyni)}.md"`,
    } });
  }
  if (cesta === '/api/prehled' && m === 'GET') {
    const s = await souhrn(env, ted());
    return json({ ...s, projekty: s.projekty.map(({ p, d }) => ({ id: p.id, nazev: p.nazev, ...d })) });
  }
  if (m === 'POST') {
    if (!stejnyPuvod(request)) return html('<p>Neplatný požadavek.</p>', 403);
    if (cesta === '/zkontrolovat') { await kontrolujWeby(env, ted()); return presmeruj('/'); }
    const a = cesta.match(/^\/(feedback|chyby)\/(\d+)\/(vyrizeno|vyreseno)$/);
    if (a) {
      const sql = a[1] === 'feedback' ? `UPDATE feedback SET vyrizeno = 1 WHERE id = ?` : `UPDATE chyby SET vyreseno = 1 WHERE id = ?`;
      await env.DB.prepare(sql).bind(Number(a[2])).run();
      return presmeruj(`/#${a[1]}`);
    }
  }
  return html('<p>Stránka neexistuje.</p>', 404);
}

export default {
  async fetch(request, env) {
    try {
      return await zpracuj(request, env);
    } catch (e) {
      console.error('Projekt manager:', e?.stack || e);
      return json({ ok: false, chyba: 'vnitřní chyba' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(hlidej(env, event.scheduledTime).catch((e) => console.error('Projekt manager cron:', e?.stack || e)));
  },
};

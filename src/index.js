// ───────────────────────────────────────────────────────────────
// Projekt manager — monitoring, návštěvnost, zpětná vazba a chyby všech projektů
// na jednom místě. Cloudflare Worker + D1 (SQLite), zdarma.
//
// Veřejné:   /health (503, když cron mlčí)  /f/<projekt>  /api/feedback  /api/chyba
// Token:     /api/udalost  /hc/<token>/<zdroj>[/fail]
// Přihlášení: /  /p/<projekt>  /api/prehled  /export/chyby.md  (a tlačítka v přehledu:
//            vyřízeno/vyřešeno i hromadně, údržba, zkontrolovat teď, testovací upozornění)
// Cron:      každých 5 min → hlidani.js
// Architektura a provoz: docs/ARCHITECTURE.md, docs/RUNBOOK.md
// ───────────────────────────────────────────────────────────────
import { limit, zajistiSchema, zapocitej } from './db.js';
import { doRana, prahaDatum, ted } from './cas.js';
import { chyba, cors, feedback, signal, udalost } from './api.js';
import { cookie, nastavCookie, overRelaci, otiskNavstevnika, stejne, stejnyPuvod, vytvorRelaci } from './bezpecnost.js';
import { detail, formular, prehled, prihlaseni } from './html.js';
import { hlidej, kontrolujWeby } from './hlidani.js';
import { PROJEKTY, povolenyPuvod, projekt } from './projekty.js';
import { detailProjektu, souhrn, stavSystemu } from './souhrn.js';
import { nastavUdrzbu, VOLBY_MINUT } from './udrzba.js';
import { upozorni } from './upozorneni.js';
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
  return overRelaci(env.PM_KLIC, cookie(request), ted(), env.PM_HESLO);
}

/** Kam se vrátit po akci v přehledu: jen vlastní cesta (/, /p/<id>), nikdy cizí adresa. */
const zpet = (hodnota, kotva) => {
  const c = String(hodnota || '/');
  return `${/^\/(p\/[a-z0-9-]+)?$/.test(c) ? c : '/'}${kotva ? `#${kotva}` : ''}`;
};

/** Stav Projekt manageru zvenku (uptime.yml, scripts/healthcheck.py): 503, když cron mlčí nebo nejde databáze. */
async function zdravi(env) {
  if (!env.DB) return json({ ok: false, verze: VERZE, chyba: 'chybí databáze D1 (binding DB)' }, 503);
  try {
    await zajistiSchema(env.DB);
    const nyni = ted();
    const s = await stavSystemu(env, nyni);
    const cron = s.cron?.ts ? { pred_s: nyni - s.cron.ts, chyby: s.cron.chyby?.length || 0 } : null;
    if (s.beh && !s.beh.ok) return json({ ok: false, verze: VERZE, chyba: s.beh.text, cron }, 503);
    return json({ ok: true, verze: VERZE, cron });
  } catch (e) {
    return json({ ok: false, verze: VERZE, chyba: `databáze: ${String(e?.message || e).slice(0, 200)}` }, 503);
  }
}

async function zpracuj(request, env) {
  const url = new URL(request.url);
  const cesta = url.pathname.replace(/\/+$/, '') || '/';
  const m = request.method;

  if (cesta === '/health') return zdravi(env);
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
    // počítají se jen špatná hesla (6 za 15 min z jedné adresy)
    if (!(await limit(env.DB, `login:${kdo}`, 6, 900, nyni, { zapocitat: false }))) return html(prihlaseni('Moc pokusů – zkuste to za 15 minut.'), 429);
    const heslo = new URLSearchParams(await request.text()).get('heslo') || '';
    if (!stejne(heslo, env.PM_HESLO)) {
      await zapocitej(env.DB, `login:${kdo}`, nyni);
      return html(prihlaseni('Špatné heslo.'), 401);
    }
    return presmeruj('/', { 'set-cookie': nastavCookie(await vytvorRelaci(env.PM_KLIC, nyni, env.PM_HESLO)) });
  }
  if (cesta === '/odhlaseni' && m === 'POST') return presmeruj('/', { 'set-cookie': nastavCookie('', 0) });

  if (!(await prihlasen(request, env))) {
    if (cesta.startsWith('/api/')) return json({ ok: false, chyba: 'nepřihlášen' }, 401);
    return html(prihlaseni(), cesta === '/' ? 200 : 401);
  }

  // ── jen pro přihlášeného ──
  if (cesta === '/' && m === 'GET') {
    const nyni = ted();
    return html(prehled({ ...(await souhrn(env, nyni)), verze: VERZE }, nyni, { ntfy: url.searchParams.get('ntfy') || '' }));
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
    const form = new URLSearchParams((await request.text()).slice(0, 2000));
    if (cesta === '/zkontrolovat') { await kontrolujWeby(env, ted()); return presmeruj(zpet(form.get('zpet'))); }
    if (cesta === '/test-upozorneni') {
      const ok = await upozorni(env, { titulek: '🔔 Projekt manager: zkušební upozornění', zprava: 'Kanál ntfy funguje – sem budou chodit výpadky, chyby a ranní přehled.', priorita: 3, stitky: ['bell'] });
      return presmeruj(`/?ntfy=${env.NTFY_URL ? (ok ? 'ok' : 'chyba') : 'chybi'}#system`);
    }
    if (cesta === '/udrzba') {
      const cil = form.get('projekt') === 'vse' ? PROJEKTY : [projekt(form.get('projekt'))].filter(Boolean);
      const volba = form.get('minut');
      const minut = volba === 'rano' ? Math.round(doRana(ted()) / 60) : VOLBY_MINUT.includes(Number(volba)) ? Number(volba) : 0;
      if (!cil.length) return html('<p>Neznámý projekt.</p>', 400);
      for (const p of cil) await nastavUdrzbu(env.DB, p.id, minut, ted());
      return presmeruj(zpet(form.get('zpet'), 'projekty'));
    }
    const a = cesta.match(/^\/(?:(feedback)\/(\d+|vse)\/vyrizeno|(chyby)\/(\d+|vse)\/vyreseno)$/);
    if (a) {
      const [tabulka, sloupec, id] = a[1] ? ['feedback', 'vyrizeno', a[2]] : ['chyby', 'vyreseno', a[4]];
      if (id === 'vse') {
        const p = projekt(form.get('projekt'));
        await env.DB.prepare(`UPDATE ${tabulka} SET ${sloupec} = 1 WHERE ${sloupec} = 0${p ? ' AND projekt = ?' : ''}`).bind(...(p ? [p.id] : [])).run();
      } else {
        await env.DB.prepare(`UPDATE ${tabulka} SET ${sloupec} = 1 WHERE id = ?`).bind(Number(id)).run();
      }
      return presmeruj(zpet(form.get('zpet'), tabulka));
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

// ───────────────────────────────────────────────────────────────
// api.js — co do Projekt manageru posílají weby, servery a GitHub
//
//   POST /api/feedback     zpráva od návštěvníka (z formuláře /f/<projekt> nebo ze serveru projektu)
//   POST /api/chyba        chyba JavaScriptu z prohlížeče (sendBeacon)
//   POST /api/udalost      nasazení a jiné události (servery, GitHub Actions; token)
//   GET|POST /hc/<token>/<zdroj>[/fail]   signál „žiju“ (kompatibilní s healthchecks.io)
// ───────────────────────────────────────────────────────────────
import { prahaDatum, ted } from './cas.js';
import { limit } from './db.js';
import { jeManager, otiskChyby, otiskNavstevnika, overToken, stejne } from './bezpecnost.js';
import { PROJEKTY, povolenyPuvod, projekt } from './projekty.js';
import { upozorni } from './upozorneni.js';
import { vUdrzbe } from './udrzba.js';

/** Nové chyby JS do mobilu: max. tolik za hodinu na projekt (vadné nasazení jinak zahltí ntfy; v přehledu jsou všechny). */
export const NTFY_CHYB_ZA_HODINU = 5;

export const DRUHY = { chyba: 'Chyba', napad: 'Nápad', pochvala: 'Pochvala', jine: 'Jiné' };

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });

export function cors(origin) {
  return origin ? {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  } : {};
}

const orez = (s, n) => (s == null ? null : String(s).trim().slice(0, n) || null);

/** Kontrola feedbacku. Vrací { ok, data } nebo { ok: false, chyba }. */
export function overFeedback(vstup) {
  const p = projekt(vstup?.projekt);
  if (!p) return { ok: false, chyba: 'neznámý projekt' };
  if (vstup.web) return { ok: false, chyba: 'spam', spam: true };                // past na roboty (skryté pole)
  const zprava = String(vstup.zprava ?? vstup.message ?? '').trim();
  if (zprava.length < 3) return { ok: false, chyba: 'Zpráva je moc krátká.' };
  if (zprava.length > 3000) return { ok: false, chyba: 'Zpráva je moc dlouhá (max. 3000 znaků).' };
  const druh = DRUHY[vstup.druh ?? vstup.kind] ? (vstup.druh ?? vstup.kind) : 'jine';
  const email = orez(vstup.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, chyba: 'E-mail nevypadá správně.' };
  return { ok: true, data: { projekt: p.id, druh, zprava, email, stranka: orez(vstup.stranka ?? vstup.page, 300) } };
}

async function nactiTelo(request) {
  const typ = request.headers.get('content-type') || '';
  const text = (await request.text()).slice(0, 20_000);
  if (typ.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(text));
  try { return JSON.parse(text || '{}'); } catch { return null; }
}

const panel = (env, cesta = '/') => (env.PM_URL ? `${env.PM_URL.replace(/\/$/, '')}${cesta}` : null);

export async function feedback(request, env) {
  const nyni = ted();
  const origin = request.headers.get('origin');
  const serverem = overToken(env, request);
  const formularem = jeManager(request);
  const zWebu = povolenyPuvod(origin);
  if (!serverem && !formularem && !zWebu) return json({ ok: false, chyba: 'nepovolený původ' }, 403);
  const hlavicky = zWebu ? cors(origin) : {};
  const vstup = await nactiTelo(request);
  const v = overFeedback(vstup || {});
  const zpet = (ok, zprava) => (formularem && !(request.headers.get('accept') || '').includes('json')
    ? Response.redirect(new URL(`/f/${encodeURIComponent(vstup?.projekt || '')}?${ok ? 'diky=1' : `chyba=${encodeURIComponent(zprava)}`}`, request.url).toString(), 303)
    : json(ok ? { ok: true } : { ok: false, chyba: zprava }, ok ? 200 : 400, hlavicky));
  if (!v.ok) return v.spam ? zpet(true) : zpet(false, v.chyba);
  if (!serverem) {
    const kdo = await otiskNavstevnika(request, env, prahaDatum(nyni));
    if (!(await limit(env.DB, `fb:${kdo}`, 8, 3600, nyni))) return zpet(false, 'Moc zpráv za sebou – zkuste to prosím za chvíli.');
  }
  const d = v.data;
  await env.DB.prepare(`INSERT INTO feedback (projekt, ts, druh, zprava, email, stranka, ua) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(d.projekt, nyni, d.druh, d.zprava, d.email, d.stranka, orez(vstup.ua ?? request.headers.get('user-agent'), 200)).run();
  await upozorni(env, {
    titulek: `💬 ${projekt(d.projekt).nazev}: ${DRUHY[d.druh]}`,
    zprava: `${d.zprava.slice(0, 400)}${d.email ? `\n— ${d.email}` : ''}`,
    priorita: d.druh === 'chyba' ? 4 : 3, stitky: ['speech_balloon'], odkaz: panel(env, '/#feedback'),
  });
  return zpet(true);
}

export async function chyba(request, env) {
  const nyni = ted();
  const origin = request.headers.get('origin');
  const serverem = overToken(env, request);
  const zWebu = povolenyPuvod(origin);
  if (!serverem && !zWebu) return new Response(null, { status: 403 });
  const hlavicky = zWebu ? cors(origin) : {};
  const v = await nactiTelo(request);
  const p = projekt(v?.projekt) || zWebu;
  const zprava = orez(v?.zprava ?? v?.message, 500);
  if (!p || !zprava || (zWebu && p.id !== zWebu.id)) return new Response(null, { status: 400, headers: hlavicky });
  if (!serverem) {
    const kdo = await otiskNavstevnika(request, env, prahaDatum(nyni));
    if (!(await limit(env.DB, `err:${kdo}`, 30, 600, nyni))) return new Response(null, { status: 429, headers: hlavicky });
  }
  const zdroj = orez(v.zdroj ?? v.source, 300);
  const otisk = await otiskChyby(p.id, zprava, zdroj);
  const byla = await env.DB.prepare(`SELECT id, vyreseno FROM chyby WHERE otisk = ?`).bind(otisk).first();
  if (byla) {
    await env.DB.prepare(`UPDATE chyby SET pocet = pocet + 1, posledni = ?, vyreseno = 0, stranka = COALESCE(?, stranka) WHERE id = ?`)
      .bind(nyni, orez(v.stranka ?? v.page, 300), byla.id).run();
  } else {
    await env.DB.prepare(`INSERT INTO chyby (otisk, projekt, zprava, zdroj, stranka, ua, prvni, posledni) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(otisk, p.id, zprava, zdroj, orez(v.stranka ?? v.page, 300), orez(request.headers.get('user-agent'), 200), nyni, nyni).run();
  }
  if ((!byla || byla.vyreseno) && (await limit(env.DB, `ntfy-chyba:${p.id}`, NTFY_CHYB_ZA_HODINU, 3600, nyni))) {
    await upozorni(env, {
      titulek: `🐞 ${p.nazev}: ${byla ? 'chyba se vrátila' : 'nová chyba v prohlížeči'}`,
      zprava: `${zprava}${zdroj ? `\n${zdroj}` : ''}`, priorita: 4, stitky: ['beetle'], odkaz: panel(env, '/#chyby'),
    });
  }
  return new Response(null, { status: 204, headers: hlavicky });
}

const STAVY_UDALOSTI = ['ok', 'chyba', 'navrat', 'info'];

export async function udalost(request, env) {
  if (!overToken(env, request)) return json({ ok: false, chyba: 'chybí token' }, 401);
  const v = await nactiTelo(request);
  const p = projekt(v?.projekt);
  if (!p) return json({ ok: false, chyba: 'neznámý projekt' }, 400);
  const stav = STAVY_UDALOSTI.includes(v.stav) ? v.stav : 'info';
  const druh = orez(v.druh, 40) || 'nasazeni';
  const nyni = ted();
  await env.DB.prepare(`INSERT INTO udalosti (projekt, ts, druh, stav, verze, revize, zprava) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(p.id, nyni, druh, stav, orez(v.verze, 40), orez(v.revize ?? v.commit, 40), orez(v.zprava, 1000)).run();
  if ((stav === 'chyba' || stav === 'navrat') && !(await vUdrzbe(env.DB, p.id, nyni))) {
    await upozorni(env, {
      titulek: `${stav === 'chyba' ? '🔴' : '↩️'} ${p.nazev}: ${druh === 'nasazeni' ? (stav === 'chyba' ? 'nasazení selhalo' : 'nasazení vráceno') : druh}`,
      zprava: orez(v.zprava, 800) || `${v.verze || ''} ${v.revize || ''}`, priorita: stav === 'chyba' ? 5 : 4,
      stitky: ['rotating_light'], odkaz: panel(env, '/#nasazeni'),
    });
  }
  return json({ ok: true });
}

/** Signál „žiju“ ze serveru: /hc/<token>/<zdroj> (OK) nebo /hc/<token>/<zdroj>/fail (problém). */
export async function signal(request, env, token, zdroj, fail) {
  if (!env.INGEST_TOKEN || !stejne(token, env.INGEST_TOKEN)) return new Response('forbidden\n', { status: 403 });
  if (!/^[a-z0-9-]{2,40}$/.test(zdroj)) return new Response('bad source\n', { status: 400 });
  const nyni = ted();
  const zprava = request.method === 'POST' ? (await request.text()).slice(0, 4000) : null;
  const pred = await env.DB.prepare(`SELECT ok FROM signaly WHERE zdroj = ?`).bind(zdroj).first();
  await env.DB.prepare(`INSERT INTO signaly (zdroj, ts, ok, zprava) VALUES (?, ?, ?, ?)
      ON CONFLICT(zdroj) DO UPDATE SET ts = excluded.ts, ok = excluded.ok, zprava = excluded.zprava`)
    .bind(zdroj, nyni, fail ? 0 : 1, zprava).run();
  // změna ok ↔ problém; server s vlastním monitoringem (fotbal fbx-health) upozorňuje sám – nezdvojovat
  const p = PROJEKTY.find((x) => x.server === zdroj);
  const vlastni = Boolean(p?.vlastniUpozorneni);
  if (pred && Boolean(pred.ok) === Boolean(fail) && !vlastni && !(p && (await vUdrzbe(env.DB, p.id, nyni)))) {
    await upozorni(env, {
      titulek: fail ? `🔴 ${zdroj}: server hlásí problém` : `✅ ${zdroj}: server zase v pořádku`,
      zprava: (zprava || '').slice(0, 1500) || (fail ? 'kritický stav' : 'vše v pořádku'),
      priorita: fail ? 4 : 3, stitky: [fail ? 'warning' : 'white_check_mark'], odkaz: panel(env, '/#servery'),
    });
  }
  return new Response('OK\n', { status: 200, headers: { 'content-type': 'text/plain' } });
}

// ───────────────────────────────────────────────────────────────
// bezpecnost.js — přihlášení, podpisy, tokeny, otisky
//
// Přihlášení heslem (tajemství PM_HESLO) → podepsaná cookie (HMAC-SHA256
// klíčem PM_KLIC) na 30 dní; nové heslo zneplatní všechny relace. Servery
// a GitHub posílají data s tokenem INGEST_TOKEN. IP adresy se nikde
// neukládají – jen jejich otisk s denní solí.
// ───────────────────────────────────────────────────────────────

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

async function hmac(klic, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(klic), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}

/** Porovnání bez úniku času (délka a obsah). */
export function stejne(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = enc.encode(a), y = enc.encode(b);
  let r = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) r |= (x[i] || 0) ^ (y[i] || 0);
  return r === 0;
}

export const COOKIE = 'pm';
export const PLATNOST_S = 30 * 86400;

// Podpis relace zahrnuje otisk hesla: změna PM_HESLO odhlásí všechna zařízení (i ukradenou cookie).
const obsahRelace = async (exp, heslo) => `relace:${exp}:${(await sha256(`pm-heslo:${heslo || ''}`)).slice(0, 16)}`;

export async function vytvorRelaci(klic, nyni, heslo = '') {
  const exp = nyni + PLATNOST_S;
  return `${exp}.${await hmac(klic, await obsahRelace(exp, heslo))}`;
}

export async function overRelaci(klic, hodnota, nyni, heslo = '') {
  if (!klic || !hodnota) return false;
  const [exp, podpis] = String(hodnota).split('.');
  if (!exp || !podpis || !/^\d+$/.test(exp) || Number(exp) < nyni) return false;
  return stejne(podpis, await hmac(klic, await obsahRelace(exp, heslo)));
}

export function cookie(request, jmeno = COOKIE) {
  const c = request.headers.get('cookie') || '';
  for (const cast of c.split(/;\s*/)) {
    const i = cast.indexOf('=');
    if (i > 0 && cast.slice(0, i) === jmeno) return decodeURIComponent(cast.slice(i + 1));
  }
  return null;
}

export const nastavCookie = (hodnota, maxAge = PLATNOST_S) =>
  `${COOKIE}=${hodnota}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`;

/** Token pro servery a GitHub: hlavička Authorization: Bearer … */
export function overToken(env, request, token = null) {
  const t = token ?? (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return Boolean(env.INGEST_TOKEN) && stejne(t, env.INGEST_TOKEN);
}

/** Otisk návštěvníka pro limity: IP + den + tajný klíč → nedá se zpětně zjistit IP. */
export async function otiskNavstevnika(request, env, datum) {
  const ip = request.headers.get('cf-connecting-ip') || 'neznama';
  return (await sha256(`${ip}|${datum}|${env.PM_KLIC || ''}`)).slice(0, 24);
}

/** Otisk chyby: stejná chyba ze stejného místa = jedna skupina (čísla a adresy se ignorují). */
export async function otiskChyby(projekt, zprava, zdroj) {
  const norm = String(zprava || '').toLowerCase()
    .replace(/https?:\/\/\S+/g, 'URL')
    .replace(/\b[0-9a-f]{8,}\b/g, 'ID')
    .replace(/\d+/g, 'N')
    .slice(0, 300);
  const soubor = String(zdroj || '').split(/[?#]/)[0].replace(/-[0-9a-zA-Z_]{6,}(\.\w+)$/, '$1');   // app-AbC123.js → app.js
  return (await sha256(`${projekt}|${norm}|${soubor}`)).slice(0, 32);
}

/** Je Origin adresa samotného Projekt manageru? (porovnává se i s hlavičkou Host – wrangler dev mění request.url) */
export function jeManager(request, o = request.headers.get('origin')) {
  if (!o) return false;
  try {
    const u = new URL(o);
    return o === new URL(request.url).origin || u.host === request.headers.get('host');
  } catch { return false; }
}

/** Stejný původ požadavku (ochrana formulářů v přehledu proti podvrženým odeslání). */
export function stejnyPuvod(request) {
  return !request.headers.get('origin') || jeManager(request);
}

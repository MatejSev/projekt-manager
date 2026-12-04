// ───────────────────────────────────────────────────────────────
// upozornění do mobilu přes ntfy (tajemství NTFY_URL = https://ntfy.sh/kanal)
//
// Posílá se JSON (titulky s diakritikou v hlavičkách HTTP nefungují).
// Priorita: 5 = výpadek, 4 = selhání / varování, 3 = feedback, 2 = přehled.
// Bez NTFY_URL se nic neposílá (vývoj, testy). Výsledek posledního odeslání
// se ukládá (meta „ntfy“) a ukazuje v přehledu v sekci Systém – nefunkční
// kanál tak nezůstane bez povšimnutí. Síťová chyba / 5xx = jeden nový pokus.
// ───────────────────────────────────────────────────────────────
import { zapis } from './db.js';

const pockej = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function posli(url, hlavicky, telo) {
  for (let pokus = 1; ; pokus++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: hlavicky, body: telo, signal: AbortSignal.timeout(10_000) });
      await r.body?.cancel?.();
      if (r.ok || r.status < 500 || pokus >= 2) return r.ok ? null : `HTTP ${r.status}`;
    } catch (e) {
      if (pokus >= 2) return String(e?.message || e);
    }
    await pockej(1500);
  }
}

async function zaznamenej(env, chyba) {
  if (!env.DB) return;
  try {
    await zapis(env.DB, 'ntfy', { ok: !chyba, ts: Math.floor(Date.now() / 1000), ...(chyba ? { chyba } : {}) });
  } catch { /* stav kanálu je jen informace */ }
}

export async function upozorni(env, { titulek, zprava, priorita = 3, stitky = [], odkaz = null }) {
  if (!env.NTFY_URL) return false;
  let url;
  try { url = new URL(env.NTFY_URL); } catch { await zaznamenej(env, 'NTFY_URL není platná adresa'); return false; }
  const kanal = url.pathname.replace(/^\/+|\/+$/g, '');
  if (!kanal) { await zaznamenej(env, 'NTFY_URL nemá kanál (https://ntfy.sh/<kanal>)'); return false; }
  const hlavicky = { 'content-type': 'application/json' };
  if (env.NTFY_TOKEN) hlavicky.authorization = `Bearer ${env.NTFY_TOKEN}`;
  const chyba = await posli(url.origin, hlavicky, JSON.stringify({
    topic: kanal, title: titulek, message: String(zprava || '').slice(0, 3500), priority: priorita, tags: stitky,
    ...(odkaz ? { click: odkaz } : {}),
  }));
  await zaznamenej(env, chyba);
  return !chyba;
}

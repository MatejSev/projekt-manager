// ───────────────────────────────────────────────────────────────
// udrzba.js — ztlumení upozornění projektu (plánovaná údržba)
//
// V přehledu „Údržba 1 h / 8 h / do zítřka“: kontroly běží dál a výpadky se
// zapisují, jen do mobilu nechodí upozornění na web, server a nasazení
// tohoto projektu. Zpětná vazba a chyby z prohlížečů se neztlumují.
// Po skončení údržby přijde jedno upozornění, pokud projekt není v pořádku.
// Uloženo v meta: udrzba:<projekt> = { do: ts, od: ts }.
// ───────────────────────────────────────────────────────────────
import { zapis } from './db.js';

const KLIC = 'udrzba:';

/** Všechny údržby: { projekt: { do, od } } (i prošlé – úklid dělá konecUdrzby). */
export async function udrzby(db) {
  const r = await db.prepare(`SELECT k, v FROM meta WHERE k LIKE 'udrzba:%'`).all();
  const out = {};
  for (const x of r.results || []) {
    try { out[x.k.slice(KLIC.length)] = JSON.parse(x.v); } catch { /* poškozený záznam – ignorovat */ }
  }
  return out;
}

/** Je projekt teď v údržbě? */
export async function vUdrzbe(db, projekt, nyni) {
  const r = await db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(KLIC + projekt).first();
  if (!r) return false;
  try { return JSON.parse(r.v).do > nyni; } catch { return false; }
}

/** Zapne údržbu na `minut` minut (0 = ukončit hned). */
export async function nastavUdrzbu(db, projekt, minut, nyni) {
  if (minut > 0) await zapis(db, KLIC + projekt, { od: nyni, do: nyni + minut * 60 });
  else await db.prepare(`DELETE FROM meta WHERE k = ?`).bind(KLIC + projekt).run();
}

/** Prošlé údržby smaže a vrátí id projektů, kterým právě skončily. */
export async function konecUdrzby(db, nyni) {
  const vse = await udrzby(db);
  const skoncene = Object.entries(vse).filter(([, u]) => !(u?.do > nyni)).map(([id]) => id);
  for (const id of skoncene) await db.prepare(`DELETE FROM meta WHERE k = ?`).bind(KLIC + id).run();
  return skoncene;
}

/** Délka údržby z formuláře: povolené volby v minutách (do zítřka 7:00 počítá přehled). */
export const VOLBY_MINUT = [60, 480];

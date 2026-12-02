// ───────────────────────────────────────────────────────────────
// stav.js — kdy poslat upozornění (bez planých poplachů)
//
// Zhoršení se potvrdí až při druhé kontrole po sobě (1 krátký výpadek
// = restart, ne problém), zlepšení hned. Upozornění jde jen při změně
// potvrzeného stavu. Čistá funkce – testuje ji test/test.mjs.
// ───────────────────────────────────────────────────────────────

const PORADI = { ok: 0, varovani: 1, vypadek: 2 };
export const POTVRDIT_PO = 2;

/**
 * @param {{potvrzeny:string, kandidat:string|null, pocet:number, od:number}|null} predchozi
 * @param {'ok'|'varovani'|'vypadek'} novy  výsledek poslední kontroly
 * @param {number} nyni
 * @returns {{stav: object, zmena: null | {z:string, na:string, od:number}}}
 */
export function prechod(predchozi, novy, nyni) {
  const p = predchozi || { potvrzeny: 'ok', kandidat: null, pocet: 0, od: nyni };
  if (novy === p.potvrzeny) return { stav: { ...p, kandidat: null, pocet: 0 }, zmena: null };
  const pocet = p.kandidat === novy ? p.pocet + 1 : 1;
  const zlepseni = PORADI[novy] < PORADI[p.potvrzeny];
  if (zlepseni || pocet >= POTVRDIT_PO) {
    return {
      stav: { potvrzeny: novy, kandidat: null, pocet: 0, od: nyni },
      zmena: { z: p.potvrzeny, na: novy, od: p.od },
    };
  }
  return { stav: { ...p, kandidat: novy, pocet }, zmena: null };
}

/** Celkový stav více projektů (nejhorší vyhrává). */
export const celkovy = (stavy) => stavy.reduce((a, s) => (PORADI[s] > PORADI[a] ? s : a), 'ok');

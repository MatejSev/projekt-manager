// ───────────────────────────────────────────────────────────────
// stav.js — kdy je problém skutečný (bez planých poplachů)
//
// Zhoršení se potvrdí až podle DOBY trvání, ne podle jedné kontroly:
//   výpadek  musí trvat aspoň 10 min (3 kontroly po sobě, každá už sama
//            zkouší web až 3×) – restart serveru nebo zaškobrtnutí sítě
//            se tak nikdy nenahlásí
//   varování musí trvat aspoň 30 min
// Zlepšení se potvrdí po 2 kontrolách po sobě (web, který „bliká“, tak
// neposílá střídavě výpadek / v pořádku). Výsledek „nejiste“ (problém na
// straně Projekt manageru, ne webu) stav vůbec nemění.
// Čistá funkce – testuje ji test/test.mjs.
// ───────────────────────────────────────────────────────────────

const PORADI = { ok: 0, varovani: 1, vypadek: 2 };
export const POTVRDIT_S = { vypadek: 10 * 60, varovani: 30 * 60 };
export const ZLEPSENI_PO = 2;

/**
 * @param {{potvrzeny:string, kandidat:string|null, pocet:number, prvni?:number|null, od:number}|null} predchozi
 * @param {'ok'|'varovani'|'vypadek'|'nejiste'} novy  výsledek poslední kontroly
 * @param {number} nyni
 * @returns {{stav: object, zmena: null | {z:string, na:string, od:number, ohlaseno:boolean}}}
 */
export function prechod(predchozi, novy, nyni) {
  const p = predchozi || { potvrzeny: 'ok', kandidat: null, pocet: 0, prvni: null, od: nyni };
  if (!(novy in PORADI)) return { stav: p, zmena: null };                 // nejisté – nic neměnit
  if (novy === p.potvrzeny) return { stav: { ...p, kandidat: null, pocet: 0, prvni: null }, zmena: null };
  const horsi = PORADI[novy] > PORADI[p.potvrzeny];
  const stejnySmer = p.kandidat != null && p.kandidat in PORADI && (PORADI[p.kandidat] > PORADI[p.potvrzeny]) === horsi;
  const prvni = stejnySmer ? (p.prvni ?? nyni) : nyni;
  const pocet = stejnySmer ? (p.pocet || 0) + 1 : 1;
  const potvrdit = horsi ? nyni - prvni >= POTVRDIT_S[novy] : pocet >= ZLEPSENI_PO;
  if (!potvrdit) return { stav: { ...p, kandidat: novy, pocet, prvni }, zmena: null };
  return {
    stav: { potvrzeny: novy, kandidat: null, pocet: 0, prvni: null, od: horsi ? prvni : nyni },
    zmena: { z: p.potvrzeny, na: novy, od: p.od, ohlaseno: Boolean(p.ohlaseno) },
  };
}

/** Celkový stav více projektů (nejhorší vyhrává). */
export const celkovy = (stavy) => stavy.reduce((a, s) => ((PORADI[s] ?? 0) > (PORADI[a] ?? 0) ? s : a), 'ok');

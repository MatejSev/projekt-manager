// ───────────────────────────────────────────────────────────────
// souhrn.js — data pro přehled: stav projektů, co vyžaduje pozornost
// ───────────────────────────────────────────────────────────────
import { cti } from './db.js';
import { pred } from './cas.js';
import { PROJEKTY } from './projekty.js';

/** Běží na webu poslední verze? (čistá funkce – testy v test/test.mjs) */
export function vyhodnotNasazeni(p, verze, repo, nyni) {
  if (!repo || repo.chybi) return null;
  if (p.nasazeni === 'release') {
    if (!repo.vydani) return null;
    const cil = repo.vydani.tag.replace(/^v/, '');
    if (!verze?.verze) return { stav: 'nevi', text: 'web neuvádí verzi' };
    if (verze.verze === cil) return { stav: 'ok', text: `aktuální (${cil})` };
    return nyni - repo.vydani.kdy > 2 * 3600
      ? { stav: 'varovani', text: `čeká vydání ${cil}` }
      : { stav: 'bezi', text: `nasazuje se ${cil}` };
  }
  let cil = repo.commit;
  if (p.nasazeniWorkflow) {
    const w = (repo.workflowy || []).find((x) => x.jmeno === p.nasazeniWorkflow && x.stav === 'ok');
    cil = w ? { sha: w.commit, kdy: w.kdy } : null;
  }
  if (!cil?.sha) return null;
  const rev = String(verze?.revize || '').slice(0, 7);
  if (!rev) return { stav: 'nevi', text: 'web neuvádí revizi' };
  if (rev === cil.sha.slice(0, 7)) return { stav: 'ok', text: 'aktuální' };
  return nyni - cil.kdy > 90 * 60
    ? { stav: 'varovani', text: `zaostává (běží ${rev}, poslední ${cil.sha.slice(0, 7)})` }
    : { stav: 'bezi', text: 'nasazuje se' };
}

/** Stav signálu ze serveru. */
export function vyhodnotServer(signal, limitMin, nyni) {
  if (!signal) return { stav: 'nevi', text: 'bez signálu' };
  const stary = nyni - signal.ts > limitMin * 60;
  if (stary) return { stav: 'vypadek', text: `ticho ${pred(signal.ts, nyni).replace('před ', '')}` };
  return signal.ok ? { stav: 'ok', text: 'v pořádku' } : { stav: 'varovani', text: 'hlásí problém' };
}

export async function souhrn(env, nyni) {
  const db = env.DB;
  const [github, navstevy, fbRows, chRows, dost, inc, ud, sig, fbN, chN] = await Promise.all([
    cti(db, 'github', null),
    cti(db, 'navstevnost', {}),
    db.prepare(`SELECT * FROM feedback ORDER BY vyrizeno, ts DESC LIMIT 40`).all(),
    db.prepare(`SELECT * FROM chyby WHERE vyreseno = 0 ORDER BY posledni DESC LIMIT 50`).all(),
    db.prepare(`SELECT projekt,
        AVG(CASE WHEN ts > ?1 THEN (stav != 'vypadek') END) AS d24,
        AVG(stav != 'vypadek') AS d7
      FROM kontroly WHERE ts > ?2 GROUP BY projekt`).bind(nyni - 86400, nyni - 7 * 86400).all(),
    db.prepare(`SELECT * FROM incidenty WHERE zacatek > ? OR konec IS NULL ORDER BY zacatek DESC LIMIT 30`).bind(nyni - 30 * 86400).all(),
    db.prepare(`SELECT * FROM udalosti ORDER BY ts DESC LIMIT 25`).all(),
    db.prepare(`SELECT * FROM signaly ORDER BY zdroj`).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n FROM feedback WHERE vyrizeno = 0 GROUP BY projekt`).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n FROM chyby WHERE vyreseno = 0 GROUP BY projekt`).all(),
  ]);
  const podle = (rows, k = 'projekt') => Object.fromEntries((rows.results || []).map((r) => [r[k], r]));
  const dostupnost = podle(dost);
  const fbPocet = podle(fbN);
  const chPocet = podle(chN);
  const signaly = podle(sig, 'zdroj');
  const repa = Object.fromEntries((github?.repozitare || []).map((r) => [r.repo, r]));

  let posledniKontrola = 0;
  const projekty = [];
  const pozornost = [];
  for (const p of PROJEKTY) {
    const kontrola = await cti(db, `posledni:${p.id}`, null);
    const stav = (await cti(db, `stav:${p.id}`, null))?.potvrzeny || kontrola?.stav || 'nevi';
    posledniKontrola = Math.max(posledniKontrola, kontrola?.ts || 0);
    const repo = repa[p.repo];
    const server = p.server ? vyhodnotServer(signaly[p.server], p.signalMin, nyni) : null;
    const d = {
      stav, kontrola, github: repo,
      dostupnost24: dostupnost[p.id]?.d24 ?? null, dostupnost7: dostupnost[p.id]?.d7 ?? null,
      navstevy: navstevy?.[p.id] || null,
      feedback: fbPocet[p.id]?.n || 0, chyby: chPocet[p.id]?.n || 0,
      server, nasazeni: vyhodnotNasazeni(p, kontrola?.verze, repo, nyni),
    };
    projekty.push({ p, d });
    if (stav === 'vypadek' || stav === 'varovani') {
      pozornost.push({ stav, stitek: stav === 'vypadek' ? 'výpadek' : 'varování', text: `${p.nazev}: ${(kontrola?.detail || []).join(', ')}`, odkaz: p.web });
    }
    if (server && server.stav !== 'ok') pozornost.push({ stav: server.stav, stitek: 'server', text: `${p.nazev}: server – ${server.text}`, odkaz: '#servery' });
    if (d.nasazeni?.stav === 'varovani') pozornost.push({ stav: 'varovani', stitek: 'nasazení', text: `${p.nazev}: ${d.nasazeni.text}`, odkaz: `https://github.com/${p.repo}/actions` });
    if (d.feedback) pozornost.push({ stav: 'varovani', stitek: 'feedback', text: `${p.nazev}: ${d.feedback} nevyřízených zpráv`, odkaz: '#feedback' });
    if (d.chyby) pozornost.push({ stav: 'varovani', stitek: 'chyby', text: `${p.nazev}: ${d.chyby} otevřených chyb z prohlížečů`, odkaz: '#chyby' });
  }
  for (const r of github?.repozitare || []) {
    for (const w of r.workflowy || []) {
      if (w.stav === 'chyba') pozornost.push({ stav: 'vypadek', stitek: 'CI', text: `${r.repo}: „${w.jmeno}“ na main selhal`, odkaz: w.odkaz });
    }
    const dep = (r.pullRequesty || []).filter((x) => x.dependabot).length;
    if (dep) pozornost.push({ stav: 'nevi', stitek: 'Dependabot', text: `${r.repo}: ${dep} pull requestů s aktualizacemi`, odkaz: `https://github.com/${r.repo}/pulls` });
    for (const i of (r.issues || []).filter((x) => x.stitky.includes('výpadek'))) {
      pozornost.push({ stav: 'vypadek', stitek: 'issue', text: `${r.repo}: ${i.nazev}`, odkaz: i.odkaz });
    }
  }
  const servery = (sig.results || []).map((s) => {
    const p = PROJEKTY.find((x) => x.server === s.zdroj);
    return { ...s, ...vyhodnotServer(s, p?.signalMin || 60, nyni) };
  });
  return {
    projekty, pozornost, posledniKontrola, github,
    feedback: fbRows.results || [], chyby: chRows.results || [],
    incidenty: inc.results || [], udalosti: ud.results || [], servery,
  };
}

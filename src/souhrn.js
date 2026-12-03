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
    const r = porovnejVerze(verze.verze, cil);
    if (r === 0) return { stav: 'ok', text: `aktuální (${cil})` };
    if (r > 0) return { stav: 'varovani', text: `běží ${verze.verze}, ale poslední GitHub Release je ${cil} – selhal workflow Vydání?` };
    return nyni - repo.vydani.kdy > 2 * 3600
      ? { stav: 'varovani', text: `čeká vydání ${cil} (běží ${verze.verze})` }
      : { stav: 'bezi', text: `nasazuje se ${cil}` };
  }
  const rev = String(verze?.revize || '').slice(0, 7);
  if (!rev) return { stav: 'nevi', text: 'web neuvádí revizi' };
  const n = repo.nasazeni;
  if (n && n.revize === rev && typeof n.aktualni === 'boolean') {           // porovnání přes GitHub compare
    if (n.aktualni) return { stav: 'ok', text: n.jenData ? `aktuální (${rev}; novější commity jsou jen data)` : `aktuální (${rev})` };
    return nyni - (n.od || nyni) > 90 * 60
      ? { stav: 'varovani', text: `zaostává o ${n.pocet} commit${n.pocet === 1 ? '' : n.pocet < 5 ? 'y' : 'ů'} (běží ${rev}) – zkontroluj nasazení` }
      : { stav: 'bezi', text: 'nasazuje se' };
  }
  const cil = repo.commit;
  if (!cil?.sha) return null;
  if (rev === cil.sha.slice(0, 7)) return { stav: 'ok', text: `aktuální (${rev})` };
  return { stav: 'nevi', text: `běží ${rev}, main je ${cil.sha.slice(0, 7)} (porovnání proběhne do 15 min)` };
}

/** Porovnání verzí „13.2.1“ (−1 / 0 / 1). */
export function porovnejVerze(a, b) {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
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
    if (server && server.stav !== 'ok') {
      const rada = server.stav === 'nevi' ? ' (server ještě nikdy neposlal signál – zkontroluj token v nastavení serveru, docs/POSTUP.md)' : '';
      pozornost.push({ stav: server.stav === 'nevi' ? 'varovani' : server.stav, stitek: 'server', text: `${p.nazev}: server – ${server.text}${rada}`, odkaz: '#servery' });
    }
    if (d.nasazeni?.stav === 'varovani') pozornost.push({ stav: 'varovani', stitek: 'nasazení', text: `${p.nazev}: ${d.nasazeni.text}`, odkaz: `https://github.com/${p.repo}/actions` });
    if (d.feedback) pozornost.push({ stav: 'varovani', stitek: 'feedback', text: `${p.nazev}: ${d.feedback} nevyřízených zpráv`, odkaz: '#feedback' });
    if (d.chyby) pozornost.push({ stav: 'varovani', stitek: 'chyby', text: `${p.nazev}: ${d.chyby} otevřených chyb z prohlížečů`, odkaz: '#chyby' });
  }
  for (const r of github?.repozitare || []) {
    for (const w of r.selhane || (r.workflowy || []).filter((x) => x.stav === 'chyba')) {
      const kde = w.pr ? `PR #${w.pr}` : w.udalost === 'dynamic' ? 'Dependabot' : /^v\d/.test(w.vetev || '') ? `vydání ${w.vetev}` : 'main';
      const rada = w.vysledek === 'startup_failure' ? ' – workflow se nespustil (chyba v souboru workflow / oprávněních)'
        : w.udalost === 'dynamic' && /security|filelock|soupsieve/i.test(w.jmeno) ? ' – zavři bezpečnostní upozornění (Security → Dependabot alerts), pokud je už opravené'
          : '';
      pozornost.push({ stav: w.pr ? 'varovani' : 'vypadek', stitek: 'GitHub', text: `${r.repo.split('/')[1]}: „${w.jmeno}“ (${kde}) selhal${rada}`, odkaz: w.odkaz });
    }
    const dep = (r.pullRequesty || []).filter((x) => x.dependabot && x.ci !== 'chyba').length;
    if (dep) pozornost.push({ stav: 'nevi', stitek: 'Dependabot', text: `${r.repo.split('/')[1]}: ${dep} PR s aktualizacemi (po zelených testech se sloučí samy)`, odkaz: `https://github.com/${r.repo}/pulls` });
    for (const i of (r.issues || []).filter((x) => x.stitky.includes('výpadek'))) {
      pozornost.push({ stav: 'vypadek', stitek: 'issue', text: `${r.repo}: ${i.nazev}`, odkaz: i.odkaz });
    }
  }
  // odezva za 24 h (graf v kartě projektu)
  const odezvy = {};
  const rows = await db.prepare(`SELECT projekt, ts, ms, stav FROM kontroly WHERE ts > ? ORDER BY ts`).bind(nyni - 86400).all();
  for (const k of rows.results || []) (odezvy[k.projekt] ||= []).push([k.ts, k.ms, k.stav]);
  for (const x of projekty) x.d.odezvy = odezvy[x.p.id] || [];

  const servery = (sig.results || []).map((s) => {
    const p = PROJEKTY.find((x) => x.server === s.zdroj);
    return { ...s, ...vyhodnotServer(s, p?.signalMin || 60, nyni) };
  });
  const repozitare = github?.repozitare || [];
  const kpi = {
    weby: projekty.filter((x) => x.d.stav === 'ok').length,
    webyCelkem: projekty.length,
    selhane: repozitare.reduce((s, r) => s + (r.selhane?.length || 0), 0),
    pr: repozitare.reduce((s, r) => s + (r.pullRequesty?.length || 0), 0),
    chyby: (chRows.results || []).length,
    feedback: (fbRows.results || []).filter((f) => !f.vyrizeno).length,
    navstevy: projekty.reduce((s, x) => s + (x.d.navstevy && !x.d.navstevy.chyba ? x.d.navstevy.den : 0), 0),
  };
  return {
    projekty, pozornost, posledniKontrola, github, kpi,
    feedback: fbRows.results || [], chyby: chRows.results || [],
    incidenty: inc.results || [], udalosti: ud.results || [], servery,
  };
}

/** Data pro detail projektu (/p/<id>): souhrn + historie jen tohoto projektu. */
export async function detailProjektu(env, p, nyni) {
  const db = env.DB;
  const s = await souhrn(env, nyni);
  const x = s.projekty.find((y) => y.p.id === p.id);
  const [dny, kontroly, inc, ud] = await Promise.all([
    db.prepare(`SELECT date(ts, 'unixepoch') AS den, AVG(stav != 'vypadek') AS dostupnost FROM kontroly
      WHERE projekt = ? AND ts > ? GROUP BY den ORDER BY den`).bind(p.id, nyni - 30 * 86400).all(),
    db.prepare(`SELECT * FROM kontroly WHERE projekt = ? ORDER BY ts DESC LIMIT 50`).bind(p.id).all(),
    db.prepare(`SELECT * FROM incidenty WHERE projekt = ? AND (zacatek > ? OR konec IS NULL) ORDER BY zacatek DESC`).bind(p.id, nyni - 30 * 86400).all(),
    db.prepare(`SELECT * FROM udalosti WHERE projekt = ? ORDER BY ts DESC LIMIT 30`).bind(p.id).all(),
  ]);
  return {
    ...s, p, d: x.d,
    dny: dny.results || [], kontroly: kontroly.results || [],
    incidenty: inc.results || [], udalosti: ud.results || [],
    chyby: s.chyby.filter((c) => c.projekt === p.id), feedback: s.feedback.filter((f) => f.projekt === p.id),
  };
}

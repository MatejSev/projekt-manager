// ───────────────────────────────────────────────────────────────
// souhrn.js — data pro přehled: stav projektů, co vyžaduje pozornost
// ───────────────────────────────────────────────────────────────
import { cti } from './db.js';
import { praha, pred, prahaDatum } from './cas.js';
import { PROJEKTY } from './projekty.js';
import { udrzby } from './udrzba.js';

/** Cron mlčí déle než tohle → přehled i /health hlásí problém Projekt manageru samotného. */
export const CRON_TICHO_S = 20 * 60;

/** Běží cron? null = zatím neví (čerstvé nasazení, ještě neproběhl). */
export function vyhodnotCron(cron, zalozeno, nyni) {
  const posledni = cron?.ts || 0;
  if (!posledni && (!zalozeno || nyni - zalozeno < CRON_TICHO_S)) return null;
  if (nyni - posledni > CRON_TICHO_S) return { ok: false, text: posledni ? `cron naposledy ${pred(posledni, nyni)}` : 'cron ještě nikdy neproběhl' };
  return { ok: true, text: `cron ${pred(posledni, nyni)}` };
}

/** Stav Projekt manageru samotného (sekce Systém v přehledu, /health). */
export async function stavSystemu(env, nyni) {
  const db = env.DB;
  const r = await db.prepare(`SELECT k, v FROM meta WHERE k IN ('cron', 'ntfy', 'schema', 'zalozeno')`).all();
  const m = Object.fromEntries((r.results || []).map((x) => { try { return [x.k, JSON.parse(x.v)]; } catch { return [x.k, x.v]; } }));
  return {
    cron: m.cron || null, ntfy: m.ntfy || null, schema: Number(m.schema) || 0, zalozeno: Number(m.zalozeno) || null,
    beh: vyhodnotCron(m.cron, Number(m.zalozeno) || null, nyni),
    nastaveni: {
      NTFY_URL: Boolean(env.NTFY_URL), GITHUB_TOKEN: Boolean(env.GITHUB_TOKEN), GOATCOUNTER: Boolean(env.GOATCOUNTER),
      INGEST_TOKEN: Boolean(env.INGEST_TOKEN), PM_URL: Boolean(env.PM_URL),
    },
  };
}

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
  const hodina = Math.floor(nyni / 3600);
  const [github, navstevy, fbRows, chRows, dost, inc, ud, sig, fbN, chN, stavy, udrz, system] = await Promise.all([
    cti(db, 'github', null),
    cti(db, 'navstevnost', {}),
    db.prepare(`SELECT * FROM feedback ORDER BY vyrizeno, ts DESC LIMIT 40`).all(),
    db.prepare(`SELECT * FROM chyby WHERE vyreseno = 0 ORDER BY posledni DESC LIMIT 50`).all(),
    // hodinové souhrny za 7 dní (3 × 168 řádků): z nich dostupnost 24 h, 7 dní i proužek po dnech
    db.prepare(`SELECT projekt, hodina, n, ok FROM dostupnost WHERE hodina > ? ORDER BY hodina`).bind(hodina - 7 * 24).all(),
    db.prepare(`SELECT * FROM incidenty WHERE zacatek > ? OR konec IS NULL ORDER BY zacatek DESC LIMIT 30`).bind(nyni - 30 * 86400).all(),
    db.prepare(`SELECT * FROM udalosti ORDER BY ts DESC LIMIT 25`).all(),
    db.prepare(`SELECT * FROM signaly ORDER BY zdroj`).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n FROM feedback WHERE vyrizeno = 0 GROUP BY projekt`).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n FROM chyby WHERE vyreseno = 0 GROUP BY projekt`).all(),
    db.prepare(`SELECT k, v FROM meta WHERE k LIKE 'posledni:%' OR k LIKE 'stav:%'`).all(),
    udrzby(db),
    stavSystemu(env, nyni),
  ]);
  const podle = (rows, k = 'projekt') => Object.fromEntries((rows.results || []).map((r) => [r[k], r]));
  const hodiny = {};
  for (const r of dost.results || []) (hodiny[r.projekt] ||= []).push(r);
  const podil = (rows) => { const n = rows.reduce((a, r) => a + r.n, 0); return n ? rows.reduce((a, r) => a + r.ok, 0) / n : null; };
  const fbPocet = podle(fbN);
  const chPocet = podle(chN);
  const signaly = podle(sig, 'zdroj');
  const meta = Object.fromEntries((stavy.results || []).map((x) => { try { return [x.k, JSON.parse(x.v)]; } catch { return [x.k, null]; } }));
  const repa = Object.fromEntries((github?.repozitare || []).map((r) => [r.repo, r]));

  let posledniKontrola = 0;
  const projekty = [];
  const pozornost = [];
  for (const p of PROJEKTY) {
    const kontrola = meta[`posledni:${p.id}`] || null;
    const sm = meta[`stav:${p.id}`] || null;
    const stav = sm?.potvrzeny || (kontrola?.stav === 'nejiste' ? 'nevi' : kontrola?.stav) || 'nevi';
    const h = hodiny[p.id] || [];
    const udrzba = udrz[p.id]?.do > nyni ? udrz[p.id] : null;
    posledniKontrola = Math.max(posledniKontrola, kontrola?.ts || 0);
    const repo = repa[p.repo];
    const server = p.server ? vyhodnotServer(signaly[p.server], p.signalMin, nyni) : null;
    const d = {
      stav, kontrola, github: repo,
      dostupnost24: podil(h.filter((r) => r.hodina > hodina - 24)), dostupnost7: podil(h),
      dny7: poDnech(h).slice(-7),
      // poslední kontrola je horší než potvrzený stav, ale ještě netrvá dost dlouho na poplach
      overuje: sm?.kandidat && sm.kandidat !== 'ok' && sm.potvrzeny === 'ok' ? { stav: sm.kandidat, od: sm.prvni || kontrola?.ts } : null,
      navstevy: navstevy?.[p.id] || null,
      feedback: fbPocet[p.id]?.n || 0, chyby: chPocet[p.id]?.n || 0,
      server, nasazeni: vyhodnotNasazeni(p, kontrola?.verze, repo, nyni), udrzba,
      od: sm?.od || null,
    };
    projekty.push({ p, d });
    if (udrzba) pozornost.push({ typ: 'info', stav: 'nevi', stitek: 'údržba', text: `${p.nazev}: upozornění ztlumená do ${prahaDatum(udrzba.do) === prahaDatum(nyni) ? '' : 'zítra '}${casHodin(udrzba.do)}`, odkaz: `/p/${p.id}` });
    if (stav === 'vypadek' || stav === 'varovani') {
      pozornost.push({ typ: 'problem', stav, stitek: stav === 'vypadek' ? 'nefunguje' : 'varování', text: `${p.nazev}: ${(kontrola?.detail || []).join(', ')}`, odkaz: `/p/${p.id}`, od: sm?.od });
    }
    if (server && server.stav !== 'ok') {
      const rada = server.stav === 'nevi' ? ' (server ještě nikdy neposlal signál – zkontroluj token v nastavení serveru, docs/POSTUP.md)' : '';
      pozornost.push({ typ: 'problem', stav: server.stav === 'nevi' ? 'varovani' : server.stav, stitek: 'server', text: `${p.nazev}: server – ${server.text}${rada}`, odkaz: '#servery' });
    }
    if (d.nasazeni?.stav === 'varovani') pozornost.push({ typ: 'problem', stav: 'varovani', stitek: 'nasazení', text: `${p.nazev}: ${d.nasazeni.text}`, odkaz: `https://github.com/${p.repo}/actions` });
    if (d.feedback) pozornost.push({ typ: 'ukol', stav: 'varovani', stitek: 'feedback', text: `${p.nazev}: ${d.feedback} nevyřízených zpráv`, odkaz: '#feedback' });
    if (d.chyby) pozornost.push({ typ: 'ukol', stav: 'varovani', stitek: 'chyby', text: `${p.nazev}: ${d.chyby} otevřených chyb z prohlížečů`, odkaz: '#chyby' });
  }
  for (const r of github?.repozitare || []) {
    for (const w of r.selhane || (r.workflowy || []).filter((x) => x.stav === 'chyba')) {
      const kde = w.pr ? `PR #${w.pr}` : w.udalost === 'dynamic' ? 'Dependabot' : /^v\d/.test(w.vetev || '') ? `vydání ${w.vetev}` : 'main';
      const rada = w.vysledek === 'startup_failure' ? ' – workflow se nespustil (chyba v souboru workflow / oprávněních)'
        : w.udalost === 'dynamic' && /security|filelock|soupsieve/i.test(w.jmeno) ? ' – zavři bezpečnostní upozornění (Security → Dependabot alerts), pokud je už opravené'
          : '';
      pozornost.push({ typ: w.pr || w.udalost === 'dynamic' ? 'ukol' : 'problem', stav: w.pr ? 'varovani' : 'vypadek', stitek: 'GitHub', text: `${r.repo.split('/')[1]}: „${w.jmeno}“ (${kde}) selhal${rada}`, odkaz: w.odkaz });
    }
    const dep = (r.pullRequesty || []).filter((x) => x.dependabot && x.ci !== 'chyba').length;
    if (dep) pozornost.push({ typ: 'info', stav: 'nevi', stitek: 'Dependabot', text: `${r.repo.split('/')[1]}: ${dep} PR s aktualizacemi (po zelených testech se sloučí samy)`, odkaz: `https://github.com/${r.repo}/pulls` });
    for (const i of (r.issues || []).filter((x) => x.stitky.includes('výpadek'))) {
      pozornost.push({ typ: 'problem', stav: 'vypadek', stitek: 'issue', text: `${r.repo}: ${i.nazev}`, odkaz: i.odkaz });
    }
  }

  const servery = (sig.results || []).map((s) => {
    const p = PROJEKTY.find((x) => x.server === s.zdroj);
    return { ...s, ...vyhodnotServer(s, p?.signalMin || 60, nyni) };
  });
  const repozitare = github?.repozitare || [];
  if (system.beh && !system.beh.ok) {
    pozornost.unshift({ typ: 'problem', stav: 'vypadek', stitek: 'Projekt manager', text: `${system.beh.text} – kontroly a upozornění neběží (Cloudflare → projekt-manager → Logs)`, odkaz: '#system' });
  }
  if (system.ntfy && !system.ntfy.ok) {
    pozornost.unshift({ typ: 'problem', stav: 'vypadek', stitek: 'ntfy', text: `upozornění do mobilu se nedaří poslat: ${system.ntfy.chyba || 'neznámá chyba'}`, odkaz: '#system' });
  }
  if (system.cron?.chyby?.length) {
    pozornost.push({ typ: 'info', stav: 'varovani', stitek: 'Projekt manager', text: `poslední běh cronu: ${system.cron.chyby.join('; ')}`, odkaz: '#system' });
  }
  const soucet = (rows) => (rows.results || []).reduce((s, r) => s + (r.n || 0), 0);
  const kpi = {
    weby: projekty.filter((x) => x.d.stav === 'ok').length,
    webyCelkem: projekty.length,
    selhane: repozitare.reduce((s, r) => s + (r.selhane?.length || 0), 0),
    pr: repozitare.reduce((s, r) => s + (r.pullRequesty?.length || 0), 0),
    chyby: soucet(chN),
    feedback: soucet(fbN),
    navstevy: projekty.reduce((s, x) => s + (x.d.navstevy && !x.d.navstevy.chyba ? x.d.navstevy.den : 0), 0),
  };
  return {
    projekty, pozornost, posledniKontrola, github, kpi, system,
    feedback: fbRows.results || [], chyby: chRows.results || [],
    incidenty: inc.results || [], udalosti: ud.results || [], servery,
  };
}

/** Data pro detail projektu (/p/<id>): souhrn + historie jen tohoto projektu. */
export async function detailProjektu(env, p, nyni) {
  const db = env.DB;
  const s = await souhrn(env, nyni);
  const x = s.projekty.find((y) => y.p.id === p.id);
  const [hodiny, kontroly, inc, ud, odezvy] = await Promise.all([
    db.prepare(`SELECT hodina, n, ok FROM dostupnost WHERE projekt = ? AND hodina > ? ORDER BY hodina`).bind(p.id, Math.floor(nyni / 3600) - 30 * 24).all(),
    db.prepare(`SELECT * FROM kontroly WHERE projekt = ? ORDER BY ts DESC LIMIT 50`).bind(p.id).all(),
    db.prepare(`SELECT * FROM incidenty WHERE projekt = ? AND (zacatek > ? OR konec IS NULL) ORDER BY zacatek DESC`).bind(p.id, nyni - 30 * 86400).all(),
    db.prepare(`SELECT * FROM udalosti WHERE projekt = ? ORDER BY ts DESC LIMIT 30`).bind(p.id).all(),
    db.prepare(`SELECT ts, ms, stav FROM kontroly WHERE projekt = ? AND ts > ? ORDER BY ts`).bind(p.id, nyni - 86400).all(),
  ]);
  x.d.odezvy = (odezvy.results || []).map((k) => [k.ts, k.ms, k.stav]);
  const dny = poDnech(hodiny.results || []);
  const celkem = dny.reduce((a, x) => [a[0] + x.ok, a[1] + x.n], [0, 0]);
  x.d.dostupnost30 = celkem[1] ? celkem[0] / celkem[1] : null;
  return {
    ...s, p, d: x.d,
    dny, kontroly: kontroly.results || [],
    incidenty: inc.results || [], udalosti: ud.results || [],
    chyby: s.chyby.filter((c) => c.projekt === p.id), feedback: s.feedback.filter((f) => f.projekt === p.id),
  };
}

/**
 * Hodinové souhrny → dny pražského času [{den, n, ok, dostupnost}]. Posun Prahy vůči UTC se zjistí jednou
 * za den (Intl je drahé na 720 řádků; v noci přechodu na letní čas se tak může 1 hodina připsat vedlejšímu dni).
 */
export function poDnech(hodiny) {
  const dny = new Map();
  const posun = new Map();                                              // UTC den → posun Prahy v hodinách (1 nebo 2)
  for (const h of hodiny) {
    const utcDen = Math.floor(h.hodina / 24);
    if (!posun.has(utcDen)) posun.set(utcDen, praha(utcDen * 86400 + 12 * 3600).hodina - 12);
    const den = new Date((h.hodina + posun.get(utcDen)) * 3600 * 1000).toISOString().slice(0, 10);
    const a = dny.get(den) || { den, n: 0, ok: 0 };
    a.n += h.n;
    a.ok += h.ok;
    dny.set(den, a);
  }
  return [...dny.values()].map((x) => ({ ...x, dostupnost: x.n ? x.ok / x.n : null }));
}

const casHodin = (ts) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts * 1000));

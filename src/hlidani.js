// ───────────────────────────────────────────────────────────────
// hlidani.js — co Projekt manager dělá sám každých 5 minut (Cron Trigger)
//
//   každých 5 min   kontrola webů, signály ze serverů
//   každých 15 min  GitHub (Actions na main, PR, issues, vydání)
//   každou hodinu   návštěvnost z GoatCounteru
//   7:00 (Praha)    ranní přehled do ntfy
//   3:00 (Praha)    úklid starých záznamů
// ───────────────────────────────────────────────────────────────
import { cti, uklid, zapis, zajistiSchema } from './db.js';
import { praha, pred } from './cas.js';
import { zkontroluj } from './kontroly.js';
import { prechod } from './stav.js';
import { porovnejNasazeni, stavRepozitare, zmenyWorkflow } from './github.js';
import { navstevnost } from './navstevnost.js';
import { PROJEKTY, REPOZITARE } from './projekty.js';
import { upozorni } from './upozorneni.js';
import { souhrn, vyhodnotServer } from './souhrn.js';

const panel = (env, cesta = '/') => (env.PM_URL ? `${env.PM_URL.replace(/\/$/, '')}${cesta}` : null);
const NAZEV = { ok: 'v pořádku', varovani: 'varování', vypadek: 'výpadek' };

export async function kontrolujWeby(env, nyni, fetchFn = fetch) {
  const db = env.DB;
  const vysledky = await Promise.all(PROJEKTY.map(async (p) => [p, await zkontroluj(p, nyni, fetchFn)]));
  for (const [p, k] of vysledky) {
    await db.prepare(`INSERT INTO kontroly (projekt, ts, stav, ms, detail, verze) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(p.id, nyni, k.stav, k.ms, k.detail.join(' · '), k.verze?.verze || null).run();
    await zapis(db, `posledni:${p.id}`, { ...k, ts: nyni });
    const { stav, zmena } = prechod(await cti(db, `stav:${p.id}`, null), k.stav, nyni);
    await zapis(db, `stav:${p.id}`, stav);
    if (!zmena) continue;
    if (zmena.z !== 'ok') {
      await db.prepare(`UPDATE incidenty SET konec = ? WHERE projekt = ? AND konec IS NULL`).bind(nyni, p.id).run();
    }
    if (zmena.na !== 'ok') {
      await db.prepare(`INSERT INTO incidenty (projekt, stav, zacatek, popis) VALUES (?, ?, ?, ?)`)
        .bind(p.id, zmena.na, nyni, k.detail.join(' · ')).run();
    }
    await upozorni(env, zmena.na === 'ok'
      ? { titulek: `✅ ${p.nazev}: zase v pořádku`, zprava: `Problém trval ${pred(zmena.od, nyni).replace('před ', '')}.`, priorita: 3, stitky: ['white_check_mark'], odkaz: p.web }
      : { titulek: `${zmena.na === 'vypadek' ? '🔴' : '🟠'} ${p.nazev}: ${NAZEV[zmena.na]}`, zprava: k.detail.join('\n'), priorita: zmena.na === 'vypadek' ? 5 : 4, stitky: ['rotating_light'], odkaz: panel(env) });
  }
  return vysledky;
}

/** Servery, které přestaly posílat signál (nebo zase začaly). */
export async function kontrolujSignaly(env, nyni) {
  for (const p of PROJEKTY.filter((x) => x.server)) {
    const s = await env.DB.prepare(`SELECT * FROM signaly WHERE zdroj = ?`).bind(p.server).first();
    if (!s) continue;                                                     // server ještě nikdy neposlal – nehlásit
    const ticho = vyhodnotServer(s, p.signalMin, nyni).stav === 'vypadek';
    const klic = `ticho:${p.server}`;
    const bylo = await cti(env.DB, klic, false);
    if (ticho === bylo) continue;
    await zapis(env.DB, klic, ticho);
    await upozorni(env, ticho
      ? { titulek: `🔴 ${p.server}: server mlčí`, zprava: `Poslední signál ${pred(s.ts, nyni)}. Server je vypnutý, bez internetu, nebo neběží monitoring.`, priorita: 5, stitky: ['rotating_light'], odkaz: panel(env, '/#servery') }
      : { titulek: `✅ ${p.server}: server se zase ozval`, zprava: 'Signál obnoven.', priorita: 3, stitky: ['white_check_mark'] });
  }
}

export async function nactiGithub(env, nyni) {
  if (!env.GITHUB_TOKEN) return;
  const repozitare = [];
  let chyba = null;
  for (const repo of REPOZITARE) {
    try { repozitare.push(await stavRepozitare(env, repo, nyni)); } catch (e) { chyba = String(e.message || e); repozitare.push({ repo, chybi: true }); }
  }
  // běží na webu poslední kód? (nasazený commit z /version.json vs. main; změny jen v datech nevadí)
  for (const p of PROJEKTY.filter((x) => x.nasazeni === 'commit')) {
    const r = repozitare.find((x) => x.repo === p.repo);
    const revize = (await cti(env.DB, `posledni:${p.id}`, null))?.verze?.revize;
    if (!r || r.chybi || !revize) continue;
    try { r.nasazeni = { revize: String(revize).slice(0, 7), ...(await porovnejNasazeni(env, p.repo, revize, p.datove)) }; } catch { /* příště */ }
  }
  await zapis(env.DB, 'github', { ts: nyni, repozitare, chyba });
  const { zmeny, stav } = zmenyWorkflow(repozitare, await cti(env.DB, 'workflowy', {}));
  await zapis(env.DB, 'workflowy', stav);
  for (const z of zmeny) {
    await upozorni(env, z.stav === 'chyba'
      ? { titulek: `❌ ${z.repo.split('/')[1]}: „${z.jmeno}“ selhal na main`, zprava: `Commit ${z.commit}. Otevři běh a podívej se na červený krok.`, priorita: 4, stitky: ['x'], odkaz: z.odkaz }
      : { titulek: `✅ ${z.repo.split('/')[1]}: „${z.jmeno}“ zase prochází`, zprava: `Commit ${z.commit}.`, priorita: 2, stitky: ['white_check_mark'], odkaz: z.odkaz });
  }
}

export async function ranniPrehled(env, nyni) {
  const s = await souhrn(env, nyni);
  const radky = s.projekty.map(({ p, d }) =>
    `${d.stav === 'ok' ? '🟢' : d.stav === 'varovani' ? '🟠' : '🔴'} ${p.nazev}: dostupnost 24 h ${d.dostupnost24 == null ? '–' : `${Math.round(d.dostupnost24 * 1000) / 10} %`}`
    + `${d.navstevy && !d.navstevy.chyba ? `, ${d.navstevy.den} návštěvníků` : ''}${d.feedback ? `, ${d.feedback} zpráv` : ''}${d.chyby ? `, ${d.chyby} chyb` : ''}`);
  const pozor = s.pozornost.filter((x) => x.stitek !== 'Dependabot').length;
  await upozorni(env, {
    titulek: pozor ? `☀️ Projekt manager: ${pozor} věcí k vyřízení` : '☀️ Projekt manager: vše v pořádku',
    zprava: radky.join('\n'), priorita: 2, stitky: ['sunny'], odkaz: panel(env),
  });
}

/** Jedno spuštění Cron Triggeru. */
export async function hlidej(env, scheduledTime = Date.now()) {
  await zajistiSchema(env.DB);
  const nyni = Math.floor(scheduledTime / 1000);
  const { hodina, minuta } = praha(nyni);
  await kontrolujWeby(env, nyni);
  await kontrolujSignaly(env, nyni);
  const gh = await cti(env.DB, 'github', null);
  if (minuta % 15 < 5 || !gh) await nactiGithub(env, nyni);
  const nav = await cti(env.DB, 'navstevnost_ts', 0);
  if (env.GOATCOUNTER && nyni - nav >= 3300) {
    await zapis(env.DB, 'navstevnost', await navstevnost(env, nyni));
    await zapis(env.DB, 'navstevnost_ts', nyni);
  }
  if (hodina === 7 && minuta < 5) await ranniPrehled(env, nyni);
  if (hodina === 3 && minuta < 5) await uklid(env.DB, nyni);
}

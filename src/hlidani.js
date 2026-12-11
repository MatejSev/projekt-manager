// ───────────────────────────────────────────────────────────────
// hlidani.js — co Projekt manager dělá sám každých 5 minut (Cron Trigger)
//
//   každých 5 min   kontrola webů, signály ze serverů, konec údržby
//   každých 15 min  GitHub (Actions na main, PR, issues, vydání)
//   každou hodinu   návštěvnost z GoatCounteru (mimo běh GitHubu – limit 50 požadavků ven)
//   7:00 (Praha)    ranní přehled do ntfy, v pondělí i týdenní souhrn
//                   (když 7:00 vypadne, doženě se do 12:00)
//   3:00 (Praha)    úklid starých záznamů (doženě se kdykoli později ten den)
//
// Každý krok běží zvlášť: chyba v jednom (GitHub, GoatCounter…) nezastaví
// ostatní. Výsledek běhu (čas, trvání, chyby) se ukládá do meta „cron“ –
// ukazuje ho přehled (sekce Systém) a /health (cron mlčí → HTTP 503).
// ───────────────────────────────────────────────────────────────
import { cti, doSouhrnu, uklid, zapis, zajistiSchema } from './db.js';
import { denTydne, praha, pred } from './cas.js';
import { zkontroluj } from './kontroly.js';
import { prechod } from './stav.js';
import { limitApi, porovnejNasazeni, stavRepozitare, zmenyWorkflow } from './github.js';
import { navstevnost } from './navstevnost.js';
import { PROJEKTY, REPOZITARE, projekt } from './projekty.js';
import { upozorni } from './upozorneni.js';
import { souhrn, vyhodnotServer } from './souhrn.js';
import { konecUdrzby, udrzby } from './udrzba.js';

/** Výpadek trvá → připomenout po této době (a pak znovu po stejné době). */
export const PRIPOMENOUT_S = 6 * 3600;

const panel = (env, cesta = '/') => (env.PM_URL ? `${env.PM_URL.replace(/\/$/, '')}${cesta}` : null);
const NAZEV = { ok: 'v pořádku', varovani: 'varování', vypadek: 'výpadek', nejiste: 'neověřeno' };

const trvani = (od, nyni) => pred(od, nyni).replace('před ', '');

/** Popis problému do upozornění: nedostupný web × problém s daty (web jede). */
const coSeDeje = (k) => (k.druh === 'data' ? 'problém s daty' : 'web je nedostupný');

/**
 * Když selže úplně každý web najednou, je skoro jistě problém u Projekt manageru (síť Cloudflaru),
 * ne u tří nezávislých webů – takové kolo se nepočítá.
 */
export function vsechnyDole(vysledky) {
  return vysledky.length >= 2 && vysledky.every(([, k]) => k.stav === 'vypadek' && k.druh === 'web');
}

export async function kontrolujWeby(env, nyni, fetchFn = fetch) {
  const db = env.DB;
  const vysledky = await Promise.all(PROJEKTY.map(async (p) => [p, await zkontroluj(p, nyni, fetchFn)]));
  if (vsechnyDole(vysledky)) {
    for (const [, k] of vysledky) {
      k.stav = 'nejiste';
      k.detail.push('nedostupné byly všechny weby najednou – nejspíš výpadek sítě u Projekt manageru, nepočítá se');
    }
  }
  const udrz = await udrzby(db);
  for (const [p, k] of vysledky) {
    await db.batch([
      db.prepare(`INSERT INTO kontroly (projekt, ts, stav, ms, detail, verze) VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(p.id, nyni, k.stav, k.ms, k.detail.join(' · '), k.verze?.verze || null),
      doSouhrnu(db, p.id, nyni, k.stav, k.ms),
    ]);
    // nedostupný web neřekne verzi – ukazovat poslední známou
    if (!k.verze) k.verze = (await cti(db, `posledni:${p.id}`, null))?.verze || null;
    await zapis(db, `posledni:${p.id}`, { ...k, ts: nyni });
    const ticho = udrz[p.id]?.do > nyni;                                 // údržba: zapisovat, ale nehlásit
    let { stav, zmena } = prechod(await cti(db, `stav:${p.id}`, null), k.stav, nyni);
    if (!zmena && stav.potvrzeny === 'vypadek' && stav.ohlaseno && nyni - (stav.pripomenuto || stav.od) >= PRIPOMENOUT_S) {
      stav = { ...stav, pripomenuto: nyni };
      if (!ticho) {
        await upozorni(env, { titulek: `🔴 ${p.nazev}: stále nefunguje`, zprava: `Trvá ${trvani(stav.od, nyni)}.\n${k.detail.join('\n')}`, priorita: 4, stitky: ['rotating_light'], odkaz: panel(env, `/p/${p.id}`) });
      }
    }
    if (zmena) {
      if (zmena.z !== 'ok') {
        await db.prepare(`UPDATE incidenty SET konec = ? WHERE projekt = ? AND konec IS NULL`).bind(nyni, p.id).run();
      }
      if (zmena.na !== 'ok') {
        await db.prepare(`INSERT INTO incidenty (projekt, stav, zacatek, popis) VALUES (?, ?, ?, ?)`)
          .bind(p.id, zmena.na, stav.od, k.detail.join(' · ')).run();
      }
      // Do mobilu jen to, co je potřeba řešit hned: potvrzený výpadek (≥ 10 min) a jeho konec.
      // Varování (stará data, pomalá odpověď…) jsou v přehledu a v ranním přehledu.
      if (zmena.na === 'vypadek' && !ticho) {
        await upozorni(env, { titulek: `🔴 ${p.nazev}: ${coSeDeje(k)}`, zprava: `Od ${casHodin(stav.od)}.\n${k.detail.join('\n')}`, priorita: 5, stitky: ['rotating_light'], odkaz: panel(env, `/p/${p.id}`) });
        stav = { ...stav, ohlaseno: true };
      } else if (zmena.z === 'vypadek' && zmena.ohlaseno && !ticho) {
        await upozorni(env, {
          titulek: `✅ ${p.nazev}: zase funguje`,
          zprava: `Výpadek trval ${trvani(zmena.od, nyni)}.${zmena.na === 'varovani' ? `\nZůstává: ${k.detail.join(', ')}` : ''}`,
          priorita: 3, stitky: ['white_check_mark'], odkaz: p.web,
        });
      }
    }
    await zapis(db, `stav:${p.id}`, stav);
  }
  return vysledky;
}

const casHodin = (ts) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts * 1000));

/** Servery, které přestaly posílat signál (nebo zase začaly). */
export async function kontrolujSignaly(env, nyni) {
  const udrz = await udrzby(env.DB);
  for (const p of PROJEKTY.filter((x) => x.server)) {
    const s = await env.DB.prepare(`SELECT * FROM signaly WHERE zdroj = ?`).bind(p.server).first();
    if (!s) continue;                                                     // server ještě nikdy neposlal – nehlásit
    const ticho = vyhodnotServer(s, p.signalMin, nyni).stav === 'vypadek';
    const klic = `ticho:${p.server}`;
    const bylo = await cti(env.DB, klic, false);
    if (ticho === bylo) continue;
    await zapis(env.DB, klic, ticho);
    if (udrz[p.id]?.do > nyni) continue;
    await upozorni(env, ticho
      ? { titulek: `🔴 ${p.server}: server mlčí`, zprava: `Poslední signál ${pred(s.ts, nyni)}. Server je vypnutý, bez internetu, nebo neběží monitoring.`, priorita: 5, stitky: ['rotating_light'], odkaz: panel(env, '/#servery') }
      : { titulek: `✅ ${p.server}: server se zase ozval`, zprava: 'Signál obnoven.', priorita: 3, stitky: ['white_check_mark'] });
  }
}

/** Údržba skončila: připomenout, pokud projekt pořád není v pořádku (během ní se nic nehlásilo). */
export async function ukonciUdrzby(env, nyni) {
  for (const id of await konecUdrzby(env.DB, nyni)) {
    const p = projekt(id);
    if (!p) continue;
    const stav = (await cti(env.DB, `stav:${id}`, null))?.potvrzeny || 'ok';
    const s = p.server ? vyhodnotServer(await env.DB.prepare(`SELECT * FROM signaly WHERE zdroj = ?`).bind(p.server).first(), p.signalMin, nyni) : null;
    const problemy = [stav !== 'ok' ? `web: ${NAZEV[stav]}` : '', s && s.stav === 'vypadek' ? `server: ${s.text}` : ''].filter(Boolean);
    await upozorni(env, problemy.length
      ? { titulek: `🔧 ${p.nazev}: údržba skončila, ale není v pořádku`, zprava: problemy.join('\n'), priorita: 4, stitky: ['wrench'], odkaz: panel(env, `/p/${id}`) }
      : { titulek: `🔧 ${p.nazev}: údržba skončila`, zprava: 'Vše v pořádku, upozornění jsou zase zapnutá.', priorita: 2, stitky: ['wrench'] });
  }
}

export async function nactiGithub(env, nyni) {
  if (!env.GITHUB_TOKEN) return;
  limitApi.zbyva = null;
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
  await zapis(env.DB, 'github', { ts: nyni, repozitare, chyba, limit: limitApi.zbyva == null ? null : { ...limitApi } });
  const { zmeny, stav } = zmenyWorkflow(repozitare, await cti(env.DB, 'workflowy', {}));
  await zapis(env.DB, 'workflowy', stav);
  for (const z of zmeny) {
    await upozorni(env, z.stav === 'chyba'
      ? { titulek: `❌ ${z.repo.split('/')[1]}: „${z.jmeno}“ selhal na main`, zprava: `Commit ${z.commit}. Otevři běh a podívej se na červený krok.`, priorita: 4, stitky: ['x'], odkaz: z.odkaz }
      : { titulek: `✅ ${z.repo.split('/')[1]}: „${z.jmeno}“ zase prochází`, zprava: `Commit ${z.commit}.`, priorita: 2, stitky: ['white_check_mark'], odkaz: z.odkaz });
  }
  if (chyba && repozitare.every((r) => r.chybi)) throw new Error(chyba);   // nic se nenačetlo → do záznamu běhu cronu
}

export async function ranniPrehled(env, nyni) {
  const s = await souhrn(env, nyni);
  const radky = s.projekty.map(({ p, d }) =>
    `${d.stav === 'ok' ? '🟢' : d.stav === 'varovani' ? '🟠' : '🔴'} ${p.nazev}: dostupnost 24 h ${d.dostupnost24 == null ? '–' : `${Math.round(d.dostupnost24 * 1000) / 10} %`}`
    + `${d.navstevy && !d.navstevy.chyba ? `, ${d.navstevy.den} návštěvníků` : ''}${d.feedback ? `, ${d.feedback} zpráv` : ''}${d.chyby ? `, ${d.chyby} chyb` : ''}`
    + `${d.udrzba ? ' (údržba)' : ''}`);
  if (s.system.cron?.chyby?.length) radky.push(`⚠️ Projekt manager: ${s.system.cron.chyby.join('; ')}`);
  const pozor = s.pozornost.filter((x) => x.typ !== 'info').length;
  await upozorni(env, {
    titulek: pozor ? `☀️ Projekt manager: ${pozor} věcí k vyřízení` : '☀️ Projekt manager: vše v pořádku',
    zprava: radky.join('\n'), priorita: 2, stitky: ['sunny'], odkaz: panel(env),
  });
}

const pct = (x) => (x == null ? '–' : `${(Math.floor(x * 1000) / 10).toLocaleString('cs-CZ')} %`);

/** Týdenní souhrn (pondělí ráno): dostupnost, výpadky, nasazení, návštěvnost, zprávy a chyby za 7 dní. */
export async function tydenniSouhrn(env, nyni) {
  const db = env.DB;
  const od = nyni - 7 * 86400;
  const [dost, inc, fb, ch, ud, nav] = await Promise.all([
    db.prepare(`SELECT projekt, SUM(ok) * 1.0 / SUM(n) AS d FROM dostupnost WHERE hodina >= ? GROUP BY projekt`).bind(Math.floor(od / 3600)).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n, SUM(MIN(COALESCE(konec, ?1), ?1) - MAX(zacatek, ?2)) AS s FROM incidenty
      WHERE stav = 'vypadek' AND COALESCE(konec, ?1) > ?2 GROUP BY projekt`).bind(nyni, od).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n FROM feedback WHERE ts > ? GROUP BY projekt`).bind(od).all(),
    db.prepare(`SELECT projekt, COUNT(*) AS n FROM chyby WHERE prvni > ? GROUP BY projekt`).bind(od).all(),
    db.prepare(`SELECT projekt, SUM(stav = 'ok') AS ok, SUM(stav IN ('chyba', 'navrat')) AS spatne FROM udalosti
      WHERE ts > ? AND druh = 'nasazeni' GROUP BY projekt`).bind(od).all(),
    cti(db, 'navstevnost', {}),
  ]);
  const podle = (r) => Object.fromEntries((r.results || []).map((x) => [x.projekt, x]));
  const [D, I, F, C, U] = [dost, inc, fb, ch, ud].map(podle);
  const radky = PROJEKTY.map((p) => {
    const casti = [`dostupnost ${pct(D[p.id]?.d)}`];
    if (I[p.id]?.n) casti.push(`výpadky ${I[p.id].n}× (celkem ${trvani(nyni - I[p.id].s, nyni)})`);
    if (U[p.id]) casti.push(`nasazení ${U[p.id].ok || 0} ✓${U[p.id].spatne ? ` / ${U[p.id].spatne} ✗` : ''}`);
    const n = nav?.[p.id];
    if (n && !n.chyba) casti.push(`${n.tyden} návštěvníků`);
    if (F[p.id]?.n) casti.push(`${F[p.id].n} zpráv`);
    if (C[p.id]?.n) casti.push(`${C[p.id].n} nových chyb JS`);
    return `${p.nazev}: ${casti.join(', ')}`;
  });
  await upozorni(env, { titulek: '📊 Projekt manager: uplynulý týden', zprava: radky.join('\n'), priorita: 2, stitky: ['bar_chart'], odkaz: panel(env) });
}

/** Jedno spuštění Cron Triggeru. */
export async function hlidej(env, scheduledTime = Date.now()) {
  const t0 = Date.now();
  const db = env.DB;
  await zajistiSchema(db);
  const nyni = Math.floor(scheduledTime / 1000);
  const { datum, hodina, minuta } = praha(nyni);
  const chyby = [];
  const krok = async (nazev, fn) => {
    try {
      await fn();
      return true;
    } catch (e) {
      console.error(`Projekt manager cron (${nazev}):`, e?.stack || e);
      chyby.push(`${nazev}: ${String(e?.message || e).slice(0, 300)}`);
      return false;
    }
  };
  const jednouDenne = async (klic, nazev, fn) => {
    if ((await cti(db, klic, null)) === datum) return;
    if (await krok(nazev, fn)) await zapis(db, klic, datum);
  };

  await krok('kontrola webů', () => kontrolujWeby(env, nyni));
  await krok('signály serverů', () => kontrolujSignaly(env, nyni));
  await krok('konec údržby', () => ukonciUdrzby(env, nyni));
  if (env.GITHUB_TOKEN && (minuta % 15 < 5 || !(await cti(db, 'github', null)))) {
    await krok('GitHub', () => nactiGithub(env, nyni));
  }
  if (env.GOATCOUNTER && minuta % 15 >= 5 && nyni - (await cti(db, 'navstevnost_ts', 0)) >= 3300) {
    await krok('návštěvnost', async () => {
      await zapis(db, 'navstevnost', await navstevnost(env, nyni));
      await zapis(db, 'navstevnost_ts', nyni);
    });
  }
  if (hodina >= 7 && hodina < 12) {
    await jednouDenne('prehled_den', 'ranní přehled', () => ranniPrehled(env, nyni));
    if (denTydne(datum) === 1) await jednouDenne('tyden_den', 'týdenní souhrn', () => tydenniSouhrn(env, nyni));
  }
  if (hodina >= 3) await jednouDenne('uklid_den', 'úklid', () => uklid(db, nyni));
  await zapis(db, 'cron', { ts: nyni, ms: Date.now() - t0, chyby });
}

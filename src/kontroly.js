// ───────────────────────────────────────────────────────────────
// kontroly.js — funguje web? (zvenku, stejně jako ho vidí návštěvník)
//
// Výsledek kontroly: { stav: 'ok' | 'varovani' | 'vypadek', ms, detail: [..], verze }
//   ok        vše v pořádku
//   varovani  web běží, ale něco není, jak má (stará data, chybí zítřejší ceny…)
//   vypadek   web nefunguje nebo nemá hlavní data
// Hodnoticí funkce (hodnot*) jsou čisté – testuje je test/test.mjs.
// ───────────────────────────────────────────────────────────────
import { praha, prahaDatum, zIso } from './cas.js';

const TIMEOUT_MS = 10_000;
const POMALE_MS = 5_000;
const UA = 'Projekt manager/1.0 (+monitoring)';

const horsi = (a, b) => (['ok', 'varovani', 'vypadek'].indexOf(b) > ['ok', 'varovani', 'vypadek'].indexOf(a) ? b : a);

/** fotbal-ai: data/meta.json – kdy se naposledy vygeneroval web z predikcí. */
export function hodnotFotbal(meta, nyni) {
  const gen = zIso(meta?.gen);
  if (!gen) return { stav: 'vypadek', detail: ['meta.json nemá čas generování'] };
  const h = (nyni - gen) / 3600;
  const zapasy = (meta.days || []).reduce((s, d) => s + (d.n || 0), 0);
  if (h > 8) return { stav: 'vypadek', detail: [`data jsou ${Math.round(h)} h stará (predikce neběží)`] };
  if (h > 3) return { stav: 'varovani', detail: [`data jsou ${Math.round(h)} h stará`] };
  if (Array.isArray(meta.days) && zapasy === 0) return { stav: 'varovani', detail: ['web nemá žádné zápasy'] };
  return { stav: 'ok', detail: [`data ${Math.round(h * 60)} min stará, ${zapasy} zápasů`] };
}

/** akcni-kuchar: /backend/api/status – recepty, akce, solver. */
export function hodnotKuchar(s, nyni) {
  if (!s || typeof s !== 'object') return { stav: 'vypadek', detail: ['API neodpovídá'] };
  const recepty = Number(s.recipes ?? 0);
  const akce = Number(s.offers ?? 0);
  let stav = 'ok';
  const detail = [`${recepty} receptů, ${akce} akcí`];
  if (recepty < 1000) { stav = 'vypadek'; detail.push('chybí databáze receptů (jen ukázkové)'); }
  if (akce === 0) { stav = horsi(stav, 'varovani'); detail.push('žádné platné akce'); }
  const gen = zIso(s.offers_generated_at);
  if (gen && nyni - gen > 48 * 3600) { stav = horsi(stav, 'varovani'); detail.push(`akce ${Math.round((nyni - gen) / 3600)} h staré`); }
  if (s.solver && s.solver.ok === false) { stav = horsi(stav, 'varovani'); detail.push('optimalizace jídelníčku nejede (náhradní výpočet)'); }
  return { stav, detail };
}

/** kdy-zapnout: data/latest.json – dnešní a (odpoledne) zítřejší ceny. */
export function hodnotKdyZapnout(d, nyni) {
  const dny = d?.days || {};
  const dnes = prahaDatum(nyni);
  const zitra = prahaDatum(nyni, 1);
  const hodin = (den) => (dny[den]?.eur || []).filter((v) => v != null).length;
  if (hodin(dnes) < 23) return { stav: 'vypadek', detail: [`chybí dnešní ceny (${dnes})`] };
  if (praha(nyni).hodina >= 15 && hodin(zitra) < 23) {
    return { stav: 'varovani', detail: [`po 15. hodině chybí zítřejší ceny (${zitra})`] };
  }
  return { stav: 'ok', detail: [hodin(zitra) >= 23 ? 'ceny na dnes i zítra' : 'ceny na dnes'] };
}

const DATA = {
  fotbal: { cesta: '/data/meta.json', hodnot: hodnotFotbal },
  kuchar: { cesta: '/backend/api/status', hodnot: hodnotKuchar },
  kdyzapnout: { cesta: '/data/latest.json', hodnot: hodnotKdyZapnout },
};

async function stahni(url, fetchFn) {
  const t0 = Date.now();
  try {
    const r = await fetchFn(url, {
      headers: { 'user-agent': UA, 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cf: { cacheTtl: 0 },
    });
    return { kod: r.status, ms: Date.now() - t0, r };
  } catch (e) {
    return { kod: 0, ms: Date.now() - t0, chyba: String(e?.name === 'TimeoutError' ? 'nedostupný (vypršel čas)' : e?.message || e) };
  }
}

/** Úplná kontrola projektu: hlavní stránka + data + verze (version.json). */
export async function zkontroluj(p, nyni, fetchFn = fetch) {
  const detail = [];
  let stav = 'ok';
  const hlavni = await stahni(`${p.web}/`, fetchFn);
  if (hlavni.kod !== 200) {
    return { stav: 'vypadek', ms: hlavni.ms, detail: [`hlavní stránka: ${hlavni.kod || hlavni.chyba}`], verze: null };
  }
  await hlavni.r.body?.cancel?.();
  if (hlavni.ms > POMALE_MS) { stav = 'varovani'; detail.push(`pomalá odpověď (${(hlavni.ms / 1000).toFixed(1)} s)`); }

  const d = DATA[p.kontrola];
  if (d) {
    const odp = await stahni(`${p.web}${d.cesta}?pm=${nyni}`, fetchFn);
    if (odp.kod !== 200) {
      await odp.r?.body?.cancel?.();                                     // nepřečtené tělo drží spojení (limit 6 najednou)
      stav = 'vypadek';
      detail.push(`${d.cesta}: ${odp.kod || odp.chyba}`);
    } else {
      let json = null;
      try { json = await odp.r.json(); } catch { /* neplatný JSON */ }
      const h = d.hodnot(json, nyni);
      stav = horsi(stav, h.stav);
      detail.push(...h.detail);
    }
  }

  let verze = null;
  const v = await stahni(`${p.web}/version.json?pm=${nyni}`, fetchFn);
  if (v.kod === 200) {
    try { verze = await v.r.json(); } catch { /* starší web bez version.json */ }
  } else {
    await v.r?.body?.cancel?.();
  }
  return { stav, ms: hlavni.ms, detail, verze };
}

export { horsi };

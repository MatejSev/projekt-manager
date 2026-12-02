// ───────────────────────────────────────────────────────────────
// navstevnost.js — počty návštěv z GoatCounteru (jedno místo pro všechny weby)
//
// Tajemství GOATCOUNTER = JSON podle id projektu (src/projekty.js):
//   { "kdy-zapnout": { "kod": "kdy-zapnout", "token": "…" }, "akcni-kuchar": { … }, … }
// kod = název z adresy https://<kod>.goatcounter.com, token: GoatCounter →
// Settings → API → New API key (stačí „Read statistics“; pro každý web zvlášť).
// Bez tajemství se návštěvnost jen nezobrazí.
// ───────────────────────────────────────────────────────────────
// start = začátek okna zaokrouhlený na hodinu (formát date-time podle api.json GoatCounteru)
const hodinaIso = (ts) => new Date(Math.floor(ts / 3600) * 3600 * 1000).toISOString().replace('.000Z', 'Z');

async function celkem(kod, token, od) {
  const r = await fetch(`https://${kod}.goatcounter.com/api/v0/stats/total?start=${hodinaIso(od)}`, {
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'Projekt manager/1.0' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`GoatCounter ${kod}: ${r.status}`);
  const j = await r.json();
  return Math.max(0, Number(j.total || 0) - Number(j.total_events || 0));   // bez událostí (kliknutí, chyby)
}

/** { projekt: { kod, den, tyden } | { kod, chyba } } – návštěvníci za posledních 24 h a 7 dní. */
export async function navstevnost(env, nyni) {
  let nastaveni = {};
  try { nastaveni = JSON.parse(env.GOATCOUNTER || '{}'); } catch { return {}; }
  const out = {};
  await Promise.all(Object.entries(nastaveni).map(async ([projekt, { kod, token } = {}]) => {
    if (!kod || !token) { out[projekt] = { kod, chyba: 'chybí kod nebo token' }; return; }
    try {
      const [d, t] = await Promise.all([celkem(kod, token, nyni - 86400), celkem(kod, token, nyni - 7 * 86400)]);
      out[projekt] = { kod, den: d, tyden: t };
    } catch (e) {
      out[projekt] = { kod, chyba: String(e.message || e) };
    }
  }));
  return out;
}

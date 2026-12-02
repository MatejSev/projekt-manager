// ───────────────────────────────────────────────────────────────
// upozornění do mobilu přes ntfy (tajemství NTFY_URL = https://ntfy.sh/kanal)
//
// Posílá se JSON (titulky s diakritikou v hlavičkách HTTP nefungují).
// Priorita: 5 = výpadek, 4 = selhání / varování, 3 = feedback, 2 = přehled.
// Bez NTFY_URL se nic neposílá (vývoj, testy).
// ───────────────────────────────────────────────────────────────

export async function upozorni(env, { titulek, zprava, priorita = 3, stitky = [], odkaz = null }) {
  if (!env.NTFY_URL) return false;
  let url;
  try { url = new URL(env.NTFY_URL); } catch { return false; }
  const kanal = url.pathname.replace(/^\/+|\/+$/g, '');
  if (!kanal) return false;
  const hlavicky = { 'content-type': 'application/json' };
  if (env.NTFY_TOKEN) hlavicky.authorization = `Bearer ${env.NTFY_TOKEN}`;
  try {
    const r = await fetch(url.origin, {
      method: 'POST',
      headers: hlavicky,
      body: JSON.stringify({
        topic: kanal, title: titulek, message: String(zprava || '').slice(0, 3500), priority: priorita, tags: stitky,
        ...(odkaz ? { click: odkaz } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

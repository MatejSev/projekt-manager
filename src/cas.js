// Čas: databáze ukládá sekundy UTC, lidem se ukazuje pražský čas.

export const ted = () => Math.floor(Date.now() / 1000);

const fmt = new Intl.DateTimeFormat('cs-CZ', {
  timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Pražský den a hodina pro daný okamžik (sekundy) → { datum: "2026-12-02", hodina, minuta } */
export function praha(ts = ted()) {
  const c = Object.fromEntries(fmt.formatToParts(new Date(ts * 1000)).map((p) => [p.type, p.value]));
  return { datum: `${c.year}-${c.month}-${c.day}`, hodina: Number(c.hour), minuta: Number(c.minute) };
}

/** Pražské datum o `dny` dní posunuté. */
export function prahaDatum(ts = ted(), dny = 0) {
  return praha(ts + dny * 86400).datum;
}

/** „před 5 min“, „před 3 h“, „před 2 dny“ */
export function pred(ts, nyni = ted()) {
  if (!ts) return '–';
  const s = Math.max(0, nyni - ts);
  if (s < 90) return 'teď';
  if (s < 5400) return `před ${Math.round(s / 60)} min`;
  if (s < 172800) return `před ${Math.round(s / 3600)} h`;
  const dny = Math.round(s / 86400);
  return `před ${dny} ${dny < 5 ? 'dny' : 'dní'}`;
}

/** Krátký pražský čas pro tabulky: "2. 12. 14:05" */
export function kdy(ts) {
  if (!ts) return '–';
  const c = Object.fromEntries(fmt.formatToParts(new Date(ts * 1000)).map((p) => [p.type, p.value]));
  return `${Number(c.day)}. ${Number(c.month)}. ${c.hour}:${c.minute}`;
}

/** ISO řetězec → sekundy (null, když nejde přečíst). */
export function zIso(s) {
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/** Sekundy do nejbližších 7:00 pražského času (údržba „do zítřka“). */
export function doRana(nyni = ted()) {
  const { hodina, minuta } = praha(nyni);
  return ((hodina < 7 ? 7 - hodina : 31 - hodina) * 60 - minuta) * 60;
}

/** Den v týdnu pražského data „2026-12-07“ (0 = neděle, 1 = pondělí …). */
export function denTydne(datum) {
  const [r, m, d] = datum.split('-').map(Number);
  return new Date(Date.UTC(r, m - 1, d)).getUTCDay();
}

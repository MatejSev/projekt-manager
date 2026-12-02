// ───────────────────────────────────────────────────────────────
// db.js — databáze Projekt manageru (Cloudflare D1 = SQLite)
//
// Schéma se zakládá a povyšuje samo při prvním použití (MIGRACE níže),
// takže nasazení nepotřebuje žádný ruční krok. Novou změnu schématu
// přidej jako další položku pole MIGRACE – nikdy neměň starou.
// ───────────────────────────────────────────────────────────────

export const MIGRACE = [
  // 1 – základ
  [
    `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS kontroly (id INTEGER PRIMARY KEY, projekt TEXT NOT NULL, ts INTEGER NOT NULL,
       stav TEXT NOT NULL, ms INTEGER, detail TEXT, verze TEXT)`,
    `CREATE INDEX IF NOT EXISTS kontroly_projekt_ts ON kontroly (projekt, ts)`,
    `CREATE TABLE IF NOT EXISTS incidenty (id INTEGER PRIMARY KEY, projekt TEXT NOT NULL, stav TEXT NOT NULL,
       zacatek INTEGER NOT NULL, konec INTEGER, popis TEXT)`,
    `CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY, projekt TEXT NOT NULL, ts INTEGER NOT NULL,
       druh TEXT NOT NULL, zprava TEXT NOT NULL, email TEXT, stranka TEXT, ua TEXT, vyrizeno INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS chyby (id INTEGER PRIMARY KEY, otisk TEXT NOT NULL UNIQUE, projekt TEXT NOT NULL,
       zprava TEXT NOT NULL, zdroj TEXT, stranka TEXT, ua TEXT, pocet INTEGER NOT NULL DEFAULT 1,
       prvni INTEGER NOT NULL, posledni INTEGER NOT NULL, vyreseno INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS udalosti (id INTEGER PRIMARY KEY, projekt TEXT NOT NULL, ts INTEGER NOT NULL,
       druh TEXT NOT NULL, stav TEXT NOT NULL, verze TEXT, revize TEXT, zprava TEXT)`,
    `CREATE TABLE IF NOT EXISTS signaly (zdroj TEXT PRIMARY KEY, ts INTEGER NOT NULL, ok INTEGER NOT NULL, zprava TEXT)`,
    `CREATE TABLE IF NOT EXISTS limity (klic TEXT NOT NULL, ts INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS limity_klic_ts ON limity (klic, ts)`,
  ],
];

const pripraveno = new WeakSet();   // databáze, jejichž schéma už je ověřené

/** Založí / povýší schéma (jednou za život instance Workeru). */
export async function zajistiSchema(db) {
  if (pripraveno.has(db)) return;
  let verze = 0;
  try {
    const r = await db.prepare(`SELECT v FROM meta WHERE k = 'schema'`).first();
    verze = Number(r?.v || 0);
  } catch { /* tabulka meta ještě není */ }
  for (let i = verze; i < MIGRACE.length; i++) {
    await db.batch([
      ...MIGRACE[i].map((sql) => db.prepare(sql)),
      db.prepare(`INSERT INTO meta (k, v) VALUES ('schema', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`).bind(String(i + 1)),
    ]);
  }
  pripraveno.add(db);
}

export async function cti(db, k, vychozi = null) {
  const r = await db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(k).first();
  if (!r) return vychozi;
  try { return JSON.parse(r.v); } catch { return vychozi; }
}

export async function zapis(db, k, hodnota) {
  await db.prepare(`INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`)
    .bind(k, JSON.stringify(hodnota)).run();
}

/**
 * Jednoduchý limit počtu požadavků: max `max` za `oknoS` sekund pro klíč.
 * @returns {Promise<boolean>} true = povoleno (a započítáno)
 */
export async function limit(db, klic, max, oknoS, nyni) {
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM limity WHERE klic = ? AND ts > ?`).bind(klic, nyni - oknoS).first();
  if ((r?.n || 0) >= max) return false;
  await db.prepare(`INSERT INTO limity (klic, ts) VALUES (?, ?)`).bind(klic, nyni).run();
  return true;
}

/** Úklid: staré kontroly (40 dní), limity (1 den), vyřízený feedback a vyřešené chyby (180 dní). */
export async function uklid(db, nyni) {
  await db.batch([
    db.prepare(`DELETE FROM kontroly WHERE ts < ?`).bind(nyni - 40 * 86400),
    db.prepare(`DELETE FROM limity WHERE ts < ?`).bind(nyni - 86400),
    db.prepare(`DELETE FROM feedback WHERE vyrizeno = 1 AND ts < ?`).bind(nyni - 180 * 86400),
    db.prepare(`DELETE FROM chyby WHERE vyreseno = 1 AND posledni < ?`).bind(nyni - 180 * 86400),
    db.prepare(`DELETE FROM udalosti WHERE ts < ?`).bind(nyni - 180 * 86400),
    db.prepare(`DELETE FROM incidenty WHERE konec IS NOT NULL AND konec < ?`).bind(nyni - 180 * 86400),
  ]);
}

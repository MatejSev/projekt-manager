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
  // 2 – hodinové souhrny dostupnosti (přehled nečte tisíce surových kontrol), index pro graf a úklid
  [
    `CREATE INDEX IF NOT EXISTS kontroly_ts ON kontroly (ts)`,
    `CREATE TABLE IF NOT EXISTS dostupnost (projekt TEXT NOT NULL, hodina INTEGER NOT NULL,
       n INTEGER NOT NULL, ok INTEGER NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (projekt, hodina))`,
    `INSERT OR IGNORE INTO dostupnost (projekt, hodina, n, ok, ms)
       SELECT projekt, ts / 3600, COUNT(*), SUM(stav != 'vypadek'), SUM(COALESCE(ms, 0)) FROM kontroly GROUP BY projekt, ts / 3600`,
    `INSERT OR IGNORE INTO meta (k, v) VALUES ('zalozeno', CAST(strftime('%s', 'now') AS TEXT))`,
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

/** Započítá jeden pokus do limitu `klic`. */
export async function zapocitej(db, klic, nyni) {
  await db.prepare(`INSERT INTO limity (klic, ts) VALUES (?, ?)`).bind(klic, nyni).run();
}

/**
 * Jednoduchý limit počtu požadavků: max `max` za `oknoS` sekund pro klíč.
 * @param {{zapocitat?: boolean}} [volby]  zapocitat=false: jen zjistí, jestli je ještě volno (přihlášení počítá jen chyby)
 * @returns {Promise<boolean>} true = povoleno (a započítáno)
 */
export async function limit(db, klic, max, oknoS, nyni, { zapocitat = true } = {}) {
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM limity WHERE klic = ? AND ts > ?`).bind(klic, nyni - oknoS).first();
  if ((r?.n || 0) >= max) return false;
  if (zapocitat) await zapocitej(db, klic, nyni);
  return true;
}

/** Příkaz pro db.batch: kontrola do hodinového souhrnu dostupnosti (projekt, hodina UTC). */
export const doSouhrnu = (db, projekt, ts, stav, ms) => db.prepare(`INSERT INTO dostupnost (projekt, hodina, n, ok, ms) VALUES (?, ?, 1, ?, ?)
    ON CONFLICT(projekt, hodina) DO UPDATE SET n = n + 1, ok = ok + excluded.ok, ms = ms + excluded.ms`)
  .bind(projekt, Math.floor(ts / 3600), stav === 'vypadek' ? 0 : 1, ms || 0);

/** Úklid: staré kontroly (40 dní), limity (1 den), vyřízený feedback a vyřešené chyby (180 dní), souhrny (400 dní). */
export async function uklid(db, nyni) {
  await db.batch([
    db.prepare(`DELETE FROM kontroly WHERE ts < ?`).bind(nyni - 40 * 86400),
    db.prepare(`DELETE FROM dostupnost WHERE hodina < ?`).bind(Math.floor((nyni - 400 * 86400) / 3600)),
    db.prepare(`DELETE FROM limity WHERE ts < ?`).bind(nyni - 86400),
    db.prepare(`DELETE FROM feedback WHERE vyrizeno = 1 AND ts < ?`).bind(nyni - 180 * 86400),
    db.prepare(`DELETE FROM chyby WHERE vyreseno = 1 AND posledni < ?`).bind(nyni - 180 * 86400),
    db.prepare(`DELETE FROM udalosti WHERE ts < ?`).bind(nyni - 180 * 86400),
    db.prepare(`DELETE FROM incidenty WHERE konec IS NOT NULL AND konec < ?`).bind(nyni - 180 * 86400),
  ]);
  try { await db.prepare(`PRAGMA optimize`).run(); } catch { /* jen statistiky pro plánovač dotazů */ }
}

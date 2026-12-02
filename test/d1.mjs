// Náhrada Cloudflare D1 pro testy: stejné rozhraní nad vestavěným node:sqlite (v paměti).
import { DatabaseSync } from 'node:sqlite';

class Prikaz {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...p) { return new Prikaz(this.db, this.sql, p); }
  #st() { return this.db.prepare(this.sql); }
  async first() { return this.#st().get(...this.params) ?? null; }
  async all() { return { results: this.#st().all(...this.params), success: true }; }
  async run() { const r = this.#st().run(...this.params); return { success: true, meta: { changes: r.changes } }; }
}

export function d1() {
  const db = new DatabaseSync(':memory:');
  return {
    raw: db,
    prepare: (sql) => new Prikaz(db, sql),
    batch: async (prikazy) => Promise.all(prikazy.map((p) => p.run())),
    exec: async (sql) => db.exec(sql),
  };
}

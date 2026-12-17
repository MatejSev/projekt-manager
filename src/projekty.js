// ───────────────────────────────────────────────────────────────
// projekty.js — co Projekt manager hlídá
//
// Jediné místo, kde se přidává nebo mění projekt. Každý projekt má:
//   id         krátký název (stejný jako repozitář a kód v GoatCounteru)
//   web        veřejná adresa (bez lomítka na konci)
//   repo       GitHub "vlastník/název"
//   kontrola   jak poznat, že web funguje (funkce v kontroly.js)
//   server     název signálu „žiju“ ze serveru (jen projekty na domácím serveru)
//   signalMin  po kolika minutách bez signálu ze serveru hlásit výpadek
//   vlastniUpozorneni  server sám posílá upozornění (Projekt manager je nezdvojuje)
//   nasazeni   jak poznat, že běží poslední verze: "commit" (commit z /version.json
//              se porovná s main přes GitHub compare) nebo "release" (verze = poslední vydání)
//   datove     cesty, jejichž změny nevyžadují nové nasazení (data v gitu)
//   puvody     další adresy, ze kterých smí web posílat chyby a feedback
//   odpovedi   odpovědi návštěvníků v Google Formulářích (vidí jen přihlášený majitel formuláře)
// ───────────────────────────────────────────────────────────────

export const PROJEKTY = [
  {
    id: 'fotbal-ai',
    nazev: 'Fotbal AI',
    web: 'https://football-predictor.tail0bdcbc.ts.net',
    repo: 'MatejSev/fotbal-ai',
    kontrola: 'fotbal',
    server: 'fotbal-server',
    signalMin: 20,             // fbx-health posílá signál každých 5 min
    vlastniUpozorneni: true,   // fbx-health sám posílá ntfy – Projekt manager hlásí jen úplné ztracení signálu
    nasazeni: 'release',       // server si sám nasadí nejnovější vydání (fbx autonasazení)
    odpovedi: 'https://docs.google.com/forms/d/16T0lJ517SjNICxyB_cf7dcGHHyMQ0kiCJcyKuujUQs8/edit#responses',
    puvody: [],
  },
  {
    id: 'akcni-kuchar',
    nazev: 'Akční kuchař',
    web: 'https://akcni-kuchar.tail0bdcbc.ts.net',
    repo: 'MatejSev/akcni-kuchar',
    kontrola: 'kuchar',
    server: 'akcni-kuchar-server',
    signalMin: 150,            // akcni-job@update posílá signál každou hodinu
    nasazeni: 'commit',
    datove: ['data/offers/'],  // denní akce z letáků obraz nemění
    odpovedi: 'https://docs.google.com/forms/d/1TxtIHvCbYMDEkJAOiCQAFT7GUC1GJMdXvfpRp4GrL_0/edit#responses',
    puvody: [],
  },
  {
    id: 'kdy-zapnout',
    nazev: 'Kdy zapnout',
    web: 'https://kdyzapnout.tachynous.workers.dev',
    repo: 'MatejSev/kdy-zapnout',
    kontrola: 'kdyzapnout',
    nasazeni: 'commit',
    datove: ['public/data/'],  // denní ceny doplňuje Worker sám, nové nasazení nepotřebují
    odpovedi: 'https://docs.google.com/forms/d/1pGD-ZgZGP27Xg0EvQ4mIIm_4Fe3V4kXmlGKhSB3yelU/edit#responses',
    puvody: ['https://matejsev.github.io'],   // záloha na GitHub Pages
  },
];

/** Repozitáře, jejichž GitHub Actions Projekt manager sleduje (projekty + Projekt manager sám). */
export const REPOZITARE = [...PROJEKTY.map((p) => p.repo), 'MatejSev/projekt-manager'];

export const projekt = (id) => PROJEKTY.find((p) => p.id === id) || null;

/** Smí tato adresa (hlavička Origin) posílat chyby a feedback? */
export function povolenyPuvod(origin) {
  if (!origin) return null;
  for (const p of PROJEKTY) {
    if (origin === new URL(p.web).origin || p.puvody.includes(origin)) return p;
  }
  return null;
}

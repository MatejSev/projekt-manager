# Architektura Projekt manageru

```
            každých 5 min (Cron Trigger)                          weby projektů (prohlížeče návštěvníků)
 ┌──────────────────────────────────────┐                ┌──────────────────────────────────────────┐
 │ hlidani.js                           │   sendBeacon   │ chyby JS → POST /api/chyba (CORS)        │
 │  kontroly webů (stránka, data,       │◀───────────────│ „Napište nám“ → /f/<projekt> (formulář)   │
 │  /version.json) → stav → incidenty   │                └──────────────────────────────────────────┘
 │  signály serverů (ticho > limit)     │                 servery projektů (token INGEST_TOKEN)
 │  GitHub API (15 min)                 │◀───────────────  /hc/<token>/<zdroj>[/fail]  signál „žiju“
 │  GoatCounter API (1 h)               │                  POST /api/udalost  nasazení ok/chyba/navrat
 │  ranní přehled 7:00, úklid 3:00      │                  POST /api/feedback zpráva přes server
 └──────────────┬───────────────────────┘
                ▼                                    ┌────────────────────────┐
         D1 (SQLite)  ◀──── přehled / (heslo) ────── │ ty: prohlížeč / mobil  │
                │                                    └────────────────────────┘
                └─ upozorneni.js → ntfy (JSON) ─────▶  aplikace ntfy v mobilu
```

## Moduly (`src/`)

| Soubor | Co dělá |
|---|---|
| `index.js` | router, přihlášení, bezpečnostní hlavičky, `scheduled()` |
| `projekty.js` | **seznam projektů** (web, repo, druh kontroly, server, povolené adresy) |
| `kontroly.js` | kontrola webu zvenku + hodnoticí funkce dat každého projektu (čisté funkce) |
| `stav.js` | přechody stavu: zhoršení po 2 kontrolách, zlepšení hned (žádné falešné poplachy) |
| `hlidani.js` | co dělá cron: kontroly, incidenty, signály, GitHub, návštěvnost, ranní přehled, úklid |
| `souhrn.js` | data pro přehled: dostupnost, nasazení (běží poslední verze?), „Vyžaduje pozornost“ |
| `api.js` | rozhraní pro weby a servery (feedback, chyby, události, signály) |
| `github.js`, `navstevnost.js`, `upozorneni.js` | GitHub REST API, GoatCounter API, ntfy |
| `db.js` | schéma a migrace (zakládají se samy), limity požadavků, úklid |
| `bezpecnost.js` | relace (HMAC), tokeny, otisky návštěvníků a chyb, kontrola původu |
| `html.js` | stránky (přehled, přihlášení, formulář) – bez JavaScriptu, vše escapované |

## Stavy

- **ok / varování / výpadek** podle kontroly; výpadek = web nebo jeho hlavní data nefungují, varování = běží, ale
  něco nesedí (stará data, chybí zítřejší ceny, pomalá odpověď…).
- Potvrzený stav se mění při zhoršení až po **2 kontrolách po sobě** (10 min), při zlepšení hned. Každá změna =
  incident + ntfy.
- **Nasazení:** `release` (fotbal-ai) porovná `verze` z `/version.json` s posledním vydáním; `commit` porovná
  `revize` s posledním commitem na `main` (akcni-kuchar s posledním úspěšným během workflow „Nasazení“, protože
  denní commity akcí obraz nemění). Zaostává-li web déle než 90 min (vydání 2 h) → varování.
- **Signál serveru:** ticho delší než `signalMin` → výpadek + ntfy; `/fail` → varování (fotbal-ai upozorňuje sám,
  Projekt manager jen při ztrátě signálu).

## Databáze (D1)

Tabulky: `kontroly` (40 dní), `incidenty`, `feedback`, `chyby` (sloučené podle otisku: projekt + zpráva + soubor
bez hashe), `udalosti`, `signaly`, `limity`, `meta` (poslední stavy, GitHub, návštěvnost). Schéma vytváří a
povyšuje `db.js` samo při prvním požadavku – nasazení nepotřebuje ruční krok.

## Limity bezplatného tarifu

Worker 100 000 požadavků/den, 10 ms CPU na požadavek (čekání na síť se nepočítá), 50 podřízených požadavků na běh
(cron: 3 projekty × 3 + GitHub 4 repa × 5 + GoatCounter 6 ≈ 35); D1 5 GB, 5 mil. čtení/den. Projekt manager využívá zlomek.

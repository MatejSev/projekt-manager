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
| `stav.js` | přechody stavu: výpadek až po 10 min, varování po 30 min, zlepšení po 2 kontrolách (žádné falešné poplachy) |
| `hlidani.js` | co dělá cron: kontroly, incidenty, signály, GitHub, návštěvnost, ranní a týdenní přehled, úklid – každý krok zvlášť, výsledek běhu do meta `cron` |
| `udrzba.js` | údržba = ztlumení upozornění projektu (meta `udrzba:<id>`) |
| `souhrn.js` | data pro přehled: dostupnost, nasazení (běží poslední verze?), „Vyžaduje pozornost“ |
| `api.js` | rozhraní pro weby a servery (feedback, chyby, události, signály) |
| `github.js`, `navstevnost.js`, `upozorneni.js` | GitHub REST API, GoatCounter API, ntfy |
| `db.js` | schéma a migrace (zakládají se samy), hodinové souhrny dostupnosti, limity požadavků, úklid |
| `bezpecnost.js` | relace (HMAC), tokeny, otisky návštěvníků a chyb, kontrola původu |
| `html.js` | stránky (přehled, přihlášení, formulář) – bez JavaScriptu, vše escapované |

## Stavy

- **ok / varování / výpadek** podle kontroly; výpadek = web nebo jeho hlavní data nefungují, varování = běží, ale
  něco nesedí (stará data, chybí zítřejší ceny, pomalá odpověď…).
- Každý požadavek kontroly se při přechodné chybě (síť, timeout 15 s, 5xx, 403, 429) zkusí až 3×. Chybová stránka
  Cloudflaru (10xx) nebo nedostupnost všech webů najednou = **neověřeno** (problém Projekt manageru) – stav se nemění.
- Potvrzený stav se mění při zhoršení až podle **doby trvání** (výpadek ≥ 10 min, varování ≥ 30 min), při zlepšení
  po 2 dobrých kontrolách. Každá změna = incident; **ntfy jen pro výpadek** (a jeho konec, pokud byl ohlášen).
- Stará data = varování, ne výpadek (web jede). Výpadek = web nebo hlavní data nedostupná / nepoužitelná.
- **Nasazení:** `release` (fotbal-ai) porovná `verze` z `/version.json` s posledním vydáním; `commit` porovná
  `revize` s posledním commitem na `main` (akcni-kuchar s posledním úspěšným během workflow „Nasazení“, protože
  denní commity akcí obraz nemění). Zaostává-li web déle než 90 min (vydání 2 h) → varování.
- **Připomenutí:** potvrzený výpadek trvá → znovu upozornění každých 6 h. **Údržba:** stav i incidenty se zapisují,
  upozornění na web, server a nasazení projektu nechodí; po skončení jedno, pokud projekt není v pořádku.
- **Projekt manager sám:** každý běh cronu zapíše čas, trvání a chyby kroků (meta `cron`), každé upozornění výsledek
  (meta `ntfy`). Cron mlčí > 20 min → červený pruh v přehledu a `/health` vrací 503 (zachytí ho kontrola zvenku).
- **Signál serveru:** ticho delší než `signalMin` → výpadek + ntfy; `/fail` → varování (fotbal-ai upozorňuje sám,
  Projekt manager jen při ztrátě signálu).

## Databáze (D1)

Tabulky: `kontroly` (40 dní; graf odezvy 24 h a posledních 50 v detailu), `dostupnost` (hodinové souhrny
projekt × hodina: počet kontrol, kolik bylo funkčních, součet ms – 400 dní; z nich je dostupnost 24 h / 7 / 30 dní,
takže přehled čte stovky řádků, ne desítky tisíc), `incidenty`, `feedback`, `chyby` (sloučené podle otisku: projekt + zpráva + soubor
bez hashe), `udalosti`, `signaly`, `limity`, `meta` (poslední stavy, GitHub, návštěvnost). Schéma vytváří a
povyšuje `db.js` samo při prvním požadavku – nasazení nepotřebuje ruční krok.

## Limity bezplatného tarifu

Worker 100 000 požadavků/den, 10 ms CPU na požadavek (čekání na síť se nepočítá), 50 požadavků ven na běh
(cron: 3 projekty × 3 + GitHub 4 repa × 5 + porovnání nasazení 2 ≈ 31 + upozornění; GoatCounter 6 běží v jiném běhu
než GitHub), 1000 dotazů do D1 na běh; D1 5 GB, 5 mil. přečtených řádků/den. Otevřený přehled (obnova každou minutu)
přečte ~1 500 řádků za obnovení (graf odezvy 3 × 288 kontrol + souhrny) → ~2 mil. denně, i kdyby byl otevřený nonstop.

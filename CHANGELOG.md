# Changelog

Všechny podstatné změny projektu. Formát podle [Keep a Changelog](https://keepachangelog.com/cs/1.1.0/), verze podle
[Semantic Versioning](https://semver.org/lang/cs/): **MAJOR** = nekompatibilní změna (rozhraní pro projekty, schéma),
**MINOR** = nová funkce, **PATCH** = oprava. Kroky pro nasazení jednotlivých verzí: [`docs/POSTUP.md`](docs/POSTUP.md).

## [Nevydáno]

## [1.4.1] - 2026-12-17

### Změněno
- Zpětná vazba z webů chodí do Google Formulářů: přehled místo odkazů na vyplnění formulářů ukazuje **odkazy na
  odpovědi** (sekce „K vyřízení“, karta projektu „Odpovědi“, detail projektu). Adresy jsou v `src/projekty.js`
  (`odpovedi`) a vidí je jen přihlášený majitel.

## [1.4.0] - 2026-12-11

### Změněno – méně falešných poplachů
- **Opraveno:** Kdy zapnout běží na stejné doméně jako Projekt manager (`*.tachynous.workers.dev`) a Cloudflare takovou
  kontrolu bez příznaku `global_fetch_strictly_public` odmítá chybou 1042 → zapnuto ve `wrangler.jsonc`.
- Každý požadavek se při síťové chybě, vypršení času (nově 15 s), 5xx, 403 nebo 429 zkusí **až 3×** (po 3 a 8 s).
- Výpadek se potvrdí, až když trvá **aspoň 10 minut** (3 kontroly po sobě), varování po 30 minutách. Konec výpadku
  po 2 dobrých kontrolách – web, který „bliká“, už neposílá střídavě výpadek / v pořádku.
- **Do mobilu chodí jen potvrzené výpadky** (a jejich konec, připomenutí po 6 h). Varování (stará data, pomalá
  odpověď, chybí zítřejší ceny) jsou jen v přehledu a v ranním přehledu.
- Stará data nejsou výpadek webu: fotbal-ai s predikcemi staršími než 8 h = varování „predikce neběží (web jede)“;
  Kdy zapnout bez dnešních cen do 1:00 = varování (data se po půlnoci přepínají).
- Chyba Cloudflaru (1010, 1042…) nebo nedostupnost **všech** webů najednou = problém na straně Projekt manageru:
  kontrola se zapíše jako „neověřeno“ a nic se nehlásí.
- Upozornění rozlišuje „web je nedostupný“ a „problém s daty“; začátek výpadku je čas první neúspěšné kontroly.
- Nedostupný web ukazuje poslední známou verzi.
### Změněno – jednodušší přehled
- Nahoře jedna věta („Všechno funguje“ / „Jedna věc potřebuje pozornost“) a jen to, co je opravdu potřeba řešit;
  krátký výpadek, který se teprve ověřuje, je vidět jako „ověřuji…“ bez poplachu.
- Kompaktní karty projektů: stav, 7 dní dostupnosti jako čtverečky, návštěvy dnes, verze (✓ aktuální), server,
  čekající zprávy a chyby.
- **K vyřízení:** jen nevyřízená zpětná vazba, otevřené chyby z prohlížečů a PR s červenými testy.
- GitHub, nasazení, servery, výpadky a systém jsou sbalené v **Podrobnostech** (problém se rozbalí sám); v detailu
  projektu stejně. Stažení chyb pro AI, instalace a odhlášení jsou v menu ⋯. Zmizely dlaždice s čísly a lišta sekcí.

## [1.3.0] - 2026-12-04

### Přidáno
- **Údržba (ztlumení upozornění)** projektu nebo všech projektů na 1 h / 8 h / do zítřka 7:00 – kontroly a výpadky se
  zapisují dál, jen nechodí upozornění (web, server, nasazení). Po skončení přijde jedno upozornění, pokud projekt
  pořád není v pořádku.
- **Připomenutí dlouhého výpadku** každých 6 h, dokud trvá (noční upozornění se snadno přehlédne).
- **Týdenní souhrn** v pondělí ráno: dostupnost, výpadky a jejich délka, nasazení, návštěvnost, zprávy a nové chyby za 7 dní.
- **Sekce Systém** v přehledu: kdy a jak dlouho běžel cron a s jakými chybami, jestli se daří doručit upozornění
  (tlačítko „Poslat zkušební“), limit GitHub API, která tajemství jsou nastavená (jen ano/ne), verze schématu.
- **Hromadné akce:** „Vyřešit vše“ u chyb z prohlížečů a „Vyřídit vše“ u zpětné vazby (v detailu jen pro projekt).
- Detail projektu: dostupnost za 30 dní; karta projektu ukazuje, od kdy trvá výpadek / varování.
### Změněno
- **Cron je odolný:** každý krok (weby, servery, GitHub, návštěvnost, přehled, úklid) běží zvlášť – chyba jednoho
  nezastaví ostatní. Ranní přehled se při vynechaném běhu v 7:00 dožene do 12:00, úklid kdykoli později ten den.
- **`/health` hlídá Projekt manager samotný:** HTTP 503, když cron neproběhl déle než 20 min nebo nejde databáze
  (`scripts/healthcheck.py` vypíše důvod). Přehled v tu chvíli ukáže červený pruh.
- **Šetrnost k limitům D1** (5 mil. přečtených řádků denně zdarma): dostupnost se počítá z hodinových souhrnů
  (nová tabulka `dostupnost`, doplní se sama ze starých kontrol) a graf odezvy používá index podle času – otevřený
  přehled dřív při každém obnovení procházel všechny kontroly za 40 dní.
- Nové chyby JavaScriptu chodí do mobilu nejvýš 5× za hodinu na projekt (vadné nasazení nezahltí ntfy; v přehledu jsou všechny).
- Návštěvnost z GoatCounteru se nenačítá ve stejném běhu jako GitHub (limit 50 požadavků ven na běh).
- Nepodařené upozornění (síťová chyba, 5xx) se jednou zopakuje; trvalé selhání ntfy je vidět v „Vyžaduje pozornost“.
- Export chyb pro AI obsahuje i problémy Projekt manageru samotného (cron, ntfy).
### Bezpečnost
- Podpis relace zahrnuje otisk hesla: **změna `PM_HESLO` odhlásí všechna zařízení**. Po nasazení 1.3.0 se jednou
  přihlas znovu.
- Limit přihlášení počítá jen špatná hesla (6 za 15 min), správné přihlášení ho nespotřebovává.
- Přesměrování po akcích v přehledu jen na vlastní stránky (`/`, `/p/<projekt>`).
### Opraveno
- Nepřečtená těla odpovědí (data webu s chybou, GitHub 404/chyby) se uvolní – nedrží spojení (limit 6 najednou).
- Počty chyb a nevyřízeného feedbacku v dlaždicích a menu jsou přesné i nad 40/50 záznamů.
- Neplatný GitHub token nebo vyčerpaný limit API mají srozumitelnou hlášku; když se nenačte žádný repozitář, je to
  chyba běhu cronu (vidět v sekci Systém).
- „před 5 dny“ → „před 5 dní“.

## [1.2.0] - 2026-12-03

### Přidáno
- **Instalace jako aplikace** (počítač i mobil): manifest, ikony, service worker a stránka „offline“; tlačítko
  „Nainstalovat aplikaci“ v hlavičce (Chrome, Edge, Android), na iPhonu Sdílet → Přidat na plochu.
- Přehled: horní dlaždice (weby, pozornost, červené workflowy, PR, chyby, feedback, návštěvníci), lepkavé menu sekcí,
  graf odezvy za 24 h v každé kartě projektu.
- **Detail projektu** (`/p/<projekt>`): graf odezvy, dostupnost po dnech (30 dní), verze a nasazení, GitHub, nasazení,
  chyby, feedback, výpadky a posledních 50 kontrol.
- GitHub: výsledek CI u každého pull requestu a seznam „teď červené“ (main na posledním commitu, otevřené PR, Dependabot,
  poslední vydání) – stejná pravidla jako „Stáhnout chyby (pro AI)“.
### Změněno
- Kontrola nasazení porovnává nasazený commit s `main` přes GitHub compare: když se od něj změnila jen data
  (`public/data/`, `data/offers/`), je nasazení aktuální (dřív „zaostává“ po každém commitu dat).
- Verze vydání se porovnává číselně: běží-li novější verze než poslední GitHub Release, upozorní na selhaný workflow Vydání.
- Export chyb: Dependabot úlohy sloučené podle balíčku, staré selhání na předchozích commitech main se nehlásí,
  u „startup_failure“ vysvětlení příčiny.
### Opraveno
- Celkový stav „v pořádku“, i když ještě žádný web nebyl zkontrolován.

## [1.1.0] - 2026-12-03

### Přidáno
- Tlačítko **Stáhnout chyby (pro AI)** (`/export/chyby.md`): jeden Markdown soubor se vším, co je teď špatně – poslední
  selhaný běh každého workflow (main, otevřené PR, Dependabot, poslední vydání) s krokem a useknutým logem kolem chyby,
  stav webů, servery, nasazení s návratem, chyby z prohlížečů a nahlášené chyby. Vložit do chatu s AI.

## [1.0.1] - 2026-12-02

### Změněno
- ESLint 10 (stejně jako kdy-zapnout a fotbal-ai).

## [1.0.0] - 2026-12-02
### Přidáno
- Přehled všech projektů na jedné stránce (bez JavaScriptu, světlý i tmavý vzhled, mobil): stav webů, dostupnost
  24 h / 7 dní, běžící verze vs. poslední commit / vydání, signály serverů, GitHub Actions, PR a issues,
  návštěvnost, zpětná vazba, chyby z prohlížečů, nasazení, výpadky za 30 dní, sekce „Vyžaduje pozornost“.
- Kontroly webů každých 5 minut (Cron Trigger) s potvrzením výpadku dvěma kontrolami; incidenty.
- Rozhraní pro projekty: `/hc/<token>/<zdroj>[/fail]` (kompatibilní s healthchecks.io), `/api/udalost`,
  `/api/feedback`, `/api/chyba`, veřejný formulář `/f/<projekt>`.
- Upozornění do ntfy (výpadky, selhané CI na `main`, nasazení, nová zpětná vazba a chyby), ranní přehled.
- Přihlášení heslem (podepsaná cookie, limit pokusů), ochrana formulářů proti CSRF, CSP `default-src 'none'`.
- Standard repozitářů S2 (stejný jako fotbal-ai, akcni-kuchar, kdy-zapnout): CI, Bezpečnost, Vydání, Dependabot
  s automatickým slučováním, pre-commit, testy (celý Worker nad SQLite v paměti) a e2e přes `wrangler dev`.

# Changelog

Všechny podstatné změny projektu. Formát podle [Keep a Changelog](https://keepachangelog.com/cs/1.1.0/), verze podle
[Semantic Versioning](https://semver.org/lang/cs/): **MAJOR** = nekompatibilní změna (rozhraní pro projekty, schéma),
**MINOR** = nová funkce, **PATCH** = oprava. Kroky pro nasazení jednotlivých verzí: [`docs/POSTUP.md`](docs/POSTUP.md).

## [Nevydáno]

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

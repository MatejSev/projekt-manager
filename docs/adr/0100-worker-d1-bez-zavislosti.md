# ADR-0100: Projekt manager jako Cloudflare Worker + D1, bez závislostí a bez JavaScriptu v prohlížeči

- **Stav:** Přijato
- **Datum:** 2026-12-02

## Kontext

Projekt manager musí běžet zdarma, nezávisle na domácím serveru (jinak by neohlásil jeho výpadek), pravidelně se spouštět
a něco si pamatovat (stavy, incidenty, zpětnou vazbu). Má ho udržovat jeden člověk.

## Rozhodnutí

- **Cloudflare Worker** s Cron Triggerem (5 min) a databází **D1** – bezplatný tarif stačí s rezervou, účet už
  existuje (kdy-zapnout), nasazení po commitu přes Workers Builds. Alternativy: GitHub Actions (stojí minuty, nemá
  databázi), Uptime Kuma na serveru (spadne se serverem), placené služby.
- **Žádné běhové závislosti** – jen Web API Workeru; méně aktualizací, menší útočná plocha.
- **Stránky bez JavaScriptu** (HTML ze serveru, formuláře, meta refresh) – CSP `default-src 'none'`, nic k sestavení.
- Schéma databáze se zakládá a povyšuje samo (`MIGRACE` v `src/db.js`), takže nasazení nemá ruční krok.

## Důsledky

- Interaktivita přehledu je omezená (obnova po minutě, akce = odeslání formuláře) – pro jednoho správce stačí.
- Testy běží v Node nad `node:sqlite` (napodobení D1) a e2e přes `wrangler dev` (skutečný runtime).

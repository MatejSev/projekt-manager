# Projekt manager – předávací dokument

> Celý projekt na jednom místě: pro nového vývojáře nebo AI asistenta v novém chatu. Společná pravidla všech
> projektů: [REPO-STANDARD.md](REPO-STANDARD.md) (standard S2). Verze: 1.4.1. Instaluje se jako aplikace (PWA: `public/` = manifest, ikony, service worker).

## Co to je

Jedna stránka a jeden kanál v mobilu pro všechny projekty správce (MatejSev):

| Projekt | Web | Kde běží | Co Projekt manager kontroluje |
|---|---|---|---|
| fotbal-ai | `football-predictor.tail0bdcbc.ts.net` | domácí server (systemd), Tailscale Funnel | `/data/meta.json` (stáří predikcí: >3 h varování, >8 h „predikce neběží“ – také varování), signál `fotbal-server` (20 min), vydání vs. `/version.json` |
| akcni-kuchar | `akcni-kuchar.tail0bdcbc.ts.net` | domácí server (Docker), Tailscale Funnel | `/backend/api/status` (recepty ≥ 1000, akce, stáří akcí, solver), signál `akcni-kuchar-server` (150 min), revize vs. poslední „Nasazení“ |
| kdy-zapnout | `kdyzapnout.tachynous.workers.dev` | Cloudflare Workers | `/data/latest.json` (dnešní ceny, po 15 h i zítřejší), revize vs. `main` |

Projekt manager: `projekt-manager.tachynous.workers.dev`, repozitář `MatejSev/projekt-manager`, Cloudflare Worker `projekt-manager` + D1 `projekt-manager`.

## Jak to funguje

Podrobně v [ARCHITECTURE.md](ARCHITECTURE.md). Zkráceně: cron každých 5 min → kontroly webů (každý požadavek až 3×;
výpadek se potvrdí po 10 min, varování po 30 min; chyba Cloudflaru nebo všechny weby naráz = neověřeno) → incidenty;
do ntfy jen potvrzené výpadky a jejich konec (trvající výpadek: připomenutí po 6 h); GitHub API každých 15 min (selhané
workflow na `main` → ntfy); GoatCounter každou hodinu; 7:00 ranní přehled (v pondělí i týdenní souhrn, vynechaný se
dožene do 12:00); 3:00 úklid. Každý krok cronu běží zvlášť a výsledek běhu je vidět v sekci **Systém** a v `/health`.
Dostupnost se počítá z hodinových souhrnů (tabulka `dostupnost`), ne ze surových kontrol – kvůli limitu D1 zdarma.
**Údržba** ztlumí upozornění projektu na 1 h / 8 h / do rána. Weby posílají chyby JS a zpětnou vazbu, servery signál
a výsledky nasazení (token `INGEST_TOKEN`).

## Rozhraní pro projekty (smlouva – měnit jen kompatibilně)

| Endpoint | Kdo | Tělo / odpověď |
|---|---|---|
| `GET/POST /hc/<INGEST_TOKEN>/<zdroj>[/fail]` | servery | tělo = text (zobrazí se); `200 OK` |
| `POST /api/udalost` (Bearer token) | servery | `{projekt, druh:"nasazeni", stav:"ok"\|"chyba"\|"navrat"\|"info", verze?, revize?, zprava?}` |
| `POST /api/feedback` | server (Bearer), web (CORS), formulář | `{projekt, druh:"chyba"\|"napad"\|"pochvala"\|"jine", zprava (3–3000), email?, stranka?}`; přijme i `kind`/`message`/`page` |
| `POST /api/chyba` | prohlížeč (CORS, `text/plain` přes sendBeacon) | `{projekt, zprava, zdroj?, stranka?}` → `204` |
| `GET /f/<projekt>` | návštěvníci | záložní formulář zpětné vazby (weby používají Google Formuláře; odpovědi: odkazy `odpovedi` v `src/projekty.js`, v přehledu „Zpětná vazba z formulářů“) |
| `GET /p/<projekt>` (přihlášení) | ty | detail projektu (graf odezvy, dostupnost 30 dní, kontroly, GitHub) |
| `GET /export/chyby.md` (přihlášení) | ty | všechny aktuální chyby v Markdownu pro AI (tlačítko v přehledu) |
| `GET /version.json` (na webu projektu) | Projekt manager čte | `{"verze":"1.2.0","revize":"<sha>","sestaveno":"<ISO>"}` |
| `GET /health` | kontrola zvenku (`uptime.yml`) | `200 {ok:true, verze, cron:{pred_s, chyby}}`; `503 {ok:false, chyba}`, když cron mlčí > 20 min nebo nejde D1 |

Povolené adresy webů (CORS) = `web` a `puvody` v `src/projekty.js`.

## Nastavení (Cloudflare → projekt-manager → Variables and Secrets)

`PM_URL` (proměnná ve `wrangler.jsonc`), tajemství `PM_HESLO`, `PM_KLIC`, `INGEST_TOKEN`, `NTFY_URL`,
volitelně `NTFY_TOKEN`, `GITHUB_TOKEN`, `GOATCOUNTER` (JSON podle id projektu). Postup: [POSTUP.md](POSTUP.md).

## Vývoj a provoz

- `make dev | check | e2e | release V=…` ([DEVELOPMENT.md](DEVELOPMENT.md)); nasazení = commit do `main`.
- Upozornění a co s nimi: [RUNBOOK.md](RUNBOOK.md).
- Rozhodnutí: [ADR-0006](adr/0006-projekt-manager-monitoring-a-nasazeni.md) (proč Projekt manager), [ADR-0100](adr/0100-worker-d1-bez-zavislosti.md) (proč takhle).

## Známá omezení a nápady

- Projekt manager se hlídá jen napůl: přehled a `/health` poznají, že cron neběží, ale když spadne celý Worker,
  musí to zachytit někdo zvenku (ranní přehled = důkaz života; ruční `uptime.yml`, který čte `/health`).
- Přehled se obnovuje po minutě (bez JavaScriptu); surové kontroly 40 dní, hodinové souhrny dostupnosti 400 dní.
- Relace je vázaná na heslo: změna `PM_HESLO` odhlásí všechna zařízení.
- Nápady: odpověď na zpětnou vazbu přímo z Projekt manageru (potřebuje odesílání e-mailu), týdenní souhrn i e-mailem,
  pravidelný `uptime.yml` (např. každou hodinu – stojí minuty Actions), kontrola platnosti TLS certifikátů a
  expirace `GITHUB_TOKEN`.

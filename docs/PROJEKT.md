# Projekt manager – předávací dokument

> Celý projekt na jednom místě: pro nového vývojáře nebo AI asistenta v novém chatu. Společná pravidla všech
> projektů: [REPO-STANDARD.md](REPO-STANDARD.md) (standard S2). Verze: 1.2.0. Instaluje se jako aplikace (PWA: `public/` = manifest, ikony, service worker).

## Co to je

Jedna stránka a jeden kanál v mobilu pro všechny projekty správce (MatejSev):

| Projekt | Web | Kde běží | Co Projekt manager kontroluje |
|---|---|---|---|
| fotbal-ai | `football-predictor.tail0bdcbc.ts.net` | domácí server (systemd), Tailscale Funnel | `/data/meta.json` (stáří predikcí: >3 h varování, >8 h výpadek), signál `fotbal-server` (20 min), vydání vs. `/version.json` |
| akcni-kuchar | `akcni-kuchar.tail0bdcbc.ts.net` | domácí server (Docker), Tailscale Funnel | `/backend/api/status` (recepty ≥ 1000, akce, stáří akcí, solver), signál `akcni-kuchar-server` (150 min), revize vs. poslední „Nasazení“ |
| kdy-zapnout | `kdyzapnout.tachynous.workers.dev` | Cloudflare Workers | `/data/latest.json` (dnešní ceny, po 15 h i zítřejší), revize vs. `main` |

Projekt manager: `projekt-manager.tachynous.workers.dev`, repozitář `MatejSev/projekt-manager`, Cloudflare Worker `projekt-manager` + D1 `projekt-manager`.

## Jak to funguje

Podrobně v [ARCHITECTURE.md](ARCHITECTURE.md). Zkráceně: cron každých 5 min → kontroly webů (potvrzení výpadku
dvěma kontrolami) → incidenty a ntfy; GitHub API každých 15 min (selhané workflow na `main` → ntfy); GoatCounter
každou hodinu; 7:00 ranní přehled; 3:00 úklid. Weby posílají chyby JS a zpětnou vazbu, servery signál a výsledky
nasazení (token `INGEST_TOKEN`).

## Rozhraní pro projekty (smlouva – měnit jen kompatibilně)

| Endpoint | Kdo | Tělo / odpověď |
|---|---|---|
| `GET/POST /hc/<INGEST_TOKEN>/<zdroj>[/fail]` | servery | tělo = text (zobrazí se); `200 OK` |
| `POST /api/udalost` (Bearer token) | servery | `{projekt, druh:"nasazeni", stav:"ok"\|"chyba"\|"navrat"\|"info", verze?, revize?, zprava?}` |
| `POST /api/feedback` | server (Bearer), web (CORS), formulář | `{projekt, druh:"chyba"\|"napad"\|"pochvala"\|"jine", zprava (3–3000), email?, stranka?}`; přijme i `kind`/`message`/`page` |
| `POST /api/chyba` | prohlížeč (CORS, `text/plain` přes sendBeacon) | `{projekt, zprava, zdroj?, stranka?}` → `204` |
| `GET /f/<projekt>` | návštěvníci | formulář zpětné vazby |
| `GET /p/<projekt>` (přihlášení) | ty | detail projektu (graf odezvy, dostupnost 30 dní, kontroly, GitHub) |
| `GET /export/chyby.md` (přihlášení) | ty | všechny aktuální chyby v Markdownu pro AI (tlačítko v přehledu) |
| `GET /version.json` (na webu projektu) | Projekt manager čte | `{"verze":"1.2.0","revize":"<sha>","sestaveno":"<ISO>"}` |

Povolené adresy webů (CORS) = `web` a `puvody` v `src/projekty.js`.

## Nastavení (Cloudflare → projekt-manager → Variables and Secrets)

`PM_URL` (proměnná ve `wrangler.jsonc`), tajemství `PM_HESLO`, `PM_KLIC`, `INGEST_TOKEN`, `NTFY_URL`,
volitelně `NTFY_TOKEN`, `GITHUB_TOKEN`, `GOATCOUNTER` (JSON podle id projektu). Postup: [POSTUP.md](POSTUP.md).

## Vývoj a provoz

- `make dev | check | e2e | release V=…` ([DEVELOPMENT.md](DEVELOPMENT.md)); nasazení = commit do `main`.
- Upozornění a co s nimi: [RUNBOOK.md](RUNBOOK.md).
- Rozhodnutí: [ADR-0006](adr/0006-projekt-manager-monitoring-a-nasazeni.md) (proč Projekt manager), [ADR-0100](adr/0100-worker-d1-bez-zavislosti.md) (proč takhle).

## Známá omezení a nápady

- Projekt manager nehlídá sám sebe (ranní přehled = důkaz života; ruční `uptime.yml`).
- Přehled se obnovuje po minutě (bez JavaScriptu); historie kontrol 40 dní.
- Nápady: graf odezvy, týdenní souhrn e-mailem, odpověď na zpětnou vazbu přímo z Projekt manageru.

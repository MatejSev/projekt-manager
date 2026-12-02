# Vývoj

## Prostředí

Node 24 (`.nvmrc`; testy jdou od Node 22.5 – používají vestavěné `node:sqlite`), make, pro pre-commit a zizmor
[uv](https://docs.astral.sh/uv/).

```bash
make setup     # npm ci, Playwright chromium, pre-commit hook
make dev       # wrangler dev: http://localhost:8787, heslo „test“, token „vyvoj-token“, lokální D1 v .wrangler/
curl "localhost:8787/__scheduled?cron=*/5+*+*+*+*"     # spustit cron ručně
make check     # lint + pravidla repozitáře + testy
make e2e       # wrangler dev + Playwright (desktop/mobil, světlý/tmavý)
```

Testy (`test/test.mjs`) spouští **celý Worker** nad SQLite v paměti (`test/d1.mjs` napodobuje D1) s falešným
`fetch` – rychlé, bez sítě. Tajné hodnoty pro vývoj: `--var` v `npm run dev`, nebo soubor `.dev.vars` (v `.gitignore`).

## Přidání projektu

1. `src/projekty.js`: `id`, `nazev`, `web`, `repo`, `kontrola`, případně `server` + `signalMin`, `nasazeni`, `puvody`.
2. Kontrola dat: hodnoticí funkce v `src/kontroly.js` (+ test), záznam v `DATA`.
3. Projekt: `/version.json`, hlášení chyb (`sendBeacon` na `/api/chyba`), odkaz „Napište nám“ na `/f/<id>`,
   CSP `connect-src` s adresou Projekt manageru (vzor: kdy-zapnout `src/projekt-manager.js`).
4. Návštěvnost: do tajemství `GOATCOUNTER` přidat `"<id>": {"kod": "…", "token": "…"}`.
5. GitHub token: přidat repozitář do jeho oprávnění.

## Hlavní verze závislostí (ve všech projektech stejně)

Dependabot otevírá jen minor/patch (a zelené samo sloučí). Hlavní verze ručně, jednou za čas:

```bash
git switch -c chore/eslint-10
npm install -D eslint@10 @eslint/js@10        # (Python: uv add 'balik>=X' ; uv lock)
make check && make e2e                         # opravit, co se rozbilo
git commit -am "chore: ESLint 10" && git push -u origin HEAD   # PR → CI → sloučit
```

Když balíček potřebuje jiný (peer) balíček v nové verzi (např. `@vitejs/plugin-react` 6 potřebuje Vite 8),
aktualizuj je **spolu** v jedné větvi.

## Vydání

`make release V=1.1.0` → zkontrolovat diff → `git commit -am "release: v1.1.0"` → `git tag -a v1.1.0 -m v1.1.0` →
`git push --follow-tags`. `release.yml` spustí CI a vytvoří GitHub Release. Nasazení dělá Cloudflare po každém
commitu do `main` (verze je jen označení).

## Nastavení GitHubu (jednou)

Settings → General → Pull Requests: „Allow auto-merge“ a „Automatically delete head branches“ ·
Settings → Rules → ochrana `main` (PR + zelené CI: Lint, Testy, Přehled) · Settings → Code security:
Dependabot alerts + security updates, Private vulnerability reporting.

# Jak přispět

Tenhle návod je pro správce a každého, kdo chce přispět (i pro AI asistenta).
Struktura a pravidla jsou společná s projekty fotbal-ai, akcni-kuchar a kdy-zapnout: [docs/REPO-STANDARD.md](docs/REPO-STANDARD.md).

## Rychle

```bash
make setup            # prostředí (npm, prohlížeč, pre-commit)
make check            # lint + testy – musí projít před každým PR
make e2e              # když měníš přehled, formuláře nebo rozhraní
```

Podrobně: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Postup

1. Větev z `main`: `feat/…`, `fix/…`, `docs/…`, `chore/…`. Malé, soustředěné změny.
2. Commit podle [Conventional Commits](https://www.conventionalcommits.org/): `feat: kontrola nového projektu`.
3. Pull request podle šablony; CI (Lint, Testy, e2e, Bezpečnost) musí být zelené.
4. Uživatelsky viditelnou změnu zapiš do `CHANGELOG.md` pod `## [Nevydáno]`.
5. Po sloučení do `main` Cloudflare Projekt manager sám nasadí. Vydání verze: `make release V=X.Y.Z` → tag → GitHub Release.

## Konvence

- Komentáře, dokumentace a texty **česky**, názvy v kódu česky jako zbytek projektu (`zkontroluj`, `prechod`).
- Worker nemá žádné závislosti (jen vývojové nástroje) – hlídá `test/repo.mjs`.
- Hodnoticí logika (`kontroly.js`, `stav.js`, `souhrn.js`, `github.js`) jsou čisté funkce s testem v `test/test.mjs`.
- Všechno zvenku (zprávy, chyby, názvy z GitHubu) se do HTML vkládá přes `e()` – test to ověřuje.
- Nový projekt = položka v `src/projekty.js` (+ hodnoticí funkce v `kontroly.js`, je-li potřeba).
- Změna schématu databáze = **nová** položka v `MIGRACE` (`src/db.js`), stará se nikdy nemění.
- Nové rozhodnutí o architektuře → [docs/adr/](docs/adr/README.md).

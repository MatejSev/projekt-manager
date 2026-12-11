# Postup nasazení

Nejnovější verze nahoře. Běžné změny nasazuje Cloudflare sám po každém commitu do `main`.

## 1.4.0 – méně falešných poplachů, jednodušší přehled

`git push` a tag; Cloudflare nasadí sám (včetně nového příznaku `global_fetch_strictly_public` ve `wrangler.jsonc`).
Žádný ruční krok. Upozornění na varování od teď do mobilu nechodí – najdeš je nahoře v přehledu a v ranním přehledu.

---

## 1.3.0 – údržba, sekce Systém, odolný cron, šetrnost k D1

`git push` a tag; Cloudflare nasadí sám. Databáze se povýší sama (schéma 2: tabulka `dostupnost` se doplní ze
starých kontrol, index podle času) – žádný ruční krok.

1. Po nasazení se **jednou znovu přihlas** (relace je nově vázaná na heslo).
2. Přehled → **Systém** → **Poslat zkušební** → do mobilu má přijít „zkušební upozornění“.
3. Volitelně: `python3 scripts/healthcheck.py` (nebo Actions → Dostupnost webu) – `/health` nově hlásí i to, že cron neběží.

---

## 1.2.0 – aplikace, detail projektů, přehlednější přehled

`git push` a tag; Cloudflare nasadí sám (nově i složku `public/` s ikonami a manifestem – `assets` ve `wrangler.jsonc`).
Pak v Chrome/Edge otevři přehled → **Nainstalovat aplikaci** (mobil: menu → Nainstalovat / Přidat na plochu).

---

## 1.1.0 – Stáhnout chyby (pro AI)

`git push` a tag; Cloudflare nasadí sám. Tlačítko je v hlavičce přehledu; logy z GitHub Actions potřebují v tokenu
`GITHUB_TOKEN` oprávnění **Actions: Read-only** (už ho má, pokud jsi token dělal podle 1.0.0).

---

## 1.0.1 – ESLint 10

`git push` a tag; Cloudflare nasadí sám.

---

## 1.0.0 – první nasazení (jednou, ~20 min)

1. **Repozitář:** GitHub → New repository `projekt-manager` (soukromý stačí) → nahrát obsah zipu → push do `main`.
2. **Cloudflare:** Workers & Pages → Create → **Import a repository** → `MatejSev/projekt-manager` → název `projekt-manager` →
   Deploy. Wrangler při prvním nasazení sám založí databázi D1 `projekt-manager` a cron (každých 5 min).
   Adresa bude `https://projekt-manager.<tvůj-účet>.workers.dev`; když není `tachynous`, uprav `PM_URL` v `wrangler.jsonc`.
3. **Tajemství:** Cloudflare → projekt-manager → Settings → **Variables and Secrets** → Add (typ *Secret*):

   | Název | Hodnota |
   |---|---|
   | `PM_HESLO` | heslo do přehledu (dlouhé) |
   | `PM_KLIC` | náhodná hodnota: `openssl rand -hex 32` |
   | `INGEST_TOKEN` | náhodná hodnota: `openssl rand -hex 24` (stejnou dáš serverům) |
   | `NTFY_URL` | `https://ntfy.sh/<tajný-kanál>` (stejný kanál, který odebíráš v aplikaci ntfy) |
   | `GITHUB_TOKEN` | GitHub → Settings → Developer settings → Fine-grained tokens → Generate: repozitáře fotbal-ai, akcni-kuchar, kdy-zapnout, projekt-manager; oprávnění **Read-only**: Actions, Contents, Issues, Pull requests (Metadata se přidá samo); platnost 1 rok |
   | `GOATCOUNTER` | `{"kdy-zapnout":{"kod":"kdy-zapnout","token":"…"},"akcni-kuchar":{"kod":"akcni-kuchar","token":"…"},"fotbal-ai":{"kod":"<kód z config.ini site_counter>","token":"…"}}` – token v každém GoatCounteru: Settings → API → New API key („Read statistics“) |

4. **Ověření:** otevři adresu Projekt manageru → přihlas se → do 5 min se objeví kontroly. V ntfy přijde ráno přehled.
5. **Projekty** (podle jejich `docs/POSTUP.md`): fotbal-ai `pm_token` v `/etc/fbx/ops.ini`, akcni-kuchar
   `PM_TOKEN` v `.env`; kdy-zapnout nepotřebuje nic.

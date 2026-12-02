# Bezpečnost

## Nahlášení zranitelnosti

Bezpečnostní problém prosím **nehlaste veřejným issue**. Pošlete ho soukromě přes GitHub
(*Security → Report a vulnerability*) nebo e-mailem správci projektu. Odpovíme do 7 dnů.

## Jak je projekt chráněný

| Oblast | Opatření |
|---|---|
| **Přehled** | jen po přihlášení heslem; relace = HMAC podepsaná cookie (`HttpOnly; Secure; SameSite=Strict`, 30 dní); max. 6 pokusů za 15 min; akce jen POST se stejným `Origin` |
| **Prohlížeč** | stránky bez JavaScriptu; CSP `default-src 'none'`, `frame-ancestors 'none'`, HSTS, nosniff, Referrer-Policy `same-origin`; vše zvenku escapované |
| **Rozhraní pro weby** | `/api/chyba` a `/api/feedback` jen z povolených adres (`src/projekty.js`, CORS), limity na návštěvníka (otisk IP + datum, IP se neukládá), past na roboty |
| **Rozhraní pro servery** | `/api/udalost` a `/hc/…` jen s tokenem `INGEST_TOKEN` (porovnání v konstantním čase) |
| **Data** | zpětná vazba (e-mail jen pokud ho návštěvník vyplní, k odpovědi), chyby bez osobních údajů; staré záznamy se mažou (`uklid`) |
| **Tajné údaje** | jen v Cloudflare → Variables and Secrets; nikdy v kódu ani `wrangler.jsonc`; gitleaks v CI a pre-commit |
| **GitHub token** | fine-grained, jen čtení (Actions, Contents, Issues, Pull requests, Metadata), jen vybraná repa |

## Tajné údaje, kde jsou a jak je vyměnit

| Údaj | Kde | Při úniku |
|---|---|---|
| `PM_HESLO` | Cloudflare Secrets | nové heslo do Secrets |
| `PM_KLIC` | Cloudflare Secrets | nová náhodná hodnota → všechny relace se odhlásí |
| `INGEST_TOKEN` | Cloudflare Secrets + `/etc/fbx/ops.ini` (fotbal) + `.env` (kuchař) | nový token všude najednou |
| `NTFY_URL` | Cloudflare Secrets | nový náhodný kanál v ntfy a v Secrets |
| `GITHUB_TOKEN` | Cloudflare Secrets | GitHub → Settings → Developer settings → token zrušit, nový |
| `GOATCOUNTER` | Cloudflare Secrets | GoatCounter → Settings → API → smazat klíč, nový |

## Automatické kontroly

| Co | Kde | Kdy |
|---|---|---|
| tajné údaje v kódu a historii | gitleaks (`.gitleaks.toml`) | pre-commit, CI, týdně |
| zranitelné knihovny | npm audit (`security.yml`) | PR, týdně |
| bezpečnost workflowů | zizmor (`ci.yml`) | každý push / PR |
| pravidla repozitáře | `test/repo.mjs` | každý push / PR |
| přihlášení, CSRF, escapování, tokeny | `test/test.mjs`, `test/e2e.mjs` | každý push / PR |

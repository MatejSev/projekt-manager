# Projekt manager

Monitoring, návštěvnost, zpětná vazba a chyby **všech projektů na jednom místě** – fotbal-ai, akcni-kuchar
a kdy-zapnout. Běží zdarma na Cloudflaru (Worker + databáze D1), upozornění posílá do mobilu přes ntfy.

| Co Projekt manager dělá | Jak často |
|---|---|
| kontroluje weby zvenku: stránka, data projektu, běžící verze (`/version.json`) | každých 5 min |
| hlídá servery (signál „žiju“ z fotbal-ai a akcni-kuchar) a nasazení (výsledek, automatický návrat) | průběžně |
| GitHub: selhané Actions na `main`, otevřené PR (Dependabot), issues, vydání | každých 15 min |
| návštěvnost z GoatCounteru (24 h / 7 dní) | každou hodinu |
| zpětná vazba z webů (formulář `/f/<projekt>`) a chyby JavaScriptu z prohlížečů | hned → ntfy |
| ranní přehled do mobilu (v pondělí i týdenní souhrn) | 7:00 |
| údržba: ztlumení upozornění projektu na 1 h / 8 h / do rána | na tlačítko |
| **Stáhnout chyby (pro AI)** – vše, co je špatně, i s logy z GitHub Actions, v jednom `.md` | na tlačítko |

Do mobilu chodí jen výpadky, které trvají **aspoň 10 minut** (každá kontrola navíc zkouší web až 3×), a jejich konec;
trvá-li výpadek, připomene se každých 6 h. Varování (stará data apod.) jsou jen v přehledu a v ranním přehledu. Stav Projekt manageru samotného ukazuje sekce **Systém** a `/health`. Přehled: `https://projekt-manager.tachynous.workers.dev` (přihlášení heslem).

## Aplikace v počítači a v mobilu

Projekt manager jde nainstalovat jako aplikace (vlastní okno, ikona na ploše / v nabídce Start, bez lišty prohlížeče):
- **Windows / Mac / Linux** (Chrome, Edge): otevři přehled → tlačítko **Nainstalovat aplikaci** v hlavičce (nebo ikona ⊕
  v adresním řádku).
- **Android** (Chrome): menu ⋮ → **Nainstalovat aplikaci**. **iPhone** (Safari): Sdílet → **Přidat na plochu**.

Upozornění dál chodí do aplikace ntfy.

## Rychlý start

```bash
make setup     # npm ci, prohlížeč pro e2e, pre-commit
make dev       # http://localhost:8787 (heslo „test“, lokální databáze)
make check     # lint + testy (to samé, co CI)
make e2e       # celý Projekt manager v prohlížeči přes wrangler dev
```

Nasazení: Cloudflare nasadí sám po každém commitu do `main`. Poprvé: [docs/POSTUP.md](docs/POSTUP.md).

## Dokumentace

[docs/README.md](docs/README.md) – architektura, provoz, vývoj, předávací dokument. Společný standard všech
projektů: [docs/REPO-STANDARD.md](docs/REPO-STANDARD.md).

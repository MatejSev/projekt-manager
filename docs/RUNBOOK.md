# Provoz Projekt manageru – co dělat, když…

Všechna upozornění chodí do aplikace **ntfy** (jeden kanál pro všechny projekty). Kliknutím se otevře přehled
nebo místo problému.

| Upozornění | Co to znamená | Co udělat |
|---|---|---|
| 🔴 *Projekt: web je nedostupný / problém s daty* | web nebo hlavní data aspoň 10 min nefungují (každá kontrola zkouší 3×) | otevři přehled → detail kontroly; fotbal/kuchař: `ssh` na server → RUNBOOK projektu; kdy-zapnout: Cloudflare → Workers → kdyzapnout → Logs |
| (do mobilu nechodí) varování | web běží, ale něco nesedí (stará data, chybí zítřejší ceny, pomalý) – v přehledu a ranním přehledu | podle textu; často se vyřeší samo |
| ✅ *Projekt: zase funguje* | výpadek skončil (2 dobré kontroly po sobě) | nic |
| ✅ *zase v pořádku* | problém skončil (doba trvání ve zprávě) | nic |
| 🔴 *server mlčí* | server neposlal signál déle než limit (fotbal 20 min, kuchař 150 min) | proud / internet / zamrzlý server; `ssh`, `systemctl --failed`, `docker ps` |
| ❌ *„workflow“ selhal na main* | GitHub Actions na hlavní větvi selhal | klikni → otevře se běh → červený krok → log. Běh bez logu a bez kroků = **došly minuty Actions** (Settings → Billing) |
| 🔴 / ↩️ *nasazení selhalo / vráceno* | nová verze neprošla ověřením, server se vrátil na předchozí | detail ve zprávě a v sekci Nasazení; opravit v kódu → nový commit / vydání |
| 💬 *zpětná vazba* | nová zpráva z webu | přehled → Zpětná vazba → odpovědět e-mailem (je-li) → „Vyřízeno“ |
| 🐞 *nová chyba v prohlížeči* | JavaScript na webu spadl návštěvníkovi | přehled → Chyby → zpráva + soubor:řádek; po opravě „Vyřešeno“ (vrátí-li se, přijde znovu) |
| 🔴 *stále nefunguje* | připomenutí každých 6 h, dokud výpadek trvá | jako výpadek; plánovaná odstávka → **Údržba** |
| 🔧 *údržba skončila* | ztlumení vypršelo; „ale není v pořádku“ = projekt pořád nejede | jako výpadek, nebo prodloužit údržbu |
| ☀️ *ranní přehled* (7:00) | souhrn: dostupnost, návštěvnost, co čeká; vynechaný se dožene do 12:00 | **když nepřijde ani do 12:00, nefunguje Projekt manager** → níže |
| 📊 *uplynulý týden* (pondělí ráno) | dostupnost, výpadky, nasazení, návštěvnost a zprávy za 7 dní | nic, přehled |

## Plánovaná odstávka (údržba)

Restart serveru, migrace, větší nasazení: karta projektu → **Údržba (ztlumit upozornění)…** → 1 h / 8 h / do zítřka
7:00 → Ztlumit (všechny projekty najednou: sekce **Systém**). Kontroly běží a výpadky se zapisují, jen nechodí
upozornění na web, server a nasazení; zpětná vazba a chyby z prohlížečů chodí dál. Hotovo dřív → **Ukončit údržbu**.

## Oprava chyb s AI

V přehledu **Stáhnout chyby (pro AI)** → soubor `chyby-RRRR-MM-DD.md` vlož do chatu (ideálně v Projektu „ap“, kde
jsou md soubory se standardem). Obsahuje odkazy na běhy, selhaný krok a výřez logu kolem chyby. Zastaralá selhání
(po nich přišel zelený běh, zavřené PR, starší vydání) se do souboru nedávají.

## Projekt manager nefunguje

1. `https://projekt-manager.tachynous.workers.dev/health` → má vrátit `{"ok":true,…}`. HTTP 503 s „cron naposledy…“ =
   Worker odpovídá, ale cron neběží (Cloudflare → projekt-manager → Settings → Trigger Events); „databáze: …“ = D1
   (limit zdarma vyčerpaný? Cloudflare → D1 → projekt-manager → Metrics). Přehled to ukáže i červeným pruhem nahoře.
2. Cloudflare → Workers & Pages → **projekt-manager** → Deployments (poslední nasazení prošlo?) a **Logs** (chyby Workeru,
   i z cronu: „Projekt manager cron: …“).
3. Selhalo nasazení → Deployments → u předchozího nasazení *Rollback*. Pak opravit kód.
4. Ruční kontrola z GitHubu: Actions → **Dostupnost webu** → Run workflow.

## Časté situace

- **Návštěvnost ukazuje „–“:** najeď myší na pomlčku (důvod), zkontroluj tajemství `GOATCOUNTER` (JSON) a token.
- **GitHub sekce prázdná / „nedostupný“:** token vypršel nebo nemá přístup k repu → nový fine-grained token
  (README → POSTUP) a do Secrets `GITHUB_TOKEN`.
- **„zaostává“ u nasazení:** web běží starší revizi než `main` déle než 90 min. kdy-zapnout: Cloudflare →
  kdyzapnout → Deployments (build selhal?). Kuchař: Actions → Nasazení prošlo? Server: `deploy/job.sh update`.
  Fotbal: `sudo fbx verze`, `sudo fbx autonasazeni zapni`.
- **Sekce Systém hlásí „ntfy selhalo“:** zkontroluj `NTFY_URL` (kanál v adrese), u vlastního serveru i `NTFY_TOKEN`;
  „Poslat zkušební“ ukáže, jestli už to jde. ntfy.sh vrací 429 při moc zprávách z jedné adresy.
- **Moc chyb z prohlížeče najednou:** do mobilu jich přijde nejvýš 5 za hodinu na projekt, všechny jsou v přehledu;
  po opravě **Vyřešit vše**.
- **Moc upozornění na jedno:** výpadek se hlásí jednou při začátku a jednou při konci; varování do mobilu nechodí.
- **Upozornění na výpadek, ale web jede:** detail projektu → Podrobnosti → Posledních 50 kontrol ukáže přesnou chybu.
  `chyba Cloudflaru` = problém Projekt manageru (počítá se jako neověřeno); `vypršel čas` u fotbal-ai / akcni-kuchar =
  Tailscale Funnel na domácím serveru odpovídá pomalu (zkontroluj `tailscale status` na serveru).
- **Zapomenuté heslo:** Cloudflare → projekt-manager → Settings → Variables and Secrets → `PM_HESLO` → nová hodnota.

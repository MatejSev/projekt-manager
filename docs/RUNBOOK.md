# Provoz Projekt manageru – co dělat, když…

Všechna upozornění chodí do aplikace **ntfy** (jeden kanál pro všechny projekty). Kliknutím se otevře přehled
nebo místo problému.

| Upozornění | Co to znamená | Co udělat |
|---|---|---|
| 🔴 *Projekt: výpadek* | web 10 min nefunguje nebo nemá hlavní data | otevři přehled → detail kontroly; fotbal/kuchař: `ssh` na server → RUNBOOK projektu; kdy-zapnout: Cloudflare → Workers → kdyzapnout → Logs |
| 🟠 *Projekt: varování* | web běží, ale něco nesedí (stará data, chybí zítřejší ceny, pomalý) | podle textu; často se vyřeší samo při dalším běhu sběru dat |
| ✅ *zase v pořádku* | problém skončil (doba trvání ve zprávě) | nic |
| 🔴 *server mlčí* | server neposlal signál déle než limit (fotbal 20 min, kuchař 150 min) | proud / internet / zamrzlý server; `ssh`, `systemctl --failed`, `docker ps` |
| ❌ *„workflow“ selhal na main* | GitHub Actions na hlavní větvi selhal | klikni → otevře se běh → červený krok → log. Běh bez logu a bez kroků = **došly minuty Actions** (Settings → Billing) |
| 🔴 / ↩️ *nasazení selhalo / vráceno* | nová verze neprošla ověřením, server se vrátil na předchozí | detail ve zprávě a v sekci Nasazení; opravit v kódu → nový commit / vydání |
| 💬 *zpětná vazba* | nová zpráva z webu | přehled → Zpětná vazba → odpovědět e-mailem (je-li) → „Vyřízeno“ |
| 🐞 *nová chyba v prohlížeči* | JavaScript na webu spadl návštěvníkovi | přehled → Chyby → zpráva + soubor:řádek; po opravě „Vyřešeno“ (vrátí-li se, přijde znovu) |
| ☀️ *ranní přehled* (7:00) | souhrn: dostupnost, návštěvnost, co čeká | **když nepřijde, nefunguje Projekt manager** → níže |

## Oprava chyb s AI

V přehledu **Stáhnout chyby (pro AI)** → soubor `chyby-RRRR-MM-DD.md` vlož do chatu (ideálně v Projektu „ap“, kde
jsou md soubory se standardem). Obsahuje odkazy na běhy, selhaný krok a výřez logu kolem chyby. Zastaralá selhání
(po nich přišel zelený běh, zavřené PR, starší vydání) se do souboru nedávají.

## Projekt manager nefunguje

1. `https://projekt-manager.tachynous.workers.dev/health` → má vrátit `{"ok":true,…}`.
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
- **Moc upozornění na jedno:** výpadek se hlásí jednou při začátku a jednou při konci; trvalá varování jsou v sekci
  „Vyžaduje pozornost“, ne v mobilu.
- **Zapomenuté heslo:** Cloudflare → projekt-manager → Settings → Variables and Secrets → `PM_HESLO` → nová hodnota.

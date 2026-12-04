// ───────────────────────────────────────────────────────────────
// html.js — stránky Projekt manageru (HTML ze serveru, grafy v SVG)
//
// Funguje i bez JavaScriptu: přehled se obnovuje meta refreshem, akce
// (vyřízeno, vyřešeno i hromadně, údržba, zkontrolovat teď, zkušební
// upozornění) jsou obyčejné POST formuláře.
// /app.js jen přidá instalaci jako aplikace a chytřejší obnovování.
// Všechno, co přichází zvenku, prochází funkcí e() (escapování HTML).
// ───────────────────────────────────────────────────────────────
import { kdy, pred } from './cas.js';
import { DRUHY } from './api.js';

export const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CSS = `
:root{color-scheme:light dark;--bg:#f4f6f9;--karta:#fff;--text:#18202e;--slabe:#5b6475;--okraj:#e2e6ec;
--ok:#14804a;--var:#a15c07;--vyp:#c62828;--modra:#2457c5;--okbg:#e7f6ee;--varbg:#fdf3e1;--vypbg:#fdeaea;--stin:0 1px 2px rgba(16,24,40,.06)}
@media (prefers-color-scheme:dark){:root{--bg:#0e121a;--karta:#171d28;--text:#e7ebf2;--slabe:#9aa4b5;--okraj:#283142;
--ok:#4cc38a;--var:#f0b45a;--vyp:#ff7a7a;--modra:#7aa2ff;--okbg:#12291f;--varbg:#2e2412;--vypbg:#331a1c;--stin:none}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:64px}
body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
a{color:var(--modra)}main{max-width:1200px;margin:0 auto;padding:16px 16px 48px}
header.lista{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:10px}
.znacka{display:flex;gap:10px;align-items:center}.znacka img{width:36px;height:36px;border-radius:9px}
h1{font-size:22px;margin:0}h2{font-size:17px;margin:28px 0 10px;display:flex;gap:8px;align-items:center}h3{font-size:16px;margin:0}
.slabe{color:var(--slabe)}.mala{font-size:13px}
nav.menu{position:sticky;top:0;z-index:5;display:flex;gap:4px;overflow-x:auto;background:var(--bg);padding:8px 0;margin:0 0 6px;border-bottom:1px solid var(--okraj);scrollbar-width:none}
nav.menu a{white-space:nowrap;text-decoration:none;color:var(--text);padding:5px 10px;border-radius:8px;font-size:14px}
nav.menu a:hover{background:var(--karta)}.pocet{display:inline-block;min-width:18px;padding:0 6px;border-radius:999px;background:var(--vypbg);color:var(--vyp);font-size:12px;font-weight:700;text-align:center;margin-left:4px}
.kpi{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin:14px 0}
.kpi a{text-decoration:none;color:inherit}.kpi .karta{padding:12px 14px}.kpi b{display:block;font-size:24px;line-height:1.2}.kpi span{font-size:13px;color:var(--slabe)}
.kpi .spatne b{color:var(--vyp)}.kpi .dobre b{color:var(--ok)}
.mrizka{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(330px,1fr))}
.karta{background:var(--karta);border:1px solid var(--okraj);border-radius:12px;padding:14px;box-shadow:var(--stin)}
.karta.vypadek{border-color:var(--vyp)}.karta.varovani{border-color:var(--var)}
.radek{display:flex;justify-content:space-between;gap:10px;padding:3px 0}
.stitek{display:inline-block;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600;white-space:nowrap;text-decoration:none}
.ok{background:var(--okbg);color:var(--ok)}.varovani{background:var(--varbg);color:var(--var)}.vypadek,.chyba{background:var(--vypbg);color:var(--vyp)}
.bezi,.zruseno,.nevi{background:var(--okraj);color:var(--slabe)}
.karta.ok,.karta.nevi,.karta.bezi,.karta.chyba,.karta.vypadek,.karta.varovani{background:var(--karta);color:var(--text)}
ul.seznam{list-style:none;margin:0;padding:0}ul.seznam li{padding:9px 0;border-top:1px solid var(--okraj)}ul.seznam li:first-child{border-top:0}
.akce{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
button,.tlacitko{font:inherit;border:1px solid var(--okraj);background:var(--karta);color:var(--text);border-radius:8px;padding:6px 12px;cursor:pointer;text-decoration:none;display:inline-block}
button.hlavni,a.tlacitko.hlavni{background:#2457c5;border-color:#2457c5;color:#fff}
form.inline{display:inline}
.pozornost li{display:flex;gap:10px;align-items:baseline}
textarea,input[type=text],input[type=email],input[type=password]{width:100%;font:inherit;padding:9px;border:1px solid var(--okraj);border-radius:8px;background:var(--karta);color:var(--text)}
label{display:block;margin:12px 0 4px;font-weight:600}
fieldset{border:0;padding:0;margin:0}.volby label{display:inline-flex;gap:6px;margin-right:14px;font-weight:400}
.past{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
pre{white-space:pre-wrap;word-break:break-word;margin:6px 0 0;font-size:13px}
.uzky{max-width:560px}.graf{width:100%;height:auto;display:block;margin:8px 0 2px}
.graf .cara{fill:none;stroke:var(--modra);stroke-width:1.5}.graf .plocha{fill:var(--modra);opacity:.08}.graf .osa{stroke:var(--okraj)}
.graf .t-vypadek{fill:var(--vyp)}.graf .t-varovani{fill:var(--var)}.graf text{fill:var(--slabe);font-size:10px}
.dny{display:flex;gap:2px;margin:6px 0}.dny i{flex:1;height:22px;border-radius:2px;background:var(--okraj)}
.dny i.ok{background:var(--ok)}.dny i.varovani{background:var(--var)}.dny i.vypadek{background:var(--vyp)}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:6px 8px;border-top:1px solid var(--okraj);vertical-align:top}th{color:var(--slabe);font-weight:600;font-size:13px}
.tabulka{overflow-x:auto}
.banner{background:var(--vypbg);color:var(--vyp);border:1px solid var(--vyp);border-radius:10px;padding:10px 14px;margin:0 0 12px;font-weight:600}
.zprava-ok{background:var(--okbg);color:var(--ok);border-radius:10px;padding:8px 12px;margin:0 0 12px}
.udrzba{background:var(--okraj);color:var(--slabe)}select{font:inherit;border:1px solid var(--okraj);background:var(--karta);color:var(--text);border-radius:8px;padding:5px 6px}
details.ovladani summary{cursor:pointer;color:var(--slabe);font-size:13px;margin-top:8px}details.ovladani form{margin-top:6px}
dl.system{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:0;font-size:14px}dl.system dt{color:var(--slabe)}dl.system dd{margin:0}
[hidden]{display:none!important}
@media (max-width:600px){main{padding:10px 10px 40px}h1{font-size:19px}.mrizka{grid-template-columns:1fr}.kpi{grid-template-columns:repeat(3,1fr);gap:6px}.kpi .karta{padding:8px 10px}.kpi b{font-size:19px}.kpi span{font-size:11.5px;line-height:1.25;display:block}}`;

export function stranka(titulek, telo, { obnovit = false } = {}) {
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${e(titulek)}</title><meta name="robots" content="noindex"><meta name="theme-color" content="#2457c5">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/favicon.png" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Projekty">${obnovit ? '<meta http-equiv="refresh" content="60">' : ''}
<style>${CSS}</style><script src="/app.js" defer></script></head><body><main>${telo}</main></body></html>`;
}

const STAV_TEXT = { ok: 'v pořádku', varovani: 'varování', vypadek: 'výpadek', bezi: 'běží', chyba: 'selhalo', zruseno: 'zrušeno', nevi: 'neznámý' };
const stitek = (stav, text = STAV_TEXT[stav] || stav) => `<span class="stitek ${e(stav)}">${e(text)}</span>`;
const odkaz = (href, text) => (href ? `<a href="${e(href)}" rel="noopener">${e(text)}</a>` : '');
const procenta = (x) => (x == null ? '–' : `${(Math.floor(x * 1000) / 10).toLocaleString('cs-CZ')} %`);
const pocet = (n) => (n ? `<span class="pocet">${n}</span>` : '');
const casHodin = (ts) => kdy(ts).split(' ').pop();

/** Tlačítko jako POST formulář (bez JavaScriptu); skryta = další pole formuláře. */
const akce = (cesta, text, skryta = {}) => `<form class="inline" method="post" action="${e(cesta)}">${Object.entries(skryta)
  .map(([k, v]) => `<input type="hidden" name="${e(k)}" value="${e(v)}">`).join('')}<button type="submit">${e(text)}</button></form>`;

/** Ovládání údržby (ztlumení upozornění) projektu nebo všech projektů. */
function ovladaniUdrzby(id, udrzba, zpetNa) {
  if (udrzba) return akce('/udrzba', 'Ukončit údržbu', { projekt: id, minut: '0', zpet: zpetNa });
  return `<details class="ovladani"><summary>Údržba (ztlumit upozornění)…</summary><form method="post" action="/udrzba" class="akce mala">
<input type="hidden" name="projekt" value="${e(id)}"><input type="hidden" name="zpet" value="${e(zpetNa)}">
<select name="minut" aria-label="Jak dlouho"><option value="60">1 hodinu</option><option value="480">8 hodin</option><option value="rano">do zítřka 7:00</option></select>
<button type="submit">Ztlumit</button><span class="slabe">kontroly a záznamy běží dál, jen nechodí upozornění</span></form></details>`;
}

export function prihlaseni(chyba = '') {
  return stranka('Projekt manager – přihlášení', `<div class="uzky"><div class="znacka"><img src="/ikona-192.png" alt=""><h1>Projekt manager</h1></div>
<p class="slabe">Monitoring, nasazení, GitHub, návštěvnost, zpětná vazba a chyby všech projektů.</p>
<form method="post" action="/prihlaseni" class="karta"><label for="heslo">Heslo</label>
<input id="heslo" name="heslo" type="password" autocomplete="current-password" required autofocus>
${chyba ? `<p class="stitek vypadek">${e(chyba)}</p>` : ''}<p><button class="hlavni" type="submit">Přihlásit</button></p></form></div>`);
}

/** Veřejný formulář zpětné vazby: /f/<projekt> (odkazují na něj weby projektů). */
export function formular(p, { diky = false, chyba = '', stranka: odkud = '' } = {}) {
  if (diky) {
    return stranka(`Děkujeme – ${p.nazev}`, `<div class="uzky"><h1>Děkujeme!</h1><p>Zprávu jsme dostali a přečteme ji.</p>
<p><a class="tlacitko" href="${e(p.web)}/">Zpět na ${e(p.nazev)}</a></p></div>`);
  }
  const volby = Object.entries(DRUHY).map(([k, v], i) => `<label><input type="radio" name="druh" value="${k}"${i === 1 ? ' checked' : ''}> ${v}</label>`).join('');
  return stranka(`Napište nám – ${p.nazev}`, `<div class="uzky"><h1>Napište nám</h1>
<p class="slabe">${e(p.nazev)} – chyba, nápad nebo pochvala. Odpovíme, když necháte e-mail.</p>
<form method="post" action="/api/feedback" class="karta">
<input type="hidden" name="projekt" value="${e(p.id)}"><input type="hidden" name="stranka" value="${e(odkud)}">
<fieldset class="volby"><legend class="slabe mala">O co jde</legend>${volby}</fieldset>
<label for="zprava">Zpráva</label><textarea id="zprava" name="zprava" rows="6" minlength="3" maxlength="3000" required></textarea>
<label for="email">E-mail (nepovinné)</label><input id="email" name="email" type="email" maxlength="200" autocomplete="email">
<div class="past" aria-hidden="true"><label for="web">Nevyplňujte</label><input id="web" name="web" type="text" tabindex="-1" autocomplete="off"></div>
${chyba ? `<p class="stitek vypadek">${e(chyba)}</p>` : ''}
<p class="akce"><button class="hlavni" type="submit">Odeslat</button><a href="${e(p.web)}/">Zpět na web</a></p>
<p class="slabe mala">E-mail použijeme jen k odpovědi. Neukládáme IP adresu.</p></form></div>`);
}

/** Graf odezvy za 24 h (SVG): čára = ms, tečky = výpadek / varování. body: [[ts, ms, stav], …] */
export function grafOdezvy(body, nyni, { sirka = 320, vyska = 56 } = {}) {
  if (!body?.length) return '<p class="slabe mala">graf odezvy se doplní po prvních kontrolách</p>';
  const od = nyni - 86400;
  const ms = body.map((b) => b[1]).filter((x) => x > 0).sort((a, b) => a - b);
  const strop = Math.max(200, (ms[Math.floor(ms.length * 0.95)] || ms[ms.length - 1] || 1000) * 1.2);
  const x = (ts) => ((ts - od) / 86400) * sirka;
  const y = (v) => vyska - 15 - (Math.min(v, strop) / strop) * (vyska - 19);
  const bod = body.map((b) => `${x(b[0]).toFixed(1)},${y(b[1]).toFixed(1)}`);
  const tecky = body.filter((b) => b[2] !== 'ok').map((b) => `<circle class="t-${e(b[2])}" cx="${x(b[0]).toFixed(1)}" cy="${y(b[1]).toFixed(1)}" r="2.5"/>`).join('');
  const prumer = Math.round(ms.reduce((s, v) => s + v, 0) / (ms.length || 1));
  return `<svg class="graf" viewBox="0 0 ${sirka} ${vyska}" role="img" aria-label="Odezva za 24 hodin, průměr ${prumer} ms">
<line class="osa" x1="0" y1="${vyska - 15}" x2="${sirka}" y2="${vyska - 15}"/>
<polygon class="plocha" points="${x(body[0][0]).toFixed(1)},${vyska - 15} ${bod.join(" ")} ${x(body[body.length - 1][0]).toFixed(1)},${vyska - 15}"/>
<polyline class="cara" points="${bod.join(' ')}"/>${tecky}
<text x="0" y="${vyska - 3}">před 24 h</text><text x="${sirka}" y="${vyska - 3}" text-anchor="end">teď · průměr ${prumer} ms</text></svg>`;
}

/** Dostupnost po dnech (30 dní): [{den, dostupnost}] → proužek čtverečků. */
export function dnyDostupnosti(dny) {
  if (!dny?.length) return '';
  return `<div class="dny" role="img" aria-label="Dostupnost po dnech">${dny.map((d) => {
    const s = d.dostupnost >= 0.999 ? 'ok' : d.dostupnost >= 0.95 ? 'varovani' : 'vypadek';
    return `<i class="${s}" title="${e(d.den)}: ${procenta(d.dostupnost)}"></i>`;
  }).join('')}</div>`;
}

function kartaProjektu(p, d, nyni) {
  const k = d.kontrola;
  const gh = d.github;
  const wf = (gh?.workflowy || []).map((w) => `<a href="${e(w.odkaz)}" class="stitek ${e(w.stav)}" title="${e(STAV_TEXT[w.stav])} ${e(kdy(w.kdy))}">${e(w.jmeno)}</a>`).join(' ');
  const verze = k?.verze ? `${e(k.verze.verze || '?')}${k.verze.revize ? ` <span class="slabe">(${e(String(k.verze.revize).slice(0, 7))})</span>` : ''}` : '<span class="slabe">neznámá</span>';
  const n = d.navstevy;
  const odKdy = d.stav !== 'ok' && d.stav !== 'nevi' && d.od ? ` <span class="slabe mala" title="potvrzeno ${e(pred(d.od, nyni))}">od ${e(nyni - d.od < 20 * 3600 ? casHodin(d.od) : kdy(d.od))}</span>` : '';
  return `<article class="karta ${e(d.stav)}" id="p-${e(p.id)}"><div class="radek"><h3><a href="/p/${e(p.id)}">${e(p.nazev)}</a></h3><span>${d.udrzba ? `${stitek('udrzba', `🔧 do ${casHodin(d.udrzba.do)}`)} ` : ''}${k && k.stav !== d.stav ? `${stitek(k.stav, 'ověřuje se')} ` : ''}${stitek(d.stav)}${odKdy}</span></div>
${k ? `<p class="mala" style="margin:4px 0">${e((k.detail || []).join(' · '))}</p>` : '<p class="slabe mala">zatím nezkontrolováno</p>'}
${grafOdezvy(d.odezvy, nyni)}
<div class="radek mala"><span class="slabe">dostupnost 24 h / 7 dní</span><span>${procenta(d.dostupnost24)} / ${procenta(d.dostupnost7)}</span></div>
<div class="radek mala"><span class="slabe">běžící verze</span><span>${verze}</span></div>
${d.nasazeni ? `<div class="radek mala"><span class="slabe">nasazení</span><span>${stitek(d.nasazeni.stav, d.nasazeni.text)}</span></div>` : ''}
${d.server ? `<div class="radek mala"><span class="slabe">server</span><span>${stitek(d.server.stav, d.server.text)}</span></div>` : ''}
<div class="radek mala"><span class="slabe">návštěvníci 24 h / 7 dní</span><span>${n && !n.chyba ? `${n.den} / ${n.tyden}` : `<span class="slabe" title="${e(n?.chyba || 'GoatCounter není nastavený')}">–</span>`}</span></div>
<div class="radek mala"><span class="slabe">feedback / chyby</span><span>${d.feedback ? `<a href="#feedback">${d.feedback} nových</a>` : '0'} · ${d.chyby ? `<a href="#chyby">${d.chyby} otevřených</a>` : '0'}</span></div>
${wf ? `<div class="mala" style="margin-top:6px">${wf}</div>` : ''}
<p class="akce mala" style="margin:10px 0 0"><a class="tlacitko" href="/p/${e(p.id)}">Detail</a> ${odkaz(p.web, 'web')} ${odkaz(`https://github.com/${p.repo}`, 'GitHub')} ${odkaz(`https://github.com/${p.repo}/actions`, 'Actions')} ${n?.kod ? odkaz(`https://${n.kod}.goatcounter.com`, 'GoatCounter') : ''}</p>
${ovladaniUdrzby(p.id, d.udrzba, '/')}</article>`;
}

function hlavicka(nejhorsi, data, nyni, zpet = false) {
  const beh = data.system?.beh;
  const banner = beh && !beh.ok ? `<div class="banner" role="alert">⚠️ Projekt manager: ${e(beh.text)} – stav níže může být zastaralý a upozornění nechodí.</div>` : '';
  return `${banner}<header class="lista"><div class="znacka"><img src="/ikona-192.png" alt=""><div><h1>${zpet ? '<a href="/" style="text-decoration:none">Projekt manager</a>' : 'Projekt manager'} ${stitek(nejhorsi)}</h1>
<span class="slabe mala">obnovuje se každou minutu · poslední kontrola ${e(pred(data.posledniKontrola, nyni))}</span></div></div>
<div class="akce"><a class="tlacitko hlavni" href="/export/chyby.md" download title="Všechny chyby (GitHub Actions s logy, weby, servery, nasazení, prohlížeče) v jednom souboru – vlož ho do chatu s AI">Stáhnout chyby (pro AI)</a>
<button type="button" id="instalovat" hidden>Nainstalovat aplikaci</button>
${akce('/zkontrolovat', 'Zkontrolovat teď', { zpet: zpet ? `/p/${data.p?.id || ''}` : '/' })}
<form class="inline" method="post" action="/odhlaseni"><button type="submit">Odhlásit</button></form></div></header>`;
}

const nejhorsiStav = (stavy) => (stavy.includes('vypadek') ? 'vypadek' : stavy.includes('varovani') ? 'varovani' : stavy.includes('nevi') ? 'nevi' : 'ok');

function seznamGithub(github, nyni) {
  if (!github?.repozitare?.length) return '<p class="slabe">GitHub není propojený (tajemství GITHUB_TOKEN).</p>';
  return `<div class="mrizka">${github.repozitare.map((r) => {
    if (r.chybi) return `<div class="karta"><h3>${odkaz(`https://github.com/${r.repo}`, r.repo)}</h3><p class="slabe mala">repozitář nedostupný (token nemá přístup?)</p></div>`;
    const selhane = r.selhane || [];
    const prs = r.pullRequesty || [];
    return `<div class="karta ${selhane.length ? 'vypadek' : ''}"><div class="radek"><h3>${odkaz(`https://github.com/${r.repo}`, r.repo)}</h3>
<span class="slabe mala">${r.commit ? `main <code>${e(r.commit.sha)}</code> · ${e(pred(r.commit.kdy, nyni))}` : ''}</span></div>
${r.commit?.zprava ? `<p class="slabe mala" style="margin:2px 0 6px">${e(r.commit.zprava)}</p>` : ''}
<p class="mala">${(r.workflowy || []).map((w) => `<a class="stitek ${e(w.stav)}" href="${e(w.odkaz)}" title="${e(kdy(w.kdy))}">${e(w.jmeno)}</a>`).join(' ') || '<span class="slabe">žádné běhy</span>'}</p>
${selhane.length ? `<p class="mala"><strong>Teď červené (${selhane.length})</strong>${selhane.map((w) => `<br>${stitek('chyba', w.vysledek === 'startup_failure' ? 'nespustil se' : 'selhal')} ${odkaz(w.odkaz, `${w.jmeno}${w.pr ? ` · PR #${w.pr}` : w.udalost === 'dynamic' ? ' · Dependabot' : ` · ${w.vetev}`}`)}`).join('')}</p>` : ''}
<p class="mala"><strong>Pull requesty (${prs.length})</strong>${prs.slice(0, 8).map((p) => `<br>${stitek(p.ci === 'chyba' ? 'chyba' : p.ci, p.ci === 'ok' ? 'CI ✓' : p.ci === 'chyba' ? 'CI ✗' : p.ci === 'bezi' ? 'CI…' : 'CI ?')} ${odkaz(p.odkaz, `#${p.cislo} ${p.nazev}`)}`).join('')}</p>
<p class="mala"><strong>Issues (${(r.issues || []).length})</strong>${(r.issues || []).slice(0, 6).map((i) => `<br>${odkaz(i.odkaz, `#${i.cislo} ${i.nazev}`)}`).join('')}</p>
${r.vydani ? `<p class="slabe mala">vydání ${odkaz(r.vydani.odkaz, r.vydani.tag)} · ${e(kdy(r.vydani.kdy))}</p>` : ''}</div>`;
  }).join('')}</div>
<p class="slabe mala">GitHub aktualizováno ${e(pred(github.ts, nyni))}${github.chyba ? ` · chyba: ${e(github.chyba)}` : ''}</p>`;
}

const hromadne = (cesta, text, n, projektId, zpetNa) => (n > 1 ? `<p class="akce mala" style="margin:0 0 6px">${akce(cesta, `${text} (${n})`, { ...(projektId ? { projekt: projektId } : {}), zpet: zpetNa })}</p>` : '');

const seznamFeedback = (feedback, { projektId = '', zpetNa = '/' } = {}) => (feedback.length ? `${hromadne('/feedback/vse/vyrizeno', 'Vyřídit vše', feedback.filter((f) => !f.vyrizeno).length, projektId, zpetNa)}<ul class="seznam">${feedback.map((f) => `<li><div class="radek"><span>${stitek(f.vyrizeno ? 'nevi' : f.druh === 'chyba' ? 'chyba' : 'ok', DRUHY[f.druh] || f.druh)} <strong>${e(f.projekt)}</strong> <span class="slabe mala">${e(kdy(f.ts))}${f.stranka ? ` · ${e(f.stranka)}` : ''}</span></span>
${f.vyrizeno ? '<span class="slabe mala">vyřízeno</span>' : akce(`/feedback/${f.id}/vyrizeno`, 'Vyřízeno', { zpet: zpetNa })}</div>
<pre>${e(f.zprava)}</pre>${f.email ? `<p class="mala">${odkaz(`mailto:${f.email}`, f.email)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="slabe">Zatím žádná zpětná vazba.</p>');

const seznamChyb = (chyby, nyni, { projektId = '', zpetNa = '/' } = {}) => (chyby.length ? `${hromadne('/chyby/vse/vyreseno', 'Vyřešit vše', chyby.length, projektId, zpetNa)}<ul class="seznam">${chyby.map((c) => `<li><div class="radek"><span><strong>${e(c.projekt)}</strong> <span class="stitek chyba">${c.pocet}×</span> <span class="slabe mala">poprvé ${e(kdy(c.prvni))}, naposledy ${e(pred(c.posledni, nyni))}</span></span>
${akce(`/chyby/${c.id}/vyreseno`, 'Vyřešeno', { zpet: zpetNa })}</div>
<pre>${e(c.zprava)}</pre><p class="slabe mala">${e(c.zdroj || '')}${c.stranka ? ` · stránka ${e(c.stranka)}` : ''}</p></li>`).join('')}</ul>` : '<p class="slabe">Žádné otevřené chyby z prohlížečů.</p>');

const seznamUdalosti = (udalosti) => (udalosti.length ? `<ul class="seznam">${udalosti.map((u) => `<li class="radek"><span>${stitek(u.stav === 'ok' ? 'ok' : u.stav === 'info' ? 'nevi' : 'vypadek', u.stav === 'navrat' ? 'vráceno' : u.stav)} <strong>${e(u.projekt)}</strong> ${e(u.druh)} ${e(u.verze || '')} <span class="slabe mala">${e(u.revize || '')}</span>${u.zprava ? `<br><span class="mala">${e(u.zprava)}</span>` : ''}</span>
<span class="slabe mala">${e(kdy(u.ts))}</span></li>`).join('')}</ul>` : '<p class="slabe">Zatím žádné záznamy o nasazení.</p>');

const seznamIncidentu = (incidenty) => (incidenty.length ? `<ul class="seznam">${incidenty.map((i) => `<li class="radek"><span>${stitek(i.stav)} <strong>${e(i.projekt)}</strong> ${e(i.popis || '')}</span>
<span class="slabe mala">${e(kdy(i.zacatek))} – ${i.konec ? e(kdy(i.konec)) : '<strong>trvá</strong>'}</span></li>`).join('')}</ul>` : '<p class="slabe">Žádné výpadky za posledních 30 dní.</p>');

const NASTAVENI = {
  NTFY_URL: 'upozornění do mobilu', GITHUB_TOKEN: 'GitHub', GOATCOUNTER: 'návštěvnost', INGEST_TOKEN: 'signály a nasazení ze serverů', PM_URL: 'odkazy v upozorněních',
};

/** Sekce Systém: běží cron, doručují se upozornění, co je nastavené (jen ano/ne, nikdy hodnoty). */
function sekceSystem(data, nyni, ntfyVysledek) {
  const s = data.system || {};
  const c = s.cron;
  const lim = data.github?.limit;
  const hlaseni = { ok: ['zprava-ok', 'Zkušební upozornění odesláno – mělo by přijít do mobilu.'], chyba: ['banner', 'Zkušební upozornění se nepodařilo odeslat (detail níže).'], chybi: ['banner', 'Chybí tajemství NTFY_URL.'] }[ntfyVysledek];
  return `${hlaseni ? `<div class="${hlaseni[0]}">${e(hlaseni[1])}</div>` : ''}<div class="karta"><dl class="system">
<dt>Cron (každých 5 min)</dt><dd>${c ? `${stitek(s.beh?.ok === false ? 'vypadek' : c.chyby?.length ? 'varovani' : 'ok', pred(c.ts, nyni))} trval ${(c.ms / 1000).toFixed(1)} s${c.chyby?.length ? `<pre>${e(c.chyby.join('\n'))}</pre>` : ''}` : '<span class="slabe">ještě neproběhl</span>'}</dd>
<dt>Upozornění (ntfy)</dt><dd>${s.ntfy ? `${stitek(s.ntfy.ok ? 'ok' : 'vypadek', s.ntfy.ok ? 'doručeno' : 'selhalo')} ${e(pred(s.ntfy.ts, nyni))}${s.ntfy.chyba ? ` – ${e(s.ntfy.chyba)}` : ''}` : '<span class="slabe">zatím nic neodesláno</span>'}
 ${akce('/test-upozorneni', 'Poslat zkušební')}</dd>
<dt>GitHub API</dt><dd>${lim ? `zbývá ${e(lim.zbyva)} požadavků do ${e(kdy(lim.reset))}` : '<span class="slabe">–</span>'}</dd>
<dt>Nastavení</dt><dd>${Object.entries(NASTAVENI).map(([k, popis]) => `<span title="${e(popis)}">${s.nastaveni?.[k] ? '✓' : '✗'} <code>${k}</code></span>`).join(' · ')}</dd>
<dt>Databáze</dt><dd>schéma ${e(s.schema || '?')}${s.zalozeno ? ` · založena ${e(kdy(s.zalozeno))}` : ''}</dd>
<dt>Údržba všech</dt><dd><form method="post" action="/udrzba" class="akce mala"><input type="hidden" name="projekt" value="vse">
<select name="minut" aria-label="Jak dlouho"><option value="60">1 hodinu</option><option value="480">8 hodin</option><option value="rano">do zítřka 7:00</option><option value="0">ukončit</option></select><button type="submit">Nastavit</button></form></dd>
</dl></div>`;
}

export function prehled(data, nyni, { ntfy = '' } = {}) {
  const { projekty, pozornost, feedback, chyby, incidenty, udalosti, github, servery, kpi = {} } = data;
  const nejhorsi = nejhorsiStav(projekty.map((x) => x.d.stav));
  const poz = pozornost.length
    ? `<ul class="seznam pozornost">${pozornost.map((x) => `<li>${stitek(x.stav, x.stitek)} <span>${x.odkaz ? `<a href="${e(x.odkaz)}" rel="noopener">${e(x.text)}</a>` : e(x.text)}</span></li>`).join('')}</ul>`
    : '<p>Nic nečeká. 🎉</p>';
  const srv = servery.length ? `<ul class="seznam">${servery.map((s) => `<li class="radek"><span>${stitek(s.stav, s.text)} <strong>${e(s.zdroj)}</strong></span><span class="slabe mala">poslední signál ${e(pred(s.ts, nyni))}</span>${s.zprava && s.zprava !== 'ok' ? `<pre>${e(s.zprava.slice(0, 600))}</pre>` : ''}</li>`).join('')}</ul>` : '<p class="slabe">Servery zatím neposlaly signál.</p>';
  const nevyrizene = kpi.feedback ?? feedback.filter((f) => !f.vyrizeno).length;
  const dlazdice = [
    ['#projekty', kpi.weby === kpi.webyCelkem ? 'dobre' : 'spatne', `${kpi.weby ?? '–'}/${kpi.webyCelkem ?? '–'}`, 'weby v pořádku'],
    ['#pozornost', pozornost.length ? 'spatne' : 'dobre', pozornost.length, 'vyžaduje pozornost'],
    ['#github', kpi.selhane ? 'spatne' : 'dobre', kpi.selhane ?? 0, 'červené workflowy'],
    ['#github', '', kpi.pr ?? 0, 'otevřené pull requesty'],
    ['#chyby', kpi.chyby ? 'spatne' : '', kpi.chyby ?? 0, 'chyby z prohlížečů'],
    ['#feedback', kpi.feedback ? 'spatne' : '', kpi.feedback ?? 0, 'nevyřízený feedback'],
    ['#projekty', '', kpi.navstevy ?? 0, 'návštěvníci za 24 h'],
  ];
  return stranka(`Projekt manager – ${STAV_TEXT[nejhorsi]}`, `${hlavicka(nejhorsi, data, nyni)}
<nav class="menu" aria-label="Sekce"><a href="#pozornost">Pozornost${pocet(pozornost.length)}</a><a href="#projekty">Projekty</a><a href="#github">GitHub${pocet(kpi.selhane)}</a>
<a href="#nasazeni">Nasazení</a><a href="#chyby">Chyby${pocet(kpi.chyby)}</a><a href="#feedback">Feedback${pocet(nevyrizene)}</a><a href="#servery">Servery</a><a href="#incidenty">Výpadky</a><a href="#system">Systém${pocet(data.system?.beh?.ok === false || data.system?.ntfy?.ok === false ? '!' : 0)}</a></nav>
<div class="kpi">${dlazdice.map(([h, c, v, t]) => `<a href="${h}"><div class="karta ${c}"><b>${e(v)}</b><span>${e(t)}</span></div></a>`).join('')}</div>
<section id="pozornost"><h2>Vyžaduje pozornost</h2><div class="karta">${poz}</div></section>
<section id="projekty"><h2>Projekty</h2><div class="mrizka">${projekty.map((x) => kartaProjektu(x.p, x.d, nyni)).join('')}</div></section>
<section id="github"><h2>GitHub</h2>${seznamGithub(github, nyni)}</section>
<section id="nasazeni"><h2>Nasazení</h2><div class="karta">${seznamUdalosti(udalosti)}</div></section>
<section id="chyby"><h2>Chyby z prohlížečů</h2><div class="karta">${seznamChyb(chyby, nyni)}</div></section>
<section id="feedback"><h2>Zpětná vazba</h2><div class="karta">${seznamFeedback(feedback)}</div></section>
<section id="servery"><h2>Servery</h2><div class="karta">${srv}</div></section>
<section id="incidenty"><h2>Výpadky (30 dní)</h2><div class="karta">${seznamIncidentu(incidenty)}</div></section>
<section id="system"><h2>Systém</h2>${sekceSystem(data, nyni, ntfy)}</section>
<p class="slabe mala">Projekt manager ${e(data.verze || '')} · formuláře zpětné vazby: ${projekty.map((x) => odkaz(`/f/${x.p.id}`, x.p.nazev)).join(', ')} · aplikaci nainstaluješ tlačítkem nahoře nebo v menu prohlížeče („Nainstalovat“ / „Přidat na plochu“)</p>`, { obnovit: true });
}

/** Detail projektu: /p/<id> */
export function detail(data, nyni) {
  const { p, d, dny, kontroly, incidenty, udalosti, chyby, feedback } = data;
  const k = d.kontrola;
  return stranka(`${p.nazev} – Projekt manager`, `${hlavicka(d.stav, data, nyni, true)}
<nav class="menu"><a href="/">← Přehled</a><a href="#stav">Stav</a><a href="#github">GitHub</a><a href="#nasazeni">Nasazení</a><a href="#chyby">Chyby${pocet(chyby.length)}</a><a href="#feedback">Feedback</a><a href="#kontroly">Kontroly</a></nav>
<section id="stav"><h2>${e(p.nazev)} ${stitek(d.stav)}${d.udrzba ? ` ${stitek('udrzba', `🔧 údržba do ${casHodin(d.udrzba.do)}`)}` : ''}</h2>
<div class="mrizka"><div class="karta"><h3>Web</h3><p class="mala">${odkaz(p.web, p.web)}</p><p class="mala">${e((k?.detail || []).join(' · '))}</p>
${grafOdezvy(d.odezvy, nyni, { sirka: 600, vyska: 90 })}
<div class="radek mala"><span class="slabe">dostupnost 24 h / 7 dní / 30 dní</span><span>${procenta(d.dostupnost24)} / ${procenta(d.dostupnost7)} / ${procenta(d.dostupnost30)}</span></div>
<p class="slabe mala" style="margin:10px 0 0">Posledních 30 dní</p>${dnyDostupnosti(dny)}
${ovladaniUdrzby(p.id, d.udrzba, `/p/${p.id}`)}</div>
<div class="karta"><h3>Verze a nasazení</h3>
<div class="radek mala"><span class="slabe">běžící verze</span><span>${e(k?.verze?.verze || '–')} ${k?.verze?.revize ? `<code>${e(String(k.verze.revize).slice(0, 7))}</code>` : ''}</span></div>
${d.nasazeni ? `<div class="radek mala"><span class="slabe">nasazení</span><span>${stitek(d.nasazeni.stav, d.nasazeni.text)}</span></div>` : ''}
${d.server ? `<div class="radek mala"><span class="slabe">server (${e(p.server)})</span><span>${stitek(d.server.stav, d.server.text)}</span></div>` : ''}
<div class="radek mala"><span class="slabe">návštěvníci 24 h / 7 dní</span><span>${d.navstevy && !d.navstevy.chyba ? `${d.navstevy.den} / ${d.navstevy.tyden}` : '–'}</span></div>
<p class="akce mala" style="margin:10px 0 0">${odkaz(`https://github.com/${p.repo}`, 'GitHub')} ${odkaz(`https://github.com/${p.repo}/actions`, 'Actions')} ${odkaz(`https://github.com/${p.repo}/pulls`, 'Pull requesty')} ${odkaz(`/f/${p.id}`, 'Formulář zpětné vazby')}</p></div></div></section>
<section id="github"><h2>GitHub</h2>${seznamGithub(d.github ? { repozitare: [d.github], ts: data.github?.ts } : null, nyni)}</section>
<section id="nasazeni"><h2>Nasazení</h2><div class="karta">${seznamUdalosti(udalosti)}</div></section>
<section id="chyby"><h2>Chyby z prohlížečů</h2><div class="karta">${seznamChyb(chyby, nyni, { projektId: p.id, zpetNa: `/p/${p.id}` })}</div></section>
<section id="feedback"><h2>Zpětná vazba</h2><div class="karta">${seznamFeedback(feedback, { projektId: p.id, zpetNa: `/p/${p.id}` })}</div></section>
<section id="incidenty"><h2>Výpadky (30 dní)</h2><div class="karta">${seznamIncidentu(incidenty)}</div></section>
<section id="kontroly"><h2>Posledních ${kontroly.length} kontrol</h2><div class="karta tabulka"><table><thead><tr><th>Čas</th><th>Stav</th><th>Odezva</th><th>Verze</th><th>Detail</th></tr></thead><tbody>
${kontroly.map((c) => `<tr><td>${e(kdy(c.ts))}</td><td>${stitek(c.stav)}</td><td>${c.ms} ms</td><td>${e(c.verze || '')}</td><td class="mala">${e(c.detail || '')}</td></tr>`).join('')}</tbody></table></div></section>`, { obnovit: true });
}

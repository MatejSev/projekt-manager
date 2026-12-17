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
.znacka{display:flex;gap:10px;align-items:center;color:inherit;text-decoration:none}.znacka img{width:36px;height:36px;border-radius:9px}
h1{font-size:22px;margin:0}h2{font-size:17px;margin:28px 0 10px;display:flex;gap:8px;align-items:center}h3{font-size:16px;margin:0}
.slabe{color:var(--slabe)}.mala{font-size:13px}
.pocet{display:inline-block;min-width:18px;padding:0 6px;border-radius:999px;background:var(--vypbg);color:var(--vyp);font-size:12px;font-weight:700;text-align:center;margin-left:4px}
.mrizka{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}
.karta{background:var(--karta);border:1px solid var(--okraj);border-radius:12px;padding:14px;box-shadow:var(--stin)}
.karta.vypadek{border-color:var(--vyp)}.karta.varovani{border-color:var(--var)}
.radek{display:flex;justify-content:space-between;gap:10px;padding:3px 0}
.stitek{display:inline-block;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600;white-space:nowrap;text-decoration:none}
.ok{background:var(--okbg);color:var(--ok)}.varovani{background:var(--varbg);color:var(--var)}.vypadek,.chyba{background:var(--vypbg);color:var(--vyp)}
.bezi,.zruseno,.nevi,.nejiste{background:var(--okraj);color:var(--slabe)}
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
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.ok-text{color:var(--ok);font-weight:600}.var-text{color:var(--var)}.vyp-text{color:var(--vyp);font-weight:600}
.tecka{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--slabe);flex:none}.tecka.ok{background:var(--ok)}.tecka.varovani{background:var(--var)}.tecka.vypadek{background:var(--vyp)}
.stav-nahore{display:flex;gap:16px;align-items:flex-start;border-radius:14px;padding:18px 20px;margin:6px 0 18px;background:var(--okbg);border:1px solid transparent}
.stav-nahore.varovani{background:var(--varbg)}.stav-nahore.vypadek{background:var(--vypbg);border-color:var(--vyp)}
.stav-nahore h2{margin:2px 0 2px;font-size:22px}.stav-nahore p{margin:0}
.velky{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-size:24px;font-weight:800;color:#fff;background:var(--ok)}
.varovani .velky{background:var(--var)}.stav-nahore.nevi{background:var(--karta);border-color:var(--okraj)}.nevi .velky{background:var(--slabe)}.vypadek .velky{background:var(--vyp)}
ul.problemy,ul.info{list-style:none;margin:8px 0 0;padding:0}ul.problemy li{display:flex;gap:8px;align-items:baseline;padding:3px 0;font-size:15px}
ul.problemy a{color:var(--text)}ul.info li{font-size:13px;color:var(--slabe);padding:2px 0}ul.info a{color:var(--slabe)}
.projekt{color:var(--text);background:var(--karta);border:1px solid var(--okraj);border-radius:12px;padding:14px 16px;box-shadow:var(--stin);display:flex;flex-direction:column;gap:8px}
.projekt.vypadek{border-color:var(--vyp);border-width:2px}.projekt.varovani{border-color:var(--var)}
.projekt p{margin:0}.hlava{display:flex;gap:8px;align-items:center}.hlava h3{flex:1;font-size:17px}.hlava h3 a{color:var(--text);text-decoration:none}
.stav-text{font-size:13px;font-weight:600;color:var(--slabe)}.stav-text.ok{color:var(--ok);background:none}.stav-text.varovani{color:var(--var);background:none}.stav-text.vypadek{color:var(--vyp);background:none}
.problem{font-size:14px}.projekt.varovani .problem{color:var(--var)}.projekt.vypadek .problem{color:var(--vyp)}
pre.text{font-family:inherit;font-size:14px}
.dostupnost{display:flex;gap:10px;align-items:center;font-size:14px}.dny7{display:flex;gap:3px}.dny7 i{width:14px;height:14px;border-radius:3px;background:var(--okraj)}
.dny7 i.ok{background:var(--ok)}.dny7 i.varovani{background:var(--var)}.dny7 i.vypadek{background:var(--vyp)}
dl.cisla{display:flex;flex-wrap:wrap;gap:6px 22px;margin:0;font-size:14px}dl.cisla dt{font-size:12px;color:var(--slabe)}dl.cisla dd{margin:0;font-weight:600}
.cipy{display:flex;flex-wrap:wrap;gap:6px}.cip{font-size:13px;padding:2px 10px;border-radius:999px;background:var(--varbg);color:var(--var);text-decoration:none;font-weight:600}.odpovedi h3{margin:0}.odpovedi p{margin:2px 0 0}.odpovedi .cipy{margin-top:10px}.cip.odkaz{background:var(--okraj);color:var(--text)}.cip.odkaz:hover{background:var(--bg)}.cip.spatne{background:var(--vypbg);color:var(--vyp)}
.odkazy{display:flex;gap:14px;margin-top:auto!important;padding-top:4px}
details.ovladani summary{list-style:none}details.ovladani summary::-webkit-details-marker{display:none}
details.blok{background:var(--karta);border:1px solid var(--okraj);border-radius:12px;margin:0 0 8px}
details.blok>summary{cursor:pointer;display:flex;justify-content:space-between;gap:10px;padding:12px 16px;font-weight:600;list-style:none}
details.blok>summary::-webkit-details-marker{display:none}details.blok>summary::after{content:'›';color:var(--slabe);transition:transform .15s}
details.blok[open]>summary::after{transform:rotate(90deg)}details.blok>summary>span:first-child{flex:1}
details.blok>:not(summary){margin:0 12px 12px}details.blok .karta{box-shadow:none}
details.vic{position:relative}details.vic>summary{list-style:none;cursor:pointer;border:1px solid var(--okraj);background:var(--karta);border-radius:8px;padding:6px 12px;font-weight:700}
details.vic>summary::-webkit-details-marker{display:none}
.nabidka{position:absolute;right:0;top:calc(100% + 6px);z-index:10;background:var(--karta);border:1px solid var(--okraj);border-radius:10px;padding:6px;min-width:220px;box-shadow:0 8px 24px rgba(16,24,40,.15);display:flex;flex-direction:column}
.nabidka a,.nabidka button{display:block;width:100%;text-align:left;border:0;background:none;padding:8px 10px;border-radius:6px;color:var(--text);text-decoration:none;font:inherit;cursor:pointer}
.nabidka a:hover,.nabidka button:hover{background:var(--bg)}
#vyrizeni .karta{margin-bottom:10px}#vyrizeni h3{margin:0 0 6px}.paticka{margin-top:24px}
.graf .t-nejiste{fill:var(--slabe)}
[hidden]{display:none!important}
@media (max-width:600px){main{padding:10px 10px 40px}h1{font-size:18px}.mrizka{grid-template-columns:1fr}.stav-nahore{padding:14px;gap:12px}.stav-nahore h2{font-size:19px}.velky{width:36px;height:36px;font-size:20px}}`;

export function stranka(titulek, telo, { obnovit = false } = {}) {
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${e(titulek)}</title><meta name="robots" content="noindex"><meta name="theme-color" content="#2457c5">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/favicon.png" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Projekty">${obnovit ? '<meta http-equiv="refresh" content="60">' : ''}
<style>${CSS}</style><script src="/app.js" defer></script></head><body><main>${telo}</main></body></html>`;
}

const STAV_TEXT = { ok: 'v pořádku', varovani: 'varování', vypadek: 'výpadek', bezi: 'běží', chyba: 'selhalo', zruseno: 'zrušeno', nevi: 'neznámý', nejiste: 'neověřeno' };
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

const STAV_PROJEKTU = { ok: 'funguje', varovani: 'varování', vypadek: 'nefunguje', nevi: 'zatím neověřeno' };
const tecka = (stav) => `<span class="tecka ${e(stav)}" aria-hidden="true"></span>`;
const minut = (od, nyni) => (nyni - od < 90 ? 'právě teď' : `${Math.round((nyni - od) / 60)} min`);
const odHodin = (ts, nyni) => (ts ? `od ${nyni - ts < 20 * 3600 ? casHodin(ts) : kdy(ts)}` : '');

/** 7 čtverečků = posledních 7 dní dostupnosti (zelená ≥ 99,9 %, oranžová ≥ 95 %, červená méně). */
const tyden = (dny) => `<div class="dny7" role="img" aria-label="Dostupnost za 7 dní">${Array.from({ length: 7 }, (_, i) => dny[dny.length - 7 + i])
  .map((d) => (d ? `<i class="${d.dostupnost >= 0.999 ? 'ok' : d.dostupnost >= 0.95 ? 'varovani' : 'vypadek'}" title="${e(d.den)}: ${procenta(d.dostupnost)}"></i>` : '<i title="bez dat"></i>')).join('')}</div>`;

function verzeText(d) {
  const v = d.kontrola?.verze?.verze || (d.kontrola?.verze?.revize ? String(d.kontrola.verze.revize).slice(0, 7) : '');
  if (!v) return '<span class="slabe">–</span>';
  const n = d.nasazeni;
  if (!n || n.stav === 'nevi') return `${e(v)}${n ? ` <span class="slabe" title="${e(n.text)}">?</span>` : ''}`;
  return n.stav === 'ok' ? `${e(v)} <span class="ok-text" title="${e(n.text)}">✓</span>` : `${e(v)} <span class="var-text" title="${e(n.text)}">⚠ ${e(n.text)}</span>`;
}

function kartaProjektu(p, d, nyni) {
  const k = d.kontrola;
  const n = d.navstevy;
  const stav = d.stav in STAV_PROJEKTU ? d.stav : 'nevi';
  const cekaji = [
    d.feedback ? `<a class="cip" href="#feedback">${d.feedback} ${d.feedback === 1 ? 'zpráva' : d.feedback < 5 ? 'zprávy' : 'zpráv'}</a>` : '',
    d.chyby ? `<a class="cip" href="#chyby">${d.chyby} ${d.chyby === 1 ? 'chyba' : d.chyby < 5 ? 'chyby' : 'chyb'} JS</a>` : '',
    (d.github?.selhane || []).filter((w) => !w.pr).length ? `<a class="cip spatne" href="https://github.com/${e(p.repo)}/actions" rel="noopener">červené testy</a>` : '',
  ].filter(Boolean).join('');
  return `<article class="projekt ${e(stav)}" id="p-${e(p.id)}">
<div class="hlava">${tecka(stav)}<h3><a href="/p/${e(p.id)}">${e(p.nazev)}</a></h3><span class="stav-text ${e(stav)}">${e(STAV_PROJEKTU[stav])}</span></div>
${stav === 'vypadek' || stav === 'varovani' ? `<p class="problem">${e((k?.detail || []).join(' · '))} <span class="slabe">${e(odHodin(d.od, nyni))}</span></p>` : ''}
${d.overuje ? `<p class="slabe mala">⏳ Ověřuji (${e(minut(d.overuje.od, nyni))}): ${e((k?.detail || []).join(' · ') || STAV_TEXT[d.overuje.stav])}. Pokud to potrvá 10 min, dám vědět.</p>` : ''}
${d.udrzba ? `<p class="slabe mala">🔧 údržba do ${e(casHodin(d.udrzba.do))} – upozornění ztlumená</p>` : ''}
<div class="dostupnost">${tyden(d.dny7 || [])}<span title="dostupnost 24 h: ${procenta(d.dostupnost24)}"><b>${procenta(d.dostupnost7)}</b> <span class="slabe">za 7 dní</span></span></div>
<dl class="cisla">
<div><dt>Návštěvy dnes</dt><dd>${n && !n.chyba ? e(n.den) : '–'}</dd></div>
<div><dt>Verze</dt><dd>${verzeText(d)}</dd></div>
${d.server ? `<div><dt>Server</dt><dd>${d.server.stav === 'ok' ? '<span class="ok-text">✓</span>' : `<span class="${d.server.stav === 'vypadek' ? 'vyp-text' : 'var-text'}">${e(d.server.text)}</span>`}</dd></div>` : ''}
</dl>
${cekaji ? `<p class="cipy">${cekaji}</p>` : ''}
<p class="odkazy mala"><a href="/p/${e(p.id)}">Detail</a>${odkaz(p.web, 'Web')}${p.odpovedi ? odkaz(p.odpovedi, 'Odpovědi') : ''}${odkaz(`https://github.com/${p.repo}`, 'GitHub')}</p>
${ovladaniUdrzby(p.id, d.udrzba, '/')}</article>`;
}

function hlavicka(nejhorsi, data, nyni, zpet = false) {
  const beh = data.system?.beh;
  const banner = beh && !beh.ok ? `<div class="banner" role="alert">⚠️ Projekt manager: ${e(beh.text)} – stav níže může být zastaralý a upozornění nechodí.</div>` : '';
  return `${banner}<header class="lista"><a class="znacka" href="/"><img src="/ikona-192.png" alt=""><div><h1>Projekt manager</h1>
<span class="slabe mala">${zpet ? '← zpět na přehled' : `zkontrolováno ${e(pred(data.posledniKontrola, nyni))}`}</span></div></a>
<div class="akce">${akce('/zkontrolovat', 'Zkontrolovat', { zpet: zpet ? `/p/${data.p?.id || ''}` : '/' })}
<details class="vic"><summary aria-label="Další akce">⋯</summary><div class="nabidka">
<a href="/export/chyby.md" download title="Všechny chyby (GitHub Actions s logy, weby, servery, prohlížeče) v jednom souboru – vlož ho do chatu s AI">Stáhnout chyby pro AI</a>
<button type="button" id="instalovat" hidden>Nainstalovat aplikaci</button>
<form method="post" action="/odhlaseni"><button type="submit">Odhlásit</button></form></div></details></div></header>`;
}

/** Odkazy na odpovědi návštěvníků v Google Formulářích (zpětná vazba z webů chodí tam). */
function odpovediFormularu(projekty) {
  const s = projekty.filter((p) => p.odpovedi);
  if (!s.length) return '';
  return `<div class="karta odpovedi"><h3>Zpětná vazba z formulářů</h3><p class="slabe mala">Odpovědi lidí z webů (Google Formuláře, otevře se přihlášený účet Google)</p>
<p class="cipy">${s.map((p) => `<a class="cip odkaz" href="${e(p.odpovedi)}" target="_blank" rel="noopener">${e(p.nazev)} ↗</a>`).join('')}</p></div>`;
}

/** Sbalitelný blok podrobností (souhrnText je už escapované HTML). */
const blok = (id, nazev, souhrnText, obsah, otevrit = false) => `<details class="blok" id="${id}"${otevrit ? ' open' : ''}><summary><span>${e(nazev)}</span><span class="slabe mala">${souhrnText}</span></summary>${obsah}</details>`;

/** Velký stav nahoře: jedna věta, a pod ní jen to, co je opravdu potřeba řešit. */
function stavNahore(data, nyni) {
  const problemy = data.pozornost.filter((x) => x.typ === 'problem');
  const info = [
    ...data.projekty.filter((x) => x.d.overuje).map((x) => ({ text: `${x.p.nazev}: ověřuji krátký výpadek (${minut(x.d.overuje.od, nyni)}) – upozornění přijde, jen pokud potrvá 10 min`, odkaz: `/p/${x.p.id}` })),
    ...data.pozornost.filter((x) => x.typ === 'info'),
  ];
  const neovereno = data.projekty.filter((x) => !(x.d.stav in { ok: 1, varovani: 1, vypadek: 1 })).length;
  const stav = problemy.some((x) => x.stav === 'vypadek') ? 'vypadek' : problemy.length ? 'varovani' : neovereno ? 'nevi' : 'ok';
  const nadpis = stav === 'nevi' ? 'Čekám na první kontroly' : stav === 'ok' ? 'Všechno funguje' : problemy.length === 1 ? 'Jedna věc potřebuje pozornost' : `${problemy.length} ${problemy.length < 5 ? 'věci potřebují' : 'věcí potřebuje'} pozornost`;
  const ukoly = data.pozornost.filter((x) => x.typ === 'ukol').length;
  const podnadpis = stav === 'ok' ? `${data.projekty.length} projekty běží${ukoly ? ` · ${ukoly} ${ukoly === 1 ? 'věc čeká' : 'věci čekají'} na vyřízení níže` : ' · nic nečeká na vyřízení'}` : '';
  return `<section class="stav-nahore ${stav}" id="pozornost"><div class="velky">${stav === 'ok' ? '✓' : stav === 'nevi' ? '…' : '!'}</div><div><h2>${e(nadpis)}</h2>
${podnadpis ? `<p class="slabe">${e(podnadpis)}</p>` : ''}
${problemy.length ? `<ul class="problemy">${problemy.map((x) => `<li>${tecka(x.stav)}<span>${x.odkaz ? `<a href="${e(x.odkaz)}" rel="noopener">${e(x.text)}</a>` : e(x.text)}${x.od ? ` <span class="slabe">${e(odHodin(x.od, nyni))}</span>` : ''}</span></li>`).join('')}</ul>` : ''}
${info.length ? `<ul class="info">${info.map((x) => `<li>${x.odkaz ? `<a href="${e(x.odkaz)}" rel="noopener">${e(x.text)}</a>` : e(x.text)}</li>`).join('')}</ul>` : ''}</div></section>`;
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
<pre class="text">${e(f.zprava)}</pre>${f.email ? `<p class="mala">${odkaz(`mailto:${f.email}`, f.email)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="slabe">Zatím žádná zpětná vazba.</p>');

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
  const nevyrizene = feedback.filter((f) => !f.vyrizeno);
  const ghUkoly = pozornost.filter((x) => x.typ === 'ukol' && x.stitek === 'GitHub');
  const srv = servery.length ? `<ul class="seznam">${servery.map((s) => `<li class="radek"><span>${stitek(s.stav, s.text)} <strong>${e(s.zdroj)}</strong></span><span class="slabe mala">poslední signál ${e(pred(s.ts, nyni))}</span>${s.zprava && s.zprava !== 'ok' ? `<pre>${e(s.zprava.slice(0, 600))}</pre>` : ''}</li>`).join('')}</ul>` : '<p class="slabe">Servery zatím neposlaly signál.</p>';
  const srvProblem = servery.some((s) => s.stav !== 'ok');
  const sysProblem = data.system?.beh?.ok === false || data.system?.ntfy?.ok === false || Boolean(ntfy);
  const otevreneVypadky = incidenty.filter((i) => !i.konec && i.stav === 'vypadek').length;
  const posledni = udalosti[0];
  const kVyrizeni = nevyrizene.length + chyby.length + ghUkoly.length;
  return stranka(`Projekt manager – ${STAV_TEXT[nejhorsi]}`, `${hlavicka(nejhorsi, data, nyni)}
${stavNahore(data, nyni)}
<section id="projekty"><h2 class="sr">Projekty</h2><div class="mrizka">${projekty.map((x) => kartaProjektu(x.p, x.d, nyni)).join('')}</div></section>
<section id="vyrizeni"><h2>K vyřízení ${pocet(kVyrizeni)}</h2>
${odpovediFormularu(projekty.map((x) => x.p))}
${kVyrizeni ? '' : '<p class="slabe">Nic dalšího nečeká. Nové zprávy z webů a chyby z prohlížečů se objeví tady.</p>'}
${nevyrizene.length ? `<div class="karta" id="feedback"><h3>Zpětná vazba (${nevyrizene.length})</h3>${seznamFeedback(nevyrizene)}</div>` : '<span id="feedback"></span>'}
${chyby.length ? `<div class="karta" id="chyby"><h3>Chyby z prohlížečů (${chyby.length})</h3>${seznamChyb(chyby, nyni)}</div>` : '<span id="chyby"></span>'}
${ghUkoly.length ? `<div class="karta"><h3>GitHub (${ghUkoly.length})</h3><ul class="seznam">${ghUkoly.map((x) => `<li>${odkaz(x.odkaz, x.text)}</li>`).join('')}</ul></div>` : ''}
</section>
<section id="podrobnosti"><h2>Podrobnosti</h2>
${blok('github', 'GitHub', `${kpi.selhane ? `${kpi.selhane} červených · ` : ''}${kpi.pr || 0} PR`, seznamGithub(github, nyni))}
${blok('nasazeni', 'Nasazení', posledni ? `naposledy ${e(posledni.projekt)} ${e(pred(posledni.ts, nyni))}` : 'zatím nic', `<div class="karta">${seznamUdalosti(udalosti)}</div>`)}
${blok('servery', 'Servery', srvProblem ? '<span class="var-text">problém</span>' : 'v pořádku', `<div class="karta">${srv}</div>`, srvProblem)}
${blok('incidenty', 'Výpadky za 30 dní', otevreneVypadky ? `<span class="vyp-text">${otevreneVypadky} trvá</span>` : `${incidenty.filter((i) => i.stav === 'vypadek').length}`, `<div class="karta">${seznamIncidentu(incidenty)}</div>`)}
${blok('system', 'Systém', sysProblem ? '<span class="vyp-text">potřebuje pozornost</span>' : 'v pořádku', sekceSystem(data, nyni, ntfy), sysProblem)}
${feedback.some((f) => f.vyrizeno) ? blok('vyrizeno', 'Vyřízená zpětná vazba', `${feedback.filter((f) => f.vyrizeno).length}`, `<div class="karta">${seznamFeedback(feedback.filter((f) => f.vyrizeno))}</div>`) : ''}
</section>
<p class="slabe mala paticka">Projekt manager ${e(data.verze || '')}</p>`, { obnovit: true });
}

/** Detail projektu: /p/<id> */
export function detail(data, nyni) {
  const { p, d, dny, kontroly, incidenty, udalosti, chyby, feedback } = data;
  const k = d.kontrola;
  return stranka(`${p.nazev} – Projekt manager`, `${hlavicka(d.stav, data, nyni, true)}
<section id="stav"><h2>${tecka(d.stav)} ${e(p.nazev)} <span class="stav-text ${e(d.stav)}">${e(STAV_PROJEKTU[d.stav] || d.stav)}</span>${d.udrzba ? ` ${stitek('udrzba', `🔧 údržba do ${casHodin(d.udrzba.do)}`)}` : ''}</h2>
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
<p class="akce mala" style="margin:10px 0 0">${odkaz(`https://github.com/${p.repo}`, 'GitHub')} ${odkaz(`https://github.com/${p.repo}/actions`, 'Actions')} ${odkaz(`https://github.com/${p.repo}/pulls`, 'Pull requesty')} ${p.odpovedi ? odkaz(p.odpovedi, 'Odpovědi z formuláře') : ''}</p></div></div></section>
<section id="podrobnosti"><h2>Podrobnosti</h2>
${blok('chyby', 'Chyby z prohlížečů', chyby.length ? `<span class="var-text">${chyby.length} otevřených</span>` : 'žádné', `<div class="karta">${seznamChyb(chyby, nyni, { projektId: p.id, zpetNa: `/p/${p.id}` })}</div>`, chyby.length > 0)}
${blok('feedback', 'Zpětná vazba', feedback.some((f) => !f.vyrizeno) ? `<span class="var-text">${feedback.filter((f) => !f.vyrizeno).length} nevyřízených</span>` : `${feedback.length}`, `${odpovediFormularu([p])}<div class="karta">${seznamFeedback(feedback, { projektId: p.id, zpetNa: `/p/${p.id}` })}</div>`, feedback.some((f) => !f.vyrizeno))}
${blok('incidenty', 'Výpadky za 30 dní', `${incidenty.filter((i) => i.stav === 'vypadek').length}`, `<div class="karta">${seznamIncidentu(incidenty)}</div>`)}
${blok('github', 'GitHub', d.github?.selhane?.length ? `<span class="vyp-text">${d.github.selhane.length} červených</span>` : `${(d.github?.pullRequesty || []).length} PR`, seznamGithub(d.github ? { repozitare: [d.github], ts: data.github?.ts } : null, nyni))}
${blok('nasazeni', 'Nasazení', udalosti[0] ? e(pred(udalosti[0].ts, nyni)) : 'zatím nic', `<div class="karta">${seznamUdalosti(udalosti)}</div>`)}
${blok('kontroly', `Posledních ${kontroly.length} kontrol`, `${kontroly.filter((c) => c.stav !== 'ok').length} neprošlo`, `<div class="karta tabulka"><table><thead><tr><th>Čas</th><th>Stav</th><th>Odezva</th><th>Verze</th><th>Detail</th></tr></thead><tbody>
${kontroly.map((c) => `<tr><td>${e(kdy(c.ts))}</td><td>${stitek(c.stav)}</td><td>${c.ms} ms</td><td>${e(c.verze || '')}</td><td class="mala">${e(c.detail || '')}</td></tr>`).join('')}</tbody></table></div>`)}
</section>`, { obnovit: true });
}

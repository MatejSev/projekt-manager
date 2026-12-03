// ───────────────────────────────────────────────────────────────
// html.js — stránky Projekt manageru (bez JavaScriptu: jen HTML a CSS)
//
// Přehled se sám obnovuje každou minutu (meta refresh). Formuláře
// (vyřízeno, vyřešeno, zkontrolovat teď) jsou obyčejné POST formuláře.
// Všechno, co přichází zvenku, prochází funkcí e() (escapování HTML).
// ───────────────────────────────────────────────────────────────
import { kdy, pred } from './cas.js';
import { DRUHY } from './api.js';

export const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CSS = `
:root{color-scheme:light dark;--bg:#f6f7f9;--karta:#fff;--text:#18202e;--slabe:#5b6475;--okraj:#e3e6eb;
--ok:#14804a;--var:#a15c07;--vyp:#c62828;--modra:#2457c5;--okbg:#e7f6ee;--varbg:#fdf3e1;--vypbg:#fdeaea}
@media (prefers-color-scheme:dark){:root{--bg:#10141c;--karta:#171d28;--text:#e7ebf2;--slabe:#9aa4b5;--okraj:#283142;
--ok:#4cc38a;--var:#f0b45a;--vyp:#ff7a7a;--modra:#7aa2ff;--okbg:#12291f;--varbg:#2e2412;--vypbg:#331a1c}}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
a{color:var(--modra)}main{max-width:1180px;margin:0 auto;padding:16px}
header.lista{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px}
h1{font-size:22px;margin:0}h2{font-size:17px;margin:26px 0 10px}h3{font-size:16px;margin:0}
.slabe{color:var(--slabe)}.mala{font-size:13px}
.mrizka{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}
.karta{background:var(--karta);border:1px solid var(--okraj);border-radius:12px;padding:14px}
.radek{display:flex;justify-content:space-between;gap:10px;padding:3px 0}
.stitek{display:inline-block;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600;white-space:nowrap}
.ok{background:var(--okbg);color:var(--ok)}.varovani{background:var(--varbg);color:var(--var)}.vypadek,.chyba{background:var(--vypbg);color:var(--vyp)}
.bezi,.zruseno,.nevi{background:var(--okraj);color:var(--slabe)}
ul.seznam{list-style:none;margin:0;padding:0}ul.seznam li{padding:9px 0;border-top:1px solid var(--okraj)}ul.seznam li:first-child{border-top:0}
.akce{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
button,.tlacitko{font:inherit;border:1px solid var(--okraj);background:var(--karta);color:var(--text);border-radius:8px;padding:6px 12px;cursor:pointer;text-decoration:none}
button.hlavni,a.tlacitko.hlavni{background:var(--modra);border-color:var(--modra);color:#fff}
form.inline{display:inline}
.pozornost li{display:flex;gap:10px;align-items:baseline}
textarea,input[type=text],input[type=email],input[type=password]{width:100%;font:inherit;padding:9px;border:1px solid var(--okraj);border-radius:8px;background:var(--karta);color:var(--text)}
label{display:block;margin:12px 0 4px;font-weight:600}
fieldset{border:0;padding:0;margin:0}.volby label{display:inline-flex;gap:6px;margin-right:14px;font-weight:400}
.past{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
pre{white-space:pre-wrap;word-break:break-word;margin:6px 0 0;font-size:13px}
.uzky{max-width:560px}`;

export function stranka(titulek, telo, { obnovit = false } = {}) {
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(titulek)}</title><meta name="robots" content="noindex"><link rel="icon" href="data:,">${obnovit ? '<meta http-equiv="refresh" content="60">' : ''}
<style>${CSS}</style></head><body><main>${telo}</main></body></html>`;
}

const STAV_TEXT = { ok: 'v pořádku', varovani: 'varování', vypadek: 'výpadek', bezi: 'běží', chyba: 'selhalo', zruseno: 'zrušeno', nevi: 'neznámý' };
const stitek = (stav, text = STAV_TEXT[stav] || stav) => `<span class="stitek ${e(stav)}">${e(text)}</span>`;

export function prihlaseni(chyba = '') {
  return stranka('Projekt manager – přihlášení', `<div class="uzky"><h1>Projekt manager</h1><p class="slabe">Monitoring, návštěvnost a zpětná vazba všech projektů.</p>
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

const odkaz = (href, text) => (href ? `<a href="${e(href)}" rel="noopener">${e(text)}</a>` : '');
const procenta = (x) => (x == null ? '–' : `${(Math.floor(x * 1000) / 10).toLocaleString('cs-CZ')} %`);

function kartaProjektu(p, d, nyni) {
  const k = d.kontrola;
  const gh = d.github;
  const wf = (gh?.workflowy || []).map((w) => `<a href="${e(w.odkaz)}" class="stitek ${e(w.stav)}" title="${e(STAV_TEXT[w.stav])} ${e(kdy(w.kdy))}">${e(w.jmeno)}</a>`).join(' ');
  const verze = k?.verze ? `${e(k.verze.verze || '?')}${k.verze.revize ? ` <span class="slabe">(${e(String(k.verze.revize).slice(0, 7))})</span>` : ''}` : '<span class="slabe">neznámá</span>';
  const n = d.navstevy;
  return `<article class="karta" id="p-${e(p.id)}"><div class="radek"><h3>${e(p.nazev)}</h3><span>${k && k.stav !== d.stav ? `${stitek(k.stav, 'ověřuje se')} ` : ''}${stitek(d.stav)}</span></div>
${k ? `<p class="mala">${e((k.detail || []).join(' · '))}</p>` : '<p class="slabe mala">zatím nezkontrolováno</p>'}
<div class="radek mala"><span class="slabe">odezva / kontrola</span><span>${k ? `${k.ms} ms · ${e(pred(k.ts, nyni))}` : '–'}</span></div>
<div class="radek mala"><span class="slabe">dostupnost 24 h / 7 dní</span><span>${procenta(d.dostupnost24)} / ${procenta(d.dostupnost7)}</span></div>
<div class="radek mala"><span class="slabe">běžící verze</span><span>${verze}</span></div>
${d.nasazeni ? `<div class="radek mala"><span class="slabe">nasazení</span><span>${stitek(d.nasazeni.stav, d.nasazeni.text)}</span></div>` : ''}
${d.server ? `<div class="radek mala"><span class="slabe">server</span><span>${stitek(d.server.stav, d.server.text)}</span></div>` : ''}
<div class="radek mala"><span class="slabe">návštěvníci 24 h / 7 dní</span><span>${n && !n.chyba ? `${n.den} / ${n.tyden}` : `<span class="slabe" title="${e(n?.chyba || 'GoatCounter není nastavený')}">–</span>`}</span></div>
<div class="radek mala"><span class="slabe">feedback / chyby</span><span>${d.feedback ? `<a href="#feedback">${d.feedback} nových</a>` : '0'} · ${d.chyby ? `<a href="#chyby">${d.chyby} otevřených</a>` : '0'}</span></div>
${wf ? `<div class="mala" style="margin-top:6px">${wf}</div>` : ''}
<p class="akce mala" style="margin:10px 0 0">${odkaz(p.web, 'web')} ${odkaz(`https://github.com/${p.repo}`, 'GitHub')} ${odkaz(`https://github.com/${p.repo}/actions`, 'Actions')} ${n?.kod ? odkaz(`https://${n.kod}.goatcounter.com`, 'GoatCounter') : ''}</p></article>`;
}

export function prehled(data, nyni) {
  const { projekty, pozornost, feedback, chyby, incidenty, udalosti, github, servery } = data;
  const celkem = projekty.map((x) => x.d.stav);
  const nejhorsi = celkem.includes('vypadek') ? 'vypadek' : celkem.includes('varovani') ? 'varovani' : 'ok';

  const poz = pozornost.length
    ? `<ul class="seznam pozornost">${pozornost.map((x) => `<li>${stitek(x.stav, x.stitek)} <span>${x.odkaz ? `<a href="${e(x.odkaz)}" rel="noopener">${e(x.text)}</a>` : e(x.text)}</span></li>`).join('')}</ul>`
    : '<p>Nic nečeká. 🎉</p>';

  const fb = feedback.length ? `<ul class="seznam">${feedback.map((f) => `<li><div class="radek"><span>${stitek(f.vyrizeno ? 'nevi' : f.druh === 'chyba' ? 'chyba' : 'ok', DRUHY[f.druh] || f.druh)} <strong>${e(f.projekt)}</strong> <span class="slabe mala">${e(kdy(f.ts))}${f.stranka ? ` · ${e(f.stranka)}` : ''}</span></span>
${f.vyrizeno ? '<span class="slabe mala">vyřízeno</span>' : `<form class="inline" method="post" action="/feedback/${f.id}/vyrizeno"><button type="submit">Vyřízeno</button></form>`}</div>
<pre>${e(f.zprava)}</pre>${f.email ? `<p class="mala">${odkaz(`mailto:${f.email}`, f.email)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="slabe">Zatím žádná zpětná vazba.</p>';

  const ch = chyby.length ? `<ul class="seznam">${chyby.map((c) => `<li><div class="radek"><span><strong>${e(c.projekt)}</strong> <span class="stitek chyba">${c.pocet}×</span> <span class="slabe mala">poprvé ${e(kdy(c.prvni))}, naposledy ${e(pred(c.posledni, nyni))}</span></span>
<form class="inline" method="post" action="/chyby/${c.id}/vyreseno"><button type="submit">Vyřešeno</button></form></div>
<pre>${e(c.zprava)}</pre><p class="slabe mala">${e(c.zdroj || '')}${c.stranka ? ` · stránka ${e(c.stranka)}` : ''}</p></li>`).join('')}</ul>` : '<p class="slabe">Žádné otevřené chyby z prohlížečů.</p>';

  const inc = incidenty.length ? `<ul class="seznam">${incidenty.map((i) => `<li class="radek"><span>${stitek(i.stav)} <strong>${e(i.projekt)}</strong> ${e(i.popis || '')}</span>
<span class="slabe mala">${e(kdy(i.zacatek))} – ${i.konec ? e(kdy(i.konec)) : '<strong>trvá</strong>'}</span></li>`).join('')}</ul>` : '<p class="slabe">Žádné výpadky za posledních 30 dní.</p>';

  const ud = udalosti.length ? `<ul class="seznam">${udalosti.map((u) => `<li class="radek"><span>${stitek(u.stav === 'ok' ? 'ok' : u.stav === 'info' ? 'nevi' : 'vypadek', u.stav === 'navrat' ? 'vráceno' : u.stav)} <strong>${e(u.projekt)}</strong> ${e(u.druh)} ${e(u.verze || '')} <span class="slabe mala">${e(u.revize || '')}</span>${u.zprava ? `<br><span class="mala">${e(u.zprava)}</span>` : ''}</span>
<span class="slabe mala">${e(kdy(u.ts))}</span></li>`).join('')}</ul>` : '<p class="slabe">Zatím žádné záznamy o nasazení.</p>';

  const ghHtml = github?.repozitare?.length ? `<div class="mrizka">${github.repozitare.map((r) => `<div class="karta"><div class="radek"><h3>${odkaz(`https://github.com/${r.repo}`, r.repo)}</h3>
<span class="slabe mala">${r.commit ? `main ${e(r.commit.sha)} · ${e(pred(r.commit.kdy, nyni))}` : ''}</span></div>
${r.chybi ? '<p class="slabe mala">repozitář nedostupný (token nemá přístup?)</p>' : `<p class="mala">${(r.workflowy || []).map((w) => `<a class="stitek ${e(w.stav)}" href="${e(w.odkaz)}">${e(w.jmeno)}</a>`).join(' ') || '<span class="slabe">žádné běhy</span>'}</p>
<p class="mala"><strong>Pull requesty (${(r.pullRequesty || []).length})</strong>${(r.pullRequesty || []).slice(0, 6).map((p) => `<br>${odkaz(p.odkaz, `#${p.cislo} ${p.nazev}`)}`).join('')}</p>
<p class="mala"><strong>Issues (${(r.issues || []).length})</strong>${(r.issues || []).slice(0, 6).map((i) => `<br>${odkaz(i.odkaz, `#${i.cislo} ${i.nazev}`)}`).join('')}</p>
${r.vydani ? `<p class="slabe mala">vydání ${e(r.vydani.tag)} · ${e(kdy(r.vydani.kdy))}</p>` : ''}`}</div>`).join('')}</div>
<p class="slabe mala">GitHub aktualizováno ${e(pred(github.ts, nyni))}${github.chyba ? ` · chyba: ${e(github.chyba)}` : ''}</p>` : '<p class="slabe">GitHub není propojený (tajemství GITHUB_TOKEN).</p>';

  const srv = servery.length ? `<ul class="seznam">${servery.map((s) => `<li class="radek"><span>${stitek(s.stav, s.text)} <strong>${e(s.zdroj)}</strong></span><span class="slabe mala">poslední signál ${e(pred(s.ts, nyni))}</span>${s.zprava && s.zprava !== 'ok' ? `<pre>${e(s.zprava.slice(0, 600))}</pre>` : ''}</li>`).join('')}</ul>` : '<p class="slabe">Servery zatím neposlaly signál.</p>';

  return stranka(`Projekt manager – ${STAV_TEXT[nejhorsi]}`, `<header class="lista"><div><h1>Projekt manager ${stitek(nejhorsi)}</h1>
<span class="slabe mala">obnovuje se každou minutu · poslední kontrola ${e(pred(data.posledniKontrola, nyni))}</span></div>
<div class="akce"><a class="tlacitko hlavni" href="/export/chyby.md" download title="Všechny chyby (GitHub Actions s logy, weby, servery, nasazení, prohlížeče) v jednom souboru – vlož ho do chatu s AI">Stáhnout chyby (pro AI)</a>
<form class="inline" method="post" action="/zkontrolovat"><button type="submit">Zkontrolovat teď</button></form>
<form class="inline" method="post" action="/odhlaseni"><button type="submit">Odhlásit</button></form></div></header>
<section><h2>Vyžaduje pozornost</h2><div class="karta">${poz}</div></section>
<section><h2>Projekty</h2><div class="mrizka">${projekty.map((x) => kartaProjektu(x.p, x.d, nyni)).join('')}</div></section>
<section id="feedback"><h2>Zpětná vazba</h2><div class="karta">${fb}</div></section>
<section id="chyby"><h2>Chyby z prohlížečů</h2><div class="karta">${ch}</div></section>
<section id="nasazeni"><h2>Nasazení</h2><div class="karta">${ud}</div></section>
<section id="servery"><h2>Servery</h2><div class="karta">${srv}</div></section>
<section id="github"><h2>GitHub</h2>${ghHtml}</section>
<section id="incidenty"><h2>Výpadky (30 dní)</h2><div class="karta">${inc}</div></section>
<p class="slabe mala">Projekt manager ${e(data.verze || '')} · formuláře zpětné vazby: ${projekty.map((x) => odkaz(`/f/${x.p.id}`, x.p.nazev)).join(', ')}</p>`, { obnovit: true });
}

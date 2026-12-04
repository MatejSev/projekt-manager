// ───────────────────────────────────────────────────────────────
// github.js — stav repozitářů: GitHub Actions (main, pull requesty,
// Dependabot, vydání), pull requesty s výsledkem CI, issues, poslední
// commit a vydání; porovnání nasazené verze s main.
//
// Potřebuje tajemství GITHUB_TOKEN: fine-grained token jen pro čtení
// (Actions, Contents, Issues, Pull requests, Metadata) pro sledované
// repozitáře. Bez něj se sekce GitHub v přehledu jen nezobrazí.
// ───────────────────────────────────────────────────────────────
import { zIso } from './cas.js';

const API = 'https://api.github.com';
const SELHANI = new Set(['failure', 'timed_out', 'startup_failure', 'action_required']);
const VERZE_TAG = /^v\d+\.\d+\.\d+/;

const hlavicky = (env) => ({
  authorization: `Bearer ${env.GITHUB_TOKEN}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'Projekt manager/1.0',
});

/** Poslední známý limit GitHub API (z hlaviček odpovědi) – ukazuje se v sekci Systém. */
export const limitApi = { zbyva: null, reset: null };

function zapamatujLimit(r) {
  const zbyva = r.headers.get('x-ratelimit-remaining');
  if (zbyva != null) {
    limitApi.zbyva = Number(zbyva);
    limitApi.reset = Number(r.headers.get('x-ratelimit-reset')) || null;
  }
}

export async function gh(env, cesta) {
  const r = await fetch(`${API}${cesta}`, { headers: hlavicky(env), signal: AbortSignal.timeout(10_000) });
  zapamatujLimit(r);
  if (r.status === 404) { await r.body?.cancel?.(); return null; }
  if (!r.ok) {
    await r.body?.cancel?.();
    const vycerpano = (r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0';
    throw new Error(vycerpano ? 'GitHub: vyčerpaný limit API (zkusím později)' : r.status === 401 ? 'GitHub: neplatný token (GITHUB_TOKEN vypršel?)' : `GitHub ${cesta}: ${r.status}`);
  }
  return r.json();
}

/** Textová odpověď (logy jobů – GitHub přesměruje na dočasný odkaz, fetch ho následuje). */
export async function ghText(env, cesta) {
  const r = await fetch(`${API}${cesta}`, { headers: hlavicky(env), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) { await r.body?.cancel?.(); throw new Error(`HTTP ${r.status}`); }
  return r.text();
}

/** „uv in /. for soupsieve - Update #1748652282“ → „uv in /. for soupsieve“ (Dependabot čísluje každý běh). */
export const normJmeno = (n) => String(n || '').replace(/\s+-\s+Update #\d+$/, '');

export const stavBehu = (b) => (b.status !== 'completed' ? 'bezi'
  : b.conclusion === 'success' || b.conclusion === 'skipped' || b.conclusion === 'neutral' ? 'ok'
    : b.conclusion === 'cancelled' ? 'zruseno' : 'chyba');

const kratce = (b, pr) => ({
  id: b.id,
  jmeno: normJmeno(b.name),
  vetev: b.head_branch || '',
  udalost: b.event,
  stav: stavBehu(b),
  vysledek: b.conclusion || b.status,
  odkaz: b.html_url,
  kdy: zIso(b.updated_at || b.created_at),
  commit: (b.head_sha || '').slice(0, 7),
  ...(pr ? { pr: pr.number, prNazev: pr.title } : {}),
});

/**
 * Rozbor posledních běhů repozitáře (API vrací od nejnovějšího).
 *  workflowy  nejnovější běh každého workflow na main (bez PR a Dependabot) – přehled a upozornění
 *  prCi       větev otevřeného PR → souhrnný stav CI (chyba > běží > ok)
 *  selhane    co je TEĎ červené: nejnovější běh daného workflow a větve selhal a je aktuální
 *             (main: běh na posledním commitu nebo mladší 24 h; otevřené PR; poslední vydání do 7 dní;
 *             Dependabot úlohy do 24 h). Opravené, zavřené a staré se nehlásí.
 */
export function analyzujBehy(behy, { prs = [], hlavniSha = '', nyni = Math.floor(Date.now() / 1000) } = {}) {
  const prPodleVetve = new Map(prs.map((p) => [p.head?.ref, p]));
  const posledni = new Map();
  let vydani = null;
  for (const b of behy || []) {
    const vetev = b.head_branch || '';
    if (VERZE_TAG.test(vetev)) { if (!vydani) vydani = b; continue; }
    const klic = `${normJmeno(b.name)}|${vetev}`;
    if (!posledni.has(klic)) posledni.set(klic, b);
  }
  const workflowy = [];
  const prCi = {};
  const selhane = [];
  const vek = (b) => nyni - zIso(b.updated_at || b.created_at);
  for (const b of posledni.values()) {
    const vetev = b.head_branch || '';
    const pr = prPodleVetve.get(vetev);
    const stav = stavBehu(b);
    if (pr) {
      const pred = prCi[vetev];
      if (!pred || stav === 'chyba' || (stav === 'bezi' && pred !== 'chyba')) prCi[vetev] = stav;
      if (stav === 'chyba' && SELHANI.has(b.conclusion)) selhane.push(kratce(b, pr));
      continue;
    }
    if (vetev !== 'main') continue;                                       // větve zavřených PR
    if (b.event === 'dynamic') {                                          // Dependabot (aktualizace, bezpečnost)
      if (stav === 'chyba' && SELHANI.has(b.conclusion) && vek(b) < 86400) selhane.push(kratce(b));
      continue;
    }
    if (b.event === 'pull_request') continue;
    workflowy.push(kratce(b));
    const aktualni = !hlavniSha || b.head_sha === hlavniSha || vek(b) < 86400;
    if (stav === 'chyba' && SELHANI.has(b.conclusion) && aktualni) selhane.push(kratce(b));
  }
  if (vydani && stavBehu(vydani) === 'chyba' && SELHANI.has(vydani.conclusion) && vek(vydani) < 7 * 86400) selhane.push(kratce(vydani));
  workflowy.sort((a, b) => a.jmeno.localeCompare(b.jmeno, 'cs'));
  return { workflowy, prCi, selhane, vydaniBeh: vydani ? kratce(vydani) : null };
}

/** Zpětně kompatibilní: nejnovější běh každého workflow na main. */
export function shrnBehy(behy) {
  return analyzujBehy((behy || []).map((b) => ({ head_branch: 'main', ...b }))).workflowy;
}

/** Jeden repozitář: běhy (všechny větve), PR s výsledkem CI, issues, poslední commit a vydání. */
export async function stavRepozitare(env, repo, nyni = Math.floor(Date.now() / 1000)) {
  const [behy, pr, issues, commit, vydani] = await Promise.all([
    gh(env, `/repos/${repo}/actions/runs?per_page=100`),
    gh(env, `/repos/${repo}/pulls?state=open&per_page=50`),
    gh(env, `/repos/${repo}/issues?state=open&per_page=50`),
    gh(env, `/repos/${repo}/commits/main`),
    gh(env, `/repos/${repo}/releases/latest`),
  ]);
  if (!behy && !commit) return { repo, chybi: true };
  const a = analyzujBehy(behy?.workflow_runs, { prs: pr || [], hlavniSha: commit?.sha, nyni });
  const pullRequesty = (pr || []).map((p) => ({
    cislo: p.number, nazev: p.title, odkaz: p.html_url, dependabot: p.user?.login === 'dependabot[bot]',
    vetev: p.head?.ref, ci: a.prCi[p.head?.ref] || 'nevi', kdy: zIso(p.created_at),
  }));
  const otevreneIssues = (issues || []).filter((i) => !i.pull_request).map((i) => ({
    cislo: i.number, nazev: i.title, odkaz: i.html_url, stitky: (i.labels || []).map((l) => l.name),
  }));
  return {
    repo,
    workflowy: a.workflowy,
    selhane: a.selhane,
    pullRequesty,
    issues: otevreneIssues,
    commit: commit ? { sha: commit.sha.slice(0, 7), plne: commit.sha, kdy: zIso(commit.commit?.committer?.date), zprava: (commit.commit?.message || '').split('\n')[0].slice(0, 120) } : null,
    vydani: vydani ? { tag: vydani.tag_name, kdy: zIso(vydani.published_at), odkaz: vydani.html_url } : null,
  };
}

/**
 * Běží na webu poslední kód? Porovná nasazený commit s main: když se od něj změnila jen data
 * (`datove` – např. public/data/), je nasazení aktuální.
 * @returns {{aktualni:boolean, pocet:number, od?:number, jenData?:boolean}|null}
 */
export async function porovnejNasazeni(env, repo, revize, datove = []) {
  if (!revize) return null;
  const c = await gh(env, `/repos/${repo}/compare/${revize}...main`);
  if (!c) return null;                                                   // neznámý commit (jiná větev, force-push)
  if (c.status === 'identical' || c.status === 'behind') return { aktualni: true, pocet: 0 };
  const kod = (c.files || []).filter((f) => !datove.some((d) => f.filename.startsWith(d)));
  const prvni = c.commits?.[0]?.commit?.committer?.date;
  return { aktualni: kod.length === 0, jenData: kod.length === 0, pocet: c.ahead_by, od: prvni ? zIso(prvni) : undefined };
}

/**
 * Upozornění na změny: workflow na main nově selhal / zase prošel.
 * @param {object[]} repozitare  nový stav
 * @param {Record<string,string>} predchozi  { "repo|workflow": "ok"|"chyba" }
 */
export function zmenyWorkflow(repozitare, predchozi = {}) {
  const dalsi = { ...predchozi };
  const zmeny = [];
  for (const r of repozitare) {
    for (const w of r.workflowy || []) {
      if (w.stav !== 'ok' && w.stav !== 'chyba') continue;                // běží / zrušeno – počkat
      const klic = `${r.repo}|${w.jmeno}`;
      if (predchozi[klic] && predchozi[klic] !== w.stav) zmeny.push({ repo: r.repo, ...w });
      else if (!predchozi[klic] && w.stav === 'chyba') zmeny.push({ repo: r.repo, ...w });
      dalsi[klic] = w.stav;
    }
  }
  return { zmeny, stav: dalsi };
}

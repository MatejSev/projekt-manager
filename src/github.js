// ───────────────────────────────────────────────────────────────
// github.js — stav repozitářů: GitHub Actions na main, pull requesty,
// issues, poslední commit a vydání.
//
// Potřebuje tajemství GITHUB_TOKEN: fine-grained token jen pro čtení
// (Actions, Contents, Issues, Pull requests, Metadata) pro sledované
// repozitáře. Bez něj se sekce GitHub v přehledu jen nezobrazí.
// ───────────────────────────────────────────────────────────────
import { zIso } from './cas.js';

const API = 'https://api.github.com';

const hlavicky = (env) => ({
  authorization: `Bearer ${env.GITHUB_TOKEN}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'Projekt manager/1.0',
});

export async function gh(env, cesta) {
  const r = await fetch(`${API}${cesta}`, { headers: hlavicky(env), signal: AbortSignal.timeout(10_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${cesta}: ${r.status}`);
  return r.json();
}

/** Textová odpověď (logy jobů – GitHub přesměruje na dočasný odkaz, fetch ho následuje). */
export async function ghText(env, cesta) {
  const r = await fetch(`${API}${cesta}`, { headers: hlavicky(env), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/** Z posledních běhů na main vybere nejnovější běh každého workflow. */
export function shrnBehy(behy) {
  const podleJmena = new Map();
  for (const b of behy || []) {
    if (b.event === 'pull_request' || b.event === 'dynamic') continue;     // Dependabot „Updates“ běží jako dynamic
    if (!podleJmena.has(b.name)) podleJmena.set(b.name, b);              // API vrací od nejnovějšího
  }
  return [...podleJmena.values()].map((b) => ({
    id: b.id,
    jmeno: b.name,
    stav: b.status !== 'completed' ? 'bezi' : b.conclusion === 'success' || b.conclusion === 'skipped' ? 'ok' : b.conclusion === 'cancelled' ? 'zruseno' : 'chyba',
    odkaz: b.html_url,
    kdy: zIso(b.updated_at || b.created_at),
    commit: (b.head_sha || '').slice(0, 7),
  }));
}

/** Jeden repozitář: běhy na main, PR, issues, poslední commit a vydání. */
export async function stavRepozitare(env, repo) {
  const [behy, pr, issues, commit, vydani] = await Promise.all([
    gh(env, `/repos/${repo}/actions/runs?branch=main&per_page=30&exclude_pull_requests=true`),
    gh(env, `/repos/${repo}/pulls?state=open&per_page=50`),
    gh(env, `/repos/${repo}/issues?state=open&per_page=50`),
    gh(env, `/repos/${repo}/commits/main`),
    gh(env, `/repos/${repo}/releases/latest`),
  ]);
  if (!behy && !commit) return { repo, chybi: true };
  const pullRequesty = (pr || []).map((p) => ({
    cislo: p.number, nazev: p.title, odkaz: p.html_url, dependabot: p.user?.login === 'dependabot[bot]',
  }));
  const otevreneIssues = (issues || []).filter((i) => !i.pull_request).map((i) => ({
    cislo: i.number, nazev: i.title, odkaz: i.html_url, stitky: (i.labels || []).map((l) => l.name),
  }));
  return {
    repo,
    workflowy: shrnBehy(behy?.workflow_runs),
    pullRequesty,
    issues: otevreneIssues,
    commit: commit ? { sha: commit.sha.slice(0, 7), kdy: zIso(commit.commit?.committer?.date) } : null,
    vydani: vydani ? { tag: vydani.tag_name, kdy: zIso(vydani.published_at) } : null,
  };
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

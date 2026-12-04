// ───────────────────────────────────────────────────────────────
// export.js — „Stáhnout chyby (pro AI)“: všechno, co je teď špatně,
// v jednom Markdown souboru, který jde rovnou vložit do chatu s AI.
//
//   GitHub Actions: poslední selhaný běh každého workflow (main, otevřené
//                   PR, Dependabot, poslední vydání) + useknutý log
//                   selhaného jobu kolem chyby
//   Projekt manager: weby, servery, nasazení, chyby z prohlížečů,
//                   nahlášené chyby od uživatelů
//
// Limit Workeru zdarma: 50 požadavků ven na jedno spuštění → GitHub
// max. 4 + 4 seznamy + 10 jobů + 10 logů.
// ───────────────────────────────────────────────────────────────
import { analyzujBehy, gh, ghText } from './github.js';
import { kdy, prahaDatum } from './cas.js';
import { PROJEKTY, REPOZITARE } from './projekty.js';
import { souhrn } from './souhrn.js';

const SELHANI = new Set(['failure', 'timed_out', 'startup_failure', 'action_required']);
const MAX_BEHU = 10;

/** Zpětná kompatibilita pro testy: výběr aktuálních selhání (viz analyzujBehy v github.js). */
export function vyberSelhane(behy, otevreneVetve, { hlavniSha = '', nyni } = {}) {
  const prs = [...otevreneVetve].map((v, i) => ({ number: i + 1, title: v, head: { ref: v } }));
  const ids = new Set(analyzujBehy(behy, { prs, hlavniSha, nyni }).selhane.map((x) => x.id));
  return (behy || []).filter((b) => ids.has(b.id));
}

/** Log jobu zkrácený na to podstatné: bez časů a úklidu, okno kolem poslední chyby. */
export function orizniLog(text, { pred = 60, max = 120 } = {}) {
  let radky = String(text || '').split(/\r?\n/)
    .map((r) => r.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 400)); // eslint-disable-line no-control-regex
  const konec = radky.findIndex((r) => /^Post job cleanup\./.test(r));
  if (konec > 0) radky = radky.slice(0, konec);
  radky = radky.filter((r) => !/^##\[(end)?group\]/.test(r));
  let posledniChyba = -1;
  radky.forEach((r, i) => { if (/##\[error\]|\bFAILED\b|\bError\b|npm error|✗/.test(r)) posledniChyba = i; });
  const do_ = posledniChyba >= 0 ? Math.min(radky.length, posledniChyba + 3) : radky.length;
  const od = Math.max(0, do_ - pred - 3);
  const vyrez = radky.slice(od, do_).slice(-max);
  return (od > 0 ? '…\n' : '') + vyrez.join('\n').trim();
}

async function githubCast(env, nyni) {
  if (!env.GITHUB_TOKEN) return ['_GitHub není propojený (tajemství GITHUB_TOKEN) – selhání z Actions tu chybí._'];
  const vybrane = [];
  const chyby = [];
  await Promise.all(REPOZITARE.map(async (repo) => {
    try {
      const [behy, pr, commit] = await Promise.all([
        gh(env, `/repos/${repo}/actions/runs?per_page=100`),
        gh(env, `/repos/${repo}/pulls?state=open&per_page=50`),
        gh(env, `/repos/${repo}/commits/main`),
      ]);
      const podleId = new Map((behy?.workflow_runs || []).map((b) => [b.id, b]));
      const prPodleCisla = new Map((pr || []).map((p) => [p.number, p]));
      for (const s of analyzujBehy(behy?.workflow_runs, { prs: pr || [], hlavniSha: commit?.sha, nyni }).selhane) {
        vybrane.push({ repo, beh: podleId.get(s.id), pr: s.pr ? prPodleCisla.get(s.pr) : null, jmeno: s.jmeno });
      }
    } catch (e) {
      chyby.push(`- ${repo}: nepodařilo se načíst (${e.message})`);
    }
  }));
  vybrane.sort((a, b) => a.repo.localeCompare(b.repo) || b.beh.created_at.localeCompare(a.beh.created_at));
  if (!vybrane.length && !chyby.length) return ['✅ Žádný workflow teď nehlásí chybu (main, otevřené PR, Dependabot, poslední vydání).'];

  const out = [...chyby];
  let repo = '';
  for (const [i, { repo: r, beh, pr, jmeno }] of vybrane.entries()) {
    if (r !== repo) { out.push(`\n### ${r}`); repo = r; }
    const kde = pr ? `PR #${pr.number} „${pr.title}“ (větev \`${beh.head_branch}\`)` : `větev \`${beh.head_branch}\``;
    out.push(`\n#### ${jmeno} – ${kde}`, `- běh: ${beh.html_url} (${beh.event}, commit \`${(beh.head_sha || '').slice(0, 7)}\`, ${kdy(Math.floor(Date.parse(beh.updated_at) / 1000))}, výsledek: ${beh.conclusion})`);
    if (i >= MAX_BEHU) { out.push('- _(log vynechán – limit požadavků; otevři běh na GitHubu)_'); continue; }
    try {
      const jobs = await gh(env, `/repos/${r}/actions/runs/${beh.id}/jobs?filter=latest&per_page=50`);
      const selhane = (jobs?.jobs || []).filter((j) => SELHANI.has(j.conclusion));
      if (!selhane.length) {
        out.push(beh.conclusion === 'startup_failure'
          ? '- workflow se vůbec nespustil (startup_failure): chyba v souboru workflow nebo oprávněních – např. volaný workflow (uses:) chce víc `permissions`, než mu volající job dává'
          : '- žádný job se selháním (běh se nespustil – zkontroluj limit minut Actions)');
        continue;
      }
      for (const [k, job] of selhane.entries()) {
        const kroky = (job.steps || []).filter((s) => SELHANI.has(s.conclusion)).map((s) => s.name);
        out.push(`- **selhal job:** ${job.name}${kroky.length ? ` → krok: ${kroky.join(', ')}` : ''}`);
        if (k > 0) continue;                                     // log jen prvního selhaného jobu (limit požadavků)
        const log = await ghText(env, `/repos/${r}/actions/jobs/${job.id}/logs`).catch((e) => `(log nedostupný: ${e.message})`);
        out.push('', '```text', orizniLog(log), '```');
      }
    } catch (e) {
      out.push(`- (detail nedostupný: ${e.message})`);
    }
  }
  return out;
}

const STAV = { ok: 'v pořádku', varovani: 'varování', vypadek: 'výpadek', nevi: 'neznámý' };

/** Celý soubor. `bezGithubu` = jen data Projekt manageru (rychlé, bez požadavků ven). */
export async function vypisChyb(env, nyni, { bezGithubu = false } = {}) {
  const s = await souhrn(env, nyni);
  const o = [
    `# Chyby k opravě – ${prahaDatum(nyni)} (${kdy(nyni)})`,
    '',
    '> Výpis z Projekt manageru. Projekty mají společný standard repozitářů (docs/REPO-STANDARD.md v každém repu,',
    '> přehled v 00-SPOLECNY-STANDARD.md). Navrhni opravy přímo v kódu / workflow a napiš, co mám spustit.',
    '',
    '## Přehled',
    '',
    '| Projekt | Web | Detail | Nasazení | Server |',
    '|---|---|---|---|---|',
    ...s.projekty.map(({ p, d }) => `| ${p.nazev} (\`${p.repo}\`) | ${STAV[d.stav] || d.stav} | ${(d.kontrola?.detail || []).join('; ').replace(/\|/g, '/')} | ${d.nasazeni?.text || '–'} | ${d.server ? d.server.text : '–'} |`),
    '',
    '## GitHub Actions – selhané běhy',
    ...(bezGithubu ? ['_vynecháno_'] : await githubCast(env, nyni)),
  ];

  const nasazeni = s.udalosti.filter((u) => (u.stav === 'chyba' || u.stav === 'navrat') && nyni - u.ts < 7 * 86400);
  o.push('', '## Nasazení se selháním (7 dní)', '');
  o.push(...(nasazeni.length ? nasazeni.map((u) => `- ${kdy(u.ts)} **${u.projekt}** ${u.stav === 'navrat' ? 'vráceno na předchozí verzi' : 'selhalo'} ${u.verze || ''} ${u.revize || ''}\n\n  \`\`\`text\n  ${String(u.zprava || '').replace(/\n/g, '\n  ')}\n  \`\`\``) : ['- žádné']));

  const servery = s.servery.filter((x) => x.stav !== 'ok');
  o.push('', '## Servery', '');
  o.push(...(servery.length ? servery.map((x) => `- **${x.zdroj}**: ${x.text}, poslední signál ${kdy(x.ts)}${x.zprava && x.zprava !== 'ok' ? `\n\n  \`\`\`text\n  ${x.zprava.slice(0, 1500).replace(/\n/g, '\n  ')}\n  \`\`\`` : ''}`) : ['- vše v pořádku']));

  o.push('', '## Chyby JavaScriptu z prohlížečů (otevřené)', '');
  o.push(...(s.chyby.length ? s.chyby.map((c) => `- **${c.projekt}** ${c.pocet}× (poprvé ${kdy(c.prvni)}, naposledy ${kdy(c.posledni)}): \`${c.zprava}\`${c.zdroj ? ` – ${c.zdroj}` : ''}${c.stranka ? ` – stránka ${c.stranka}` : ''}`) : ['- žádné']));

  const nahlasene = s.feedback.filter((f) => !f.vyrizeno && f.druh === 'chyba');
  o.push('', '## Chyby nahlášené uživateli (nevyřízené)', '');
  o.push(...(nahlasene.length ? nahlasene.map((f) => `- **${f.projekt}** ${kdy(f.ts)}${f.stranka ? ` (${f.stranka})` : ''}: ${f.zprava.replace(/\n/g, ' ')}`) : ['- žádné']));

  const sys = s.system || {};
  const pm = [
    sys.beh && !sys.beh.ok ? `- cron neběží: ${sys.beh.text}` : '',
    ...(sys.cron?.chyby || []).map((c) => `- chyba v posledním běhu cronu: ${c}`),
    sys.ntfy && !sys.ntfy.ok ? `- upozornění (ntfy) se nedaří poslat: ${sys.ntfy.chyba || '?'}` : '',
  ].filter(Boolean);
  if (pm.length) o.push('', '## Projekt manager sám', '', ...pm);

  const vypadky = s.incidenty.filter((i) => !i.konec);
  if (vypadky.length) o.push('', '## Probíhající výpadky', '', ...vypadky.map((i) => `- **${i.projekt}** od ${kdy(i.zacatek)}: ${i.popis || ''}`));
  o.push('', `_Projekty: ${PROJEKTY.map((p) => `${p.nazev} ${p.web}`).join(' · ')}_`, '');
  return o.join('\n');
}

// Projekt manager v prohlížeči: instalace jako aplikace, obnovení přehledu jen když je okno vidět
// (meta refresh v HTML funguje i bez tohoto skriptu).
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// tlačítko „Nainstalovat aplikaci“ (Chrome, Edge, Android); Safari: Sdílet → Přidat na plochu
let instalace = null;
const tlacitko = document.getElementById('instalovat');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  instalace = e;
  if (tlacitko) tlacitko.hidden = false;
});
tlacitko?.addEventListener('click', async () => {
  if (!instalace) return;
  instalace.prompt();
  await instalace.userChoice;
  instalace = null;
  tlacitko.hidden = true;
});

// jednorázová hláška (?ntfy=…) se při obnovení neopakuje
if (location.search) history.replaceState(null, '', location.pathname + location.hash);

// skrytá karta se neobnovuje (šetří baterii); po návratu se přehled hned načte znovu
const meta = document.querySelector('meta[http-equiv="refresh"]');
if (meta) {
  meta.remove();
  let posledni = Date.now();
  const obnov = () => { if (document.visibilityState === 'visible' && Date.now() - posledni > 60_000) location.reload(); };
  setInterval(obnov, 15_000);
  document.addEventListener('visibilitychange', obnov);
  window.addEventListener('focus', () => { posledni = Math.min(posledni, Date.now() - 50_000); obnov(); });
}

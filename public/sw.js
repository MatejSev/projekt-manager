// Service worker Projekt manageru: aplikace jde nainstalovat (počítač i mobil) a bez internetu
// ukáže stránku „offline“ místo chyby prohlížeče. Přehled se NEukládá – data jsou vždy čerstvá.
const CACHE = 'pm-v1';
const OFFLINE = '/offline.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/ikona-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;                       // obrázky, export… jdou rovnou na síť
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});

// Autoparco Casarano - service worker
const CACHE = 'autoparco-v2';
const FILE = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))));
  self.clients.claim();
});
// prima la rete (dati sempre aggiornati), la copia salvata solo se manca la connessione
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request)));
});

// notifiche push
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { titolo: 'Autoparco Casarano', testo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titolo || 'Autoparco Casarano', {
    body: d.testo || '', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: d.url || './#richieste' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(l => {
    for (const c of l) if ('focus' in c) { c.navigate(e.notification.data.url); return c.focus(); }
    return clients.openWindow(e.notification.data.url);
  }));
});

// Goldbach Areal: Offline-Start, Benachrichtigungen und Hintergrund-Prüfung auf neue Angebote.
// Online wird immer zuerst die neueste Version vom Server geholt.
const CACHE = 'goldbach-v10';
const FILES = ['./', './index.html', './data.json', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'gb-state').map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

// Tippen auf eine Benachrichtigung öffnet die App.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.navigate(url).catch(() => {}); return w.focus(); }
    return clients.openWindow(url);
  }));
});

// Installierte App (Chrome/Android): regelmäßig neue Angebote der gefolgten Geschäfte melden.
self.addEventListener('periodicsync', e => { if (e.tag === 'angebote') e.waitUntil(checkOffers()); });
async function checkOffers() {
  const sc = await caches.open('gb-state'), r = await sc.match('state.json');
  if (!r) return;
  const st = await r.json();
  if (!st.follow || !st.follow.length) return;
  let d = null;
  for (const u of st.url || ['data.json']) { try { const x = await fetch(u + '?t=' + Date.now(), { cache: 'no-store' }); if (x.ok) { d = await x.json(); break; } } catch (err) {} }
  if (!d) return;
  const today = new Date().toISOString().slice(0, 10), seen = new Set(st.seen || []);
  for (const m of d.marken || []) {
    if (!st.follow.includes(m.id)) continue;
    for (const a of m.angebote || []) {
      const id = m.id + ':' + a.id;
      if (seen.has(id) || (a.bis && a.bis < today)) continue;
      seen.add(id);
      await self.registration.showNotification((st.lang === 'tr' ? 'Yeni kampanya: ' : 'Neues Angebot: ') + m.name, { body: a.titel, tag: 'off-' + id, icon: 'icons/icon-192.png', data: { url: './#/marke/' + m.id + '/angebote' } });
    }
  }
  st.seen = [...seen].slice(-300);
  await sc.put('state.json', new Response(JSON.stringify(st)));
}

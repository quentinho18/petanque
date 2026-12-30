// Garde tout le jeu sur le téléphone : il s'ouvre ensuite sans internet
const V = 'petanque-18e692ff37', F = ["./", "bowlby-one-400.woff2", "cast.js", "figtree-500.woff2", "figtree-700.woff2", "figtree-800.woff2", "game.js", "garden.js", "icone-180.png", "icone-192.png", "icone-512.png", "index.html", "maj.js", "manifest.webmanifest", "net.js", "scene.js", "son.js", "three.min.js"];
// Les toutes premières versions ne savaient pas se recharger seules : on le fait pour elles
const OLD = ['petanque-4dd99e03fa', 'petanque-549d216d5b', 'petanque-89fabdd145', 'petanque-cde0e70f02'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('petanque-') && n !== V).map(n => caches.delete(n))).then(() => self.clients.claim()).then(() => { if (k.some(n => OLD.includes(n))) setTimeout(() => self.clients.matchAll({ type: 'window' }).then(l => l.forEach(c => c.navigate(c.url))), 50); }))));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === self.location.origin) e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });

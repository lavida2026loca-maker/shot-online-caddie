const CACHE = "caddie-1.2.1";
const FILES = ["./", "style.css", "calc.js", "ocr.js", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "vendor/tesseract.min.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("caddie-") && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Erst Netz, sonst Zwischenspeicher. Die großen, unveränderlichen Dateien in vendor/ zuerst aus dem Speicher.
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const store = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(e.request, c))); } return r; };
  e.respondWith(u.pathname.includes("/vendor/")
    ? caches.match(e.request).then(h => h || fetch(e.request).then(store))
    : fetch(e.request).then(store).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

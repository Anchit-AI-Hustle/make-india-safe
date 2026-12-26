// Keeps the app itself and the emergency numbers usable without a connection.
// API answers are never stored, because they can hold personal data.
const CACHE = "mis-v8";
const FILES = ["./", "styles.css", "app.js", "lib.js", "public.js", "staff.js", "map.js", "icon.svg", "manifest.json", "assets/vendor/leaflet/leaflet.js", "assets/vendor/leaflet/leaflet.css"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url), base = new URL("./", self.location);
  const path = url.pathname.slice(base.pathname.length) || "./";
  if (e.request.method !== "GET" || url.origin !== base.origin || !FILES.includes(path)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

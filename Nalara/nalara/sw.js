const V = "nalara-v1";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./demography.js", "./app.css", "./tool.js", "./app.js", "./nalara.css", "./nalara.js", "./ai.js", "./guide.js", "chart.js", "./md.js", "./theme.css", "./ui.js", "./icons/icon-192.png", "./icons/icon-512.png"];
const CDN = ["unpkg.com", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;                                   // Overpass (POST) selalu langsung ke jaringan
  if (u.pathname.startsWith("/api/")) return;                       // data BPS lewat backend: jangan di-cache
  if (u.hostname.includes("nominatim")) return;                     // data lokasi harus selalu terbaru
  if (r.mode === "navigate") {                                      // halaman: jaringan dulu, cadangan dari cache
    e.respondWith(fetch(r).then((res) => { const cp = res.clone(); caches.open(V).then((c) => c.put("./index.html", cp)); return res; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  if (u.origin !== location.origin && !CDN.includes(u.hostname)) return;   // ubin peta tidak disimpan
  e.respondWith(caches.match(r).then((hit) => {
    const net = fetch(r).then((res) => { if (res.ok || res.type === "opaque") { const cp = res.clone(); caches.open(V).then((c) => c.put(r, cp)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});

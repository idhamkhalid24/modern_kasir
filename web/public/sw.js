const CACHE_PREFIX = "tokopos-assets-";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.resolve());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX))
          .map((k) => caches.delete(k)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Selalu ambil versi, rilis APK, dan brand config terbaru dari GitHub tanpa cache
  if (
    url.pathname.endsWith("/version.json") ||
    url.pathname.endsWith("/app-release.json") ||
    url.pathname.includes("/config/brand.json")
  ) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }

  // Network-first untuk HTML & aset agar update GitHub langsung masuk tanpa hapus data lokal
  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_PREFIX + "v1").then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req)),
  );
});

const cacheName = "7724-6bde1a329ebdc69d";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll([
          "./",
          "./index.html",
          "./game.js",
          "./style.css",
          "./manifest.webmanifest",
          "./icon-64.png",
          "./icon-180.png",
          "./icon-192.png",
          "./icon-512.png",
          "./logo.svg",
        ]),
      ),
  ),
);
self.addEventListener("message", (e) => {
  if (e.data === "activate") self.skipWaiting();
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("7724-") && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope))
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(req, {
        ignoreSearch: req.mode === "navigate",
      });
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok && req.url.includes("/articles/"))
        await cache.put(req, res.clone());
      return res;
    })(),
  );
});

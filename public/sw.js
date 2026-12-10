const CACHE_NAME = "dense-creator-pwa-v13";
const APP_SHELL = [
  "/creator-portal.html",
  "/creator-studio/",
  "/creator-studio/index.html",
  "/creator-studio.html",
  "/index.html",
  "/manifest.webmanifest",
  "/studio-manifest.webmanifest",
  "/app-icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache each available shell resource independently. A single missing or
    // temporarily unavailable asset must not abort the whole service worker install.
    await Promise.allSettled(APP_SHELL.map(async path => {
      const response = await fetch(path, { cache: "reload" });
      if (response.ok) await cache.put(path, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key =>
        (key.startsWith("creator-pwa-") ||
         key.startsWith("dense-pwa-") ||
         key.startsWith("dense-creator-pwa-")) &&
        key !== CACHE_NAME
      )
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return await fetch(request, { cache: "no-store" });
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        const cachedRequest = await cache.match(request);
        if (cachedRequest) return cachedRequest;

        if (url.pathname === "/" || url.pathname === "/index.html") {
          return (await cache.match("/creator-portal.html")) || Response.error();
        }

        // /creator-studio is redirected to /creator-studio/ by Vercel.
        // Cache and serve the actual static directory entry for either form.
        if (url.pathname === "/creator-studio" ||
            url.pathname.startsWith("/creator-studio/") ||
            url.pathname.startsWith("/creator-studio.")) {
          return (await cache.match("/creator-studio/")) ||
            (await cache.match("/creator-studio/index.html")) ||
            (await cache.match("/creator-studio.html")) ||
            Response.error();
        }

        return Response.error();
      }
    })());
  }
});

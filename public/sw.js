const CACHE_NAME = "dense-creator-pwa-v14";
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

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#ffffff">
  <title>You're offline · Dense</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center;
      padding: 24px; background: #fff; color: #191919;
      font: 15px system-ui, sans-serif; }
    main { width: min(420px, 100%); text-align: center; }
    h1 { font-size: 23px; margin: 0 0 10px; }
    p { color: #777; line-height: 1.6; margin: 0 0 22px; }
    a { display: inline-block; padding: 12px 20px; border-radius: 8px;
      background: #191919; color: #fff; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    <h1>You're temporarily offline</h1>
    <p>Dense couldn't load this page. Check your connection, then try again.</p>
    <a href="/">Retry</a>
  </main>
</body>
</html>`;

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      // Cache each available shell resource independently. A single missing or
      // temporarily unavailable asset must not abort the whole service worker install.
      await Promise.allSettled(APP_SHELL.map(async path => {
        const response = await fetch(path, { cache: "reload" });
        if (response.ok) await cache.put(path, response);
      }));
    } catch (error) {
      console.warn("[Dense service worker] Shell precache failed:", error);
    } finally {
      // Activate the new worker even if optional shell resources could not be cached.
      await self.skipWaiting();
    }
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys
        .filter(key =>
          (key.startsWith("creator-pwa-") ||
           key.startsWith("dense-pwa-") ||
           key.startsWith("dense-creator-pwa-")) &&
          key !== CACHE_NAME
        )
        .map(key => caches.delete(key)));
    } finally {
      // Take control of open pages even if old-cache cleanup fails.
      await self.clients.claim();
    }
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
        // A failed cache lookup must never turn a navigation into Response.error().
        try {
          const cache = await caches.open(CACHE_NAME);
          const cachedRequest = await cache.match(request);
          if (cachedRequest) return cachedRequest;

          if (url.pathname === "/" || url.pathname === "/index.html") {
            const portal = await cache.match("/creator-portal.html");
            if (portal) return portal;
          }

          // /creator-studio is redirected to /creator-studio/ by Vercel.
          // Cache and serve the actual static directory entry for either form.
          if (url.pathname === "/creator-studio" ||
              url.pathname.startsWith("/creator-studio/") ||
              url.pathname.startsWith("/creator-studio.")) {
            const studio =
              (await cache.match("/creator-studio/")) ||
              (await cache.match("/creator-studio/index.html")) ||
              (await cache.match("/creator-studio.html"));
            if (studio) return studio;
          }
        } catch (cacheError) {
          console.warn("[Dense service worker] Navigation cache lookup failed:", cacheError);
        }

        // Always return a valid HTML navigation response when network and cache fail.
        return offlineResponse();
      }
    })());
  }
});

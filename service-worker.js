const CACHE_NAME = "gke-shell-v6";
const APP_SHELL = [
  "/",
  "/index.html",
  "/research.html",
  "/assets/js/research-archive.js",
  "/offline.html",
  "/schoolpay.html",
  "/schoolpay-parent.html",
  "/assets/css/style.css",
  "/assets/js/site.js",
  "/assets/js/schoolpay.js",
  "/assets/js/referral.js",
  "/assets/js/schoolpay-parent.js",
  "/assets/images/gke-app-icon.svg"
];
const SAFE_NAVIGATION_PATHS = new Set([
  "/", "/index.html", "/research.html", "/offline.html", "/schoolpay.html", "/schoolpay-parent.html"
]);
const NEVER_CACHE_PREFIXES = [
  "/api/", "/admin", "/account", "/publisher", "/affiliate-access",
  "/forgot-password", "/reset-password", "/business-intelligence-admin"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("gke-shell-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Never intercept APIs or cache authentication, private records or user-specific responses.
  if (NEVER_CACHE_PREFIXES.some(prefix => url.pathname.startsWith(prefix))) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && SAFE_NAVIGATION_PATHS.has(url.pathname)) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(url.pathname, response.clone());
        }
        return response;
      } catch {
        if (SAFE_NAVIGATION_PATHS.has(url.pathname)) {
          const cached = await caches.match(url.pathname);
          if (cached) return cached;
        }
        return (await caches.match("/offline.html")) ||
          new Response("You are offline. Reconnect and reload SchoolPay.", {
            status: 503, headers: { "content-type": "text/plain; charset=utf-8" }
          });
      }
    })());
    return;
  }

  const isAppAsset = /\.(?:css|js|svg|png|webp|woff2?)$/i.test(url.pathname);
  if (!isAppAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) {
      fetch(request).then(response => {
        if (response.ok && response.type === "basic") cache.put(request, response.clone());
      }).catch(() => {});
      return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") await cache.put(request, response.clone());
      return response;
    } catch {
      return new Response("", { status: 503 });
    }
  })());
});

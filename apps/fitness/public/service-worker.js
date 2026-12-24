// @ts-nocheck -- ServiceWorkerGlobalScope is a separate lib from DOM.
const cacheName = "sj-fitness-v13";
const appShell = [
  "./",
  "./app.html",
  "./styles.css",
  "./sj-ui/index.css",
  "./sj-ui/tokens.css",
  "./sj-ui/components.css",
  "./sj-chrome.js",
  "./utils.js",
  "./hevy-import.js",
  "./data.js",
  "./store.js",
  "./timers.js",
  "./analytics.js",
  "./render.js",
  "./events.js",
  "./progress-daily.js",
  "./sync.js",
  "./app.js",
  "./manifest.webmanifest",
  "./assets/court-course.svg",
  "./assets/app-icon.svg",
  "./fonts/Archivo-latin-400.woff2",
  "./fonts/Archivo-latin-600.woff2",
  "./fonts/Archivo-latin-800.woff2",
];

function shouldBypass(request) {
  if (request.method !== "GET") return true;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return true;
  return url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/");
}

function isShellRequest(request) {
  const url = new URL(request.url);
  const path = url.pathname;
  return (
    path === "/" ||
    path.endsWith("/app.html") ||
    path.endsWith(".css") ||
    path.endsWith(".js") ||
    path.endsWith(".webmanifest")
  );
}

function isCacheable(response) {
  return Boolean(response && response.ok && !response.redirected);
}

function precache(cache, url) {
  return fetch(url, { cache: "no-store", redirect: "manual" })
    .then((response) => {
      if (isCacheable(response)) return cache.put(url, response);
    })
    .catch(() => undefined);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => Promise.all(appShell.map((url) => precache(cache, url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== cacheName).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (shouldBypass(event.request)) return;
  if (isShellRequest(event.request)) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (isCacheable(response)) {
            const copy = response.clone();
            caches.open(cacheName).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ||
        fetch(event.request).then((response) => {
          if (isCacheable(response)) {
            const copy = response.clone();
            caches.open(cacheName).then((cache) => cache.put(event.request, copy));
          }
          return response;
        }),
    ),
  );
});

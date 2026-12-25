"use strict";
/* ImageStow offline shell. Network-first for pages/code so a new release is
   never masked by a stale cache; cache is only the offline fallback.
   Bump CACHE when the shell list changes. */
const CACHE = "imagestow-shell-v2";
const SHELL = ["./", "./styles.css", "./app.js", "./tools-data.js", "./manifest.json", "./icon-192.png", "./icon-512.png", "./favicon.ico"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(resp => {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      }
      return resp;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match("./", { ignoreSearch: true })))
  );
});

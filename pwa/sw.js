// Turbo Tides offline cache. Network first, so an online launch always gets
// the newest game; the last good copy keeps it playable with no internet.
const CACHE = "turbo-tides";
const CORE = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const fresh = (request) =>
  Promise.race([
    fetch(request, { cache: "no-store" }),
    new Promise((_, reject) => setTimeout(() => reject(Error("slow")), 5000)),
  ]);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;
  const key = request.mode === "navigate" ? "./" : request;
  event.respondWith(
    fresh(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(
            caches.open(CACHE).then((cache) => cache.put(key, copy)),
          );
        }
        return response;
      })
      .catch(() =>
        caches.match(key).then((hit) => hit || caches.match("./")),
      ),
  );
});

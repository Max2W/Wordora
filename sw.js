// Offline support: the app shell is cached; the word list is fetched fresh
// when online and falls back to the last copy when offline.
const VERSION = "v5";
const SHELL = `dw-shell-${VERSION}`;
const DATA = "dw-data";
const SHELL_FILES = [
  "./",
  "index.html",
  "styles.css?v=5",
  "app.js?v=5",
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("dw-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // recordings: let Safari load them itself (it asks for byte ranges)
  if (url.pathname.includes("/audio/") && url.pathname.endsWith(".mp3")) return;

  if (url.pathname.endsWith("/data/words.json")) {
    // network first, so new words show up; cached copy when offline
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(DATA).then((c) => c.put("words.json", copy));
        }
        return res;
      }).catch(() => caches.open(DATA).then((c) => c.match("words.json")))
        .then((res) => res || new Response('{"days":[]}', { headers: { "Content-Type": "application/json" } }))
    );
    return;
  }

  // app shell: network first (checking with the server, past the browser's
  // own cache), so fixes show up on the next open; cached copy offline
  event.respondWith(
    fetch(req.url, { cache: "no-cache", credentials: "same-origin" }).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(SHELL).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined))
      .then((hit) => hit || Response.error()))
  );
});

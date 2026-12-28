/* OperatorBench service worker: offline-first shell, network-first data. Never touches Sentry. */
var CACHE = "operatorbench-shell-v19";
var SHELL = [
  "./",
  "./styles.css",
  "./app.js",
  "./grader.js",
  "./snapshot-card.js",
  "./fix-my-bot.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./assets/operatorbench_mark.svg",
  "./assets/operatorbench_wordmark_dark.svg",
  "./assets/operatorbench_isu_co_lockup_dark.png",
  "./assets/operatorbench_og_1280x640.png",
  "./assets/fonts/Inter-Variable.ttf",
  "./assets/fonts/SpaceGrotesk-Variable.ttf",
  "./assets/fonts/JetBrainsMono-Variable.ttf",
  "./data/tasks_v1.json",
  "./data/prompt_pack_v1.md",
  "./data/baseline_open_bot_v1.json",
  "./data/grok_history_v1.json",
  "./data/leaderboard_v10.json",
  "./data/leaderboard_v11.json",
  "./SPEC_OB1.md",
  "./ob1_schema.json"
];

// A cached copy stored through a redirect (for example /index.html -> / on static hosts)
// cannot be returned for a navigation. Rebuild it as a plain, non-redirected response.
function cleanShell(res) {
  if (!res) return null;
  if (!res.redirected) return res;
  if (!res.ok) return null;
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () { return null; }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (/(^|\.)sentry-cdn\.com$/.test(url.hostname) || /(^|\.)sentry\.io$/.test(url.hostname)) return;
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    // Network-first for page loads. Only when the network fails (offline) serve the cached shell.
    // Navigation responses are never written to the cache, so OB2-05 stays closed.
    event.respondWith(fetch(req, { redirect: "manual" }).catch(function () {
      return caches.open(CACHE).then(function (c) {
        return c.match("./", { ignoreSearch: true }).then(function (hit) {
          return cleanShell(hit);
        }).then(function (hit) {
          if (hit) return hit;
          return c.match("./index.html", { ignoreSearch: true }).then(function (alt) {
            return cleanShell(alt);
          });
        });
      }).then(function (hit) { return hit || Response.error(); });
    }));
    return;
  }
  if (url.search) return;

  var isData = /\/data\/[^/]+\.(json|md)$/.test(url.pathname);
  if (isData) {
    event.respondWith(fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || Response.error(); });
    }));
    return;
  }

  event.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && res.ok && res.type === "basic") {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      if (req.mode === "navigate") return caches.match("./").then(function (hit) { return cleanShell(hit) || Response.error(); });
      return Response.error();
    });
  }));
});

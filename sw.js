/* 노비서 서비스 워커: 앱 파일을 저장해 두어 빨리 열리고, 인터넷이 없어도 열린다.
   Google 서버로 가는 요청은 건드리지 않는다. */
const VER = "nori-v52";
const SHELL = ["./", "index.html", "config.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  /* 먼저 새 파일을 받아 보고, 안 되면 저장해 둔 것을 쓴다. */
  /* GitHub Pages는 브라우저에 10분간 캐시하라고 알려서, 배포 직후에도 옛 화면이 보일 수 있다. no-cache로 매번 새로 확인한다. */
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) { const c = r.clone(); caches.open(VER).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
/* 관심종목 알림(웹 푸시): GitHub Actions가 보낸다. 앱이 닫혀 있어도 뜬다. */
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "노비서", { body: d.body || "", tag: d.tag || undefined, icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { url: d.url || "./" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    if (url) {
      const c = cs.find(x => x.url.startsWith(self.registration.scope));
      if (c) return c.focus().then(w => { (w || c).postMessage({ nori: "open", url }); });
      return self.clients.openWindow(url);
    }
    return cs.length ? cs[0].focus() : self.clients.openWindow("./");
  }));
});

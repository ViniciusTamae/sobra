// Service worker do Sobra: só mostra /offline.html quando uma página não abre por falta de internet.
// Não guarda NENHUM dado: nada de API, páginas com gastos ou respostas do servidor no cache.
const CACHE = "sobra-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return; // o resto vai direto para a rede, sem cache
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});

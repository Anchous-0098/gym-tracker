// Офлайн-режим: сразу отдаём копию из кэша, а в фоне скачиваем свежую.
// Новые файлы включаются все вместе при следующем запуске, чтобы старые и новые не смешались.
// Добавляешь файл в FILES — увеличь номер в CACHE.
const CACHE = 'podhody-hero-v2'; // кэш тоже общий: приставка не должна совпадать с соседними сайтами
const NEXT = `${CACHE}-next`;
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'body.js', 'store.js', 'workout.js', 'game.js', 'hero.js', 'platform.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'heroes/eyes-color.jpg', 'heroes/female.bin', 'heroes/hair-female-color.jpg', 'heroes/hair-male-color.jpg', 'heroes/male.bin', 'heroes/moves.bin', 'heroes/peasant-color.jpg', 'heroes/peasant-normal.jpg', 'heroes/peasant-orm.jpg', 'heroes/ranger-color.jpg', 'heroes/ranger-normal.jpg', 'heroes/ranger-orm.jpg', 'heroes/skin-female-color.jpg', 'heroes/skin-female-normal.jpg', 'heroes/skin-male-color.jpg', 'heroes/skin-male-normal.jpg'];

/** addAll записывает либо все файлы, либо ни одного. */
const download = async (name) =>
  (await caches.open(name)).addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));

/** Переносит скачанный набор в рабочий кэш. Если прервать на середине, следующий запуск повторит перенос. */
async function useNext() {
  const next = await caches.open(NEXT);
  const requests = await next.keys();
  if (!requests.length) return;
  const cache = await caches.open(CACHE);
  await Promise.all(requests.map(async (r) => cache.put(r, await next.match(r))));
  await caches.delete(NEXT);
}

const answer = async (request) => (await (await caches.open(CACHE)).match(request)) ?? fetch(request);

self.addEventListener('install', (e) => {
  e.waitUntil(download(CACHE).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('podhody-hero-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.mode !== 'navigate') { e.respondWith(answer(e.request)); return; }
  const ready = useNext().catch(() => {});
  e.respondWith(ready.then(() => answer(e.request)));
  e.waitUntil(ready.then(() => download(NEXT)).catch(() => { /* нет сети: остаёмся на текущей версии */ }));
});

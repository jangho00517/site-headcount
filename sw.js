/* 현장별 작업인원 — 오프라인 서비스워커
 * 현장 통신이 약해도 앱이 바로 열리고 입력되도록 앱 껍데기를 기기에 캐시한다.
 * 앱을 수정해 배포하면 아래 VERSION을 올리면 기존 캐시가 정리된다.
 */
const VERSION = 'site-headcount-v1.4.0-2';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './xlsx.full.min.js',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(VERSION);
    // 한 파일이 없어도 나머지는 캐시되도록 개별로 담는다
    await Promise.all(CORE.map(function (url) {
      return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.map(function (k) {
      if (k !== VERSION) return caches.delete(k);
    }));
    await self.clients.claim();
  })());
});

self.addEventListener('message', function (event) {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'VERSION' && event.source) {
    event.source.postMessage({ type: 'VERSION', version: VERSION });
  }
});

async function staleWhileRevalidate(request, fallbackUrl) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then(function (res) {
    if (res && res.ok) cache.put(request, res.clone()).catch(function () {});
    return res;
  }).catch(function () { return null; });
  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  if (fallbackUrl) {
    const fb = await cache.match(fallbackUrl, { ignoreSearch: true });
    if (fb) return fb;
  }
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>오프라인</title><body style="font:16px/1.6 -apple-system,sans-serif;padding:32px;background:#f1ede3;color:#15171a">' +
    '<h1 style="font-size:18px">아직 저장된 화면이 없습니다</h1>' +
    '<p style="color:#54585d">인터넷에 한 번 연결해 앱을 열어 두면, 그 다음부터는 통신이 없어도 열립니다.</p>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 200 }
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    fetch(request).then(function (res) {
      if (res && res.ok) cache.put(request, res.clone()).catch(function () {});
    }).catch(function () {});
    return cached;
  }
  try {
    const res = await fetch(request);
    if (res && res.ok) cache.put(request, res.clone()).catch(function () {});
    return res;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'offline' });
  }
}

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;                       // 시트 동기화 POST 등은 그대로 통과

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;        // 외부 도메인은 캐시하지 않음

  if (req.mode === 'navigate') {
    event.respondWith(staleWhileRevalidate(req, './index.html'));
    return;
  }
  if (/\.(png|jpg|jpeg|svg|webp|ico|json|css|js|woff2?)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req, './index.html'));
});

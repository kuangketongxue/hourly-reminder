/* 自习座钟 · 离线缓存（v6.5.0，2026-12-12）
 * 为什么加：页面自己写着「离线可用」，但之前没有任何 Service Worker，断网刷新
 * 得到的是浏览器自带错误页（线上 HTML 是 max-age=0, must-revalidate）。
 *
 * 策略按内容性质分两档：
 *   · 导航请求（打开页面）→ 网络优先，2.5 秒拿不到就回缓存。
 *     页面几乎每天在改，必须优先拿新的；但断网时要有东西可看。
 *   · 静态资源（logo / 背景图）→ 缓存优先，后台顺手更新。
 *     这两张图几乎不变，没必要每次回源。
 */
/* ⚠️ 每次发版都必须同步改这一行：缓存名跟着版本走，activate 才会把上一个版本的
 * hr-shell-* 删掉。v6.11.0 漏改过一次（VER 停在 v6.10.0）—— 网络慢到 2.5 秒导航超时，
 * 用户拿到的就是上一版的整页缓存，看起来跟「改了没生效」一模一样。 */
const VER = 'v6.13.0';
const CACHE = 'hr-shell-' + VER;
const ASSETS = ['./', './index.html', './logo.png', './背景图片.webp'];
const NAV_TIMEOUT = 2500;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      /* 逐个 add + allSettled：addAll 有一个 404 就整批不入缓存 */
      .then((c) => Promise.allSettled(ASSETS.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.indexOf('hr-shell-') === 0 && k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function timeout(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;      /* 跨域（B 站跳转等）不插手 */

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const net = fetch(req).catch(() => null);
      const win = await Promise.race([net, timeout(NAV_TIMEOUT)]);
      if (win && win.ok) return win;
      const cached = await caches.match('./index.html');
      if (cached) return cached;
      const late = await net;
      if (late) return late;
      return new Response('离线且没有缓存：请先联网打开一次本页', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })());
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => new Response('', { status: 504 }));
    })
  );
});

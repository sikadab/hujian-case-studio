/* 护见 · 个案生产机的 Service Worker
 *
 * 设计取舍：
 *   1. **网络优先**。这个站经常在更新，缓存优先会让用户卡在旧版本上，
 *      前面已经出现过「代码改了、页面还是老样子」的排查成本。
 *      所以联网时永远先取网络，只有请求失败才回退缓存。
 *   2. **只碰同源 GET**。模型接口是跨域的，绝对不能进缓存，否则会把
 *      带密钥的响应写到磁盘上。
 *   3. PRECACHE 是手写的清单。scripts/verify-pwa.cjs 会拿 assets/ 目录
 *      逐个核对，漏一个文件就报错，避免「离线打开一片空白」。
 */

// 改了 PRECACHE 清单就顺手改 VERSION：老缓存是另一把钥匙，不会和新的混在一起。
const VERSION = 'v7';
const CACHE = `hujian-${VERSION}`;

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/autofill.js',
  './assets/blocks.js',
  './assets/core.js',
  './assets/data.js',
  './assets/docx.js',
  './assets/dsh-bridge.js',
  './assets/engine.js',
  './assets/importer.js',
  './assets/journey-data.js',
  './assets/journey-view.js',
  './assets/llm.js',
  './assets/mods.js',
  './assets/parser.js',
  './assets/patch.js',
  './assets/pwa.js',
  './assets/report-actions.js',
  './assets/report-history.js',
  './assets/report-view.js',
  './assets/save-file.js',
  './assets/virtual.js',
  './assets/mini.js',
  './assets/mini.css',
  './assets/styles.css',
  './assets/extensions.css',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  // 单个文件 404 不能让整次安装失败，否则 SW 永远装不上；逐个 add 并忽略失败
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('hujian-') && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // 跨域（模型接口、任何 CDN）一律不拦
  if (url.origin !== self.location.origin) return;

  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    // 只缓存成功的基本资源；204/206 之类不写
    if (fresh && fresh.ok && fresh.status === 200) {
      cache.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (error) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    // 导航请求离线时退回首页，至少让 App 壳能起来
    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html') || await cache.match('./');
      if (shell) return shell;
    }
    throw error;
  }
}


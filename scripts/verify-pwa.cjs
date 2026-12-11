/* PWA 验收：manifest 可读且字段齐全、图标可下载、SW 能装上并接管、
 * 断网后仍能打开、离线清单不漏文件。
 * 用真实浏览器 + 真实 HTTP，不信任源码里的字符串。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function serve() {
  return http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('nf'); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
}

const oks = [];
const fails = [];
function check(name, cond, detail) {
  if (cond) oks.push(name);
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
}

(async () => {
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;

  /* ---------- A. manifest 与图标（纯 HTTP 层） ---------- */
  const manRes = await fetch(`${ORIGIN}/manifest.webmanifest`);
  const manType = manRes.headers.get('content-type') || '';
  const man = await manRes.json().catch(() => null);
  check('manifest 返回 200', manRes.status === 200, String(manRes.status));
  check('manifest 的 Content-Type 是 application/manifest+json', /application\/manifest\+json/.test(manType), manType);
  check('manifest 是合法 JSON 且有应用名', Boolean(man?.name && man?.short_name), JSON.stringify(man?.name || null));
  check('manifest 声明独立窗口显示', man?.display === 'standalone', String(man?.display));
  check('manifest 声明 start_url 与 scope', Boolean(man?.start_url && man?.scope), `${man?.start_url} / ${man?.scope}`);

  const icons = Array.isArray(man?.icons) ? man.icons : [];
  const sizes = icons.map((i) => i.sizes);
  check('manifest 含 192 与 512 图标', sizes.includes('192x192') && sizes.includes('512x512'), sizes.join(' | '));
  check('manifest 含 maskable 图标', icons.some((i) => String(i.purpose || '').includes('maskable')), sizes.join(' | '));

  for (const icon of icons) {
    const url = new URL(icon.src, `${ORIGIN}/manifest.webmanifest`).toString();
    const r = await fetch(url);
    const type = r.headers.get('content-type') || '';
    const ok = r.status === 200 && /^image\//.test(type);
    check(`图标可下载：${icon.src}`, ok, `status=${r.status} type=${type}`);
  }

  /* ---------- B. 离线清单不能漏文件 ---------- */
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const precache = [...swText.matchAll(/'(\.\/[^']+)'/g)].map((m) => m[1]);
  const assetDir = path.join(ROOT, 'assets');
  const shouldHave = fs.readdirSync(assetDir)
    .filter((f) => /\.(js|css)$/.test(f))
    .map((f) => `./assets/${f}`)
    .concat(fs.readdirSync(path.join(assetDir, 'icons')).map((f) => `./assets/icons/${f}`));
  const missing = shouldHave.filter((f) => !precache.includes(f));
  check('SW 的离线清单覆盖 assets 下全部脚本与样式', missing.length === 0, missing.join(' | '));

  /* ---------- C. 浏览器里注册、接管、离线可用 ---------- */
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1200);

  const swState = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return { supported: false };
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return { supported: true, registered: false };
    // 等它变成 active，最多 6 秒
    const deadline = Date.now() + 6000;
    let worker = reg.installing || reg.waiting || reg.active;
    while (worker && worker.state !== 'activated' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 120));
      worker = reg.installing || reg.waiting || reg.active;
    }
    return {
      supported: true,
      registered: true,
      state: worker?.state || null,
      scope: reg.scope,
      controller: Boolean(navigator.serviceWorker.controller)
    };
  });
  check('浏览器支持并注册了 Service Worker', swState.registered === true, JSON.stringify(swState));
  check('Service Worker 已激活', swState.state === 'activated', String(swState.state));
  check('Service Worker 作用域覆盖整站', String(swState.scope || '').endsWith('/'), String(swState.scope));

  // 刷新一次，让已激活的 SW 接管当前页
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(900);
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  check('刷新后页面已被 SW 接管（具备离线能力）', controlled === true, String(controlled));

  // 先正常生成一次，确保资源都进过缓存
  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    A.loadExample();
    await new Promise((r) => setTimeout(r, 200));
    A.parse();
    await new Promise((r) => setTimeout(r, 200));
    await A.generate();
  });
  await page.waitForTimeout(1500);

  /* ---------- D. 断网后仍能打开 ---------- */
  await context.setOffline(true);
  let offlineOk = true;
  let offlineDetail = '';
  try {
    await page.reload({ waitUntil: 'load', timeout: 15000 });
    await page.waitForTimeout(800);
    const shell = await page.evaluate(() => ({
      textLen: (document.body.innerText || '').trim().length,
      hasApp: Boolean(document.querySelector('#app')?.innerHTML.trim()),
      title: document.title
    }));
    offlineOk = shell.hasApp && shell.textLen > 20;
    offlineDetail = `标题=${shell.title} 文本长度=${shell.textLen}`;
  } catch (e) {
    offlineOk = false;
    offlineDetail = String(e).slice(0, 160);
  }
  check('断网后重新打开仍能渲染应用外壳', offlineOk, offlineDetail);
  await context.setOffline(false);

  check('整个流程没有 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  server.close();

  console.log('\n=== 通过 ===');
  oks.forEach((s) => console.log('  ✓ ' + s));
  if (fails.length) {
    console.log('\n=== 未通过 ===');
    fails.forEach((s) => console.log('  ✗ ' + s));
    process.exitCode = 1;
  } else {
    console.log(`\n全部 ${oks.length} 项通过`);
  }
})().catch((err) => { console.error(err); process.exit(1); });

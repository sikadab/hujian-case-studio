/* 验「运行时报错归到哪个补丁」——之前 patchOwners 展开时 name 被覆盖，
 * 导致报错永远归不到补丁上。这个脚本专门盯这条。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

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

const BOOM = {
  api: 1, id: 'demo-boom', name: '会炸的补丁', version: '1.0.0',
  notes: '故意在 getCaseTitle 里抛错，看错误归到谁头上',
  source: "export default {\n  'engine:getCaseTitle': () => { throw new Error('故意炸一下'); },\n};\n"
};
const OK = {
  api: 1, id: 'demo-ok', name: '正常的补丁', version: '1.0.0',
  notes: '一个不炸的补丁，用来确认错误不会串到它头上',
  source: "export default {\n  'engine:getReportNumber': (orig, ...args) => orig(...args),\n};\n"
};

(async () => {
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 950 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(600);

  const out = await page.evaluate(async ({ boom, ok }) => {
    const P = await import('/assets/patch.js');
    const V = await import('/assets/report-view.js');
    const E = await import('/assets/engine.js');
    localStorage.removeItem('hujian-patches@1');

    // 导入并接受两个补丁
    for (const raw of [boom, ok]) {
      const r = P.importPatch(raw);
      if (!r.ok) return { setupError: r.error || r.message };
      const a = P.acceptPatch(r.patch.id);
      if (!a.ok) return { setupError: a.error };
    }
    const loaded = await P.reloadPatches();
    const owners = P.patchOwners();

    // 触发一次报错：调被补丁接管的那条
    let threw = null;
    try { E.getCaseTitle({ profile: { diagnosis: 'x' } }, {}); } catch (e) { threw = e.message; }

    const errs = P.patchErrors();
    V.renderShell();
    // 切到设置页
    const nav = document.querySelector('[data-nav="settings"], [data-page="settings"]');
    if (nav) nav.click();

    return {
      loaded: loaded.loaded,
      loadFailures: loaded.failures,
      owners,
      threw,
      errs,
      errorbar: document.querySelector('.patch-errorbar')?.textContent?.trim().replace(/\s+/g, ' ') || '(没有错误条)'
    };
  }, { boom: BOOM, ok: OK });

  out.pageErrors = errors;
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  server.close();
})();


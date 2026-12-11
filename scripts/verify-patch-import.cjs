/* 导入两种格式：包好的 JSON，和直接的 .js 源码。
 * 走的是真实的文件选择控件，不是直接调 importPatch，验的是「用户手上那个文件能不能进来」。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'patch-import-'));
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

const asJson = path.join(TMP, '标题润色.json');
fs.writeFileSync(asJson, JSON.stringify({
  api: 1, id: 'demo-json', name: '标题润色', version: '1.2.0',
  notes: '把「一例性」改成「一例」',
  source: "export default {\n  'engine:getCaseTitle': (orig, data, ctx) => orig(data, ctx).replace('一例性', '一例'),\n};\n"
}, null, 2), 'utf8');

const asJs = path.join(TMP, '措施补充.js');
fs.writeFileSync(asJs,
  "export default {\n  'engine:getSuggestions': (orig, ...args) => orig(...args),\n};\n", 'utf8');

const badFile = path.join(TMP, '坏文件.json');
fs.writeFileSync(badFile, 'not json at all {{{', 'utf8');

(async () => {
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  await page.evaluate(() => localStorage.removeItem('hujian-patches@1'));
  await page.reload();
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const nav = document.querySelector('[data-nav="settings"], [data-page="settings"]');
    if (nav) nav.click();
  });
  await page.waitForTimeout(400);

  const out = {};

  // 通过真实的文件选择上传 JSON
  const fileInput = await page.$('#patch-file');
  await fileInput.setInputFiles(asJson);
  await page.waitForTimeout(600);
  out.json = await page.evaluate(() => {
    const r = document.querySelector('.patch-review');
    return { name: r?.querySelector('strong')?.textContent || '', pending: !!r };
  });

  // 再传一个 .js
  await (await page.$('#patch-file')).setInputFiles(asJs);
  await page.waitForTimeout(600);
  out.js = await page.evaluate(() => {
    const names = [...document.querySelectorAll('.patch-review > .patch-review-head > strong')].map((n) => n.textContent);
    return { count: names.length, names };
  });

  // 坏文件必须被拒绝、且不留下半截
  await (await page.$('#patch-file')).setInputFiles(badFile);
  await page.waitForTimeout(600);
  out.bad = await page.evaluate(() => {
    const names = [...document.querySelectorAll('.patch-review > .patch-review-head > strong')].map((n) => n.textContent);
    const toastEl = document.querySelector('.toast, [class*="toast"]');
    return { count: names.length, toast: toastEl?.textContent?.trim() || '(未捕获到提示)' };
  });

  out.pageErrors = errors;
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  server.close();
  fs.rmSync(TMP, { recursive: true, force: true });
})();

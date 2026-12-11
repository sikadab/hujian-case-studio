/* 导出 buildReport 产物的字段清单，供格式改造前确认可用数据 */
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

(async () => {
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(500);

  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    A.loadExample();
  });
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    A.parse();
  });
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    await A.generate();
  });
  await page.waitForTimeout(1500);

  const dump = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const r = C.state.report || {};
    const shape = {};
    Object.keys(r).forEach((k) => {
      const v = r[k];
      if (Array.isArray(v)) {
        shape[k] = { kind: 'array', n: v.length, first: v[0] };
      } else if (v && typeof v === 'object') {
        shape[k] = { kind: 'object', keys: Object.keys(v) };
      } else {
        shape[k] = { kind: typeof v, value: typeof v === 'string' ? v.slice(0, 80) : v };
      }
    });
    return { shape, hasBlocks: Array.isArray(C.state.blocks) ? C.state.blocks.length : -1 };
  });

  const outDir = path.join(__dirname, '..', '..', 'tmp');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'model.json'), JSON.stringify(dump, null, 2), 'utf8');

  console.log('report 字段：');
  Object.entries(dump.shape).forEach(([k, v]) => {
    if (v.kind === 'array') console.log(`  ${k}: array(${v.n}) first=${String(JSON.stringify(v.first)).slice(0, 140)}`);
    else if (v.kind === 'object') console.log(`  ${k}: object{${(v.keys || []).join(', ')}}`);
    else console.log(`  ${k}: ${v.kind} = ${JSON.stringify(v.value).slice(0, 100)}`);
  });
  console.log('blocks:', dump.hasBlocks);
  console.log('页面错误:', errors.length ? errors.join(' | ') : '(无)');

  await browser.close();
  server.close();
})();

/* 截两张图：报告页的版本工具条 + AI 修改模块的版本下拉 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, '..', '..', 'tmp', 'shots');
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
  fs.mkdirSync(OUT, { recursive: true });
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(600);

  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    A.loadExample();
  });
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    await A.generate();
  });
  await page.waitForTimeout(1200);

  // 造 4 个版本，让版本下拉有内容可看
  await page.evaluate(async () => {
    const H = await import('/assets/report-history.js');
    const C = await import('/assets/core.js');
    const labels = [['手动编辑：调整评估段', 'manual'], ['AI 修改：加强讨论', 'ai'], ['文字编辑：改错字', 'edit']];
    labels.forEach(([l, k]) => {
      const b = C.state.blocks.find((x) => x.type === 'p');
      if (b) b.text = b.text + '（已改）';
      H.pushVersion(l, k);
    });
  });
  await page.waitForTimeout(400);

  // 报告页顶部工具条
  await page.screenshot({ path: path.join(OUT, 'ver-toolbar.png'), clip: { x: 208, y: 0, width: 1072, height: 320 } });

  // 版本历史面板
  await page.click('[data-action="toggle-versions"]');
  await page.waitForTimeout(500);
  const panel = await page.$('.ver-panel');
  if (panel) {
    await panel.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await panel.screenshot({ path: path.join(OUT, 'ver-panel.png') });
  }

  // AI 修改模块
  await page.evaluate(() => {
    const el = document.querySelector('.ai-revise-ver') || document.querySelector('#revise-version');
    if (el) el.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(300);
  const reviseBox = await page.$('.ai-revise');
  if (reviseBox) {
    await reviseBox.screenshot({ path: path.join(OUT, 'ver-revise.png') });
  } else {
    await page.screenshot({ path: path.join(OUT, 'ver-revise.png') });
  }

  console.log('shots written');
  await browser.close();
  server.close();
})();

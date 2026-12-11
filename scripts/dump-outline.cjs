/* 导出报告完整结构大纲：块类型 / 标题层级 / 文本片段，供格式核查 */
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
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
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
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(300);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(150);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(150);

  const out = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const B = await import('/assets/blocks.js');
    const E = await import('/assets/engine.js');
    const model = E.buildReport(C.state.caseData);
    const blocks = B.buildBlocks(model, C.state.caseData);
    const lines = blocks.map((b, i) => {
      const t = (b.text || b.title || b.caption || '').replace(/\s+/g, ' ').trim();
      const cut = t.length > 78 ? t.slice(0, 78) + '…' : t;
      const extra = b.rows ? ` [${b.rows.length}行×${b.rows[0] ? b.rows[0].length : 0}列]` : '';
      const tail = b.text && b.text.length > 78 ? ` ⟨…${b.text.slice(-18)}⟩` : '';
      return `${String(i).padStart(2, '0')} ${b.type}${b.level ? '(' + b.level + ')' : ''}${extra}: ${cut}${tail}`;
    });
    return { lines, count: blocks.length, modelKeys: Object.keys(model) };
  });
  console.log(`共 ${out.count} 块；model 字段：${out.modelKeys.join(', ')}`);
  console.log(out.lines.join('\n'));

  await browser.close();
  server.close();
})();

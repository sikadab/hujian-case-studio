/* 打印本例各护理诊断的评分与优先级，供核对优先级是否拉开档次 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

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
  await page.waitForTimeout(400);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(200);

  const out = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const E = await import('/assets/engine.js');
    const ctx = E.buildContext(C.state.caseData);
    const sug = E.getSuggestions(ctx);
    return {
      all: sug.map((s) => `${s.score}\t${s.priority}\t${s.label}`),
      cards: E.getRiskCards(ctx).map((c) => `${c.name}\t${c.value}\t${c.level}\t${c.tone}`),
      psycho: ctx.psycho ? JSON.stringify(ctx.psycho, null, 2) : '(ctx.psycho 不存在)'
    };
  });
  console.log('=== 诊断评分（score / priority / label）===');
  console.log(out.all.join('\n'));
  console.log('\n=== 风险卡 ===');
  console.log(out.cards.join('\n'));
  console.log('\n=== 心理社会评估 ===');
  console.log(out.psycho);

  await browser.close();
  server.close();
})();

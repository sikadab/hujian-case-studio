/* 导出整篇报告的块结构，供人工对照护理个案标准格式核对 */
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
    return {
      blocks: C.state.blocks.map((b, i) => ({
        i,
        type: b.type,
        caption: b.caption,
        text: b.text,
        len: b.text ? String(b.text).length : 0
      })),
      model: {
        title: C.state.model?.title,
        keywords: C.state.model?.keywords,
        reportNo: C.state.model?.reportNo,
        abstract: C.state.model?.abstract
      },
      format: C.state.format,
      parsed: {
        sections: (C.state.caseData.parsedNarrative?.sections || []).map(s => ({ kind: s.kind, heading: s.heading, len: (s.content||'').length })),
        measureSections: (C.state.caseData.parsedNarrative?.measureSections || []).map(s => ({ heading: s.heading, n: (s.content||[]).length })),
        introLen: (C.state.caseData.parsedNarrative?.intro || '').length,
        hasAbstract: !!(C.state.caseData.parsedNarrative?.abstract),
        diagnosis: C.state.caseData.profile?.diagnosis,
        age: C.state.caseData.profile?.age
      }
    };
  });

  const outDir = path.join(__dirname, '..', '..', 'tmp');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'blocks.json'), JSON.stringify(dump, null, 2), 'utf8');

  console.log('=== 块结构（共 ' + dump.blocks.length + ' 块）===');
  dump.blocks.forEach((b) => {
    const t = b.caption ? `[caption] ${b.caption}` : (b.text || '');
    console.log(String(b.i).padStart(3) + '  ' + String(b.type).padEnd(9) + '  ' + String(b.len).padStart(5) + '  ' + t.slice(0, 90).replace(/\n/g, ' / '));
  });

  console.log('');
  console.log('=== 摘要原文 ===');
  console.log(dump.model.abstract);
  console.log('');
  console.log('=== 关键词 ===');
  console.log(JSON.stringify(dump.model.keywords));
  console.log('');
  console.log('=== 页面错误 ===');
  console.log(errors.length ? errors.join('\n') : '(无)');

  await browser.close();
  server.close();
})();



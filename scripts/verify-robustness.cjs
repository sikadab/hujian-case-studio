/* 健壮性验收：空输入、乱码、超长病例、重复生成、坏存储、窄屏。
 * 目标不是断言「生成得多好」，而是断言这些路径都不会白屏、不会抛错、不会横向溢出。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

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

const EXAMPLE = '患者王秀兰（化名），女，78岁，因不慎跌倒致左髋部疼痛、活动受限3小时入院。';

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
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);

  /* ---------- A. 空输入不崩 ---------- */
  let a = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const A = await import('/assets/report-actions.js');
    C.state.caseData.narrative = '';
    let threw = null;
    try { A.parse(); } catch (e) { threw = String(e); }
    const toast = document.querySelector('.toast, .toast-warn, [data-toast]');
    return { threw, toast: toast ? toast.textContent.trim() : null };
  });
  check('空输入：parse 不抛异常', !a.threw, a.threw || '');
  check('空输入：给出可见提示', Boolean(a.toast && a.toast.length), String(a.toast));

  /* ---------- B. 纯空白输入不崩 ---------- */
  let b = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const A = await import('/assets/report-actions.js');
    C.state.caseData.narrative = '   \n\t  ';
    let threw = null;
    try { A.parse(); } catch (e) { threw = String(e); }
    return { threw };
  });
  check('纯空白输入：parse 不抛异常', !b.threw, b.threw || '');

  /* ---------- C. 乱码输入仍能生成且不抛错 ---------- */
  let c = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const A = await import('/assets/report-actions.js');
    C.state.caseData.narrative = 'asdfghjkl qwerty 12345 ###@@@';
    let threw = null;
    try {
      A.parseWithRules(C.state.caseData.narrative, {});
      await A.generate();
    } catch (e) { threw = String(e); }
    await new Promise((r) => setTimeout(r, 800));
    return { threw, blocks: (C.state.blocks || []).length, hasReport: Boolean(C.state.report) };
  });
  check('乱码输入：识别+生成不抛异常', !c.threw, c.threw || '');
  check('乱码输入：仍产出可用稿件', c.blocks > 0, `blocks=${c.blocks}`);

  /* ---------- D. 超长病例不崩、不超时 ---------- */
  const t0 = Date.now();
  let d = await page.evaluate(async (sample) => {
    const C = await import('/assets/core.js');
    const A = await import('/assets/report-actions.js');
    // 约 4 万字，模拟「整篇病历一次性粘贴」
    C.state.caseData.narrative = new Array(200).fill(sample).join('').slice(0, 40000);
    let threw = null;
    try {
      A.parseWithRules(C.state.caseData.narrative, {});
      await A.generate();
    } catch (e) { threw = String(e); }
    await new Promise((r) => setTimeout(r, 1200));
    return { threw, len: C.state.caseData.narrative.length, blocks: (C.state.blocks || []).length };
  }, EXAMPLE);
  const elapsed = Date.now() - t0;
  check('超长病例（4 万字）：不抛异常', !d.threw, d.threw || '');
  check('超长病例：仍在 20 秒内完成', elapsed < 20000, `${elapsed}ms`);
  check('超长病例：仍产出稿件', d.blocks > 0, `blocks=${d.blocks}`);

  /* ---------- E. 连续生成两次不重复累积 ---------- */
  let e = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const A = await import('/assets/report-actions.js');
    C.state.caseData.narrative = '患者王秀兰（化名），女，78岁，因不慎跌倒致左髋部疼痛、活动受限3小时入院。';
    A.parseWithRules(C.state.caseData.narrative, {});
    await A.generate();
    await new Promise((r) => setTimeout(r, 900));
    const first = (C.state.blocks || []).length;
    await A.generate();
    await new Promise((r) => setTimeout(r, 900));
    const second = (C.state.blocks || []).length;
    return { first, second };
  });
  check('连续生成两次：块数不重复累积', e.second === e.first || Math.abs(e.second - e.first) <= 1,
    `第一次 ${e.first} 块，第二次 ${e.second} 块`);

  /* ---------- F. 空 model 渲染不崩 ---------- */
  let f = await page.evaluate(async () => {
    const R = await import('/assets/report-view.js');
    let threw = null;
    try { R.renderDocBody({ blocks: [] }); R.renderDocBody({}); } catch (err) { threw = String(err); }
    return { threw };
  });
  check('空稿件渲染：不抛异常', !f.threw, f.threw || '');

  /* ---------- G. 存储里塞坏 JSON 仍能启动 ---------- */
  const beforeReloadErrors = errors.length;
  await page.evaluate(() => {
    localStorage.setItem('hujian-format@1', '{not json');
    localStorage.setItem('hujian-llm@1', '<<<');
    localStorage.setItem('hujian-mods@1', 'undefined');
    localStorage.setItem('hujian-patches@1', '[{bad}]');
    localStorage.setItem('hujian-draft@1', 'not-json');
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(600);
  const g = await page.evaluate(() => {
    const root = document.querySelector('#app, #root, main, body');
    return { hasRoot: Boolean(root), textLen: (document.body.innerText || '').trim().length };
  });
  check('坏存储：页面仍能启动并渲染内容', g.hasRoot && g.textLen > 20, `textLen=${g.textLen}`);
  check('坏存储：重载时没有新的 JS 报错', errors.length === beforeReloadErrors,
    errors.slice(beforeReloadErrors, beforeReloadErrors + 3).join(' | '));

  /* ---------- H. 375px 不横向溢出 ---------- */
  const narrow = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await narrow.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await narrow.evaluate(() => localStorage.clear());
  await narrow.reload({ waitUntil: 'load' });
  await narrow.waitForTimeout(500);
  const overflowCompose = await narrow.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth
  }));
  await narrow.evaluate(async () => {
    const C = await import('/assets/core.js');
    const A = await import('/assets/report-actions.js');
    A.loadExample();
    await new Promise((r) => setTimeout(r, 200));
    A.parse();
    await new Promise((r) => setTimeout(r, 200));
    await A.generate();
    await new Promise((r) => setTimeout(r, 1200));
  });
  await narrow.waitForTimeout(600);
  const overflowReport = await narrow.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    reportLen: (document.querySelector('.doc-body, .doc') || {}).textContent?.length || 0
  }));
  check('375px 录入页：不横向溢出', overflowCompose.scrollW <= overflowCompose.clientW + 1,
    `scrollWidth=${overflowCompose.scrollW} clientWidth=${overflowCompose.clientW}`);
  check('375px 报告页：不横向溢出', overflowReport.scrollW <= overflowReport.clientW + 1,
    `scrollWidth=${overflowReport.scrollW} clientWidth=${overflowReport.clientW}`);
  check('375px 报告页：仍渲染出正文', overflowReport.reportLen > 500, `长度 ${overflowReport.reportLen}`);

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

/* 验 m00001 前半部分在真实页面里能用：
 *   1. 修改个案环节的「撤回 / 还原」（报告页版本按钮 + 版本历史面板）；
 *   2. AI 修改模块的版本选择（#revise-version 下拉）。
 *
 * 走真实交互：载入示例 → 生成 → 改两处内容造出多版本 → 点撤回/还原 → 切下拉。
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
  // 干净的起点
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(600);

  const out = {};

  // 1) 载入示例病例并生成
  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    A.loadExample();
  });
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const A = await import('/assets/report-actions.js');
    await A.generate();
  });
  await page.waitForTimeout(1400);

  out.afterGenerate = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const H = await import('/assets/report-history.js');
    return {
      page: C.state.page,
      versionCount: (C.state.history || []).length,
      historyIndex: C.state.historyIndex,
      canUndo: H.canUndo(),
      canRedo: H.canRedo(),
      dom: {
        undo: !!document.querySelector('[data-action="undo-version"]'),
        redo: !!document.querySelector('[data-action="redo-version"]'),
        undoDisabled: document.querySelector('[data-action="undo-version"]')?.disabled,
        versionSelect: !!document.querySelector('#revise-version'),
        optionCount: document.querySelectorAll('#revise-version option').length
      }
    };
  });

  // 2) 改两次内容，造出 3 个版本（模拟手改 / AI 修改）
  await page.evaluate(async () => {
    const H = await import('/assets/report-history.js');
    const C = await import('/assets/core.js');
    const setText = (t) => {
      const b = C.state.blocks.find((x) => x.type === 'p' || x.type === 'li');
      if (b) b.text = t;
    };
    setText('第二次修改后的正文');
    H.pushVersion('手动编辑 A', 'manual');
    setText('第三次修改后的正文');
    H.pushVersion('手动编辑 B', 'manual');
  });
  await page.waitForTimeout(300);

  out.afterEdits = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const H = await import('/assets/report-history.js');
    return {
      versionCount: C.state.history.length,
      historyIndex: C.state.historyIndex,
      canUndo: H.canUndo(),
      canRedo: H.canRedo(),
      undoDisabled: document.querySelector('[data-action="undo-version"]')?.disabled,
      redoDisabled: document.querySelector('[data-action="redo-version"]')?.disabled,
      selectValue: document.querySelector('#revise-version')?.value,
      selectOptions: [...document.querySelectorAll('#revise-version option')].map((o) => o.textContent.trim())
    };
  });

  // 3) 点「撤回」按钮（真实点击，走事件委托）
  await page.click('[data-action="undo-version"]');
  await page.waitForTimeout(400);
  out.afterUndoClick = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const H = await import('/assets/report-history.js');
    return {
      historyIndex: C.state.historyIndex,
      text: (C.state.blocks.find((b) => b.type === 'p' || b.type === 'li') || {}).text,
      canRedo: H.canRedo(),
      redoDisabled: document.querySelector('[data-action="redo-version"]')?.disabled
    };
  });

  // 4) 点「还原」回到新版
  await page.click('[data-action="redo-version"]');
  await page.waitForTimeout(400);
  out.afterRedoClick = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    return {
      historyIndex: C.state.historyIndex,
      text: (C.state.blocks.find((b) => b.type === 'p' || b.type === 'li') || {}).text
    };
  });

  // 5) 版本下拉切到最早一版
  await page.selectOption('#revise-version', '0');
  await page.waitForTimeout(500);
  out.afterSelect = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    return {
      historyIndex: C.state.historyIndex,
      text: (C.state.blocks.find((b) => b.type === 'p' || b.type === 'li') || {}).text,
      selectValue: document.querySelector('#revise-version')?.value
    };
  });

  // 6) 版本历史面板能展开
  await page.click('[data-action="toggle-versions"]');
  await page.waitForTimeout(400);
  out.afterToggle = await page.evaluate(() => ({
    panel: !!document.querySelector('.ver-panel'),
    items: document.querySelectorAll('.ver-item').length,
    activeItem: document.querySelector('.ver-item.is-active')?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40)
  }));

  out.pageErrors = errors;
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  server.close();
})();

/* 对着用户实际在用的 4173 端口验一遍：不是我自己起的临时服务器。
 * 只读检查，不改任何东西。
 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const ORIGIN = process.env.HJ_URL || 'http://127.0.0.1:4173/';
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForTimeout(900);

  const out = {};

  out.shell = await page.evaluate(() => ({
    title: document.title,
    nav: [...document.querySelectorAll('.side-nav a, nav a')].map((a) => a.textContent.trim()),
    scriptsLoaded: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'))
  }));

  // 模块能载入、补丁层已接好
  out.modules = await page.evaluate(async () => {
    const P = await import('/assets/patch.js');
    const H = await import('/assets/report-history.js');
    const C = await import('/assets/core.js');
    return {
      patchPoints: P.registeredNames().length,
      patchApi: P.PATCH_API,
      historyExports: ['canUndo', 'canRedo', 'undoVersion', 'redoVersion', 'versionOptions', 'restoreVersion']
        .filter((k) => typeof H[k] === 'function'),
      hasState: !!C.state
    };
  });

  // 设置页里的补丁区块
  await page.evaluate(() => {
    const nav = document.querySelector('[data-nav="settings"], [data-page="settings"]');
    if (nav) nav.click();
  });
  await page.waitForTimeout(500);
  out.settings = await page.evaluate(() => {
    const sec = document.querySelector('.block-patches');
    const labels = [...document.querySelectorAll('.block-label')].map((n) => n.textContent.trim());
    return {
      patchSection: !!sec,
      allBlocks: labels,
      emptyState: !!sec?.querySelector('.mod-empty'),
      importBtn: !!sec?.querySelector('[data-patch-import]'),
      templateBtn: !!sec?.querySelector('[data-patch-template]')
    };
  });

  // 报告页那套版本控件在有报告时才出现，这里只确认代码路径在
  out.versionControls = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const V = await import('/assets/report-view.js');
    return {
      canRenderShell: typeof V.renderShell === 'function',
      currentPage: C.state.page,
      hasBlocks: Array.isArray(C.state.blocks) && C.state.blocks.length > 0
    };
  });

  out.pageErrors = errors;
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();

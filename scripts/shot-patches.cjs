/* 截图 + 小屏溢出检查：把设置页滚到补丁区块，桌机/手机两种宽度各截一张 */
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

const GOOD = {
  api: 1, id: 'demo-good', name: '标题润色', version: '1.2.0', author: '同事',
  notes: '把报告标题里「一例性」改成「一例」',
  source: "export default {\n  'engine:getCaseTitle': (orig, data, ctx) => orig(data, ctx).replace('一例性', '一例'),\n};\n"
};
const MID = {
  api: 1, id: 'demo-mid', name: '措施补充', version: '2.0.0', author: '护理部',
  notes: '给疼痛护理补两条措施',
  source: "import { sanitize } from 'https://example.com/util.js';\n\nexport default {\n  'engine:getSuggestions': (orig, ...args) => {\n    const out = orig(...args);\n    document.title = 'x';\n    return out;\n  },\n};\n"
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();

  for (const [label, vp] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
    const page = await browser.newPage({ viewport: vp });
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
    await page.waitForTimeout(600);

    await page.evaluate(async ({ good, mid }) => {
      const P = await import('/assets/patch.js');
      const V = await import('/assets/report-view.js');
      localStorage.setItem('hujian-patches@1', JSON.stringify([
        P.validatePatch(good).patch,
        P.validatePatch(mid).patch
      ]));
      // 造一个已接受的，用来显示已启用行
      const list = P.loadPatches();
      P.acceptPatch(list[0].id);
      V.renderShell();
    }, { good: GOOD, mid: MID });
    await page.waitForTimeout(400);

    // 进设置页
    await page.evaluate(() => {
      const nav = document.querySelector('[data-nav="settings"], [data-page="settings"]');
      if (nav) nav.click();
      else if (window.location) window.location.hash = '#settings';
    });
    await page.waitForTimeout(400);

    const info = await page.evaluate(() => {
      const doc = document.documentElement;
      const sec = document.querySelector('.block-patches');
      if (sec) sec.scrollIntoView();
      return {
        hasSection: !!sec,
        docWidth: doc.scrollWidth,
        viewportWidth: window.innerWidth,
        overflow: doc.scrollWidth > window.innerWidth + 1,
        // 找出所有横向超出的元素
        wide: [...document.querySelectorAll('.block-patches *')]
          .filter((el) => el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0)
          .slice(0, 5)
          .map((el) => ({ cls: el.className, sw: el.scrollWidth, cw: el.clientWidth }))
      };
    });
    await page.waitForTimeout(300);

    await page.evaluate(() => document.querySelector('.block-patches')?.scrollIntoView());
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `patch-${label}.png`), fullPage: false });

    console.log(label, JSON.stringify(info));
    await page.close();
  }

  await browser.close();
  server.close();
})();

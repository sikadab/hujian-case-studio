/* 生成示例报告并截「报告预览」，人工核对摘要标签与整篇版式。 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const click = (page, re) =>
  page.evaluate((src) => {
    const rx = new RegExp(src);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test(x.textContent));
    if (b) b.click();
    return !!b;
  }, re.source || re);

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const ORIGIN = process.env.HJ_URL || 'http://127.0.0.1:4173/';
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForTimeout(600);

  console.log('填入示例:', await click(page, /填入示例/));
  await page.waitForTimeout(400);
  console.log('生成:', await click(page, /生成个案分析/));
  await page.waitForTimeout(3000);
  console.log('当前报告:', await click(page, /当前报告/));
  await page.waitForTimeout(1500);

  const info = await page.evaluate(() => {
    const a = document.querySelector('.doc-abstract');
    const k = document.querySelector('.doc-keywords');
    const caps = [...document.querySelectorAll('.tbl-cap, .table-caption, figcaption, caption')].map((c) => c.textContent.trim());
    const h1 = [...document.querySelectorAll('.doc-h1')].map((h) => h.textContent.trim());
    return {
      abstract: a ? a.textContent.trim().slice(0, 46) : null,
      keywords: k ? k.textContent.trim().slice(0, 34) : null,
      caps, h1,
      bodyLen: document.querySelector('[data-block]') ? document.querySelectorAll('[data-block]').length : 0
    };
  });
  console.log(JSON.stringify(info, null, 1));
  console.log('页面错误:', errors.length);

  const anchor = await page.$('.doc-abstract');
  if (anchor) {
    await anchor.screenshot({ path: 'tmp/shots/fmt-abstract.png' });
    console.log('已截摘要');
  } else {
    await page.screenshot({ path: 'tmp/shots/fmt-page.png' });
    console.log('未找到摘要元素，截了整屏');
  }

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

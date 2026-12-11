/* 看报告页整页顶部：确认摘要上方有没有别的「摘要」区域 */
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:4400/';
const OUT = path.join(__dirname, '..', 'tmp', 'shots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).generate(); });
  await page.waitForTimeout(2200);

  await page.screenshot({ path: path.join(OUT, 'page-top.png') });

  const info = await page.evaluate(() => {
    const abs = document.querySelector('.doc-abstract');
    return {
      absText: abs ? abs.textContent.slice(0, 60) : null,
      absHtml: abs ? abs.outerHTML.slice(0, 200) : null,
      any摘要: [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && /摘要/.test(el.textContent || '')).map((el) => `${el.tagName}.${el.className}: ${(el.textContent || '').slice(0, 40)}`).slice(0, 12)
    };
  });
  console.log(JSON.stringify(info, null, 2));
  console.log('错误:', errors.length ? errors : '(无)');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

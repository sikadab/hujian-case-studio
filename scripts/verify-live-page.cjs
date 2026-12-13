/* 在真实运行的护见站点上核对摘要/关键词/表格渲染 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:' + (process.env.HJ_PORT || '4173') + '/';

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(500);

  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).generate(); });
  await page.waitForTimeout(1800);

  const info = await page.evaluate(() => {
    const abs = document.querySelector('.doc-abstract');
    const kw = document.querySelector('.doc-keywords');
    const tables = [...document.querySelectorAll('table')].map((t) => {
      const cap = t.previousElementSibling ? t.previousElementSibling.textContent.trim() : '';
      return {
        cap,
        rows: t.querySelectorAll('tbody tr').length,
        firstCell: (t.querySelector('tbody tr td') || {}).textContent
      };
    });
    return {
      absText: abs ? abs.textContent.trim().slice(0, 40) : '(no .doc-abstract)',
      absHasLabel: abs ? /^摘要/.test(abs.textContent.trim()) : false,
      absBold: abs ? !!abs.querySelector('b') : false,
      kwText: kw ? kw.textContent.trim().slice(0, 40) : '(no .doc-keywords)',
      kwHasLabel: kw ? /^关键词/.test(kw.textContent.trim()) : false,
      tables
    };
  });

  console.log(JSON.stringify(info, null, 2));
  console.log('=== 页面错误 ===');
  console.log(errors.length ? errors.join('\n') : '(无)');

  await browser.close();
})();

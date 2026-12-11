/* 按「表题注 + 表格 + 表注」成组高清截图（2x），核对三线表版式 */
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:4400/';
const OUT = path.join(__dirname, '..', 'tmp', 'shots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 });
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
  await page.waitForTimeout(2000);

  const tables = await page.$$('table.doc-table');
  console.log('表格数:', tables.length);

  for (let i = 0; i < tables.length; i += 1) {
    const t = tables[i];
    await t.scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    const cap = await t.evaluateHandle((el) => el.previousElementSibling);
    const note = await t.evaluateHandle((el) => el.nextElementSibling);
    if (cap.asElement()) await cap.asElement().screenshot({ path: path.join(OUT, `tbl-${i}-cap.png`) });
    await t.screenshot({ path: path.join(OUT, `tbl-${i}-body.png`) });
    if (note.asElement()) await note.asElement().screenshot({ path: path.join(OUT, `tbl-${i}-note.png`) });
    const info = await t.evaluate((el) => {
      const cs = getComputedStyle(el);
      const th = el.querySelector('th');
      const tdcs = el.querySelector('td') ? getComputedStyle(el.querySelector('td')) : null;
      return {
        caption: el.previousElementSibling?.textContent.trim(),
        head: [...el.querySelectorAll('th')].map((x) => x.textContent.trim()),
        rows: el.querySelectorAll('tbody tr').length,
        cols: el.querySelector('tbody tr')?.children.length,
        fontSize: cs.fontSize,
        thBorderTop: th ? getComputedStyle(th).borderTopWidth + ' ' + getComputedStyle(th).borderTopColor : '',
        thBorderBottom: th ? getComputedStyle(th).borderBottomWidth + ' ' + getComputedStyle(th).borderBottomColor : '',
        tdBorderBottom: tdcs ? tdcs.borderBottomWidth + ' ' + tdcs.borderBottomColor : '',
        noteText: el.nextElementSibling?.textContent.trim().slice(0, 40)
      };
    });
    console.log(`\n表 ${i}:`, JSON.stringify(info, null, 1));
  }

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

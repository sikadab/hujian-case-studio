/* 全文长图（整篇 .doc 一张），用于逐段核对版式 */
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:4400/';
const OUT = path.join(__dirname, '..', 'tmp', 'shots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1180, height: 1200 }, deviceScaleFactor: 2 });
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

  const doc = await page.$('.doc');
  const box = await doc.boundingBox();
  console.log('文档尺寸:', Math.round(box.width), '×', Math.round(box.height));
  await doc.screenshot({ path: path.join(OUT, 'doc-whole.png') });

  // 分四段截，便于看清
  const seg = Math.ceil(box.height / 4);
  for (let i = 0; i < 4; i += 1) {
    await page.screenshot({
      path: path.join(OUT, `doc-seg-${i + 1}.png`),
      clip: { x: box.x, y: box.y + i * seg, width: box.width, height: Math.min(seg, box.height - i * seg) },
      fullPage: true
    });
  }
  console.log('错误:', errors.length ? errors : '(无)');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

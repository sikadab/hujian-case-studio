/* 在真实站点上生成示例报告，按区块截整篇长图，供版式人工核对 */
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:4400/';
const OUT = path.join(__dirname, '..', 'tmp', 'shots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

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

  // 让报告区展开成文档形态
  const doc = await page.$('.doc-sheet') || await page.$('.report-doc') || await page.$('#reportView');
  const target = doc || await page.$('body');
  await target.screenshot({ path: path.join(OUT, 'doc-full.png') });
  console.log('已截长图:', path.join(OUT, 'doc-full.png'));

  const box = await target.boundingBox();
  console.log('文档尺寸:', box && `${Math.round(box.width)}×${Math.round(box.height)}`);

  // 分屏截图：顶部 / 表格区 / 讨论区 / 参考文献
  const shots = [
    ['.doc-abstract', 'sec-abstract.png'],
    ['.doc-caption', 'sec-caption.png']
  ];
  for (const [sel, name] of shots) {
    const el = await page.$(sel);
    if (el) { await el.screenshot({ path: path.join(OUT, name) }); console.log('已截', name); }
    else console.log('未找到', sel);
  }

  console.log('页面错误:', errors.length ? errors.slice(0, 5) : '(无)');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

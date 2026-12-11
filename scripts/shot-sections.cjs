/* 按选择器逐个高清截图（2x），逐段核对版式 */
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

  const info = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('[data-block]')];
    return blocks.map((el, i) => ({
      i,
      type: (el.className || '').split(' ')[0],
      tag: el.tagName,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24)
    }));
  });
  console.log('块数:', info.length);
  console.log(info.filter((x) => /doc-(h1|h2|caption|table|abstract)/.test(x.type)).map((x) => `${x.i}\t${x.type}\t${x.text}`).join('\n'));

  // 用 nth 定位截图：题名区、表 1、表 2、表 3、表 4、一段讨论
  const picks = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('[data-block]')];
    const idx = (pred) => blocks.findIndex(pred);
    const tables = blocks.map((el, i) => ({ el, i })).filter((x) => x.el.querySelector('table'));
    return {
      head: 0,
      tableIdx: tables.map((t) => t.i)
    };
  });
  console.log('表格块索引:', picks.tableIdx);

  // 截「表题注 + 表格」组合：以 table 块为锚，向上找 caption 兄弟
  const groups = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('[data-block]')];
    const groups = [];
    blocks.forEach((el, i) => {
      if (!el.querySelector('table')) return;
      const prev = blocks[i - 1];
      const start = prev && prev.classList.contains('doc-caption') ? i - 1 : i;
      groups.push([start, i]);
    });
    return groups;
  });

  let n = 0;
  for (const [a, b] of groups) {
    const first = await page.$(`[data-block]:nth-of-type(1)`); // 占位，实际用 handle 列表
    const handles = await page.$$('[data-block]');
    await handles[a].screenshot({ path: path.join(OUT, `tbl-${n}-cap.png`) });
    await handles[b].screenshot({ path: path.join(OUT, `tbl-${n}-body.png`) });
    console.log(`表 ${n}: caption=块${a}, table=块${b}`);
    n += 1;
  }

  const handles2 = await page.$$('[data-block]');
  await handles2[0].screenshot({ path: path.join(OUT, 'sec-title.png') });
  console.log('已截题名区');

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

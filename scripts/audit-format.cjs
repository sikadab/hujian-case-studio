/* 体检：当前版式类名、三线表各层边框、标题/正文排版参数 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:' + (process.env.HJ_PORT || '4173') + '/';

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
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
  await page.waitForTimeout(1800);

  const info = await page.evaluate(() => {
    const sheet = document.querySelector('.doc-sheet, .report-doc, #reportView, .doc-body');
    const chain = [];
    let el = document.querySelector('table.doc-table');
    while (el && el !== document.body) {
      chain.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').filter(Boolean).join('.')}`);
      el = el.parentElement;
    }
    const b = (n) => {
      const cs = getComputedStyle(n);
      return `${cs.borderTopWidth}/${cs.borderBottomWidth} ${cs.borderTopStyle}/${cs.borderBottomStyle}`;
    };
    const table = document.querySelector('table.doc-table');
    const thead = table.querySelector('thead');
    const tr = table.querySelector('tbody tr');
    const th = table.querySelector('th');
    const td = table.querySelector('td');
    const lastTr = [...table.querySelectorAll('tbody tr')].pop();

    const grab = (sel) => {
      const n = document.querySelector(sel);
      if (!n) return null;
      const cs = getComputedStyle(n);
      return {
        sel,
        font: `${cs.fontFamily.split(',')[0]} ${cs.fontSize} / ${cs.lineHeight} w${cs.fontWeight}`,
        indent: cs.textIndent,
        margin: cs.margin,
        color: cs.color,
        text: n.textContent.trim().slice(0, 22)
      };
    };

    return {
      chain,
      borders: {
        table: b(table), thead: b(thead), tbodyTr: b(tr), th: b(th), td: b(td), lastTd: b(lastTr.children[0])
      },
      layoutClass: document.body.className || document.documentElement.className,
      parts: ['.doc-title', '.doc-byline', '.doc-abstract', '.doc-keywords', '.doc-h1', '.doc-h2', '.doc-p', '.doc-caption', '.doc-note', '.doc-ref'].map(grab),
      sheetWidth: sheet ? sheet.getBoundingClientRect().width : null
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

/* 把当前报告的每个块完整文本导到 tmp/full.txt，便于逐句校对格式 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.HJ_URL || 'http://127.0.0.1:4400/';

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

  const blocks = await page.evaluate(async () => {
    const mod = await import('/assets/core.js');
    return (mod.state.blocks || []).map((b, i) => ({
      i, type: b.type, caption: b.caption || '', head: b.head || null,
      rows: b.rows || null, note: b.note || '', text: b.text || ''
    }));
  });

  const lines = [];
  blocks.forEach((b) => {
    if (b.type === 'table') {
      lines.push(`\n[${b.i}] TABLE ${b.caption}`);
      if (b.head) lines.push('    ' + b.head.join(' | '));
      (b.rows || []).forEach((r) => lines.push('    ' + r.join(' | ')));
      if (b.note) lines.push('    ' + b.note);
    } else {
      lines.push(`[${b.i}] ${b.type}: ${b.text}`);
    }
  });
  const out = path.join(__dirname, '..', 'tmp', 'full.txt');
  fs.writeFileSync(out, lines.join('\n'), 'utf8');
  console.log('wrote', out, lines.length, 'lines');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

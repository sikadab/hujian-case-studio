/* 导出 profileRows / history / evaluation 等关键字段，核对一般资料与表格内容是否有占位或错填 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const URL = process.env.HJ_URL || 'http://127.0.0.1:4400/';

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(200);

  const out = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const E = await import('/assets/engine.js');
    const model = E.buildReport(C.state.caseData);
    return {
      profile: C.state.caseData.profile,
      profileRows: model.profileRows,
      history: model.history,
      evaluation: model.evaluation,
      abstractLen: (model.abstract || '').length,
      abstract: model.abstract,
      keywords: model.keywords,
      author: model.author,
      institution: model.institution
    };
  });
  console.log('profile:', JSON.stringify(out.profile, null, 1));
  console.log('\nprofileRows:');
  (out.profileRows || []).forEach((r) => console.log('  ', r.join(' | ')));
  console.log('\nhistory:');
  (out.history || []).forEach((h) => console.log('  ', h.label, '=>', String(h.text).slice(0, 40)));
  console.log('\nevaluation:', JSON.stringify(out.evaluation, null, 1).slice(0, 700));
  console.log('\nabstract 长度:', out.abstractLen, '关键词:', (out.keywords || []).join('；'));
  console.log('author:', JSON.stringify(out.author), 'institution:', JSON.stringify(out.institution));

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

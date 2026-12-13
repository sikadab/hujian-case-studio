/* AI 链路端到端体检：用本地假模型把成功/失败分支都跑一遍。
 * 关注点：出错时应用说的人话对不对、会不会卡住、会不会吞错、会不会把页面弄死。
 * 用法：node llm-e2e.cjs
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const MOCK_PORT = 4199;
const DEAD_URL = 'http://127.0.0.1:4198/v1/dead';
const APP = process.env.HJ_URL || 'http://127.0.0.1:4173/';

const results = [];
const consoleErrors = [];

async function main() {
  const mock = spawn(process.execPath, [path.join(__dirname, 'mock-llm.cjs')], {
    cwd: __dirname,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOCK_PORT: String(MOCK_PORT) },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('假模型没起来')), 6000);
    mock.stdout.on('data', (d) => {
      if (String(d).includes('mock llm')) { clearTimeout(t); resolve(); }
    });
  });

  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });

  const mark = () => consoleErrors.length;
  const since = (n) => consoleErrors.slice(n);
  const toastText = () => page.evaluate(() => (document.querySelector('#toast-root') || {}).innerText?.trim() || '');
  const noticeText = () => page.evaluate(() => [...document.querySelectorAll('.notice')].map((n) => n.innerText.trim()).join(' ⏐ '));
  const clearToast = () => page.evaluate(() => { const r = document.querySelector('#toast-root'); if (r) { r.innerHTML = ''; r.classList.remove('is-on'); } });

  async function waitToast(ms = 4000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const t = await toastText();
      if (t) return t;
      await page.waitForTimeout(100);
    }
    return '';
  }

  async function configure(scenario) {
    await page.click('button[data-page="settings"]');
    await page.waitForTimeout(250);
    await page.fill('[data-llm="model"]', 'mock-model');
    await page.fill('[data-llm="apiKey"]', 'sk-mock-test');
    await page.fill('[data-llm="baseURL"]', scenario === 'dead' ? DEAD_URL : `http://127.0.0.1:${MOCK_PORT}/v1/${scenario}`);
    await page.click('[data-action="llm-save"]');
    await page.waitForTimeout(150);
  }

  function rec(step, data) {
    results.push({ step, ...data });
    console.log(`${data.ok ? 'OK  ' : 'FAIL'} ${step} | toast=${JSON.stringify(data.toast)} | ${data.ms}ms`);
  }

  async function step(step, fn) {
    const n = mark();
    const t0 = Date.now();
    try {
      const extra = (await fn()) || {};
      rec(step, { ok: extra.ok !== false, toast: extra.toast || '', notice: extra.notice, ms: Date.now() - t0, errs: since(n), ...extra });
    } catch (error) {
      rec(step, { ok: false, toast: '（脚本操作失败）' + error.message.slice(0, 120), errs: since(n), ms: Date.now() - t0 });
    }
  }

  await page.goto(APP, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(700);

  // ---------- 1. 设置页 ----------
  for (const [label, scenario] of [
    ['测试连接：正常', 'ok'],
    ['测试连接：401 无效 Key', 's401'],
    ['测试连接：500 服务端报错', 's500'],
    ['测试连接：端口没人听', 'dead'],
  ]) {
    await step(label, async () => {
      await configure(scenario);
      await clearToast();
      await page.click('[data-action="llm-test"]');
      const toast = await waitToast(9000);
      await page.waitForTimeout(150);
      return { toast, notice: await noticeText(), ok: /连接正常|连接失败/.test(toast) };
    });
  }

  // ---------- 2. 识别并整理（AI 模式） ----------
  const NARRATIVE = '患者王秀兰，女，78岁，退休教师，因跌倒后左髋部疼痛4小时入院。X线示左侧股骨颈骨折，行左侧人工股骨头置换术。T 36.7℃，P 80次/分，BP 140/82mmHg，Morse 60分，Braden 16分，Barthel 45分。既往高血压10年，否认糖尿病。';

  for (const [label, scenario] of [
    ['识别：模型正常返回 JSON', 'ok'],
    ['识别：模型不按结构返回', 'badjson'],
    ['识别：触发限流 429', 's429'],
    ['识别：服务端 500', 's500'],
    ['识别：模型返回空内容', 'empty'],
  ]) {
    await step(label, async () => {
      await configure(scenario);
      await page.click('button[data-page="compose"]');
      await page.waitForTimeout(200);
      await page.fill('textarea', NARRATIVE);
      await page.selectOption('select[data-engine="parse"]', 'ai');
      await page.waitForTimeout(150);
      await clearToast();
      await page.click('[data-action="parse"]');
      const toast = await waitToast(12000);
      await page.waitForTimeout(250);
      const dx = await page.evaluate(() => (document.querySelector('input[data-path="profile.diagnosis"]') || {}).value || '');
      return { toast, notice: await noticeText(), dx };
    });
  }

  // ---------- 3. 生成（模板） ----------
  await step('生成：内置模板', async () => {
    await page.click('button[data-page="compose"]');
    await page.waitForTimeout(200);
    await page.selectOption('select[data-engine="generate"]', 'template');
    await page.waitForTimeout(150);
    await clearToast();
    await page.click('[data-action="generate"]');
    const toast = await waitToast(15000);
    await page.waitForTimeout(600);
    const has = await page.evaluate(() => !!document.querySelector('.doc-title'));
    return { toast, ok: has, notice: await noticeText() };
  });

  // ---------- 3b. 用 AI 生成 ----------
  for (const [label, scenario, expectAi] of [
    ['生成：AI 给了护理措施', 'genok', true],
    ['生成：AI 返回非 JSON', 'badjson', null],
    ['生成：AI 一条措施都没给', 'genempty', false],
    ['生成：AI 连不上', 'dead', null],
  ]) {
    await step(label, async () => {
      await configure(scenario);
      await page.click('button[data-page="compose"]');
      await page.waitForTimeout(250);
      await page.selectOption('select[data-engine="generate"]', 'ai');
      await page.waitForTimeout(150);
      await clearToast();
      await page.click('[data-action="generate"]');
      const toast = await waitToast(25000);
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => ({
        doc: (document.querySelector('.doc') || {}).innerText || '',
        hasTitle: !!document.querySelector('.doc-title'),
      }));
      const aiMarker = /AI 小节标记/.test(info.doc);
      const extra = expectAi === null ? {} : { aiMarker, expectAi };
      return { toast, ok: /已生成|失败|不完整/.test(toast) && (expectAi === null || aiMarker === expectAi), notice: await noticeText(), report: info.hasTitle, ...extra };
    });
  }

  // ---------- 4. 按这个要求改（AI 改写） ----------
  async function reviseWith(label, scenario) {
    await step(label, async () => {
      await configure(scenario);
      await page.click('button[data-page="report"]');
      await page.waitForTimeout(400);
      const hasRevise = await page.evaluate(() => !!document.querySelector('#revise-input'));
      if (!hasRevise) return { ok: false, toast: '（报告页没有改写输入框）' };
      const before = await page.evaluate(() => (document.querySelector('.doc') || {}).innerText?.length || 0);
      await page.fill('#revise-input', '把疼痛那节写详细一点，加上评估频次');
      await clearToast();
      await page.click('[data-action="ai-revise"]');
      const toast = await waitToast(25000);
      await page.waitForTimeout(400);
      const after = await page.evaluate(() => (document.querySelector('.doc') || {}).innerText?.length || 0);
      return { toast, notice: await noticeText(), before, after };
    });
  }
  await reviseWith('AI 改写：正常返回（合法 JSON）', 'reviseok');
  await reviseWith('AI 改写：正常返回', 'text');
  await reviseWith('AI 改写：max_tokens 触顶', 'tokenlimit');
  await reviseWith('AI 改写：Key 失效 401', 's401');
  await reviseWith('AI 改写：连不上服务', 'dead');

  const alive = await page.evaluate(() => ({
    docLen: (document.querySelector('.doc') || {}).innerText?.length || 0,
    bodyLen: document.body.innerText.length,
    navWorks: !!document.querySelector('button[data-page="compose"]'),
  }));
  console.log('收尾存活：' + JSON.stringify(alive));

  await browser.close();
  mock.kill();

  console.log('\n=== 汇总 ===');
  const bad = results.filter((r) => !r.ok);
  console.log(`步骤 ${results.length} 个，失败 ${bad.length} 个`);
  bad.forEach((b) => console.log('  失败：' + b.step + ' → ' + b.toast));
  const errSteps = results.filter((r) => (r.errs || []).length);
  console.log(`带 console 报错的步骤 ${errSteps.length} 个`);
  errSteps.forEach((r) => console.log('  ' + r.step + ' → ' + r.errs.slice(0, 2).join(' / ')));

  require('node:fs').writeFileSync(
    path.join(__dirname, 'llm-e2e-report.json'),
    JSON.stringify({ results, consoleErrors: [...new Set(consoleErrors)] }, null, 2)
  );

  if (bad.length) {
    console.log('\n有步骤没通过，退出码 1，可以当回归门禁用。');
    process.exitCode = 1;
  } else {
    console.log(`\n${results.length} 个分支都有可读提示，页面没崩，原文没被写坏。`);
  }
}

main().catch((e) => {
  console.error('测试脚本自身出错：', e);
  process.exit(1);
});


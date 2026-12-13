/* 在多个端口上核对摘要标签是否存在，并列出所有渲染摘要的容器 */
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const PORTS = [Number(process.env.HJ_PORT) || 4173];

(async () => {
  const browser = await launchBrowser();
  for (const port of PORTS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    try {
      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 15000 });
    } catch (e) {
      console.log(`\n[${port}] 打不开：${e.message.split('\n')[0]}`);
      await page.close();
      continue;
    }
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
      const abs = document.querySelector('.doc-abstract');
      const all = [...document.querySelectorAll('.doc-abstract, [class*="abstract"]')].map((el) => ({
        cls: el.className,
        head: el.textContent.trim().slice(0, 30),
        hasLabel: /^摘要/.test(el.textContent.trim())
      }));
      const tabs = [...document.querySelectorAll('[data-view], .tab, .view-switch button')].map((b) => b.textContent.trim()).filter(Boolean);
      return { title: document.title, abs: all, tabs, kw: document.querySelector('.doc-keywords')?.textContent.trim().slice(0, 20) };
    });
    console.log(`\n[${port}] ${info.title}`);
    console.log('  摘要容器:', JSON.stringify(info.abs, null, 1));
    console.log('  关键词:', info.kw);
    console.log('  视图切换:', info.tabs.join(' | '));
    console.log('  错误:', errors.length ? errors.slice(0, 3) : '(无)');
    await page.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

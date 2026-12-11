const { launchBrowser } = require('../../tmp/pw-setup.cjs');
const PORTS = ['4400', '4501'];
(async () => {
  const b = await launchBrowser();
  for (const port of PORTS) {
    const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
    try {
      await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
      await p.waitForTimeout(800);
      await p.evaluate(async () => {
        try {
          const m = await import('/assets/report-actions.js');
          if (m.loadExample) m.loadExample();
          if (m.parse) await m.parse();
          if (m.generate) await m.generate();
        } catch (e) { window.__probeErr = String(e); }
      });
      await p.waitForTimeout(2500);
      const info = await p.evaluate(() => {
        const a = document.querySelector('.doc-abstract');
        const firstP = document.querySelector('.doc-body p, main p');
        return {
          probeErr: window.__probeErr || null,
          absExists: !!a,
          absText: a ? a.textContent.trim().slice(0, 40) : null,
          absHtml: a ? a.outerHTML.slice(0, 130) : null,
          firstPara: firstP ? firstP.textContent.trim().slice(0, 40) : null
        };
      });
      console.log(port, JSON.stringify({ ...info, errs }, null, 1));
    } catch (e) { console.log(port, 'FAIL', String(e).slice(0, 200)); }
    await p.close();
  }
  await b.close();
})();

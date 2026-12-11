const { launchBrowser } = require('../../tmp/pw-setup.cjs');
(async () => {
  const b = await launchBrowser();
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  await p.goto('http://127.0.0.1:4501/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  const info = await p.evaluate(() => {
    const a = document.querySelector('.doc-abstract');
    return { exists: !!a, text: a ? a.textContent.slice(0,60) : null,
             html: a ? a.outerHTML.slice(0,200) : null,
             title: document.querySelector('.doc-title')?.textContent };
  });
  console.log(JSON.stringify(info, null, 1));
  await b.close();
})();

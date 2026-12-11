/* 生成 PWA 图标：把同一份 SVG 用真实浏览器渲染成 192 / 512 的 PNG。
 * 不引入 sharp 之类的图像依赖，避免为一个图标加装包。
 */
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'icons');

const icon = (size, maskable) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:transparent}
  .c{width:${size}px;height:${size}px;/* 可遮罩版本留安全边距 */
     padding:${maskable ? Math.round(size * 0.1) : 0}px;box-sizing:border-box;
     display:flex;align-items:center;justify-content:center}
  .s{width:100%;height:100%;border-radius:${maskable ? 0 : Math.round(size * 0.22)}px;
     background:linear-gradient(160deg,#26313f 0%,#1a222c 100%);
     display:flex;flex-direction:column;align-items:center;justify-content:center;
     color:#fff;font-family:"Noto Sans SC","Microsoft YaHei",system-ui,sans-serif}
  .t{font-size:${Math.round(size * (maskable ? 0.4 : 0.46))}px;font-weight:600;line-height:1;letter-spacing:-0.02em}
  .b{width:${Math.round(size * (maskable ? 0.22 : 0.26))}px;height:${Math.round(size * 0.028)}px;
     background:#7ea0a8;border-radius:999px;margin-top:${Math.round(size * 0.07)}px}
</style></head><body>
  <div class="c"><div class="s"><div class="t">护</div><div class="b"></div></div></div>
</body></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchBrowser();
  const targets = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-maskable-512.png', size: 512, maskable: true }
  ];
  for (const t of targets) {
    const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
    await page.setContent(icon(t.size, t.maskable), { waitUntil: 'load' });
    await page.waitForTimeout(120);
    const buf = await page.screenshot({ type: 'png', omitBackground: true });
    fs.writeFileSync(path.join(OUT, t.file), buf);
    console.log(`wrote assets/icons/${t.file}  ${buf.length} bytes  ${t.size}px`);
    await page.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

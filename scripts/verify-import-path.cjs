/* 导入原文档路径：原文的一般资料必须照搬，不能被自动表格覆盖。
 * 直接喂 parsed.sections，绕开引擎，验证 buildBlocks 的分支优先级。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

function serve() {
  return http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('nf'); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
}

(async () => {
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(400);

  const result = await page.evaluate(async () => {
    const B = await import('/assets/blocks.js');
    const E = await import('/assets/engine.js');

    // 造一个「原文里有一整段一般资料」的输入
    const model = { title: '测试个案', profileRows: [['患者称呼', '张某'], ['年龄', '70岁']], references: [] };
    const data = {
      parsedNarrative: {
        abstract: '【目的】测试摘要。',
        keywords: ['测A', '测B'],
        sections: [
          { kind: 'general', heading: '一般资料', content: '患者张某，男，70岁，因胸闷入院。既往有高血压史。' },
          { kind: 'exam', heading: '入院查体', content: 'T 36.5℃，P 76次/分。' }
        ]
      }
    };
    const withSections = B.buildBlocks(model, data);

    // 再来一份「原文没有一般资料」的，应退回表格
    const dataNoGeneral = {
      parsedNarrative: { abstract: '【目的】测试摘要。', keywords: ['测A'], sections: [{ kind: 'exam', heading: '入院查体', content: 'T 36.5℃。' }] }
    };
    const noGeneral = B.buildBlocks(model, dataNoGeneral);

    const pick = (blocks, pred) => blocks.filter(pred).map((b) => ({ type: b.type, text: b.text, caption: b.caption }));
    return {
      sectionsGeneral: pick(withSections, (b) => b.type === 'h2' && /一般资料/.test(b.text) || (b.type === 'p' && /张某，男，70岁/.test(b.text || ''))
        || (b.type === 'table' && /一般资料/.test(b.caption || ''))),
      noGeneralResult: pick(noGeneral, (b) => (b.type === 'table' && /一般资料/.test(b.caption || '')) || (b.type === 'h2' && /一般资料/.test(b.text))),
      engineSane: typeof E.buildReport === 'function'
    };
  });

  const fails = [];
  const oks = [];
  const check = (n, c, d) => { if (c) oks.push(n); else fails.push(`${n}${d ? ' — ' + d : ''}`); };

  const hasTable = result.sectionsGeneral.some((x) => x.type === 'table');
  const hasPara = result.sectionsGeneral.some((x) => x.type === 'p' && /张某，男，70岁/.test(x.text || ''));
  check('原文有一般资料时照搬原文', hasPara, JSON.stringify(result.sectionsGeneral));
  check('原文有一般资料时不被自动表格顶替', !hasTable, JSON.stringify(result.sectionsGeneral));
  check('原文缺一般资料时退回表格', result.noGeneralResult.some((x) => x.type === 'table'), JSON.stringify(result.noGeneralResult));
  check('无页面错误', errors.length === 0, errors.slice(0, 2).join(' | '));

  await browser.close();
  server.close();

  console.log('\n原文路径结果：', JSON.stringify(result.sectionsGeneral, null, 1));
  console.log('缺省路径结果：', JSON.stringify(result.noGeneralResult, null, 1));
  console.log('\n=== 通过 ===');
  oks.forEach((s) => console.log('  ✓ ' + s));
  if (fails.length) { console.log('\n=== 未通过 ==='); fails.forEach((s) => console.log('  ✗ ' + s)); process.exitCode = 1; }
  else console.log(`\n全部 ${oks.length} 项通过`);
})().catch((e) => { console.error(e); process.exit(1); });

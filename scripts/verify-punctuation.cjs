/* 全文标点与格式体检：逐块检查中文排版规范。
 * 只报告逐条可核验的事实，不猜。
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
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(500);

  const clk = (re) => page.evaluate((s) => {
    const f = [...document.querySelectorAll('button')].find((x) => new RegExp(s).test(x.textContent));
    if (f) f.click();
    return !!f;
  }, re.source || re);

  await clk(/填入示例/); await page.waitForTimeout(500);
  await clk(/识别并整理/); await page.waitForTimeout(2500);
  await clk(/生成个案分析/); await page.waitForTimeout(3500);

  const blocks = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    return (C.state.blocks || []).map((b) => ({ type: b.type, text: b.text || '', caption: b.caption || '', head: b.head || [], rows: b.rows || [] }));
  });

  const issues = [];
  const add = (kind, idx, brief) => issues.push({ kind, idx, brief });

  // 1. 中文正文里的多余空格（数字/英文两侧的空格是正常的）
  const straySpace = /[\u4e00-\u9fa5]\s+[\u4e00-\u9fa5]/;
  // 2. 以中文冒号或标签结尾但整句缺失句号
  const endsNoStop = (s) => /[\u4e00-\u9fa5）]$/.test(s.trim());

  blocks.forEach((b, i) => {
    const t = (b.text || '').trim();
    if (!t || b.type === 'title' || b.type === 'ref' || b.type === 'table') return;

    if (straySpace.test(t) && !/^[\d\s.]+/.test(t)) {
      const m = t.match(/.{0,8}[\u4e00-\u9fa5]\s+[\u4e00-\u9fa5].{0,8}/);
      add('中文间多余空格', i, m ? m[0] : t.slice(0, 30));
    }

    if ((b.type === 'p' || b.type === 'abstract') && endsNoStop(t)) {
      add('句末缺标点', i, t.slice(-24));
    }
  });

  // 3. 标签完整性：相关因素 / 护理目标 / 个体化考量 / 评价标准 后必须有内容
  const LABELS = ['相关因素：', '护理目标：', '个体化考量：', '评价标准：', '摘要：', '关键词：'];
  blocks.forEach((b, i) => {
    const t = (b.text || '').trim();
    LABELS.forEach((L) => {
      if (t === L) add('标签后无内容', i, L);
    });
  });

  // 4. 标题层级与编号
  let h1seq = 0;
  const h1bad = [];
  blocks.forEach((b, i) => {
    if (b.type !== 'h1') return;
    const m = (b.text || '').match(/^(\d+)\s/);
    if (!m) {
      if (!/参考文献/.test(b.text)) h1bad.push(`block ${i} 「${b.text}」无编号`);
      return;
    }
    h1seq += 1;
    if (Number(m[1]) !== h1seq) h1bad.push(`block ${i} 「${b.text}」应为 ${h1seq}`);
  });
  h1bad.forEach((s) => add('一级标题编号', '-', s));

  // 5. h2 编号
  let curH1 = 0, subSeq = 0;
  blocks.forEach((b, i) => {
    if (b.type === 'h1') {
      const m = (b.text || '').match(/^(\d+)\s/);
      curH1 = m ? Number(m[1]) : 0;
      subSeq = 0;
      return;
    }
    if (b.type !== 'h2') return;
    const m = (b.text || '').match(/^(\d+)\.(\d+)\s/);
    if (!m) { add('二级标题编号', i, `「${b.text}」无 x.y 编号`); return; }
    subSeq += 1;
    if (Number(m[1]) !== curH1 || Number(m[2]) !== subSeq) {
      add('二级标题编号', i, `「${b.text}」应为 ${curH1}.${subSeq}`);
    }
  });

  // 6. 表题注：编号连续、在表之前
  let tbl = 0;
  const tblBad = [];
  blocks.forEach((b) => {
    if (b.type !== 'table') return;
    tbl += 1;
    if (!/^表\s*\d+/.test(b.caption || '')) tblBad.push(`第 ${tbl} 张表题注「${b.caption}」缺编号`);
    else {
      const n = Number((b.caption.match(/^表\s*(\d+)/) || [])[1]);
      if (n !== tbl) tblBad.push(`第 ${tbl} 张表题注编号为 ${n}`);
    }
  });
  tblBad.forEach((s) => add('表题注', '-', s));

  await browser.close();
  server.close();

  console.log(`\n=== 体检结果（共 ${blocks.length} 块）===`);
  if (errors.length) console.log('页面脚本错误：', errors.slice(0, 3));
  if (!issues.length) {
    console.log('未发现问题');
  } else {
    const byKind = {};
    issues.forEach((x) => { (byKind[x.kind] = byKind[x.kind] || []).push(x); });
    Object.entries(byKind).forEach(([k, list]) => {
      console.log(`\n【${k}】${list.length} 处`);
      list.slice(0, 12).forEach((x) => console.log(`  #${x.idx}  ${x.brief}`));
      if (list.length > 12) console.log(`  …还有 ${list.length - 12} 处`);
    });
  }
  console.log(`\n合计 ${issues.length} 处`);
})().catch((e) => { console.error(e); process.exit(1); });

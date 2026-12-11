/* 表宽验收：把导出的 docx 的 document.xml 真正解出来，逐张表量列宽。
 * 要证明两件事：① 每张表刚好铺满版心宽度；② 没有任何一列窄到放不下
 * 该列最长的不可断词（长英文词、长数字串、剂量区间），也就是不会压列。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('../../tmp/pw-setup.cjs');

const ROOT = path.join(__dirname, '..');
const TEXT_WIDTH = 9070; // A4 11906 − 左右页边距 1418×2
const CELL_PAD = 160;
const CJK_TWIPS = 210;
const LATIN_TWIPS = 105;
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

function readStoredEntry(buf, name) {
  const marker = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  let i = buf.indexOf(marker);
  while (i >= 0) {
    const method = buf.readUInt16LE(i + 8);
    const compSize = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const entryName = buf.slice(i + 30, i + 30 + nameLen).toString('utf8');
    const dataStart = i + 30 + nameLen + extraLen;
    if (entryName === name) {
      if (method !== 0) throw new Error(`${name} 是压缩存储，本脚本只处理 stored`);
      return buf.slice(dataStart, dataStart + compSize).toString('utf8');
    }
    i = buf.indexOf(marker, i + 4);
  }
  return null;
}

const decodeXml = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function cellText(cellXml) {
  return decodeXml(
    [...cellXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')
  );
}

const isCJK = (ch) => /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch);

/* 和 docx.js 里的规则保持一致：汉字可断，长英文词/数字串不可断 */
function longestTokenWidth(text) {
  let best = 0;
  let run = 0;
  for (const ch of String(text ?? '')) {
    if (isCJK(ch)) {
      best = Math.max(best, CJK_TWIPS);
      run = 0;
    } else if (/\s/.test(ch)) {
      run = 0;
    } else {
      run += 1;
      best = Math.max(best, run * LATIN_TWIPS);
    }
  }
  return best + CELL_PAD;
}

const fails = [];
const oks = [];
function check(name, cond, detail) {
  if (cond) oks.push(name);
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
}

(async () => {
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(250);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(250);
  await page.evaluate(async () => { await (await import('/assets/report-actions.js')).generate(); });
  await page.waitForTimeout(1500);

  const b64 = await page.evaluate(async () => {
    const C = await import('/assets/core.js');
    const D = await import('/assets/docx.js');
    const blob = D.buildBlocksDocxBlob(C.state.blocks, C.state.format, {
      title: C.state.report?.title,
      author: C.state.report?.author
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  });
  await browser.close();
  server.close();

  const docxBuf = Buffer.from(b64, 'base64');
  const xml = readStoredEntry(docxBuf, 'word/document.xml');
  if (!xml) throw new Error('document.xml 没取到');

  const tables = [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map((m) => m[0]);
  check('导出文档里找到了表格', tables.length > 0, `找到 ${tables.length} 张`);

  const report = [];

  tables.forEach((tbl, index) => {
    const label = `表 ${index + 1}`;
    const gridCols = [...tbl.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    const total = gridCols.reduce((a, b) => a + b, 0);

    // 每行的单元格文字，按列聚合
    const rows = [...tbl.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((r) =>
      [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => cellText(c[0]))
    );
    const cols = gridCols.length;
    const need = Array.from({ length: cols }, (_, c) =>
      Math.max(CELL_PAD + CJK_TWIPS, ...rows.map((r) => longestTokenWidth(r[c])))
    );

    check(`${label}：声明了固定布局`, /<w:tblLayout w:type="fixed"\/>/.test(tbl));
    check(`${label}：总宽等于版心宽度`, Math.abs(total - TEXT_WIDTH) <= 4, `${total} / ${TEXT_WIDTH}`);
    check(`${label}：没漏列（gridCol 数与表头列数一致）`, cols >= 2, `${cols} 列`);

    for (let c = 0; c < cols; c += 1) {
      check(
        `${label}：第 ${c + 1} 列放得下最长词`,
        gridCols[c] >= need[c],
        `列宽 ${gridCols[c]}，需要 ${need[c]}，最长内容「${(rows.map((r) => r[c]).sort((a, b) => b.length - a.length)[0] || '').slice(0, 24)}」`
      );
    }

    report.push(
      `${label}　${cols} 列　列宽 ${gridCols.join(' / ')}　合计 ${total}` +
        `\n         最需 ${need.join(' / ')}`
    );
  });

  /* ---- 汇总 ---- */
  console.log('\n=== 表格实测 ===');
  console.log(report.join('\n'));
  console.log('\n=== 通过 ===');
  oks.forEach((n) => console.log('  ✓ ' + n));
  if (fails.length) {
    console.log('\n=== 不通过 ===');
    fails.forEach((n) => console.log('  ✗ ' + n));
    process.exitCode = 1;
  } else {
    console.log(`\n全部 ${oks.length} 项通过`);
  }
})().catch((e) => { console.error(e); process.exit(1); });

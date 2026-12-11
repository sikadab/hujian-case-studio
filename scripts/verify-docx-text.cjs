/* 把 Word 导出的 document.xml 真正解出来看文字，不信任页面里那套拼装逻辑。
 * docx.js 的 zip 用的是 stored（不压缩），所以能直接扫字节。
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

/** 从 zip 里按 stored 方式取出某个条目 */
function readStoredEntry(buf, name) {
  const nameBuf = Buffer.from(name, 'utf8');
  let i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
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
    i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i + 4);
  }
  return null;
}

/** 从 document.xml 里按段落抽出纯文字 */
function textsOf(xml) {
  return [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((m) =>
    [...m[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((t) => t[1])
      .join('')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  ).filter(Boolean);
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
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);

  await page.evaluate(async () => { (await import('/assets/report-actions.js')).loadExample(); });
  await page.waitForTimeout(250);
  await page.evaluate(async () => { (await import('/assets/report-actions.js')).parse(); });
  await page.waitForTimeout(250);
  await page.evaluate(async () => { await (await import('/assets/report-actions.js')).generate(); });
  await page.waitForTimeout(1500);

  /* 走页面真实的下载入口，而不是自己拼 blob */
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

  const docxBuf = Buffer.from(b64, 'base64');
  const outFile = path.join(ROOT, 'tmp-verify.docx');
  fs.writeFileSync(outFile, docxBuf);

  const xml = readStoredEntry(docxBuf, 'word/document.xml');
  if (!xml) throw new Error('document.xml 没取到');
  const paras = textsOf(xml);

  const fails = [];
  const oks = [];
  const check = (name, cond, detail) => {
    if (cond) oks.push(name);
    else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  };

  const absPara = paras.find((t) => /【目\s*的】/.test(t));
  check('Word 里存在结构式摘要段', Boolean(absPara), paras.slice(0, 6).join(' | '));
  check('Word 摘要以「摘要：」开头', Boolean(absPara?.startsWith('摘要：')), absPara?.slice(0, 30) || '无');

  const kwPara = paras.find((t) => /股骨颈骨折；/.test(t));
  check('Word 关键词以「关键词：」开头', Boolean(kwPara?.startsWith('关键词：')), kwPara?.slice(0, 30) || '无');

  const h1s = paras.filter((t) => /^\d+\s+\S/.test(t) && t.length < 25);
  check('Word 一级标题带序号', h1s.length >= 5, h1s.join(' | ') || '未找到');
  check('Word 里没有裸「引言」（无序号）', !paras.includes('引言'), '存在未编号引言');

  const caps = paras.filter((t) => /^表\s*\d+/.test(t));
  check('Word 表题注带编号', caps.length >= 3 && caps.every((t, i) => t.startsWith(`表 ${i + 1}　`)), caps.join(' | '));

  check('Word 导出无页面错误', errors.length === 0, errors.slice(0, 2).join(' | '));

  await browser.close();
  server.close();

  console.log('\n=== Word 内部（解出的 document.xml）===');
  paras.slice(0, 12).forEach((t, i) => console.log(`  ${i}  ${t.slice(0, 70)}`));
  console.log('\n=== 通过 ===');
  oks.forEach((s) => console.log('  ✓ ' + s));
  if (fails.length) {
    console.log('\n=== 未通过 ===');
    fails.forEach((s) => console.log('  ✗ ' + s));
    process.exitCode = 1;
  } else {
    console.log(`\n全部 ${oks.length} 项通过`);
  }
  console.log(`\n文件留在 ${outFile}（可双击打开核对）`);
})().catch((e) => { console.error(e); process.exit(1); });

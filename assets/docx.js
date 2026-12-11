/* 护见 · 护理个案工坊 — Word (.docx) 导出
 *
 * 版式按医院个案护理报告的通行规范排：黑体标题、宋体正文、小四 1.5 倍行距，
 * 不用彩色、不用卡片、不用封面，一级标题带序号，正文首行缩进两字。
 * 带页眉和页码，可以直接打印或提交。
 *
 * 不引入第三方库：直接生成 OOXML，再用一个不压缩的 ZIP 打包。
 * 这样站点仍然是「纯静态、零运行时依赖」。
 */

/* 表注文案与网页版共用一份，避免 Word 和页面各写一套措辞。 */
import { riskNoteText } from './blocks.js';

/* ------------------------------------------------------------------ */
/* ZIP（仅 stored，无压缩）                                              */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const utf8 = (value) => new TextEncoder().encode(value);

function buildZip(files, date = new Date()) {
  const chunks = [];
  const central = [];
  let offset = 0;

  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();

  files.forEach((file) => {
    const nameBytes = utf8(file.name);
    const dataBytes = typeof file.data === 'string' ? utf8(file.data) : file.data;
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    chunks.push(local, dataBytes);

    const entry = new Uint8Array(46 + nameBytes.length);
    const ev = new DataView(entry.buffer);
    ev.setUint32(0, 0x02014b50, true);
    ev.setUint16(4, 20, true);
    ev.setUint16(6, 20, true);
    ev.setUint16(8, 0x0800, true);
    ev.setUint16(10, 0, true);
    ev.setUint16(12, dosTime, true);
    ev.setUint16(14, dosDate, true);
    ev.setUint32(16, crc, true);
    ev.setUint32(20, dataBytes.length, true);
    ev.setUint32(24, dataBytes.length, true);
    ev.setUint16(28, nameBytes.length, true);
    ev.setUint32(42, offset, true);
    entry.set(nameBytes, 46);
    central.push(entry);

    offset += local.length + dataBytes.length;
  });

  const centralSize = central.reduce((sum, entry) => sum + entry.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  return new Blob([...chunks, ...central, end], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
}

/* ------------------------------------------------------------------ */
/* 基础排版工具                                                         */
/* ------------------------------------------------------------------ */

const xmlEscape = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/* 字体方案：与界面「格式设置」下拉对应 */
const FONT_SCHEMES = {
  song: {
    body: { ascii: 'Times New Roman', eastAsia: '宋体', hAnsi: 'Times New Roman' },
    head: { ascii: 'Times New Roman', eastAsia: '黑体', hAnsi: 'Times New Roman' }
  },
  hei: {
    body: { ascii: 'Times New Roman', eastAsia: '黑体', hAnsi: 'Times New Roman' },
    head: { ascii: 'Times New Roman', eastAsia: '黑体', hAnsi: 'Times New Roman' }
  },
  kai: {
    body: { ascii: 'Times New Roman', eastAsia: '楷体', hAnsi: 'Times New Roman' },
    head: { ascii: 'Times New Roman', eastAsia: '黑体', hAnsi: 'Times New Roman' }
  }
};

/* 排版参数默认值：小四(12pt)、1.5 倍行距 */
const DEFAULT_FORMAT = {
  fontFamily: 'song',
  fontSize: 12,
  lineHeight: 1.5,
  firstLineIndent: true,
  showCover: false,
  showHeader: true,
  showPageNumber: true
};

function resolveFormat(format = {}) {
  const f = { ...DEFAULT_FORMAT, ...format };
  const scheme = FONT_SCHEMES[f.fontFamily] || FONT_SCHEMES.song;
  const bodyHalf = Math.round(Number(f.fontSize || 12) * 2);          // 半磅
  const h1Half = bodyHalf + 4;
  const titleHalf = bodyHalf + 12;
  const line = Math.round((Number(f.lineHeight) || 1.5) * 240);       // 240/单倍
  return {
    ...f,
    FONT_BODY: scheme.body,
    FONT_HEAD: scheme.head,
    SIZE_BODY: bodyHalf,
    SIZE_H1: h1Half,
    SIZE_H2: bodyHalf,
    SIZE_SMALL: Math.max(16, bodyHalf - 3),
    SIZE_TITLE: titleHalf,
    LINE: line,
    INDENT: f.firstLineIndent ? bodyHalf * 20 : 0
  };
}

// 默认（未传格式时）使用宋体方案
const FONT_BODY = FONT_SCHEMES.song.body;
const FONT_HEAD = FONT_SCHEMES.song.head;
const SIZE_TITLE = 36;
const SIZE_H1 = 28;
const SIZE_H2 = 24;
const SIZE_BODY = 24;
const SIZE_SMALL = 21;

function run(text, options = {}) {
  const {
    bold = false,
    italic = false,
    size = SIZE_BODY,
    font = FONT_BODY,
    color = '000000'
  } = options;
  const props = [
    `<w:rFonts w:ascii="${font.ascii}" w:eastAsia="${font.eastAsia}" w:hAnsi="${font.hAnsi}"/>`,
    bold ? '<w:b/><w:bCs/>' : '',
    italic ? '<w:i/>' : '',
    `<w:color w:val="${color}"/>`,
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`
  ].filter(Boolean).join('');

  const lines = String(text).split('\n');
  const body = lines
    .map((line, index) => `${index ? '<w:br/>' : ''}${line.trim() ? `<w:t xml:space="preserve">${xmlEscape(line)}</w:t>` : ''}`)
    .join('');
  return `<w:r><w:rPr>${props}</w:rPr>${body}</w:r>`;
}

function para(inner, options = {}) {
  const {
    align = 'both',
    before = 0,
    after = 0,
    line = 360,            // 360 = 1.5 倍行距
    firstLine = 0,
    left = 0,
    keepNext = false,
    rules = true
  } = options;
  const props = [
    keepNext ? '<w:keepNext/>' : '',
    `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`,
    firstLine ? `<w:ind w:firstLine="${firstLine}"/>` : '',
    left ? `<w:ind w:left="${left}"/>` : '',
    `<w:jc w:val="${align}"/>`
  ].filter(Boolean).join('');
  return `<w:p><w:pPr>${props}</w:pPr>${inner}</w:p>`;
}

/* 一级标题：一、一般资料 */
const h1 = (text, fmt = null) =>
  para(run(text, { bold: true, size: fmt ? fmt.SIZE_H1 : SIZE_H1, font: fmt ? fmt.FONT_HEAD : FONT_HEAD }), {
    align: 'left',
    before: 280,
    after: 140,
    line: 300,
    keepNext: true
  });

/* 二级标题：一般资料 */
const h2 = (text, fmt = null) =>
  para(run(text, { bold: true, size: fmt ? fmt.SIZE_H2 : SIZE_H2, font: fmt ? fmt.FONT_HEAD : FONT_HEAD }), {
    align: 'left',
    before: 180,
    after: 100,
    line: 300,
    keepNext: true
  });

/* 三级标题：系统护理下的子标题 */
const h3 = (text, fmt = null) =>
  para(run(text, { bold: true, size: fmt ? fmt.SIZE_BODY : SIZE_BODY, font: fmt ? fmt.FONT_HEAD : FONT_HEAD }), {
    align: 'left',
    before: 160,
    after: 80,
    line: 300,
    keepNext: true
  });

/* 正文：首行缩进两字 */
const body = (text, fmt = null) =>
  text ? para(run(text, { size: fmt ? fmt.SIZE_BODY : SIZE_BODY }), { align: 'both', firstLine: fmt ? fmt.INDENT : 480, after: 60 }) : '';

/* 无缩进正文（表格说明、列表引导句） */
const plain = (text, fmt = null) =>
  text ? para(run(text, { size: fmt ? fmt.SIZE_BODY : SIZE_BODY }), { align: 'both', after: 60 }) : '';

/* 列表项，悬挂缩进 */
const bullets = (items, marker = '·', fmt = null) =>
  (items || []).filter(Boolean)
    .map((item) => para(run(`${marker} ${item}`, { size: fmt ? fmt.SIZE_BODY : SIZE_BODY }), {
      align: 'both',
      left: 480,
      after: 60
    }))
    .join('');

const numbered = (items, fmt = null) =>
  (items || []).filter(Boolean)
    .map((item, index) => para(run(`${index + 1}. ${item}`, { size: fmt ? fmt.SIZE_BODY : SIZE_BODY }), {
      align: 'both',
      left: 480,
      after: 60
    }))
    .join('');

const TEXT_WIDTH = 9070; // A4 11906 − 左右页边距 1418×2，单位 twips
const CELL_PAD = 160; // 单元格左右内边距 80+80
const CJK_TWIPS = 210; // 五号汉字一个字宽约 210 twips
const LATIN_TWIPS = 105; // 五号拉丁字符约 105 twips

const isCJK = (ch) => /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch);

/* 汉字之间随时可断行，真正会把单元格撑破的是长英文词、长数字串和剂量区间 */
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

function displayUnits(text) {
  let n = 0;
  for (const ch of String(text ?? '')) n += isCJK(ch) ? 2 : 1;
  return n;
}

/* 列宽按内容分配：用每列最长内容的平方根做权重，比按字数直接成比例温和，
 * 短列不会被挤没；再保证长英文词放得下。表格用 fixed 布局，最终宽度
 * 完全由这里决定，Word 不会再自己撑开、压到正文边界外。
 */
function fitWidths(rows) {
  const cols = Math.max(...rows.map((row) => row.length), 1);
  const bulk = Array.from({ length: cols }, (_, c) => {
    let widest = 1;
    for (const row of rows) widest = Math.max(widest, displayUnits(row[c]));
    return Math.sqrt(widest);
  });
  const need = Array.from({ length: cols }, (_, c) => {
    let w = CELL_PAD + CJK_TWIPS;
    for (const row of rows) w = Math.max(w, longestTokenWidth(row[c]));
    return Math.min(w, TEXT_WIDTH - (cols - 1) * 500);
  });
  const bulkSum = bulk.reduce((a, b) => a + b, 0) || 1;
  const ratios = bulk.map((b) => Math.min(0.72, Math.max(0.08, b / bulkSum)));
  const ratioSum = ratios.reduce((a, b) => a + b, 0);
  const widths = ratios.map((r) => Math.round((r / ratioSum) * TEXT_WIDTH));

  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false;
    for (let c = 0; c < cols; c += 1) {
      const deficit = need[c] - widths[c];
      if (deficit <= 0) continue;
      let donor = -1;
      let slack = 0;
      for (let i = 0; i < cols; i += 1) {
        if (i === c) continue;
        if (widths[i] - need[i] > slack) {
          slack = widths[i] - need[i];
          donor = i;
        }
      }
      if (donor < 0 || slack <= 0) continue;
      const give = Math.min(deficit, Math.floor(slack * 0.6));
      if (give <= 0) continue;
      widths[c] += give;
      widths[donor] -= give;
      moved = true;
    }
    if (!moved) break;
  }

  const diff = TEXT_WIDTH - widths.reduce((a, b) => a + b, 0);
  let widest = 0;
  for (let i = 1; i < cols; i += 1) if (widths[i] > widths[widest]) widest = i;
  widths[widest] += diff;
  return widths;
}

/* 三线表：论文常用，只有顶线、表头下线和底线 */
function table(rows, fmt = null) {
  const F = fmt || resolveFormat();
  if (!rows.length) return '';
  const widths = fitWidths(rows);
  const total = widths.reduce((a, b) => a + b, 0);
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const rowsXml = rows.map((cells, rowIndex) => {
    const isHead = rowIndex === 0;
    const isLast = rowIndex === rows.length - 1;
    const cellsXml = cells.map((cell, cellIndex) => {
      const top = isHead
        ? '<w:top w:val="single" w:sz="12" w:space="0" w:color="000000"/>'
        : (rowIndex === 1 ? '<w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/>' : '');
      const bottom = isLast
        ? '<w:bottom w:val="single" w:sz="12" w:space="0" w:color="000000"/>'
        : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${widths[cellIndex] || 3000}" w:type="dxa"/><w:tcBorders>${top}${bottom}</w:tcBorders><w:vAlign w:val="center"/></w:tcPr>${
        para(run(String(cell ?? ''), {
          bold: isHead,
          size: F.SIZE_SMALL,
          font: isHead ? F.FONT_HEAD : F.FONT_BODY
        }), {
          align: 'left',
          before: 60,
          after: 60,
          line: 260
        })
      }</w:tc>`;
    }).join('');
    return `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cellsXml}</w:tr>`;
  }).join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:jc w:val="center"/><w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rowsXml}</w:tbl>${para('', { after: 120 })}`;
}

/* 表注：字号比表内文字再小一档，紧贴表下，是论文三线表的必备要素 */
const tableNote = (text, fmt = null) =>
  para(run(text, { size: fmt ? fmt.SIZE_SMALL : SIZE_SMALL }), {
    align: 'left',
    before: 40,
    after: 160,
    line: 260
  });

/* 表标题：表 1 xxx */
const tableCaption = (text, fmt = null) =>
  para(run(text, { bold: true, size: fmt ? fmt.SIZE_SMALL : SIZE_SMALL, font: fmt ? fmt.FONT_HEAD : FONT_HEAD }), {
    align: 'left',
    before: 160,
    after: 80,
    line: 260,
    keepNext: true
  });

/* ------------------------------------------------------------------ */
/* 报告正文                                                            */
/* ------------------------------------------------------------------ */

function buildDocumentXml(model, fmt, overrides) {
  const F = fmt || resolveFormat();
  const ov = overrides || {};
  const pick = (key, fallback) => (ov[key] != null && String(ov[key]).trim() ? ov[key] : fallback);
  const parts = [];
  const outline = model.outline || {};

  // —— 题名区（不再有封面，直接从标题开始）——
  parts.push(para(run(pick('title', model.title), { bold: true, size: F.SIZE_TITLE, font: F.FONT_HEAD }), {
    align: 'center',
    before: 0,
    after: 160,
    line: 320
  }));

  const byline = [
    model.author || '',
    model.institution || ''
  ].filter(Boolean).join('　　');
  if (byline) {
    parts.push(para(run(byline, { size: F.SIZE_SMALL }), {
      align: 'center',
      after: 80,
      line: 280
    }));
  }
  parts.push(para(run(model.dateLabel || '', { size: F.SIZE_SMALL }), {
    align: 'center',
    after: 220,
    line: 280
  }));

  // —— 摘要 ——
  if (model.abstract) {
    parts.push(para(
      run('摘要：', { bold: true, size: F.SIZE_SMALL, font: F.FONT_HEAD }) +
      run(pick('abstract', model.abstract), { size: F.SIZE_SMALL }),
      { align: 'both', after: 80, line: 300 }
    ));
  }
  if (model.keywords?.length) {
    parts.push(para(
      run('关键词：', { bold: true, size: F.SIZE_SMALL, font: F.FONT_HEAD }) +
      run(model.keywords.join('；'), { size: F.SIZE_SMALL }),
      { align: 'both', after: 240, line: 300 }
    ));
  }

  // —— 一、一般资料 ——
  parts.push(h1(`一、${outline.profile || '一般资料'}`, F));
  if (model.profileRows?.length) {
    // 网页与 Word 必须同一份数据：BMI 行在网页里有，这里也不能丢
    parts.push(table([['项目', '内容'], ...model.profileRows], F));
  }

  // —— 二、病例介绍 ——
  parts.push(h1(`二、${outline.caseIntro || '病例介绍'}`, F));
  if (model.history?.length) {
    model.history.forEach((item) => {
      parts.push(para(run(`${item.label}：`, { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }) + run(item.text, { size: F.SIZE_BODY }), {
        align: 'both',
        firstLine: 480,
        after: 60
      }));
    });
  }
  if (model.assessmentNarrative?.length) {
    model.assessmentNarrative.forEach((paragraph) => parts.push(body(paragraph, F)));
  }

  // —— 三、护理评估 ——
  parts.push(h1(`三、${outline.assessment || '护理评估'}`, F));
  if (model.riskCards?.length) {
    parts.push(tableCaption('表 1　护理风险评估结果', F));
    parts.push(table(
      [['评估项目', '结果', '分级'], ...model.riskCards.map((card) => [
        card.name,
        `${card.value}${card.unit ? ` ${card.unit}` : ''}`,
        card.level
      ])],
      F
    ));
    parts.push(tableNote(riskNoteText(model.riskCards), F));
  }
  if (model.psychosocial) {
    parts.push(h2('（一）心理社会评估', F));
    parts.push(body(pick('psychosocial', model.psychosocial), F));
  }
  if (model.assessmentSummary?.length) {
    parts.push(h2('（二）评估小结', F));
    model.assessmentSummary.forEach((item, index) => parts.push(body(`（${index + 1}）${item}`, F)));
  }
  if (model.difficulties) {
    parts.push(h2('（三）护理难点', F));
    parts.push(body(pick('difficulties', model.difficulties), F));
  }

  // —— 四、护理诊断 ——
  parts.push(h1(`四、${outline.priorities || '护理诊断'}`, F));
  parts.push(plain('依据生理稳定、安全、舒适与功能的优先顺序，结合本例评估结果，确定主要护理诊断如下。', F));
  if (model.priorities?.length) {
    parts.push(tableCaption('表 2　护理诊断及优先级', F));
    parts.push(table(
      [['优先级', '护理诊断', '相关因素'], ...model.priorities.map((item) => [
        item.priorityLabel,
        item.label,
        item.related
      ])],
      F
    ));
    parts.push(tableNote('注：优先级按生理稳定、安全、舒适与功能的优先顺序排列，随病情变化动态调整。', F));
  }

  // —— 五、护理目标与措施 ——
  parts.push(h1(`五、${outline.diagnoses || '护理目标与措施'}`, F));
  (model.diagnoses || []).forEach((diagnosis, index) => {
    parts.push(para(
      run(`（${index + 1}）${diagnosis.label}`, { bold: true, size: F.SIZE_H2, font: F.FONT_HEAD }),
      { align: 'left', before: 200, after: 100, line: 300, keepNext: true }
    ));
    parts.push(para(run('1. 相关因素　', { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }) + run(pick(`dx-${index}-related`, diagnosis.related), { size: F.SIZE_BODY }), {
      align: 'both', left: 240, after: 60
    }));
    parts.push(para(run('2. 护理目标　', { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }) + run(pick(`dx-${index}-goal`, diagnosis.goal), { size: F.SIZE_BODY }), {
      align: 'both', left: 240, after: 60
    }));
    if (diagnosis.individualized) {
      parts.push(para(run('3. 个体化考量　', { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }) + run(pick(`dx-${index}-ind`, diagnosis.individualized), { size: F.SIZE_BODY }), {
        align: 'both', left: 240, after: 60
      }));
    }
    parts.push(para(run('4. 护理措施', { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }), {
      align: 'left', left: 240, after: 40, keepNext: true
    }));
    (diagnosis.measures || []).forEach((measure, measureIndex) => {
      parts.push(para(run(`（${measureIndex + 1}）${pick(`dx-${index}-m${measureIndex}`, measure.text)}`, { size: F.SIZE_BODY }), {
        align: 'both', left: 480, after: 40
      }));
    });
    parts.push(para(run('5. 评价标准　', { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }) + run(pick(`dx-${index}-eval`, diagnosis.eval), { size: F.SIZE_BODY }), {
      align: 'both', left: 240, after: 120
    }));
  });

  // —— 六、护理评价 ——
  parts.push(h1(`六、${outline.evaluation || '护理评价'}`, F));
  if (model.evaluation?.hasOutcome) {
    parts.push(body(model.evaluation.outcome, F));
  } else if (model.evaluation?.criteria?.length) {
    parts.push(body('本例护理措施实施后的效果评价标准如下。', F));
  }
  if (model.evaluation?.criteria?.length) {
    parts.push(tableCaption('表 3　护理效果评价标准', F));
    parts.push(table(
      [['护理诊断', '评价标准'], ...model.evaluation.criteria.map((item) => [item.label, item.criterion])],
      F
    ));
    parts.push(tableNote('注：评价标准与第五章各护理诊断一一对应，达标情况需结合护理记录逐项核实。', F));
  }

  // —— 七、讨论 ——
  parts.push(h1(`七、${outline.discussion || '讨论'}`, F));
  (model.discussion?.paragraphs || []).forEach((paragraph) => parts.push(body(paragraph, F)));
  if (model.discussion?.takeaways?.length) {
    parts.push(h2('（一）对同类个案的启示', F));
    model.discussion.takeaways.forEach((item, index) => parts.push(body(`${index + 1}. ${item}`, F)));
  }
  if (model.teachingQuestions?.length) {
    parts.push(h2('（二）反思问题', F));
    parts.push(numbered(model.teachingQuestions, F));
  }

  // —— 八、出院指导 ——
  if (model.discharge?.length) {
    parts.push(h1(`八、${outline.discharge || '出院指导'}`, F));
    model.discharge.forEach((item, index) => {
      parts.push(para(
        run(`${index + 1}. ${item.title}　`, { bold: true, size: F.SIZE_BODY, font: F.FONT_HEAD }) + run(item.text, { size: F.SIZE_BODY }),
        { align: 'both', firstLine: 0, left: 240, after: 60 }
      ));
    });
  }

  // —— 参考文献 ——
  if (model.references?.length) {
    parts.push(h1(`九、${outline.references || '参考文献'}`, F));
    model.references.forEach((reference, index) => {
      parts.push(para(run(`[${index + 1}] ${reference.citation}`, { size: F.SIZE_SMALL }), {
        align: 'left',
        left: 480,
        after: 40,
        line: 300
      }));
    });
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>
${parts.join('\n')}
<w:sectPr>
<w:headerReference w:type="default" r:id="rId2"/>
<w:footerReference w:type="default" r:id="rId3"/>
<w:pgSz w:w="11906" w:h="16838"/>
<w:pgMar w:top="1440" w:right="1418" w:bottom="1440" w:left="1418" w:header="851" w:footer="992" w:gutter="0"/>
<w:cols w:space="425"/>
<w:docGrid w:linePitch="312"/>
</w:sectPr>
</w:body>
</w:document>`;
}

/* ------------------------------------------------------------------ */
/* 正文：直接按页面上的章节块导出                                       */
/* ------------------------------------------------------------------ */

/**
 * 页面（报告预览 / 编辑态）和 Word 必须是同一份内容。
 * 这里直接吃 state.blocks，页面上看到什么，Word 里就是什么。
 * blocks 形状见 blocks.js：title / byline / abstract / keywords /
 * h1 / h2 / h3 / p / table / ref。
 */
function buildBlocksDocumentXml(blocks, fmt, meta = {}) {
  const F = fmt || resolveFormat();
  const parts = [];

  (blocks || []).forEach((block) => {
    const text = String(block?.text ?? '');
    switch (block?.type) {
      case 'title':
        parts.push(para(run(text, { bold: true, size: F.SIZE_TITLE, font: F.FONT_HEAD }), {
          align: 'center', before: 0, after: 160, line: 320
        }));
        break;
      case 'byline':
        parts.push(para(run(text, { size: F.SIZE_SMALL }), {
          align: 'center', after: 80, line: 280
        }));
        break;
      case 'abstract': {
        // 结构式摘要（【目的】【方法】…）前面也要有「摘要：」，与网页、Word
        // 另一条直出路径保持一致，不因摘要写法不同而消失
        parts.push(para(
          run('摘要：', { bold: true, size: F.SIZE_SMALL, font: F.FONT_HEAD })
            + run(text, { size: F.SIZE_SMALL }),
          { align: 'both', after: 80, line: 300 }
        ));
        break;
      }
      case 'keywords':
        parts.push(para(
          run('关键词：', { bold: true, size: F.SIZE_SMALL, font: F.FONT_HEAD }) + run(text, { size: F.SIZE_SMALL }),
          { align: 'both', after: 240, line: 300 }
        ));
        break;
      case 'h1':
        parts.push(h1(text, F));
        break;
      case 'h2':
        parts.push(h2(text, F));
        break;
      case 'h3':
        parts.push(h3(text, F));
        break;
      case 'p':
        parts.push(body(text, F));
        break;
      case 'ref':
        parts.push(para(run(text, { size: F.SIZE_SMALL }), {
          align: 'left', left: 480, after: 40, line: 300
        }));
        break;
      case 'table': {
        if (block.caption) parts.push(tableCaption(block.caption, F));
        const head = Array.isArray(block.head) ? block.head.map((h) => String(h ?? '')) : [];
        const rows = Array.isArray(block.rows)
          ? block.rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : [String(r ?? '')]))
          : [];
        if (head.length) {
          const cols = head.length;
          parts.push(table([head, ...rows], F));
        }
        // 表注紧接表下，字号比表内文字再小一档，是论文三线表的必备要素
        if (block.note) {
          parts.push(para(run(block.note, { size: F.SIZE_SMALL }), {
            align: 'left', before: 40, after: 160, line: 260
          }));
        }
        break;
      }
      default:
        break;
    }
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>
${parts.join('\n')}
<w:sectPr>
<w:headerReference w:type="default" r:id="rId2"/>
<w:footerReference w:type="default" r:id="rId3"/>
<w:pgSz w:w="11906" w:h="16838"/>
<w:pgMar w:top="1440" w:right="1418" w:bottom="1440" w:left="1418" w:header="851" w:footer="992" w:gutter="0"/>
<w:cols w:space="425"/>
<w:docGrid w:linePitch="312"/>
</w:sectPr>
</w:body>
</w:document>`;
}

/* ------------------------------------------------------------------ */
/* 页眉页脚                                                            */
/* ------------------------------------------------------------------ */

function buildHeaderXml(model, fmt = null) {
  const F = fmt || resolveFormat();
  const left = '护理个案分析报告';
  const right = model.author ? model.author : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
${para(
    run(left, { size: F.SIZE_SMALL }) + (right ? run(`　　${right}`, { size: F.SIZE_SMALL }) : ''),
    { align: 'center', after: 0, line: 240 }
  )}
</w:hdr>`;
}

function buildFooterXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>
<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman"/><w:sz w:val="21"/></w:rPr><w:t xml:space="preserve">第 </w:t></w:r>
<w:r><w:fldChar w:fldCharType="begin"/></w:r>
<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
<w:r><w:fldChar w:fldCharType="separate"/></w:r>
<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman"/><w:sz w:val="21"/></w:rPr><w:t>1</w:t></w:r>
<w:r><w:fldChar w:fldCharType="end"/></w:r>
<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman"/><w:sz w:val="21"/></w:rPr><w:t xml:space="preserve"> 页</w:t></w:r>
</w:p>
</w:ftr>`;
}

/* ------------------------------------------------------------------ */
/* 包结构                                                              */
/* ------------------------------------------------------------------ */

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults>
<w:rPrDefault><w:rPr>
<w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
<w:sz w:val="24"/><w:szCs w:val="24"/>
<w:lang w:val="en-US" w:eastAsia="zh-CN"/>
</w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr>
<w:spacing w:before="0" w:after="0" w:line="360" w:lineRule="auto"/>
<w:jc w:val="both"/>
</w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal">
<w:name w:val="Normal"/><w:qFormat/>
</w:style>
</w:styles>`;

/* 按用户选择的字体、字号、行距生成样式表 */
function stylesXml(fmt) {
  const f = fmt || resolveFormat();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults>
<w:rPrDefault><w:rPr>
<w:rFonts w:ascii="${f.FONT_BODY.ascii}" w:eastAsia="${f.FONT_BODY.eastAsia}" w:hAnsi="${f.FONT_BODY.hAnsi}" w:cs="${f.FONT_BODY.ascii}"/>
<w:sz w:val="${f.SIZE_BODY}"/><w:szCs w:val="${f.SIZE_BODY}"/>
<w:lang w:val="en-US" w:eastAsia="zh-CN"/>
</w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr>
<w:spacing w:before="0" w:after="0" w:line="${f.LINE}" w:lineRule="auto"/>
<w:jc w:val="both"/>
</w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal">
<w:name w:val="Normal"/><w:qFormat/>
</w:style>
</w:styles>`;
}
function coreXml(model) {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xmlEscape(model.title)}</dc:title>
<dc:subject>${xmlEscape(model.subtitle || '护理个案分析')}</dc:subject>
<dc:creator>${xmlEscape(model.author || '')}</dc:creator>
<cp:keywords>${xmlEscape((model.keywords || []).join('；'))}</cp:keywords>
<cp:lastModifiedBy>${xmlEscape(model.author || '')}</cp:lastModifiedBy>
<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
</cp:coreProperties>`;
}

const APP_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
<Application>Microsoft Office Word</Application>
<AppVersion>16.0000</AppVersion>
</Properties>`;

/* ------------------------------------------------------------------ */

export function buildReportDocxBlob(model, format = {}, overrides = {}) {
  if (!model) throw new Error('没有可导出的报告');
  const fmt = resolveFormat(format);
  const files = [
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'word/document.xml', data: buildDocumentXml(model, fmt, overrides) },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/styles.xml', data: stylesXml(fmt) },
    { name: 'word/header1.xml', data: buildHeaderXml(model, fmt) },
    { name: 'word/footer1.xml', data: buildFooterXml() },
    { name: 'docProps/core.xml', data: coreXml(model) },
    { name: 'docProps/app.xml', data: APP_XML }
  ];
  return buildZip(files);
}

/**
 * 按页面章节块导出：页面上显示的（含 AI 修改、手改、改标题、增删小节）
 * 就是 Word 里的内容。这是报告页「下载 Word」应该走的通道。
 */
export function buildBlocksDocxBlob(blocks, format = {}, meta = {}) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error('没有可导出的内容');
  const fmt = resolveFormat(format);
  const titleBlock = blocks.find((b) => b.type === 'title');
  const keywordsBlock = blocks.find((b) => b.type === 'keywords');
  const bylineBlock = blocks.find((b) => b.type === 'byline');

  const model = {
    title: meta.title || titleBlock?.text || '护理个案分析',
    subtitle: '护理个案分析',
    author: meta.author || '',
    keywords: keywordsBlock
      ? String(keywordsBlock.text).split(/[；;]/).map((s) => s.trim()).filter(Boolean)
      : []
  };

  const files = [
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'word/document.xml', data: buildBlocksDocumentXml(blocks, fmt, meta) },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/styles.xml', data: stylesXml(fmt) },
    { name: 'word/header1.xml', data: buildHeaderXml(model, fmt) },
    { name: 'word/footer1.xml', data: buildFooterXml() },
    { name: 'docProps/core.xml', data: coreXml(model) },
    { name: 'docProps/app.xml', data: APP_XML }
  ];
  return buildZip(files);
}

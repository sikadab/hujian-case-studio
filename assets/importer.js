/* 护见 · 模板与范例解析
   文件只在浏览器本地读取，不上传到服务器。 */

import { DEVICE_OPTIONS, emptyCase } from './data.js';
import { normalizeCase } from './engine.js';

export const FILE_ACCEPT = '.docx,.md,.markdown,.txt,.json';
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const KNOWN_HEADINGS = [
  '摘要', '概述', '一般资料', '患者资料', '病人资料', '病例资料', '病例概况', '病例介绍',
  '主诉', '现病史', '既往史', '过敏史', '目前用药', '用药情况', '手术史', '身体评估',
  '护理评估', '健康评估', '护理诊断', '护理问题', '护理目标', '护理措施', '护理干预',
  '护理计划', '护理评价', '效果评价', '护理结局', '个案分析', '讨论', '反思', '体会',
  '出院指导', '延续护理', '健康教育', '随访计划', '参考文献'
];

const SECTION_KEY_RULES = [
  { key: 'abstract', pattern: /摘要|概述/ },
  { key: 'priorities', pattern: /护理诊断|护理问题|健康问题|诊断依据/ },
  { key: 'diagnoses', pattern: /护理目标|护理措施|护理干预|护理计划|干预措施|实施方案/ },
  { key: 'assessment', pattern: /护理评估|健康评估|身体评估|风险评估/ },
  { key: 'evaluation', pattern: /护理评价|效果评价|护理效果|护理结局|结局评价/ },
  { key: 'discussion', pattern: /个案分析|讨论|反思|体会|启示/ },
  { key: 'discharge', pattern: /出院指导|延续护理|健康教育|随访/ },
  { key: 'references', pattern: /参考文献/ },
  { key: 'profile', pattern: /一般资料|患者资料|病人资料|病例资料|病例概况|病例介绍|病史|主诉|现病史|既往史|过敏史|用药/ }
];

const DEPT_RULES = [
  /骨科|髋|股骨|骨折/,
  /内分泌|糖尿病/,
  /神经内科|脑梗|脑卒中|偏瘫/,
  /呼吸|慢阻肺|COPD|肺炎/i,
  /心内|心衰|心力衰竭|冠心病/,
  /胃肠|胃|肠|肿瘤/,
  /肾内|肾|透析/,
  /ICU|重症/
];

function fail(message) {
  throw new Error(message);
}

function extensionOf(fileName = '') {
  const match = String(fileName).toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

function fileKind(extension) {
  if (extension === 'docx') return 'docx';
  if (extension === 'json') return 'json';
  if (['md', 'markdown', 'txt'].includes(extension)) return 'text';
  return '';
}

function normalizeHeading(value) {
  return String(value || '')
    .replace(/^\s*#{1,6}\s*/, '')
    .replace(/^\s*[-*•]\s+/, '')
    .replace(/^\*{1,3}|\*{1,3}$/g, '')
    .replace(/[：:]\s*$/, '')
    .replace(/^\s*[一二三四五六七八九十百]+[、.．]\s*/, '')
    .replace(/^\s*第[一二三四五六七八九十百]+[章节部分][、.．]?\s*/, '')
    .replace(/^\s*\d{1,2}(?:\.\d{1,2})*[、.．]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function headingFromLine(line) {
  const raw = String(line || '').trim();
  if (!raw || raw.length > 48) return '';
  const markdown = raw.match(/^#{1,5}\s+(.+)$/);
  if (markdown) return normalizeHeading(markdown[1]);
  const numbered = raw.match(/^(?:[一二三四五六七八九十百]+[、.．]|第[一二三四五六七八九十百]+[章节部分][、.．]?|\d{1,2}(?:\.\d{1,2})*[、.．])\s*(.+)$/);
  if (numbered && numbered[1].length <= 28 && !/[。；;]/.test(numbered[1])) {
    return normalizeHeading(numbered[1]);
  }
  const plain = normalizeHeading(raw);
  if (!plain || plain.length > 26 || /[。；;]/.test(plain)) return '';
  if (KNOWN_HEADINGS.some((heading) => plain === heading || plain.startsWith(`${heading}（`) || plain.startsWith(`${heading}(`))) {
    return plain;
  }
  if (/^【[^】]{2,24}】$/.test(raw)) return plain;
  return '';
}

function cleanContent(lines) {
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s*[-*•]\s?/gm, '')
    .trim();
}

function sectionKey(heading) {
  const clean = normalizeHeading(heading);
  for (const rule of SECTION_KEY_RULES) {
    if (rule.pattern.test(clean)) return rule.key;
  }
  return '';
}

function countWords(text) {
  const chinese = (String(text).match(/[\u4e00-\u9fff]/g) || []).length;
  const words = (String(text).match(/[a-zA-Z0-9]+/g) || []).length;
  return chinese + words;
}

function inferStyle(text) {
  const sample = String(text).slice(0, 12000);
  if (/反思|体会|启示|教学查房|教学讨论/.test(sample)) return 'reflective';
  if (/汇报|简要|精炼|重点突出/.test(sample)) return 'briefing';
  return 'academic';
}

function placeholderList(text) {
  const matches = String(text).match(/\{\{[^}\n]{1,30}\}\}|【[^】\n]{1,22}】|＿{2,}|_{4,}|\[[^\]\n]{1,22}\]/g) || [];
  return [...new Set(matches)].slice(0, 8);
}

export async function readSourceFile(file) {
  if (!file) fail('没有读取到文件，请重新选择。');
  if (file.size > MAX_FILE_BYTES) fail('文件超过 8 MB，请压缩或拆分后再上传。');
  const extension = extensionOf(file.name);
  const kind = fileKind(extension);
  if (!kind) fail('暂不支持这个文件格式。请上传 .docx、.md、.txt 或 .json 文件。');
  if (kind === 'docx') {
    const text = await extractDocxText(await file.arrayBuffer());
    if (!text.trim()) fail('文档里没有解析到文字。请确认不是扫描件，或另存为 .docx / .txt 后再试。');
    return { fileName: file.name, extension, size: file.size, kind, text, json: null };
  }
  const text = (await file.text()).replace(/\r\n/g, '\n').trim();
  if (!text) fail('文件是空的，没有可解析的内容。');
  if (kind === 'json') {
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (error) {
      fail('JSON 文件格式不正确，请检查括号、逗号或引号。');
    }
    return { fileName: file.name, extension, size: file.size, kind, text, json };
  }
  return { fileName: file.name, extension, size: file.size, kind, text, json: null };
}

/* --------------------------------------------------------------------------
   DOCX：读取 word/document.xml
   -------------------------------------------------------------------------- */

function findSignature(view, signature, fromEnd = false) {
  const total = view.byteLength;
  if (fromEnd) {
    for (let i = total - 22; i >= Math.max(0, total - 65557); i -= 1) {
      if (view.getUint32(i, true) === signature) return i;
    }
    return -1;
  }
  for (let i = 0; i <= total - 4; i += 1) {
    if (view.getUint32(i, true) === signature) return i;
  }
  return -1;
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    fail('当前浏览器不支持解压 DOCX，请改用 Chrome、Edge 或直接上传 .txt / .md。');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function extractDocxText(buffer) {
  try {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const eocd = findSignature(view, 0x06054b50, true);
    if (eocd < 0) fail('无法识别这个 DOCX 文件，请重新导出后再试。');
    const totalEntries = view.getUint16(eocd + 10, true);
    const centralOffset = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder('utf-8');
    let pointer = centralOffset;
    let target = null;
    for (let index = 0; index < totalEntries; index += 1) {
      if (view.getUint32(pointer, true) !== 0x02014b50) break;
      const method = view.getUint16(pointer + 10, true);
      const compressedSize = view.getUint32(pointer + 20, true);
      const fileNameLength = view.getUint16(pointer + 28, true);
      const extraLength = view.getUint16(pointer + 30, true);
      const commentLength = view.getUint16(pointer + 32, true);
      const localOffset = view.getUint32(pointer + 42, true);
      const name = decoder.decode(bytes.slice(pointer + 46, pointer + 46 + fileNameLength)).replace(/\\/g, '/');
      if (name === 'word/document.xml') {
        target = { method, compressedSize, localOffset };
      }
      pointer += 46 + fileNameLength + extraLength + commentLength;
    }
    if (!target) fail('这个 DOCX 里没有找到正文内容。');
    if (view.getUint32(target.localOffset, true) !== 0x04034b50) fail('DOCX 文件结构异常，无法读取。');
    const localNameLength = view.getUint16(target.localOffset + 26, true);
    const localExtraLength = view.getUint16(target.localOffset + 28, true);
    const dataStart = target.localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.slice(dataStart, dataStart + target.compressedSize);
    const data = target.method === 0 ? compressed : await inflateRaw(compressed);
    const xml = decoder.decode(data);
    return xml
      .replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '')
      .replace(/<w:tab[^>]*\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<\/w:tc>/g, '\t')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/w:tr>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch (error) {
    if (error?.message?.includes('DOCX') || error?.message?.includes('浏览器')) throw error;
    fail('DOCX 读取失败。请确认文件没有加密，或另存为 .txt 后再试。');
  }
}

/* --------------------------------------------------------------------------
   模板分析
   -------------------------------------------------------------------------- */

export function extractOutline(text) {
  const normalized = String(text || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const sections = [];
  let current = { heading: '前言', contentLines: [] };
  let preface = [];
  const pushCurrent = () => {
    if (current.heading === '前言') {
      if (current.contentLines.join('').trim()) preface = current.contentLines.slice();
      return;
    }
    sections.push({
      heading: current.heading,
      content: cleanContent(current.contentLines)
    });
  };
  lines.forEach((line) => {
    const heading = headingFromLine(line);
    if (heading) {
      pushCurrent();
      current = { heading, contentLines: [] };
    } else {
      current.contentLines.push(line);
    }
  });
  pushCurrent();
  return {
    sections: sections.filter((section) => section.heading),
    preface: cleanContent(preface),
    lineCount: lines.length
  };
}

function templateFromStructuredJson(json) {
  if (!json || typeof json !== 'object') return null;
  const source = Array.isArray(json) ? json[0] : (json.template || json);
  if (!source || typeof source !== 'object') return null;
  const rawSections = source.outline || source.sections;
  if (Array.isArray(rawSections) && rawSections.length) {
    return rawSections.map((item) => {
      if (typeof item === 'string') return { heading: normalizeHeading(item), content: '' };
      return {
        heading: normalizeHeading(item.heading || item.title || item.name || ''),
        content: String(item.content || item.text || item.description || '').trim()
      };
    }).filter((item) => item.heading);
  }
  if (source.profile || source.assessment) {
    return [
      { heading: '病例概况', content: '' },
      { heading: '护理评估', content: '' },
      { heading: '护理诊断与优先级', content: '' },
      { heading: '护理目标与措施', content: '' },
      { heading: '护理评价', content: '' },
      { heading: '个案分析与讨论', content: '' },
      { heading: '出院指导与延续护理', content: '' },
      { heading: '参考文献', content: '' }
    ];
  }
  return null;
}

export function analyzeTemplateSource(source) {
  const fallbackSections = templateFromStructuredJson(source.json);
  const extracted = fallbackSections ? { sections: fallbackSections, preface: '' } : extractOutline(source.text);
  const outline = [];
  const mapping = {};
  extracted.sections.forEach((section) => {
    const key = sectionKey(section.heading);
    const normalized = { ...section, key };
    outline.push(normalized);
    if (key && !mapping[key]) mapping[key] = section.heading;
  });
  const mappedCount = Object.keys(mapping).length;
  const placeholders = placeholderList(source.text);
  const styleHint = inferStyle(source.text);
  const confidence = mappedCount >= 5 ? 'high' : mappedCount >= 3 ? 'medium' : 'low';
  return {
    fileName: source.fileName,
    extension: source.extension,
    rawText: source.text,
    outline,
    mapping,
    mappedCount,
    placeholders,
    styleHint,
    confidence,
    wordCount: countWords(source.text),
    sectionCount: outline.length,
    preface: extracted.preface,
    summary: `${outline.length} 个章节 · ${mappedCount} 个映射到报告结构${placeholders.length ? ` · ${placeholders.length} 个占位符` : ''}`,
    note: fallbackSections ? '已读取结构化模板中的章节设置。' : '按标题和编号自动识别章节；未识别的标题不会强行改写内容。'
  };
}

/* --------------------------------------------------------------------------
   范例分析
   -------------------------------------------------------------------------- */

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = String(text).match(pattern);
    if (match && match[1]) return match[1].trim();
  }
  return '';
}

function findSectionContent(analysis, patterns) {
  const sections = analysis?.sections || [];
  const matched = sections.filter((section) => patterns.some((pattern) => pattern.test(section.heading)));
  return matched.map((section) => section.content).filter(Boolean).join('\n').trim();
}

function anonymizeName(name) {
  const clean = String(name || '').replace(/[（(].*?[）)]/g, '').replace(/\s+/g, '').trim();
  if (!clean || /患者|病人|匿名|化名|某某/.test(clean)) return '上传范例患者（化名）';
  return `${clean.slice(0, 1)}**（化名）`;
}

function parseVitals(text) {
  const vitals = {};
  const temp = firstMatch(text, [/(?:体温|T)\s*[:：]?\s*(\d{2}(?:\.\d)?)\s*(?:℃|度)?/i]);
  const pulse = firstMatch(text, [/(?:脉搏|心率|P)\s*[:：]?\s*(\d{2,3})\s*(?:次\/分)?/i]);
  const resp = firstMatch(text, [/(?:呼吸|R)\s*[:：]?\s*(\d{1,2})\s*(?:次\/分)?/i]);
  const bp = firstMatch(text, [/(?:血压|BP)\s*[:：]?\s*(\d{2,3}\s*[\/／]\s*\d{2,3})/i]);
  const spo2 = firstMatch(text, [/(?:SpO[₂2]|血氧饱和度)\s*[:：]?\s*(\d{2,3})\s*%?/i]);
  const pain = firstMatch(text, [/(?:NRS|疼痛评分|疼痛)\s*[:：]?\s*(\d{1,2})(?:\s*分)?/i]);
  if (temp) vitals.temp = temp;
  if (pulse) vitals.pulse = pulse;
  if (resp) vitals.resp = resp;
  if (bp) vitals.bp = bp.replace(/／/g, '/').replace(/\s+/g, '');
  if (spo2) vitals.spo2 = spo2;
  if (pain) vitals.pain = pain;
  return vitals;
}

function parseScores(text) {
  const scores = {};
  const adl = firstMatch(text, [/(?:Barthel|ADL|日常生活活动能力)[^\d]{0,14}(\d{1,3})/i]);
  const morse = firstMatch(text, [/(?:Morse|跌倒风险)[^\d]{0,14}(\d{1,3})/i]);
  const braden = firstMatch(text, [/(?:Braden|压力性损伤风险)[^\d]{0,14}(\d{1,3})/i]);
  if (adl) scores.adl = adl;
  if (morse) scores.morse = morse;
  if (braden) scores.braden = braden;
  return scores;
}

function parseLabs(text) {
  const labs = {};
  const albumin = firstMatch(text, [/(?:白蛋白|ALB)\s*[:：]?\s*(\d{1,3}(?:\.\d)?)/i]);
  const hemoglobin = firstMatch(text, [/(?:血红蛋白|Hb)\s*[:：]?\s*(\d{1,3})/i]);
  const glucose = firstMatch(text, [/(?:空腹血糖|血糖|GLU)\s*[:：]?\s*(\d{1,2}(?:\.\d)?)/i]);
  const creatinine = firstMatch(text, [/(?:肌酐|Cr)\s*[:：]?\s*(\d{1,4})/i]);
  const wbc = firstMatch(text, [/(?:白细胞|WBC)\s*[:：]?\s*(\d{1,2}(?:\.\d)?)/i]);
  if (albumin) labs.albumin = albumin;
  if (hemoglobin) labs.hemoglobin = hemoglobin;
  if (glucose) labs.glucose = glucose;
  if (creatinine) labs.creatinine = creatinine;
  if (wbc) labs.wbc = wbc;
  return labs;
}

function normalizeEducation(value) {
  const raw = String(value || '').trim();
  if (/小学/.test(raw)) return '小学及以下';
  if (/初中/.test(raw)) return '初中';
  if (/高中|中专|职高/.test(raw)) return '高中/中专';
  if (/大专|本科|硕士|博士/.test(raw)) return '大专及以上';
  return raw.slice(0, 12);
}

function normalizeDept(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/心内|心血管/.test(raw)) return '心血管内科';
  if (/内分泌/.test(raw)) return '内分泌科';
  if (/神经内|神内/.test(raw)) return '神经内科';
  if (/呼吸/.test(raw)) return '呼吸与危重症医学科';
  if (/肾内/.test(raw)) return '肾内科';
  if (/胃肠/.test(raw)) return '胃肠外科';
  if (/重症|ICU/i.test(raw)) return '重症医学科';
  if (/骨科|创伤/.test(raw)) return '骨科';
  return raw.slice(0, 20);
}

function inferDept(text) {
  const explicit = firstMatch(text, [/科室\s*[:：]\s*([^\n，,。；;]{2,20})/]);
  if (explicit) return normalizeDept(explicit);
  const index = DEPT_RULES.findIndex((pattern) => pattern.test(text));
  return [
    '骨科', '内分泌科', '神经内科', '呼吸与危重症医学科', '心血管内科',
    '胃肠外科', '肾内科', '重症医学科'
  ][index] || '';
}

function parseTextCase(source, options = {}) {
  const text = source.text;
  const outline = extractOutline(text);
  const profile = {};
  const assessment = {};
  const fields = [];

  const rawName = firstMatch(text, [
    /(?:患者姓名|姓名|患者称呼)\s*[:：]\s*([^\n，,。；;]{1,20})/,
    /患者\s*[（(]?([\u4e00-\u9fa5]{2,4})[）)]?\s*[，,]\s*(?:男|女)/
  ]);
  if (rawName) {
    profile.name = options.anonymize === false ? rawName : anonymizeName(rawName);
    fields.push('姓名');
  } else if (options.anonymize !== false) {
    profile.name = '上传范例患者（化名）';
  }
  const age = firstMatch(text, [/\b(\d{1,3})\s*岁/]);
  if (age) { profile.age = age; fields.push('年龄'); }
  const gender = firstMatch(text, [/(?:性别\s*[:：]\s*)?(男|女)性/, /性别\s*[:：]\s*(男|女)/, /患者\s*[，,]\s*(男|女)/, /[，,]\s*(男|女)\s*[，,]\s*\d{1,3}\s*岁/]);
  if (gender) { profile.gender = gender; fields.push('性别'); }
  const dept = inferDept(text);
  if (dept) { profile.dept = dept; fields.push('科室'); }
  const admissionDate = firstMatch(text, [/(?:入院日期|入院时间|入院于)\s*[:：]?\s*(\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)/]);
  if (admissionDate) {
    profile.admissionDate = admissionDate.replace(/[年月/.]/g, '-').replace(/日/g, '').replace(/-+/g, '-');
    fields.push('入院日期');
  }
  const occupation = firstMatch(text, [/(?:职业|工作单位)\s*[:：]\s*([^\n，,。；;]{2,20})/, /(退休教师|退休工人|退休职工|教师|职工|农民|工程师|会计|职员|个体经营者)/]);
  if (occupation) { profile.occupation = occupation.replace(/^(?:职业|工作单位)\s*[:：]\s*/, '').trim(); fields.push('职业'); }
  const education = firstMatch(text, [/(?:文化程度|学历)\s*[:：]\s*([^\n，,。；;]{2,12})/, /(小学及以下|初中|高中|中专|大专|本科|硕士及以上)/]);
  if (education) { profile.education = normalizeEducation(education.replace(/^(?:文化程度|学历)\s*[:：]\s*/, '').trim()); fields.push('文化程度'); }
  const marital = firstMatch(text, [/(?:婚姻状况|婚姻)\s*[:：]\s*(未婚|已婚|离异|丧偶)/, /(未婚|已婚|离异|丧偶)/]);
  if (marital) { profile.marital = marital; fields.push('婚姻状况'); }
  const nursingLevel = firstMatch(text, [/(?:护理级别|护理等级)\s*[:：]\s*(特级护理|一级护理|二级护理|三级护理)/, /(特级护理|一级护理|二级护理|三级护理)/]);
  if (nursingLevel) { profile.nursingLevel = nursingLevel; fields.push('护理级别'); }
  const diagnosis = firstMatch(text, [
    /(?:主要诊断|入院诊断|临床诊断|诊断)\s*[:：]\s*([^\n。；;]{2,64})/,
    /诊断为\s*([^\n。；;]{2,64})/,
    // 自然叙述里的诊断：靠疾病名词兜底
    /([\u4e00-\u9fa50-9A-Za-z]{0,12}(?:慢性阻塞性肺疾病|骨折|粗隆间|股骨颈|脑卒中|脑梗死|脑梗塞|糖尿病|心力衰竭|心衰|慢阻肺|肺气肿|肺炎|胃癌|肠癌|肺癌|肿瘤|肾衰|尿毒症|前列腺增生|胆囊炎|阑尾炎|肠梗阻|胰腺炎|肝硬化|贫血|高血压)[\u4e00-\u9fa50-9A-Za-z]{0,10})/
  ]);
  if (diagnosis) {
    profile.diagnosis = diagnosis
      .replace(/[，,、]$/, '')
      // 去掉把入院/就诊等动作词一起吞进来的情况
      .replace(/(?:入院|就诊|收入院|来院)$/, '')
      .trim();
    fields.push('主要诊断');
  }
  const chief = findSectionContent(outline, [/^主诉$/, /主诉/]) || firstMatch(text, [/主诉\s*[:：]\s*([^\n]{3,120})/]) || firstMatch(text, [/(?:因|以)\s*([^，。；\n]{2,60}?)(?:入院|就诊|收入院)/]);
  if (chief) { profile.chiefComplaint = chief.replace(/^主诉\s*[:：]\s*/, '').trim(); fields.push('主诉'); }
  const current = findSectionContent(outline, [/^现病史$/, /现病史/]) || firstMatch(text, [/现病史\s*[:：]\s*([\s\S]{5,500}?)(?=\n(?:既往史|过敏史|目前用药|用药情况|护理评估)|$)/]);
  if (current) { profile.currentHistory = current.replace(/^现病史\s*[:：]\s*/, '').trim(); fields.push('现病史'); }
  const past = findSectionContent(outline, [/^既往史$/, /既往史/]) || firstMatch(text, [/既往史\s*[:：]\s*([^\n]{2,240})/]);
  if (past) { profile.pastHistory = past.replace(/^既往史\s*[:：]\s*/, '').trim(); fields.push('既往史'); }
  const allergy = findSectionContent(outline, [/^过敏史$/, /过敏史/]) || firstMatch(text, [/过敏史\s*[:：]\s*([^\n]{2,100})/]);
  if (allergy) { profile.allergy = allergy.replace(/^过敏史\s*[:：]\s*/, '').trim(); fields.push('过敏史'); }
  const meds = findSectionContent(outline, [/^目前用药$/, /^用药情况$/, /用药/]) || firstMatch(text, [/(?:目前用药|用药情况)\s*[:：]\s*([^\n]{2,200})/]);
  if (meds) { profile.meds = meds.replace(/^(?:目前用药|用药情况)\s*[:：]\s*/, '').trim(); fields.push('用药'); }
  const surgery = findSectionContent(outline, [/^手术/, /手术史/]) || firstMatch(text, [/手术\s*[:：]\s*([^\n]{2,160})/]);
  if (surgery) {
    profile.surgery = surgery.replace(/^手术(?:史)?\s*[:：]\s*/, '').replace(/[。；;\s]+$/, '').trim();
    fields.push('手术');
  }
  const height = firstMatch(text, [/身高\s*[:：]?\s*(\d{2,3})\s*(?:cm|厘米)/i]);
  const weight = firstMatch(text, [/体重\s*[:：]?\s*(\d{2,3})\s*(?:kg|公斤|千克)/i]);
  if (height) profile.height = height;
  if (weight) profile.weight = weight;
  if (height || weight) fields.push('身高体重');
  const vitals = parseVitals(text);
  if (Object.keys(vitals).length) {
    assessment.vitals = vitals;
    fields.push('生命体征');
  }
  const scores = parseScores(text);
  if (Object.keys(scores).length) {
    assessment.scores = scores;
    fields.push('护理评分');
  }
  const labs = parseLabs(text);
  if (Object.keys(labs).length) {
    assessment.labs = labs;
    fields.push('检验指标');
  }
  const psycho = {};
  if (/焦虑/.test(text)) psycho.mood = '焦虑';
  else if (/恐惧/.test(text)) psycho.mood = '恐惧';
  else if (/低落|抑郁/.test(text)) psycho.mood = '低落';
  if (/睡眠(?:差|障碍)|入睡困难|夜间易醒/.test(text)) psycho.sleep = '差';
  else if (/睡眠一般/.test(text)) psycho.sleep = '一般';
  if (/独居/.test(text)) psycho.residence = '独居';
  else if (/与家人同住|和家人同住/.test(text)) psycho.residence = '与家人同住';
  const caregiver = firstMatch(text, [/主要照护者(?:为|是)?\s*[:：]?\s*([^\n，,。；;]{1,12})/, /(?:由|依靠)([^\n，,。；;]{1,8})(?:照顾|照护)/]);
  if (caregiver) psycho.caregiver = caregiver;
  if (/健康素养较高|文化程度.*(?:大专|本科|硕士)/.test(text)) psycho.literacy = '较高';
  else if (/健康素养较低|文化程度.*(?:小学|初中)|小学及以下/.test(text)) psycho.literacy = '较低';
  if (/经济压力大|经济负担重|经济困难/.test(text)) psycho.economic = '有压力';
  else if (/经济(?:负担|状况)?一般/.test(text)) psycho.economic = '一般';
  else if (/无经济压力|经济无压力/.test(text)) psycho.economic = '无压力';
  if (/认知(?:功能)?(?:正常|清楚)/.test(text)) psycho.cognition = '正常';
  else if (/认知(?:功能)?(?:下降|减退)|痴呆/.test(text)) psycho.cognition = '轻度下降';
  const quotes = [...text.matchAll(/[“"]([^”"\n]{6,90})[”"]/g)].map((match) => match[1].trim());
  const concern = quotes.find((quote) => /担心|怕|希望|想|顾虑|最关心/.test(quote)) || '';
  if (concern) {
    psycho.concerns = concern;
    fields.push('患者关切');
  }
  if (Object.keys(psycho).length) {
    assessment.psycho = psycho;
    if (!fields.includes('患者关切')) fields.push('心理社会');
  }
  const devices = DEVICE_OPTIONS.filter((device) => {
    if (text.includes(device)) return true;
    if (device === '腹腔/切口引流管') return /引流管/.test(text);
    if (device === '外周静脉留置针') return /静脉留置针|留置针/.test(text);
    if (device === '中心静脉导管') return /中心静脉导管|CVC/i.test(text);
    if (device === '人工气道') return /气管插管|气管切开|人工气道/.test(text);
    return false;
  });
  if (devices.length) {
    assessment.devices = devices;
    fields.push('管路与支持');
  }
  if (/神志(?:清楚|清醒)|意识(?:清楚|清醒)/.test(text)) assessment.consciousness = '清醒';
  else if (/嗜睡/.test(text)) assessment.consciousness = '嗜睡';
  else if (/意识模糊|谵妄/.test(text)) assessment.consciousness = '意识模糊';
  if (/卧床|不能下床/.test(text)) assessment.mobility = '卧床';
  else if (/需协助行走|需要协助行走|助行器|搀扶/.test(text)) assessment.mobility = '需协助行走';
  else if (/床旁活动/.test(text)) assessment.mobility = '床旁活动';
  else if (/自主行走|活动自如/.test(text)) assessment.mobility = '自主行走';
  const difficulties = findSectionContent(outline, [/护理难点/, /讨论/, /反思/, /体会/]) ||
    firstMatch(text, [/护理难点\s*[:：]\s*([^\n]{5,300})/]);
  if (difficulties) {
    assessment.difficulties = difficulties.replace(/^护理难点\s*[:：]\s*/, '').slice(0, 500);
    fields.push('护理难点');
  }
  const outcomeText = findSectionContent(outline, [/实施后/, /结局/, /护理结局/]) ||
    firstMatch(text, [/(?:实施后(?:结局)?|干预后|出院时)\s*[:：]?\s*([^\n]{5,300})/]);
  if (outcomeText && !/待评价|尚未|未记录/.test(outcomeText)) {
    fields.push('实施后结局');
  }
  const styleHint = inferStyle(text);
  const base = emptyCase();
  base.id = `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  base.profile = { ...base.profile, ...profile };
  base.assessment = {
    ...base.assessment,
    ...assessment,
    vitals: { ...base.assessment.vitals, ...(assessment.vitals || {}) },
    scores: { ...base.assessment.scores, ...(assessment.scores || {}) },
    labs: { ...base.assessment.labs, ...(assessment.labs || {}) },
    psycho: { ...base.assessment.psycho, ...(assessment.psycho || {}) }
  };
  base.options = {
    ...base.options,
    style: styleHint,
    outcome: outcomeText && !/待评价|尚未|未记录/.test(outcomeText) ? outcomeText : ''
  };
  base.step = 1;
  base.isImported = options.imported !== false;
  base.narrative = options.attachNarrative ? text : undefined;
  base.narrativeDirty = false;
  const confidence = fields.length >= 8 ? 'high' : fields.length >= 4 ? 'medium' : 'low';
  const warnings = [];
  if (rawName && options.anonymize !== false) warnings.push('上传范例中的姓名已自动替换为“姓氏 + **（化名）”。');
  if (!profile.diagnosis) warnings.push('没有识别出主要诊断，请在导入后补充。');
  if (!Object.keys(scores).length) warnings.push('没有识别出 Morse / Braden / Barthel 评分，报告会标注为待补充。');
  if (!Object.keys(psycho).length) warnings.push('没有识别出心理社会资料，建议导入后补充。');
  return {
    fileName: source.fileName,
    extension: source.extension,
    rawText: text,
    caseData: base,
    fields: [...new Set(fields)],
    fieldCount: new Set(fields).size,
    confidence,
    confidenceLabel: confidence === 'high' ? '较高' : confidence === 'medium' ? '一般' : '有限',
    warnings,
    styleHint,
    outline,
    summary: `识别到 ${new Set(fields).size} 类资料${profile.diagnosis ? `，主要诊断为「${profile.diagnosis}」` : ''}。`
  };
}

function parseStructuredCase(source) {
  const raw = Array.isArray(source.json) ? source.json[0] : (source.json?.case || source.json);
  if (!raw || typeof raw !== 'object' || (!raw.profile && !raw.assessment)) return null;
  const base = normalizeCase(raw);
  base.id = `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (base.profile.name) base.profile.name = anonymizeName(base.profile.name);
  base.isImported = true;
  base.step = 1;
  const fields = [];
  if (base.profile.name) fields.push('姓名');
  if (base.profile.age) fields.push('年龄');
  if (base.profile.gender) fields.push('性别');
  if (base.profile.dept) fields.push('科室');
  if (base.profile.diagnosis) fields.push('主要诊断');
  if (base.profile.chiefComplaint) fields.push('主诉');
  if (base.profile.currentHistory) fields.push('现病史');
  if (Object.values(base.assessment.vitals || {}).some(Boolean)) fields.push('生命体征');
  if (Object.values(base.assessment.scores || {}).some(Boolean)) fields.push('护理评分');
  if (Object.values(base.assessment.labs || {}).some(Boolean)) fields.push('检验指标');
  if (base.options.outcome) fields.push('实施后结局');
  return {
    fileName: source.fileName,
    extension: source.extension,
    rawText: source.text,
    caseData: base,
    fields,
    fieldCount: fields.length,
    confidence: fields.length >= 7 ? 'high' : fields.length >= 4 ? 'medium' : 'low',
    confidenceLabel: fields.length >= 7 ? '较高' : fields.length >= 4 ? '一般' : '有限',
    warnings: base.profile.name ? ['结构化资料中的姓名已自动匿名化。'] : [],
    styleHint: base.options.style || 'academic',
    outline: [],
    summary: `已读取结构化个案资料，包含 ${fields.length} 类字段。`
  };
}

export function analyzeExampleSource(source) {
  const structured = parseStructuredCase(source);
  if (structured) return structured;
  return parseTextCase(source);
}

export function analyzeNarrativeText(text) {
  const result = parseTextCase(
    { fileName: '整段病例', extension: 'txt', text, json: null },
    { anonymize: false, imported: false, attachNarrative: true }
  );
  const warnings = [...result.warnings];
  if (!result.caseData.profile.name) {
    warnings.push('没有识别到患者称呼，建议在整段病例中补上姓名或化名。');
  }
  return {
    ...result,
    warnings,
    summary: `已从整段病例中识别 ${result.fieldCount} 类资料${result.caseData.profile.diagnosis ? `，主要诊断为「${result.caseData.profile.diagnosis}」` : ''}。`
  };
}

export function buildNarrativeFromCase(caseData) {
  if (!caseData) return '';
  const p = caseData.profile || {};
  const a = caseData.assessment || {};
  const psycho = a.psycho || {};
  const lines = [];
  const basics = [];
  if (p.name) basics.push(`姓名：${p.name}`);
  if (p.age) basics.push(`年龄：${p.age}岁`);
  if (p.gender) basics.push(`性别：${p.gender}`);
  if (p.dept) basics.push(`科室：${p.dept}`);
  if (p.admissionDate) basics.push(`入院日期：${p.admissionDate}`);
  if (p.occupation) basics.push(`职业：${p.occupation}`);
  if (p.education) basics.push(`文化程度：${p.education}`);
  if (p.marital) basics.push(`婚姻状况：${p.marital}`);
  if (p.nursingLevel) basics.push(`护理级别：${p.nursingLevel}`);
  if (basics.length) lines.push(`${basics.join('，')}。`);
  if (p.diagnosis) lines.push(`主要诊断：${p.diagnosis}。`);
  if (p.chiefComplaint) lines.push(`主诉：${p.chiefComplaint}`);
  if (p.currentHistory) lines.push(`现病史：${p.currentHistory}`);
  if (p.pastHistory) lines.push(`既往史：${p.pastHistory}`);
  if (p.allergy) lines.push(`过敏史：${p.allergy}`);
  if (p.meds) lines.push(`目前用药：${p.meds}`);
  if (p.surgery) lines.push(`手术：${p.surgery}`);
  if (p.height || p.weight) lines.push(`身高：${p.height || '未记录'}cm，体重：${p.weight || '未记录'}kg。`);
  const vitals = [];
  if (a.vitals?.temp) vitals.push(`T ${a.vitals.temp}℃`);
  if (a.vitals?.pulse) vitals.push(`P ${a.vitals.pulse}次/分`);
  if (a.vitals?.resp) vitals.push(`R ${a.vitals.resp}次/分`);
  if (a.vitals?.bp) vitals.push(`BP ${a.vitals.bp}mmHg`);
  if (a.vitals?.spo2) vitals.push(`SpO₂ ${a.vitals.spo2}%`);
  if (a.vitals?.pain) vitals.push(`NRS ${a.vitals.pain}分`);
  if (vitals.length) lines.push(`生命体征：${vitals.join('，')}。`);
  const scores = [];
  if (a.scores?.morse) scores.push(`Morse ${a.scores.morse}分`);
  if (a.scores?.braden) scores.push(`Braden ${a.scores.braden}分`);
  if (a.scores?.adl) scores.push(`Barthel ${a.scores.adl}分`);
  if (scores.length) lines.push(`护理评估：${scores.join('，')}。`);
  if (a.consciousness || a.mobility) {
    lines.push(`当前状态：${[a.consciousness && `神志${a.consciousness}`, a.mobility && `行走与转移${a.mobility}`].filter(Boolean).join('，')}。`);
  }
  if (Array.isArray(a.devices) && a.devices.length) lines.push(`管路与支持：${a.devices.join('、')}。`);
  const labs = [];
  if (a.labs?.albumin) labs.push(`白蛋白 ${a.labs.albumin} g/L`);
  if (a.labs?.hemoglobin) labs.push(`血红蛋白 ${a.labs.hemoglobin} g/L`);
  if (a.labs?.glucose) labs.push(`血糖 ${a.labs.glucose} mmol/L`);
  if (a.labs?.creatinine) labs.push(`肌酐 ${a.labs.creatinine} μmol/L`);
  if (a.labs?.wbc) labs.push(`白细胞 ${a.labs.wbc} ×10⁹/L`);
  if (labs.length) lines.push(`实验室检查：${labs.join('，')}。`);
  const social = [];
  if (psycho.residence) social.push(`居住情况${psycho.residence}`);
  if (psycho.caregiver) social.push(`主要照护者${psycho.caregiver}`);
  if (psycho.mood) social.push(`情绪${psycho.mood}`);
  if (psycho.sleep) social.push(`睡眠${psycho.sleep}`);
  if (psycho.cognition) social.push(`认知${psycho.cognition}`);
  if (psycho.economic) social.push(`经济负担${psycho.economic}`);
  if (psycho.literacy) social.push(`健康素养${psycho.literacy}`);
  if (social.length) lines.push(`心理社会：${social.join('，')}。`);
  if (psycho.concerns) lines.push(`患者最关心：“${psycho.concerns.replace(/[“”\"]/g, '')}”`);
  if (a.difficulties) lines.push(`护理难点：${a.difficulties}`);
  if (caseData.options?.outcome) lines.push(`实施后结局：${caseData.options.outcome}`);
  return lines.join('\n');
}

/* --------------------------------------------------------------------------
   组合与导入
   -------------------------------------------------------------------------- */

export function composeImportedCase(exampleAnalysis, templateAnalysis) {
  const base = exampleAnalysis?.caseData ? normalizeCase(exampleAnalysis.caseData) : emptyCase();
  base.id = `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  base.step = 1;
  base.isImported = true;
  delete base.isVirtual;
  delete base.virtualMeta;
  base.selectedDx = [];
  base.customDx = [];
  const outline = templateAnalysis?.mapping || {};
  base.options = {
    ...base.options,
    outline,
    style: exampleAnalysis?.styleHint || templateAnalysis?.styleHint || base.options.style || 'academic',
    layout: base.options.layout || 'classic',
    sourceMeta: {
      templateName: templateAnalysis?.fileName || '',
      exampleName: exampleAnalysis?.fileName || '',
      templateSections: templateAnalysis?.sectionCount || 0,
      mappedSections: templateAnalysis?.mappedCount || 0,
      exampleFields: exampleAnalysis?.fields || [],
      confidence: exampleAnalysis?.confidence || 'low',
      importedAt: new Date().toISOString()
    }
  };
  if (!base.profile.name && exampleAnalysis) base.profile.name = '上传范例患者（化名）';
  return base;
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(Number(bytes))) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function outlineLabels(analysis) {
  if (!analysis?.mapping) return [];
  return Object.entries(analysis.mapping).map(([key, value]) => ({
    key,
    label: value
  }));
}

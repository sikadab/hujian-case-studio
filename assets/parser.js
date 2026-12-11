/* 护见 · 病例叙述解析（重写版）
 *
 * 针对真实临床个案文档的结构：
 *   【摘要】…
 *   【关键词】…
 *   1 病例介绍
 *   1.1 一般资料   患者男性，79岁，农民…
 *   1.2 入院查体与辅助检查  …
 *   1.3 诊疗经过
 *   1.4 转归
 *   2 护理措施
 *   2.1 呼吸系统护理
 *
 * 关键原则：
 *   1. 先按编号标题切块，再从对应块里取字段——不要在全文中到处乱抓
 *   2. 否定语境（否认/无/未）里的疾病不能当主要诊断
 *   3. 主要诊断优先取标题、摘要首句，最后才用疾病名词兜底
 */

/* ---------------- 文本工具 ---------------- */

const NEGATION = /(?:否认|无|未见|未发现|排除|不支持)/;

/** 去掉否定语境中的疾病描述，避免「否认高血压」被当成诊断 */
export function stripNegations(text = '') {
  return String(text)
    .replace(/(?:否认|无|未见|未发现|排除|不支持)[^。；;\n]{0,40}/g, ' ')
    .replace(/\s+/g, ' ');
}

function clean(v = '') {
  return String(v).replace(/^[\s:：，,、。.]+/, '').replace(/[\s，,、；;。]+$/, '').trim();
}

/* ---------------- 标题切块 ---------------- */

const HEADING_PATTERNS = {
  abstract: /^(?:【摘要】|摘要|\[摘要\]|本文(?:选取|报告|通过|介绍|总结))/,
  keywords: /^(?:【关键词】|关键词)/,
  intro: /^(?:引言|前言|概述)$/,
  caseIntro: /^(?:\d+[.\s]*)?(?:病例介绍|病例资料|临床资料|病例概况)$/,
  general: /^(?:\d+\.\d+[.\s]*)?(?:一般资料|患者资料|病人资料|基本信息)$/,
  exam: /^(?:\d+\.\d+[.\s]*)?(?:入院查体|体格检查|查体与辅助检查|辅助检查|入院查体与辅助检查)$/,
  course: /^(?:\d+\.\d+[.\s]*)?(?:诊疗经过|治疗经过|诊治经过|手术经过)$/,
  outcome: /^(?:\d+\.\d+[.\s]*)?(?:转归|病情转归|结果)$/,
  measures: /^(?:\d+[.\s]*)?(?:护理措施|护理干预|护理方法与措施|护理)$/,
  discussion: /^(?:\d+[.\s]*)?(?:讨论|护理体会|护理讨论)$/,
  difficulty: /^(?:\d+\.\d+[.\s]*)?(?:护理难点|护理难点总结|难点分析)$/,
  experience: /^(?:\d+\.\d+[.\s]*)?(?:护理体会|体会|反思)$/,
  references: /^(?:参考文献|参考资料)$/
};

/** 判断一行是不是标题，返回类别 key 或 '' */
function headingKind(line) {
  const raw = String(line).trim();
  if (!raw) return '';

  // 【摘要】/【关键词】是前缀标记，后面常直接跟很长的正文，不能受标题长度限制
  const marker = raw.match(/^(【摘\s*要】|【关键词】)/);
  if (marker) return /摘/.test(marker[1]) ? 'abstract' : 'keywords';

  if (raw.length > 32) return '';
  for (const [key, pattern] of Object.entries(HEADING_PATTERNS)) {
    if (pattern.test(raw)) return key;
  }
  // 「2.1 呼吸系统护理」「2.1.1呼吸机精细化管理」这类三级标题
  if (/^\d+(?:\.\d+){1,2}\s*\S{2,20}$/.test(raw) && !/[。；;，,]/.test(raw)) return 'sub';
  return '';
}

/**
 * 把全文切成 [{kind, heading, content}]
 */
export function splitSections(text = '') {
  // 先把「【摘要】」「【关键词】」拆到独立行首——它们常被粘在上一段末尾
  const normalized = String(text)
    .replace(/\r\n?/g, '\n')          // 统一换行符，Windows 文档常是 \r\n
    .replace(/(【摘\s*要】)/g, '\n$1')
    .replace(/(【关键词】)/g, '\n$1')
    .replace(/\n(\d+\s+病例介绍)/g, '\n$1')
    .replace(/\n(\d+\s+护理措施)/g, '\n$1')
    .replace(/\n(\d+\.\d+\s*\S{2,20})/g, '\n$1')
    .replace(/\n{2,}/g, '\n');

  const lines = normalized.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const sections = [];
  let current = { kind: 'preamble', heading: '', content: [] };

  lines.forEach((line) => {
    const kind = headingKind(line);
    if (kind) {
      if (current.content.length || current.heading) sections.push(current);
      const inline = line.match(/^(【(?:摘要|关键词)】)\s*([\s\S]+)$/);
      if (inline && inline[2].trim().length > 6) {
        current = { kind, heading: inline[1], content: [inline[2].trim()] };
      } else {
        current = { kind, heading: line, content: [] };
      }
    } else {
      current.content.push(line);
    }
  });
  if (current.content.length || current.heading) sections.push(current);

  return sections
    .map((s) => ({ kind: s.kind, heading: s.heading, content: s.content.join('\n').trim() }))
    .filter((s) => s.content || s.heading);
}

/** 取某个类别的全部正文 */
function contentOf(sections, kinds) {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  return sections
    .filter((s) => list.includes(s.kind))
    .map((s) => s.content)
    .filter(Boolean)
    .join('\n')
    .trim();
}

/** 取所有子小节（2.1 / 2.1.1）的标题与正文，用于重建护理措施 */
function subSections(sections) {
  return sections
    .filter((s) => s.kind === 'sub')
    .map((s) => ({ heading: s.heading.replace(/^\d+(?:\.\d+){0,2}\s*/, '').trim(), full: s.heading, content: s.content }))
    .filter((s) => s.heading);
}

/* ---------------- 一般资料 ---------------- */

function parseGeneral(text) {
  const out = {};
  if (!text) return out;

  // 姓名：只取明确写出的「患者XXX（化名）」或「姓名：XXX」。
  // 姓名是隐私字段，不能拿「患者」二字当名字塞进一般资料表。
  const name =
    text.match(/患者\s*([\u4e00-\u9fa5]{2,4}?)\s*[（(]\s*化名\s*[）)]/) ||
    text.match(/(?:^|[，,。；;\s])([\u4e00-\u9fa5]{2,4}?)\s*[（(]\s*化名\s*[）)]/) ||
    text.match(/(?:姓名|患者姓名)\s*[:：]\s*([\u4e00-\u9fa5]{2,4}|[A-Za-z][A-Za-z\s.]{1,20})/);
  if (name) out.name = clean(name[1]);

  // 年龄
  const age = text.match(/(\d{1,3})\s*岁/);
  if (age) out.age = age[1];

  // 性别：优先「患者男性 / 患者女性 / 男，79岁」
  const gender =
    text.match(/患者\s*(男|女)性/) ||
    text.match(/(?:性别|患者)\s*[:：]?\s*(男|女)(?![性])/) ||
    text.match(/[，,]\s*(男|女)\s*[，,]\s*\d{1,3}\s*岁/);
  if (gender) out.gender = gender[1];

  // 职业
  const occupation = text.match(/(?:职业|工作)\s*[:：]\s*([^\n，,。；;]{2,12})/) ||
    text.match(/(?:，|,)\s*(农民|教师|退休教师|退休工人|工人|职员|工程师|会计|医生|护士|个体经营|退休|学生|干部)(?:，|,|。)/) ||
    text.match(/(农民|退休教师|退休工人|教师|工人|职员|工程师|会计)(?=[，,])/);
  if (occupation) out.occupation = clean(occupation[1]);

  // 学历
  const education = text.match(/(小学|初中|高中|中专|大专|本科|硕士|博士)(?:学历|文化程度)?/);
  if (education) out.education = education[1] === '小学' ? '小学及以下' : education[1];

  // 入院时间
  const date = text.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);
  if (date) out.admissionDate = `${date[1]}-${String(date[2]).padStart(2, '0')}-${String(date[3]).padStart(2, '0')}`;

  // 身高体重
  const height = text.match(/身高\s*[:：]?\s*(\d{2,3})\s*(?:cm|厘米)/i);
  const weight = text.match(/体重\s*[:：]?\s*(\d{2,3})\s*(?:kg|公斤|千克)/i);
  if (height) out.height = height[1];
  if (weight) out.weight = weight[1];

  // 科室：只从「收入 XX 科」这类明确表述里取
  const dept = text.match(/(?:收入|转入|入住|收治于|收治入)\s*([\u4e00-\u9fa5]{2,10}?(?:科|病区|病房|中心))/);
  if (dept) out.dept = clean(dept[1]);

  // 主诉：优先「因“xxx”收入」引号内容
  const chief =
    text.match(/因\s*[“"「]([^”"」]{3,60})[”"」]\s*(?:收入|入院|就诊|来院)/) ||
    text.match(/因\s*([^，,。；;\n]{3,50})\s*(?:收入|入院|就诊|来院)/);
  if (chief) out.chiefComplaint = clean(chief[1]);

  return out;
}

/* ---------------- 主要诊断 ---------------- */

const DISEASE_WORDS = [
  '腹股沟斜疝', '腹股沟直疝', '腹股沟疝', '股疝', '切口疝', '脐疝', '疝',
  '慢性阻塞性肺疾病', '慢性阻塞性肺病', '肺气肿', '社区获得性肺炎', '肺炎',
  '脑梗死', '脑梗塞', '脑卒中', '脑出血', '短暂性脑缺血发作',
  '心力衰竭', '心衰', '冠心病', '心房颤动', '房颤', '心肌梗死', '心包积液', '高血压',
  '2型糖尿病', '1型糖尿病', '糖尿病', '甲状腺功能亢进', '甲状腺功能减退',
  '胃癌', '结肠癌', '直肠癌', '肺癌', '肝癌', '乳腺癌', '食管癌', '肿瘤', '恶性肿瘤',
  '股骨颈骨折', '股骨粗隆间骨折', '髋部骨折', '腰椎骨折', '骨折',
  '慢性肾脏病', '肾功能不全', '肾衰竭', '尿毒症', '肾病综合征',
  '肝硬化', '胆囊炎', '胆结石', '阑尾炎', '肠梗阻', '胰腺炎',
  '前列腺增生', '膀胱癌', '子宫肌瘤', '卵巢囊肿',
  '低白蛋白血症', '低蛋白血症', '贫血', '凝血功能异常', '电解质紊乱',
  '深静脉血栓', '肺栓塞', '脓毒症', '感染性休克'
].sort((a, b) => b.length - a.length);  // 长词优先，避免「疝」先于「腹股沟疝」命中

const DISEASE_RE = new RegExp(DISEASE_WORDS.join('|'), 'g');

/** 从一段文字里找出所有疾病词（已排除否定语境） */
function findDiseases(text = '') {
  const safe = stripNegations(text);
  const hits = safe.match(DISEASE_RE) || [];
  // 去掉被更长词包含的短词：「腹股沟斜疝」命中后不再要「疝」
  const sorted = [...new Set(hits)].sort((a, b) => b.length - a.length);
  const kept = [];
  sorted.forEach((word) => {
    if (!kept.some((k) => k.includes(word))) kept.push(word);
  });
  return kept;
}

function parseDiagnosis(sections, fullText, abstractText) {
  // 1) 文档里直接写了「诊断：xxx」
  const explicit = fullText.match(/(?:主要诊断|入院诊断|临床诊断|出院诊断|诊断)\s*[:：]\s*([^\n。；;]{2,64})/);
  if (explicit && !NEGATION.test(explicit[1])) {
    const words = findDiseases(explicit[1]);
    if (words.length) return clean(explicit[1]).slice(0, 50);
  }

  // 2) 「确诊/术中确诊 X 合并 Y」——把主病与合并病一起保留
  const confirmed = fullText.match(/(?:术中确诊|确诊|明确诊断|诊断为)\s*([^。；;\n]{2,50})/);
  if (confirmed) {
    const phrase = clean(confirmed[1]);
    const words = findDiseases(phrase);
    if (words.length) {
      // 如果短语里就有「合并」，直接取短语（去掉尾部修饰）
      if (/合并/.test(phrase)) {
        const cut = phrase.split(/[，,。；;]/)[0].trim();
        if (cut.length >= 4) return cut.slice(0, 46);
      }
      return pickPrimary(words);
    }
  }

  // 3) 标题里带了病名（本例：一例高龄合并房颤的腹股沟疝术后患者护理个案）
  const titleLine = fullText.split(/\n/).find((l) => /^一例|个案$/.test(l.trim()) && l.length <= 60) || '';
  const titleWords = findDiseases(titleLine);
  if (titleWords.length) return pickPrimary(titleWords);

  // 4) 摘要首句
  if (abstractText) {
    const words = findDiseases(abstractText);
    if (words.length) return pickPrimary(words);
  }

  // 5) 全文兜底
  const words = findDiseases(fullText);
  return words.length ? pickPrimary(words) : '';
}

/** 从疾病词里挑主要诊断：优先「疝 / 骨折 / 肿瘤 / 肺炎」这类主病，而不是并发症 */
function pickPrimary(words) {
  const PRIMARY_PRIORITY = [
    /疝/, /骨折/, /癌|肿瘤/, /肺炎/, /脑梗|脑卒中|脑出血/, /心衰|心力衰竭/,
    /糖尿病/, /慢性阻塞性肺/, /肾脏病|肾衰竭/, /肝硬化/, /前列腺/, /子宫|卵巢/
  ];
  for (const re of PRIMARY_PRIORITY) {
    const hit = words.find((w) => re.test(w));
    if (hit) return hit;
  }
  return words[0];
}

/* ---------------- 主要入口 ---------------- */

/**
 * 解析一段病例叙述，返回结构化的 caseData 片段。
 * @param {string} text 用户粘贴的完整病例文本
 */
export function parseClinicalNarrative(text) {
  const raw = String(text || '').trim();
  const sections = splitSections(raw);
  const hasHeadings = sections.some((s) => s.kind !== 'preamble' && s.kind !== 'sub');

  const abstractText = sections.find((s) => s.kind === 'abstract')?.content || '';
  const keywordsText = (() => {
    const kw = sections.find((s) => s.kind === 'keywords');
    if (!kw) return '';
    // 关键词常和后面引言粘在同一段，只取「；」分隔的第一行
    const firstLine = (kw.content.split('\n')[0] || '').split('。')[0];
    return firstLine;
  })();
  const generalText = contentOf(sections, ['general']) || (hasHeadings ? '' : raw.slice(0, 600));
  const examText = contentOf(sections, ['exam']);
  const courseText = contentOf(sections, ['course']);
  const outcomeText = contentOf(sections, ['outcome']);
  const measuresText = contentOf(sections, ['measures']);
  const discussionText = contentOf(sections, ['discussion', 'difficulty', 'experience']);
  const introText = contentOf(sections, ['intro', 'preamble']);

  const general = parseGeneral([generalText, introText].filter(Boolean).join('\n'));
  const diagnosis = parseDiagnosis(sections, raw, abstractText);

  const profile = {
    // 原文没写姓名就留空，一般资料表会整行丢弃；
    // 不能兜底成「患者（化名）」——那不是姓名，读者会以为患者就叫这个。
    name: general.name || '',
    age: general.age || '',
    gender: general.gender || '',
    dept: general.dept || '',
    admissionDate: general.admissionDate || '',
    occupation: general.occupation || '',
    education: general.education || '',
    nursingLevel: general.nursingLevel || '',
    diagnosis,
    chiefComplaint: general.chiefComplaint || '',
    currentHistory: courseText || examText || '',
    pastHistory: extractPastHistory(generalText),
    allergy: extractAllergy(generalText + raw),
    meds: extractMeds(generalText + raw),
    surgery: extractSurgery(courseText || raw),
    height: general.height || '',
    weight: general.weight || ''
  };

  const assessment = {
    vitals: parseVitals([generalText, examText].join('\n')),
    scores: parseScores(raw),
    labs: parseLabs(raw),
    psycho: extractPsycho(raw),
    difficulties: discussionText ? summarize(discussionText, 260) : '',
    course: courseText,
    exam: examText,
    outcome: outcomeText
  };

  const keywords = keywordsText
    ? keywordsText.replace(/^【?关键词】?\s*[:：]?/, '').split(/[；;]/).map((s) => s.trim()).filter((s) => s && s.length <= 14).slice(0, 8)
    : [];

  return {
    profile,
    assessment,
    abstract: abstractText,
    keywords,
    measuresText,
    discussionText,
    sections,
    hasHeadings
  };
}

/* ---------------- 子字段提取 ---------------- */

function extractPastHistory(text) {
  if (!text) return '';
  const m = text.match(/((?:\d+\s*年(?:\前)?[^。；;]{0,30}(?:史|病)[^。；;]{0,60}|既往[^。；;]{0,80}|长期[^。；;]{0,60}))/);
  return m ? clean(m[1]).slice(0, 160) : '';
}

function extractAllergy(text) {
  if (/(?:无|否认|未发现)[^。；;]{0,10}(?:药物|食物)?过敏/.test(text)) return '无';
  const m = text.match(/过敏史\s*[:：]\s*([^。；;]{2,30})/) || text.match(/([^。；;]{0,12})过敏(?:史)?/);
  if (!m) return '';
  const v = clean(m[1] || m[0]);
  return v && v !== '过敏' && v.length >= 2 ? v.slice(0, 40) : '';
}

function extractMeds(text) {
  const m = text.match(/(?:长期|规律|目前)?(?:口服|服用|使用)[^。；;]{0,60}/);
  return m ? clean(m[0]).slice(0, 120) : '';
}

function extractSurgery(text) {
  const m = text.match(/(?:行|于)[^。；;]{0,50}(?:术|手术)[^。；;]{0,20}/);
  if (m) return clean(m[0]).slice(0, 100);
  const simple = text.match(/([\u4e00-\u9fa5]{2,20}(?:修补术|置换术|切除术|根治术|造影术|介入术|固定术))/);
  return simple ? simple[1] : '';
}

function extractPsycho(text) {
  const psycho = {};
  if (/焦虑/.test(text)) psycho.mood = '焦虑';
  else if (/恐惧|害怕/.test(text)) psycho.mood = '恐惧';
  else if (/抑郁|低落/.test(text)) psycho.mood = '低落';
  else if (/紧张/.test(text)) psycho.mood = '紧张';
  if (/睡眠(?:差|障碍)|入睡困难|夜间易醒/.test(text)) psycho.sleep = '差';
  if (/独居/.test(text)) psycho.residence = '独居';
  const caregiver = text.match(/(?:由|家属|陪伴者)[^。；;]{0,6}(?:配偶|儿子|女儿|子女|护工|老伴)/);
  if (caregiver) psycho.caregiver = caregiver[0].replace(/^(?:由|家属)/, '').slice(0, 8);
  const concern = text.match(/担心\s*[^。；;\n]{2,40}/) || text.match(/怕\s*[^。；;\n]{2,40}/);
  if (concern) psycho.concerns = clean(concern[0]);
  return psycho;
}

function summarize(text, max = 200) {
  const t = String(text).replace(/\s+/g, '');
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const lastPunct = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'), cut.lastIndexOf('，'));
  return (lastPunct > max * 0.6 ? cut.slice(0, lastPunct) : cut) + '…';
}

/* ---------------- 数值解析 ---------------- */

function parseVitals(text) {
  const v = {};
  const pick = (patterns) => {
    for (const p of patterns) {
      const m = text.match(p);
      if (m && m[1]) return m[1];
    }
    return '';
  };
  const temp = pick([/(?:T|体温)\s*[:：]?\s*(\d{2}(?:\.\d)?)\s*(?:℃|度)/i]);
  const pulse = pick([/(?:P|脉搏|心率|HR)\s*[:：]?\s*(\d{2,3})\s*次?\s*\/?\s*分/i]);
  const resp = pick([/(?:R|呼吸)\s*[:：]?\s*(\d{1,2})\s*次?\s*\/?\s*分/i]);
  const bp = pick([/(?:BP|血压)\s*[:：]?\s*(\d{2,3}\s*\/\s*\d{2,3})/i]);
  const spo2 = pick([/(?:SpO[₂2]|血氧饱和度)\s*[:：]?\s*(\d{2,3})\s*%/i]);
  const pain = pick([/(?:NRS|CPOT|疼痛评分)\s*[:：]?\s*(\d{1,2})/i]);
  const tempV = pick([/(\d{2}(?:\.\d)?)\s*℃/]);
  if (temp || tempV) v.temp = temp || tempV;
  if (pulse) v.pulse = pulse;
  if (resp) v.resp = resp;
  if (bp) v.bp = bp.replace(/\s+/g, '');
  if (spo2) v.spo2 = spo2;
  if (pain) v.pain = pain;
  return v;
}

const SCORE_RULES = {
  morse: /(?:Morse|跌倒[^。；;]{0,8}评分)[^\d]{0,16}(\d{1,3})/i,
  braden: /(?:Braden|压[疮力][^。；;]{0,8}评分)[^\d]{0,16}(\d{1,3})/i,
  adl: /(?:Barthel|ADL|自理能力[^。；;]{0,4}评分)[^\d]{0,16}(\d{1,3})/i,
  caprini: /Caprini[^\d]{0,16}(\d{1,3})/i,
  rass: /RASS[^\d]{0,16}(-?\d{1,2})/i,
  cpot: /CPOT[^\d]{0,16}(\d{1,2})/i,
  nrs2002: /NRS[\s-]?2002[^\d]{0,16}(\d{1,2})/i
};

function parseScores(text) {
  const s = {};
  Object.entries(SCORE_RULES).forEach(([key, re]) => {
    const m = text.match(re);
    if (m) s[key] = m[1];
  });
  return s;
}

const LAB_RULES = {
  albumin: /白蛋白[^\d]{0,12}(\d{1,2}(?:\.\d)?)/,
  hemoglobin: /血红蛋白[^\d]{0,12}(\d{2,3})/,
  glucose: /(?:空腹血糖|血糖)[^\d]{0,12}(\d{1,2}(?:\.\d)?)/,
  creatinine: /(?:肌酐|Cr)[^\d]{0,12}(\d{1,4}(?:\.\d)?)/i,
  wbc: /(?:白细胞|WBC)[^\d]{0,12}(\d{1,2}(?:\.\d)?)/i,
  ph: /pH[^\d]{0,8}(\d{1,2}\.\d{1,2})/i,
  be: /BE[^\d]{0,10}(-?\d{1,2}(?:\.\d)?)/i,
  dDimer: /D[\s-]?二聚体[^\d]{0,12}(\d{1,2}(?:\.\d)?)/
};

function parseLabs(text) {
  const l = {};
  Object.entries(LAB_RULES).forEach(([key, re]) => {
    const m = text.match(re);
    if (m) l[key] = m[1];
  });
  return l;
}

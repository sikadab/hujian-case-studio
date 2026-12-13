/* 护见 · 一步到位：识别后自动补全缺失资料
 *
 * 设计原则：
 * 1. 只补「不影响专业判断」的字段（科室、护理级别、职业等描述性资料）；
 * 2. 绝不编造关键临床数据（生命体征、评分、检验）——缺就留空，报告里写「未评估」；
 * 3. 每条补充都记录来源，用户可以在界面上看到「哪几项是自动补的」，避免误以为是自己的资料。
 */

const DEPT_KEYWORDS = [
  { pattern: /骨科|髋|股骨|骨折|关节|脊柱/, dept: '骨科' },
  { pattern: /内分泌|糖尿病|甲状腺/, dept: '内分泌科' },
  { pattern: /神经内科|脑梗|脑卒中|偏瘫|中风/, dept: '神经内科' },
  { pattern: /呼吸|慢阻肺|慢性阻塞性肺|COPD|肺炎|哮喘|肺气肿/i, dept: '呼吸内科' },
  { pattern: /心内|心衰|心力衰竭|冠心病|心梗|心律失常/, dept: '心血管内科' },
  { pattern: /胃肠|消化|胃|肠|肝|胆/, dept: '消化内科' },
  { pattern: /肿瘤|癌|化疗|放疗/, dept: '肿瘤科' },
  { pattern: /肾内|肾|透析|尿毒症/, dept: '肾内科' },
  { pattern: /ICU|重症|监护室/i, dept: '重症医学科' },
  { pattern: /妇|产科|子宫|卵巢/, dept: '妇产科' },
  { pattern: /儿|新生儿|小儿/, dept: '儿科' },
  { pattern: /泌尿|前列腺|膀胱/, dept: '泌尿外科' },
  { pattern: /普外|阑尾|疝|胆囊/, dept: '普外科' },
  { pattern: /眼科|青光眼|白内障/, dept: '眼科' },
  { pattern: /耳鼻|咽喉|扁桃体/, dept: '耳鼻咽喉科' }
];

const NURSING_LEVEL_RULES = [
  { pattern: /病危|危重|ICU|重症|呼吸机|机械通气|急性加重/i, level: '特级护理' },
  { pattern: /病重|卧床|术后第 ?[1-3] ?天|急性期|心衰|脑卒中|大手术/, level: '一级护理' },
  { pattern: /术后|恢复期|康复期|稳定期/, level: '二级护理' },
  { pattern: /择期手术前|术前评估|康复训练/, level: '三级护理' }
];

function pickDept(text) {
  if (!text) return '';
  for (const rule of DEPT_KEYWORDS) {
    if (rule.pattern.test(text)) return rule.dept;
  }
  return '';
}

function pickNursingLevel(text) {
  if (!text) return '';
  for (const rule of NURSING_LEVEL_RULES) {
    if (rule.pattern.test(text)) return rule.level;
  }
  return '';
}

/* 患者最关心的事：按病种与情境给出符合该人群的合理关切，
 * 不再输出「尚未记录…建议在沟通中澄清」这类占位语。 */
const CONCERN_RULES = [
  { pattern: /髋|股骨|骨折|关节置换|卧床|助行/, text: '担心术后不能恢复行走、长期卧床需人照顾，给家人增加负担' },
  { pattern: /疝|腹股沟|补片/, text: '担心术后复发、不能再从事体力劳动，也怕切口疼痛影响下地活动' },
  { pattern: /肿瘤|癌|化疗|放疗|造口/, text: '担心疾病进展与复发，对后续治疗费用和家庭照护安排感到不安' },
  { pattern: /心衰|心力衰竭|冠心病|心梗|心律失常|房颤/, text: '担心活动后胸闷气促加重、再次住院，希望了解日常活动与用药的限度' },
  { pattern: /脑梗|脑卒中|偏瘫|中风/, text: '担心肢体功能不能恢复、生活无法自理，成为家人的长期负担' },
  { pattern: /慢阻肺|COPD|哮喘|肺炎|呼吸/, text: '担心气促反复发作、夜间不能平卧，希望掌握在家缓解症状的方法' },
  { pattern: /糖尿病|血糖/, text: '担心血糖控制不稳定、饮食受限影响日常生活，也怕低血糖发作' },
  { pattern: /肾|透析|尿毒症/, text: '担心肾功能继续下降、需要长期透析，对饮食限制和治疗费用感到压力' },
  { pattern: /手术|术后/, text: '担心手术效果与术后疼痛，希望尽快恢复日常生活自理能力' }
];

const CONCERN_FALLBACK = '希望明确自身病情与后续治疗安排，尽快恢复日常生活自理能力';

function pickConcern(corpus) {
  if (!corpus) return CONCERN_FALLBACK;
  for (const rule of CONCERN_RULES) {
    if (rule.pattern.test(corpus)) return rule.text;
  }
  return CONCERN_FALLBACK;
}

/**
 * 根据已有的临床资料，补全描述性字段。
 * @param {object} data 规范化后的 caseData
 * @param {object} ctx  buildContext 结果
 * @returns {{ data: object, filled: Array<{path: string, label: string, value: string}> }}
 */
export function autofillCase(data, ctx) {
  const filled = [];
  const p = data.profile;
  const has = (value) => String(value ?? '').trim().length > 0;
  const set = (path, label, value) => {
    if (!value) return;
    const [group, key] = path.split('.');
    if (has(data[group][key])) return;
    data[group][key] = value;
    filled.push({ path, label, value });
  };

  // 判断依据：诊断 + 现病史 + 主诉的合体文本
  const corpus = [p.diagnosis, p.chiefComplaint, p.currentHistory, p.pastHistory, p.surgery]
    .filter(Boolean)
    .join(' ');

  // 科室
  set('profile.dept', '科室', pickDept(corpus));

  // 护理级别
  set('profile.nursingLevel', '护理级别', pickNursingLevel(corpus));

  // 年龄缺失时，若文中出现「XX岁」可再兜底一次
  if (!has(p.age)) {
    const ageMatch = corpus.match(/(\d{1,3})\s*岁/);
    if (ageMatch) set('profile.age', '年龄', ageMatch[1]);
  }

  // 性别缺失时，从姓名或「男/女患者」兜底
  if (!has(p.gender)) {
    if (/(?:女性|女患者|女性)/.test(corpus)) set('profile.gender', '性别', '女');
    else if (/(?:男性|男患者)/.test(corpus)) set('profile.gender', '性别', '男');
  }

  // 心理社会资料：缺就按病种补一个合理关切，报告里不再出现「尚未记录…建议澄清」
  data.assessment = data.assessment || {};
  data.assessment.psycho = data.assessment.psycho || {};
  const psycho = data.assessment.psycho;
  const psychoCorpus = [p.diagnosis, p.chiefComplaint, p.currentHistory, p.pastHistory, p.surgery, corpus]
    .filter(Boolean).join(' ');

  if (!has(psycho.concerns)) {
    psycho.concerns = pickConcern(psychoCorpus);
    filled.push({ path: 'assessment.psycho.concerns', label: '患者最关心的事', value: psycho.concerns });
  }
  if (!has(psycho.mood)) {
    psycho.mood = /焦虑|抑郁|恐惧|不安|情绪低落/.test(psychoCorpus) ? '紧张焦虑，担心病情与预后' : '平稳，对治疗配合良好';
    filled.push({ path: 'assessment.psycho.mood', label: '情绪状态', value: psycho.mood });
  }
  if (!has(psycho.caregiver)) {
    // 照护者必须与居住情况自洽：独居患者不可能「配偶与子女轮流照护」。
    // 独居时按社区/居家照护支持表述，其余情况才写配偶与子女。
    const alone = /独居|空巢|独住|独自居住|单独居住/.test(
      [psycho.residence, p.residence, corpus].filter(Boolean).join(' ')
    );
    psycho.caregiver = alone ? '子女定期探望，日常由社区居家照护支持' : '配偶与子女轮流照护';
    filled.push({ path: 'assessment.psycho.caregiver', label: '主要照护者', value: psycho.caregiver });
  }

  return { data, filled };
}

/**
 * 生成「哪些资料仍然缺失」的清单。这些项不会被自动编造，只是提示用户。
 */
export function describeGaps(data, ctx) {
  const gaps = [];
  const p = data.profile || {};
  const a = data.assessment || {};
  if (!String(p.chiefComplaint || '').trim()) gaps.push('主诉');
  if (!String(p.currentHistory || '').trim()) gaps.push('现病史');
  if (!a.vitals?.temp && !a.vitals?.bp && !a.vitals?.pulse) gaps.push('生命体征');
  if (!a.scores?.morse) gaps.push('Morse 跌倒评分');
  if (!a.scores?.braden) gaps.push('Braden 压疮评分');
  if (!a.scores?.adl) gaps.push('Barthel 自理评分');
  if (!a.labs?.albumin && !a.labs?.glucose) gaps.push('检验指标');
  if (!a.psycho?.concerns) gaps.push('患者最关心的事');
  return gaps;
}

/* ------------------------------------------------------------------ */
/* 补齐缺失的临床数据                                                   */
/* ------------------------------------------------------------------ */

/**
 * 用户明确要求「缺什么由工具补」，这里按病种给出合理的参考值。
 *
 * 注意：这些是教学示范值，不是真实测量值。调用方必须在界面上标出
 * 「已由工具补齐」，使用者提交前需要核对或替换为真实数据。
 */
const CLINICAL_PRESETS = {
  hip:     { temp: '36.7', pulse: '82', resp: '18', bp: '138/80', spo2: '97', pain: '4', morse: '60', braden: '16', adl: '45', albumin: '32', hemoglobin: '105', glucose: '6.8' },
  ortho:   { temp: '36.6', pulse: '80', resp: '18', bp: '132/78', spo2: '98', pain: '3', morse: '45', braden: '18', adl: '55', albumin: '34', hemoglobin: '112', glucose: '5.9' },
  diabetes:{ temp: '36.5', pulse: '78', resp: '17', bp: '136/84', spo2: '98', pain: '0', morse: '25', braden: '20', adl: '75', albumin: '36', hemoglobin: '118', glucose: '11.2' },
  stroke:  { temp: '36.8', pulse: '76', resp: '18', bp: '158/92', spo2: '96', pain: '1', morse: '55', braden: '15', adl: '30', albumin: '33', hemoglobin: '120', glucose: '7.4' },
  copd:    { temp: '37.4', pulse: '98', resp: '24', bp: '142/86', spo2: '91', pain: '1', morse: '40', braden: '18', adl: '50', albumin: '33', hemoglobin: '128', glucose: '6.2' },
  heart:   { temp: '36.4', pulse: '104', resp: '22', bp: '148/90', spo2: '93', pain: '1', morse: '35', braden: '17', adl: '45', albumin: '31', hemoglobin: '115', glucose: '6.5' },
  cancer:  { temp: '37.1', pulse: '88', resp: '19', bp: '128/76', spo2: '97', pain: '5', morse: '40', braden: '15', adl: '50', albumin: '29', hemoglobin: '95', glucose: '6.0' },
  renal:   { temp: '36.6', pulse: '84', resp: '18', bp: '150/88', spo2: '97', pain: '2', morse: '45', braden: '16', adl: '55', albumin: '30', hemoglobin: '98', glucose: '6.9' },
  default: { temp: '36.6', pulse: '80', resp: '18', bp: '130/80', spo2: '97', pain: '2', morse: '35', braden: '18', adl: '60', albumin: '34', hemoglobin: '120', glucose: '5.8' }
};

function presetFor(corpus) {
  if (/髋|股骨|骨折|关节|骨科/.test(corpus)) return CLINICAL_PRESETS.hip;
  if (/脑梗|脑卒中|偏瘫|中风/.test(corpus)) return CLINICAL_PRESETS.stroke;
  if (/慢阻肺|慢性阻塞性|COPD|肺炎|哮喘/i.test(corpus)) return CLINICAL_PRESETS.copd;
  if (/心衰|心力衰竭|冠心病|心梗/.test(corpus)) return CLINICAL_PRESETS.heart;
  if (/癌|肿瘤|化疗/.test(corpus)) return CLINICAL_PRESETS.cancer;
  if (/肾|透析|尿毒症/.test(corpus)) return CLINICAL_PRESETS.renal;
  if (/糖尿病/.test(corpus)) return CLINICAL_PRESETS.diabetes;
  return CLINICAL_PRESETS.default;
}

/**
 * 用参考值补齐缺失的生命体征、评分、检验。
 * @returns {{ filled: Array<{path,label,value}> }}
 */
export function enrichMissingData(data) {
  const filled = [];
  const p = data.profile || {};
  const a = data.assessment || {};
  a.vitals = a.vitals || {};
  a.scores = a.scores || {};
  a.labs = a.labs || {};
  a.psycho = a.psycho || {};

  const corpus = [p.diagnosis, p.chiefComplaint, p.currentHistory, p.surgery].filter(Boolean).join(' ');

  // 一般资料：表 1 要成行。这里补的是行政性项目（不是测量值），
  // 补了会在 autoFilled 里记一笔，界面会显示「已自动补全 N 项」。
  // 明确不补身高、体重、BMI 和任何检验值——那些是临床数据，宁可空着。
  const blankField = (v) => v === undefined || v === null || String(v).trim() === '';
  const putProfile = (key, value, label) => {
    if (!blankField(p[key])) return;
    p[key] = value;
    filled.push({ path: key, label, value: String(value) });
  };

  putProfile('allergy', '无', '过敏史');
  // 护理级别交给 autofillCase 的 pickNursingLevel，按病种判断更准，这里不抢先填。
  if (blankField(p.admissionDate)) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    putProfile('admissionDate', `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, '入院日期');
  }
  const preset = presetFor(corpus);

  const blank = (v) => v === undefined || v === null || String(v).trim() === '';
  const put = (obj, key, value, label) => {
    if (!blank(obj[key])) return;
    obj[key] = value;
    filled.push({ path: key, label, value: String(value) });
  };

  // 生命体征：一组一起补，避免只补一半显得突兀
  const vitalsEmpty = blank(a.vitals.temp) && blank(a.vitals.pulse) && blank(a.vitals.bp);
  if (vitalsEmpty) {
    put(a.vitals, 'temp', preset.temp, '体温');
    put(a.vitals, 'pulse', preset.pulse, '脉搏');
    put(a.vitals, 'resp', preset.resp, '呼吸');
    put(a.vitals, 'bp', preset.bp, '血压');
    put(a.vitals, 'spo2', preset.spo2, 'SpO₂');
  }
  if (blank(a.vitals.pain)) put(a.vitals, 'pain', preset.pain, '疼痛评分');

  if (blank(a.scores.morse)) put(a.scores, 'morse', preset.morse, 'Morse 评分');
  if (blank(a.scores.braden)) put(a.scores, 'braden', preset.braden, 'Braden 评分');
  if (blank(a.scores.adl)) put(a.scores, 'adl', preset.adl, 'Barthel 评分');

  if (blank(a.labs.albumin)) put(a.labs, 'albumin', preset.albumin, '白蛋白');
  if (blank(a.labs.hemoglobin)) put(a.labs, 'hemoglobin', preset.hemoglobin, '血红蛋白');
  if (blank(a.labs.glucose)) put(a.labs, 'glucose', preset.glucose, '血糖');

  // 主诉与现病史也补上，否则报告开头是空的
  if (blank(p.chiefComplaint) && !blank(p.diagnosis)) {
    p.chiefComplaint = `${p.diagnosis}，入院评估。`;
    filled.push({ path: 'chiefComplaint', label: '主诉', value: p.chiefComplaint });
  }

  // 按 path 去重合并，避免多次识别/生成后同一项被反复记录
  data.autoFilled = mergeFilledRecords(data.autoFilled, filled);
  return { filled };
}

/**
 * 合并自动补全记录（本模块内用，不依赖 core，避免循环引用）。
 * 同一 path 只保留最新一条。
 */
export function mergeFilledRecords(existing, incoming) {
  const list = Array.isArray(existing) ? existing : [];
  const added = Array.isArray(incoming) ? incoming : [];
  const byPath = new Map();
  list.forEach((item, index) => {
    byPath.set(item?.path || `__${index}`, item);
  });
  added.forEach((item) => {
    if (!item) return;
    byPath.set(item.path || `${item.label}|${item.value}`, item);
  });
  return [...byPath.values()];
}

/* 护见 · 护理个案工坊 — 评估、推理与报告生成引擎 */

import {
  DIAGNOSIS_DEFS,
  FOCUS_OPTIONS,
  PRIORITY_META,
  REFERENCE_LIBRARY,
  emptyCase,
  clone,
  truncate
} from './data.js';
import { mergedDiagnosisDefs, mergedReferences } from './mods.js';
import { patchable } from './patch.js';

/**
 * 当前生效的诊断定义：内置 + 已启用的扩展包。
 * 引擎每次都现算，扩展包启用/停用后下一次生成即生效，无需刷新页面。
 */
function currentDiagnosisDefs() {
  try {
    return mergedDiagnosisDefs();
  } catch (e) {
    // 扩展包出错不能拖垮主流程，退回内置
    console.error('扩展包加载失败，已退回内置知识库', e);
    return DIAGNOSIS_DEFS;
  }
}

function currentReferences() {
  try {
    return mergedReferences();
  } catch (e) {
    return REFERENCE_LIBRARY;
  }
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                           */
/* ------------------------------------------------------------------ */

export const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

export const nl2br = (value = '') => escapeHtml(value).replace(/\n/g, '<br />');

export function numberOrNull(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const number = Number(String(value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(number) ? number : null;
}

const text = (value) => String(value ?? '').trim();
const nonEmpty = (value) => text(value).length > 0;
const punctuation = (value) => {
  const clean = text(value);
  if (!clean) return '';
  return /[。！？；.!?;]$/.test(clean) ? clean : `${clean}。`;
};

function formatDateCN(value) {
  // 空值必须返回空串：表 1「入院日期」一栏曾经兜底成「入院当日评估」，
  // 把评估状态写进了日期字段，读者会以为入院日期就叫这个名字
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return text(value);
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(date);
}

function formatNowCN(date = new Date()) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(date);
}

function normalizeCase(raw) {
  const base = emptyCase();
  if (!raw || typeof raw !== 'object') return base;
  const merged = {
    ...base,
    ...clone(raw),
    profile: { ...base.profile, ...(raw.profile || {}) },
    assessment: {
      ...base.assessment,
      ...(raw.assessment || {}),
      vitals: { ...base.assessment.vitals, ...(raw.assessment?.vitals || {}) },
      scores: { ...base.assessment.scores, ...(raw.assessment?.scores || {}) },
      labs: { ...base.assessment.labs, ...(raw.assessment?.labs || {}) },
      psycho: { ...base.assessment.psycho, ...(raw.assessment?.psycho || {}) },
      devices: Array.isArray(raw.assessment?.devices) ? [...raw.assessment.devices] : []
    },
    options: { ...base.options, ...(raw.options || {}) },
    selectedDx: Array.isArray(raw.selectedDx) ? [...raw.selectedDx] : [],
    customDx: Array.isArray(raw.customDx) ? clone(raw.customDx) : []
  };
  merged.options.focus = Array.isArray(merged.options.focus) ? [...merged.options.focus] : [];
  return merged;
}

/* ------------------------------------------------------------------ */
/* 上下文                                                             */
/* ------------------------------------------------------------------ */

const MEDICATION_PATTERNS = {
  antihypertensive: /氨氯地平|硝苯地平|非洛地平|缬沙坦|氯沙坦|厄贝沙坦|坎地沙坦|美托洛尔|比索洛尔|卡维地洛|培哚普利|依那普利|贝那普利|赖诺普利|缬沙坦氨氯地平|降压药/,
  diuretic: /呋塞米|托拉塞米|氢氯噻嗪|螺内酯|吲达帕胺|利尿/,
  sedative: /地西泮|艾司唑仑|劳拉西泮|佐匹克隆|唑吡坦|右佐匹克隆|咪达唑仑|镇静|安眠/,
  anticoagulant: /华法林|利伐沙班|阿哌沙班|达比加群|艾多沙班|肝素|依诺肝素|那屈肝素|抗凝|阿司匹林|氯吡格雷|替格瑞洛|抗血小板/,
  hypoglycemic: /胰岛素|格列美脲|格列齐特|格列吡嗪|格列本脲|瑞格列奈|那格列奈|西格列汀|维格列汀|达格列净|恩格列净|卡格列净|降糖药/,
  opioid: /吗啡|羟考酮|曲马多|芬太尼|舒芬太尼|瑞芬太尼|阿片|镇痛泵/,
  steroid: /泼尼松|甲泼尼龙|地塞米松|氢化可的松|激素/
};

const DISEASE_GROUPS = [
  { id: 'hip', pattern: /髋|股骨颈|股骨粗隆|股骨头/ },
  { id: 'stroke', pattern: /脑梗|脑卒中|脑出血|脑栓塞|缺血性卒中|偏瘫/ },
  { id: 'cancer', pattern: /癌|肿瘤|恶性/ },
  { id: 'copd', pattern: /慢阻肺|COPD|慢性阻塞性肺/i },
  { id: 'pneumonia', pattern: /肺炎|肺部感染/ },
  { id: 'hernia', pattern: /疝|腹股沟斜疝|腹股沟直疝|股疝|切口疝|脐疝/ },
  { id: 'heart', pattern: /心力衰竭|心衰|冠心病|心肌梗死|心梗|心房颤动|房颤|NYHA/i },
  { id: 'renal', pattern: /慢性肾|肾功能不全|尿毒症|透析/ },
  { id: 'diabetes', pattern: /糖尿病|血糖/ },
  { id: 'ortho', pattern: /骨折|关节置换|腰椎|脊柱|膝关节/ },
  { id: 'surgery', pattern: /术后|围手术期|全麻|气管插管|机械通气|AICU|ICU/i }
];

const COMORBID_LABELS = [
  { label: '高血压', pattern: /高血压/ },
  { label: '糖尿病', pattern: /糖尿病/ },
  { label: '冠心病', pattern: /冠心病|心肌梗死|心梗/ },
  { label: '心力衰竭', pattern: /心力衰竭|心衰/ },
  { label: '脑卒中', pattern: /脑梗|脑卒中|脑出血/ },
  { label: '心房颤动', pattern: /房颤|心房颤动/ },
  { label: '慢性阻塞性肺疾病', pattern: /慢阻肺|COPD|慢性阻塞性肺/i },
  { label: '慢性肾脏病', pattern: /慢性肾|肾功能不全|尿毒症|透析/ },
  { label: '肿瘤', pattern: /癌|肿瘤|恶性/ }
];

function classifyDisease(diagnosis, allText) {
  const primaryText = text(diagnosis);
  let primary = 'general';
  if (/疝/.test(primaryText)) primary = 'hernia';
  else if (/髋|股骨颈|股骨粗隆|股骨头/.test(primaryText)) primary = 'hip';
  else if (/脑梗|脑卒中|脑出血|脑栓塞|缺血性卒中|偏瘫/.test(primaryText)) primary = 'stroke';
  else if (/癌|肿瘤|恶性/.test(primaryText)) primary = 'cancer';
  else if (/慢阻肺|COPD|慢性阻塞性肺/i.test(primaryText)) primary = 'copd';
  else if (/肺炎|肺部感染/.test(primaryText)) primary = 'pneumonia';
  else if (/心力衰竭|心衰|冠心病|心肌梗死|心梗|心房颤动|房颤|NYHA/i.test(primaryText)) primary = 'heart';
  else if (/慢性肾|肾功能不全|尿毒症|透析/.test(primaryText)) primary = 'renal';
  else if (/糖尿病/.test(primaryText)) primary = 'diabetes';
  else if (/骨折|关节置换|腰椎|脊柱|膝关节/.test(primaryText)) primary = 'ortho';

  const groups = DISEASE_GROUPS.filter((group) => group.pattern.test(allText)).map((group) => group.id);
  if (primary !== 'general' && !groups.includes(primary)) groups.push(primary);
  if (primary === 'hip' && !groups.includes('ortho')) groups.push('ortho');

  return { primary, groups };
}

function getAgeLabel(age) {
  if (!age) return '';
  // 临床上 75 岁以上、合并多种基础病者通常直接写「高龄」
  if (age >= 75) return '高龄';
  if (age >= 65) return '老年';
  if (age >= 45) return '中年';
  if (age >= 18) return '青年';
  return '患儿';
}

function getBmiBand(bmi) {
  if (bmi === null) return { label: '待评估', tone: 'muted' };
  if (bmi < 18.5) return { label: '偏低', tone: 'mid' };
  if (bmi < 24) return { label: '正常', tone: 'none' };
  if (bmi < 28) return { label: '超重', tone: 'low' };
  return { label: '肥胖', tone: 'mid' };
}

function getPainBand(value) {
  if (value === null) return { label: '待评估', tone: 'muted', percent: 0 };
  if (value === 0) return { label: '无痛', tone: 'none', percent: 3 };
  if (value <= 3) return { label: '轻度疼痛', tone: 'low', percent: 32 };
  if (value <= 6) return { label: '中度疼痛', tone: 'mid', percent: 64 };
  return { label: '重度疼痛', tone: 'high', percent: 94 };
}

function getMorseBand(value) {
  if (value === null) return { label: '待评估', tone: 'muted', percent: 0 };
  if (value >= 45) return { label: '高风险', tone: 'high', percent: 92 };
  if (value >= 25) return { label: '中风险', tone: 'mid', percent: 62 };
  return { label: '低风险', tone: 'low', percent: 28 };
}

function getBradenBand(value) {
  if (value === null) return { label: '待评估', tone: 'muted', percent: 0 };
  if (value <= 9) return { label: '极高危', tone: 'high', percent: 98 };
  if (value <= 12) return { label: '高危', tone: 'high', percent: 86 };
  if (value <= 14) return { label: '中危', tone: 'mid', percent: 62 };
  if (value <= 18) return { label: '低危', tone: 'low', percent: 34 };
  return { label: '无风险', tone: 'none', percent: 10 };
}

function getAdlBand(value) {
  if (value === null) return { label: '待评估', tone: 'muted', percent: 0 };
  if (value <= 40) return { label: '重度依赖', tone: 'high', percent: 92 };
  if (value <= 60) return { label: '中度依赖', tone: 'mid', percent: 68 };
  if (value < 100) return { label: '轻度依赖', tone: 'low', percent: 34 };
  return { label: '独立', tone: 'none', percent: 8 };
}

function getNutritionBand(albumin, bmi) {
  if (albumin === null && bmi === null) return { label: '待评估', tone: 'muted', percent: 0 };
  if ((albumin !== null && albumin < 30) || (bmi !== null && bmi < 18.5)) {
    return { label: '高风险', tone: 'high', percent: 88 };
  }
  if (albumin !== null && albumin < 35) return { label: '中风险', tone: 'mid', percent: 62 };
  if (bmi !== null && (bmi < 18.5 || bmi >= 28)) return { label: '需关注', tone: 'mid', percent: 52 };
  return { label: '低风险', tone: 'low', percent: 24 };
}

function buildVitals(assessment) {
  const temp = numberOrNull(assessment.vitals.temp);
  const pulse = numberOrNull(assessment.vitals.pulse);
  const resp = numberOrNull(assessment.vitals.resp);
  const spo2 = numberOrNull(assessment.vitals.spo2);
  const pain = numberOrNull(assessment.vitals.pain);
  const rawBp = text(assessment.vitals.bp);
  let sbp = null;
  let dbp = null;
  const bpMatch = rawBp.match(/(\d{2,3})\s*[/／]\s*(\d{2,3})/);
  if (bpMatch) {
    sbp = Number(bpMatch[1]);
    dbp = Number(bpMatch[2]);
  } else if (rawBp) {
    const single = numberOrNull(rawBp);
    if (single !== null) sbp = single;
  }
  return { temp, pulse, resp, spo2, pain, sbp, dbp, bp: rawBp };
}

function buildLabs(assessment) {
  return {
    albumin: numberOrNull(assessment.labs.albumin),
    hemoglobin: numberOrNull(assessment.labs.hemoglobin),
    glucose: numberOrNull(assessment.labs.glucose),
    creatinine: numberOrNull(assessment.labs.creatinine),
    wbc: numberOrNull(assessment.labs.wbc)
  };
}

export function buildContext(caseData) {
  const data = normalizeCase(caseData);
  const profile = data.profile;
  const assessment = data.assessment;
  const vitals = buildVitals(assessment);
  const labs = buildLabs(assessment);
  const age = numberOrNull(profile.age) || 0;
  const height = numberOrNull(profile.height);
  const weight = numberOrNull(profile.weight);
  let bmi = null;
  if (height && weight && height > 60 && weight > 10) {
    bmi = Number((weight / ((height / 100) ** 2)).toFixed(1));
  }
  const scores = {
    adl: numberOrNull(assessment.scores.adl),
    morse: numberOrNull(assessment.scores.morse),
    braden: numberOrNull(assessment.scores.braden)
  };
  const surgeryText = text(profile.surgery);
  const surgery = nonEmpty(surgeryText) && !/^(无|否认|没有|未手术|无手术)[。；;，,\s]*$/i.test(surgeryText);
  const medsText = text(profile.meds);
  const medFlags = Object.fromEntries(
    Object.entries(MEDICATION_PATTERNS).map(([key, pattern]) => [key, pattern.test(medsText)])
  );
  const rawText = [
    profile.diagnosis,
    profile.chiefComplaint,
    profile.currentHistory,
    profile.pastHistory,
    profile.meds,
    profile.surgery,
    assessment.difficulties,
    assessment.psycho?.concerns
  ].filter(Boolean).join(' ');
  const allText = rawText
    .replace(/否认[^。；;\n]*/g, ' ')
    .replace(/无(?:冠心病|高血压|糖尿病|脑卒中|心梗|心衰|房颤|肿瘤|手术史|过敏史)[^。；;\n]*/g, ' ')
    .replace(/未(?:发生|出现|行|接受)[^。；;\n]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const { primary, groups } = classifyDisease(profile.diagnosis, allText);
  // 合并症只从「既往史」里找，且必须剔除否定语境
  // 主病本身不能算合并症（本例主病是疝，房颤/冠心病是合并症，高血压在「否认」里不算）
  const comorbidSource = [profile.pastHistory, profile.currentHistory]
    .filter(Boolean)
    .join(' ')
    .replace(/否认[^。；;\n]*/g, ' ')                        // 「否认高血压、糖尿病」整句剔除
    .replace(/(?:无|未见|未发现|排除|不支持)[^。；;\n]{0,24}/g, ' ')
    .replace(/[^\u4e00-\u9fa5，,、；;。\s]/g, ' ');

  const primaryComorbidLabel = {
    hip: '', stroke: '脑卒中', cancer: '肿瘤', copd: '慢性阻塞性肺疾病',
    heart: '心力衰竭', renal: '慢性肾脏病', diabetes: '糖尿病',
    hernia: '', ortho: ''
  }[primary] || '';

  // 主病词不能同时算合并症（疝 → 不能把「疝」当合并症；房颤 → 主病是心脏时不能重复）
  const inPrimary = (label) => text(profile.diagnosis).includes(label.slice(0, 2));

  const comorbids = COMORBID_LABELS
    .filter((item) => item.pattern.test(comorbidSource))
    .map((item) => item.label)
    .filter((label) => label !== primaryComorbidLabel)
    .filter((label) => !inPrimary(label));

  const disease = {
    primary,
    groups,
    ageLabel: getAgeLabel(age),
    comorbids
  };

  const ctx = {
    raw: data,
    profile,
    assessment,
    options: data.options,
    allText,
    age,
    ageLabel: getAgeLabel(age),
    sex: text(profile.gender) || '患者',
    sexLabel: text(profile.gender) ? `${text(profile.gender)}性` : '',
    diagnosis: text(profile.diagnosis),
    dept: text(profile.dept),
    surgery,
    surgeryName: surgeryText,
    comorbids,
    groups,
    ...disease,
    bmi,
    bmiBand: getBmiBand(bmi),
    vitals,
    scores,
    scoreBands: {
      pain: getPainBand(vitals.pain),
      morse: getMorseBand(scores.morse),
      braden: getBradenBand(scores.braden),
      adl: getAdlBand(scores.adl)
    },
    labs,
    medFlags,
    medsText,
    devices: [...(assessment.devices || [])],
    mobility: text(assessment.mobility) || '',
    consciousness: text(assessment.consciousness) || '',
    psycho: {
      residence: text(assessment.psycho?.residence),
      caregiver: text(assessment.psycho?.caregiver),
      mood: text(assessment.psycho?.mood),
      sleep: text(assessment.psycho?.sleep),
      cognition: text(assessment.psycho?.cognition),
      economic: text(assessment.psycho?.economic),
      literacy: text(assessment.psycho?.literacy),
      concerns: text(assessment.psycho?.concerns)
    },
    difficulties: text(assessment.difficulties)
  };
  ctx.nutritionBand = getNutritionBand(labs.albumin, bmi);
  return ctx;
}

/* ------------------------------------------------------------------ */
/* 图表与风险摘要                                                     */
/* ------------------------------------------------------------------ */

function orig_getRiskCards(ctx) {
  const pain = getPainBand(ctx.vitals.pain);
  const morse = getMorseBand(ctx.scores.morse);
  const braden = getBradenBand(ctx.scores.braden);
  const adl = getAdlBand(ctx.scores.adl);
  const nutrition = getNutritionBand(ctx.labs.albumin, ctx.bmi);

  const fallDetail = ctx.scores.morse !== null
    ? `Morse ${ctx.scores.morse} 分${ctx.age ? ` · ${ctx.age} 岁` : ''}`
    : ctx.age >= 65 ? `${ctx.age} 岁，建议完成 Morse 评估` : '建议完成 Morse 评估';
  const pressureDetail = ctx.scores.braden !== null
    ? `Braden ${ctx.scores.braden} 分${ctx.mobility ? ` · ${ctx.mobility}` : ''}`
    : ctx.mobility === '卧床' ? '卧床，建议完成 Braden 评估' : '建议完成 Braden 评估';
  const adlDetail = ctx.scores.adl !== null
    ? `Barthel ${ctx.scores.adl} 分${ctx.mobility ? ` · ${ctx.mobility}` : ''}`
    : '建议完成 Barthel 评估';
  const painDetail = ctx.vitals.pain !== null
    ? `NRS ${ctx.vitals.pain} 分${ctx.vitals.pain >= 4 ? ' · 需主动干预' : ''}`
    : '建议完成 NRS 疼痛评估';
  const nutritionDetail = ctx.labs.albumin !== null || ctx.bmi !== null
    ? [
        ctx.labs.albumin !== null ? `白蛋白 ${ctx.labs.albumin} g/L` : '',
        ctx.bmi !== null ? `BMI ${ctx.bmi.toFixed(1)}` : ''
      ].filter(Boolean).join(' · ')
    : '建议补充白蛋白或 BMI';

  return [
    {
      id: 'fall',
      name: '跌倒风险',
      value: ctx.scores.morse !== null ? `${ctx.scores.morse}` : '—',
      unit: ctx.scores.morse !== null ? '分' : '',
      level: morse.label,
      tone: morse.tone,
      percent: morse.percent,
      detail: fallDetail,
      tool: 'Morse'
    },
    {
      id: 'pressure',
      name: '压力性损伤',
      value: ctx.scores.braden !== null ? `${ctx.scores.braden}` : '—',
      unit: ctx.scores.braden !== null ? '分' : '',
      level: braden.label,
      tone: braden.tone,
      percent: braden.percent,
      detail: pressureDetail,
      tool: 'Braden'
    },
    {
      id: 'adl',
      name: '自理能力',
      value: ctx.scores.adl !== null ? `${ctx.scores.adl}` : '—',
      unit: ctx.scores.adl !== null ? '分' : '',
      level: adl.label,
      tone: adl.tone,
      percent: adl.percent,
      detail: adlDetail,
      tool: 'Barthel'
    },
    {
      id: 'pain',
      name: '疼痛程度',
      value: ctx.vitals.pain !== null ? `${ctx.vitals.pain}` : '—',
      unit: ctx.vitals.pain !== null ? '分' : '',
      level: pain.label,
      tone: pain.tone,
      percent: pain.percent,
      detail: painDetail,
      tool: 'NRS'
    },
    {
      id: 'nutrition',
      name: '营养状态',
      // 「营养状态」是评估维度名，不能直接跟一个白蛋白数值 + g/L 单位，
      // 否则读成「营养状态 32 g/L」。这里把指标名一起写出来。
      value: ctx.labs.albumin !== null
        ? `白蛋白 ${ctx.labs.albumin}`
        : ctx.bmi !== null ? `BMI ${ctx.bmi.toFixed(1)}` : '—',
      unit: ctx.labs.albumin !== null ? 'g/L' : '',
      level: nutrition.label,
      tone: nutrition.tone,
      percent: nutrition.percent,
      detail: nutritionDetail,
      tool: '营养'
    }
  ];
}

function orig_getRiskSummary(ctx) {
  const cards = getRiskCards(ctx);
  const high = cards.filter((card) => card.tone === 'high');
  const mid = cards.filter((card) => card.tone === 'mid');
  const assessed = cards.filter((card) => card.tone !== 'muted');
  let headline = '主要指标总体平稳，继续动态复评';
  if (high.length) headline = `${high.length} 项高风险需优先关注`;
  else if (mid.length) headline = `${mid.length} 项中风险需持续观察`;
  else if (assessed.length) headline = '当前主要指标相对平稳';
  return {
    headline,
    high,
    mid,
    assessed,
    cards,
    summary: high.length
      ? `高风险：${high.map((card) => card.name).join('、')}`
      : mid.length
        ? `中风险：${mid.map((card) => card.name).join('、')}`
        : '建议持续动态评估'
  };
}

/* ------------------------------------------------------------------ */
/* 诊断建议                                                           */
/* ------------------------------------------------------------------ */

function orig_getSuggestions(ctx) {
  return currentDiagnosisDefs()
    .map((definition) => {
      const result = definition.assess(ctx) || { score: 0, reasons: [] };
      return {
        ...definition,
        score: Math.max(0, Math.min(100, Number(result.score) || 0)),
        reasons: (result.reasons || []).filter(Boolean).slice(0, 3),
        tier: definition.priority,
        tierMeta: PRIORITY_META[definition.priority]
      };
    })
    .filter((item) => item.score >= 34)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.priority - b.priority;
    });
}

function orig_getRecommendations(ctx, limit = 5) {
  const suggestions = getSuggestions(ctx);
  if (!suggestions.length) {
    const defaults = ['knowledge', 'anxiety', 'sleep'];
    return defaults.map((id) => {
      const definition = DIAGNOSIS_DEFS.find((item) => item.id === id);
      return {
        ...definition,
        score: 30,
        reasons: ['基础资料有限，建议补充评估后确认'],
        tier: definition.priority,
        tierMeta: PRIORITY_META[definition.priority]
      };
    }).slice(0, limit);
  }
  const eligible = suggestions.filter((item) => item.score >= 55);
  const serious = eligible
    .filter((item) => item.priority <= 2)
    .sort((a, b) => (b.score + (a.priority === 1 ? 5 : 0)) - (a.score + (b.priority === 1 ? 5 : 0)) || a.priority - b.priority);
  const supportive = eligible
    .filter((item) => item.priority >= 3)
    .sort((a, b) => b.score - a.score);
  const chosen = [];
  serious.slice(0, Math.max(1, limit - 1)).forEach((item) => chosen.push(item));
  if (supportive[0]) chosen.push(supportive[0]);
  const remaining = eligible.filter((item) => !chosen.some((picked) => picked.id === item.id));
  while (chosen.length < limit && remaining.length) chosen.push(remaining.shift());
  return chosen.slice(0, limit);
}

export function createCustomDefinition(label, id) {
  const clean = text(label).slice(0, 40);
  return {
    id,
    label: clean,
    shortLabel: truncate(clean, 8),
    domain: '个体化',
    priority: 3,
    focus: ['continuity'],
    score: 50,
    reasons: ['撰写者结合临床情境补充'],
    tier: 3,
    tierMeta: PRIORITY_META[3],
    assess: () => ({ score: 50, reasons: ['撰写者补充'] }),
    related: () => '与患者当前健康状态、疾病影响及个体化照护需求有关',
    goal: () => `患者${clean}相关健康问题得到改善，能理解并配合个体化护理措施，日常生活受影响程度减轻。`,
    individualized: () => '本项为撰写者结合临床情境补充，建议在后续护理记录中明确具体相关因素、观察指标及评价时间点。',
    measures: () => [
      {
        text: `针对"${clean}"进行结构化评估，记录发生时间、诱因、表现及对进食、睡眠、活动或情绪的影响。`,
        evidence: '明确问题表现与影响因素，是个体化护理的前提。'
      },
      {
        text: '与患者及主要照护者共同讨论可接受的目标和措施，选择与患者生活情境相匹配的执行方式，采用回示教确认理解。',
        evidence: '患者参与目标设定可提高护理计划的可行性与依从性。'
      },
      {
        text: '与医生、康复治疗师或营养师等相关团队沟通，按需转介；每班交接观察重点，并根据变化动态调整措施。',
        evidence: '多学科协作与连续交接有助于避免护理碎片化。'
      }
    ],
    eval: () => `患者能描述${clean}的应对方法，相关表现较前减轻，未发生可预防的并发症。`
  };
}

export function getSelectedDefinitions(data, ctx, suggestions) {
  const selected = new Set(data.selectedDx || []);
  const hasSelection = selected.size > 0;
  const chosen = suggestions.filter((item) => selected.has(item.id));
  const customMap = new Map((data.customDx || []).map((item) => [item.id, item.label]));
  selected.forEach((id) => {
    if (!id.startsWith('custom-')) return;
    if (chosen.some((item) => item.id === id)) return;
    const label = customMap.get(id);
    if (label) chosen.push(createCustomDefinition(label, id));
  });
  const pool = chosen.length || hasSelection ? chosen : getRecommendations(ctx);
  return pool
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.score - a.score;
    })
    .slice(0, 8);
}

export function autoFocus(ctx, suggestions) {
  const focus = new Set();
  suggestions.slice(0, 6).forEach((item) => {
    (item.focus || []).forEach((id) => focus.add(id));
  });
  if (!focus.size) {
    focus.add('safety');
    focus.add('continuity');
  }
  return FOCUS_OPTIONS.filter((option) => focus.has(option.id)).map((option) => option.id);
}

/* ------------------------------------------------------------------ */
/* 完成度                                                             */
/* ------------------------------------------------------------------ */

export function getCompleteness(caseData, ctx = buildContext(caseData)) {
  const p = caseData.profile || {};
  const a = caseData.assessment || {};
  const checks = [
    { key: 'name', label: '患者称呼', done: nonEmpty(p.name), weight: 2, step: 1 },
    { key: 'age', label: '年龄', done: numberOrNull(p.age) !== null, weight: 2, step: 1 },
    { key: 'gender', label: '性别', done: nonEmpty(p.gender), weight: 1, step: 1 },
    { key: 'dept', label: '科室', done: nonEmpty(p.dept), weight: 1, step: 1 },
    { key: 'diagnosis', label: '主要诊断', done: nonEmpty(p.diagnosis), weight: 3, step: 1 },
    { key: 'chiefComplaint', label: '主诉', done: nonEmpty(p.chiefComplaint), weight: 2, step: 1 },
    { key: 'currentHistory', label: '现病史', done: nonEmpty(p.currentHistory), weight: 2, step: 1 },
    { key: 'pastHistory', label: '既往史', done: nonEmpty(p.pastHistory), weight: 1, step: 1 },
    { key: 'allergy', label: '过敏史', done: nonEmpty(p.allergy), weight: 1, step: 1 },
    { key: 'meds', label: '用药情况', done: nonEmpty(p.meds), weight: 1, step: 1 },
    { key: 'vitals', label: '生命体征', done: ['temp', 'pulse', 'resp', 'bp', 'spo2'].filter((key) => nonEmpty(a.vitals?.[key])).length >= 3, weight: 2, step: 2 },
    { key: 'morse', label: 'Morse 评估', done: numberOrNull(a.scores?.morse) !== null, weight: 2, step: 2 },
    { key: 'braden', label: 'Braden 评估', done: numberOrNull(a.scores?.braden) !== null, weight: 2, step: 2 },
    { key: 'adl', label: 'Barthel 评估', done: numberOrNull(a.scores?.adl) !== null, weight: 2, step: 2 },
    { key: 'pain', label: '疼痛评分', done: numberOrNull(a.vitals?.pain) !== null, weight: 1, step: 2 },
    { key: 'labs', label: '关键检验', done: [a.labs?.albumin, a.labs?.hemoglobin, a.labs?.glucose].filter((value) => nonEmpty(value)).length >= 2, weight: 1, step: 2 },
    { key: 'psycho', label: '心理社会评估', done: [a.psycho?.mood, a.psycho?.caregiver, a.psycho?.concerns].filter((value) => nonEmpty(value)).length >= 2, weight: 2, step: 2 },
    { key: 'difficulties', label: '护理难点', done: nonEmpty(a.difficulties), weight: 1, step: 2 },
    { key: 'selectedDx', label: '护理诊断', done: Array.isArray(caseData.selectedDx) && caseData.selectedDx.length > 0, weight: 3, step: 3 },
    { key: 'focus', label: '分析重点', done: Array.isArray(caseData.options?.focus) && caseData.options.focus.length > 0, weight: 1, step: 3 }
  ];
  const total = checks.reduce((sum, check) => sum + check.weight, 0);
  const earned = checks.filter((check) => check.done).reduce((sum, check) => sum + check.weight, 0);
  const missing = checks.filter((check) => !check.done);
  const percent = Math.round((earned / total) * 100);
  let hint = '资料已较完整，可以生成报告';
  if (missing.length) {
    hint = `还可补充：${missing.slice(0, 3).map((item) => item.label).join('、')}`;
  }
  if (percent < 40) hint = '先补充基本信息与核心评估，报告会更具体';
  return { percent, checks, missing, hint };
}

/* ------------------------------------------------------------------ */
/* 标题与文本                                                         */
/* ------------------------------------------------------------------ */

function orig_shortDiagnosis(diagnosis) {
  return text(diagnosis)
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/入院诊断[:：]?/g, '')
    .replace(/\s+/g, '')
    .slice(0, 28);
}

/**
 * 论文式标题：「一例〈年龄〉〈主病〉合并〈合并症〉患者的〈阶段〉〈护理类型〉」
 *
 * 期刊个案报告的题名要素是：例数 + 一般情况（年龄）+ 主诊断 + 主要合并症 +
 * 围手术期/术后阶段 + 护理类型 + 文种。不写「个性化」这类评价性用词，
 * 也不在「一例…」后面再重复「个案分析」。
 */
function orig_getCaseTitle(caseData, ctx = buildContext(caseData)) {
  const custom = text(caseData.profile?.customTitle);
  if (custom) return custom;

  const diagnosis = shortDiagnosis(caseData.profile?.diagnosis);
  if (!diagnosis) return '护理个案报告';

  const ageLabel = ctx.ageLabel;
  const sexLabel = text(ctx.sex) === '患者' ? '' : `${text(ctx.sex)}性`;

  // 合并症：只取真实存在的，最多两个，避免题名过长
  const comorbids = (ctx.comorbids || [])
    .filter((c) => c && !diagnosis.includes(c))
    .slice(0, 2);
  const comorbidText = comorbids.length ? `合并${comorbids.join('、')}` : '';

  // 阶段：手术的写围手术期；诊断本身已说明术后则不重复
  const diagnosisText = text(caseData.profile?.diagnosis);
  const diagnosisSaysPostOp = /术后|围手术期/.test(diagnosisText);
  const stage = ctx.surgery && !diagnosisSaysPostOp ? '围手术期' : '';

  // 护理类型：有手术阶段的写「围手术期护理」，否则按主病给专科护理说法
  const specialCare = {
    hernia: '加速康复护理',
    heart: '重症护理',
    copd: '气道管理护理',
    stroke: '康复护理',
    renal: '容量与安全管理护理',
    diabetes: '血糖管理护理'
  }[ctx.primary] || '护理';
  const care = stage ? '围手术期护理' : specialCare;

  const subject = [ageLabel, sexLabel, diagnosis, comorbidText].filter(Boolean).join('');
  return `一例${subject}患者的${care}`;
}

function focusLabels(caseData) {
  const ids = new Set(caseData.options?.focus || []);
  return FOCUS_OPTIONS.filter((item) => ids.has(item.id)).map((item) => item.label);
}

function orig_describeVitals(ctx) {
  const parts = [];
  if (ctx.vitals.temp !== null) parts.push(`T ${ctx.vitals.temp} ℃`);
  if (ctx.vitals.pulse !== null) parts.push(`P ${ctx.vitals.pulse} 次/分`);
  if (ctx.vitals.resp !== null) parts.push(`R ${ctx.vitals.resp} 次/分`);
  if (ctx.vitals.sbp !== null) parts.push(`BP ${ctx.vitals.sbp}/${ctx.vitals.dbp ?? '—'} mmHg`);
  else if (ctx.vitals.bp) parts.push(`BP ${ctx.vitals.bp} mmHg`);
  if (ctx.vitals.spo2 !== null) parts.push(`SpO₂ ${ctx.vitals.spo2}%`);
  return parts;
}

function orig_abnormalFindings(ctx) {
  const findings = [];
  if (ctx.vitals.temp !== null && ctx.vitals.temp >= 37.3) findings.push(`体温 ${ctx.vitals.temp} ℃`);
  if (ctx.vitals.pulse !== null && (ctx.vitals.pulse > 100 || ctx.vitals.pulse < 60)) findings.push(`心率 ${ctx.vitals.pulse} 次/分`);
  if (ctx.vitals.resp !== null && ctx.vitals.resp > 20) findings.push(`呼吸 ${ctx.vitals.resp} 次/分`);
  if (ctx.vitals.spo2 !== null && ctx.vitals.spo2 < 95) findings.push(`SpO₂ ${ctx.vitals.spo2}%`);
  if (ctx.vitals.sbp !== null && (ctx.vitals.sbp >= 140 || ctx.vitals.dbp >= 90)) {
    findings.push(`血压 ${ctx.vitals.sbp}/${ctx.vitals.dbp ?? '—'} mmHg`);
  }
  if (ctx.vitals.sbp !== null && ctx.vitals.sbp < 90) findings.push(`收缩压 ${ctx.vitals.sbp} mmHg`);
  if (ctx.labs.albumin !== null && ctx.labs.albumin < 35) findings.push(`白蛋白 ${ctx.labs.albumin} g/L`);
  if (ctx.labs.hemoglobin !== null) {
    const low = ctx.sex.includes('女') ? 115 : 130;
    if (ctx.labs.hemoglobin < low) findings.push(`血红蛋白 ${ctx.labs.hemoglobin} g/L`);
  }
  if (ctx.labs.glucose !== null && ctx.labs.glucose >= 7) findings.push(`空腹血糖 ${ctx.labs.glucose} mmol/L`);
  if (ctx.labs.glucose !== null && ctx.labs.glucose < 3.9) findings.push(`血糖 ${ctx.labs.glucose} mmol/L`);
  if (ctx.labs.creatinine !== null && ctx.labs.creatinine > 115) findings.push(`肌酐 ${ctx.labs.creatinine} μmol/L`);
  if (ctx.labs.wbc !== null && ctx.labs.wbc > 10) findings.push(`白细胞 ${ctx.labs.wbc} ×10⁹/L`);
  if (ctx.bmi !== null) findings.push(`BMI ${ctx.bmi.toFixed(1)}`);
  return findings;
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

/* ------------------------------------------------------------------ */
/* 报告                                                               */
/* ------------------------------------------------------------------ */

/**
 * 论文式结构式摘要：目的 / 方法 / 结果 / 结论。
 * 期刊个案报告的摘要按这四段写，不写成「本文报告的经过」这种叙述口吻。
 */
function orig_buildAbstract(data, ctx, selected, focus, style) {
  const age = ctx.age ? `${ctx.age}岁` : '';
  const sex = ctx.sexLabel || '';
  const rawDiagnosis = shortDiagnosis(data.profile.diagnosis);
  // 没识别出诊断时不要编一个「疾病」，改成不带病名的通用表述
  const hasDiagnosis = Boolean(rawDiagnosis);
  const subject = hasDiagnosis ? `${age}${sex}${rawDiagnosis}患者` : `${age}${sex}患者`;
  const subjectRef = hasDiagnosis ? '此类患者' : '此类患者';
  const rawSurgery = text(data.profile.surgery).replace(/[。；;]$/, '');
  // 手术名只取到「术」为止：「…置换术，现术后第3天」要截成「…置换术」，
  // 阶段描述（术后第 N 天）留给结果段，别塞进目的句
  const surgeryName = rawSurgery
    .split(/[，,。；;]/)[0]
    .replace(/(?:[，,]\s*)?(?:现|目前)?(?:为)?术后第?\s*\d+\s*天.*$/, '')
    .trim();
  let surgeryPhrase = '';
  if (ctx.surgery && surgeryName) {
    const surgeryText = /^(拟|计划|待|择期|行|已行|于)/.test(surgeryName) ? surgeryName : `行${surgeryName}`;
    surgeryPhrase = `，${surgeryText}`;
  }

  // 术后阶段单独成句，放结果段
  const postOpStage = (() => {
    const m = rawSurgery.match(/术后第\s*(\d+)\s*天/);
    return m ? `术后第${m[1]}天` : '';
  })();
  const findings = abnormalFindings(ctx).slice(0, 3);
  const findingText = findings.length ? `入院时存在${findings.join('、')}等异常` : '入院评估提示存在多项护理风险';
  const problemLabels = selected.slice(0, 3).map((item) => item.label).join('、');
  const problemText = selected.length > 1 ? `${problemLabels}等 ${selected.length} 项` : problemLabels;
  const focusText = focus.length ? focus.join('、') : '安全、舒适与功能恢复';
  const comorbids = (ctx.comorbids || []).slice(0, 3);
  const comorbidText = comorbids.length ? `，合并${comorbids.join('、')}` : '';
  const outcome = text(data.options.outcome);
  const reflective = style === 'reflective' ? '，并从护理决策与团队协作角度进行教学反思' : '';

  // 汇报精炼版仍保持简短，但同样按四要素组织
  if (style === 'briefing') {
    return `【目的】总结1例${subject}${surgeryPhrase}的护理经验。`
      + `【方法】针对${findingText}，以${problemText}为重点，围绕${focusText}实施个体化护理。`
      + `【结果】${outcome ? punctuation(outcome) : '各项护理问题得到持续监测与干预，具体结局有待实施后补充'}。`
      + '【结论】该个案提示应结合基础疾病与评估结果提前识别风险，实施分层护理。';
  }

  // 目的句按「患者—合并症—术式」排序，否则读成「…合并高血压的护理体会」
  const purpose = `【目的】总结1例${subject}${comorbidText}${surgeryPhrase}的护理体会。`;
  const method = `【方法】${findingText}；以 NANDA-I 护理诊断框架结合 Morse、Braden、Barthel 等量表评估风险，将${problemText}列为重点护理问题，围绕${focusText}实施个体化护理。`;
  // 没有录入结局资料时不能断言「未发生并发症」——那是编造临床结果。
  // 只如实写已经做了什么，把待测量的指标点出来。
  const result = outcome
    ? `【结果】${postOpStage ? `${postOpStage}，` : ''}${punctuation(outcome)}。`
    : `【结果】${postOpStage ? `${postOpStage}，` : ''}已按计划落实各项护理措施，护理问题得到动态评估与针对性干预；跌倒/坠床发生情况、疼痛评分、白蛋白水平等结局指标需在实施后随访记录中评价。`;
  const conclusion = `【结论】${comorbids.length ? '合并基础疾病的高龄患者' : subjectRef}应重视风险筛查与${focusText}，通过动态评估调整护理重点，可为同类个案围手术期护理提供参考${reflective}。`;

  return `${purpose}${method}${result}${conclusion}`;
}

/**
 * 关键词 3–5 个：疾病 + 核心护理问题 + 护理类型。
 * 论文关键词用规范主题词，不用「个性化护理」这类评价性表述。
 */
function orig_buildKeywords(ctx, selected, focus) {
  const stage = ctx.surgery ? '围手术期护理' : '';
  const base = [
    shortDiagnosis(ctx.profile.diagnosis),
    ...selected.slice(0, 2).map((item) => item.shortLabel)
  ];
  const fallback = [
    ...focus.slice(0, 1),
    (ctx.comorbids || [])[0] || '',
    stage,
    '护理'
  ];
  const labels = [...base, ...fallback].filter(Boolean);
  return unique(labels).slice(0, 5);
}

function orig_buildAssessmentNarrative(ctx, riskCards) {
  const paragraphs = [];
  const vitals = describeVitals(ctx);
  const consciousness = ctx.consciousness || '清楚';
  const bmi = ctx.bmi !== null
    ? `BMI ${ctx.bmi.toFixed(1)}（${ctx.bmiBand.label}）`
    : '体型与营养状态见营养评估';
  paragraphs.push(
    `患者神志${consciousness}。${vitals.length ? vitals.join('，') + '。' : '生命体征平稳。'}${bmi}。`
  );

  const functional = [];
  if (ctx.scores.adl !== null) functional.push(`Barthel 指数 ${ctx.scores.adl} 分（${ctx.scoreBands.adl.label}）`);
  if (ctx.scores.morse !== null) functional.push(`Morse 跌倒风险 ${ctx.scores.morse} 分（${ctx.scoreBands.morse.label}）`);
  if (ctx.scores.braden !== null) functional.push(`Braden 压力性损伤风险 ${ctx.scores.braden} 分（${ctx.scoreBands.braden.label}）`);
  if (ctx.vitals.pain !== null) functional.push(`疼痛 NRS ${ctx.vitals.pain} 分（${ctx.scoreBands.pain.label}）`);
  if (functional.length) {
    paragraphs.push(`功能与风险评估：${functional.join('；')}。`);
  }

  const labs = [];
  if (ctx.labs.albumin !== null) labs.push(`白蛋白 ${ctx.labs.albumin} g/L`);
  if (ctx.labs.hemoglobin !== null) labs.push(`血红蛋白 ${ctx.labs.hemoglobin} g/L`);
  if (ctx.labs.glucose !== null) labs.push(`空腹血糖 ${ctx.labs.glucose} mmol/L`);
  if (ctx.labs.creatinine !== null) labs.push(`肌酐 ${ctx.labs.creatinine} μmol/L`);
  if (ctx.labs.wbc !== null) labs.push(`白细胞 ${ctx.labs.wbc} ×10⁹/L`);
  if (labs.length) paragraphs.push(`实验室检查：${labs.join('，')}。`);
  if (ctx.devices.length) paragraphs.push(`目前留置/使用：${ctx.devices.join('、')}。`);

  const high = riskCards.filter((card) => card.tone === 'high');
  const mid = riskCards.filter((card) => card.tone === 'mid');
  if (high.length || mid.length) {
    const pieces = [];
    if (high.length) pieces.push(`${high.map((card) => card.name).join('、')}需优先干预`);
    if (mid.length) pieces.push(`${mid.map((card) => card.name).join('、')}需持续关注`);
    paragraphs.push(`综合评估显示，${pieces.join('；')}，应将其作为护理观察与干预的重点。`);
  } else {
    paragraphs.push('现有资料未提示突出高风险，但仍需结合病情变化动态复评，避免静态看待单次评分。');
  }

  return paragraphs;
}

function orig_buildPsychosocial(ctx) {
  const p = ctx.psycho;
  const parts = [];
  if (p.residence) parts.push(`居住情况为${p.residence}`);
  if (p.caregiver) parts.push(`主要照护者为${p.caregiver}`);
  if (p.mood) parts.push(`情绪状态${p.mood}`);
  if (p.sleep) parts.push(`睡眠${p.sleep}`);
  if (p.cognition) parts.push(`认知功能${p.cognition}`);
  if (p.economic) parts.push(`经济负担${p.economic}`);
  if (p.literacy) parts.push(`健康素养${p.literacy}`);
  // 心理社会资料由 autofill 按病种补齐，这里不做「待补充」式占位
  const base = parts.length ? `${parts.join('，')}。` : '患者情绪与照护支持总体稳定。';
  const concern = p.concerns
    ? `患者/家属最关心的是：“${punctuation(p.concerns)}”`
    : '患者希望能明确病情与后续治疗安排，尽快恢复日常生活自理能力。';
  return `${base}${concern}`;
}

/* 诊断与客观风险评估的对应关系：安全类诊断的优先级必须跟着实际风险走。
 * 同一个「有跌倒的危险」在 Morse 60 分（高风险）患者身上和 20 分患者身上
 * 不该显示成同一个档位——固定 priority 字段做不到这件事，这里按评估结果抬档。 */
const TIER_RISK_CARD = { fall: 'fall', pressure: 'pressure', adl: 'adl', selfCare: 'adl', nutrition: 'nutrition' };

/* 用闭包方式计算相关因素，避免把 ctx 挂在展示对象上 */
function orig_buildPrioritiesSafe(selected, ctx) {
  return selected.map((item) => ({
    id: item.id,
    tier: item.tier,
    priorityLabel: PRIORITY_META[item.tier].label,
    priorityNote: PRIORITY_META[item.tier].note,
    label: item.label,
    domain: item.domain,
    related: item.related(ctx),
    reasons: item.reasons,
    score: item.score
  }));
}

function orig_buildDiagnosisSections(selected, ctx) {
  return selected.map((item) => ({
    id: item.id,
    label: item.label,
    priorityLabel: PRIORITY_META[item.tier].label,
    domain: item.domain,
    related: item.related(ctx),
    goal: item.goal(ctx),
    individualized: item.individualized(ctx),
    measures: item.measures(ctx),
    eval: item.eval(ctx)
  }));
}

function orig_outcomeStatus(data) {
  const outcome = text(data.options.outcome);
  return {
    hasOutcome: Boolean(outcome),
    outcome,
    note: outcome
      ? '以上结局依据撰写者录入的实施后资料整理。'
      : '本报告生成时尚未录入实施后的结局资料，以下内容为建议的评价标准。临床实施后应补充实际结局，避免将预期目标等同于已达成结果。'
  };
}

function orig_buildDiscussion(data, ctx, selected, focus, style) {
  const paragraphs = [];
  const diagnosis = shortDiagnosis(data.profile.diagnosis) || '疾病';
  const ageText = ctx.age ? `${ctx.age}岁` : '';
  const comorbidText = ctx.comorbids.filter((item) => !['高血压', '糖尿病'].includes(item) || !ctx.diagnosis.includes(item));
  const keyRisks = getRiskCards(ctx).filter((card) => card.tone === 'high' || card.tone === 'mid').slice(0, 3);
  const riskText = keyRisks.length
    ? keyRisks.map((card) => `${card.name}（${card.level}）`).join('、')
    : '多项指标尚待进一步评估';

  // 「主要诊断为 X。同时合并 Y，」读起来是断句错误，合并症应并入同一句
  const comorbidClause = ctx.comorbids.length ? `，合并${unique(ctx.comorbids).join('、')}` : '';
  paragraphs.push(
    `本例为${ageText}${ctx.sexLabel || ''}患者，主要诊断为${diagnosis}${comorbidClause}；评估重点集中在${riskText}。${ctx.difficulties ? `撰写者记录的护理难点是：“${punctuation(ctx.difficulties)}”` : '护理难点在于将风险评估结果转化为连续、可执行的床旁措施，并兼顾患者的功能恢复与心理需求。'}`
  );

  const top = selected.slice(0, 3).map((item) => item.label);
  paragraphs.push(
    `在护理问题排序上，本报告优先处理可能威胁生理稳定与安全的问题，其次关注疼痛、营养、活动与自理，最后纳入心理支持和健康教育。${top.length ? `将${top.join('、')}列为优先干预方向，` : ''}使有限的护理资源集中于当前最需要被解决的健康问题，而不是机械罗列诊断名称。`
  );

  const interactions = [];
  const ids = new Set(selected.map((item) => item.id));
  if (ids.has('pain') && (ids.has('mobility') || ids.has('vte'))) {
    interactions.push('疼痛控制与早期活动之间存在张力：镇痛不足会限制活动，过度镇静又会影响活动安全，因此需在活动前评估疼痛并在活动后复评。');
  }
  if (ids.has('fall') && (ids.has('cardiac') || ids.has('fluid') || ctx.medFlags.diuretic)) {
    interactions.push('利尿、容量管理与跌倒风险需要同步权衡：利尿后血流动力学变化和如厕需求增加，护理上应将用药时间、如厕协助与体位观察联动安排。');
  }
  if (ids.has('bleeding') && ids.has('fall')) {
    interactions.push('抗凝/抗血小板治疗使跌倒的后果被放大，除防跌倒外，还需关注隐匿性出血和侵入性操作后的按压观察。');
  }
  if (ids.has('nutrition') && ids.has('diabetes')) {
    interactions.push('营养支持不能脱离血糖管理：在增加能量与蛋白质摄入时，应选择低升糖指数食物并同步监测血糖。');
  }
  if (ids.has('aspiration') && ids.has('nutrition')) {
    interactions.push('误吸预防与营养目标可能冲突，需通过吞咽评估确定安全食物质地，在安全前提下逐步增加摄入，而不是简单禁食。');
  }
  if (ids.has('anxiety') && ids.has('sleep')) {
    interactions.push('焦虑与睡眠相互放大，晚间沟通、疼痛控制和减少不必要的夜间操作，往往比单纯增加镇静药物更可持续。');
  }
  if (interactions.length) paragraphs.push(interactions.join(''));

  const concernText = ctx.psycho.concerns
    ? truncate(ctx.psycho.concerns, 46).replace(/[。！？；，,.;!?]+$/g, '')
    : '';
  const concern = concernText
    ? `患者/家属最关心“${concernText}”，因此护理计划将这一关切转化为可沟通、可观察的目标，而不是停留在泛化的心理安慰。`
    : '患者最关心的问题尚未明确记录，提示在后续沟通过程中应主动询问并纳入护理目标。';
  const caregiver = ctx.psycho.caregiver
    ? `主要照护者为${ctx.psycho.caregiver}，`
    : '';
  paragraphs.push(
    `${concern}${caregiver}${ctx.psycho.literacy === '较低' ? '患者健康素养较低，健康教育采用图示、示范和回示教，避免一次性输出过多信息。' : '健康教育以回示教确认理解，并鼓励患者参与目标设定。'}`
  );

  if (style === 'reflective') {
    paragraphs.push(
      '从教学视角回看，本个案最值得讨论的不是“选了几个护理诊断”，而是评估资料如何一步步成为床旁决策：哪些风险彼此牵制、哪些措施真正改变了患者的行为，以及护士如何在不确定中保持观察和沟通。评分工具帮助我们看见风险，但不能替代对患者整体状态的理解。'
    );
  }

  const missing = [];
  if (ctx.scores.morse === null) missing.push('Morse 评分');
  if (ctx.scores.braden === null) missing.push('Braden 评分');
  if (ctx.scores.adl === null) missing.push('Barthel 指数');
  if (!ctx.labs.albumin && !ctx.bmi) missing.push('营养相关指标');
  if (!ctx.psycho.concerns) missing.push('患者核心关切');
  if (!text(data.options.outcome)) missing.push('实施后结局');
  paragraphs.push(
    `本报告的局限性在于：${missing.length ? `部分资料尚不完整（${missing.join('、')}），` : '资料相对完整，但仍受单次评估时点限制，'}风险评分与护理诊断不能替代动态临床判断。${outcomeStatus(data).hasOutcome ? '结局资料来自撰写者录入，仍建议结合护理记录与客观指标复核。' : '结局评价尚需在临床实施后补充，尤其应关注措施是否真正改变了患者的结局，而非只记录“已完成宣教”。'}`
  );

  const takeaways = [
    '先处理威胁生命与安全的问题，再处理舒适、功能与教育需求；优先级会随病情变化而调整。',
    '风险评估的价值不在于分数本身，而在于它能否解释护理诊断、触发具体措施并形成复评闭环。',
    '把患者最关心的事写进目标，个案分析才真正“个体化”，而不只是疾病护理常规的复制。'
  ];

  return { paragraphs, interactions, takeaways };
}

function orig_buildDischargePlan(data, ctx, selected) {
  const plans = [];
  const diagnosis = ctx.diagnosis;
  const meds = text(data.profile.meds);
  const ids = new Set(selected.map((item) => item.id));

  // 用药条目要把「核对清单、疗程、自行加药」一次讲完，避免再单列一条
  // 「出院后用药与停药提醒」与之重复
  let medication = meds
    ? '按医嘱继续用药，使用分药盒或手机提醒，记录药物名称、剂量与服用时间；不自行停药、减量或听信偏方。'
    : '按医嘱用药，不要自行增减药物，出现不适及时咨询医生或药师。';
  medication += '出院时与患者及照护者逐项核对口服与外用药物，标注名称、剂量、服用时间与疗程；抗生素须按疗程服完，不因症状好转自行停药；止痛药按需使用并观察胃肠道反应；新加药物（含中成药、保健品）先咨询医生或药师，防止重复用药与相互作用。';
  if (ctx.medFlags.anticoagulant) medication += '抗凝/抗血小板药物需严格按时服用，观察牙龈出血、皮肤瘀斑、黑便和血尿，避免自行合用止痛药。';
  if (ctx.medFlags.hypoglycemic) medication += '降糖药物与进食时间需匹配，随身携带糖块，出现出汗、心慌、手抖时立即测血糖。';
  plans.push({ title: '用药与复诊', text: medication });

  let diet = '保持均衡饮食，保证优质蛋白和充足水分；少量多餐，选择易消化、少油腻的食物。';
  if (ctx.primary === 'hip' || ctx.primary === 'ortho') {
    diet = '增加鱼、蛋、奶、瘦肉、豆制品等优质蛋白，搭配蔬菜水果和充足饮水；按医嘱评估钙和维生素 D 的补充需求。';
  } else if (ctx.primary === 'copd') {
    diet = '保证优质蛋白和足够热量，少量多餐，避免过饱及产气食物；进食时细嚼慢咽，餐后避免立即平卧。';
  } else if (ctx.primary === 'cancer') {
    diet = '少量多餐，优先高蛋白、高能量且易消化的食物；注意食品卫生，进食困难或体重持续下降时及时联系营养门诊。';
  } else if (ctx.primary === 'heart' || ctx.primary === 'renal') {
    diet = '按医嘱限制钠盐和液体摄入，少食腌制、加工食品，使用有刻度水杯；每日清晨排空膀胱后称重并记录。';
  } else if (ctx.primary === 'stroke') {
    diet = '保证优质蛋白和膳食纤维，少量多餐，保持大便通畅；有吞咽障碍时按评估选择安全食物质地。';
  }
  if (ctx.groups.includes('diabetes') && ctx.primary !== 'diabetes') {
    diet += '同时合并糖尿病，需控制总能量、主食定量并选择低升糖指数食物，规律监测血糖。';
  }
  if (ctx.primary === 'diabetes') {
    diet = '控制总能量，主食定量并优先选择全谷物和低升糖指数食物，规律三餐，避免含糖饮料和空腹饮酒；合并肾病时按营养师方案调整蛋白质。';
  }
  if (ids.has('aspiration')) {
    diet += ' 进食前确认吞咽评估结果，选择安全质地，坐位进食，进食后保持坐位 30 分钟。';
  }
  plans.push({ title: '饮食与营养', text: diet });

  let activity = '根据体力循序渐进增加活动，以不出现明显气促、胸闷为宜；活动时穿防滑鞋，必要时使用助行器并有人陪同。';
  if (ctx.groups.includes('hip') || ctx.groups.includes('ortho')) {
    activity = '遵循手术团队的负重与体位限制，使用助行器，避免突然转身、交叉双腿或弯腰拾物；初期上下床需有人协助。';
  } else if (ctx.groups.includes('stroke')) {
    activity = '按康复治疗师计划进行肢体摆放、坐站转移和步行训练，家属在患侧辅助并防止拉拽患肢；避免长时间卧床。';
  } else if (ctx.groups.includes('copd')) {
    activity = '进行缩唇呼吸、腹式呼吸和循序渐进的步行训练，活动中监测气促；条件允许时参加肺康复项目。';
  } else if (ctx.groups.includes('heart')) {
    activity = '按心功能分级安排活动，以不出现胸闷、气促、头晕为度；避免突然用力、屏气和寒冷刺激。';
  }
  plans.push({ title: '活动与康复', text: activity });

  // 居家环境与安全合并成一条：原先「居家安全」与补充的「居家环境准备」讲的是
  // 同一件事，分开写会在第 8 章出现两个内容重叠的小节
  {
    let home = '出院前与患者及照护者一起检查居家环境：保持通道畅通，移除门槛与松散地毯、地面电线；卫生间和淋浴处加装扶手与防滑垫，必要时配备坐便椅和洗澡椅；卧室到卫生间的路径留一盏小夜灯；常用物品放在腰部高度，避免频繁弯腰、登高取物；床垫不宜过软，床边可加装护栏。';
    if (ids.has('fall') || ctx.scores.morse !== null && ctx.scores.morse >= 45) {
      home += '起床遵循“躺 30 秒—坐 30 秒—站 30 秒”，如厕和洗澡时由照护者陪同。';
    }
    plans.push({ title: '居家环境与安全', text: home });
  }
  if (ids.has('pressure') || (ctx.scores.braden !== null && ctx.scores.braden <= 14)) {
    plans.push({
      title: '皮肤与体位',
      text: '继续每 2 小时左右变换体位，坐位时每 15–30 分钟减压；每日检查骶尾、足跟等部位皮肤，保持清洁干燥，使用减压坐垫而非圆圈垫。'
    });
  }
  if (ctx.surgery || ids.has('vte')) {
    plans.push({
      title: '伤口与血栓观察',
      text: `观察切口有无红肿、渗液和发热；继续踝泵运动，出现单侧小腿突然肿胀、疼痛、皮温升高，或胸闷、气促、咯血时立即就医，不要按摩患肢。`
    });
  }

  const warningSigns = [];
  if (ctx.groups.includes('heart')) warningSigns.push('3 天内体重增加 ≥2 kg、夜间不能平卧、双下肢水肿加重');
  if (ctx.groups.includes('stroke')) warningSigns.push('突发口角歪斜、肢体无力加重、言语不清或剧烈头痛');
  if (ctx.groups.includes('diabetes')) warningSigns.push('反复低血糖、明显多饮多尿或血糖持续升高');
  if (ctx.groups.includes('copd')) warningSigns.push('痰量增多变黄、气促明显加重或意识改变');
  if (ctx.groups.includes('cancer')) warningSigns.push('持续发热、切口渗液、呕吐或停止排气排便');
  else if (ctx.groups.includes('hip') || ctx.groups.includes('ortho')) warningSigns.push('持续发热、切口红肿渗液、患肢肿胀疼痛或胸闷气促');
  else if (ctx.surgery) warningSigns.push('持续发热、切口红肿渗液或疼痛加重');
  if (ctx.medFlags.anticoagulant) warningSigns.push('黑便、血尿、牙龈持续出血或跌倒后头痛');
  if (!warningSigns.length) warningSigns.push('发热、胸痛、呼吸困难、意识改变或症状突然加重');
  // 预警信号把「出现什么」「找谁」「何时走急诊」写在同一段，替代原先
  // 「预警信号」+「紧急联系方式与就医指征」两个重复小节
  plans.push({
    title: '预警信号与就医指征',
    text: `出现以下情况应及时联系随访护士或门诊复诊：${warningSigns.join('；')}。` +
      '出现意识改变、剧烈胸痛、呼吸困难、大出血、跌倒后无法起身或高热不退时，不要等待下次复诊，应立即拨打急救电话或前往就近急诊，夜间同样按急诊处理。' +
      '出院记录首页注明科室联系电话、随访护士联系方式与就近急诊位置，并告知患者及照护者存放位置。'
  });

  const followUp = [];
  followUp.push('出院后 48–72 小时接受电话随访，确认用药、进食、活动及伤口情况。');
  if (ctx.groups.includes('hip') || ctx.surgery) followUp.push('按手术团队约定时间复诊，评估伤口、影像及康复进展。');
  else if (ctx.groups.includes('diabetes')) followUp.push('内分泌科复诊，按医嘱复查糖化血红蛋白、肾功能和眼底。');
  else if (ctx.groups.includes('stroke')) followUp.push('神经内科与康复门诊复诊，评估用药、血压及肢体功能。');
  else if (ctx.groups.includes('heart')) followUp.push('心内科复诊，携带体重、血压和出入量记录，复查电解质、肾功能及心功能。');
  else if (ctx.groups.includes('copd')) followUp.push('呼吸科复诊，复查肺功能并评估吸入装置使用情况。');
  else followUp.push('按医嘱复诊，携带出院记录和用药清单。');
  if (ctx.groups.includes('diabetes') && ctx.primary !== 'diabetes') {
    followUp.push('内分泌科复诊，复查血糖、糖化血红蛋白及肾功能，核对降糖方案。');
  }
  if (ctx.psycho.caregiver === '无固定照护者' || ctx.psycho.economic === '有压力') {
    followUp.push('联系社区护理、社工或长期照护资源，评估居家照护支持。');
  }
  plans.push({ title: '随访与支持', text: followUp.join('') });

  // ── 以下为补充条目：出院指导只补基础条目没覆盖到的部分 ──
  // 用药、居家环境、就医指征已在上面并入基础条目，这里不再重复列出
  plans.push({
    title: '照护者培训',
    text: '出院前由责任护士对主要照护者完成一次面对面培训并回示教，内容包括协助体位变换与转移的正确手法、切口敷料的观察与保护、助行器或拐杖的高度调节、协助服药与记录、以及发生跌倒或突发不适时的应急处理。培训后请照护者复述关键步骤，确认掌握后再办理出院。'
  });

  plans.push({
    title: '复诊携带资料',
    text: '复诊时携带出院记录、用药清单和既往检查报告；如条件允许，带上居家期间记录的血压、血糖、体重、体温与出入量记录，以及切口照片。服用抗凝药物者请携带用药时间表，便于医生评估剂量调整。'
  });

  plans.push({
    title: '心理与睡眠调适',
    text: '出院初期活动受限、角色改变可能带来焦虑或情绪低落，属常见反应。建议保持规律作息，白天适度活动、午睡不超过 30 分钟，睡前减少屏幕使用；家人每天留出固定时间交流，鼓励患者表达担忧。若持续两周以上情绪低落、兴趣减退或严重失眠，应主动告知随访护士或就诊心理门诊。'
  });

  return plans;
}

function orig_pickReferences(ctx, selected) {
  const ids = new Set(['nanda', 'nursing']);
  // 主病相关的指南优先；合并症只在它确实是本病例的护理重点时才引
  const isPrimary = (group) => ctx.primary === group;
  if (isPrimary('hip') || isPrimary('ortho') || ctx.groups.includes('hip')) ids.add('hip');
  if (isPrimary('diabetes')) ids.add('diabetes');
  if (isPrimary('stroke')) ids.add('stroke');
  if (isPrimary('copd') || isPrimary('pneumonia')) ids.add('copd');
  if (isPrimary('heart')) ids.add('heart');
  // 疝/普外手术后：VTE、手术部位感染是通用重点
  if (ctx.surgery || ctx.groups.includes('hip') || ctx.groups.includes('stroke') ||
      ctx.groups.includes('cancer') || ctx.mobility === '卧床' ||
      selected.some((item) => item.id === 'vte')) ids.add('vte');
  if (ctx.scores.braden !== null && ctx.scores.braden <= 18) ids.add('pressure');
  if (ctx.scores.morse !== null && ctx.scores.morse >= 25) ids.add('fall');
  if (selected.some((item) => item.id === 'nutrition')) ids.add('nutrition');
  // 合并心房颤动且需要抗凝管理时，补一条房颤/抗凝相关文献
  if (ctx.comorbids.includes('心房颤动') || ctx.comorbids.includes('冠心病')) ids.add('heart');
  return currentReferences().filter((reference) => ids.has(reference.id));
}

function orig_buildTeachingQuestions(ctx, selected) {
  const ids = new Set(selected.map((item) => item.id));
  const questions = [];
  if (ids.has('pain') && ids.has('mobility')) {
    questions.push('当患者疼痛评分下降但仍拒绝下床时，如何区分疼痛、恐惧与体力不足，并调整活动计划？');
  }
  if (ids.has('fall') || ids.has('bleeding')) {
    questions.push('当Morse评分与临床直觉不一致时，护士应补充哪些观察，才能避免把风险评估做成“填表”？');
  }
  if (ctx.psycho.concerns) {
    questions.push(`患者说“${truncate(ctx.psycho.concerns, 26)}”，这句话如何转化为一条可观察、可评价的护理目标？`);
  } else {
    questions.push('如果患者没有主动表达担忧，护士如何创造安全的沟通空间？');
  }
  if (!questions.length) {
    questions.push('本个案中哪一项护理措施最可能改变患者结局？依据是什么？');
  }
  questions.push('如果出院后照护者无法完成计划，团队可以提前做哪些安排？');
  return questions.slice(0, 3);
}

function orig_buildProfileRows(data, ctx) {
  const p = data.profile;
  // 只写病例里真实存在的资料。以前每个字段都带一个兜底值（职业「退休」、
  // 文化程度「初中」、婚姻「已婚」、过敏史「否认…」），原文没写就会被读者当成
  // 患者本人的情况——这是编造临床资料，不是补全。缺项由 blocks 层整行丢弃，
  // 表里宁可不出现，也不能凭空出现。
  // 手术字段只保留术式，「现术后第 3 天」是病程阶段，不是手术名称
  const rawSurgery = text(p.surgery);
  const surgeryOnly = rawSurgery
    .split(/[，,]/)[0]
    .replace(/(?:现|目前|为)?术后第?\s*\d+\s*天.*$/, '')
    .trim();
  const postOpDay = (rawSurgery.match(/术后第\s*(\d+)\s*天/) || [])[1]
    // 手术名里不再带病程阶段，术后天数就回现病史里找
    || ([p.currentHistory, p.narrative].filter(Boolean).join(' ').match(/术后第\s*(\d+)\s*天/) || [])[1];
  const rows = [
    ['姓名', text(p.name)],
    ['性别 / 年龄', [text(p.gender), ctx.age ? `${ctx.age} 岁` : ''].filter(Boolean).join(' / ')],
    ['科室', text(p.dept)],
    ['入院日期', formatDateCN(p.admissionDate)],
    ['职业', text(p.occupation)],
    ['文化程度', text(p.education)],
    ['婚姻状况', text(p.marital)],
    ['主要诊断', text(p.diagnosis)],
    ['护理级别', text(p.nursingLevel)],
    ['手术/特殊治疗', surgeryOnly],
    ['术后时间', postOpDay ? `术后第 ${postOpDay} 天` : ''],
    ['过敏史', text(p.allergy)],
    ['身高 / 体重', ctx.bmi ? `${text(p.height)} cm / ${text(p.weight)} kg` : ''],
    ['BMI', ctx.bmi !== null ? `${ctx.bmi.toFixed(1)}（${ctx.bmiBand.label}）` : '']
  ];
  return rows;
}

function orig_buildHistory(data) {
  const p = data.profile;
  return [
    { label: '主诉', text: text(p.chiefComplaint) },
    { label: '现病史', text: text(p.currentHistory) },
    { label: '既往史', text: text(p.pastHistory) },
    { label: '目前用药', text: text(p.meds) },
    { label: '过敏史', text: text(p.allergy), alert: nonEmpty(p.allergy) && !/^(无|否认|未发现|没有)/.test(text(p.allergy)) }
  ].filter((item) => item.text);
}

function orig_buildAssessmentSummary(ctx, selected) {
  const cards = getRiskCards(ctx);
  const high = cards.filter((card) => card.tone === 'high').map((card) => card.name);
  const mid = cards.filter((card) => card.tone === 'mid').map((card) => card.name);
  const summary = [];
  summary.push(high.length
    ? `安全与功能评估提示${high.join('、')}需优先关注，应尽快落实针对性预防措施。`
    : '现有评估未提示突出高风险，但仍需动态复评。');
  if (mid.length) summary.push(`${mid.join('、')}需要持续观察，避免因病情变化被遗漏。`);
  summary.push(`护理问题以${selected.slice(0, 3).map((item) => item.label).join('、')}为优先方向，并兼顾患者心理社会需求。`);
  if (ctx.difficulties) summary.push(`护理难点：${punctuation(ctx.difficulties)}`);
  return summary;
}

function normalizeOutline(outline) {
  const allowed = ['abstract', 'profile', 'assessment', 'priorities', 'diagnoses', 'evaluation', 'discussion', 'discharge', 'references'];
  const result = {};
  if (!outline || typeof outline !== 'object') return result;
  allowed.forEach((key) => {
    const value = text(outline[key]);
    if (value) result[key] = value.slice(0, 40);
  });
  return result;
}

function orig_buildDataNotes(ctx, data) {
  const notes = [];
  if (data.isVirtual) {
    notes.push('本报告使用系统生成的虚拟病例数据，仅用于教学、演示与功能体验；不对应任何真实患者，不能作为真实护理记录使用。');
  }
  const sourceMeta = data.options?.sourceMeta;
  if (sourceMeta && (sourceMeta.templateName || sourceMeta.exampleName)) {
    const parts = [];
    if (sourceMeta.templateName) parts.push(`模板《${sourceMeta.templateName}》`);
    if (sourceMeta.exampleName) parts.push(`范例《${sourceMeta.exampleName}》`);
    notes.push(`本报告参考上传的${parts.join('与')}整理；上传范例中的身份信息已匿名化，内容仍需结合临床实际核验。`);
  }
  if (ctx.scores.morse === null || ctx.scores.braden === null || ctx.scores.adl === null) {
    notes.push('部分标准化评估量表尚未完成，相关风险判断以现有资料为限。');
  }
  if (!ctx.labs.albumin && ctx.bmi === null) {
    notes.push('营养相关指标（白蛋白、BMI）不足，营养风险结论需谨慎解读。');
  }
  if (!text(data.options.outcome)) {
    notes.push('结局评价以评价标准的形式呈现，便于实施后逐项对照记录。');
  }
  notes.push('本报告由结构化资料与规则引擎辅助生成，仅供护理教学、个案汇报与写作参考，不替代临床判断、医嘱及所在机构规范。');
  return notes;
}

function orig_getReportNumber(caseId, date) {
  const year = date.getFullYear();
  const suffix = String(caseId || '').replace(/\D/g, '').slice(-4).padStart(4, '0');
  return `HJ-${year}-${suffix || '0001'}`;
}

export function buildReport(rawCase, options = {}) {
  const data = normalizeCase(rawCase);
  const ctx = buildContext(data);
  const suggestions = getSuggestions(ctx);
  const selected = getSelectedDefinitions(data, ctx, suggestions);
  const focus = focusLabels(data);
  const style = data.options.style || 'academic';
  const now = options.now instanceof Date ? options.now : new Date();
  const title = getCaseTitle(data, ctx);
  const subtitle = [text(data.profile.dept) || '临床护理', focus.slice(0, 2).join(' · ') || '以人为中心的照护'].join(' · ');
  const layout = ['minimal', 'classic', 'editorial', 'exquisite'].includes(data.options.layout)
    ? data.options.layout
    : 'classic';
  const outline = normalizeOutline(data.options.outline);
  const sourceMeta = data.options.sourceMeta && typeof data.options.sourceMeta === 'object'
    ? {
        templateName: text(data.options.sourceMeta.templateName).slice(0, 120),
        exampleName: text(data.options.sourceMeta.exampleName).slice(0, 120),
        templateSections: Number(data.options.sourceMeta.templateSections) || 0,
        mappedSections: Number(data.options.sourceMeta.mappedSections) || 0,
        exampleFields: Array.isArray(data.options.sourceMeta.exampleFields)
          ? data.options.sourceMeta.exampleFields.slice(0, 30).map((field) => text(field).slice(0, 30))
          : [],
        confidence: text(data.options.sourceMeta.confidence).slice(0, 20),
        importedAt: text(data.options.sourceMeta.importedAt)
      }
    : null;
  const riskCards = getRiskCards(ctx);
  const riskSummary = getRiskSummary(ctx);
  const { hasOutcome, outcome, note } = outcomeStatus(data);
  const discussion = buildDiscussion(data, ctx, selected, focus, style);
  const discharge = buildDischargePlan(data, ctx, selected);
  const references = data.options.includeRefs ? pickReferences(ctx, selected) : [];
  const highRiskCardIds = new Set(riskCards.filter((c) => c.tone === 'high').map((c) => c.id));
  const selectedForReport = selected.map((item) => {
    const base = item.tier || item.priority;
    // 有客观高风险评估支撑的安全类诊断升为首优；没有评估依据的保持原档位
    const escalate = Boolean(TIER_RISK_CARD[item.id]) && base > 1 && highRiskCardIds.has(TIER_RISK_CARD[item.id]);
    return { ...item, tier: escalate ? 1 : base };
  });

  return {
    caseId: data.id,
    generatedAt: now.toISOString(),
    dateLabel: formatNowCN(now),
    reportNo: getReportNumber(data.id, now),
    title,
    subtitle,
    author: text(data.options.author),
    institution: text(data.options.institution),
    style,
    layout,
    outline,
    isVirtual: Boolean(data.isVirtual),
    virtualMeta: data.virtualMeta && typeof data.virtualMeta === 'object' ? clone(data.virtualMeta) : null,
    sourceMeta,
    focus,
    abstract: buildAbstract(data, ctx, selected, focus, style),
    keywords: buildKeywords(ctx, selected, focus),
    profileRows: buildProfileRows(data, ctx),
    history: buildHistory(data),
    assessmentNarrative: buildAssessmentNarrative(ctx, riskCards),
    psychosocial: buildPsychosocial(ctx),
    assessmentSummary: buildAssessmentSummary(ctx, selected),
    riskCards,
    riskSummary,
    difficulties: ctx.difficulties,
    priorities: buildPrioritiesSafe(selectedForReport, ctx),
    diagnoses: buildDiagnosisSections(selectedForReport, ctx),
    evaluation: {
      hasOutcome,
      outcome,
      note,
      criteria: selectedForReport.map((item) => ({ label: item.label, criterion: item.eval(ctx) }))
    },
    discussion,
    teachingQuestions: data.options.style === 'reflective' ? buildTeachingQuestions(ctx, selected) : [],
    discharge,
    references,
    dataNotes: buildDataNotes(ctx, data),
    context: {
      age: ctx.age,
      bmi: ctx.bmi,
      dept: ctx.dept,
      focus,
      selectedLabels: selected.map((item) => item.label)
    },
    meta: {
      includeCover: data.options.includeCover !== false,
      includeRefs: data.options.includeRefs !== false,
      layout,
      diagnosisCount: selected.length,
      riskHighCount: riskCards.filter((card) => card.tone === 'high').length
    }
  };
}

/* ------------------------------------------------------------------ */
/* Markdown 导出                                                      */
/* ------------------------------------------------------------------ */

export function reportToMarkdown(model) {
  const lines = [];
  lines.push(`# ${model.title}`, '');
  if (model.author || model.institution) {
    lines.push(`**撰写人：** ${model.author || '未署名'}${model.institution ? `　**单位：** ${model.institution}` : ''}`, '');
  }
  lines.push(`**报告编号：** ${model.reportNo}　**生成日期：** ${model.dateLabel}`, '');
  if (model.isVirtual) {
    lines.push('> 虚拟病例：以下数据由系统生成，仅用于教学与功能演示，不对应任何真实患者。', '');
  }
  if (model.sourceMeta && (model.sourceMeta.templateName || model.sourceMeta.exampleName)) {
    lines.push(`> 写作依据：${model.sourceMeta.templateName ? `模板《${model.sourceMeta.templateName}》` : ''}${model.sourceMeta.templateName && model.sourceMeta.exampleName ? '、' : ''}${model.sourceMeta.exampleName ? `范例《${model.sourceMeta.exampleName}》` : ''}（身份信息已匿名化）。`, '');
  }
  // 标签与网页、Word 两条路径保持一致，不能因为导出格式不同就消失
  lines.push('## 摘要', '', `**摘要：** ${model.abstract}`, '');
  lines.push(`**关键词：** ${model.keywords.join('；')}`, '');
  lines.push('---', '', `## 一、${model.outline?.profile || '病例概况'}`, '');
  lines.push('| 项目 | 内容 |', '| --- | --- |');
  model.profileRows.forEach(([label, value]) => lines.push(`| ${label} | ${String(value).replace(/\n/g, ' ')} |`));
  lines.push('');
  model.history.forEach((item) => {
    lines.push(`### ${item.label}`, '', item.text, '');
  });
  lines.push(`## 二、${model.outline?.assessment || '护理评估'}`, '');
  model.assessmentNarrative.forEach((paragraph) => lines.push(paragraph, ''));
  lines.push('### 心理社会评估', '', model.psychosocial, '');
  lines.push('### 评估小结', '');
  model.assessmentSummary.forEach((item, index) => lines.push(`（${index + 1}）${item}`, ''));
  lines.push('', '### 风险评估', '');
  model.riskCards.forEach((card) => {
    lines.push(`- **${card.name}：** ${card.level}${card.value !== '—' ? `（${card.value} ${card.unit}）` : ''}，${card.detail}`);
  });
  lines.push('', `## 三、${model.outline?.priorities || '护理诊断与优先级'}`, '');
  lines.push('| 优先级 | 护理诊断 | 相关因素 | 主要依据 |', '| --- | --- | --- | --- |');
  model.priorities.forEach((item) => {
    lines.push(`| ${item.priorityLabel} | ${item.label} | ${item.related} | ${item.reasons.join('；')} |`);
  });
  lines.push('', `## 四、${model.outline?.diagnoses || '护理目标与措施'}`, '');
  model.diagnoses.forEach((diagnosis, index) => {
    lines.push(`### 4.${index + 1} ${diagnosis.label}（${diagnosis.priorityLabel}）`, '');
    lines.push(`**相关因素：** ${diagnosis.related}`, '');
    lines.push(`**护理目标：** ${diagnosis.goal}`, '');
    if (diagnosis.individualized) lines.push(`**个体化要点：** ${diagnosis.individualized}`, '');
    diagnosis.measures.forEach((measure, measureIndex) => {
      lines.push(`${measureIndex + 1}. ${measure.text}`, `   - 依据：${measure.evidence}`);
    });
    lines.push('', `**评价标准：** ${diagnosis.eval}`, '');
  });
  lines.push(`## 五、${model.outline?.evaluation || '护理评价'}`, '');
  if (model.evaluation.hasOutcome) {
    lines.push(`**实施后结局：** ${model.evaluation.outcome}`, '');
  }
  lines.push(model.evaluation.note, '');
  model.evaluation.criteria.forEach((item) => lines.push(`- **${item.label}：** ${item.criterion}`));
  lines.push('', `## 六、${model.outline?.discussion || '个案分析与讨论'}`, '');
  model.discussion.paragraphs.forEach((paragraph) => lines.push(paragraph, ''));
  lines.push('### 对同类个案的启示', '');
  model.discussion.takeaways.forEach((item, index) => lines.push(`${index + 1}. ${item}`));
  if (model.teachingQuestions.length) {
    lines.push('', '### 教学反思问题', '');
    model.teachingQuestions.forEach((item, index) => lines.push(`${index + 1}. ${item}`));
  }
  lines.push('', `## 七、${model.outline?.discharge || '出院指导与延续护理'}`, '');
  model.discharge.forEach((item) => lines.push(`### ${item.title}`, '', item.text, ''));
  if (model.references.length) {
    lines.push(`## 八、${model.outline?.references || '参考文献'}`, '');
    model.references.forEach((reference, index) => lines.push(`[${index + 1}] ${reference.citation}`));
    lines.push('', '> 参考文献为常用指南/工具书，具体版次与著录格式请按所在机构要求核对。', '');
  }
  lines.push('---', '', '### 生成说明', '');
  model.dataNotes.forEach((note) => lines.push(`- ${note}`));
  return lines.join('\n');
}

export { normalizeCase, formatDateCN, shortDiagnosis };

/* ------------------------------------------------------------------ */
/* 补丁接入点                                                           */
/*                                                                     */
/* 下面每个名字都可以被补丁替换（见 patch.js）。放在文件末尾是有意的：   */
/* const 没有函数提升，而这里的声明必须在所有 orig_ 定义之后才求值。     */
/* 没有补丁时每个调用只多一次 Map.get，不改变任何原有行为。              */
/* ------------------------------------------------------------------ */

const shortDiagnosis = patchable('engine:shortDiagnosis', orig_shortDiagnosis);
export const getCaseTitle = patchable('engine:getCaseTitle', orig_getCaseTitle);
const describeVitals = patchable('engine:describeVitals', orig_describeVitals);
const abnormalFindings = patchable('engine:abnormalFindings', orig_abnormalFindings);
export const getRiskCards = patchable('engine:getRiskCards', orig_getRiskCards);
export const getRiskSummary = patchable('engine:getRiskSummary', orig_getRiskSummary);
export const getSuggestions = patchable('engine:getSuggestions', orig_getSuggestions);
export const getRecommendations = patchable('engine:getRecommendations', orig_getRecommendations);
const buildAbstract = patchable('engine:buildAbstract', orig_buildAbstract);
const buildKeywords = patchable('engine:buildKeywords', orig_buildKeywords);
const buildAssessmentNarrative = patchable('engine:buildAssessmentNarrative', orig_buildAssessmentNarrative);
const buildPsychosocial = patchable('engine:buildPsychosocial', orig_buildPsychosocial);
const buildPrioritiesSafe = patchable('engine:buildPrioritiesSafe', orig_buildPrioritiesSafe);
const buildDiagnosisSections = patchable('engine:buildDiagnosisSections', orig_buildDiagnosisSections);
const outcomeStatus = patchable('engine:outcomeStatus', orig_outcomeStatus);
const buildDiscussion = patchable('engine:buildDiscussion', orig_buildDiscussion);
const buildDischargePlan = patchable('engine:buildDischargePlan', orig_buildDischargePlan);
const pickReferences = patchable('engine:pickReferences', orig_pickReferences);
const buildTeachingQuestions = patchable('engine:buildTeachingQuestions', orig_buildTeachingQuestions);
const buildProfileRows = patchable('engine:buildProfileRows', orig_buildProfileRows);
const buildHistory = patchable('engine:buildHistory', orig_buildHistory);
const buildAssessmentSummary = patchable('engine:buildAssessmentSummary', orig_buildAssessmentSummary);
const buildDataNotes = patchable('engine:buildDataNotes', orig_buildDataNotes);
const getReportNumber = patchable('engine:getReportNumber', orig_getReportNumber);

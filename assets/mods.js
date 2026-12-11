/* 护见 · 扩展包（mod）运行时
 *
 * 目标是「能收能发、能回退」，同时在纯静态、无服务器的前提下**不执行他人的任意代码**：
 * 包文件只有声明式 JSON，加载时由本模块编译成引擎认识的函数。
 *
 * 一个包长这样：
 *   {
 *     "id": "xuehui-2024",
 *     "name": "某院护理知识包",
 *     "version": "1.0.0",
 *     "api": 1,
 *     "author": "…",
 *     "notes": "补充…",
 *     "diagnoses": [ …声明式诊断定义… ],
 *     "references": [ …参考文献… ],
 *     "measures": [ …额外措施… ]
 *   }
 *
 * 诊断定义里的条件用声明式写法，不写函数：
 *   "when": {
 *     "painMin": 4,            // 疼痛评分 ≥ 4
 *     "ageMin": 65,            // 年龄 ≥ 65
 *     "ageMax": 90,
 *     "surgery": true,         // 有手术
 *     "group": ["hip"],        // 命中病种分组
 *     "text": "跌倒|坠床",     // 病历文本命中（正则）
 *     "scoreMin": { "morse": 45 }  // 指定评分下限
 *   }
 */

import { state, mergeAutoFilled } from './core.js';
import { DIAGNOSIS_DEFS, REFERENCE_LIBRARY } from './data.js';

export const MOD_API = 1;
export const STORE_MODS = 'hujian-mods@1';
export const STORE_MOD_STATE = 'hujian-mod-state@1';

/* ------------------------------------------------------------------ */
/* 存储                                                                */
/* ------------------------------------------------------------------ */

/** 读取所有已导入的包 */
export function loadPacks() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE_MODS) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function savePacks(packs) {
  try {
    localStorage.setItem(STORE_MODS, JSON.stringify(packs));
    return true;
  } catch (e) {
    return false;
  }
}

/** 每个包的启用状态：{ [id]: true/false } */
export function loadModState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_MOD_STATE) || '{}');
    return s && typeof s === 'object' ? s : {};
  } catch (e) {
    return {};
  }
}

export function saveModState(modState) {
  try {
    localStorage.setItem(STORE_MOD_STATE, JSON.stringify(modState));
  } catch (e) { /* ignore */ }
}

/** 包当前是否启用（默认启用） */
export function isPackEnabled(id, modState = loadModState()) {
  return modState[id] !== false;
}

/* ------------------------------------------------------------------ */
/* 校验与编译                                                          */
/* ------------------------------------------------------------------ */

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isArray = Array.isArray;

/**
 * 校验一个包。返回 { ok, errors, pack }。
 * 校验失败一律拒绝导入，不做「部分导入」——宁可装不上，也不要半坏状态。
 */
export function validatePack(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['文件内容不是有效的 JSON 对象'], pack: null };
  }
  if (!isNonEmptyString(raw.id)) errors.push('缺少 id');
  if (!isNonEmptyString(raw.name)) errors.push('缺少 name');
  if (!isNonEmptyString(raw.version)) errors.push('缺少 version');

  const api = Number(raw.api);
  if (!Number.isInteger(api)) errors.push('缺少 api（接口版本）');
  else if (api !== MOD_API) errors.push(`api 版本不兼容：包是 ${api}，当前支持 ${MOD_API}`);

  [['diagnoses', '诊断定义'], ['references', '参考文献'], ['measures', '措施']].forEach(([key, label]) => {
    if (raw[key] != null && !isArray(raw[key])) errors.push(`${label}（${key}）必须是数组`);
  });

  // 逐条检查诊断定义必填字段
  if (isArray(raw.diagnoses)) {
    raw.diagnoses.forEach((d, i) => {
      if (!d || typeof d !== 'object') { errors.push(`第 ${i + 1} 条诊断不是对象`); return; }
      if (!isNonEmptyString(d.id)) errors.push(`第 ${i + 1} 条诊断缺少 id`);
      if (!isNonEmptyString(d.label)) errors.push(`第 ${i + 1} 条诊断缺少 label`);
      if (d.priority != null && ![1, 2, 3].includes(Number(d.priority))) {
        errors.push(`第 ${i + 1} 条诊断的 priority 只能是 1/2/3`);
      }
      if (d.measures != null && !isArray(d.measures)) {
        errors.push(`第 ${i + 1} 条诊断的 measures 必须是数组`);
      }
    });
  }

  if (errors.length) return { ok: false, errors, pack: null };

  const pack = {
    id: String(raw.id).trim(),
    name: String(raw.name).trim(),
    version: String(raw.version).trim(),
    api,
    author: String(raw.author || '').trim(),
    notes: String(raw.notes || '').trim(),
    importedAt: raw.importedAt || new Date().toISOString(),
    diagnoses: isArray(raw.diagnoses) ? raw.diagnoses : [],
    references: isArray(raw.references) ? raw.references : [],
    measures: isArray(raw.measures) ? raw.measures : []
  };
  return { ok: true, errors: [], pack };
}

/* ------------------------------------------------------------------ */
/* 声明式条件 → 判定函数                                                */
/* ------------------------------------------------------------------ */

function anyOfRegex(pattern) {
  try {
    return new RegExp(pattern);
  } catch (e) {
    return null;
  }
}

/**
 * 把 "when" 声明编译成 (ctx) => { score, reasons }。
 * 命中条件越多分越高；都没命中返回 0（不入选）。
 */
export function compileAssess(def) {
  const when = def.when || {};
  // 预编译正则，避免每次评估都重建
  const textRe = when.text ? anyOfRegex(when.text) : null;
  const groupList = isArray(when.group) ? when.group : (when.group ? [when.group] : []);
  const scoreRules = when.scoreMin && typeof when.scoreMin === 'object' ? when.scoreMin : {};

  return function assess(ctx) {
    const hits = [];
    let score = 0;

    if (when.painMin != null) {
      const pain = Number(ctx.vitals?.pain);
      if (Number.isFinite(pain) && pain >= Number(when.painMin)) {
        score = Math.max(score, 60 + Math.min(30, (pain - Number(when.painMin)) * 6));
        hits.push(`疼痛评分 ${pain} 分`);
      }
    }
    if (when.ageMin != null && Number(ctx.age) >= Number(when.ageMin)) {
      score = Math.max(score, 55);
      hits.push(`年龄 ${ctx.age} 岁`);
    }
    if (when.ageMax != null && Number(ctx.age) <= Number(when.ageMax)) {
      score = Math.max(score, 55);
      hits.push(`年龄 ${ctx.age} 岁`);
    }
    if (when.surgery === true && ctx.surgery) {
      score = Math.max(score, 60);
      hits.push(ctx.surgeryName || '存在手术');
    }
    if (when.surgery === false && !ctx.surgery) {
      score = Math.max(score, 50);
      hits.push('无手术');
    }
    if (groupList.length) {
      const matched = groupList.filter((g) => (ctx.groups || []).includes(g));
      if (matched.length) {
        score = Math.max(score, 65);
        hits.push(`病种：${matched.join('、')}`);
      }
    }
    Object.entries(scoreRules).forEach(([key, min]) => {
      const val = Number(ctx.scores?.[key]);
      if (Number.isFinite(val) && val >= Number(min)) {
        score = Math.max(score, 70);
        hits.push(`${key} ${val} 分`);
      }
    });
    if (textRe && textRe.test(ctx.allText || '')) {
      score = Math.max(score, 62);
      hits.push('病历记录相关表现');
    }

    return { score, reasons: hits.slice(0, 3) };
  };
}

/** 把包里的诊断定义编译成引擎能用的形状 */
export function compileDiagnosis(def, packId) {
  const id = `${packId}:${def.id}`;
  const text = (v, fallback = '') => {
    if (typeof v === 'string' && v.trim()) return v.trim();
    return fallback;
  };
  return {
    id,
    label: text(def.label, '（未命名）'),
    shortLabel: text(def.shortLabel, text(def.label).slice(0, 8)),
    domain: text(def.domain, '扩展'),
    priority: Number(def.priority) || 3,
    focus: isArray(def.focus) ? def.focus : [],
    assess: compileAssess(def),
    related: () => text(def.related, '与患者当前健康状态及疾病影响有关'),
    goal: () => text(def.goal, '患者相关健康问题得到改善。'),
    individualized: () => text(def.individualized, ''),
    measures: () => (isArray(def.measures) ? def.measures : []).map((m) => ({
      text: typeof m === 'string' ? m : String(m?.text || ''),
      evidence: typeof m === 'string' ? '' : String(m?.evidence || '')
    })).filter((m) => m.text),
    eval: () => text(def.eval, '患者相关健康问题得到改善。'),
    _fromPack: packId
  };
}

/* ------------------------------------------------------------------ */
/* 生效：把启用的包合并到知识库                                         */
/* ------------------------------------------------------------------ */

/**
 * 返回当前生效（已启用）的包列表。
 */
export function activePacks() {
  const modState = loadModState();
  return loadPacks().filter((p) => isPackEnabled(p.id, modState));
}

/**
 * 合并诊断定义：内置在前，扩展包在后。
 * 同 id 的扩展包定义会覆盖内置（允许修正），这是「接收他人改进」的主要方式。
 */
export function mergedDiagnosisDefs() {
  const packs = activePacks();
  if (!packs.length) return DIAGNOSIS_DEFS;

  const extra = [];
  const overrideMap = new Map();
  packs.forEach((pack) => {
    (pack.diagnoses || []).forEach((def) => {
      const compiled = compileDiagnosis(def, pack.id);
      // 包里写 override: true 表示替换同 label 的内置诊断
      if (def.override) {
        overrideMap.set(compiled.label, compiled);
      } else {
        extra.push(compiled);
      }
    });
  });

  const base = DIAGNOSIS_DEFS.map((d) => overrideMap.get(d.label) || d);
  const usedLabels = new Set(base.map((d) => d.label));
  const fresh = extra.filter((d) => !usedLabels.has(d.label));
  return [...base, ...fresh];
}

/** 合并参考文献 */
export function mergedReferences() {
  const packs = activePacks();
  if (!packs.length) return REFERENCE_LIBRARY;
  const extra = [];
  packs.forEach((pack) => {
    (pack.references || []).forEach((ref) => {
      if (ref && ref.citation) {
        extra.push({
          id: `${pack.id}:${ref.id || extra.length}`,
          tag: String(ref.tag || '扩展'),
          citation: String(ref.citation)
        });
      }
    });
  });
  return [...REFERENCE_LIBRARY, ...extra];
}

/* ------------------------------------------------------------------ */
/* 导入 / 导出 / 回退                                                   */
/* ------------------------------------------------------------------ */

/**
 * 导入一个包（已校验）。同 id 视为升级，覆盖旧版本。
 * @returns {{ ok: boolean, message: string }}
 */
export function importPack(raw) {
  const check = validatePack(raw);
  if (!check.ok) {
    return { ok: false, message: '导入失败：' + check.errors.join('；') };
  }
  const packs = loadPacks();
  const idx = packs.findIndex((p) => p.id === check.pack.id);
  const existed = idx >= 0;
  if (existed) packs[idx] = check.pack;
  else packs.unshift(check.pack);

  if (!savePacks(packs)) {
    return { ok: false, message: '导入失败：浏览器存储空间不足' };
  }
  // 新导入默认启用
  const modState = loadModState();
  if (modState[check.pack.id] === undefined) {
    modState[check.pack.id] = true;
    saveModState(modState);
  }
  return {
    ok: true,
    message: existed
      ? `已更新「${check.pack.name}」到 v${check.pack.version}`
      : `已导入「${check.pack.name}」`
  };
}

/** 卸载一个包（连同它的状态） */
export function removePack(id) {
  const packs = loadPacks().filter((p) => p.id !== id);
  savePacks(packs);
  const modState = loadModState();
  delete modState[id];
  saveModState(modState);
  return { ok: true, message: '已卸载' };
}

/** 启用 / 停用（停用即回退到内置，随时可再开） */
export function setPackEnabled(id, enabled) {
  const modState = loadModState();
  modState[id] = Boolean(enabled);
  saveModState(modState);
  return { ok: true };
}

/** 一键回到原版：停用所有扩展包 */
export function disableAllPacks() {
  const modState = loadModState();
  loadPacks().forEach((p) => { modState[p.id] = false; });
  saveModState(modState);
  return { ok: true, message: '已全部停用，回到内置知识库' };
}

/** 导出一个包为 JSON 文本（用于分享给别人） */
export function exportPackText(id) {
  const pack = loadPacks().find((p) => p.id === id);
  if (!pack) return null;
  return JSON.stringify(pack, null, 2);
}

/**
 * 导出一个「空白模板」，方便别人照着写。
 */
export function blankPackTemplate() {
  return JSON.stringify({
    id: 'my-pack-2026',
    name: '我的护理知识包',
    version: '1.0.0',
    api: MOD_API,
    author: '',
    notes: '说明这个包补充了什么',
    diagnoses: [
      {
        id: 'my-dx-1',
        label: '示例诊断名称',
        shortLabel: '短名',
        domain: '舒适',
        priority: 2,
        focus: ['pain'],
        when: {
          painMin: 4,
          ageMin: 65
        },
        related: '与……有关',
        goal: '患者……',
        individualized: '',
        measures: [
          { text: '措施正文', evidence: '依据' }
        ],
        eval: '评价标准'
      }
    ],
    references: [
      { id: 'ref-1', tag: '专科', citation: '作者. 文献题目[J]. 期刊, 年份, 卷(期): 页码.' }
    ]
  }, null, 2);
}

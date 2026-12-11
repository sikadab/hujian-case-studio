/* 护见 · 共享内核
 *
 * 这里只放「多个模块都要用、但谁都不该独占」的东西：
 *   · 全局状态 state
 *   · 存储 / 草稿读写
 *   · 延迟绑定的钩子（ui.render / ui.save）
 *
 * 为什么要有钩子：renderShell 被 29 个函数调用、saveDraft 被 17 个调用，
 * 如果各模块直接 import 界面模块，就会形成 core → view → mini → view 的循环依赖。
 * 改成「启动时把实现注册进来」，依赖方向永远是单向的：
 *     core  ←  history / view / actions  ←  mini.js
 */

import { emptyCase } from './data.js';
import { getCaseTitle } from './engine.js';
import { buildBlocks, countChars } from './blocks.js';
import { loadLlmConfig } from './llm.js';

/* ------------------------------------------------------------------ */
/* 存储键                                                              */
/* ------------------------------------------------------------------ */

export const STORE_DRAFT = 'hujian-mini-draft@1';
export const STORE_SETTINGS = 'hujian-mini-settings@1';
export const STORE_LIBRARY = 'hujian-library@1';

/* ------------------------------------------------------------------ */
/* 全局状态                                                             */
/* ------------------------------------------------------------------ */

export const state = {
  page: 'compose',        // compose | report | library | settings
  caseData: emptyCase(),
  report: null,
  draftMeta: null,        // { id, title, updatedAt }
  library: [],
  editing: false,         // 报告编辑态
  overrides: {},          // 内容改写：{ 'dx-0-goal': '新文本' }
  llm: loadLlmConfig(),   // 模型配置
  llmStatus: '',          // '' | 'loading' | 'ok' | 'error'
  llmError: '',
  lastUsage: '',
  useLlm: true,           // 识别时是否优先用模型
  useLlmGenerate: true,   // 生成时是否用模型
  blocks: [],             // 可编辑的章节块
  blockChars: 0,          // 篇幅字数
  progress: null,         // 生成进度
  require: { length: 'standard', detail: 'normal', focus: [], custom: '' },  // 生成要求
  revising: false,        // AI 正在修改
  reviseDraft: '',        // 输入中的修改要求
  history: [],            // 版本历史
  historyIndex: -1,       // 当前所在版本
  showVersions: false,    // 报告页是否展开版本历史
  outlineEditing: null,   // 侧栏正在改名的标题 id
  outlineEditingMode: false, // 侧栏是否展开增删改按钮
  genInfo: null,          // 本次生成方式：{ mode, model, reason, truncated }
  lastTruncated: false,   // 上一次生成是否被截断
  showOutline: typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(min-width: 1280px)').matches,
  format: {
    fontFamily: 'song',   // song | hei | kai
    fontSize: 12,         // 小四=12
    lineHeight: 1.5,
    firstLineIndent: true,
    showCover: false,
    showEnglish: false,
    showHeader: true,
    showPageNumber: true
  },
  busy: false,
  toast: null
};

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (v = '') => String(v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

export const delay = (ms) => new Promise((r) => setTimeout(r, ms));

export function toast(message, type = 'info') {
  state.toast = { message, type };
  const root = $('#toast-root');
  if (root) {
    root.innerHTML = `<div class="toast toast-${type}">${esc(message)}</div>`;
    root.classList.add('is-on');
  }
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    const r = $('#toast-root');
    if (r) { r.classList.remove('is-on'); r.innerHTML = ''; }
    state.toast = null;
  }, 2600);
}

export function setPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (cur[parts[i]] == null) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

export function hasContent(data) {
  const p = data?.profile || {};
  return Boolean(String(p.diagnosis || p.name || p.chiefComplaint || '').trim());
}

/** 密钥打码显示：只露头尾 */
export function maskKey(key = '') {
  const s = String(key);
  if (s.length <= 10) return s ? '••••' : '未填';
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

/**
 * 数一数有几个「只有标题、没有正文」的小节。
 *
 * 表格也算正文：像「2.1 一般资料」「3.1 风险评估」这两节本来就该是一张表，
 * 只认 p 会把它们误报成空小节，提示条一直挂在那儿还点不掉。
 */
export function countEmptySections(blocks = state.blocks || []) {
  let n = 0;
  blocks.forEach((b, i) => {
    if (b.type !== 'h2') return;
    let has = false;
    for (let j = i + 1; j < blocks.length; j += 1) {
      if (blocks[j].type === 'h1' || blocks[j].type === 'h2') break;
      const c = blocks[j];
      if (c.type === 'p' && String(c.text || '').trim()) { has = true; break; }
      if (c.type === 'table' && (c.rows || []).some((r) => (r || []).some((x) => String(x || '').trim()))) { has = true; break; }
      if (c.type === 'list' && (c.items || []).length) { has = true; break; }
    }
    if (!has) n += 1;
  });
  return n;
}

/**
 * 合并自动补全记录。
 *
 * 以前是「不管三七二十一全部追加」，每点一次识别/生成/补齐就把同一批项
 * 再记一遍，最后累积成上百条重复（界面上出现「已自动补全 136 项」）。
 * 现在按 path 去重：同一字段只保留最新一次的值，顺序沿用第一次出现的位置。
 */
export function mergeAutoFilled(existing, incoming) {
  const list = Array.isArray(existing) ? existing : [];
  const added = Array.isArray(incoming) ? incoming : [];

  // 注意：incoming 为空时也要走一遍，用于清理历史累积的重复记录
  const byPath = new Map();
  list.forEach((item, index) => {
    const key = item?.path || `__${index}`;
    byPath.set(key, item);
  });

  added.forEach((item) => {
    if (!item) return;
    // 没有 path 的（极少见）用 label+value 当键，避免误判为同一条
    const key = item.path || `${item.label}|${item.value}`;
    byPath.set(key, item);
  });

  return [...byPath.values()];
}


/* ------------------------------------------------------------------ */
/* 延迟绑定：由 mini.js 在启动时注册                                     */
/* ------------------------------------------------------------------ */

const ui = {
  render: () => {},        // renderShell
  save: () => {},          // saveDraft
  refreshLibrary: () => {}, // refreshLibrary
  bindCritical: () => {}   // 给关键按钮直接绑定事件（由 mini.js 提供）
};

export function bindUi(impl = {}) {
  if (typeof impl.render === 'function') ui.render = impl.render;
  if (typeof impl.save === 'function') ui.save = impl.save;
  if (typeof impl.refreshLibrary === 'function') ui.refreshLibrary = impl.refreshLibrary;
  if (typeof impl.bindCritical === 'function') ui.bindCritical = impl.bindCritical;
}

/** 重绘整个界面（各模块调这个，而不是直接 import 界面模块） */
export const renderShell = (...args) => ui.render(...args);
/** 保存草稿 */
export const saveDraft = (...args) => ui.save(...args);
export const refreshLibrary = (...args) => ui.refreshLibrary(...args);
/** 重绘后给关键按钮补绑事件（保险机制） */
export const bindCriticalButtonsHook = (...args) => ui.bindCritical(...args);

/* ------------------------------------------------------------------ */
/* 设置读写                                                             */
/* ------------------------------------------------------------------ */

export function saveSettings() {
  try { localStorage.setItem(STORE_SETTINGS, JSON.stringify(state.format)); } catch (e) { /* ignore */ }
}

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_SETTINGS) || 'null');
    if (s) state.format = { ...state.format, ...s };
  } catch (e) { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* 草稿读写（真正的实现，由 mini.js 通过 bindUi 挂上 refreshLibrary）      */
/* ------------------------------------------------------------------ */

export function saveDraftNow() {
  try {
    const payload = {
      data: state.caseData,
      overrides: state.overrides,
      format: state.format,
      history: state.history || [],
      historyIndex: state.historyIndex,
      blocks: state.blocks || [],
      meta: {
        id: state.draftMeta?.id || `case-${Date.now()}`,
        title: getCaseTitle(state.caseData),
        updatedAt: new Date().toISOString()
      }
    };
    state.draftMeta = payload.meta;
    localStorage.setItem(STORE_DRAFT, JSON.stringify(payload));
    refreshLibrary();
  } catch (e) { /* 存储失败不影响使用 */ }
}

export function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_DRAFT) || 'null');
    if (!saved?.data) return;
    state.caseData = { ...emptyCase(), ...saved.data };
    // 旧版本会把同一项重复记很多遍，读进来时先归一，界面才不会显示「已自动补全 136 项」
    if (Array.isArray(state.caseData.autoFilled) && state.caseData.autoFilled.length) {
      state.caseData.autoFilled = mergeAutoFilled(state.caseData.autoFilled, []);
    }
    state.overrides = saved.overrides || {};
    state.format = { ...state.format, ...(saved.format || {}) };
    const hist = Array.isArray(saved.history) ? saved.history : [];
    state.history = hist;
    const savedIndex = Number.isInteger(saved.historyIndex) ? saved.historyIndex : hist.length - 1;
    state.historyIndex = hist.length ? Math.min(Math.max(savedIndex, 0), hist.length - 1) : -1;
    state.draftMeta = saved.meta || null;
    // 草稿里存了章节块就一并恢复，否则重新生成时会丢历史
    if (Array.isArray(saved.blocks) && saved.blocks.length) {
      state.blocks = saved.blocks;
      state.blockChars = countChars(state.blocks);
    }
  } catch (e) { /* ignore */ }
}

export function refreshLibraryNow() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE_LIBRARY) || '[]');
    const id = state.draftMeta?.id;
    const next = list.filter((item) => item.id !== id);
    if (state.draftMeta && hasContent(state.caseData)) {
      next.unshift({
        id: state.draftMeta.id,
        title: state.draftMeta.title,
        diagnosis: state.caseData.profile.diagnosis || '',
        updatedAt: state.draftMeta.updatedAt,
        data: state.caseData,
        overrides: state.overrides,
        format: state.format
      });
    }
    const trimmed = next.slice(0, 30);
    localStorage.setItem(STORE_LIBRARY, JSON.stringify(trimmed));
    state.library = trimmed;
  } catch (e) { state.library = []; }
}

export { buildBlocks };

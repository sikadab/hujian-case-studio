/* 护见 · 版本历史
 *
 * 负责「撤回 / 还原 / 跳到任意版本」。
 * 只依赖 core（state、renderShell、saveDraft、toast），不依赖界面渲染模块；
 * 需要刷新侧栏/统计时通过 bindHistoryHooks 注册回调，避免循环依赖。
 */

import {
  state, esc, toast, renderShell, saveDraft
} from './core.js';
import { countChars } from './blocks.js';

const MAX_VERSIONS = 30;

/** 由 mini.js 注册：保存版本后需要顺带刷新侧栏与统计 */
const hooks = {
  refreshOutline: () => {},
  syncStats: () => {}
};

export function bindHistoryHooks(impl = {}) {
  if (typeof impl.refreshOutline === 'function') hooks.refreshOutline = impl.refreshOutline;
  if (typeof impl.syncStats === 'function') hooks.syncStats = impl.syncStats;
}

/**
 * 记录一个版本快照。
 * @param {string} label 这一步做了什么，显示在版本列表里
 * @param {string} kind 'generate' | 'ai' | 'manual' | 'edit'
 */
export function pushVersion(label, kind = 'manual') {
  if (!state.blocks?.length) return;
  if (!Array.isArray(state.history)) state.history = [];

  // 和历史里当前版本内容相同就不重复记录
  const cur = state.history[state.historyIndex];
  const snapshot = JSON.stringify(state.blocks);
  if (cur && cur.snapshot === snapshot) return;

  // 如果在历史中间又做了新操作，丢弃后面的分支
  if (state.historyIndex < state.history.length - 1) {
    state.history = state.history.slice(0, state.historyIndex + 1);
  }

  state.history.push({
    id: 'v' + Date.now().toString(36),
    label,
    kind,
    at: new Date().toISOString(),
    snapshot,
    chars: countChars(state.blocks),
    sections: state.blocks.filter((b) => b.type === 'h2').length
  });

  // 超出上限时丢弃最早的，但保留第 1 版（原始生成）
  if (state.history.length > MAX_VERSIONS) {
    state.history.splice(1, state.history.length - MAX_VERSIONS);
  }

  state.historyIndex = state.history.length - 1;
  saveDraft();
  syncVersionControls();
  hooks.refreshOutline();
  hooks.syncStats();
}

export function canUndo() {
  return Array.isArray(state.history) && state.historyIndex > 0;
}

/**
 * 只同步版本控件，不重绘正文。
 * 手改文字后如果整页重绘，正在编辑的焦点会丢；点块工具时还会把按钮换掉。
 */
export function syncVersionControls() {
  const undo = document.querySelector('[data-action="undo-version"]');
  if (undo) undo.disabled = !canUndo() || state.revising;
  const redo = document.querySelector('[data-action="redo-version"]');
  if (redo) redo.disabled = !canRedo() || state.revising;
  const position = document.querySelector('.ver-act.ver-more b');
  if (position) position.textContent = versionPosition();

  const select = document.getElementById('revise-version');
  if (select) {
    select.innerHTML = versionOptions();
    select.value = String(state.historyIndex);
  }

  const link = document.querySelector('.ai-revise-ver [data-action="toggle-versions"]');
  if (link) {
    link.textContent = state.showVersions ? '收起版本' : `版本历史（${(state.history || []).length}）`;
  }

  const hint = document.querySelector('.ai-revise-ver-hint');
  if (hint) hint.textContent = versionHintText();

  // 当前这版不再是 AI 修改时，撤掉「撤回这次 AI 修改」入口
  if (!canUndoLastAi()) {
    document.querySelector('.ai-revise-undo')?.remove();
  }
}

export function canRedo() {
  return Array.isArray(state.history) && state.historyIndex < state.history.length - 1;
}

/** 当前所在版本 / 总版本数，用于报告页的版本按钮 */
export function versionPosition() {
  const total = state.history?.length || 0;
  if (!total || state.historyIndex < 0) return '—';
  return `${state.historyIndex + 1}/${total}`;
}

/** AI 修改模块里的版本提示：只有一版时别讲分支替换，先讲会自动记版 */
export function versionHintText() {
  return (state.history || []).length > 1
    ? '切换版本会恢复那一版的内容；基于旧版继续修改时，后面的版本会被新结果替换。'
    : '每次 AI 修改、手改或单段改写都会自动记一版，可随时撤回。';
}

export function versionTime(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '--:--';
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
}

/** 版本列表的展示名 */
const KIND_LABEL = {
  generate: '生成',
  ai: 'AI 修改',
  manual: '手动编辑',
  edit: '文字编辑'
};

/** AI 修改模块里的版本下拉：选哪一版，就以哪一版作为底稿 */
export function versionOptions() {
  const hist = state.history || [];
  if (!hist.length) return '<option value="-1">还没有版本</option>';
  return hist.map((h, i) => {
    const current = i === state.historyIndex;
    const label = h.label || KIND_LABEL[h.kind] || '版本';
    return `<option value="${i}"${current ? ' selected' : ''}>v${i + 1} · ${esc(label)} · ${versionTime(h.at)}${current ? '（当前）' : ''}</option>`;
  }).join('');
}

/** 当前版本是不是一次 AI 修改（用于显示「撤回这次 AI 修改」） */
export function canUndoLastAi() {
  const cur = state.history?.[state.historyIndex];
  return Boolean(cur && cur.kind === 'ai' && canUndo());
}

/** 恢复到指定版本 */
export function restoreVersion(index) {
  if (state.revising) {
    syncVersionControls();
    toast('正在修改，等这次结果回来再切换版本', 'warn');
    return;
  }
  const h = state.history?.[index];
  if (!h) return;
  if (index === state.historyIndex) { toast('已经是这一版'); return; }
  let blocks;
  try {
    blocks = JSON.parse(h.snapshot);
  } catch (e) {
    syncVersionControls();
    toast('版本数据损坏，无法恢复', 'warn');
    return;
  }
  state.blocks = blocks;
  state.historyIndex = index;
  state.blockChars = countChars(state.blocks);
  saveDraft();
  renderShell();
  const label = h.label || KIND_LABEL[h.kind] || '版本';
  const newer = (state.history?.length || 0) - 1 - index;
  toast(newer > 0
    ? `已恢复到 v${index + 1}「${label}」；还有 ${newer} 个较新版本，点「还原」可回去`
    : `已恢复到 v${index + 1}「${label}」`);
}

export function undoVersion() {
  if (!canUndo()) { toast('没有更早的版本了'); return; }
  restoreVersion(state.historyIndex - 1);
}

export function redoVersion() {
  if (!canRedo()) { toast('没有更新的版本了'); return; }
  restoreVersion(state.historyIndex + 1);
}

export function toggleVersions() {
  state.showVersions = !state.showVersions;
  renderShell();
}

/**
 * 老草稿没有版本历史，或上次退出时留下没记录的内容：
 * 给当前内容补一个基线版本，否则第一次「撤回」会没有落脚点。
 */
export function ensureVersionBaseline() {
  if (!state.blocks?.length) return;
  const current = state.history?.[state.historyIndex];
  if (current?.snapshot) {
    try {
      if (JSON.stringify(state.blocks) !== current.snapshot) pushVersion('当前内容', 'manual');
    } catch (e) { /* 比较失败就不补，不影响使用 */ }
    return;
  }
  state.history = [];
  state.historyIndex = -1;
  pushVersion('当前内容', 'manual');
}

export function renderHistoryPanel() {
  const hist = state.history || [];
  if (!hist.length) return '';

  const items = hist.map((h, i) => {
    const active = i === state.historyIndex;
    const future = i > state.historyIndex;
    const chars = Number.isFinite(h.chars) ? h.chars : '—';
    const label = h.label || KIND_LABEL[h.kind] || '版本';
    return `
      <li class="ver-item${active ? ' is-active' : ''}${future ? ' is-future' : ''}">
        <button class="ver-btn" type="button" data-version="${i}" title="恢复到这版" aria-current="${active ? 'true' : 'false'}">
          <span class="ver-no">v${i + 1}</span>
          <span class="ver-main">
            <span class="ver-label">${esc(label)}${active ? '<em class="ver-now">当前</em>' : ''}</span>
            <span class="ver-meta">${KIND_LABEL[h.kind] || '版本'} · ${chars} 字 · ${versionTime(h.at)}${future ? ' · 较新' : ''}</span>
          </span>
          <span class="ver-go">${active ? '当前' : '恢复'}</span>
        </button>
      </li>
    `;
  }).reverse().join('');

  return `
    <section class="ver-panel" aria-label="版本历史">
      <div class="ver-head">
        <div>
          <strong>版本历史</strong>
          <span>共 ${hist.length} 个版本；点任一版恢复，恢复后还能再切回来</span>
        </div>
        <button class="ver-close" type="button" data-action="toggle-versions" title="收起版本历史">收起</button>
      </div>
      <ol class="ver-list">${items}</ol>
    </section>
  `;
}

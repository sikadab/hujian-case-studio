/* 护见 · 个案生产机 — 启动与事件绑定
 *
 * 这个文件只做两件事：
 *   1. 把各模块的实现注册到 core 的钩子上（打破循环依赖）
 *   2. 绑定全局事件，把点击/输入分发给对应模块
 *
 * 依赖方向（单向，不允许反向）：
 *     core  ←  report-history  ←  report-view / report-actions  ←  mini.js
 *
 * 改动时请注意职责边界：
 *   · 要改「怎么画」→ report-view.js
 *   · 要改「点了做什么」→ report-actions.js
 *   · 要改「撤回/还原」→ report-history.js
 *   · 要改共享状态或存储 → core.js
 */

import {
  state, $, setPath, toast, hasContent, bindUi,
  loadSettings, loadDraft, saveDraftNow, refreshLibraryNow,
  STORE_LIBRARY
} from './core.js';
import {
  bindHistoryHooks, ensureVersionBaseline, pushVersion,
  restoreVersion, undoVersion, redoVersion, toggleVersions
} from './report-history.js';
import {
  renderShell, refreshOutlinePanel, syncReportStats,
  outlineRename, outlineSaveRename, outlineCancelRename,
  outlineAdd, outlineDelete, jumpToOutline
} from './report-view.js';
import {
  saveLlmSettings, testLlmConnection, parse, enrich,
  loadExample, resetCase, generateFromScenario, generateRandom, generate,
  regenerate, regenDiagnosis, regenMeasure, exportDocx,
  aiFillEmpty, blockAction, aiReviseCase, undoRevise
} from './report-actions.js';
import {
  importPack, removePack, setPackEnabled, disableAllPacks,
  exportPackText, blankPackTemplate, isPackEnabled
} from './mods.js';
import { emptyCase } from './data.js';
import { listProviders, clearLlmConfig } from './llm.js';
import { updateBlock, countChars } from './blocks.js';
import {
  importPatch, acceptPatch, rejectPatch, removePatch, setPatchEnabled,
  disableAllPatches, reloadPatches, patchTemplate, loadPatches
} from './patch.js';

/* ------------------------------------------------------------------ */
/* 关键按钮的保险绑定                                                   */
/* ------------------------------------------------------------------ */

/** 把文本作为文件下载下来（扩展包导出 / 补丁模板下载共用） */
function downloadText(text, filename) {
  try {
    const isJson = /\.json$/i.test(filename);
    const blob = new Blob([text], {
      type: isJson ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
  } catch (e) {
    toast('下载失败：' + e.message, 'warn');
  }
}

/**
 * 保险：给关键按钮直接绑定事件，不依赖事件委托。
 * 这样即使委托因某种原因失效，核心功能仍可用。
 * 放在这里而不是渲染模块，是因为它同时需要界面和动作两边的函数。
 */
function bindCriticalButtons() {
  const bind = (sel, fn) => {
    const el = document.querySelector(sel);
    if (el && !el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        fn();
      });
    }
  };
  bind('[data-action="parse"]', parse);
  bind('[data-action="generate"]', generate);
  bind('[data-action="load-example"]', loadExample);
  bind('[data-action="enrich"]', enrich);
  bind('[data-action="export-docx"]', exportDocx);
  bind('[data-action="toggle-edit"]', () => {
    state.editing = !state.editing;
    renderShell();
  });
}

/* ------------------------------------------------------------------ */
/* 把实现注册到 core（必须在 init 之前）                                 */
/* ------------------------------------------------------------------ */

bindUi({
  render: renderShell,
  save: saveDraftNow,
  refreshLibrary: refreshLibraryNow,
  bindCritical: bindCriticalButtons
});

bindHistoryHooks({
  refreshOutline: refreshOutlinePanel,
  syncStats: syncReportStats
});

/* ------------------------------------------------------------------ */
/* 事件绑定                                                            */
/* ------------------------------------------------------------------ */

export function initEvents() {
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-page]');
    if (navBtn) {
      state.page = navBtn.dataset.page;
      state.editing = false;
      renderShell();
      return;
    }

    // 生成要求：单片选择
    const reqBtn = e.target.closest('[data-require]');
    if (reqBtn) {
      const key = reqBtn.dataset.require;
      const val = reqBtn.dataset.value;
      state.require = state.require || {};
      if (key === 'focus') {
        const arr = Array.isArray(state.require.focus) ? [...state.require.focus] : [];
        const i = arr.indexOf(val);
        if (i >= 0) arr.splice(i, 1); else arr.push(val);
        state.require.focus = arr;
      } else {
        state.require[key] = val;
      }
      saveDraftNow();
      renderShell();
      return;
    }

    // 快捷修改指令
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      state.reviseDraft = quick.dataset.quick;
      aiReviseCase(quick.dataset.quick);
      return;
    }

    const verBtn = e.target.closest('[data-version]');
    if (verBtn) {
      restoreVersion(Number(verBtn.dataset.version));
      return;
    }

    const outlineBtn = e.target.closest('[data-outline]');
    if (outlineBtn) {
      jumpToOutline(outlineBtn.dataset.outline);
      return;
    }

    // 侧栏结构编辑：改名 / 保存 / 取消 / 删除 / 加节 / 加子标题
    const outlineEdit = e.target.closest('[data-outline-edit]');
    if (outlineEdit) { outlineRename(outlineEdit.dataset.outlineEdit); return; }

    const outlineSave = e.target.closest('[data-outline-save]');
    if (outlineSave) { outlineSaveRename(outlineSave.dataset.outlineSave); return; }

    if (e.target.closest('[data-outline-cancel]')) { outlineCancelRename(); return; }

    const outlineDel = e.target.closest('[data-outline-del]');
    if (outlineDel) { outlineDelete(outlineDel.dataset.outlineDel); return; }

    const addChildBtn = e.target.closest('[data-outline-add]');
    if (addChildBtn) { outlineAdd(addChildBtn.dataset.outlineAdd, 'child'); return; }

    const addSameBtn = e.target.closest('[data-outline-addsame]');
    if (addSameBtn) { outlineAdd(addSameBtn.dataset.outlineAddsame, 'same'); return; }

    if (e.target.closest('[data-outline-mode]')) {
      state.outlineEditingMode = !state.outlineEditingMode;
      renderShell();
      return;
    }

    // 扩展包：导入 / 停用启用 / 导出 / 卸载 / 下载模板 / 全部停用
    if (e.target.closest('[data-mod-import]')) {
      const input = document.getElementById('mod-file');
      if (input) input.click();
      return;
    }

    const modToggle = e.target.closest('[data-mod-toggle]');
    if (modToggle) {
      const id = modToggle.dataset.modToggle;
      const cur = isPackEnabled(id);
      setPackEnabled(id, !cur);
      renderShell();
      toast(cur ? '已停用，回到内置知识库' : '已启用');
      return;
    }

    const modExport = e.target.closest('[data-mod-export]');
    if (modExport) {
      const text = exportPackText(modExport.dataset.modExport);
      if (text) downloadText(text, `${modExport.dataset.modExport}.json`);
      return;
    }

    const modRemove = e.target.closest('[data-mod-remove]');
    if (modRemove) {
      const id = modRemove.dataset.modRemove;
      if (confirm('卸载这个扩展包？其补充的诊断和文献会一并移除，可随时重新导入。')) {
        removePack(id);
        renderShell();
        toast('已卸载');
      }
      return;
    }

    if (e.target.closest('[data-mod-template]')) {
      downloadText(blankPackTemplate(), '扩展包模板.json');
      toast('模板已下载，照着改完再导入');
      return;
    }

    if (e.target.closest('[data-mod-disable-all]')) {
      disableAllPacks();
      renderShell();
      toast('已全部停用，回到内置知识库');
      return;
    }

    // 补丁：导入 / 接受 / 拒绝 / 停用启用 / 卸载 / 下载模板 / 全部停用
    if (e.target.closest('[data-patch-import]')) {
      const input = document.getElementById('patch-file');
      if (input) input.click();
      return;
    }

    if (e.target.closest('[data-patch-template]')) {
      downloadText(patchTemplate(), '补丁模板.txt');
      toast('模板已下载，照着改完再导入');
      return;
    }

    const patchAccept = e.target.closest('[data-patch-accept]');
    if (patchAccept) {
      // 二次确认的勾必须自己勾上；按钮在勾选前是禁用的，这里再挡一道
      const id = patchAccept.dataset.patchAccept;
      const ack = document.querySelector(`[data-patch-ack="${id}"]`);
      if (!ack || !ack.checked) {
        toast('请先勾选「我看过源码」再接受', 'warn');
        return;
      }
      const res = acceptPatch(id);
      if (!res.ok) { toast(res.error, 'warn'); return; }
      reloadPatches().then((r) => {
        renderShell();
        toast(r.failures.length
          ? `已启用，但有 ${r.failures.length} 处问题：${r.failures[0]}`
          : '补丁已启用', r.failures.length ? 'warn' : 'info');
      });
      return;
    }

    const patchReject = e.target.closest('[data-patch-reject]');
    if (patchReject) {
      const id = patchReject.dataset.patchReject;
      if (confirm('拒绝这份补丁？源码会被直接丢掉，不留痕迹。')) {
        rejectPatch(id);
        renderShell();
        toast('已拒绝，源码已丢弃');
      }
      return;
    }

    const patchToggle = e.target.closest('[data-patch-toggle]');
    if (patchToggle) {
      const id = patchToggle.dataset.patchToggle;
      const cur = (loadPatches().find((p) => p.id === id) || {}).enabled;
      const res = setPatchEnabled(id, !cur);
      if (!res.ok) { toast(res.error, 'warn'); return; }
      reloadPatches().then(() => {
        renderShell();
        toast(cur ? '已停用，回到原版实现' : '补丁已启用');
      });
      return;
    }

    const patchRemove = e.target.closest('[data-patch-remove]');
    if (patchRemove) {
      const id = patchRemove.dataset.patchRemove;
      if (confirm('卸载这个补丁？源码会一起删掉，可随时重新导入。')) {
        removePatch(id);
        reloadPatches().then(() => {
          renderShell();
          toast('已卸载');
        });
      }
      return;
    }

    if (e.target.closest('[data-patch-disable-all]')) {
      disableAllPatches();
      reloadPatches().then(() => {
        renderShell();
        toast('补丁已全部停用，回到原版实现');
      });
      return;
    }

    const blkBtn = e.target.closest('[data-blk]');
    if (blkBtn) {
      blockAction(blkBtn.dataset.blk, blkBtn.dataset.id);
      return;
    }

    const scenario = e.target.closest('[data-scenario]');
    if (scenario) { generateFromScenario(scenario.dataset.scenario); return; }

    const regenDx = e.target.closest('[data-regen-dx]');
    if (regenDx) { regenDiagnosis(Number(regenDx.dataset.regenDx)); return; }

    const regenM = e.target.closest('[data-regen-measure]');
    if (regenM) {
      const [i, j] = regenM.dataset.regenMeasure.split(':').map(Number);
      regenMeasure(i, j);
      return;
    }

    const loadBtn = e.target.closest('[data-load]');
    if (loadBtn) {
      const item = (state.library || []).find((x) => x.id === loadBtn.dataset.load);
      if (item) {
        state.caseData = { ...emptyCase(), ...item.data };
        state.overrides = item.overrides || {};
        state.format = { ...state.format, ...(item.format || {}) };
        state.draftMeta = { id: item.id, title: item.title, updatedAt: item.updatedAt };
        state.report = null;
        state.page = 'compose';
        saveDraftNow();
        renderShell();
        toast('已打开');
      }
      return;
    }

    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      try {
        const list = JSON.parse(localStorage.getItem(STORE_LIBRARY) || '[]')
          .filter((x) => x.id !== delBtn.dataset.del);
        localStorage.setItem(STORE_LIBRARY, JSON.stringify(list));
      } catch (err) { /* ignore */ }
      refreshLibraryNow();
      renderShell();
      return;
    }

    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'parse': parse(); break;
      case 'enrich': enrich(); break;
      case 'load-example': loadExample(); break;
      case 'reset-case': resetCase(); break;
      case 'gen-random': generateRandom(); break;
      case 'generate': generate(); break;
      case 'regenerate': regenerate(); break;
      case 'export-docx': exportDocx(); break;
      case 'pwa-install': {
        // 动态 import：安装能力是可选的，不能拖累主流程
        import('./pwa.js').then(async (m) => {
          const outcome = await m.promptInstall();
          if (outcome === 'accepted') toast('已安装，下次可以从桌面或开始菜单直接打开');
          else if (outcome === 'unavailable') toast(m.installHint(), 'warn');
        }).catch(() => {});
        break;
      }
      case 'toggle-detail':
        state.showDetail = !state.showDetail;
        renderShell();
        break;
      case 'ai-revise': {
        const input = document.getElementById('revise-input');
        const ask = input ? input.value.trim() : '';
        if (!ask) { toast('先写清楚要怎么改'); break; }
        aiReviseCase(ask);
        break;
      }
      case 'fill-empty':
        aiFillEmpty();
        break;
      case 'undo-version':
        undoVersion();
        break;
      case 'redo-version':
        redoVersion();
        break;
      case 'toggle-versions':
        toggleVersions();
        break;
      case 'toggle-outline':
        state.showOutline = !state.showOutline;
        renderShell();
        break;
      case 'undo-revise':
        undoRevise();
        break;
      case 'toggle-edit':
        state.editing = !state.editing;
        renderShell();
        break;
      case 'clear-library':
        if (confirm('清空所有个案？无法恢复。')) {
          localStorage.removeItem(STORE_LIBRARY);
          refreshLibraryNow();
          renderShell();
        }
        break;
      case 'llm-save':
        saveLlmSettings();
        break;
      case 'llm-test':
        testLlmConnection();
        break;
      case 'llm-clear':
        if (confirm('清除本机保存的 API Key？清除后识别会退回本地规则。')) {
          clearLlmConfig();
          state.llm = { provider: 'deepseek', apiKey: '', model: '', baseURL: '' };
          state.llmStatus = '';
          renderShell();
          toast('已清除');
        }
        break;
      default: break;
    }
  });

  document.addEventListener('input', (e) => {
    const ta = e.target.closest('#narrative');    if (ta) {
      state.caseData.narrative = ta.value;
      const counter = $('.block-foot span');
      if (counter) counter.textContent = `${ta.value.length} 字`;
      return;
    }
    const llmField = e.target.closest('[data-llm]');
    if (llmField) {
      state.llm = state.llm || {};
      state.llm[llmField.dataset.llm] = llmField.value;
      return;
    }
    const reqInput = e.target.closest('#require-input');
    if (reqInput) {
      state.require = state.require || {};
      state.require.custom = reqInput.value;
      return;
    }

    const reviseInput = e.target.closest('#revise-input');
    if (reviseInput) { state.reviseDraft = reviseInput.value; return; }

    const f = e.target.closest('[data-path]');
    if (f) {
      const path = f.dataset.path;
      const value = f.value;
      setPath(state.caseData, path, value);
      return;
    }
  });

  document.addEventListener('change', (e) => {
    // 二次确认的勾选：勾上才把「确认接受」按钮放开
    const ack = e.target.closest('[data-patch-ack]');
    if (ack) {
      const btn = document.querySelector(`[data-patch-accept="${ack.dataset.patchAck}"]`);
      if (btn) btn.disabled = !ack.checked;
      return;
    }

    // 补丁文件选择：读完即落盘为「待审阅」，绝不自动执行
    if (e.target.id === 'patch-file') {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > 200 * 1024) {
        toast('补丁文件太大了（超过 200 KB），拒绝导入', 'warn');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result);
        let raw;
        // 两种收法：包好的 JSON，或者直接一份 .js 源码（用文件名当补丁名）
        if (/\.js$/i.test(file.name) && !/^\s*\{/.test(text)) {
          raw = {
            api: 1,
            id: 'js-' + file.name.replace(/\.js$/i, '').replace(/[^\w-]+/g, '-').slice(0, 40),
            name: file.name.replace(/\.js$/i, '').slice(0, 60) || '导入的补丁',
            version: '1.0.0',
            notes: '直接以 .js 文件导入，没有附带说明',
            source: text
          };
        } else {
          try {
            raw = JSON.parse(text);
          } catch (err) {
            toast('导入失败：既不是合法的 JSON，也不是 .js 源码', 'warn');
            return;
          }
        }
        const result = importPatch(raw);
        renderShell();
        if (!result.ok) { toast(result.error || result.message, 'warn'); return; }
        toast('已导入，请往下看源码并确认后才会生效');
      };
      reader.onerror = () => toast('导入失败：读取文件出错', 'warn');
      reader.readAsText(file);
      return;
    }

    // 扩展包文件选择：读完即导入，校验不过就明确说原因
    if (e.target.id === 'mod-file') {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        let parsed;
        try {
          parsed = JSON.parse(String(reader.result));
        } catch (err) {
          toast('导入失败：不是有效的 JSON 文件', 'warn');
          return;
        }
        const result = importPack(parsed);
        renderShell();
        toast(result.message, result.ok ? 'info' : 'warn');
      };
      reader.onerror = () => toast('导入失败：读取文件出错', 'warn');
      reader.readAsText(file);
      return;
    }

    // AI 修改模块的版本选择：切换即恢复那一版，改完再记录新版本
    const verSel = e.target.closest('#revise-version');
    if (verSel) {
      const index = Number(verSel.value);
      if (Number.isInteger(index) && index >= 0) restoreVersion(index);
      return;
    }

    // 引擎开关必须在 change 里处理：click 时 select 的值还没变，会在重绘后弹回原选项
    const engineSel = e.target.closest('[data-engine]');
    if (engineSel && engineSel.tagName === 'SELECT') {
      const mode = engineSel.dataset.engine;
      if (mode === 'parse') state.useLlm = engineSel.value === 'ai';
      else state.useLlmGenerate = engineSel.value === 'ai';
      saveDraftNow();
      renderShell();
      return;
    }

    const llmSel = e.target.closest('[data-llm]');
    if (llmSel && llmSel.tagName === 'SELECT') {
      state.llm = state.llm || {};
      state.llm[llmSel.dataset.llm] = llmSel.value;
      // 切换服务商时，地址和模型跟着换默认值
      const preset = listProviders().find((p) => p.id === llmSel.value);
      if (preset) {
        state.llm.baseURL = preset.baseURL;
        state.llm.model = preset.model;
      }
      renderShell();
      return;
    }
    const sel = e.target.closest('[data-format]');
    if (sel) {
      const key = sel.dataset.format;
      let value;
      if (sel.type === 'checkbox') value = sel.checked;
      else if (key === 'fontSize' || key === 'lineHeight') value = Number(sel.value);
      else value = sel.value;
      state.format[key] = value;
      saveDraftNow();
      renderShell();
      return;
    }
  });

  document.addEventListener('blur', (e) => {
    const ed = e.target.closest('[data-edit]');
    if (!ed) return;
    const id = ed.dataset.edit;
    const text = ed.textContent.trim();
    const block = state.blocks?.find((b) => b.id === id);
    if (block) {
      // 没改字就不记版本，避免点一下按钮也占一版
      if (text === block.text) return;
      state.blocks = updateBlock(state.blocks, id, { text });
      state.blockChars = countChars(state.blocks);
      pushVersion(text ? '手动改字' : '手动清空一段', 'edit');
      return;
    }
    if (state.overrides[id] !== text) {
      state.overrides[id] = text;
      saveDraftNow();
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (state.page !== 'report') return;
    if (e.key === 'Escape' && state.showVersions) {
      state.showVersions = false;
      renderShell();
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    const key = e.key.toLowerCase();
    if (key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redoVersion(); else undoVersion();
    } else if (key === 'y') {
      e.preventDefault();
      redoVersion();
    }
  });

  // 侧栏改名：回车保存、Esc 取消
  document.addEventListener('keydown', (e) => {
    const input = e.target.closest?.('[data-outline-input]');
    if (!input) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      outlineSaveRename(input.dataset.outlineInput);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      outlineCancelRename();
    }
  });

  document.addEventListener('paste', (e) => {
    const ta = e.target.closest('#narrative');
    if (!ta) return;
    setTimeout(() => {
      state.caseData.narrative = ta.value;
      saveDraftNow();
    }, 10);
  });
}

/* ------------------------------------------------------------------ */

function init() {
  loadSettings();
  loadDraft();
  ensureVersionBaseline();
  refreshLibraryNow();
  initEvents();
  renderShell();
  // 安装提示要尽早挂上 beforeinstallprompt，装不上也不影响使用
  import('./pwa.js').then((m) => m.initPwa()).catch(() => {});
  // 补丁要异步装配（动态 import），装完再刷一次设置页，
  // 让「运行时报错」这类状态能显示出来；没装补丁时这一步什么都不做。
  reloadPatches().then((r) => {
    if (r.loaded.length || r.failures.length) renderShell();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

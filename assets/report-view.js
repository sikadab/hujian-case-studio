/* 护见 · 界面渲染
 *
 * 只负责「把 state 画成 HTML」，以及侧栏的结构编辑动作。
 * 依赖方向：core（状态与工具） → report-history（版本） → 本模块 → mini.js
 * 不反向依赖任何动作模块。
 */

import {
  state, $, esc, getPath, toast, maskKey, countEmptySections, mergeAutoFilled,
  saveDraft, bindCriticalButtonsHook
} from './core.js';
import {
  canUndo, canRedo, canUndoLastAi, versionPosition, versionHintText,
  versionOptions, renderHistoryPanel, pushVersion
} from './report-history.js';
import { emptyCase } from './data.js';
import { getCompleteness, getCaseTitle, buildContext } from './engine.js';
import { describeGaps } from './autofill.js';
import { VIRTUAL_SCENARIOS } from './virtual.js';
import { updateBlock, removeBlock, renumber, countChars, blockRange } from './blocks.js';
import { listProviders, isConfigured } from './llm.js';
import { loadPacks, loadModState, isPackEnabled } from './mods.js';
import { loadPatches, registeredNames, scanSource, patchErrors, patchOwners } from './patch.js';
import { isStandalone, installHint } from './pwa.js';
import { renderJourneyPage } from './journey-view.js';

/* 左侧导航项 */
const NAV = [
  { id: 'compose', label: '新建个案', icon: '✎' },
  { id: 'report', label: '当前报告', icon: '▤' },
  { id: 'library', label: '我的个案', icon: '▣' },
  { id: 'journey', label: '项目历程', icon: '◈' },
  { id: 'settings', label: '设置', icon: '⚙' }
];

/* AI 修改模块的快捷指令（界面数据，归这里） */
const QUICK_EDITS = [
  { label: '写得更详细', prompt: '在保持结构不变的前提下，把护理措施部分写得更详细具体，补充操作要点、频次、观察指标和注意事项。' },
  { label: '精简篇幅', prompt: '把整体篇幅压缩约三分之一，保留关键内容，去掉重复和修饰性表述。' },
  { label: '语气更专业', prompt: '把全文改写为更严谨的专业护理文书语气，避免口语化和空泛表述。' },
  { label: '更贴合本例', prompt: '结合本例的具体诊断、年龄、共病和护理难点，替换掉过于通用、放之四海皆准的表述，使内容更贴合这个患者。' },
  { label: '补充评价标准', prompt: '为每一节护理措施补充可测量的评价标准，写清观察指标和时间点。' },
  { label: '降低雷同', prompt: '换一种表述方式重写全文，意思和结构不变，但措辞和句式要明显区别于常见模板，避免与他人个案雷同。' }
];

export function renderShell() {
  const root = $('#app');
  root.innerHTML = `
    <div class="shell">
      <aside class="side">
        <div class="side-brand">
          <span class="side-mark">护</span>
          <div>
            <strong>护见</strong>
            <small>个案生产机</small>
          </div>
        </div>
        <nav class="side-nav">
          ${NAV.map((item) => `
            <button class="side-item${state.page === item.id ? ' is-active' : ''}"
                    type="button" data-page="${item.id}">
              <span class="side-icon">${item.icon}</span>
              <span>${item.label}</span>
              ${item.id === 'report' && !state.report ? '<em class="side-badge">未生成</em>' : ''}
            </button>
          `).join('')}
        </nav>
        <div class="side-foot">
          <button class="side-new" type="button" data-action="reset-case">＋ 清空，重做一份</button>
          <small>资料只保存在本机浏览器</small>
        </div>
      </aside>

      <main class="main" id="main">
        ${renderPage()}
      </main>
    </div>
  `;
  bindCriticalButtonsHook();
}

/**
 * 保险：给关键按钮直接绑定事件，不依赖事件委托。
 * 这样即使委托因某种原因失效，核心功能仍可用。
 */
export function renderPage() {
  switch (state.page) {
    case 'report': return renderReportPage();
    case 'library': return renderLibraryPage();
    case 'journey': return renderJourneyPage();
    case 'settings': return renderSettingsPage();
    default: return renderComposePage();
  }
}

/* ------------------------------------------------------------------ */
/* 页面 1：新建个案                                                     */
/* ------------------------------------------------------------------ */

export function renderComposePage() {
  const data = state.caseData;
  const p = data.profile;
  const a = data.assessment;
  const comp = getCompleteness(data);
  const gaps = describeGaps(data);
  // 兜底去重：即使某处旧逻辑写进了重复记录，界面也只显示每一项一次
  const filled = mergeAutoFilled(Array.isArray(data.autoFilled) ? data.autoFilled : [], []);
  const hasInput = Boolean(String(data.narrative || '').trim())
    || Boolean(String(p.diagnosis || '').trim());
  const title = getCaseTitle(data, buildContext(data));

  return `
    <div class="page">
      <header class="page-head">
        <div>
          <h1>新建个案</h1>
          <p>写一段话，或者直接选病种生成。缺的资料由工具补齐。</p>
        </div>
        <div class="page-head-meta">资料完整度 <strong>${comp.percent}%</strong></div>
      </header>

      <section class="block">
        <label class="block-label" for="narrative">① 病例资料</label>
        <textarea id="narrative" class="narrative" rows="9"
          placeholder="把患者情况连续写下来，例如：&#10;患者王秀兰（化名），女，78岁，退休教师，因跌倒后左髋部疼痛4小时入院。左侧股骨颈骨折，行人工股骨头置换术，现术后第3天。T 36.7℃，P 80次/分，BP 140/82mmHg，Morse 60分，Braden 16分，Barthel 45分。白蛋白32g/L。独居，担心出院后无人照顾。">${esc(data.narrative || '')}</textarea>
        <div class="block-foot">
          <span>${(data.narrative || '').length} 字</span>
          <div class="block-actions">
            <button class="btn btn-ghost" type="button" data-action="load-example">填入示例</button>
            <button class="btn btn-ghost" type="button" data-action="reset-case">清空</button>
            <button class="btn btn-primary" type="button" data-action="parse">识别并整理</button>
          </div>
        </div>
      </section>

      <section class="block">
        <label class="block-label">② 没有真实病例？选个病种直接生成</label>
        <div class="scenario-row">
          ${VIRTUAL_SCENARIOS.map((s) => `
            <button class="chip" type="button" data-scenario="${esc(s.id)}">${esc(s.label || s.id)}</button>
          `).join('')}
        </div>
        <div class="block-foot">
          <span>生成的是完整的虚构病例，含生命体征、评分、检验，仅供教学与写作练习。</span>
          <button class="btn btn-ghost" type="button" data-action="gen-random">随机生成一份</button>
        </div>
      </section>

      ${filled.length ? `
        <div class="notice notice-auto">
          <strong>已自动补全 ${filled.length} 项</strong>
          <span>${filled.map((f) => `${esc(f.label)}「${esc(f.value)}」`).join('、')}</span>
        </div>
      ` : ''}

      ${gaps.length ? `
        <div class="notice notice-gap">
          <strong>以下资料还没有</strong>
          <span>${gaps.map(esc).join('、')}</span>
          <button class="btn btn-ghost btn-sm" type="button" data-action="enrich">用工具补齐</button>
        </div>
      ` : ''}

      <section class="block block-detail">
        <button class="detail-toggle" type="button" data-action="toggle-detail">
          ${state.showDetail ? '▾' : '▸'} ③ 逐项核对与修改（可选）
        </button>
        ${state.showDetail ? renderDetailFields() : ''}
      </section>

      ${renderExtendedInfo()}

      <section class="block block-mode">
        <label class="mode-row">
          <span>识别病例</span>
          <select data-engine="parse">
            <option value="ai"${state.useLlm ? ' selected' : ''}>用 AI 识别（更准，需 API Key）</option>
            <option value="rule"${!state.useLlm ? ' selected' : ''}>用本地规则（不联网）</option>
          </select>
        </label>
        <label class="mode-row">
          <span>生成内容</span>
          <select data-engine="generate">
            <option value="ai"${state.useLlmGenerate ? ' selected' : ''}>用 AI 生成（内容更多样）</option>
            <option value="template"${!state.useLlmGenerate ? ' selected' : ''}>用内置模板（稳定、可复现）</option>
          </select>
        </label>
        <p class="mode-hint">${isConfigured(state.llm) ? '已配置 API Key' : '还没有 API Key，AI 选项会退回规则模式'}</p>
        ${state.useLlmGenerate && isConfigured(state.llm) && state.llmStatus !== 'ok'
          ? '<p class="mode-hint mode-hint-warn">还没验证过连接。建议先到「设置」点「测试连接」，确认 API Key 可用再生成，避免生成到一半失败降级。</p>'
          : ''}
      </section>

      <section class="block block-require">
        <div class="block-label">③ 生成要求（可选，但能明显影响结果）</div>

        <div class="req-group">
          <span class="req-title">篇幅</span>
          <div class="req-chips">
            ${[['brief', '精简'], ['standard', '标准'], ['detailed', '详细'], ['thorough', '详尽']]
              .map(([v, l]) => `<button class="chip${(state.require?.length || 'standard') === v ? ' is-on' : ''}" type="button" data-require="length" data-value="${v}">${l}</button>`).join('')}
          </div>
        </div>

        <div class="req-group">
          <span class="req-title">小标题详细度</span>
          <div class="req-chips">
            ${[['simple', '只分大章'], ['normal', '按系统分节＋子标题'], ['fine', '细分到子项']]
              .map(([v, l]) => `<button class="chip${(state.require?.detail || 'normal') === v ? ' is-on' : ''}" type="button" data-require="detail" data-value="${v}">${l}</button>`).join('')}
          </div>
        </div>
        <p class="req-note">${state.require?.detail === 'simple'
          ? '当前只分大章，护理措施下不再细分。'
          : '默认规则：每个系统护理标题（如「呼吸系统护理」）下再分 2–4 个子标题，子标题下再写正文。'}</p>

        <div class="req-group">
          <span class="req-title">着重写</span>
          <div class="req-chips">
            ${[['讨论', '讨论与体会'], ['措施', '护理措施'], ['评估', '评估与风险'], ['诊断', '护理诊断依据'],
               ['并发症', '并发症预警'], ['心理', '心理护理'], ['健康教育', '健康教育'], ['循证', '循证依据']]
              .map(([v, l]) => `<button class="chip${(state.require?.focus || []).includes(v) ? ' is-on' : ''}" type="button" data-require="focus" data-value="${v}">${l}</button>`).join('')}
          </div>
        </div>

        <label class="req-custom">
          <span>补充要求（用自己的话写，会直接交给模型）</span>
          <textarea id="require-input" rows="2" placeholder="例如：突出 VTE 与出血风险的平衡；讨论部分要写出反思，不要只罗列；结合患者担心拖累子女这一点写心理护理">${esc(state.require?.custom || '')}</textarea>
        </label>
      </section>

      <div id="progress-box" class="progress-box" hidden></div>

      <section class="block block-go">
        <div class="go-info">
          <strong>${esc(title)}</strong>
          <span>${comp.percent}% 完整度${gaps.length ? `　·　${gaps.length} 项待补` : ''}</span>
        </div>
        <button class="btn btn-go" type="button" data-action="generate"
          ${hasInput ? '' : 'disabled'}>生成个案分析 →</button>
      </section>
    </div>
  `;
}

export function renderExtendedInfo() {
  const ext = state.caseData.extended;
  if (!ext) return '';
  const scores = Object.entries(ext.extraScores || {});
  const mon = ext.monitor || {};
  const doc = ext.nursingDoc || {};
  const customs = ext.customFields || [];

  const hasAny = scores.length || (mon.lines || []).length || (mon.special || []).length
    || (doc.records || []).length || (doc.handover || []).length || customs.length;
  if (!hasAny) return '';

  const chip = (label, value) =>
    '<span class="ext-chip"><b>' + esc(label) + '</b>' + esc(value) + '</span>';

  const scoreHtml = scores.length
    ? '<div class="ext-sec"><h4>量表评分</h4><div class="ext-chips">'
      + scores.map((kv) => chip(kv[0], kv[1])).join('')
      + '</div></div>'
    : '';

  const monitorHtml = (mon.lines || []).length || (mon.special || []).length || mon.respiratory
    ? '<div class="ext-sec"><h4>监护与管路</h4><div class="ext-chips">'
      + (mon.respiratory ? chip('呼吸支持', mon.respiratory) : '')
      + (mon.fio2 ? chip('FiO2', mon.fio2) : '')
      + (mon.peep ? chip('PEEP', mon.peep) : '')
      + (mon.lines || []).map((l) => chip('管路', l)).join('')
      + (mon.special || []).map((l) => chip('特殊治疗', l)).join('')
      + '</div></div>'
    : '';

  const docList = [...(doc.records || []), ...(doc.handover || [])].slice(0, 6);
  const docHtml = docList.length
    ? '<div class="ext-sec"><h4>护理文书要点</h4><ul>'
      + docList.map((x) => '<li>' + esc(x) + '</li>').join('')
      + '</ul></div>'
    : '';

  const customHtml = customs.length
    ? '<div class="ext-sec"><h4>自定义字段</h4><div class="ext-chips">'
      + customs.map((c) => chip(c.name, c.value)).join('')
      + '</div></div>'
    : '';

  return '<div class="block ext-block">'
    + '<div class="block-label">识别到的扩展资料</div>'
    + '<div class="ext-grid">' + scoreHtml + monitorHtml + docHtml + customHtml + '</div>'
    + '</div>';
}

export function renderDetailFields() {
  const p = state.caseData.profile;
  const a = state.caseData.assessment;
  const field = (path, label, opts = {}) => {
    const value = getPath(state.caseData, path) ?? '';
    const tag = opts.textarea ? 'textarea' : 'input';
    const attrs = opts.textarea ? `rows="${opts.rows || 3}"` : '';
    return `
      <label class="f2 ${opts.wide ? 'is-wide' : ''}">
        <span>${esc(label)}</span>
        ${tag === 'textarea'
          ? `<textarea ${attrs} data-path="${path}" placeholder="${esc(opts.ph || '')}">${esc(value)}</textarea>`
          : `<input type="text" data-path="${path}" value="${esc(value)}" placeholder="${esc(opts.ph || '')}" />`}
      </label>
    `;
  };

  return `
    <div class="detail-grid">
      ${field('profile.name', '姓名/化名', { ph: '王秀兰（化名）' })}
      ${field('profile.age', '年龄', { ph: '78' })}
      ${field('profile.gender', '性别', { ph: '女' })}
      ${field('profile.dept', '科室', { ph: '骨科' })}
      ${field('profile.nursingLevel', '护理级别', { ph: '一级护理' })}
      ${field('profile.admissionDate', '入院日期', { ph: '2026-11-18' })}
      ${field('profile.diagnosis', '主要诊断', { ph: '左侧股骨颈骨折', wide: true })}
      ${field('profile.surgery', '手术/特殊治疗', { ph: '人工股骨头置换术', wide: true })}
      ${field('profile.chiefComplaint', '主诉', { textarea: true, ph: '跌倒后左髋部疼痛4小时' })}
      ${field('profile.currentHistory', '现病史', { textarea: true, rows: 4 })}
      ${field('profile.pastHistory', '既往史', { textarea: true, rows: 3 })}
      ${field('profile.meds', '目前用药', { textarea: true, rows: 2 })}
      ${field('profile.allergy', '过敏史', { ph: '无' })}
      ${field('assessment.vitals.temp', '体温 ℃', { ph: '36.7' })}
      ${field('assessment.vitals.pulse', '脉搏 次/分', { ph: '80' })}
      ${field('assessment.vitals.resp', '呼吸 次/分', { ph: '18' })}
      ${field('assessment.vitals.bp', '血压 mmHg', { ph: '140/82' })}
      ${field('assessment.vitals.spo2', 'SpO₂ %', { ph: '97' })}
      ${field('assessment.vitals.pain', '疼痛 NRS', { ph: '4' })}
      ${field('assessment.scores.morse', 'Morse 跌倒', { ph: '60' })}
      ${field('assessment.scores.braden', 'Braden 压疮', { ph: '16' })}
      ${field('assessment.scores.adl', 'Barthel 自理', { ph: '45' })}
      ${field('assessment.labs.albumin', '白蛋白 g/L', { ph: '32' })}
      ${field('assessment.labs.hemoglobin', '血红蛋白 g/L', { ph: '105' })}
      ${field('assessment.labs.glucose', '空腹血糖', { ph: '7.2' })}
      ${field('assessment.psycho.concerns', '患者最关心的事', { textarea: true, rows: 2, wide: true, ph: '怕给女儿添麻烦' })}
      ${field('assessment.difficulties', '护理难点', { textarea: true, rows: 2, wide: true, ph: '高龄合并糖尿病，早期活动与跌倒风险并存' })}
      ${field('options.outcome', '实施后结局（可留空）', { textarea: true, rows: 2, wide: true })}
      ${field('options.author', '撰写人', { ph: '你的名字' })}
      ${field('options.institution', '单位', { ph: '科室/医院' })}
    </div>
  `;
}

/* ------------------------------------------------------------------ */
/* 页面 2：报告                                                        */
/* ------------------------------------------------------------------ */

export function renderReportPage() {
  if (!state.report) {
    return `
      <div class="page">
        <header class="page-head"><div><h1>当前报告</h1><p>还没有生成。</p></div></header>
        <div class="empty">先去「新建个案」写一段病例，再点生成。</div>
      </div>
    `;
  }
  const model = state.report;
  const f = state.format;
  const outline = state.showOutline ? renderOutlinePanel() : '';

  return `
    <div class="report-layout${outline ? ' is-outline-open' : ''}">
      <div class="page report-page">
        <header class="page-head page-head-report">
          <div>
            <h1>${esc(model.title)}</h1>
            <p>${state.editing ? '编辑模式：直接改字；每段右侧可展开、精简、重写或删除。' : '预览。点「编辑内容」可增删小节、调整篇幅。'}
               <span class="doc-stats">当前 ${state.blockChars || 0} 字 · ${(state.blocks || []).filter((b) => b.type === 'h2').length} 个小节</span></p>
          </div>
          <div class="report-actions">
            <button class="btn ${state.editing ? 'btn-primary' : 'btn-ghost'}" type="button" data-action="toggle-edit">
              ${state.editing ? '完成编辑' : '编辑内容'}
            </button>
            <button class="btn btn-ghost" type="button" data-action="toggle-outline" aria-expanded="${state.showOutline}">
              ${state.showOutline ? '收起架构' : '文章架构'}
            </button>
            <div class="ver-group" role="group" aria-label="版本操作">
              <button class="ver-act" type="button" data-action="undo-version" ${canUndo() && !state.revising ? '' : 'disabled'}
                title="回到上一版（Ctrl+Z）">↶ 撤回</button>
              <button class="ver-act" type="button" data-action="redo-version" ${canRedo() && !state.revising ? '' : 'disabled'}
                title="回到下一版（Ctrl+Shift+Z）">↷ 还原</button>
              <button class="ver-act ver-more${state.showVersions ? ' is-on' : ''}" type="button"
                data-action="toggle-versions" aria-expanded="${state.showVersions}"
                title="查看版本历史，点任一版恢复">版本 <b>${versionPosition()}</b></button>
            </div>
            <button class="btn btn-ghost" type="button" data-action="regenerate">整体重新生成</button>
            <button class="btn btn-go" type="button" data-action="export-docx">下载 Word</button>
          </div>
        </header>

      ${renderGenInfoNotice()}

      ${countEmptySections() ? `<div class="notice notice-gap"><strong>有 ${countEmptySections()} 个小节只有标题、没有正文</strong><span>可以手动补写，或让 AI 一次补齐。</span><button class="btn btn-ghost btn-sm" type="button" data-action="fill-empty">让 AI 补齐</button></div>` : ""}

      <section class="ai-revise">
        <div class="ai-revise-head">
          <strong>让 AI 改这份个案</strong>
          <span>用一句话说清要求，整份重写；改完可撤回，也能切回旧版</span>
        </div>
        <div class="ai-revise-quick">
          ${QUICK_EDITS.map((q) => `<button class="chip" type="button" data-quick="${esc(q.prompt)}">${esc(q.label)}</button>`).join("")}
        </div>
        <div class="ai-revise-input">
          <textarea id="revise-input" rows="2" placeholder="例如：把 2.9 心理护理写详细些，结合患者担心拖累子女这一点；或者：删掉营养那节，改为管路护理">${esc(state.reviseDraft || "")}</textarea>
          <button class="btn btn-primary" type="button" data-action="ai-revise" ${state.revising ? "disabled" : ""}>
            ${state.revising ? "修改中…" : "按这个要求改"}
          </button>
        </div>
        <div class="ai-revise-ver">
          <label class="ai-revise-ver-label" for="revise-version">修改底稿</label>
          <select id="revise-version" aria-label="选择用于 AI 修改的版本" ${state.revising ? 'disabled' : ''}>${versionOptions()}</select>
          <button class="text-link" type="button" data-action="toggle-versions">${state.showVersions ? '收起版本' : `版本历史（${(state.history || []).length}）`}</button>
          ${canUndoLastAi() ? `<button class="text-link ai-revise-undo" type="button" data-action="undo-revise">撤回这次 AI 修改</button>` : ''}
        </div>
        <p class="ai-revise-ver-hint">${versionHintText()}</p>
        ${state.llmStatus === "error" ? `<div class="notice notice-gap"><strong>修改失败</strong><span>${esc(state.llmError)}</span></div>` : ""}
      </section>

      ${state.showVersions ? renderHistoryPanel() : ''}

      <div class="formatbar">
        <label>字体
          <select data-format="fontFamily">
            <option value="song"${f.fontFamily === 'song' ? ' selected' : ''}>宋体（论文）</option>
            <option value="hei"${f.fontFamily === 'hei' ? ' selected' : ''}>黑体</option>
            <option value="kai"${f.fontFamily === 'kai' ? ' selected' : ''}>楷体</option>
          </select>
        </label>
        <label>字号
          <select data-format="fontSize">
            <option value="10.5"${f.fontSize == 10.5 ? ' selected' : ''}>五号 10.5</option>
            <option value="12"${f.fontSize == 12 ? ' selected' : ''}>小四 12</option>
            <option value="14"${f.fontSize == 14 ? ' selected' : ''}>四号 14</option>
          </select>
        </label>
        <label>行距
          <select data-format="lineHeight">
            <option value="1.25"${f.lineHeight == 1.25 ? ' selected' : ''}>1.25</option>
            <option value="1.5"${f.lineHeight == 1.5 ? ' selected' : ''}>1.5</option>
            <option value="2"${f.lineHeight == 2 ? ' selected' : ''}>2.0</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" data-format="firstLineIndent"${f.firstLineIndent ? ' checked' : ''}/><span class="check-box" aria-hidden="true"></span> 首行缩进</label>
        <label class="check"><input type="checkbox" data-format="showCover"${f.showCover ? ' checked' : ''}/><span class="check-box" aria-hidden="true"></span> 要封面</label>
        <label class="check"><input type="checkbox" data-format="showHeader"${f.showHeader ? ' checked' : ''}/><span class="check-box" aria-hidden="true"></span> 页眉</label>
        <label class="check"><input type="checkbox" data-format="showPageNumber"${f.showPageNumber ? ' checked' : ''}/><span class="check-box" aria-hidden="true"></span> 页码</label>
      </div>

      <article class="doc" style="--doc-font:${fontStack(f.fontFamily)};--doc-size:${f.fontSize}pt;--doc-line:${f.lineHeight}">
        ${renderDocBody(model)}
      </article>
      </div>
      ${outline ? '<button class="outline-backdrop" type="button" data-action="toggle-outline" aria-label="关闭文章架构"></button>' : ''}
      ${outline}
    </div>
  `;
}

export function fontStack(id) {
  // 字体名一律用单引号：这段字符串要塞进 style="..." 的双引号里，
  // 用双引号会在第一个字体名处把属性截断，后面的 --doc-size/--doc-line 全丢。
  if (id === 'hei') return "'Microsoft YaHei','PingFang SC',sans-serif";
  if (id === 'kai') return "'KaiTi','Kaiti SC',serif";
  return "'SimSun','Songti SC',serif";
}

/* ------------------------------------------------------------------ */
/* 文章架构侧栏                                                         */
/* ------------------------------------------------------------------ */

/**
 * 报告页顶部的「这次是怎么生成的」提示。
 * AI 失败会悄悄降级成模板，不标出来，用户会以为看的是 AI 内容。
 */
export function renderGenInfoNotice() {
  const info = state.genInfo;
  if (!info) return '';
  if (info.mode === 'ai') {
    const bits = [`模型 ${esc(info.model || '已配置')}`, '内容由模型生成'];
    if (info.truncated) bits.push('输出曾被截断，末尾可能有缺失');
    return `<div class="notice notice-auto notice-gen"><strong>本次由 AI 生成</strong><span>${bits.join('　·　')}</span></div>`;
  }
  if (info.mode === 'fallback') {
    return `<div class="notice notice-gap notice-gen"><strong>AI 生成失败，已改用内置模板</strong><span>${esc(info.reason || '')}　·　这份报告是规则模板生成的，不含模型内容</span></div>`;
  }
  return `<div class="notice notice-gap notice-gen"><strong>本次用内置模板生成</strong><span>${esc(info.reason || '未配置模型')}　·　要换 AI 生成，请在「新建个案」把「生成内容」改成「用 AI 生成」</span></div>`;
}

export const formatCount = (n) => Number(n || 0).toLocaleString('zh-CN');

/**
 * 目录数据：h1 / h2 / h3 都计入父级，所以章、节的字数是含下级的全文；
 * 统计口径与报告页的「当前 x 字」一致（正文、摘要、表格、参考文献）。
 */
export function buildOutline(blocks = []) {
  const items = [];
  const stack = [];
  blocks.forEach((block) => {
    const level = block.type === 'h1' ? 1 : block.type === 'h2' ? 2 : block.type === 'h3' ? 3 : 0;
    if (level) {
      const item = { id: block.id, level, text: block.text, chars: 0 };
      stack.length = level - 1;
      stack.push(item);
      items.push(item);
      return;
    }
    const chars = countChars([block]);
    if (!chars) return;
    stack.forEach((item) => { item.chars += chars; });
  });
  return items;
}

export function renderOutlinePanel() {
  const blocks = state.blocks || [];
  const items = buildOutline(blocks);
  if (!items.length) return '';

  const total = countChars(blocks);
  const chapters = items.filter((item) => item.level === 1).length;
  const sections = items.filter((item) => item.level === 2).length;
  const editingId = state.outlineEditing;

  const rows = items.map((item) => {
    const isEditing = editingId === item.id;
    // 子标题只能挂在 h1/h2 下；章（h1）本身也能加同级
    const canAddChild = item.level < 3;
    const childLabel = item.level === 1 ? '加节' : item.level === 2 ? '加子标题' : '';
    return `
    <li class="outline-item${isEditing ? ' is-editing' : ''}" data-level="${item.level}" data-id="${item.id}">
      ${isEditing ? `
        <div class="outline-edit">
          <input class="outline-input" type="text" value="${esc(item.text.replace(/^\d+(?:\.\d+)*\.?\s*/, ''))}"
            data-outline-input="${item.id}" aria-label="标题文字" />
          <button class="outline-mini is-ok" type="button" data-outline-save="${item.id}" title="保存">保存</button>
          <button class="outline-mini" type="button" data-outline-cancel="1" title="取消">取消</button>
        </div>
      ` : `
        <button class="outline-link" type="button" data-outline="${item.id}"
          title="${esc(item.text)} · ${formatCount(item.chars)} 字">
          <span class="outline-text">${esc(item.text)}</span>
          <span class="outline-count">${formatCount(item.chars)}</span>
        </button>
        <div class="outline-tools">
          <button class="outline-mini" type="button" data-outline-edit="${item.id}" title="改名">改名</button>
          ${canAddChild ? `<button class="outline-mini" type="button" data-outline-add="${item.id}" title="${childLabel}">${childLabel}</button>` : ''}
          ${item.level === 1 ? `<button class="outline-mini" type="button" data-outline-addsame="${item.id}" title="在后面加一章">加章</button>` : ''}
          <button class="outline-mini is-danger" type="button" data-outline-del="${item.id}" title="删除这一节">删</button>
        </div>
      `}
    </li>
  `;
  }).join('');

  return `
    <aside class="outline-panel${state.outlineEditingMode ? ' is-editing' : ''}" aria-label="文章架构">
      <div class="outline-head">
        <div>
          <strong>文章架构</strong>
          <span>${formatCount(total)} 字 · ${chapters} 章 · ${sections} 节</span>
        </div>
        <div class="outline-head-actions">
          <button class="outline-mode${state.outlineEditingMode ? ' is-on' : ''}" type="button"
            data-outline-mode="1" title="显示可增删改的按钮" aria-pressed="${state.outlineEditingMode}">
            ${state.outlineEditingMode ? '完成' : '编辑结构'}
          </button>
          <button class="outline-close" type="button" data-action="toggle-outline" title="收起文章架构" aria-label="收起文章架构">×</button>
        </div>
      </div>
      <div class="outline-cols"><span>章节</span><span>字数</span></div>
      <ol class="outline-list">${rows}</ol>
    </aside>
  `;
}

/**
 * 侧栏的结构编辑：改名 / 删除 / 加同级 / 加子级。
 * 改动都走 pushVersion，可以撤回；改完立刻重绘，正文和目录同步。
 */
export function outlineRename(id) {
  const block = (state.blocks || []).find((b) => b.id === id);
  if (!block) return;
  state.outlineEditing = id;
  renderShell();
  // 聚焦并全选，直接打字就能替换
  const input = document.querySelector(`[data-outline-input="${id}"]`);
  if (input) {
    input.focus();
    input.select();
  }
}

export function outlineSaveRename(id) {
  const input = document.querySelector(`[data-outline-input="${id}"]`);
  if (!input) { state.outlineEditing = null; renderShell(); return; }
  const next = String(input.value || '').trim();
  const block = (state.blocks || []).find((b) => b.id === id);
  if (!block) { state.outlineEditing = null; renderShell(); return; }
  if (!next) { toast('标题不能为空'); input.focus(); return; }

  // 只换标题文字，编号交给 renumber 重排
  const stripped = String(block.text || '').replace(/^\d+(?:\.\d+)*\.?\s*/, '');
  if (next === stripped) {
    state.outlineEditing = null;
    renderShell();
    return;
  }
  state.blocks = renumber(updateBlock(state.blocks, id, { text: next, source: 'manual' }));
  state.blockChars = countChars(state.blocks);
  state.outlineEditing = null;
  pushVersion('改标题', 'manual');
  renderShell();
  toast('标题已更新');
}

export function outlineCancelRename() {
  state.outlineEditing = null;
  renderShell();
}

/** 解析某个标题在正文中的插入位置 */
export function outlineInsertPoint(id, mode) {
  const blocks = state.blocks || [];
  const idx = blocks.findIndex((b) => b.id === id);
  if (idx < 0) return null;
  const head = blocks[idx];
  const range = blockRange(blocks, id);

  if (mode === 'same') {
    // 加同级：插在这一节最后一个块之后
    return { at: range ? range.end : idx + 1, type: head.type };
  }
  // 加子级：插在标题紧后面，成为它的第一个子节
  return { at: idx + 1, type: head.type === 'h1' ? 'h2' : 'h3' };
}

export function outlineAdd(id, mode) {
  const point = outlineInsertPoint(id, mode);
  if (!point) return;
  const head = (state.blocks || []).find((b) => b.id === id);
  const isChild = mode !== 'same';

  if (point.type === 'h1') {
    // 新增章：给它一个可写的空节，避免只有一个光标题
    const chapterTitle = '新增章节';
    const sectionTitle = '新增小节';
    const fresh = [
      { id: 'new' + Date.now() + 'a', type: 'h1', text: chapterTitle, source: 'manual', movable: true },
      { id: 'new' + Date.now() + 'b', type: 'h2', text: sectionTitle, source: 'manual', movable: true },
      { id: 'new' + Date.now() + 'c', type: 'p', text: '（在此填写本节内容）', source: 'manual', parentH2: true }
    ];
    state.blocks = renumber([
      ...state.blocks.slice(0, point.at),
      ...fresh,
      ...state.blocks.slice(point.at)
    ]);
    state.blockChars = countChars(state.blocks);
    pushVersion('加一章', 'manual');
    renderShell();
    // 直接进入改名，省一步
    outlineRename(fresh[0].id);
    toast('已新增，输入标题即可');
    return;
  }

  const isH2 = point.type === 'h2';
  const title = isH2 ? '新增小节' : '新增子标题';
  const fresh = [
    { id: 'new' + Date.now() + 'h', type: point.type, text: title, source: 'manual', movable: isH2, parentH2: !isH2 },
    { id: 'new' + Date.now() + 'p', type: 'p', text: '（在此填写本节内容）', source: 'manual', parentH2: true }
  ];
  state.blocks = renumber([
    ...state.blocks.slice(0, point.at),
    ...fresh,
    ...state.blocks.slice(point.at)
  ]);
  state.blockChars = countChars(state.blocks);
  pushVersion(isChild ? '加子标题' : '加同级小节', 'manual');
  renderShell();
  outlineRename(fresh[0].id);
  toast(isChild ? '已加子标题，输入名称即可' : '已加小节，输入名称即可');
}

export function outlineDelete(id) {
  const block = (state.blocks || []).find((b) => b.id === id);
  if (!block) return;
  const range = blockRange(state.blocks, id);
  const count = range ? range.end - range.start : 1;
  const label = String(block.text || '').replace(/^\d+(?:\.\d+)*\.?\s*/, '');
  if (!confirm(`删除「${label}」${count > 1 ? `及其下面 ${count - 1} 段内容` : ''}？可以用「撤回」恢复。`)) return;

  state.blocks = renumber(removeBlock(state.blocks, id));
  state.blockChars = countChars(state.blocks);
  pushVersion('删除小节', 'manual');
  renderShell();
  toast('已删除，可用「撤回」恢复');
}

/** 点目录跳到正文对应标题，并短暂高亮 */
export function jumpToOutline(id) {
  const target = [...document.querySelectorAll('[data-block]')]
    .find((el) => el.dataset.block === id);
  if (!target) return;

  const reduce = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 1279px)').matches;

  // 小屏上目录是抽屉：选中后先收起，再滚到对应标题
  if (narrow && state.showOutline) {
    state.showOutline = false;
    renderShell();
    const fresh = [...document.querySelectorAll('[data-block]')]
      .find((el) => el.dataset.block === id);
    if (fresh) {
      fresh.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      fresh.classList.add('is-outline-target');
      setTimeout(() => fresh.classList.remove('is-outline-target'), 1600);
    }
    return;
  }

  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  target.classList.add('is-outline-target');
  setTimeout(() => target.classList.remove('is-outline-target'), 1600);

  document.querySelectorAll('.outline-link.is-active').forEach((el) => {
    el.classList.remove('is-active');
    el.removeAttribute('aria-current');
  });
  const button = [...document.querySelectorAll('[data-outline]')]
    .find((el) => el.dataset.outline === id);
  if (button) {
    button.classList.add('is-active');
    button.setAttribute('aria-current', 'true');
  }
}

/**
 * 手改正文后只刷新目录里的文字和字数，不重绘正文。
 * 重绘会打断编辑焦点，也会在点目录时把刚点中的按钮换掉。
 */
export function refreshOutlinePanel() {
  const panel = document.querySelector('.outline-panel');
  if (!panel) return;
  const items = buildOutline(state.blocks || []);
  const byId = new Map(items.map((item) => [item.id, item]));

  panel.querySelectorAll('[data-outline]').forEach((button) => {
    const item = byId.get(button.dataset.outline);
    if (!item) return;
    const text = button.querySelector('.outline-text');
    if (text) text.textContent = item.text;
    const count = button.querySelector('.outline-count');
    if (count) count.textContent = formatCount(item.chars);
    button.title = `${item.text} · ${formatCount(item.chars)} 字`;
  });

  const meta = panel.querySelector('.outline-head span');
  if (meta) {
    const total = countChars(state.blocks || []);
    const chapters = items.filter((item) => item.level === 1).length;
    const sections = items.filter((item) => item.level === 2).length;
    meta.textContent = `${formatCount(total)} 字 · ${chapters} 章 · ${sections} 节`;
  }
}

/** 手改后同步页头的当前字数，不重绘正文 */
export function syncReportStats() {
  const stats = document.querySelector('.doc-stats');
  if (!stats) return;
  const sections = (state.blocks || []).filter((b) => b.type === 'h2').length;
  stats.textContent = `当前 ${state.blockChars || 0} 字 · ${sections} 个小节`;
}

export function renderDocBody(model) {
  const f = state.format;
  const ind = f.firstLineIndent ? 'text-indent:2em;' : '';
  const blocks = state.blocks || [];

  // 编辑态下让文本可改，非编辑态只是普通文本
  const editAttr = (b) => (state.editing
    ? `contenteditable="true" data-edit="${b.id}"`
    : `data-edit="${b.id}"`);

  const row = (b) => {
    switch (b.type) {
      case 'title':
        return `<h1 class="doc-title" data-block="${b.id}">${esc(b.text)}</h1>`;
      case 'byline':
        return `<p class="doc-byline" data-block="${b.id}">${esc(b.text)}</p>`;
      case 'abstract':
        // 摘要无论是不是结构式（【目的】【方法】…），开头都要有标签，
        // 否则读者第一眼看到的是一段没有名称的正文
        return `<p class="doc-abstract" style="${ind}" data-block="${b.id}"><b>摘要：</b><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></p>`;
      case 'keywords':
        return `<p class="doc-keywords" data-block="${b.id}"><b>关键词：</b><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></p>`;
      case 'h1':
        return `<h2 class="doc-h1" data-block="${b.id}"><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></h2>`;
      case 'h2':
        return `<h3 class="doc-h2" data-block="${b.id}"><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></h3>`;
      case 'h3':
        return `<h4 class="doc-h3" data-block="${b.id}"><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></h4>`;
      case 'p':
        return `<p class="doc-p" style="${ind}" data-block="${b.id}"><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></p>`;
      case 'ref':
        return `<p class="doc-ref" data-block="${b.id}"><span class="blk-text" ${editAttr(b)}>${esc(b.text)}</span></p>`;
      case 'table':
        return `
          ${b.caption ? `<p class="doc-caption" data-block="${b.id}">${esc(b.caption)}</p>` : ''}
          <table class="doc-table doc-table-${(b.head || []).length}">
            <thead><tr>${(b.head || []).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>${(b.rows || []).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
          ${b.note ? `<p class="doc-note">${esc(b.note)}</p>` : ''}`;
      default:
        return '';
    }
  };

  // 编辑态：每个块带一组操作按钮
  const withTools = (b) => {
    const html = row(b);
    if (!state.editing || b.type === 'title') return html;
    const isHead = b.type === 'h1' || b.type === 'h2' || b.type === 'h3';
    const isPara = b.type === 'p' || b.type === 'h2';
    return `<div class="blk" data-wrap="${b.id}">
      ${html}
      <div class="blk-tools">
        ${isPara ? `<button class="blk-btn" type="button" data-blk="expand" data-id="${b.id}" title="展开写详细">展开</button>` : ''}
        ${isPara ? `<button class="blk-btn" type="button" data-blk="condense" data-id="${b.id}" title="精简">精简</button>` : ''}
        ${isPara ? `<button class="blk-btn" type="button" data-blk="rewrite" data-id="${b.id}" title="整段重写">重写</button>` : ''}
        ${isHead ? `<button class="blk-btn" type="button" data-blk="up" data-id="${b.id}" title="上移">↑</button>
                   <button class="blk-btn" type="button" data-blk="down" data-id="${b.id}" title="下移">↓</button>` : ''}
        ${b.type === 'h2' ? `<button class="blk-btn" type="button" data-blk="addh2" data-id="${b.id}" title="在后面加一节">＋节</button>` : ''}
        <button class="blk-btn blk-del" type="button" data-blk="del" data-id="${b.id}" title="删除">删除</button>
      </div>
    </div>`;
  };

  return blocks.map(withTools).join('\n');
}

export function buildGeneralLine(model) {
  const p = state.caseData.profile;
  const bits = [];
  if (p.name) bits.push(`患者${p.name}`);
  if (p.gender) bits.push(p.gender + '性');
  if (p.age) bits.push(`${p.age}岁`);
  if (p.occupation) bits.push(p.occupation);
  if (p.education) bits.push(`${p.education}学历`);
  if (p.admissionDate) bits.push(`${p.admissionDate}入院`);
  if (p.dept) bits.push(`收入${p.dept}`);
  let line = bits.join('，') + '。';
  if (p.chiefComplaint) line += `因“${p.chiefComplaint}”。`;
  if (p.pastHistory) line += `既往：${p.pastHistory}。`;
  return line;
}


/* ------------------------------------------------------------------ */
/* 页面 3：个案库                                                      */
/* ------------------------------------------------------------------ */

export function renderLibraryPage() {
  const list = state.library || [];
  return `
    <div class="page">
      <header class="page-head">
        <div><h1>我的个案</h1><p>存在这台电脑的浏览器里，最多保留 30 份。</p></div>
        <button class="btn btn-ghost" type="button" data-action="clear-library">全部清空</button>
      </header>
      ${list.length ? `
        <div class="lib-list">
          ${list.map((item) => `
            <div class="lib-row">
              <div>
                <strong>${esc(item.title)}</strong>
                <span>${esc(item.diagnosis || '未填诊断')}　·　${new Date(item.updatedAt).toLocaleString('zh-CN')}</span>
              </div>
              <div class="lib-actions">
                <button class="btn btn-ghost btn-sm" type="button" data-load="${esc(item.id)}">打开</button>
                <button class="btn btn-ghost btn-sm" type="button" data-del="${esc(item.id)}">删除</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : '<div class="empty">还没有保存过个案。生成一份报告后会自动存进来。</div>'}
    </div>
  `;
}

/* ------------------------------------------------------------------ */
/* 页面 4：格式设置                                                    */
/* ------------------------------------------------------------------ */

export function renderSettingsPage() {
  const f = state.format;
  const llm = state.llm || {};
  const providers = listProviders();
  const configured = isConfigured(llm);
  const current = providers.find((p) => p.id === llm.provider) || providers[0];

  return `
    <div class="page">
      <header class="page-head">
        <div><h1>设置</h1><p>模型用来识别病例，格式用来排版 Word。</p></div>
      </header>

      <section class="block">
        <div class="block-label">① 模型识别（可选，但强烈建议）</div>
        <div class="llm-state ${configured ? 'is-on' : 'is-off'}">
          ${configured
            ? `已连接：<strong>${esc(current.label)}</strong> · ${esc(llm.model || current.model)} · 密钥 ${esc(maskKey(llm.apiKey))}`
            : '还没有配置 API Key。没有 Key 时会退回本地规则识别，准确度较低（例如分不清「否认高血压」和真有高血压）。'}
        </div>

        <div class="detail-grid" style="padding-top:14px">
          <label class="f2">
            <span>服务商</span>
            <select data-llm="provider">
              ${providers.map((p) => `<option value="${p.id}"${llm.provider === p.id ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
          </label>
          <label class="f2">
            <span>模型名</span>
            <input type="text" data-llm="model" value="${esc(llm.model || '')}" placeholder="${esc(current.model)}" />
          </label>
          <label class="f2 is-wide">
            <span>API Key（只保存在这台电脑的浏览器里）</span>
            <input type="password" data-llm="apiKey" value="${esc(llm.apiKey || '')}" placeholder="${esc(current.keyHint)}" autocomplete="off" />
          </label>
          <label class="f2 is-wide">
            <span>接口地址（一般不用改）</span>
            <input type="text" data-llm="baseURL" value="${esc(llm.baseURL || '')}" placeholder="${esc(current.baseURL)}" />
          </label>
        </div>

        <div class="block-foot">
          <span class="llm-warn">⚠ 粘贴的病例会发送到你选择的服务商。请不要在公共电脑上保存密钥。</span>
          <div class="block-actions">
            <button class="btn btn-ghost" type="button" data-action="llm-test">测试连接</button>
            <button class="btn btn-primary" type="button" data-action="llm-save">保存</button>
            ${configured ? '<button class="btn btn-ghost" type="button" data-action="llm-clear">清除密钥</button>' : ''}
          </div>
        </div>
        ${state.llmStatus === 'error' ? `<div class="notice notice-gap" style="margin-top:12px"><strong>连接失败</strong><span>${esc(state.llmError)}</span></div>` : ''}
        ${state.llmStatus === 'ok' ? `<div class="notice notice-auto" style="margin-top:12px"><strong>连接正常</strong><span>${esc(state.lastUsage || '可以开始识别病例')}</span></div>` : ''}
      </section>

      <section class="block">
        <div class="block-label">② 报告格式</div>
        <div class="setting-row">
          <label>正文字体</label>
          <select data-format="fontFamily">
            <option value="song"${f.fontFamily === 'song' ? ' selected' : ''}>宋体（论文规范）</option>
            <option value="hei"${f.fontFamily === 'hei' ? ' selected' : ''}>黑体</option>
            <option value="kai"${f.fontFamily === 'kai' ? ' selected' : ''}>楷体</option>
          </select>
        </div>
        <div class="setting-row">
          <label>正文字号</label>
          <select data-format="fontSize">
            <option value="10.5"${f.fontSize == 10.5 ? ' selected' : ''}>五号（10.5）</option>
            <option value="12"${f.fontSize == 12 ? ' selected' : ''}>小四（12）</option>
            <option value="14"${f.fontSize == 14 ? ' selected' : ''}>四号（14）</option>
          </select>
        </div>
        <div class="setting-row">
          <label>行距</label>
          <select data-format="lineHeight">
            <option value="1.25"${f.lineHeight == 1.25 ? ' selected' : ''}>1.25 倍</option>
            <option value="1.5"${f.lineHeight == 1.5 ? ' selected' : ''}>1.5 倍</option>
            <option value="2"${f.lineHeight == 2 ? ' selected' : ''}>2.0 倍</option>
          </select>
        </div>
        <div class="setting-row">
          <label>首行缩进两字</label>
          <input type="checkbox" data-format="firstLineIndent"${f.firstLineIndent ? ' checked' : ''}/>
        </div>
        <div class="setting-row">
          <label>生成封面</label>
          <input type="checkbox" data-format="showCover"${f.showCover ? ' checked' : ''}/>
        </div>
        <div class="setting-row">
          <label>页眉</label>
          <input type="checkbox" data-format="showHeader"${f.showHeader ? ' checked' : ''}/>
        </div>
        <div class="setting-row">
          <label>页脚页码</label>
          <input type="checkbox" data-format="showPageNumber"${f.showPageNumber ? ' checked' : ''}/>
        </div>
      </section>
      <p class="hint">设置会立即生效。Word 导出时按这里的字体、字号、行距和开关生成。</p>

      ${renderModsSection()}
      ${renderInstallSection()}
      ${renderPatchSection()}
    </div>
  `;
}

/* 装成 App（PWA）。
 * 用独立窗口运行时隐藏安装入口——已经装好了，再点一次只会让人困惑。
 */
function renderInstallSection() {
  const standalone = isStandalone();
  return `
    <section class="block">
      <div class="block-label">④ 装成 App</div>
      <p class="hint" style="margin:0 0 12px">${esc(installHint())}</p>
      <div class="block-foot" style="border-top:none;padding-top:0">
        <span class="llm-warn">安装后断网也能打开已经加载过的页面；个案数据仍然只存在这台设备的浏览器里。</span>
        <div class="block-actions">
          ${standalone
            ? '<span class="hint">当前已在 App 模式（独立窗口）运行，无需再次安装。</span>'
            : '<button class="btn btn-primary" type="button" data-action="pwa-install">安装到桌面</button>'}
        </div>
      </div>
    </section>
  `;
}

/* 补丁管理：导入 → 审阅 → 确认接受 → 停用 / 卸载
 *
 * 和扩展包刻意分成两件事：扩展包只装数据，补丁是**代码**，会在页面里跑。
 * 所以这里默认全部拦在「待审阅」，必须人看过源码、勾了确认才放行。
 */
function renderPatchSection() {
  const patches = loadPatches();
  const pending = patches.filter((p) => !p.accepted);
  const accepted = patches.filter((p) => p.accepted);
  const live = accepted.filter((p) => p.enabled);
  const errs = patchErrors();
  const owners = patchOwners();
  const points = registeredNames();

  /** 某个补丁自己的运行时报错（按补丁点归属去找，不靠搜源码） */
  const errorsOf = (id) => errs.filter((e) => (owners.find((o) => o.point === e.name) || {}).id === id);

  const pendingHtml = pending.map((p) => {
    const scan = scanSource(p.source);
    const findings = scan.findings.length
      ? `<ul class="patch-findings">${scan.findings.slice(0, 8).map((f) =>
          `<li class="patch-finding is-${f.level}">第 ${f.line} 行：${esc(f.label)}</li>`).join('')}</ul>`
      : '';

    // 标题必须和下面列出来的条目对得上，不能一边说「没发现」一边列三条
    const level = scan.high ? 'high' : scan.medium ? 'medium' : 'ok';
    const headline = scan.high
      ? `⚠ 发现 ${scan.high} 处高风险调用`
      : scan.medium
        ? `发现 ${scan.medium} 处需要注意的调用`
        : scan.low
          ? `没有高风险调用，但有 ${scan.low} 处值得看一眼`
          : '这一份没有扫出任何敏感调用';

    return `
      <div class="patch-review">
        <div class="patch-review-head">
          <strong>${esc(p.name)}</strong>
          <span class="patch-meta">v${esc(p.version || '1.0.0')} · 指纹 ${esc(p.fingerprint)}${p.author ? ` · ${esc(p.author)}` : ''}</span>
        </div>
        ${p.notes ? `<p class="patch-notes">${esc(p.notes)}</p>` : ''}

        <div class="patch-risk is-${level}">
          <strong class="patch-risk-title">${headline}</strong>
          ${findings}
          <p class="patch-risk-tail">这只是按关键字扫出来的线索，不是安全保证。补丁里的代码会以本页面的身份运行，能碰到的它都能碰到——<strong>只接受你信得过的人给的补丁</strong>。</p>
        </div>

        <details class="patch-source-box">
          <summary>看完整源码（${scan.lineCount} 行）</summary>
          <pre class="patch-source">${esc(p.source)}</pre>
        </details>

        <label class="patch-confirm">
          <input type="checkbox" data-patch-ack="${esc(p.id)}" />
          <span>我看过上面的源码，知道它会以本页面的权限运行，仍然接受</span>
        </label>

        <div class="patch-bar">
          <button class="btn btn-primary" type="button" data-patch-accept="${esc(p.id)}" disabled>确认接受并启用</button>
          <button class="btn btn-ghost" type="button" data-patch-reject="${esc(p.id)}">拒绝并丢弃</button>
        </div>
      </div>
    `;
  }).join('');

  const acceptedRows = accepted.map((p) => {
    const on = p.enabled;
    const broken = errorsOf(p.id);
    return `
      <div class="mod-row${on ? ' is-on' : ''}">
        <div class="mod-info">
          <strong>${esc(p.name)}</strong>
          <span class="mod-meta">v${esc(p.version || '1.0.0')} · 指纹 ${esc(p.fingerprint)}${on ? '' : ' · 已停用'}</span>
          ${broken.length ? `<span class="patch-broken">运行时报错 ${broken.length} 次，最近一次：${esc(broken[0].message || '')}</span>` : ''}
        </div>
        <div class="mod-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-patch-toggle="${esc(p.id)}">${on ? '停用' : '启用'}</button>
          <button class="btn btn-ghost btn-sm mod-del" type="button" data-patch-remove="${esc(p.id)}">卸载</button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <section class="block block-mods block-patches">
      <div class="block-label">⑤ 补丁（高级 · 需人工确认）</div>
      <p class="mod-intro">
        补丁是用来改本工具行为的小段代码，可以换掉某个计算或文案。
        <strong>它和扩展包不一样：扩展包只装数据，补丁会真的在本页面里运行</strong>，
        所以导入后一律先拦在待审阅，你看过源码、勾了确认才会生效。随时可以停用或卸载，停用即回到原版。
      </p>

      ${errs.length ? `
        <div class="patch-errorbar">
          有补丁在运行时报错，已自动回退到原版实现，不影响生成：${esc(errs.slice(0, 3).map((e) => {
            const owner = owners.find((o) => o.point === e.name);
            const who = owner ? `「${owner.name}」的 ${e.name}` : e.name;
            return `${who}：${e.message}`;
          }).join('；'))}
        </div>
      ` : ''}

      ${pendingHtml}

      ${accepted.length ? `
        <div class="mod-list">${acceptedRows}</div>
        <div class="mod-summary">
          ${live.length
            ? `当前启用 <strong>${live.length}</strong> 个补丁，生成报告时会走它们的实现。`
            : '补丁全部停用，当前跑的是原版实现。'}
        </div>
      ` : (pending.length ? '' : '<div class="mod-empty">还没有导入补丁。别人给你一个 .js 补丁文件，导入后在这里审阅。</div>')}

      <div class="mod-bar">
        <input type="file" id="patch-file" accept=".js,.json,.txt,text/javascript,application/json,text/plain" hidden />
        <button class="btn btn-primary" type="button" data-patch-import="1">导入补丁</button>
        <button class="btn btn-ghost" type="button" data-patch-template="1">下载模板</button>
        ${accepted.some((p) => p.enabled) ? '<button class="btn btn-ghost" type="button" data-patch-disable-all="1">全部停用</button>' : ''}
      </div>
      <p class="mod-hint">共 ${points.length} 个可改的地方。补丁里用到别的补丁点会被整份拒绝，不会只生效一半。</p>
    </section>
  `;
}

/* 扩展包管理：导入 / 启用停用 / 卸载 / 导出 / 一键回到原版 */
function renderModsSection() {
  const packs = loadPacks();
  const modState = loadModState();
  const active = packs.filter((p) => isPackEnabled(p.id, modState));

  const rows = packs.map((pack) => {
    const on = isPackEnabled(pack.id, modState);
    return `
      <div class="mod-row${on ? ' is-on' : ''}">
        <div class="mod-info">
          <strong>${esc(pack.name)}</strong>
          <span class="mod-meta">v${esc(pack.version)} · ${pack.diagnoses?.length || 0} 条诊断${pack.author ? ` · ${esc(pack.author)}` : ''}</span>
          ${pack.notes ? `<span class="mod-notes">${esc(pack.notes)}</span>` : ''}
        </div>
        <div class="mod-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-mod-toggle="${esc(pack.id)}">
            ${on ? '停用' : '启用'}
          </button>
          <button class="btn btn-ghost btn-sm" type="button" data-mod-export="${esc(pack.id)}">导出</button>
          <button class="btn btn-ghost btn-sm mod-del" type="button" data-mod-remove="${esc(pack.id)}">卸载</button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <section class="block block-mods">
      <div class="block-label">③ 扩展包（可选）</div>
      <p class="mod-intro">
        扩展包是纯数据文件，用来补充诊断、措施和参考文献，<strong>不执行任何代码</strong>，
        也不会读取你的 API Key。导入后可随时停用或卸载，停用即回到内置知识库。
      </p>

      ${packs.length ? `
        <div class="mod-list">${rows}</div>
        <div class="mod-summary">
          ${active.length
            ? `当前启用 <strong>${active.length}</strong> 个扩展包，生成时会把它们合并进内置知识库。`
            : '当前全部停用，使用的是内置知识库。'}
        </div>
      ` : `
        <div class="mod-empty">还没有导入扩展包。可以导入别人分享的，或用「下载模板」照着写一个。</div>
      `}

      <div class="mod-bar">
        <input type="file" id="mod-file" accept=".json,application/json" hidden />
        <button class="btn btn-primary" type="button" data-mod-import="1">导入扩展包</button>
        <button class="btn btn-ghost" type="button" data-mod-template="1">下载模板</button>
        ${packs.length ? '<button class="btn btn-ghost" type="button" data-mod-disable-all="1">全部停用</button>' : ''}
      </div>
      <p class="mod-hint">导入时只接受 .json 文件；格式不对会直接拒绝并说明原因，不会导入半截。</p>
    </section>
  `;
}

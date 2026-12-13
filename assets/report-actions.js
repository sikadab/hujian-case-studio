/* 护见 · 报告动作
 *
 * 承担「生成、AI 改写、导出、解析」这些会改变状态的操作。
 * 依赖方向：core → report-history → 本模块 → mini.js
 * 渲染只通过 core 的 renderShell 钩子触发，不反向 import 渲染模块。
 */

import {
  state, $, esc, num, delay, toast, hasContent, countEmptySections, mergeAutoFilled,
  renderShell, saveDraft, setPath
} from './core.js';
import {
  pushVersion, canUndoLastAi, undoVersion
} from './report-history.js';
import { emptyCase } from './data.js';
import {
  buildReport, buildContext, getSuggestions, getRecommendations, getCaseTitle
} from './engine.js';
import { parseClinicalNarrative } from './parser.js';
import { autofillCase, enrichMissingData } from './autofill.js';
import { buildReportDocxBlob, buildBlocksDocxBlob } from './docx.js';
import { saveBlobAs } from './save-file.js';
import { VIRTUAL_SCENARIOS, generateVirtualCase } from './virtual.js';
import {
  buildBlocks, removeBlock, updateBlock, renumber, countChars, blockRange
} from './blocks.js';
import { activePacks } from './mods.js';
import {
  listProviders, saveLlmConfig, clearLlmConfig, isConfigured,
  extractCaseWithLLM, mapLlmResultToCase, estimateUsage,
  MAX_OUTPUT_CEILING, outputCeiling
} from './llm.js';
/* ------------------------------------------------------------------ */
/* 动作                                                                */
/* ------------------------------------------------------------------ */

export function saveLlmSettings() {
  state.llm = saveLlmConfig(state.llm);
  renderShell();
  toast(isConfigured(state.llm) ? '已保存，可以开始用模型识别' : '已保存（还没填密钥）');
}

export async function testLlmConnection() {
  if (!isConfigured(state.llm)) { toast('先填 API Key 再测试'); return; }
  state.llmStatus = 'loading';
  state.llmError = '';
  renderShell();
  try {
    const { parsed, usage } = await extractCaseWithLLM(
      '测试：患者男性，70岁，因腹股沟疝入院，否认高血压、糖尿病。',
      state.llm,
      { timeout: 45000 }
    );
    state.llmStatus = 'ok';
    state.lastUsage = `连接正常，返回示例诊断「${parsed?.['主要诊断'] || '（空）'}」${estimateUsage(usage) ? ' · ' + estimateUsage(usage) : ''}`;
    renderShell();
    toast('连接正常');
  } catch (error) {
    state.llmStatus = 'error';
    state.llmError = error.message;
    renderShell();
    toast('连接失败：' + error.message, 'warn');
  }
}

export function parse() {
  const narrative = String(state.caseData.narrative || '').trim();
  if (!narrative) { toast('先写一段病例，或点「填入示例」'); return; }

  // 有 API Key 就走模型识别；没有或失败则退回规则解析
  if (state.useLlm && isConfigured(state.llm)) {
    parseWithLlm(narrative);
    return;
  }
  parseWithRules(narrative);
  if (!isConfigured(state.llm)) {
    toast('未配置模型，已用本地规则识别。到「设置」里填 API Key 可提高准确度', 'warn');
  }
}

/* 用大模型识别：理解否定语境、主诊断与合并症的区别 */
export async function parseWithLlm(narrative) {
  state.llmStatus = 'loading';
  state.llmError = '';
  renderShell();

  try {
    const { parsed, usage } = await extractCaseWithLLM(narrative, state.llm);
    const mapped = mapLlmResultToCase(parsed);
    applyParsed(narrative, mapped);

    state.llmStatus = 'ok';
    state.lastUsage = estimateUsage(usage);
    saveDraft();
    renderShell();
    toast(`模型识别完成${state.lastUsage ? '（' + state.lastUsage + '）' : ''}，诊断为「${mapped.profile.diagnosis || '未识别'}」`);
  } catch (error) {
    state.llmStatus = 'error';
    state.llmError = error.message;
    // 降级时把失败原因带进同一条提示：两条 toast 前后脚弹出，后一条会把前一条盖掉，
    // 用户只会看到「本地规则识别到 N 项」，根本不知道模型已经失败过。
    parseWithRules(narrative, { keepStatus: true, failedReason: error.message });
  }
}

/* 本地规则识别（无网络/无 Key/失败时兜底） */
export function parseWithRules(narrative, options = {}) {
  const r = parseClinicalNarrative(narrative);
  applyParsed(narrative, r, { fromRules: true });
  if (!options.keepStatus) state.llmStatus = '';
  saveDraft();
  renderShell();

  const got = Object.entries(r.profile).filter(([, v]) => String(v || '').trim()).length;
  if (options.failedReason) {
    toast(`模型识别失败：${options.failedReason}　已改用本地规则，识别到 ${got} 项资料`, 'warn');
    return;
  }
  toast(`本地规则识别到 ${got} 项资料${r.profile.diagnosis ? '，诊断为「' + r.profile.diagnosis + '」' : ''}`);
}

/* 把识别结果写进 state */
export function applyParsed(narrative, r, opts = {}) {
  const data = state.caseData;
  const merge = (target, source) => {
    Object.entries(source || {}).forEach(([k, v]) => {
      if (String(v ?? '').trim()) target[k] = v;
    });
  };

  merge(data.profile, r.profile);
  data.profile.name = data.profile.name || r.profile.name || '患者（化名）';

  data.assessment = data.assessment || {};
  ['vitals', 'scores', 'labs', 'psycho'].forEach((key) => {
    data.assessment[key] = { ...(data.assessment[key] || {}), ...(r.assessment[key] || {}) };
  });
  if (r.assessment.difficulties) data.assessment.difficulties = r.assessment.difficulties;
  if (r.assessment.course) data.assessment.course = r.assessment.course;
  if (r.assessment.exam) data.assessment.exam = r.assessment.exam;
  if (r.assessment.outcome) data.assessment.outcome = r.assessment.outcome;

  // 模型结果带护理措施小节，规则结果带原始章节
  data.parsedNarrative = {
    abstract: r.abstract,
    keywords: r.keywords,
    measuresText: r.measuresText || '',
    discussionText: r.discussionText || '',
    sections: r.sections || [],
    measureSections: r.measureSections || [],
    llmDiscussion: r.discussion || null,
    comorbids: r.comorbids || [],
    source: opts.fromRules ? 'rules' : 'llm'
  };

  // 保存扩展识别结果（专科量表、监护管路、护理文书、自定义字段）
  data.extended = {
    extraScores: r.extraScores || {},
    monitor: r.monitor || null,
    nursingDoc: r.nursingDoc || null,
    customFields: r.customFields || []
  };

  data.autoFilled = data.autoFilled || [];
  data.narrative = narrative;
}

export function pickFilled(obj = {}) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => String(v ?? '').trim()));
}

export function enrich() {
  const { filled } = enrichMissingData(state.caseData);
  state.caseData.autoFilled = mergeAutoFilled(state.caseData.autoFilled, filled);
  saveDraft();
  renderShell();
  toast(filled.length ? `补齐了 ${filled.length} 项数据，请核对` : '没有可自动补的数据了');
}

const EXAMPLE = `患者王秀兰（化名），女，78岁，退休教师，独居。因跌倒后左髋部疼痛、活动受限4小时入院。左侧股骨颈骨折，行左侧人工股骨头置换术，现术后第3天。
既往高血压15年，服氨氯地平；2型糖尿病8年，口服二甲双胍。
生命体征：T 36.7℃，P 80次/分，R 18次/分，BP 140/82mmHg，SpO₂ 97%，NRS 4分。
评估：Morse 60分，Braden 16分，Barthel 45分。白蛋白32g/L，血红蛋白105g/L。
患者担心给女儿添麻烦，也怕以后走不了路。`;

export function loadExample() {
  state.caseData.narrative = EXAMPLE;
  saveDraft();
  renderShell();
  toast('已填入示例，点「识别并整理」');
}

export function resetCase() {
  if (hasContent(state.caseData) && !confirm('当前内容会清空，确定吗？')) return;
  state.caseData = emptyCase();
  state.overrides = {};
  state.report = null;
  state.draftMeta = null;
  saveDraft();
  state.page = 'compose';
  renderShell();
}

export function generateFromScenario(id) {
  try {
    const generated = generateVirtualCase(id, 'standard');
    state.caseData = { ...emptyCase(), ...generated };
    state.caseData.isVirtual = true;
    state.caseData.narrative = '';
    state.overrides = {};
    saveDraft();
    renderShell();
    toast('已生成一份完整病例，可直接生成报告');
  } catch (e) {
    console.error(e);
    toast('生成失败：' + e.message, 'warn');
  }
}

export function generateRandom() {
  const s = VIRTUAL_SCENARIOS[Math.floor(Math.random() * VIRTUAL_SCENARIOS.length)];
  generateFromScenario(s.id);
}

/**
 * 把扩展包里命中的诊断并入 selectedDx。
 *
 * 报告只输出「被选中」的诊断；扩展包补充的诊断如果只进候选池、没进
 * selectedDx，用户装了包却在自己报告里看不到——等于白装。
 * 这里在生成前自动选中它们，用户仍可在「逐项核对」里取消。
 */
function applyActiveModDiagnoses(data) {
  if (!activePacks().length) return;
  const ctx = buildContext(data);
  const suggestions = getSuggestions(ctx);
  // 扩展包定义的 id 形如 "packId:dxId"
  const modIds = suggestions
    .filter((s) => String(s.id).includes(':'))
    .map((s) => s.id);
  if (!modIds.length) return;

  const selected = new Set(Array.isArray(data.selectedDx) ? data.selectedDx : []);
  const before = selected.size;
  modIds.forEach((id) => selected.add(id));
  if (selected.size !== before) data.selectedDx = [...selected];
}

export async function generate() {
  const data = state.caseData;
  if (!String(data.profile.diagnosis || data.narrative || '').trim()) {
    toast('至少写一句主要诊断');
    return;
  }

  // 判断走哪条路，决定进度的阶段
  const useAi = state.useLlmGenerate && isConfigured(state.llm);
  startProgress(useAi ? 'ai' : 'template');

  try {
    setProgressStep('prepare');
    const { filled } = enrichMissingData(data);
    if (filled.length) {
      data.autoFilled = mergeAutoFilled(data.autoFilled, filled);
    }
    autofillCase(data, buildContext(data));
    applyActiveModDiagnoses(data);
    await delay(120);

    if (useAi) {
      await generateWithLlm(data);
    } else {
      setProgressStep('build');
      await delay(80);
      state.report = buildReport(data);
      state.blocks = buildBlocks(state.report, data);
      state.blockChars = countChars(state.blocks);
      state.genInfo = { mode: 'template', model: '', reason: '未配置模型或选择内置模板' };
      state.history = [];
      state.historyIndex = -1;
      pushVersion('初次生成', 'generate');

      setProgressStep('layout');
      await delay(80);
      finishProgress();
      await delay(420);
      clearProgress();

      state.page = 'report';
      saveDraft();
      renderShell();
      toast('报告已生成（内置模板）');
    }
  } catch (error) {
    failProgress(error.message);
    toast('生成失败：' + error.message, 'warn');
  }
}


/** 用模型生成护理措施与讨论，结构化的部分仍走引擎 */
export async function generateWithLlm(data) {
  try {
    const { callChat, parseLooseJson } = await import('./llm.js');
    const p = data.profile || {};
    const a = data.assessment || {};

    const prompt = [
  '你是三甲医院 AICU 的临床护理专家，正在撰写一篇可提交的护理个案分析论文。',
  '读者是护理部评审和护理同行，他们要看的是「为什么这么做、具体怎么做、怎么判断有没有效」，不是口号。',
  '',
  '【患者情况】',
  `诊断：${p.diagnosis || '未填'}`,
  `年龄性别：${p.age || '?'}岁 ${p.gender || ''}${p.dept ? `｜科室：${p.dept}` : ''}`,
  `主诉：${p.chiefComplaint || '无'}`,
  `现病史：${p.currentHistory || '无'}`,
  `既往史：${p.pastHistory || '无'}`,
  `手术：${p.surgery || '无'}`,
  `生命体征：${JSON.stringify(a.vitals || {})}`,
  `评分：${JSON.stringify(a.scores || {})}`,
  `检验：${JSON.stringify(a.labs || {})}`,
  `护理难点：${a.difficulties || '无'}`,
  '',
  '【写作深度要求 —— 这是最重要的部分】',
  '',
  '每一条护理措施必须写成「三段式」，缺一不可：',
  '  ① 做法：具体做什么操作，用什么方法、什么体位/参数/工具',
  '  ② 频次与量化：多久一次、每次多长时间、达到什么数值或标准',
  '  ③ 观察与判断：观察哪些指标、出现什么情况要报告医生或调整方案',
  '',
  '正确示例（照这个深度写）：',
  '  「机械通气管理：维持 SIMV 模式，FiO₂ 50%，VT 500 ml，呼吸频率 12 次/分，PEEP 5 cmH₂O。',
  '   每 4 小时复查动脉血气，重点关注 pH、PaO₂、PaCO₂ 与 BE 值变化；',
  '   出现 BE 持续低于 -6 或 pH < 7.30 时立即报告医师调整通气参数，并警惕代谢性酸中毒加重。」',
  '',
  '错误示例（太简单，不要这样写）：',
  '  「做好呼吸机护理。」「密切观察病情变化。」「加强心理护理。」',
  '',
  '每一节的篇幅要求：',
  '  - 每个小节 2–4 段，每段 60–150 字，整节不少于 200 字',
  '  - 段落之间要有逻辑：先讲评估/风险，再讲具体措施，最后讲效果判断',
  '  - 涉及数值的必须写出具体数值（如「每 2 小时翻身一次」「维持 MAP ≥ 65 mmHg」）',
  '  - 涉及评估工具的写出评分结果和分层（如「Caprini 6 分，极高危」）',
  '',
  '内容要贴合本例：',
  '  - 结合患者的年龄、共病、手术方式、当前监护级别来写，不要套用通用模板',
  '  - 高龄患者要写清体位变换、皮肤、跌倒、谵妄等针对性措施',
  '  - 合并房颤/冠心病的要写心率心律监测、抗凝与出血平衡',
  '  - 术后机械通气的要写气道管理、脱机评估、拔管后护理',
  '  - 每节至少提一次本例的具体情况（数值、合并症或护理难点），体现个体化',
  '',
  '禁止：',
  '  - 禁止编造原文没有的检验值、生命体征',
  '  - 禁止写「加强」「密切」「做好」这类空泛动词单独成句',
  '  - 禁止同一段话换个说法重复',
  '',
  '【篇幅与结构要求】',
  buildRequirePrompt(),
  '',
  buildStructureHint()
].join('\n');

    setProgressStep('request');
    const result = await callChat(
      [
        { role: 'system', content: '你是临床护理专家，只输出 JSON，不要用 markdown 包裹。' },
        { role: 'user', content: prompt }
      ],
      state.llm,
      { temperature: 0.5, maxTokens: tokenBudget() }
    );
    const raw = result.content ?? String(result);
    const usage = await collectUsage(result.usage);

    setProgressStep('parse', { usage });
    const obj = parseLooseJson(raw);
    // 截断要显眼：模型被 token 上限掐断时，末尾内容会丢失
    if (obj.__salvaged || result.truncated) {
      state.lastTruncated = true;
      toast('模型输出被截断，末尾内容已丢弃；如需完整内容，请在「生成要求」里把篇幅调小或细分层级调粗', 'warn');
    } else {
      state.lastTruncated = false;
    }
    const sections = Array.isArray(obj['护理措施']) ? obj['护理措施'] : [];
    await delay(100);

    setProgressStep('build', { usage });
    state.report = buildReport(data);
    const base = buildBlocks(state.report, data);

    if (sections.length) {
      const startIdx = base.findIndex((b) => b.type === 'h1' && /护理目标与措施|护理措施/.test(b.text));
      if (startIdx >= 0) {
        const keepHead = base.slice(0, startIdx + 1);
        const tail = base.slice(startIdx + 1);
        const rest = [];
        let keep = false;
        tail.forEach((b) => {
          if (b.type === 'h1') {
            keep = !/护理目标与措施|护理措施/.test(b.text);
            if (keep) rest.push(b);
          } else if (keep) {
            rest.push(b);
          }
        });
        const newSecs = [];
        sections.forEach((sec, i) => {
          newSecs.push({ id: 'llmh' + i, type: 'h2', text: String(sec['标题'] || ''), source: 'ai', movable: true });
          (sec['内容'] || []).forEach((t, j) => {
            newSecs.push({ id: 'llmp' + i + '_' + j, type: 'p', text: String(t), source: 'ai', parentH2: true });
          });
          // 细分模式下，每个系统下面还有三级小节
          const subs = Array.isArray(sec['子项']) ? sec['子项'] : [];
          subs.forEach((sub, k) => {
            newSecs.push({ id: 'llmh3' + i + '_' + k, type: 'h3', text: String(sub['标题'] || ''), source: 'ai', parentH2: true });
            (sub['内容'] || []).forEach((t, m) => {
              newSecs.push({ id: 'llmp3' + i + '_' + k + '_' + m, type: 'p', text: String(t), source: 'ai', parentH2: true });
            });
          });
        });
        state.blocks = renumber([...keepHead, ...newSecs, ...rest]);
      } else {
        state.blocks = base;
      }
    } else {
      state.blocks = base;
    }

    if (obj['摘要']) {
      const absBlock = state.blocks.find((b) => b.type === 'abstract');
      if (absBlock) state.blocks = updateBlock(state.blocks, absBlock.id, { text: String(obj['摘要']) });
    }

    // 关键词只留 3–5 个；模型没给就保留引擎结果，别留空
    if (Array.isArray(obj['关键词'])) {
      const kws = obj['关键词']
        .map((k) => String(k || '').trim().replace(/[；;，,。.]$/, ''))
        .filter(Boolean)
        .slice(0, 5);
      const kwBlock = state.blocks.find((b) => b.type === 'keywords');
      if (kws.length && kwBlock) {
        state.blocks = updateBlock(state.blocks, kwBlock.id, { text: kws.join('；') });
        if (state.report) state.report.keywords = kws;
      }
    }

    // 用 AI 的讨论替换引擎生成的讨论段落
    const disc = obj['讨论'];
    if (disc && (disc['护理难点'] || disc['护理体会'])) {
      const discIdx = state.blocks.findIndex((b) => b.type === 'h1' && /讨论/.test(b.text));
      if (discIdx >= 0) {
        // 找到讨论章的范围（到下一个 h1 为止）
        let discEnd = state.blocks.length;
        for (let k = discIdx + 1; k < state.blocks.length; k += 1) {
          if (state.blocks[k].type === 'h1') { discEnd = k; break; }
        }
        const discBlocks = [];
        if (disc['护理难点']) {
          discBlocks.push({ id: 'disc1_' + Date.now(), type: 'h2', text: '护理难点分析', source: 'ai' });
          discBlocks.push({ id: 'disc2_' + Date.now(), type: 'p', text: String(disc['护理难点']), source: 'ai', parentH2: true });
        }
        if (disc['护理体会']) {
          discBlocks.push({ id: 'disc3_' + Date.now(), type: 'h2', text: '护理体会', source: 'ai' });
          discBlocks.push({ id: 'disc4_' + Date.now(), type: 'p', text: String(disc['护理体会']), source: 'ai', parentH2: true });
        }
        state.blocks = renumber([
          ...state.blocks.slice(0, discIdx + 1),
          ...discBlocks,
          ...state.blocks.slice(discEnd)
        ]);
      }
    }

    // 原文常有「只列标题没写正文」的小节，自动补写，避免交上去是空白
    const emptyCount = countEmptySections(state.blocks);
    if (emptyCount > 0) {
      setProgressStep('build', { usage });
      try { await fillEmptySections(); } catch (e) { /* 补写失败不阻断主流程 */ }
    }

    state.blockChars = countChars(state.blocks);
    if (!blocksLookUsable(state.blocks)) {
      throw new Error('生成结果不完整（只有标题或正文过少），请确认病例资料已识别后重试');
    }
    state.genInfo = {
      mode: 'ai',
      model: state.llm?.model || '',
      truncated: Boolean(state.lastTruncated)
    };
    if (!state.history?.length) pushVersion('初次生成', 'generate');
    else pushVersion('AI 生成内容', 'ai');
    setProgressStep('layout', { usage });
    await delay(200);
    finishProgress();
    await delay(700);
    clearProgress();

    state.page = 'report';
    saveDraft();
    renderShell();
    toast('报告已生成（AI 内容）' + (usage?.tokensText ? '，消耗 ' + usage.tokensText : ''));
  } catch (error) {
    failProgress('AI 生成失败：' + error.message);
    await delay(900);
    clearProgress();
    // 降级到模板：必须在页面上明确标注，别让人以为这是 AI 生成的
    state.report = buildReport(data);
    state.blocks = buildBlocks(state.report, data);
    state.blockChars = countChars(state.blocks);
    state.genInfo = { mode: 'fallback', model: state.llm?.model || '', reason: error.message };
    state.history = [];
    state.historyIndex = -1;
    pushVersion('初次生成（模板）', 'generate');
    state.page = 'report';
    saveDraft();
    renderShell();
    toast('AI 生成失败：' + error.message + '，已改用模板', 'warn');
  }
}

export function regenerate() {
  if (!state.report) return;
  state.overrides = {};
  // 轻微打散：换一次推荐组合，让内容不完全一样
  const ctx = buildContext(state.caseData);
  const rec = getRecommendations(ctx, 6);
  if (rec.length) {
    state.caseData.selectedDx = rec.map((r) => r.id);
  }
  state.report = buildReport(state.caseData);
  state.blocks = buildBlocks(state.report, state.caseData);
  state.blockChars = countChars(state.blocks);
  state.genInfo = { mode: 'template', model: '', reason: '整体重新生成走内置模板' };
  pushVersion('整体重新生成', 'generate');
  saveDraft();
  renderShell();
  toast('已换一组内容重新生成');
}

export function regenDiagnosis(index) {
  const model = state.report;
  if (!model?.diagnoses[index]) return;
  const d = model.diagnoses[index];
  const ctx = buildContext(state.caseData);
  // 从同优先级里换一个候选诊断替换
  const all = getSuggestions(ctx).filter((s) =>
    s.priority === (d.tier || 2) && !model.diagnoses.some((x) => x.label === s.label));
  if (!all.length) { toast('没有可替换的同类诊断'); return; }
  const pick = all[Math.floor(Math.random() * all.length)];
  const replacing = model.diagnoses[index].id;
  state.caseData.selectedDx = (state.caseData.selectedDx || [])
    .map((id) => (id === replacing ? pick.id : id));
  if (!state.caseData.selectedDx.includes(pick.id)) state.caseData.selectedDx.push(pick.id);
  state.report = buildReport(state.caseData);
  saveDraft();
  renderShell();
  toast(`已换成「${pick.label}」`);
}

export function regenMeasure(dxIndex, mIndex) {
  const d = state.report?.diagnoses[dxIndex];
  if (!d) return;
  const key = `dx-${dxIndex}-m${mIndex}`;
  const ctx = buildContext(state.caseData);
  // 重新问一次 measures()，取一条尚未用过的
  const fresh = (d.measures || []).map((m) => m.text);
  const variants = buildVariantMeasures(d, ctx, fresh);
  if (!variants.length) { toast('这条没有别的写法'); return; }
  state.overrides[key] = variants[0];
  saveDraft();
  renderShell();
  toast('已换一种写法');
}

export function buildVariantMeasures(diagnosis, ctx, used) {
  const pool = [];
  const label = diagnosis.label;
  const age = ctx.age;
  if (/跌倒/.test(label)) {
    pool.push('每班交接时明确标注跌倒风险等级，床尾挂警示标识，夜间加床档并留夜灯。');
    pool.push('向患者与照护者演示呼叫器使用和“三步起床法”，回示教确认掌握。');
  }
  if (/疼痛/.test(label)) {
    pool.push(`每 ${age >= 75 ? '2' : '4'} 小时评估一次疼痛，评分≥4 分时报告医生调整镇痛方案。`);
    pool.push('指导患者在咳嗽、翻身前用手或软枕按压切口，减少牵拉痛。');
  }
  if (/VTE|血栓/.test(label)) {
    pool.push('每班检查双下肢周径与皮温，记录并对比，发现不对称肿胀立即报告。');
    pool.push('指导并监督踝泵运动，每日 3 组、每组 20 次，回示教确认动作到位。');
  }
  if (/营养/.test(label)) {
    pool.push('每周监测体重与白蛋白，记录经口摄入量，低于目标 60% 时请营养科会诊。');
  }
  if (/焦虑|情绪/.test(label)) {
    pool.push('每日安排 10 分钟单独沟通，用患者能理解的话解释治疗安排，记录其担忧变化。');
  }
  if (/感染/.test(label)) {
    pool.push('严格手卫生，每日评估管路必要性，尽早拔除不必要的留置导管。');
  }
  if (!pool.length) {
    pool.push(`针对“${label}”每日评估一次变化，记录具体表现与影响因素，并据此调整措施。`);
    pool.push(`与患者及照护者共同确认“${label}”的观察要点，采用回示教确认其能识别预警信号。`);
  }
  return pool.filter((t) => !used.includes(t));
}

export async function exportDocx() {
  if (!state.report) { toast('先生成报告'); return; }
  try {
    // 页面显示的就是 Word 里的：优先用章节块（含 AI 修改、手改、增删小节）
    const hasBlocks = Array.isArray(state.blocks) && state.blocks.length > 0;
    const blob = hasBlocks
      ? buildBlocksDocxBlob(state.blocks, state.format, {
          title: state.report.title,
          author: state.caseData.profile?.author || state.report.author || ''
        })
      : buildReportDocxBlob(state.report, state.format, state.overrides);
    const filename = `${(state.report.title || '护理个案').replace(/[\\/:*?"<>|]/g, '')}.docx`;
    const how = await saveBlobAs(blob, filename);
    toast(how === 'downloaded' ? 'Word 已下载' : 'Word 已生成，选「保存到文件」即可存下');
  } catch (e) {
    console.error(e);
    toast('导出失败：' + e.message, 'warn');
  }
}

/* ------------------------------------------------------------------ */
/* 事件                                                                */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* 章节块操作                                                          */
/* ------------------------------------------------------------------ */

export async function aiFillEmpty() {
  if (!isConfigured(state.llm)) { toast('需要先配置 API Key', 'warn'); return; }
  if (!countEmptySections()) { toast('没有空小节'); return; }
  startProgress('ai');
  try {
    setProgressStep('request');
    const n = await fillEmptySections();
    finishProgress();
    await delay(600);
    clearProgress();
    if (n) pushVersion('AI 补齐空小节', 'ai');
    renderShell();
    toast(n ? `已补齐 ${n} 个小节` : '没有匹配到可补写的章节', n ? 'info' : 'warn');
  } catch (error) {
    failProgress('补写失败：' + error.message);
    await delay(600);
    clearProgress();
    renderShell();
    toast('补写失败：' + error.message, 'warn');
  }
}

export async function blockAction(action, id) {
  const blocks = state.blocks || [];
  const block = blocks.find((b) => b.id === id);
  if (!block) return;

  const commit = (next, message) => {
    state.blocks = renumber(next);
    state.blockChars = countChars(state.blocks);
    pushVersion(message || '手动编辑', 'manual');
    saveDraft();
    renderShell();
    if (message) toast(message);
  };

  switch (action) {
    case 'del': {
      if (!confirm('删除这一节？')) return;
      commit(removeBlock(blocks, id), '已删除');
      break;
    }
    case 'up':
    case 'down': {
      const { moveSection } = await import('./blocks.js');
      const next = moveSection(blocks, id, action === 'up' ? -1 : 1);
      // moveSection 在「已经是第一个/最后一个」时原样返回，这里不能假装成功
      if (next === blocks || next.every((b, i) => b.id === blocks[i].id)) {
        toast(action === 'up' ? '这一节已经是最前面了' : '这一节已经是最后面了', 'warn');
        return;
      }
      commit(next, '已移动');
      break;
    }
    case 'addh2': {
      const range = blockRange(blocks, id);
      const at = range ? range.end : blocks.length;
      const fresh = { id: 'new' + Date.now(), type: 'h2', text: '新增小节', source: 'manual' };
      commit([...blocks.slice(0, at), fresh, ...blocks.slice(at)], '已加一节，点标题可改名');
      break;
    }
    case 'expand':
    case 'condense':
    case 'rewrite': {
      await retextBlock(block, action);
      break;
    }
    default:
      break;
  }
}

/** 展开 / 精简 / 重写某一段 */
export async function retextBlock(block, mode) {
  if (!isConfigured(state.llm)) {
    if (mode === 'condense') {
      const short = String(block.text).split(/[。；]/).slice(0, 2).join('。') + '。';
      state.blocks = updateBlock(state.blocks, block.id, { text: short });
      state.blockChars = countChars(state.blocks);
      pushVersion('本地精简一段', 'edit');
      renderShell();
      toast('已精简（本地规则）；配置模型后可用 AI 改写');
    } else {
      toast('需要配置模型才能展开或重写，到「设置」里填 API Key', 'warn');
    }
    return;
  }

  state.busy = true;
  renderShell();
  try {
    const next = await rewriteText(block.text, mode, buildBlockContext());
    state.blocks = updateBlock(state.blocks, block.id, { text: next });
    state.blockChars = countChars(state.blocks);
    pushVersion(`AI ${mode === 'expand' ? '展开' : mode === 'condense' ? '精简' : '重写'}一段`, 'ai');
    renderShell();
    toast(mode === 'expand' ? '已展开' : mode === 'condense' ? '已精简' : '已重写');
  } catch (error) {
    toast('改写失败：' + error.message, 'warn');
  } finally {
    state.busy = false;
    renderShell();
  }
}

export function buildBlockContext() {
  const p = state.caseData.profile || {};
  const a = state.caseData.assessment || {};
  const bits = [];
  if (p.diagnosis) bits.push('主要诊断：' + p.diagnosis);
  if (p.age) bits.push(p.age + '岁' + (p.gender || ''));
  if (a.difficulties) bits.push('护理难点：' + a.difficulties);
  return bits.join('；');
}

/** 调模型改写一段文字 */
export async function rewriteText(text, mode, context) {
  const { callChat } = await import('./llm.js');
  const instruction = {
    expand: '把这段护理内容展开写得更详细，补充具体操作、频次、观察指标和注意事项。保持专业语气，不要编造原文没有的临床数据。',
    condense: '把这段内容精简到原来的三分之一左右，保留关键操作要点，去掉修饰性描述。',
    rewrite: '用另一种表述重写这段内容，意思不变、专业程度不变，但措辞和结构要有明显变化，避免和其他个案雷同。'
  }[mode];

  const content = await callChat(
    [
      { role: 'system', content: '你是临床护理专家，负责改写护理个案中的文字。只输出改写后的正文，不要加解释，不要加标题。' },
      { role: 'user', content: '本例背景：' + (context || '未提供') + '\n\n任务：' + instruction + '\n\n原文：\n' + text }
    ],
    state.llm
  );
  return String(content || '').trim().replace(/^["“]|["”]$/g, '');
}

/* ------------------------------------------------------------------ */
/* AI 修改个案                                                         */
/* ------------------------------------------------------------------ */

/** 把当前章节块压成紧凑文本，供模型阅读 */
export function blocksToOutline(blocks) {
  const lines = [];
  blocks.forEach((b) => {
    switch (b.type) {
      case 'title': lines.push('# 标题：' + b.text); break;
      case 'abstract': lines.push('# 摘要：' + b.text); break;
      case 'keywords': lines.push('# 关键词：' + b.text); break;
      case 'h1': lines.push('\n## ' + b.text); break;
      case 'h2': lines.push('\n### ' + b.text); break;
      case 'h3': lines.push('\n#### ' + b.text); break;
      case 'p': lines.push(b.text); break;
      case 'ref': lines.push('[文献] ' + b.text); break;
      case 'table': {
        // 表格必须把真实数据交给模型，否则模型只看到一行摘要文字，
        // 改完回来就变成了普通段落（曾导致「表 2」整张表消失）
        const head = (b.head || []).join(' | ');
        const body = (b.rows || []).map((r) => (r || []).join(' | ')).join('\n');
        lines.push('');
        lines.push('[表格开始]' + (b.caption ? ' 标题：' + b.caption : '') + ' | 列：' + head);
        lines.push(body);
        lines.push('[表格结束]');
        lines.push('');
        break;
      }
      default: break;
    }
  });
  return lines.join('\n');
}

/** 正文块（不含标题/摘要/关键词）的字数 */
export function bodyCharCount(blocks) {
  return (blocks || []).reduce((n, b) => (
    ['title', 'abstract', 'keywords'].includes(b.type) ? n : n + String(b.text || '').length
  ), 0);
}

/**
 * 结果够不够格当一份文档。
 * 只有标题、正文过少、没有一级标题、没有像样的段落，都算生成失败——
 * 否则半截结果会覆盖原文，用户打开只看到一行标题。
 */
export function blocksLookUsable(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) return false;
  const hasH1 = blocks.some((b) => b.type === 'h1');
  const paras = blocks.filter((b) => b.type === 'p' && String(b.text || '').trim().length >= 20).length;
  return hasH1 && paras >= 3 && bodyCharCount(blocks) >= 400;
}

/** 快速修改：预设的常用指令 */
const QUICK_EDITS = [
  { label: '写得更详细', prompt: '在保持结构不变的前提下，把护理措施部分写得更详细具体，补充操作要点、频次、观察指标和注意事项。' },
  { label: '精简篇幅', prompt: '把整体篇幅压缩约三分之一，保留关键内容，去掉重复和修饰性表述。' },
  { label: '语气更专业', prompt: '把全文改写为更严谨的专业护理文书语气，避免口语化和空泛表述。' },
  { label: '更贴合本例', prompt: '结合本例的具体诊断、年龄、共病和护理难点，替换掉过于通用、放之四海皆准的表述，使内容更贴合这个患者。' },
  { label: '补充评价标准', prompt: '为每一节护理措施补充可测量的评价标准，写清观察指标和时间点。' },
  { label: '降低雷同', prompt: '换一种表述方式重写全文，意思和结构不变，但措辞和句式要明显区别于常见模板，避免与他人个案雷同。' }
];

/** 主入口：按用户要求让模型改整份个案 */
export async function aiReviseCase(instruction) {
  if (!isConfigured(state.llm)) {
    toast('需要先在「设置」里配置 API Key', 'warn');
    return;
  }
  const ask = String(instruction || '').trim();
  if (!ask) { toast('请先写清楚要怎么改'); return; }
  if (!state.blocks?.length) { toast('还没有报告内容'); return; }

  // 从旧版本改会截断后面较新的版本，先说明代价
  const newerCount = (state.history?.length || 0) - 1 - state.historyIndex;
  if (newerCount > 0 && !confirm(`当前在旧版本 v${state.historyIndex + 1}，基于它修改会替换后面 ${newerCount} 个较新版本。继续吗？`)) return;

  state.llmStatus = 'loading';
  state.revising = true;
  startProgress('ai');

  if (!state.editing) { /* 保持原状态 */ }

  try {
    const { callChat, parseLooseJson } = await import('./llm.js');
    const p = state.caseData.profile || {};
    const a = state.caseData.assessment || {};
    const outline = blocksToOutline(state.blocks);

    const prompt = [
      '下面是一份护理个案分析的当前内容，请按要求修改。',
      '',
      '【修改要求】',
      ask,
      '',
      '【患者背景】',
      `诊断：${p.diagnosis || '未填'}；年龄：${p.age || '?'}岁${p.gender || ''}；手术：${p.surgery || '无'}`,
      `既往史：${p.pastHistory || '无'}`,
      `护理难点：${a.difficulties || '无'}`,
      '',
      '【当前内容】',
      outline,
      '',
      '【输出要求】',
      '只输出 JSON，结构如下，不要任何解释：',
      '{"blocks":[{"type":"title","text":"一例78岁女性股骨颈骨折合并高血压患者的围手术期护理"},{"type":"h1","text":"病例介绍"},{"type":"h2","text":"一般资料"},{"type":"p","text":"段落内容"},{"type":"h2","text":"呼吸系统护理"},{"type":"h3","text":"人工气道管理"},{"type":"p","text":"子标题下的措施段落"},{"type":"table","caption":"表 2　护理诊断及优先级","head":["优先级","护理诊断","相关因素"],"rows":[["首优","有跌倒的危险","与高龄有关"]]},{"type":"ref","text":"[1] 文献"}]}',
      'type 只能是 title、h1、h2、h3、p、table、ref。title 只出现一次、放在最前面，正文各章用 h1，章下小节用 h2，小节下的细目用 h3；不要把主标题写成 h1，否则整篇标题会降一级。',
      '护理措施的系统标题（如「呼吸系统护理」）下必须保留或补齐 2–4 个 h3 子标题，每个子标题后再写正文；不要为了省事把子标题压成普通段落。',
      '标着 [表格开始]/[表格结束] 的内容必须原样用 table 类型返回，head 是列名数组，rows 是每行单元格数组；不要把它变成普通段落。',
      '标题不要自己编号，按顺序写就行，系统会自动编号。',
      '文档主标题（type=title）按论文题名规范写：「一例<年龄>〈性别〉<主诊断>合并<主要合并症>患者的<阶段><护理类型>」，要素是例数、一般情况、主诊断、主要合并症、围手术期或术后阶段、护理类型；不要写「个性化」「优质护理」这类评价性用词，也不要在题名里重复「个案分析」。',
      '各级小标题用规范的护理术语（如「呼吸系统护理」「气道与氧疗管理」「并发症观察与处理」），不要用口语化或宣传式说法。',
      '保留原有的参考文献条目，不要删掉参考文献。',
      '整篇必须在一次输出里写完：内容确实太多时，宁可压缩措辞、合并重复段落，也不要省略任何小节，更不能写到一半停下。',
      '不要编造原文没有的生命体征、检验值等临床数据。'
    ].join('\n');

    setProgressStep('request');
    const reviseResult = await callChat(
      [
        { role: 'system', content: '你是临床护理专家，负责按用户要求修改护理个案分析。只输出 JSON，不要用 markdown 代码块包裹。' },
        { role: 'user', content: prompt }
      ],
      state.llm,
      { temperature: 0.5, maxTokens: MAX_OUTPUT_TOKENS }
    );

    const raw = reviseResult.content ?? String(reviseResult);
    const usage = await collectUsage(reviseResult.usage);

    setProgressStep('parse', { usage });
    const obj = parseLooseJson(raw);
    const next = Array.isArray(obj.blocks) ? obj.blocks : [];
    const wasTruncated = obj.__salvaged || reviseResult.truncated;

    if (!next.length) throw new Error('模型没有返回有效内容');
    setProgressStep('build', { usage });

    // 保留原有标题/摘要/关键词，其余按模型结果重建
    const head = state.blocks.filter((b) => ['title', 'abstract', 'keywords'].includes(b.type));
    let rebuilt = next
      // 表格块没有 text 字段，只看 text 会把模型返回的表格整块丢掉
      .filter((b) => b && b.type && (b.type === 'table' ? (String(b.caption || '').trim() || (b.rows || []).length) : String(b.text || '').trim()))
      .map((b, i) => {
        const id = 'rev' + i + '_' + Date.now().toString(36);
        if (b.type === 'table') {
          return {
            id,
            type: 'table',
            caption: String(b.caption || '').trim(),
            head: Array.isArray(b.head) ? b.head.map((x) => String(x)) : [],
            rows: Array.isArray(b.rows) ? b.rows.map((r) => (Array.isArray(r) ? r.map((x) => String(x)) : [String(r)])) : [],
            source: 'ai'
          };
        }
        return {
          id,
          type: b.type === 'title' ? 'title' : b.type === 'h1' ? 'h1' : b.type === 'h2' ? 'h2' : b.type === 'h3' ? 'h3' : b.type === 'ref' ? 'ref' : 'p',
          text: String(b.text || '').trim(),
          source: 'ai',
          parentH2: b.type === 'p' || b.type === 'h3'
        };
      });

    // 原文已有主标题时，模型再给一个 title 就重复了
    if (head.some((b) => b.type === 'title')) rebuilt = rebuilt.filter((b) => b.type !== 'title');

    // 模型偶尔把「摘要」「关键词」也当正文小节返回，而这三块已从原文保留，先去掉重复
    {
      const drop = new Set();
      for (let i = 0; i < rebuilt.length; i += 1) {
        const b = rebuilt[i];
        const isHead = b.type === 'h1' || b.type === 'h2' || b.type === 'h3';
        const label = String(b.text || '').replace(/[\s　]/g, '').replace(/^[\d.]+/, '');
        const dupHead = isHead && (label === '摘要' || label === '关键词');
        const dupPara = b.type === 'p' && /^关键词[:：]/.test(String(b.text || ''));
        if (!dupHead && !dupPara) continue;
        drop.add(i);
        if (isHead) {
          for (let j = i + 1; j < rebuilt.length && !['h1', 'h2', 'h3'].includes(rebuilt[j].type); j += 1) drop.add(j);
        }
      }
      if (drop.size) rebuilt = rebuilt.filter((_, i) => !drop.has(i));
    }

    // 标题层级纠正：模型常把文档主标题写成 h1（或整篇降一级），不纠正的话 8 章会挤成一个 h1
    {
      const norm = (s) => String(s || '').replace(/[\s　]/g, '');
      const titleText = norm(head.find((b) => b.type === 'title')?.text);
      const first = rebuilt[0];
      if (first && first.type === 'h1' && titleText) {
        const t = norm(first.text);
        if (t === titleText || t.includes(titleText) || titleText.includes(t)) rebuilt = rebuilt.slice(1);
      }
      if (!rebuilt.some((b) => b.type === 'h1') && rebuilt.some((b) => b.type === 'h2')) {
        rebuilt = rebuilt.map((b) => (b.type === 'h2' ? { ...b, type: 'h1' } : b.type === 'h3' ? { ...b, type: 'h2' } : b));
      }
    }

    // 保险：AI 可能把表格写成普通段落，导致整张表消失。对比改前改后，缺失的表格自动补回
    const oldTables = state.blocks.filter((b) => b.type === 'table');
    const newTables = rebuilt.filter((b) => b.type === 'table');
    let merged = rebuilt;
    if (oldTables.length > newTables.length) {
      const missing = oldTables.slice(newTables.length);
      const headAt = (re) => merged.findIndex((b) => (b.type === 'h1' || b.type === 'h2') && re.test(String(b.text || '')));
      // 先按表题找章节；找不到就用改前这张表上面的标题兜底；再找不到就放到参考文献前，别让数据悄悄丢
      missing.forEach((tb) => {
        const cap = String(tb.caption || '');
        let at = -1;
        if (/诊断/.test(cap)) at = headAt(/护理诊断/);
        else if (/评价/.test(cap)) at = headAt(/护理评价/);
        else if (/一般资料/.test(cap)) at = headAt(/一般资料|病例介绍/);
        else if (/风险|评估/.test(cap)) at = headAt(/风险评估|护理评估/);
        if (at < 0) {
          const oldAt = state.blocks.indexOf(tb);
          for (let i = oldAt - 1; i >= 0; i -= 1) {
            if (!['h1', 'h2', 'h3'].includes(state.blocks[i].type)) continue;
            const key = String(state.blocks[i].text || '').replace(/^\s*\d+(\.\d+)*\s*/, '').replace(/[:：].*$/, '').trim();
            if (key) at = merged.findIndex((b) => (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') && String(b.text || '').includes(key));
            break;
          }
        }
        if (at < 0) at = merged.findIndex((b) => b.type === 'ref');
        if (at < 0) merged = [...merged, tb];
        else merged = [...merged.slice(0, at + 1), tb, ...merged.slice(at + 1)];
      });
    }

    // 半截结果不能覆盖原文：被截断且明显变短，就整次作废，让用户调小篇幅再来
    const before = bodyCharCount(state.blocks);
    const after = bodyCharCount(merged);
    if (wasTruncated && after < before * 0.7) {
      throw new Error('模型单次输出放不下整篇，这次没有保存（原文未动）。请把「生成要求」的篇幅调小，或改成按小节改');
    }

    const candidate = renumber([...head, ...merged]);
    if (!blocksLookUsable(candidate)) {
      throw new Error('模型返回的内容不完整（只剩标题或正文过少），这次没有保存（原文未动）');
    }

    state.blocks = candidate;
    state.blockChars = countChars(state.blocks);
    pushVersion('AI 修改：' + ask.slice(0, 16), 'ai');
    state.revising = false;
    setProgressStep('layout', { usage });
    await delay(200);
    finishProgress();
    await delay(700);
    clearProgress();
    saveDraft();
    renderShell();
    toast('已按你的要求改好' + (usage?.tokensText ? '，消耗 ' + usage.tokensText : '')
      + (wasTruncated ? '；模型输出接近上限，末尾几节可能有缺失，建议点开最后两节核对' : ''), wasTruncated ? 'warn' : 'info');
  } catch (error) {
    state.revising = false;
    state.llmStatus = 'error';
    state.llmError = error.message;
    failProgress('AI 修改失败：' + error.message);
    await delay(600);
    clearProgress();
    renderShell();
    toast('AI 修改失败：' + error.message, 'warn');
  }
}

/** 撤回这一次 AI 修改（等价于撤回一步，但只在这一版是 AI 修改时出现） */
export function undoRevise() {
  if (!canUndoLastAi()) { toast('没有可撤回的 AI 修改'); return; }
  undoVersion();
}

/* ------------------------------------------------------------------ */
/* 生成进度                                                            */
/* ------------------------------------------------------------------ */

/** 进度阶段定义：label + 预计权重 */
const PROGRESS_STEPS = {
  template: [
    { key: 'prepare', label: '整理病例资料', weight: 30 },
    { key: 'build', label: '生成护理诊断与措施', weight: 50 },
    { key: 'layout', label: '排版报告', weight: 20 }
  ],
  ai: [
    { key: 'prepare', label: '整理病例资料', weight: 10 },
    { key: 'request', label: '正在请求模型', weight: 55 },
    { key: 'parse', label: '解析模型返回', weight: 15 },
    { key: 'build', label: '生成报告结构', weight: 12 },
    { key: 'layout', label: '排版报告', weight: 8 }
  ]
};

/** 开始一次进度：mode = 'template' | 'ai' */
export function startProgress(mode) {
  const steps = PROGRESS_STEPS[mode] || PROGRESS_STEPS.template;
  state.progress = {
    active: true,
    mode,
    steps: steps.map((s) => ({ ...s, done: false })),
    percent: 0,
    current: 0,
    startedAt: Date.now(),
    elapsed: 0,
    usage: null,
    _timer: null
  };
  // 时间计时器，让等待过程有反馈
  state.progress._timer = setInterval(() => {
    if (!state.progress) return;
    state.progress.elapsed = Math.round((Date.now() - state.progress.startedAt) / 1000);
    updateProgressDom();
  }, 500);
  renderShell();
}

/** 推进到某个阶段 */
export function setProgressStep(key, extra = {}) {
  const pg = state.progress;
  if (!pg) return;
  const idx = pg.steps.findIndex((s) => s.key === key);
  if (idx < 0) return;

  pg.steps.forEach((s, i) => { s.done = i < idx; });
  pg.current = idx;

  // 按权重累计百分比
  const totalWeight = pg.steps.reduce((a, s) => a + s.weight, 0);
  const doneWeight = pg.steps.slice(0, idx).reduce((a, s) => a + s.weight, 0);
  pg.percent = Math.round((doneWeight / totalWeight) * 100);

  if (extra.usage) pg.usage = extra.usage;
  if (extra.percent != null) pg.percent = extra.percent;
  updateProgressDom();
}

/** 完成 */
export function finishProgress() {
  const pg = state.progress;
  if (!pg) return;
  clearInterval(pg._timer);
  pg.steps.forEach((s) => { s.done = true; });
  pg.percent = 100;
  pg.current = pg.steps.length;
  updateProgressDom();
}

/** 失败 */
export function failProgress(message) {
  const pg = state.progress;
  if (!pg) return;
  clearInterval(pg._timer);
  pg.active = false;
  pg.error = message;
  updateProgressDom();
}

/** 清除进度 */
export function clearProgress() {
  if (state.progress?._timer) clearInterval(state.progress._timer);
  state.progress = null;
  updateProgressDom();
}

/** 只更新进度区域，不整页重绘，避免输入焦点丢失 */
export function updateProgressDom() {
  const box = document.getElementById('progress-box');
  if (!box) return;
  const pg = state.progress;
  if (!pg) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = renderProgress(pg);
}

/** 进度条 HTML */
export function renderProgress(pg) {
  const steps = pg.steps.map((s, i) => {
    const active = i === pg.current;
    const cls = s.done ? 'is-done' : active ? 'is-active' : '';
    return `<li class="pg-step ${cls}">
      <span class="pg-dot">${s.done ? '✓' : i + 1}</span>
      <span class="pg-label">${esc(s.label)}</span>
      ${active ? '<span class="pg-spin"></span>' : ''}
    </li>`;
  }).join('');

  const usage = pg.usage
    ? `<div class="pg-usage">
         <span>本次消耗 <strong>${esc(pg.usage.tokensText || '—')}</strong></span>
         ${pg.usage.costText ? `<span>估算费用 <strong>${esc(pg.usage.costText)}</strong></span>` : ''}
         ${pg.usage.detailText ? `<span class="pg-dim">${esc(pg.usage.detailText)}</span>` : ''}
       </div>`
    : '';

  return `
    <div class="pg-head">
      <strong>${pg.percent >= 100 ? '生成完成' : '正在生成个案'}</strong>
      <span>${pg.percent}% · 已用 ${pg.elapsed || 0} 秒</span>
    </div>
    <div class="pg-bar"><i style="width:${pg.percent}%"></i></div>
    <ol class="pg-steps">${steps}</ol>
    ${usage}
    ${pg.error ? `<div class="pg-error">${esc(pg.error)}</div>` : ''}
  `;
}

/** 把用量整理成界面要的文字 */
export async function collectUsage(usage) {
  if (!usage) return null;
  const { usageSummary } = await import('./llm.js');
  return usageSummary(usage, state.llm?.provider || 'deepseek');
}

/**
 * 补写空小节：把「有标题没内容」的 h2 交给模型补写正文。
 * 这些通常是原文只列了标题、没展开的部分；交作业时留着空白很不好看。
 */
export async function fillEmptySections() {
  if (!isConfigured(state.llm)) return 0;
  const blocks = state.blocks || [];

  // 找出没有任何段落跟随的 h2
  const empties = [];
  blocks.forEach((b, i) => {
    if (b.type !== 'h2') return;
    let has = false;
    for (let j = i + 1; j < blocks.length; j += 1) {
      if (blocks[j].type === 'h1' || blocks[j].type === 'h2') break;
      if (blocks[j].type === 'p' && String(blocks[j].text || '').trim()) { has = true; break; }
    }
    if (!has) empties.push({ index: i, block: b });
  });

  if (!empties.length) return 0;

  const { callChat, parseLooseJson } = await import('./llm.js');
  const p = state.caseData.profile || {};
  const a = state.caseData.assessment || {};

  const titles = empties.map((e) => e.block.text.replace(/^\d+(?:\.\d+)*\s*/, '')).join('\n');

  const prompt = [
    '下面这些是护理个案分析中的小节标题，原文没有正文。请为每一节补写 1–2 段可执行的护理措施。',
    '',
    '【患者背景】',
    `诊断：${p.diagnosis || '未填'}；年龄：${p.age || '?'}岁${p.gender || ''}`,
    `手术：${p.surgery || '无'}；既往史：${p.pastHistory || '无'}`,
    `护理难点：${a.difficulties || '无'}`,
    `生命体征：${JSON.stringify(a.vitals || {})}`,
    '',
    '【需要补写的小节】',
    titles,
    '',
    '【要求】',
    '每节 1–2 段，内容具体：写清做什么、多久一次、观察什么指标、注意什么。',
    '不要编造原文没有的检验值和具体数值。',
    '只输出 JSON：{"章节":[{"标题":"小节标题","内容":["段落1"]}]}',
    '标题要与我给的完全一致（不要带编号）。'
  ].join('\n');

  const result = await callChat(
    [
      { role: 'system', content: '你是临床护理专家，只输出 JSON，不要用 markdown 代码块包裹。' },
      { role: 'user', content: prompt }
    ],
    state.llm,
    { temperature: 0.5, maxTokens: 4000 }
  );

  const raw = result.content ?? String(result);
  const obj = parseLooseJson(raw);
  const list = Array.isArray(obj['章节']) ? obj['章节'] : [];
  if (!list.length) return 0;

  // 从后往前插入，避免索引错位
  let filled = 0;
  [...empties].reverse().forEach((entry) => {
    const clean = entry.block.text.replace(/^\d+(?:\.\d+)*\s*/, '').trim();
    const hit = list.find((x) => String(x['标题'] || '').trim() === clean || clean.includes(String(x['标题'] || '').trim()));
    if (!hit) return;
    const paras = (Array.isArray(hit['内容']) ? hit['内容'] : [hit['内容']])
      .map((t) => String(t || '').trim()).filter(Boolean);
    if (!paras.length) return;
    const inserts = paras.map((text, k) => ({
      id: 'fill' + entry.index + '_' + k + '_' + Date.now().toString(36),
      type: 'p',
      text,
      source: 'ai',
      parentH2: true
    }));
    state.blocks = [
      ...state.blocks.slice(0, entry.index + 1),
      ...inserts,
      ...state.blocks.slice(entry.index + 1)
    ];
    filled += 1;
  });

  if (filled) {
    state.blockChars = countChars(state.blocks);
    saveDraft();
  }
  return filled;
}

/** 把「生成要求」翻译成给模型的指令 */
/**
 * 单次请求能要的最大输出。
 *
 * 不写死一个「安全值」：各接口的上限差很多，写死小的长文永远写不完。
 * 这里给到理论上限，实际发送时由 llm.js 的 outputCeiling() 收敛——
 * 撞到接口上限会减半重试，并把能用的那档记住。
 */
export const MAX_OUTPUT_TOKENS = MAX_OUTPUT_CEILING;

/** 按篇幅与详细度决定输出长度上限；真正发出去时还会被接口实测上限再收敛一次 */
export function tokenBudget() {
  const len = state.require?.length || 'standard';
  const detail = state.require?.detail || 'normal';
  const base = { brief: 8000, standard: 16000, detailed: 32000, thorough: 48000 }[len] || 16000;
  const want = detail === 'fine' ? base + 8000 : base;
  return Math.min(want, MAX_OUTPUT_TOKENS, Math.max(outputCeiling(), 2048));
}

export function buildRequirePrompt() {
  const r = state.require || {};
  const lines = [];

  const lengthMap = {
    brief: '整体篇幅控制在精简水平，每节 1 段即可，总字数约 1200 字。',
    standard: '整体篇幅为标准水平，每节 1–2 段，总字数约 2500 字。',
    detailed: '整体篇幅偏详细，每节 2–3 段，总字数约 4000 字。',
    thorough: '整体篇幅要详尽，每节 3–4 段，总字数 6000 字以上。'
  };
  if (lengthMap[r.length]) lines.push(lengthMap[r.length]);

  const detailMap = {
    simple: '章节只分一级大章（病例介绍、护理措施、讨论），护理措施下不再分子节。',
    normal: '护理措施按系统分子节，如呼吸系统护理、循环系统护理、神经系统护理等；每个系统标题下再写 2–4 个具体子标题。',
    fine: '护理措施要细分到具体子项：每个系统下再拆成 3–5 个具体子标题，例如「2.1 呼吸系统护理」下分 2.1.1 人工气道管理、2.1.2 机械通气参数调整、2.1.3 拔管后气道护理等三级标题。小节数量不少于 10 个。'
  };
  if (detailMap[r.detail]) lines.push(detailMap[r.detail]);

  // 一般生成规则：系统护理标题下必须有子标题，不能把措施直接堆在系统标题下
  if ((r.detail || 'normal') !== 'simple') {
    lines.push('护理措施必须写成三层：系统标题（如「呼吸系统护理」）→ 2–5 个具体子标题（如「人工气道管理」「氧疗与监测」「体位与活动」）→ 每个子标题下的正文段落。任何系统标题下都不能只堆段落而没有子标题；子标题也不能只有标题没有正文。');
  }

  if (Array.isArray(r.focus) && r.focus.length) {
    lines.push('以下方面要着重展开、写得更充分：' + r.focus.join('、') + '。');
  }

  if (String(r.custom || '').trim()) {
    lines.push('补充要求：' + String(r.custom).trim());
  }

  return lines.length ? lines.join('\n') : '按标准学术护理个案的结构与篇幅书写。';
}

/** 根据「小标题详细度」决定要求的输出结构 */
export function buildStructureHint() {
  const detail = state.require?.detail || 'normal';
  // 论文式结构式摘要 + 3–5 个关键词，三条分支共用同一套要求
  const abstractRule = '「摘要」按【目的】【方法】【结果】【结论】四段式写，共 250–320 字，用「总结1例……的护理体会」开头，第三人称书面语，不要「本文报告」「做了……」这类口语叙述；'
    + '「关键词」给 3–5 个，按「疾病—核心护理问题—护理特色」排序，不要带标点。';

  if (detail === 'fine') {
    return [
      '只输出 JSON，结构如下：',
      '{"护理措施":[{"标题":"呼吸系统护理","子项":[{"标题":"人工气道管理","内容":["段落"]},{"标题":"机械通气参数","内容":["段落"]},{"标题":"拔管后气道护理","内容":["段落"]}],"内容":["概述段"]}],"讨论":{"护理难点":"一段话","护理体会":"一段话"},"摘要":"【目的】…【方法】…【结果】…【结论】…","关键词":["腹股沟疝","术后护理","VTE预防"]}',
      '每个系统标题下必须给出 3–5 个「子项」，每个子项至少 1 段正文；「内容」只放系统级概述。',
      abstractRule
    ].join('\n');
  }
  if (detail === 'simple') {
    return [
      '只输出 JSON：',
      '{"护理措施":[{"标题":"护理措施","内容":["段落1","段落2","段落3"]}],"讨论":{"护理难点":"一段话","护理体会":"一段话"},"摘要":"【目的】…【方法】…【结果】…【结论】…","关键词":["腹股沟疝","术后护理","VTE预防"]}',
      abstractRule
    ].join('\n');
  }
  return [
    '只输出 JSON，结构如下：',
    '{"护理措施":[{"标题":"呼吸系统护理","子项":[{"标题":"人工气道管理","内容":["段落1","段落2"]},{"标题":"氧疗与监测","内容":["段落"]}],"内容":["系统概述段"]}],"讨论":{"护理难点":"一段话","护理体会":"一段话"},"摘要":"【目的】…【方法】…【结果】…【结论】…","关键词":["腹股沟疝","术后护理","VTE预防"]}',
    '每个系统标题下必须给出 2–4 个「子项」，每个子项至少 1 段正文；「内容」只放系统级概述，具体措施写在子项里。',
    abstractRule
  ].join('\n');
}

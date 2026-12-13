/* 护见 · 报告章节模型
 *
 * 把报告从「一坨 HTML」变成「可增删改的章节数组」。
 * 这样才支持：增删小节、调整顺序、改标题、展开或精简某段、替换条目。
 *
 * 数据形状：
 *   blocks = [
 *     { id, type: 'title' | 'abstract' | 'h1' | 'h2' | 'p' | 'table' | 'refs',
 *       text, rows, level, locked, source }
 *   ]
 */

let seq = 0;
const uid = (prefix = 'b') => `${prefix}${++seq}_${Math.random().toString(36).slice(2, 6)}`;

/* ------------------------------------------------------------------ */
/* 从生成的报告构造初稿                                                  */
/* ------------------------------------------------------------------ */

/**
 * @param {object} model buildReport 的结果
 * @param {object} data  caseData（含 parsedNarrative）
 */
export function buildBlocks(model, data = {}) {
  seq = 0;
  const blocks = [];
  const parsed = data.parsedNarrative || {};

  const push = (block) => blocks.push({ id: uid(), ...block });

  // 题名
  push({ type: 'title', text: model.title, locked: true, source: 'auto' });

  const byline = [data.profile?.author || model.author, data.profile?.institution || model.institution]
    .filter(Boolean).join('　　');
  if (byline) push({ type: 'byline', text: byline, source: 'auto' });

  // 摘要
  const abstract = parsed.abstract || model.abstract;
  if (abstract) {
    push({ type: 'abstract', text: abstract, source: parsed.abstract ? 'input' : 'auto' });
    push({ type: 'keywords', text: (parsed.keywords?.length ? parsed.keywords : model.keywords).join('；'), source: 'auto' });
  }

  // 优先用「解析出的原始章节」，其次用引擎生成的
  if (parsed.sections?.length) {
    blocksFromSections(parsed.sections, push, model);
  } else if (parsed.measureSections?.length) {
    // 把 measureSections 转成 sections 形式，复用同一套论文结构
    const synth = [];
    if (parsed.intro) synth.push({ kind: 'preamble', heading: '', content: parsed.intro });
    parsed.measureSections.forEach((sec) => {
      synth.push({ kind: 'sub', heading: sec.heading, content: (sec.content || []).join('\n') });
    });
    if (parsed.discussion?.difficulty) synth.push({ kind: 'discussion', heading: '', content: parsed.discussion.difficulty });
    if (parsed.discussion?.experience) synth.push({ kind: 'experience', heading: '', content: parsed.discussion.experience });
    blocksFromSections(synth, push, model);
  } else {
    blocksFromModel(model, push);
  }

  // 参考文献
  if (model.references?.length) {
    push({ type: 'h1', text: '参考文献', source: 'auto' });
    model.references.forEach((r, i) => {
      push({ type: 'ref', text: `[${i + 1}] ${r.citation}`, source: 'auto' });
    });
  }

  // 生成出来就要带序号和表序，否则页面和 Word 里都是一堆没编号的光标题
  // 顺带把数值与单位之间的空格规范一遍（网页与 Word 共用这份块数据）
  return renumber(blocks.map((b) => (
    b.text && ['p', 'abstract', 'h1', 'h2'].includes(b.type)
      ? { ...b, text: normalizeUnits(b.text) }
      : b
  )));
}

/* 同一条组块规则只写一处：评估小结、启示、护理措施小节都按这个口径出 */
const enums = (items) => (items || []).map((s, i) => `（${i + 1}）${s}`);

/* 表注：论文三线表要交代量表出处与数据来源，读者才能判断分级是否可信。
 * 按本例实际用到的量表动态拼，不写死一套固定话术。 */
/* 量表名的唯一来源：表注和 Word 导出都读这一份，避免两边各拼一套。
 * 营养风险不是一份独立量表，写成「营养量表」会造出一个不存在的工具，
 * 这里按实际依据（白蛋白）写清楚。 */
const TOOL_LABELS = {
  Morse: 'Morse 跌倒风险评估量表',
  Braden: 'Braden 压力性损伤评估量表',
  Barthel: 'Barthel 指数',
  NRS: 'NRS 数字评分法',
  营养: '营养指标（血清白蛋白）'
};

export function riskNoteText(cards) {
  const tools = [...new Set((cards || []).map((c) => c.tool).filter(Boolean))];
  const list = tools.length
    ? tools.map((t) => TOOL_LABELS[t] || `${t} 量表`).join('、')
    : '相应量表';
  return `注：数据来源于入院及术后评估记录；分级依据 ${list}的常模界值判定。`;
}

/* 从一般资料表里取某个字段：引擎返回的是 rows 而不是 profile 对象，
 * 直接读 model.profile 会永远读不到（引言里因此丢了病名）。 */
function profileValue(model, label) {
  const key = String(label).replace(/\s/g, '');
  const row = (model?.profileRows || []).find(([k]) => String(k).replace(/\s/g, '') === key);
  return row ? String(row[1]).trim() : '';
}

const TABLE_NOTES = {
  risk: riskNoteText,
  diagnoses: '注：优先级按生理稳定、安全、舒适与功能的优先顺序排列，随病情变化动态调整。',
  criteria: '注：评价标准与第 5 章各护理诊断一一对应，达标情况需结合护理记录逐项核实。'
};

/* 一般资料：去掉空值和「未记录」占位，留成两列表格的行 */
// 「无」是有信息量的结论（如过敏史：无），不能当空值丢掉，否则表 1 会缺行
const EMPTY_CELLS = ['未记录', '未填写', '—', '-'];
function profileTableRows(rows) {
  return (rows || [])
    .filter(([k, v]) => k && v && !EMPTY_CELLS.includes(String(v).trim()))
    .map(([k, v]) => [String(k), String(v)]);
}

/* 数值与单位之间按论文排版加一个空格：「140/82mmHg」→「140/82 mmHg」。
 * 粘贴的病历原文常写成连排，直接排进正文不合排版规范。 */
const UNIT_RE = /(\d)\s*(mmol\/L|μmol\/L|mg\/dL|g\/L|mmHg|mL|kg|cm|℃|次\/分)/g;
function normalizeUnits(value) {
  return String(value ?? '').replace(UNIT_RE, '$1 $2');
}

/* 句末补句号：论文体里「相关因素：…有关」这类收尾必须有句末标点 */
function sentence(text) {
  const value = String(text ?? '').trim();
  if (!value) return '';
  return /[。！？；：.!?;:]$/.test(value) ? value : `${value}。`;
}

/* 一条护理诊断下属的所有块：相关因素 / 目标 / 措施 / 评价标准 */
function pushDiagnosis(push, d) {
  push({ type: 'h2', text: d.label, source: 'auto', movable: true });
  push({ type: 'p', text: `相关因素：${sentence(d.related)}`, source: 'auto', parentH2: true });
  push({ type: 'p', text: `护理目标：${sentence(d.goal)}`, source: 'auto', parentH2: true });
  if (d.individualized) {
    push({ type: 'p', text: `个体化考量：${sentence(d.individualized)}`, source: 'auto', parentH2: true });
  }
  push({ type: 'p', text: '护理措施：', source: 'auto', parentH2: true });
  (d.measures || []).forEach((m, j) => {
    const ev = m.evidence ? `依据：${m.evidence}` : '';
    push({ type: 'p', text: `（${j + 1}）${sentence(m.text)}${ev}`, source: 'auto', parentH2: true });
  });
  push({ type: 'p', text: `评价标准：${sentence(d.eval)}`, source: 'auto', parentH2: true });
}

/* 从原文档的编号章节还原 —— 按护理个案论文的章节重组 */
function blocksFromSections(sections, push, model) {
  let measuresH1Pushed = false;

  // 先收集各类原文，再按论文结构统一编排，避免顺序错乱
  const bucket = {
    preamble: [], intro: [], general: [], exam: [], course: [], outcome: [],
    measures: [], subs: [], difficulty: [], experience: [], discussion: [],
    references: [], other: []
  };

  sections.forEach((s) => {
    if (!s.content && !s.heading) return;
    const paras = splitParagraphs(s.content);
    switch (s.kind) {
      case 'preamble': bucket.preamble.push(...paras); break;
      case 'intro': bucket.intro.push(...paras); break;
      case 'general': bucket.general.push(...paras); break;
      case 'exam': bucket.exam.push(...paras); break;
      case 'course': bucket.course.push(...paras); break;
      case 'outcome': bucket.outcome.push(...paras); break;
      case 'measures': bucket.measures.push(...paras); break;
      case 'sub': bucket.subs.push(s); break;
      case 'difficulty': bucket.difficulty.push(...paras); break;
      case 'experience': bucket.experience.push(...paras); break;
      case 'discussion': bucket.discussion.push(...paras); break;
      case 'references': bucket.references.push(...paras); break;
      default: if (paras.length) bucket.other.push(...paras);
    }
  });

  // ── 1 引言 ──
  // 论文的「引言」交代写作缘由，不是把整份病历再讲一遍。整段粘贴的病历
  // 归到「2 病例介绍 · 病史摘要」；只有原文里明确写了「引言/前言」章节时
  // 才原样搬进引言，否则用标准学术表述起头。
  {
    const dx = String(model?.profile?.diagnosis || profileValue(model, '主要诊断')).trim();
    const introParas = bucket.intro.length
      ? mergeShortParas(bucket.intro)
      : [dx
        ? `护理个案分析是总结专科护理经验、反思护理决策过程的重要形式。本例为${dx}患者，其护理涉及多个相互关联的风险与需求，现将护理评估、诊断、措施及评价过程报告如下。`
        : '护理个案分析是总结专科护理经验、反思护理决策过程的重要形式。现将本例护理评估、诊断、措施及评价过程报告如下。'];
    push({ type: 'h1', text: '引言', source: 'auto' });
    introParas.forEach((p) => push({ type: 'p', text: p, source: bucket.intro.length ? 'input' : 'auto' }));
  }

  // ── 2 病例介绍 ──
  // 一般资料优先照搬原文（用户自己的文字不能被自动生成的表覆盖）；
  // 原文没有一般资料时，才用引擎结构化字段排成两列三线表
  const basicRowsFromModel = profileTableRows(model?.profileRows);
  if (basicRowsFromModel.length || bucket.general.length || bucket.exam.length || bucket.course.length || bucket.preamble.length) {
    push({ type: 'h1', text: '病例介绍', source: 'auto' });
    if (bucket.general.length) {
      push({ type: 'h2', text: '一般资料', source: 'auto' });
      bucket.general.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    } else if (basicRowsFromModel.length) {
      push({ type: 'h2', text: '一般资料', source: 'auto' });
      push({
        type: 'table',
        caption: '表　一般资料',
        head: ['项目', '内容'],
        rows: basicRowsFromModel,
        source: 'auto'
      });
    }
    // 粘贴的整段病历在这里成段呈现，不再占用引言
    if (bucket.preamble.length) {
      push({ type: 'h2', text: '病史摘要', source: 'auto' });
      mergeShortParas(bucket.preamble).forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    }
    if (bucket.exam.length) {
      push({ type: 'h2', text: '入院查体与辅助检查', source: 'auto' });
      bucket.exam.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    }
    if (bucket.course.length) {
      push({ type: 'h2', text: '病程与诊疗经过', source: 'auto' });
      bucket.course.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    }
  }

  // ── 3 护理评估（用引擎产出的评估内容，因为原文通常没有独立评估章）──
  if (model?.riskCards?.length || model?.psychosocial || model?.assessmentSummary?.length) {
    push({ type: 'h1', text: '护理评估', source: 'auto' });
    if (model.riskCards?.length) {
      push({ type: 'h2', text: '风险评估', source: 'auto' });
      push({
        type: 'table',
        caption: '表 1　护理风险评估结果',
        head: ['评估项目', '结果', '分级'],
        rows: model.riskCards.map((c) => [c.name, `${c.value}${c.unit ? ' ' + c.unit : ''}`, c.level]),
        note: TABLE_NOTES.risk(model.riskCards),
        source: 'auto'
      });
    }
    if (model.psychosocial) {
      push({ type: 'h2', text: '心理社会评估', source: 'auto' });
      push({ type: 'p', text: model.psychosocial, source: 'auto' });
    }
    if (model.assessmentSummary?.length) {
      push({ type: 'h2', text: '评估小结', source: 'auto' });
      enums(model.assessmentSummary).forEach((text) => push({ type: 'p', text, source: 'auto' }));
    }
    if (bucket.difficulty.length) {
      push({ type: 'h2', text: '护理难点', source: 'auto' });
      bucket.difficulty.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    }
  } else if (bucket.difficulty.length) {
    push({ type: 'h1', text: '护理评估', source: 'auto' });
    push({ type: 'h2', text: '护理难点', source: 'auto' });
    bucket.difficulty.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
  }

  // ── 4 护理诊断 ──
  if (model?.priorities?.length) {
    push({ type: 'h1', text: '护理诊断', source: 'auto' });
    push({ type: 'p', text: '依据生理稳定、安全、舒适与功能的优先顺序，结合本例评估结果，确定主要护理诊断如下。', source: 'auto' });
    push({
      type: 'table',
      caption: '表 2　护理诊断及优先级',
      head: ['优先级', '护理诊断', '相关因素'],
      rows: model.priorities.map((item) => [item.priorityLabel, item.label, item.related]),
      note: TABLE_NOTES.diagnoses,
      source: 'auto'
    });
  }

  // ── 5 护理目标与措施（原文的措施小节放这里）──
  push({ type: 'h1', text: '护理目标与措施', source: 'auto' });

  if (bucket.measures.length) {
    bucket.measures.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
  }

  if (bucket.subs.length) {
    bucket.subs.forEach((s) => {
      const title = s.heading.replace(/^\d+(?:\.\d+)*\s*/, '').trim();
      push({ type: 'h2', text: title, source: 'auto', movable: true });
      splitParagraphs(s.content).forEach((p) => push({ type: 'p', text: p, source: 'input', parentH2: true }));
    });
    measuresH1Pushed = true;
  }

  // 原文没有措施小节时，用引擎生成的诊断措施
  if (!measuresH1Pushed && model?.diagnoses?.length) {
    model.diagnoses.forEach((d) => pushDiagnosis(push, d));
  }

  // ── 6 护理评价 ──
  if (model?.evaluation?.hasOutcome || model?.evaluation?.criteria?.length || bucket.outcome.length) {
    push({ type: 'h1', text: '护理评价', source: 'auto' });
    if (bucket.outcome.length) {
      bucket.outcome.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    } else if (model?.evaluation?.hasOutcome) {
      push({ type: 'p', text: model.evaluation.outcome, source: 'auto' });
    } else {
      // 没有结局描述时也要有一句引导，否则整章只剩一张表
      push({ type: 'p', text: '本例护理措施实施后的效果评价标准如下。', source: 'auto' });
    }
    if (model?.evaluation?.criteria?.length) {
      push({
        type: 'table',
        caption: '表 3　护理效果评价标准',
        head: ['护理诊断', '评价标准'],
        rows: model.evaluation.criteria.map((c) => [c.label, c.criterion]),
        note: TABLE_NOTES.criteria,
        source: 'auto'
      });
    }
  }

  // ── 7 讨论 ──
  const hasDisc = bucket.discussion.length || bucket.experience.length
    || model?.discussion?.paragraphs?.length || model?.discussion?.takeaways?.length;
  if (hasDisc) {
    push({ type: 'h1', text: '讨论', source: 'auto' });
    if (bucket.discussion.length) {
      bucket.discussion.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    } else if (model?.discussion?.paragraphs?.length) {
      model.discussion.paragraphs.forEach((p) => push({ type: 'p', text: p, source: 'auto' }));
    }
    if (bucket.experience.length) {
      push({ type: 'h2', text: '护理体会', source: 'auto' });
      bucket.experience.forEach((p) => push({ type: 'p', text: p, source: 'input' }));
    } else if (model?.discussion?.takeaways?.length) {
      push({ type: 'h2', text: '对同类个案的启示', source: 'auto' });
      enums(model.discussion.takeaways).forEach((text) => push({ type: 'p', text, source: 'auto' }));
    }
  }

  // ── 8 出院指导 ──
  if (model?.discharge?.length) {
    push({ type: 'h1', text: '出院指导与延续护理', source: 'auto' });
    model.discharge.forEach((item) => {
      push({ type: 'h2', text: item.title, source: 'auto' });
      push({ type: 'p', text: item.text, source: 'auto', parentH2: true });
    });
  }
}

/* 纯引擎生成（没有原文时） */
function blocksFromModel(model, push) {
  // 按护理个案论文的标准章节组织：
  // 1 引言 / 2 病例介绍 / 3 护理评估 / 4 护理诊断 / 5 护理目标与措施 / 6 护理评价 / 7 讨论 / 参考文献

  // ── 1 引言 ──
  // 引言要交代为什么要写这个个案，不是把摘要原样再放一遍。
  // 摘要已经在文首的 abstract 块里，这里重复会让正文出现两份摘要。
  {
    const p = model.profile || {};
    const dx = String(p.diagnosis || profileValue(model, '主要诊断')).trim();
    const intro = [];
    if (dx) {
      intro.push(`护理个案分析是总结专科护理经验、反思护理决策过程的重要形式。本例为${dx}患者，其护理涉及多个相互关联的风险与需求，现将护理评估、诊断、措施及评价过程报告如下。`);
    } else {
      intro.push('护理个案分析是总结专科护理经验、反思护理决策过程的重要形式。现将本例护理评估、诊断、措施及评价过程报告如下。');
    }
    push({ type: 'h1', text: '引言', source: 'auto' });
    intro.forEach((text) => push({ type: 'p', text, source: 'auto' }));
  }

  // ── 2 病例介绍 ──
  push({ type: 'h1', text: '病例介绍', source: 'auto' });
  push({ type: 'h2', text: '一般资料', source: 'auto' });
  // 一般资料按论文惯例排成「项目 / 内容」两列三线表，比一整句分号连读好查
  const basicRows = profileTableRows(model.profileRows);
  if (basicRows.length) {
    push({
      type: 'table',
      caption: '表　一般资料',
      head: ['项目', '内容'],
      rows: basicRows,
      source: 'auto'
    });
  }

  const history = model.history.filter((h) => h.text && h.text.trim());
  if (history.length) {
    push({ type: 'h2', text: '病史摘要', source: 'auto' });
    history.forEach((h) => push({ type: 'p', text: `${h.label}：${h.text}`, source: 'auto' }));
  }
  if (model.assessmentNarrative?.length) {
    push({ type: 'h2', text: '病程与诊疗经过', source: 'auto' });
    model.assessmentNarrative.forEach((p) => push({ type: 'p', text: p, source: 'auto' }));
  }

  // ── 3 护理评估 ──
  push({ type: 'h1', text: '护理评估', source: 'auto' });
  if (model.riskCards?.length) {
    push({ type: 'h2', text: '风险评估', source: 'auto' });
    push({
      type: 'table',
      caption: '表 1　护理风险评估结果',
      head: ['评估项目', '结果', '分级'],
      rows: model.riskCards.map((c) => [c.name, `${c.value}${c.unit ? ' ' + c.unit : ''}`, c.level]),
      note: TABLE_NOTES.risk(model.riskCards),
      source: 'auto'
    });
  }
  if (model.psychosocial) {
    push({ type: 'h2', text: '心理社会评估', source: 'auto' });
    push({ type: 'p', text: model.psychosocial, source: 'auto' });
  }
  if (model.assessmentSummary?.length) {
    push({ type: 'h2', text: '评估小结', source: 'auto' });
    // 与 blocksFromSections 的小结编号保持一致：统一用全角「（1）（2）」
    enums(model.assessmentSummary).forEach((s) => push({ type: 'p', text: s, source: 'auto' }));
  }
  if (model.difficulties) {
    push({ type: 'h2', text: '护理难点', source: 'auto' });
    push({ type: 'p', text: model.difficulties, source: 'auto' });
  }

  // ── 4 护理诊断 ──
  if (model.priorities?.length) {
    push({ type: 'h1', text: '护理诊断', source: 'auto' });
    push({ type: 'p', text: '依据生理稳定、安全、舒适与功能的优先顺序，结合本例评估结果，确定主要护理诊断如下。', source: 'auto' });
    push({
      type: 'table',
      caption: '表 2　护理诊断及优先级',
      head: ['优先级', '护理诊断', '相关因素'],
      rows: model.priorities.map((item) => [item.priorityLabel, item.label, item.related]),
      note: TABLE_NOTES.diagnoses,
      source: 'auto'
    });
  }

  // ── 5 护理目标与措施 ──
  push({ type: 'h1', text: '护理目标与措施', source: 'auto' });
  (model.diagnoses || []).forEach((d) => pushDiagnosis(push, d));

  // ── 6 护理评价 ──
  const hasEval = model.evaluation?.hasOutcome || model.evaluation?.criteria?.length;
  if (hasEval) {
    push({ type: 'h1', text: '护理评价', source: 'auto' });
    if (model.evaluation.hasOutcome) {
      push({ type: 'p', text: model.evaluation.outcome, source: 'auto' });
    } else {
      push({ type: 'p', text: '本例护理措施实施后的效果评价标准如下。', source: 'auto' });
    }
    if (model.evaluation.criteria?.length) {
      push({
        type: 'table',
        caption: '表 3　护理效果评价标准',
        head: ['护理诊断', '评价标准'],
        rows: model.evaluation.criteria.map((c) => [c.label, c.criterion]),
        note: TABLE_NOTES.criteria,
        source: 'auto'
      });
    }
  }

  // ── 7 讨论 ──
  if (model.discussion?.paragraphs?.length || model.discussion?.takeaways?.length) {
    push({ type: 'h1', text: '讨论', source: 'auto' });
    (model.discussion.paragraphs || []).forEach((p) => push({ type: 'p', text: p, source: 'auto' }));
    if (model.discussion.takeaways?.length) {
      push({ type: 'h2', text: '对同类个案的启示', source: 'auto' });
      enums(model.discussion.takeaways).forEach((text) => push({ type: 'p', text, source: 'auto' }));
    }
  }

  // ── 8 出院指导 ──
  if (model.discharge?.length) {
    push({ type: 'h1', text: '出院指导与延续护理', source: 'auto' });
    model.discharge.forEach((item) => {
      push({ type: 'h2', text: item.title, source: 'auto' });
      push({ type: 'p', text: item.text, source: 'auto', parentH2: true });
    });
  }
}

function splitParagraphs(content = '') {
  return String(content)
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * 把过短的段落并进相邻段落，让引言成为连贯的文字。
 *
 * 只调整分段位置，一个字都不增删：拼接处补一个空格，中文之间用句号收尾。
 * 短段（不足 60 字）会向下并，直到凑够 120 字或到达末尾；末段如果还是太短，
 * 就并回前一段，避免「一段只有一行」的尾巴。
 */
function mergeShortParas(paras = [], minLen = 96, targetLen = 140) {
  const src = (paras || []).map((s) => String(s || '').trim()).filter(Boolean);
  if (src.length <= 1) return src;

  const out = [];
  let buf = '';
  src.forEach((p) => {
    const joined = buf ? (/[。！？；：”』）]$/.test(buf) ? buf + p : buf + ' ' + p) : p;
    buf = joined;
    if (buf.length >= targetLen) { out.push(buf); buf = ''; }
  });
  if (buf) {
    if (out.length && buf.length < minLen) {
      const last = out.pop();
      out.push(/[。！？；：”』）]$/.test(last) ? last + buf : last + ' ' + buf);
    } else {
      out.push(buf);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 章节操作                                                            */
/* ------------------------------------------------------------------ */

/** 取某个 h2 及其下属段落 */
export function blockRange(blocks, id) {
  const start = blocks.findIndex((b) => b.id === id);
  if (start < 0) return null;
  const head = blocks[start];
  if (head.type !== 'h2' && head.type !== 'h3') return { start, end: start + 1 };
  let end = start + 1;
  while (
    end < blocks.length
    && ((blocks[end].type === 'p' && blocks[end].parentH2) || blocks[end].type === 'h3')
  ) end += 1;
  return { start, end };
}

export function removeBlock(blocks, id) {
  const range = blockRange(blocks, id);
  if (!range) return blocks;
  return [...blocks.slice(0, range.start), ...blocks.slice(range.end)];
}

export function updateBlock(blocks, id, patch) {
  return blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));
}

export function insertAfter(blocks, afterId, block) {
  const idx = blocks.findIndex((b) => b.id === afterId);
  const next = { id: uid(), ...block };
  if (idx < 0) return [...blocks, next];
  return [...blocks.slice(0, idx + 1), next, ...blocks.slice(idx + 1)];
}

export function insertAt(blocks, index, block) {
  const next = { id: uid(), ...block };
  return [...blocks.slice(0, index), next, ...blocks.slice(index)];
}

/**
 * 上移/下移一节。
 * 只和「同一父节内的同级标题」互换：一级标题在全篇内换，二级标题限制在同一章内，
 * 三级标题限制在同一节内 —— 否则把末节往下拖会跨章，编号重排后内容就串位了。
 */
export function moveSection(blocks, id, delta) {
  const index = blocks.findIndex((b) => b.id === id);
  if (index < 0) return blocks;
  const level = blocks[index]?.type;
  if (level !== 'h1' && level !== 'h2' && level !== 'h3') return blocks;

  const scope = sectionScope(blocks, index, level);
  const peers = [];
  for (let i = scope.start; i < scope.end; i += 1) {
    if (blocks[i].type === level) peers.push(i);
  }
  const pos = peers.indexOf(index);
  const swapPos = pos + delta;
  if (pos < 0 || swapPos < 0 || swapPos >= peers.length) return blocks;

  const range = sectionRange(blocks, index);
  const otherRange = sectionRange(blocks, peers[swapPos]);

  const section = blocks.slice(range.start, range.end);
  const other = blocks.slice(otherRange.start, otherRange.end);
  const first = Math.min(range.start, otherRange.start);
  const last = Math.max(range.end, otherRange.end);
  // delta < 0 时 other 在上面，要把它挪到前面；delta > 0 时 other 在下面，要让它排前面
  const rebuilt = delta < 0 ? [...section, ...other] : [...other, ...section];

  return [...blocks.slice(0, first), ...rebuilt, ...blocks.slice(last)];
}

const HEADING_RANK = { h1: 0, h2: 1, h3: 2 };

/**
 * 一节的真实范围：从标题到「下一个同级或更高级标题」为止。
 * 不能用 blockRange —— 它对 h1 只返回标题本身，对 h3 又会越过后面的 h3，
 * 用它搬章会把小节留在原地，搬 h3 会把后面的小节一起卷走。
 */
function sectionRange(blocks, index) {
  const rank = HEADING_RANK[blocks[index]?.type];
  if (rank === undefined) return { start: index, end: index + 1 };
  let end = blocks.length;
  for (let i = index + 1; i < blocks.length; i += 1) {
    const other = HEADING_RANK[blocks[i].type];
    if (other !== undefined && other <= rank) {
      end = i;
      break;
    }
  }
  return { start: index, end };
}

/** 同级标题可以互换的边界 */
function sectionScope(blocks, index, level) {
  if (level === 'h1') return { start: 0, end: blocks.length };
  const parentType = level === 'h2' ? 'h1' : 'h2';
  let start = 0;
  for (let i = index; i >= 0; i -= 1) {
    if (blocks[i].type === parentType) {
      start = i;
      break;
    }
  }
  let end = blocks.length;
  for (let i = index + 1; i < blocks.length; i += 1) {
    const t = blocks[i].type;
    if (t === parentType || (parentType === 'h2' && t === 'h1')) {
      end = i;
      break;
    }
  }
  return { start, end };
}

/** 重新编号：1 病例介绍 / 1.1 … / 表 1 表 2 */
export function renumber(blocks) {
  let h1 = 0;
  let h2 = 0;
  let h3 = 0;
  let tbl = 0;
  return blocks.map((b) => {
    // 表格题注按出现顺序重排，增删小节后不会出现「表 1、表 3」这种断号。
    // 只动「表」开头的题注，用户自己写的其他文字原样保留、也不占用表序。
    if (b.type === 'table') {
      const cap = String(b.caption || '');
      if (!/^表/.test(cap.trim())) return b;
      tbl += 1;
      const title = cap.replace(/^表\s*\d*\s*[　\s]*/, '');
      return { ...b, caption: `表 ${tbl}　${title}` };
    }
    if (b.type !== 'h1' && b.type !== 'h2' && b.type !== 'h3') return b;
    const raw = String(b.text || '');

    if (b.type === 'h1') {
      // 参考文献固定不编号
      if (/参考文献/.test(raw)) {
        h2 = 0; h3 = 0;
        return { ...b, text: raw.replace(/^\d+(?:\.\d+)*\s*/, '') };
      }
      h1 += 1;
      h2 = 0;
      h3 = 0;
      const title = raw.replace(/^\d+(?:\.\d+)*\s*/, '').replace(/^[一二三四五六七八九十]+、\s*/, '');
      return { ...b, text: `${h1} ${title}` };
    }

    if (/参考文献/.test(raw)) return b;

    if (b.type === 'h3') {
      h3 += 1;
      const t3 = raw.replace(/^\d+(?:\.\d+)*\.?\s*/, '');
      return { ...b, text: `${h1 || 1}.${h2 || 1}.${h3} ${t3}` };
    }

    h2 += 1;
    h3 = 0;
    const title = raw.replace(/^\d+(?:\.\d+)*\.?\s*/, '');
    // 直接用当前累计的 h1 序号：不再回头读原始文本，
    // 否则在「重新编号」过程中读到的是尚未更新的旧编号（曾导致 2.1 变成 1.1）
    return { ...b, text: `${h1 || 1}.${h2} ${title}` };
  });
}

/** 估算篇幅（字） */
export function countChars(blocks) {
  return blocks.reduce((sum, b) => {
    if (b.type === 'p' || b.type === 'abstract' || b.type === 'ref') return sum + String(b.text || '').length;
    if (b.type === 'table') return sum + (b.rows || []).reduce((s, r) => s + r.join('').length, 0);
    return sum;
  }, 0);
}

export { uid, TABLE_NOTES };

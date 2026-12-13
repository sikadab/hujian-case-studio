/* 护见 · 模型调用层
 *
 * 设计约束：
 *   1. 站点保持纯静态——由用户浏览器的 localStorage 里的密钥直接调用服务商接口，不经过任何后端
 *   2. 支持 DeepSeek / OpenAI / 通义千问，都是 OpenAI 兼容的 /chat/completions
 *   3. 密钥只存在本机浏览器，不上传到别处；界面要明确提示「不要用公共电脑保存」
 *   4. 模型返回必须走 JSON 校验，失败要能降级到规则解析，不能让用户卡死
 */

const PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseURL: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyHint: 'sk-...（platform.deepseek.com 获取）'
  },
  openai: {
    label: 'OpenAI',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyHint: 'sk-...（platform.openai.com 获取）'
  },
  dashscope: {
    label: '通义千问',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    keyHint: 'sk-...（阿里云百炼获取）'
  }
};

const STORE_KEY = 'hujian-llm@1';

export function listProviders() {
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, ...p }));
}

export function loadLlmConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved && saved.provider && saved.apiKey) {
      return { ...saved, baseURL: saved.baseURL || PROVIDERS[saved.provider]?.baseURL || '' };
    }
  } catch (e) { /* ignore */ }
  return { provider: 'deepseek', apiKey: '', model: '', baseURL: '' };
}

export function saveLlmConfig(config) {
  try {
    const provider = PROVIDERS[config.provider] ? config.provider : 'deepseek';
    const payload = {
      provider,
      apiKey: String(config.apiKey || '').trim(),
      model: String(config.model || '').trim() || PROVIDERS[provider].model,
      baseURL: String(config.baseURL || '').trim() || PROVIDERS[provider].baseURL
    };
    localStorage.setItem(STORE_KEY, JSON.stringify(payload));
    return payload;
  } catch (e) {
    return config;
  }
}

export function clearLlmConfig() {
  try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
}

export function isConfigured(config = loadLlmConfig()) {
  return Boolean(config?.apiKey && String(config.apiKey).length > 8);
}

/* ------------------------------------------------------------------ */
/* 提示词                                                              */
/* ------------------------------------------------------------------ */

const SYSTEM_PROMPT = `你是一名有 15 年经验的临床护理专家，负责把临床病例整理成规范的护理个案分析资料。

你的任务是**从病历原文中准确抽取事实**，不要编造原文没有的临床数据（生命体征、评分、检验值）。原文没有的字段，返回空字符串。

成稿要的是**一份完整的个案**：原文没写的一般性项目（过敏史、学历、职业、护理级别等）按临床惯例补全即可（过敏史未提及就写「无」），不要因为原文没提就留空。但具体的生命体征、评分、检验数值仍然不许编。

判断「主要诊断」的规则（非常重要）：
1. 主要诊断 = 患者本次住院要解决的核心疾病，通常是手术针对的那个疾病。
2. 出现在「否认 / 无 / 未见 / 排除」后面的疾病，是**被排除的**，绝不能作为主要诊断或合并症。
3. 合并症 = 既往史中真实存在、且影响本次护理的疾病。只写确实存在的。
4. 例：原文写「腹股沟斜疝合并股疝…否认高血压、糖尿病…心房颤动 3 年」，则主诊断是腹股沟斜疝合并股疝，合并症是心房颤动，**高血压和糖尿病不算**。
5. 即使全文只提到一次某个疾病，只要不在否定语境里且是本次住院问题，就应当纳入。

护理措施按系统分类整理（呼吸/循环/神经/消化/营养/泌尿/皮肤/疼痛/感染/心理/活动/管路/健康教育等），保留原文的具体数值和操作细节，不要泛泛而谈。

只输出 JSON，不要输出任何解释文字、不要用 markdown 代码块包裹。`;

const SCHEMA_HINT = `严格按以下 JSON 结构输出：

{
  "主要诊断": "字符串，本次住院核心疾病；不确定则空字符串",
  "合并症": ["字符串数组，真实存在的合并症；无则空数组"],
  "一般资料": {
    "姓名": "原文出现的称呼；没有则空字符串（不要编造）",
    "年龄": "数字或数字字符串",
    "性别": "男 或 女",
    "科室": "原文写的科室/病区；没有则空",
    "职业": "原文写了就用原文；没写按年龄与身份给一个合理值（如「退休教师」）",
    "学历": "按年龄与职业给一个合理值（如退休教师→「大专」，务农→「小学」），不要留空",
    "婚姻状况": "已婚 / 未婚 / 丧偶 / 离异；按患者年龄与家庭描述给一个合理值，不要留空",
    "入院日期": "YYYY-MM-DD；原文没写就留空，由程序补当天",
    "身高": "数字或空",
    "体重": "数字或空",
    "护理级别": "如「一级护理」「二级护理」；不要留空"
  },
  "主诉": "患者主诉，尽量用原文措辞",
  "现病史": "一段话概括本次发病到入院的过程与诊疗经过",
  "既往史": "既往疾病、用药、手术史；注意排除否定语境里的疾病",
  "手术": "手术名称（可含术式）；日期不入这一项，未手术则空",
  "过敏史": "无 或 具体过敏原",
  "生命体征": {
    "体温": "", "脉搏": "", "呼吸": "", "血压": "", "血氧": "", "疼痛评分": ""
  },
  "评估评分": {
    "Morse": "", "Braden": "", "Barthel": "", "Caprini": "", "RASS": "", "CPOT": "", "NRS2002": "",
    "GCS": "", "NIHSS": "", "MMSE": "", "MoCA": "", "APACHE2": "", "SOFA": "", "ChildPugh": "",
    "CHA2DS2VASc": "", "HASBLED": "", "Wells": "", "PHQ9": "", "GAD7": "", "VTE风险": "",
    "跌倒风险": "", "压力性损伤风险": "", "营养风险": "", "疼痛评估": "", "其他量表": []
  },
  "监护与管路": {
    "呼吸支持": "如 SIMV/PSV/高流量/鼻导管，含参数；没有则空",
    "FiO2": "", "PEEP": "", "潮气量": "", "吸痰频次": "",
    "管路": ["如 气管插管、中心静脉导管、尿管、胃管、引流管、动脉置管"],
    "引流": [{ "名称": "", "性质": "", "量": "" }],
    "监护": ["心电监护、有创血压、CVP、SpO2、呼气末CO2 等"],
    "特殊治疗": ["CRRT、IABP、ECMO、呼吸机、体外循环等"]
  },
  "护理文书": {
    "入院评估": "入院护理评估表的要点；没有则空",
    "护理记录": ["按时间顺序的关键护理记录要点"],
    "交班要点": ["需要下一班重点关注的事项"],
    "医嘱要点": ["与护理密切相关的医嘱"],
    "检验异常": ["异常检验值与临床意义"]
  },
  "自定义字段": [
    { "字段名": "用户要求识别的字段名", "值": "识别到的内容" }
  ],
  "检验": {
    "白蛋白": "", "血红蛋白": "", "血糖": "", "肌酐": "", "白细胞": "",
    "pH": "", "碱剩余": "", "D二聚体": ""
  },
  "心理社会": {
    "情绪": "", "睡眠": "", "居住情况": "", "照护者": "",
    "患者最关心的事": "", "护理难点": ""
  },
  "护理措施": [
    { "标题": "如 呼吸系统护理", "内容": ["完整段落1", "完整段落2"] }
  ],
  "讨论": {
    "护理难点": "一段话",
    "护理体会": "一段话"
  },
  "摘要": "按【目的】【方法】【结果】【结论】四段式撰写，共 250-320 字；第三人称、书面语，用「总结1例……的护理体会」开头，不写「本文报告」这类叙述口吻，不用口语词",
  "关键词": ["3-5 个词，按「疾病—核心护理问题—护理特色」排序，不要带标点"]
}`;

/* ------------------------------------------------------------------ */
/* 调用                                                                */
/* ------------------------------------------------------------------ */

/**
 * 调用模型识别病例。
 * @param {string} narrative 病例原文
 * @param {object} config { provider, apiKey, model, baseURL }
 * @returns {Promise<object>} 解析后的结构化资料
 */
export async function extractCaseWithLLM(narrative, config = loadLlmConfig(), options = {}) {
  if (!isConfigured(config)) {
    throw new Error('还没有配置 API Key');
  }
  const provider = PROVIDERS[config.provider] || PROVIDERS.deepseek;
  const baseURL = (config.baseURL || provider.baseURL).replace(/\/+$/, '');
  const model = config.model || provider.model;

  const body = {
    model,
    temperature: 0.1,
    max_tokens: 4000,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `${SCHEMA_HINT}\n\n=== 病历原文 ===\n${String(narrative).slice(0, 12000)}` }
    ]
  };

  // DeepSeek 与 OpenAI 支持 json_object；qwen 兼容模式也支持，失败时自动退回文本解析
  if (config.provider !== 'auto') {
    body.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || 90000);

  let response;
  try {
    response = await fetch(`${baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (error) {
    clearTimeout(timer);
    if (error.name === 'AbortError') throw new Error('模型响应超时，请检查网络或稍后重试');
    throw new Error(connectErrorText(error, '模型服务'));
  }
  clearTimeout(timer);

  if (!response.ok) {
    let detail = '';
    try {
      const err = await response.json();
      detail = err?.error?.message || err?.message || '';
    } catch (e) { /* ignore */ }
    if (response.status === 401) throw new Error('API Key 无效或已过期');
    if (response.status === 402) throw new Error('账户余额不足');
    if (response.status === 429) throw new Error('请求太频繁，请稍后再试');
    throw new Error(`模型返回 ${response.status}${detail ? '：' + detail : ''}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content || '';
  if (!content.trim()) throw new Error('模型没有返回内容');

  return { raw: content, parsed: parseLooseJson(content), usage: data.usage || null };
}

/** 模型有时会包 ```json 或加前缀说明，这里做容错解析 */
export function parseLooseJson(text) {
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();

  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first >= 0 && last > first) s = s.slice(first, last + 1);

  try {
    return JSON.parse(s);
  } catch (e) { /* 继续尝试修复 */ }

  // 常见问题：尾逗号、单引号
  const fixed = s
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/([{,]\s*)'([^']*)'(\s*:)/g, '$1"$2"$3')
    .replace(/[\u0000-\u001f]/g, ' ');
  try { return JSON.parse(fixed); } catch (e) { /* 继续 */ }

  // 输出被 max_tokens 截断时：把已完整的部分抢救出来
  const salvaged = salvageTruncatedJson(s);
  if (salvaged) return salvaged;

  throw new Error('模型返回的内容不是有效 JSON（可能是输出过长被截断，请在「生成要求」里把篇幅调小，或减少细分层级）');
}

/**
 * 抢救被截断的 JSON：
 * 逐步补齐未闭合的字符串 / 数组 / 对象，直到能解析为止，
 * 并丢弃末尾残缺的那一条。
 */
function salvageTruncatedJson(raw) {
  let s = String(raw).trim();
  if (!s.startsWith('{')) return null;

  // 从末尾不断回退，尝试把末尾的残缺部分切掉后补齐括号
  for (let cut = s.length; cut > s.length * 0.3; cut = Math.floor(cut * 0.97)) {
    let piece = s.slice(0, cut);

    // 去掉末尾不完整的字符串（最后一个是没闭合的引号）
    const quotes = (piece.match(/(?<!\\)"/g) || []).length;
    if (quotes % 2 === 1) {
      const lastQuote = piece.lastIndexOf('"');
      if (lastQuote > 0) piece = piece.slice(0, lastQuote);
    }

    // 去掉末尾悬空的键值（如 "内容": 或 ,"标）
    piece = piece.replace(/[,:]\s*$/, '');
    piece = piece.replace(/,\s*"[^"]*"\s*$/, '');

    // 补齐括号
    const stack = [];
    let inStr = false;
    for (let i = 0; i < piece.length; i += 1) {
      const ch = piece[i];
      if (ch === '"' && piece[i - 1] !== '\\') inStr = !inStr;
      if (inStr) continue;
      if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
      else if (ch === '}' || ch === ']') stack.pop();
    }
    const closed = piece + stack.reverse().join('');

    try {
      const parsed = JSON.parse(closed.replace(/,\s*([}\]])/g, '$1'));
      // 至少要拿到一个有用的字段才算抢救成功
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length) {
        return { ...parsed, __salvaged: true };
      }
    } catch (e) { /* 继续回退 */ }
  }
  return null;
}

/** 把模型结果映射成工具内部使用的 caseData 结构 */
export function mapLlmResultToCase(result) {
  const g = result?.['一般资料'] || {};
  const v = result?.['生命体征'] || {};
  const sc = result?.['评估评分'] || {};
  const lab = result?.['检验'] || {};
  const psy = result?.['心理社会'] || {};
  const measures = Array.isArray(result?.['护理措施']) ? result['护理措施'] : [];
  const discussion = result?.['讨论'] || {};

  const txt = (x) => (x === null || x === undefined ? '' : String(x).trim());

  const profile = {
    name: txt(g['姓名']) || '患者（化名）',
    age: txt(g['年龄']),
    gender: txt(g['性别']),
    dept: txt(g['科室']),
    occupation: txt(g['职业']),
    education: txt(g['学历']),
    marital: txt(g['婚姻状况']),
    admissionDate: txt(g['入院日期']),
    nursingLevel: txt(g['护理级别']),
    diagnosis: txt(result?.['主要诊断']),
    chiefComplaint: txt(result?.['主诉']),
    currentHistory: txt(result?.['现病史']),
    pastHistory: txt(result?.['既往史']),
    meds: txt(result?.['用药']) || '',
    surgery: txt(result?.['手术']),
    allergy: txt(result?.['过敏史']),
    height: txt(g['身高']),
    weight: txt(g['体重'])
  };

  const assessment = {
    vitals: {
      temp: txt(v['体温']), pulse: txt(v['脉搏']), resp: txt(v['呼吸']),
      bp: txt(v['血压']), spo2: txt(v['血氧']), pain: txt(v['疼痛评分'])
    },
    scores: {
      morse: txt(sc['Morse']), braden: txt(sc['Braden']), adl: txt(sc['Barthel']),
      caprini: txt(sc['Caprini']), rass: txt(sc['RASS']), cpot: txt(sc['CPOT']),
      nrs2002: txt(sc['NRS2002'])
    },
    labs: {
      albumin: txt(lab['白蛋白']), hemoglobin: txt(lab['血红蛋白']),
      glucose: txt(lab['血糖']), creatinine: txt(lab['肌酐']), wbc: txt(lab['白细胞']),
      ph: txt(lab['pH']), be: txt(lab['碱剩余']), dDimer: txt(lab['D二聚体'])
    },
    psycho: {
      mood: txt(psy['情绪']), sleep: txt(psy['睡眠']),
      residence: txt(psy['居住情况']), caregiver: txt(psy['照护者']),
      concerns: txt(psy['患者最关心的事'])
    },
    difficulties: txt(psy['护理难点']) || txt(discussion['护理难点'])
  };

  const keywords = Array.isArray(result?.['关键词'])
    ? result['关键词'].map((k) => txt(k).replace(/[；;，,。.]$/, '')).filter(Boolean).slice(0, 5)
    : [];

  const measureSections = measures
    .map((m) => ({
      heading: txt(m['标题']),
      content: Array.isArray(m['内容']) ? m['内容'].map(txt).filter(Boolean) : [txt(m['内容'])].filter(Boolean)
    }))
    .filter((m) => m.heading && m.content.length);

  // 新增：专科量表、监护管路、护理文书、自定义字段
  const extraScores = {};
  Object.entries(sc).forEach(([k, v]) => {
    const val = txt(v);
    if (val) extraScores[k] = val;
  });
  const monitor = result?.['监护与管路'] || {};
  const nursingDoc = result?.['护理文书'] || {};
  const custom = Array.isArray(result?.['自定义字段']) ? result['自定义字段'] : [];

  return {
    profile,
    assessment,
    extraScores,
    monitor: {
      respiratory: txt(monitor['呼吸支持']),
      fio2: txt(monitor['FiO2']),
      peep: txt(monitor['PEEP']),
      tidal: txt(monitor['潮气量']),
      suction: txt(monitor['吸痰频次']),
      lines: Array.isArray(monitor['管路']) ? monitor['管路'].map(txt).filter(Boolean) : [],
      drains: Array.isArray(monitor['引流']) ? monitor['引流'] : [],
      monitors: Array.isArray(monitor['监护']) ? monitor['监护'].map(txt).filter(Boolean) : [],
      special: Array.isArray(monitor['特殊治疗']) ? monitor['特殊治疗'].map(txt).filter(Boolean) : []
    },
    nursingDoc: {
      admission: txt(nursingDoc['入院评估']),
      records: Array.isArray(nursingDoc['护理记录']) ? nursingDoc['护理记录'].map(txt).filter(Boolean) : [],
      handover: Array.isArray(nursingDoc['交班要点']) ? nursingDoc['交班要点'].map(txt).filter(Boolean) : [],
      orders: Array.isArray(nursingDoc['医嘱要点']) ? nursingDoc['医嘱要点'].map(txt).filter(Boolean) : [],
      labs: Array.isArray(nursingDoc['检验异常']) ? nursingDoc['检验异常'].map(txt).filter(Boolean) : []
    },
    customFields: custom.map((f) => ({ name: txt(f['字段名']), value: txt(f['值']) })).filter((f) => f.name && f.value),
    abstract: txt(result?.['摘要']),
    keywords,
    measureSections,
    discussion: {
      difficulty: txt(discussion['护理难点']),
      experience: txt(discussion['护理体会'])
    },
    comorbids: Array.isArray(result?.['合并症']) ? result['合并症'].map(txt).filter(Boolean) : []
  };
}

/**
 * 输出上限：先按这个值去要，接口不认就自动往下降，并把降下来的结果记住。
 *
 * 为什么不是写死一个安全值：各家接口的输出上限差很多（8k / 16k / 32k / 64k），
 * 写死小的，长文永远写不完；写死大的，小接口直接 400。所以这里按「能要多少要多少」
 * 处理——先探上限，撞墙就减半重试，成功的那档缓存到 localStorage，
 * 下次同类请求不再重复撞墙。
 */
export const MAX_OUTPUT_CEILING = 65536;
const STORE_OUTPUT_LIMIT = 'hujian-max-output@1';

function limitKey(config, provider) {
  const base = (config.baseURL || provider.baseURL || '').replace(/\/+$/, '');
  return `${config.provider || 'deepseek'}|${config.model || provider.model}|${base}`;
}

function loadLimitState() {
  try { return JSON.parse(localStorage.getItem(STORE_OUTPUT_LIMIT) || '{}') || {}; } catch { return {}; }
}

function saveLimitState(next) {
  try { localStorage.setItem(STORE_OUTPUT_LIMIT, JSON.stringify(next)); } catch { /* 私密模式写不进去就算了 */ }
}

function rememberLimit(config, provider, patch) {
  const state = loadLimitState();
  const key = limitKey(config, provider);
  state[key] = { ...(state[key] || {}), ...patch };
  saveLimitState(state);
}

/** 这个接口当前已知能接受的最大输出 token；没探过就先按上限给 */
export function outputCeiling(config = loadLlmConfig()) {
  const provider = PROVIDERS[config.provider] || PROVIDERS.deepseek;
  const entry = loadLimitState()[limitKey(config, provider)];
  const accepted = Number(entry?.accepted) || 0;
  return accepted > 0 ? Math.min(accepted, MAX_OUTPUT_CEILING) : MAX_OUTPUT_CEILING;
}

/** 浏览器给的原文是 "Failed to fetch" 这类英文，护士看不懂，这里翻成人话 */
function connectErrorText(error, what = '模型服务') {
  const raw = String(error?.message || error || '');
  if (/failed to fetch|networkerror|load failed|fetch failed|net::/i.test(raw)) {
    return `连不上${what}（网络不通，或设置里的接口地址填错了）`;
  }
  return `无法连接${what}：${raw}`;
}

/** 只有「和 token / 长度有关」的报错才值得降档重试，模型名写错之类不能重试 */
function looksLikeTokenLimit(text = '') {
  return /max[_ ]?tokens?|max(imum)? (output|completion)|context (length|window)|token limit|too many tokens|exceed/i.test(String(text));
}

/** 通用对话调用（用于改写、展开、精简等） */
export async function callChat(messages, config = loadLlmConfig(), options = {}) {
  if (!isConfigured(config)) throw new Error('还没有配置 API Key');
  const provider = PROVIDERS[config.provider] || PROVIDERS.deepseek;
  const baseURL = (config.baseURL || provider.baseURL).replace(/\/+$/, '');
  const model = config.model || provider.model;

  const ceiling = outputCeiling(config);
  let wanted = Math.max(256, Math.min(options.maxTokens || 1500, ceiling));
  let response;
  let timeout = 60000;
  let limitError = '';

  // 撞上限就减半重试：成功的那一档会被记住，下次同类请求不必再撞
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const controller = new AbortController();
    // 长文生成（几千字）往往超过 60 秒；按这一轮要的 token 数放宽，别让正常生成被掐断
    const perToken = Math.max(60000, Math.ceil(wanted / 1000) * 30000);
    timeout = options.timeout || Math.min(perToken, 300000);
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      response = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: options.temperature ?? 0.6,
          max_tokens: wanted,
          messages
        }),
        signal: controller.signal
      });
    } catch (error) {
      clearTimeout(timer);
      if (error.name === 'AbortError') {
        throw new Error(`模型响应超时（${Math.round(timeout / 1000)} 秒）`);
      }
      throw new Error(connectErrorText(error, '模型'));
    }
    clearTimeout(timer);

    if (response.ok) {
      const prev = loadLimitState()[limitKey(config, provider)] || {};
      if (!(Number(prev.accepted) >= wanted)) rememberLimit(config, provider, { accepted: wanted });
      break;
    }

    const status = response.status;
    const detail = await response.text().catch(() => '');
    if (status === 401) throw new Error('API Key 无效');
    if (status === 429) throw new Error('请求太频繁');
    if ((status === 400 || status === 422) && looksLikeTokenLimit(detail) && wanted > 2048) {
      limitError = detail.slice(0, 200);
      rememberLimit(config, provider, { rejectedAt: wanted });
      wanted = Math.max(2048, Math.floor(wanted / 2));
      continue;
    }
    throw new Error(`模型返回 ${status}${detail ? '：' + detail.slice(0, 160) : ''}`);
  }

  if (!response || !response.ok) {
    throw new Error(`模型不接受较长的单次输出（已自动降档重试仍失败），请把篇幅调小，或减少小标题层级`);
  }
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content || '';
  const finishReason = data?.choices?.[0]?.finish_reason || '';
  if (!content.trim()) throw new Error('模型没有返回内容');
  // 把用量和截断标记一并带出，供界面显示消耗与提醒；仍可用作字符串（下面挂了 toString）
  return {
    content,
    usage: data.usage || null,
    finishReason,
    truncated: finishReason === 'length',
    toString() { return content; },
    valueOf() { return content; }
  };
}

/** 估算本次调用的 token 花费（粗略，仅用于提示） */
export function estimateUsage(usage) {
  if (!usage) return '';
  const total = (usage.prompt_tokens || 0) + (usage.completion_tokens || 0);
  return total ? `${total} tokens` : '';
}


/* ------------------------------------------------------------------ */
/* 用量与费用                                                          */
/* ------------------------------------------------------------------ */

// 每百万 token 的价格（人民币元），按 2026 年公开价格粗略值，仅用于估算
const PRICING = {
  deepseek: { input: 1, output: 2, label: 'DeepSeek' },
  openai:   { input: 18, output: 72, label: 'OpenAI gpt-4o-mini' },
  dashscope:{ input: 2, output: 6, label: '通义千问' }
};

/**
 * 把用量换算成可读文字和估算费用。
 * @returns {{ tokens: number, prompt: number, completion: number, costText: string, tokensText: string }}
 */
export function usageSummary(usage, providerId = 'deepseek') {
  const prompt = Number(usage?.prompt_tokens || 0);
  const completion = Number(usage?.completion_tokens || 0);
  const tokens = Number(usage?.total_tokens || (prompt + completion));

  const price = PRICING[providerId] || PRICING.deepseek;
  const cost = (prompt / 1_000_000) * price.input + (completion / 1_000_000) * price.output;

  return {
    prompt,
    completion,
    tokens,
    tokensText: tokens ? tokens.toLocaleString('zh-CN') + ' tokens' : '',
    costText: cost > 0
      ? (cost < 0.01 ? '< ¥0.01' : '≈ ¥' + cost.toFixed(cost < 1 ? 3 : 2))
      : '',
    detailText: tokens
      ? '输入 ' + prompt + ' / 输出 ' + completion + ' tokens'
      : ''
  };
}

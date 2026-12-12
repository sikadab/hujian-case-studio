/* 护见 · 补丁（patch）运行时
 *
 * 为什么需要这一层：扩展包（mods.js）只能补「数据」——诊断、措施、文献。
 * 逻辑 bug（例如某个标题拼错、某段措辞不合规范）补不了，只能等发新版本。
 *
 * 但这里有一条无法绕过的事实：本工具是纯静态站点，API Key 就存在这个源的
 * localStorage 里。任何在页面里执行的他人代码，都读得到它。所以这一层的设计
 * 不是「防住恶意补丁」——防不住——而是「让危险只发生在人明确点头之后」：
 *
 *   1. 导入只保存源码文本，**一行都不执行**；
 *   2. 想看必须把源码摊开给你看，并标出碰敏感能力的行（localStorage / fetch / eval…）；
 *   3. 接受前必须勾选「我知道它在同源里跑」，否则接受按钮不可用；
 *   4. 接受的内容按源码文本逐字比对，源码变了就要重新确认；
 *   5. 随时可停用（立即恢复内置实现）、可卸载（源码一并删除）。
 *
 * 补丁的写法是一个 ES 模块，default 导出「函数名 → 新实现」的表，
 * 新实现拿到原函数作为第一个参数，想改哪一步就只改哪一步：
 *
 *   export default {
 *     'engine:buildAbstract': (orig, ...args) => {
 *       return orig(...args).replace('患者', '病人');
 *     }
 *   };
 *
 * 依赖方向：patch.js 不 import 任何其它模块，避免和引擎形成环。
 */

export const PATCH_API = 1;
export const STORE_PATCHES = 'hujian-patches@1';

/* ------------------------------------------------------------------ */
/* 可补丁点注册表                                                       */
/* ------------------------------------------------------------------ */

/** 函数名 → 原实现。只有注册过的名字允许被补丁覆盖 */
const registry = new Map();
/** 函数名 → 当前生效的补丁实现 */
const active = new Map();
/** 函数名 → 占用它的补丁 { id, name } */
const owners = new Map();

/**
 * 把某个函数登记为「可被补丁替换」，并返回一个转发函数。
 *
 * 被包裹的函数原本是 `function foo() {}`，改成
 *   const foo = patchable('engine:foo', function foo() { … });
 * 调用点一行都不用动。没有补丁时直通原实现，开销只是一次 Map.get。
 *
 * 注意：包成 const 之后不再有函数提升，所以只能在模块顶层声明式地包裹，
 * 不能用在「定义前已被调用」的函数上（那些位置会 TDZ 报错）。
 */
export function patchable(name, fallback) {
  registry.set(name, fallback);
  return function patchedTarget(...args) {
    const impl = active.get(name);
    if (!impl) return fallback.apply(this, args);
    try {
      return impl.call(this, fallback, ...args);
    } catch (error) {
      // 补丁自己炸了，不能让整份报告跟着炸：退回内置实现，并记下原因
      recordError(name, error);
      return fallback.apply(this, args);
    }
  };
}

/** 当前已注册、允许被补丁覆盖的名字（给界面和校验用） */
export function registeredNames() {
  return [...registry.keys()];
}

/** 当前真正生效的名字 */
export function activeNames() {
  return [...active.keys()];
}

/**
 * 每个生效的补丁点归哪个补丁所有。
 * 设置页要靠它把「运行时报错」归到具体的补丁上，
 * 而不是去源码里搜函数名——搜索会误伤同名注释、也会漏掉被两个补丁共用的点。
 *
 * 字段刻意分开命名：point 是补丁点名（如 engine:getCaseTitle），
 * name 是补丁自己的名字。早期版本把两者都塞进 name 里，展开展开后
 * 后者覆盖前者，导致报错永远归不到所属补丁。
 */
export function patchOwners() {
  return [...owners.entries()].map(([point, info]) => ({ point, id: info.id, name: info.name }));
}

/* ------------------------------------------------------------------ */
/* 运行期错误                                                           */
/* ------------------------------------------------------------------ */

const errors = new Map();

function recordError(name, error) {
  const prev = errors.get(name) || { count: 0, message: '', at: 0 };
  errors.set(name, {
    count: prev.count + 1,
    message: String(error && error.message ? error.message : error).slice(0, 300),
    at: Date.now()
  });
}

/** 补丁运行期出错情况，用于在设置页提示「这个补丁可能已经坏了」 */
export function patchErrors() {
  return [...errors.entries()].map(([name, info]) => ({ name, ...info }));
}

export function clearPatchErrors() {
  errors.clear();
}

/* ------------------------------------------------------------------ */
/* 存储                                                                */
/* ------------------------------------------------------------------ */

export function loadPatches() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE_PATCHES) || '[]');
    return Array.isArray(list) ? list.filter((p) => p && typeof p.source === 'string') : [];
  } catch (e) {
    return [];
  }
}

function savePatches(list) {
  try {
    localStorage.setItem(STORE_PATCHES, JSON.stringify(list));
    return true;
  } catch (e) {
    return false;
  }
}

/** 把源码压成一个短指纹，人肉比对用（不是密码学哈希，只用来区分版本） */
export function sourceFingerprint(source) {
  let h = 5381;
  for (let i = 0; i < source.length; i++) {
    h = ((h << 5) + h + source.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/* ------------------------------------------------------------------ */
/* 敏感能力扫描：给审阅者看的，不是用来拦截的                             */
/* ------------------------------------------------------------------ */

/** 每条：[正则, 说明, 风险等级]；等级 high 的会整条标红 */
const RISK_RULES = [
  [/localStorage|sessionStorage/, '读写浏览器存储（API Key 就在这里）', 'high'],
  [/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/, '发起网络请求（可以把 Key 送出去）', 'high'],
  [/\beval\s*\(|new\s+Function|setTimeout\s*\(\s*['"]/, '动态执行代码', 'high'],
  [/document\.cookie/, '读取 Cookie', 'high'],
  [/\bindexedDB\b/, '访问本地数据库', 'medium'],
  [/location\.|window\.open|history\.pushState/, '跳转或改写地址栏', 'medium'],
  [/\bimport\s*\(/, '再加载别的模块', 'medium'],
  [/\bWorker\b|SharedWorker/, '起后台线程', 'medium'],
  [/\bpostMessage\b|addEventListener\s*\(/, '监听或广播事件', 'low'],
  [/document\.|innerHTML/, '直接操作页面 DOM', 'low']
];

/**
 * 扫描补丁源码，指出它碰了哪些敏感能力。
 * 这是给「人」做判断用的辅助，不做拦截——字符串拼接绕过扫描太容易，
 * 真拿它当安全边界只会给出虚假的安全感。
 */
export function scanSource(source) {
  const lines = String(source || '').split('\n');
  const findings = [];

  lines.forEach((line, index) => {
    // 跳过注释行，免得说明性的文字被判成风险
    const code = line.replace(/^\s*\/\/.*$/, '').replace(/\/\*.*?\*\//g, '').trim();
    if (!code) return;
    RISK_RULES.forEach(([re, label, level]) => {
      if (re.test(code)) {
        findings.push({ line: index + 1, text: line.trim().slice(0, 120), label, level });
      }
    });
  });

  return {
    findings,
    high: findings.filter((f) => f.level === 'high').length,
    medium: findings.filter((f) => f.level === 'medium').length,
    low: findings.filter((f) => f.level === 'low').length,
    lineCount: lines.length
  };
}

/* ------------------------------------------------------------------ */
/* 校验与导入                                                           */
/* ------------------------------------------------------------------ */

const clampText = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/**
 * 从「先是一段 JSON、后面跟着给人看的说明」的文本里，切出开头那个完整的对象字面量。
 * 下载的补丁模板就是这种形状：JSON 后面跟着补丁点清单和提示，直接 JSON.parse 会失败。
 * 只做字符串/转义/花括号配平，不猜别的语法。
 */
function leadingJsonObject(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * 把用户选的文件内容收成一份补丁对象。返回 { ok, raw } 或 { ok:false, error }。
 * 收法按优先级：裸 .js 源码 → 整份 JSON → 开头那段 JSON（模板这种带说明的写法）。
 */
export function parsePatchText(text, fileName) {
  const raw = String(text == null ? '' : text);
  const name = String(fileName || '');

  // 一份 .js 源码：用文件名当补丁名，整段就是 source
  if (/\.js$/i.test(name) && !/^\s*\{/.test(raw)) {
    return {
      ok: true,
      raw: {
        api: PATCH_API,
        id: 'js-' + name.replace(/\.js$/i, '').replace(/[^\w-]+/g, '-').slice(0, 40),
        name: name.replace(/\.js$/i, '').slice(0, 60) || '导入的补丁',
        version: '1.0.0',
        notes: '直接以 .js 文件导入，没有附带说明',
        source: raw
      }
    };
  }

  try {
    return { ok: true, raw: JSON.parse(raw) };
  } catch (e) {
    // 往下走：可能是带说明文字的模板
  }

  const slice = leadingJsonObject(raw);
  if (slice) {
    try {
      return { ok: true, raw: JSON.parse(slice) };
    } catch (e) {
      // 落到下面统一报错
    }
  }

  const hasExport = /export\s+default/.test(raw);
  return {
    ok: false,
    error: hasExport
      ? '导入失败：文件里只有源码、没有补丁外壳。要直接导入 .js 源码，文件名得是 .js 且以 export default 开头'
      : '导入失败：这个文件里找不到合法的 JSON 对象。若用的是下载的模板，请保留开头那个 { ... }，只改里面的字段'
  };
}

/**
 * 校验一个补丁文件。返回 { ok, error, patch }。
 * 只检查「是不是一个像样的补丁」，不判断它有没有恶意——那是人的事。
 */
export function validatePatch(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, error: '这个文件不是合法的 JSON：' + e.message };
    }
  }
  if (!data || typeof data !== 'object') {
    return { ok: false, error: '补丁文件的内容不是一个对象' };
  }
  if (Number(data.api) !== PATCH_API) {
    return { ok: false, error: `补丁格式版本对不上（文件是 ${data.api}，本工具支持 ${PATCH_API}）` };
  }

  const name = clampText(data.name, 80);
  if (!name) return { ok: false, error: '缺少补丁名称 name' };

  const source = String(data.source == null ? '' : data.source);
  if (!source.trim()) return { ok: false, error: '缺少补丁源码 source' };
  if (source.length > 200000) {
    return { ok: false, error: '源码超过 200KB，太大了，拆成小一点的补丁吧' };
  }
  if (!/export\s+default/.test(source)) {
    return { ok: false, error: '源码里没有 export default，不是合法的补丁模块' };
  }

  const patch = {
    id: clampText(data.id, 60) || `patch-${Date.now().toString(36)}`,
    name,
    version: clampText(data.version, 24) || '0.0.0',
    author: clampText(data.author, 60),
    notes: clampText(data.notes, 400),
    api: PATCH_API,
    source,
    fingerprint: sourceFingerprint(source),
    // 导入即 pending：没有人工确认，永远不进 active
    accepted: false,
    acceptedAt: 0,
    enabled: false,
    importedAt: Date.now()
  };

  return { ok: true, patch };
}

/** 导入一个补丁：只落盘为待审阅，不执行、不生效 */
export function importPatch(raw) {
  const res = validatePatch(raw);
  if (!res.ok) return res;

  const list = loadPatches();
  const next = res.patch;

  const dup = list.findIndex((p) => p.id === next.id);
  if (dup >= 0) {
    const old = list[dup];
    if (old.source === next.source) {
      return { ok: false, error: `「${next.name}」这个版本已经导入过了，内容完全一致` };
    }
    // 同 id 但源码不同：当作新版本覆盖，但必须重新审阅
    next.importedAt = old.importedAt || Date.now();
    list[dup] = next;
  } else {
    list.push(next);
  }

  if (!savePatches(list)) {
    return { ok: false, error: '浏览器存储写不进去（可能已满或被禁用），补丁没有保存' };
  }
  return { ok: true, patch: next, replaced: dup >= 0 };
}

/**
 * 人工确认接受。只有走过这一步，补丁才有资格被加载。
 * 这里刻意要求源码和导入时逐字一致，防止「看的是一份、存的是另一份」。
 */
export function acceptPatch(id) {
  const list = loadPatches();
  const idx = list.findIndex((p) => p.id === id);
  if (idx < 0) return { ok: false, error: '找不到这个补丁' };

  const patch = list[idx];
  if (patch.fingerprint !== sourceFingerprint(patch.source)) {
    return { ok: false, error: '源码在导入后被改动过，指纹对不上，请重新导入再确认' };
  }

  list[idx] = { ...patch, accepted: true, enabled: true, acceptedAt: Date.now() };
  if (!savePatches(list)) return { ok: false, error: '保存失败，浏览器存储可能已满' };
  return { ok: true, patch: list[idx] };
}

/** 拒绝：直接丢弃待审阅的补丁，不留痕迹 */
export function rejectPatch(id) {
  const list = loadPatches().filter((p) => p.id !== id);
  savePatches(list);
  return { ok: true };
}

/** 卸载：源码一起删掉 */
export function removePatch(id) {
  const list = loadPatches().filter((p) => p.id !== id);
  if (!savePatches(list)) return { ok: false, error: '保存失败' };
  return { ok: true };
}

export function setPatchEnabled(id, enabled) {
  const list = loadPatches();
  const idx = list.findIndex((p) => p.id === id);
  if (idx < 0) return { ok: false, error: '找不到这个补丁' };
  if (!list[idx].accepted) {
    return { ok: false, error: '这个补丁还没确认过，不能启用' };
  }
  list[idx] = { ...list[idx], enabled: Boolean(enabled) };
  if (!savePatches(list)) return { ok: false, error: '保存失败' };
  return { ok: true };
}

export function disableAllPatches() {
  const list = loadPatches().map((p) => ({ ...p, enabled: false }));
  savePatches(list);
}

/* ------------------------------------------------------------------ */
/* 加载                                                                 */
/* ------------------------------------------------------------------ */

/**
 * 把一份源码实例化成「函数名 → 实现」的表。
 *
 * 用 Blob URL + 动态 import：拿到的是真正的 ES 模块语义，补丁里写
 * `import … from 'https://…'` 能用；写相对路径会因为解析基准是 blob: 而失败。
 * 这一步会执行模块顶层代码——所以调用它的前提永远是「人已经接受了」。
 */
async function instantiate(patch) {
  const unknown = [];
  let table;

  const url = URL.createObjectURL(new Blob([patch.source], { type: 'text/javascript' }));
  try {
    const module = await import(/* @vite-ignore */ url);
    table = module && module.default;
  } catch (error) {
    return { ok: false, error: '补丁代码执行失败：' + (error && error.message ? error.message : error) };
  } finally {
    URL.revokeObjectURL(url);
  }

  if (!table || typeof table !== 'object') {
    return { ok: false, error: '补丁没有 export default 一个「函数名 → 实现」的对象' };
  }

  // 白名单校验：不认识的函数名直接拒绝整份补丁
  Object.keys(table).forEach((key) => {
    if (!registry.has(key)) unknown.push(key);
    else if (typeof table[key] !== 'function') unknown.push(`${key}（不是函数）`);
  });
  if (unknown.length) {
    return {
      ok: false,
      error: '补丁里有本工具不认识的补丁点：' + unknown.slice(0, 5).join('、') +
        `。可用的有 ${registeredNames().length} 个，例如 ` + registeredNames().slice(0, 3).join('、')
    };
  }

  return { ok: true, table };
}

/**
 * 给「下载模板」用的空白补丁：只演示一个补丁点，让人照着改。
 * 这里的写法必须是【注释】而不是可执行代码，免得模板本身被当成风险补丁。
 */
export function patchTemplate() {
  const sample = registeredNames().slice(0, 3).join('、');
  return `{
  "api": 1,
  "id": "my-patch-1",
  "name": "我的补丁",
  "version": "1.0.0",
  "author": "",
  "notes": "一句话说明这个补丁改了什么",
  "source": "export default {\\n  // 每个补丁点的签名都是 (原实现, ...原来的参数) → 返回值\\n  // 调 orig(...) 就是走原版实现\\n  'engine:getCaseTitle': (orig, data, ctx) => orig(data, ctx),\\n};\\n"
}

可用的补丁点（共 ${registeredNames().length} 个）：
${registeredNames().map((n) => '  ' + n).join('\n')}

提示：
  · 只改 source 字段里的代码，别的字段原样保留。
  · source 里写到的补丁点必须在上面这张表里，否则整份补丁会被拒绝。
  · 补丁里不能用相对路径 import（解析基准是 blob:），要引就写完整的 https 地址。
  · 例如上面这段模板里的 getCaseTitle，就是改「报告标题」那一条。
  · 想说清楚一点就先看：${sample}
`;
}
/**
 * 按当前启用状态重新装配所有补丁。
 * 每次启停、导入、卸载后都可以再调一次，幂等：先清空再装。
 */
export async function reloadPatches() {
  active.clear();
  owners.clear();
  clearPatchErrors();

  const list = loadPatches().filter((p) => p.accepted && p.enabled);
  const failures = [];

  for (const patch of list) {
    const built = await instantiate(patch);
    if (!built.ok) {
      failures.push(`${patch.name}：${built.error}`);
      continue;
    }
    Object.keys(built.table).forEach((key) => {
      const prev = owners.get(key);
      if (prev) {
        // 两个补丁抢同一个位置，后装的赢，但要让人知道
        failures.push(`${patch.name} 覆盖了 ${key}，与「${prev.name}」冲突，以它为准`);
      }
      owners.set(key, { id: patch.id, name: patch.name });
      active.set(key, built.table[key]);
    });
  }

  return { loaded: activeNames(), failures };
}

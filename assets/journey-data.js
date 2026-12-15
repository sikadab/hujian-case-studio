/* 护见 · 项目历程数据
 *
 * 数字全部来自 2026-12-15 19:16 的会话日志与费用台账（tmp/gen-journey-data.cjs、
 * tmp/calc-active.cjs 生成），不是手填的估计值。新增会话后重跑那两个脚本，
 * 把结果同步到这里即可。
 */

export const JOURNEY = {
  range: '2026-12-03 — 12-15',
  generatedAt: '2026-12-15 19:16',

  total: {
    activeHours: 23.02,
    turns: 125,
    steps: 5063,
    tools: 5273,
    calls: 5138,
    cny: 57.36,
    in: 12286316,
    cr: 1083650432,
    out: 4066520
  },

  code: {
    commits: 21,
    added: 33158,
    deleted: 255,
    trackedFiles: 145,
    jsModules: 19,
    jsLines: 12639,
    cssFiles: 3,
    cssLines: 11220,
    scripts: 40,
    scriptLines: 4035
  },

  /* 每段会话：id 取前 8 位；title 取自会话日志 */
  sessions: [
    {
      id: '3276dbda',
      title: '个性化护理个案分析网站',
      first: '12-03 21:50',
      last: '12-04 23:37',
      turns: 12, steps: 409, tools: 445, active: 1.90,
      calls: 438, cny: 9.34, in: 1326320, cr: 188759296, out: 543147
    },
    {
      id: '960202fc',
      title: 'Localhost preview URL',
      first: '12-04 23:36',
      last: '12-07 23:17',
      turns: 36, steps: 780, tools: 801, active: 4.43,
      calls: 789, cny: 8.01, in: 691851, cr: 280426752, out: 406415
    },
    {
      id: '1572c27e',
      title: '房颤疝术后护理个案',
      first: '12-05 22:55',
      last: '12-05 23:06',
      turns: 1, steps: 31, tools: 31, active: 0.17,
      calls: 32, cny: 0.36, in: 115444, cr: 2234112, out: 49576
    },
    {
      id: '78a1d83b',
      title: '高龄疝修补术后AICU监护',
      first: '12-06 00:02',
      last: '12-06 01:03',
      turns: 1, steps: 0, tools: 0, active: 0,
      calls: 2, cny: 0, in: 0, cr: 0, out: 0
    },
    {
      id: 'cb0c8c19',
      title: '高龄腹股沟疝AICU护理个案',
      first: '12-06 01:03',
      last: '12-11 17:12',
      turns: 4, steps: 47, tools: 51, active: 0.42,
      calls: 58, cny: 0.59, in: 205130, cr: 3646208, out: 67800
    },
    {
      id: 'df500414',
      title: '增加撤回还原与版本选择功能',
      first: '12-07 23:16',
      last: '12-11 17:25',
      turns: 33, steps: 1262, tools: 1364, active: 6.26,
      calls: 1276, cny: 16.29, in: 5212886, cr: 354834304, out: 819482
    },
    {
      id: '0039495e',
      title: '摘要格式调整与Bug修复',
      first: '12-11 17:24',
      last: '12-15 19:16',
      turns: 38, steps: 2534, tools: 2581, active: 10.03,
      calls: 2543, cny: 22.77, in: 4734685, cr: 253749760, out: 2180100
    }
  ],

  /* 按天汇总：active 为活跃工时，steps 为带 usage 的推理步 */
  days: [
    { date: '12-03', week: '四', active: 0.74, steps: 201, in: 99166, cr: 54888448, out: 291153, cny: 2.50 },
    { date: '12-04', week: '五', active: 1.45, steps: 315, in: 1361706, cr: 143780096, out: 347416, cny: 7.55 },
    { date: '12-05', week: '六', active: 1.76, steps: 232, in: 400950, cr: 43641600, out: 139542, cny: 1.86 },
    { date: '12-06', week: '日', active: 1.62, steps: 340, in: 275381, cr: 128363648, out: 209637, cny: 3.77 },
    { date: '12-07', week: '一', active: 1.54, steps: 318, in: 226890, cr: 128524288, out: 182004, cny: 3.53 },
    { date: '12-08', week: '二', active: 2.47, steps: 477, in: 1159738, cr: 214693760, out: 303262, cny: 6.67 },
    { date: '12-09', week: '三', active: 1.82, steps: 313, in: 3345475, cr: 89096576, out: 191748, cny: 5.91 },
    { date: '12-10', week: '四', active: 1.39, steps: 316, in: 577599, cr: 25364480, out: 214203, cny: 2.46 },
    { date: '12-11', week: '五', active: 4.45, steps: 1394, in: 2454376, cr: 117490560, out: 1305756, cny: 13.34 },
    { date: '12-12', week: '六', active: 1.42, steps: 329, in: 372998, cr: 41836928, out: 212018, cny: 2.06 },
    { date: '12-13', week: '日', active: 0.69, steps: 80, in: 98491, cr: 10918016, out: 56829, cny: 0.56 },
    { date: '12-14', week: '一', active: 1.23, steps: 321, in: 399326, cr: 43196672, out: 198580, cny: 2.06 },
    { date: '12-15', week: '二', active: 2.44, steps: 427, in: 1514220, cr: 41855360, out: 414372, cny: 5.08 }
  ],

  /* 需求是怎么一步步变的 */
  timeline: [
    { date: '12-03', title: '先跑通一条链', text: '建站 + 虚拟病例 / 模板 / 四档版式：粘贴病例，生成一份像样的护理个案报告。' },
    { date: '12-04', title: '输入不要一条条填表', text: '反复要求整段病例输入，识别与分条交给工具，逐项字段只作为核对入口。' },
    { date: '12-05 — 12-06', title: '脱离 DSH，像 Word 一样', text: '去模板感、接大模型、一步到位；输出像 Word，篇幅和小标题可调，识别要准。' },
    { date: '12-07', title: 'AI 改稿与版本', text: 'AI 修改 + 进度条 + 额度提示；AI 加标题丢表格；要能撤回还原与版本选择。' },
    { date: '12-08 — 12-09', title: '论文格式与防「屎山」', text: '摘要按论文标准、关键词 3–5 个、标题去掉「个性化」、出院指导加厚；mod / 补丁机制（不依赖局域网、手动导入补丁的静态站，含待审阅、源码指纹、停用回落原版）。' },
    { date: '12-11', title: '连发三次同一句话', text: '「摘要开头没有摘要两个字；对照标准个案分析文章的标准，对文章的所有格式做最后的调整；检查是否有bug并修复」。' },
    { date: '12-11 晚 — 12-12', title: '要安装包、要公网、要源码', text: '要 APK 与公开源码、GitHub Pages；APK 链接点不开。' },
    { date: '12-12 — 12-13', title: '补丁四件套与输出上限', text: '补丁 / mod 的生成、下载、导入、删除改四件套 + 打包插件；模型输出截断 / 空标题 → 上限拉高。' },
    { date: '12-13 晚 — 12-14', title: '真实测一遍，改回原口径', text: '跑通全部功能查 bug、真实测 AI 修复；要求把「未提过敏史自动补『无』」改回——要完整个案，不要编造真实数据。' },
    { date: '12-14 — 12-15', title: '公告与交付', text: 'QQ 公告、历程 / 耗时 / token 汇报、费用去向、汇报页单独发。' }
  ],

  /* 已经修掉的问题 */
  fixes: [
    { title: 'AI 改写丢表格', text: '改写时完整传入表格并按 table 返回，再加一层补回保险。' },
    { title: '上移 / 下移失效还假报「已移动」', text: '重排后重建章节顺序，不再只改界面提示。' },
    { title: '格式控件不生效、个案删不掉', text: '格式面板与个案列表的事件委托逐个补齐。' },
    { title: '断网首开空白', text: 'Service Worker 离线清单漏了文件；补全并加校验脚本防再漏。' },
    { title: '输出截断 / 只有标题没内容', text: '上限从写死 3000 → 按篇幅动态 → 65536 起探顶、自动降档并记住档位。' },
    { title: '补丁模板导不回', text: '解析器容忍 JSON 后面的说明文字。' },
    { title: '摘要缺「摘要：」两字', text: '按标准个案分析格式审计全文：摘要、关键词、参考文献、精神心理评估逐项核对。' },
    { title: '表 1 资料不全', text: '一般资料表补全到 12 行。' }
  ],

  /* 尚未处理的风险 */
  risks: [
    { level: '高', title: '明文发过的密钥', text: 'GitHub token 与 sk- API Key 曾明文出现在会话里。源码与 git 历史中没有密钥，但会话日志里有，建议吊销后重新生成。' },
    { level: '中', title: '安卓包与网页版可能不同步', text: 'APK 打包于 12-14 01:33，main 最新代码为 12-15 09:40；网页改了功能，安装包要重新打包。' },
    { level: '中', title: 'AI 能力依赖自备 Key', text: '需要自己的 OpenAI 兼容 API Key；baseURL 不兼容时只能降档重试；没有后端，换设备不同步。' },
    { level: '中', title: 'iOS 未处理', text: '网页版在 Safari 能开，但没有 iOS 安装包，也没有在真机上验证过 PWA 安装后的离线行为。' },
    { level: '低', title: '网页版依赖 github.io 子路径', text: '站内全部相对路径，放在子路径下能跑；换到根路径部署前需再验一次 Service Worker 作用域。' }
  ]
};

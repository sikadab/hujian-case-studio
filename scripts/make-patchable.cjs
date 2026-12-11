/* 一次性改造脚本：把 engine.js 的热点函数改成可补丁包裹的形式。
 *
 * 做法：把 `function X(` 改名为 `function orig_X(`，再在文件末尾统一声明
 * `const X = patchable('engine:X', orig_X)`。这样调用点一行都不用动，
 * 而且因为声明在末尾、函数提升仍在，不存在 TDZ 问题。
 *
 * 只处理「定义前没有任何调用」的函数——已经单独核过。
 */
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'assets', 'engine.js');

// [函数名, 是否原本导出]
const TARGETS = [
  ['shortDiagnosis', false],
  ['getCaseTitle', true],
  ['describeVitals', false],
  ['abnormalFindings', false],
  ['getRiskCards', true],
  ['getRiskSummary', true],
  ['getSuggestions', true],
  ['getRecommendations', true],
  ['buildAbstract', false],
  ['buildKeywords', false],
  ['buildAssessmentNarrative', false],
  ['buildPsychosocial', false],
  ['buildPrioritiesSafe', false],
  ['buildDiagnosisSections', false],
  ['outcomeStatus', false],
  ['buildDiscussion', false],
  ['buildDischargePlan', false],
  ['pickReferences', false],
  ['buildTeachingQuestions', false],
  ['buildProfileRows', false],
  ['buildHistory', false],
  ['buildAssessmentSummary', false],
  ['buildDataNotes', false],
  ['getReportNumber', false]
];

let src = fs.readFileSync(file, 'utf8');
const before = src;
const applied = [];
const missed = [];

for (const [name, wasExported] of TARGETS) {
  const patterns = wasExported
    ? [`export function ${name}(`, `function ${name}(`]
    : [`function ${name}(`];

  let hit = null;
  for (const p of patterns) {
    const idx = src.indexOf('\n' + p);
    if (idx >= 0) { hit = { idx: idx + 1, text: p }; break; }
  }
  if (!hit) { missed.push(name); continue; }
  src = src.slice(0, hit.idx) + `function orig_${name}(` + src.slice(hit.idx + hit.text.length);
  applied.push({ name, wasExported });
}

if (missed.length) {
  console.error('未找到定义: ' + missed.join(', '));
  process.exit(1);
}

// 加 import
if (!src.includes("from './patch.js'")) {
  src = src.replace(
    "import { mergedDiagnosisDefs, mergedReferences } from './mods.js';",
    "import { mergedDiagnosisDefs, mergedReferences } from './mods.js';\nimport { patchable } from './patch.js';"
  );
}

// 末尾追加绑定
const bindings = applied.map(({ name, wasExported }) =>
  `${wasExported ? 'export ' : ''}const ${name} = patchable('engine:${name}', orig_${name});`
);

src = src.replace(
  /\s*$/,
  `

/* ------------------------------------------------------------------ */
/* 补丁接入点                                                           */
/*                                                                     */
/* 下面每个名字都可以被补丁替换（见 patch.js）。放在文件末尾是有意的：   */
/* const 没有函数提升，而这里的声明必须在所有 orig_ 定义之后才求值。     */
/* 没有补丁时每个调用只多一次 Map.get，不改变任何原有行为。              */
/* ------------------------------------------------------------------ */

${bindings.join('\n')}
`
);

fs.writeFileSync(file, src, 'utf8');

const delta = src.split('\n').length - before.split('\n').length;
console.log(`已包裹 ${applied.length} 个函数，增行 ${delta}`);
console.log(applied.map((a) => a.name).join(', '));

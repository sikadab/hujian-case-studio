/* 等价性检验 v2：去掉 import/export 差异后，逐行比对两个引擎。
 * v1 的比对把「多了一行 import」误判成一整片错位，这里先把头部差分掉。
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const A = fs.readFileSync(path.join(ROOT, 'assets/engine.js'), 'utf8');
const B = fs.readFileSync(path.join(ROOT, 'scripts/fixtures/engine-before-patch.js'), 'utf8');

/** 只保留「函数定义及其函数体」，丢掉 import / 导出语句 / 绑定块 */
function bodyOnly(src) {
  let s = src;
  // 去掉末尾补丁绑定块
  s = s.replace(/\/\* -{10,} \*\/\n\/\* 补丁接入点[\s\S]*$/m, '');
  // 去掉所有 import / re-export 语句
  s = s.replace(/^import[\s\S]*?;\s*$/gm, '');
  s = s.replace(/^export\s*\{[^}]*\};?\s*$/gm, '');
  // 统一函数名：orig_X → X，export function X → function X
  s = s.replace(/^export\s+function\s+orig_/gm, 'function ');
  s = s.replace(/^export\s+function\s+/gm, 'function ');
  s = s.replace(/^function\s+orig_/gm, 'function ');
  return s.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
}

const a = bodyOnly(A);
const b = bodyOnly(B);

let diffs = [];
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  if ((a[i] || '') !== (b[i] || '')) {
    diffs.push({ line: i + 1, neu: (a[i] || '(无)').slice(0, 100), old: (b[i] || '(无)').slice(0, 100) });
    if (diffs.length >= 10) break;
  }
}

if (!diffs.length) {
  console.log(`函数体逐行一致（${a.length} 行）—— 加间接层没有改动任何实现`);
} else {
  console.log(`发现 ${diffs.length} 处差异：`);
  diffs.forEach((d) => console.log(`  #${d.line}\n     新: ${d.neu}\n     旧: ${d.old}`));
}

const fns = (s) => [...s.matchAll(/^function (\w+)\(/gm)].map((m) => m[1]).sort();
const fa = fns(a.join('\n'));
const fb = fns(b.join('\n'));
console.log(`\n函数数  新:${fa.length}  旧:${fb.length}`);
const onlyA = fa.filter((x) => !fb.includes(x));
const onlyB = fb.filter((x) => !fa.includes(x));
if (onlyA.length) console.log('  仅新有: ' + onlyA.join(', '));
if (onlyB.length) console.log('  仅旧有: ' + onlyB.join(', '));
if (!onlyA.length && !onlyB.length) console.log('  函数清单完全一致');

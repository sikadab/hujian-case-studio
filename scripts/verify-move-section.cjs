/* 上移/下移一节的验收：只跑纯函数，不开浏览器。
 * 要证明四件事：
 * ① 二级小节能和同章内相邻小节互换，且把内容一起带走；
 * ② 一级标题能整章互换，不会只搬标题把小节留在原地；
 * ③ 三级标题只在自己这一节内换，不会跨节、跨章；
 * ④ 已经在第一个/最后一个时原样返回（上层据此提示，而不是假报「已移动」）。
 */
const assert = require('node:assert');

const FIXTURE = [
  { id: 't', type: 'title', text: '题目' },
  { id: 'c1', type: 'h1', text: '1 章一' },
  { id: 's11', type: 'h2', text: '1.1 节一' },
  { id: 'p111', type: 'p', text: '段一' },
  { id: 's12', type: 'h2', text: '1.2 节二' },
  { id: 'p121', type: 'p', text: '段二' },
  { id: 'c2', type: 'h1', text: '2 章二' },
  { id: 's21', type: 'h2', text: '2.1 节一' },
  { id: 'h211', type: 'h3', text: '2.1.1' },
  { id: 'p211', type: 'p', text: '段三' },
  { id: 'h212', type: 'h3', text: '2.1.2' },
  { id: 'p212', type: 'p', text: '段四' },
  { id: 's22', type: 'h2', text: '2.2 节二' },
  { id: 'p221', type: 'p', text: '段五' },
];

const ids = (list) => list.map((b) => b.id);
const clone = () => FIXTURE.map((b) => ({ ...b }));

let pass = 0;
let fail = 0;
const results = [];

function check(name, fn) {
  try {
    fn();
    pass += 1;
    results.push(`PASS  ${name}`);
  } catch (err) {
    fail += 1;
    results.push(`FAIL  ${name}  — ${err.message}`);
  }
}

(async () => {
  const { moveSection } = await import('../assets/blocks.js');

  check('二级小节：下移和同章下一节互换，段落跟着走', () => {
    const out = moveSection(clone(), 's11', 1);
    assert.deepStrictEqual(ids(out).slice(2, 6), ['s12', 'p121', 's11', 'p111']);
    assert.strictEqual(out.length, FIXTURE.length, '块数不该变');
  });

  check('二级小节：上移和同章上一节互换', () => {
    const out = moveSection(clone(), 's12', -1);
    assert.deepStrictEqual(ids(out).slice(2, 6), ['s12', 'p121', 's11', 'p111']);
  });

  check('二级小节：章内第一个往上移，原样返回', () => {
    const src = clone();
    const out = moveSection(src, 's11', -1);
    assert.strictEqual(out, src, '应当返回同一个引用，方便上层判断没动');
  });

  check('二级小节：章内最后一个往下移，不跨到下一章', () => {
    const src = clone();
    const out = moveSection(src, 's12', 1);
    assert.strictEqual(out, src, 's12 是第一章最后一节，不能拖进第二章');
  });

  check('一级标题：整章互换，小节不被留在原地', () => {
    const out = moveSection(clone(), 'c1', 1);
    assert.deepStrictEqual(ids(out).slice(1, 4), ['c2', 's21', 'h211']);
    const at = ids(out).indexOf('c1');
    assert.deepStrictEqual(ids(out).slice(at, at + 5), ['c1', 's11', 'p111', 's12', 'p121'], '章一的四个块要整体跟过去');
    assert.strictEqual(out.length, FIXTURE.length);
  });

  check('一级标题：最后一章再往下移，原样返回', () => {
    const src = clone();
    const out = moveSection(src, 'c2', 1);
    assert.strictEqual(out, src);
  });

  check('三级标题：节内互换，段落跟着走', () => {
    const out = moveSection(clone(), 'h211', 1);
    assert.deepStrictEqual(ids(out).slice(8, 12), ['h212', 'p212', 'h211', 'p211']);
  });

  check('三级标题：节内最后一个往下移，不串到下一节', () => {
    const src = clone();
    const out = moveSection(src, 'h212', 1);
    assert.strictEqual(out, src, 'h212 后面是 2.2 节，不能拖过去');
  });

  check('三级标题：节内第一个往上移，原样返回', () => {
    const src = clone();
    const out = moveSection(src, 'h211', -1);
    assert.strictEqual(out, src);
  });

  check('二级小节：章内最后两节互换时，三级小标题留在自己那一节', () => {
    const out = moveSection(clone(), 's21', 1);
    assert.deepStrictEqual(ids(out).slice(7, 13), ['s22', 'p221', 's21', 'h211', 'p211', 'h212']);
  });

  check('非标题块：不做移动，原样返回', () => {
    const src = clone();
    assert.strictEqual(moveSection(src, 'p111', 1), src);
  });

  check('不存在的 id：原样返回', () => {
    const src = clone();
    assert.strictEqual(moveSection(src, 'nope', 1), src);
  });

  results.forEach((line) => console.log(line));
  console.log(`\n通过 ${pass} / ${pass + fail}`);
  if (fail) process.exit(1);
})();

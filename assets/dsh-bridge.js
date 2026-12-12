/**
 * 护见 → DSH 打包台的桥。
 *
 * 只在地址带 ?dsh-pack=1 时激活：把本机的补丁与扩展包（连同启用状态）交给打开
 * 这个窗口的父页面，父页面收完会把自己关掉。正常打开护见时这个文件什么都不做。
 *
 * 为什么需要它：DSH 和护见不同源，读不到护见的 localStorage；只能由护见这一侧
 * 主动把数据 postMessage 出去。传的是源码文本和结构化数据，不执行任何内容。
 */
import { loadPatches } from './patch.js';
import { loadPacks, loadModState } from './mods.js';

const KEY = '__hujian-pack';

const params = new URLSearchParams(location.search);
if (params.get('dsh-pack') === '1') start();

/** 只挑可移植字段，别把内部状态一起送出去 */
function snapshot() {
  const modState = loadModState();

  const patches = loadPatches().map((p) => ({
    api: p.api || 1,
    id: String(p.id || ''),
    name: p.name || String(p.id || '未命名补丁'),
    version: p.version || '',
    author: p.author || '',
    notes: p.notes || '',
    fingerprint: p.fingerprint || '',
    accepted: p.accepted !== false,
    enabled: p.enabled !== false,
    source: typeof p.source === 'string' ? p.source : ''
  }));

  const mods = loadPacks().map((m) => ({
    api: m.api || 1,
    id: String(m.id || ''),
    name: m.name || String(m.id || '未命名扩展包'),
    version: m.version || '',
    author: m.author || '',
    notes: m.notes || '',
    enabled: modState[m.id] !== false,
    diagnoses: Array.isArray(m.diagnoses) ? m.diagnoses : [],
    references: Array.isArray(m.references) ? m.references : [],
    measures: Array.isArray(m.measures) ? m.measures : []
  }));

  return { patches, mods };
}

function deliver() {
  const opener = window.opener;
  if (!opener || opener.closed) return false;
  const payload = {
    format: 'hujian-pack-bundle',
    version: 1,
    exportedAt: new Date().toISOString(),
    source: { address: location.origin, capturedAt: new Date().toISOString() },
    ...snapshot()
  };
  // 父窗口是 DSH 的页面，来源可能不止一个端口；这里只送数据，不接收指令
  opener.postMessage({ [KEY]: 'snapshot', payload }, '*');
  return true;
}

function hint(text) {
  const box = document.createElement('div');
  box.setAttribute('data-hujian-pack-hint', '');
  box.style.cssText = [
    'position:fixed', 'left:16px', 'right:16px', 'bottom:16px', 'z-index:2147483647',
    'padding:12px 14px', 'border-radius:8px', 'font:13px/1.6 system-ui,sans-serif',
    'background:#1f2328', 'color:#fff', 'box-shadow:0 6px 24px rgba(0,0,0,.24)'
  ].join(';');
  box.textContent = text;
  document.body.appendChild(box);
}

function start() {
  let delivered = false;

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data[KEY] !== 'pull') return;
    delivered = deliver() || delivered;
  });

  // 父窗口可能在 ping 之前就已经准备好；先主动送一次，之后按 ping 重送
  const tryDeliver = () => {
    if (deliver()) {
      delivered = true;
      return true;
    }
    return false;
  };
  if (!tryDeliver()) {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tryDeliver() || tries > 20) clearInterval(timer);
    }, 500);
    setTimeout(() => {
      if (delivered) return;
      hint('这个页面是给「护见打包台」供数的：请从 DSH 右侧栏的打包台点「从护见抓取」打开它。');
    }, 1600);
  }
}

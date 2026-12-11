/* 「装成 App」的最小实现。
 *
 * 分成两件事：
 *   1. Service Worker —— 让页面在断网时也能打开（内核在 sw.js）。
 *   2. 安装提示 —— Chrome/Edge 支持 beforeinstallprompt；Safari 只认
 *      「添加到主屏幕」，没有可编程入口，只能给文字指引。
 *
 * 这个文件不依赖任何其它模块，避免启动顺序问题：装不上 App 也绝不能影响出报告。
 */

let deferredPrompt = null;
let installedThisSession = false;

/** 在 boot 时调用一次即可；重复调用无副作用 */
export function initPwa() {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (event) => {
    // 拦下来，改成用户主动点「安装」，而不是浏览器自己弹一条横幅
    event.preventDefault();
    deferredPrompt = event;
    syncInstallHints();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedThisSession = true;
    syncInstallHints();
  });

  if (!('serviceWorker' in navigator)) return;
  // 只在 http(s) 下注册；直接双击 index.html（file://）不可能有 SW
  if (!/^https?:$/.test(location.protocol)) return;

  const register = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      /* 注册失败只意味着没有离线能力，不影响使用 */
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/** 是否是「已经装过、以独立窗口运行」的状态 */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
  // iOS Safari 的老字段
  return window.navigator.standalone === true;
}

/** 现在能不能直接调起安装弹窗 */
export function canInstall() {
  return Boolean(deferredPrompt);
}

/** 装不上时给用户看的替代路径 */
export function installHint() {
  if (isStandalone() || installedThisSession) return '已作为独立应用运行。';
  // 浏览器只在「安全上下文」里给安装入口：localhost 算，http 的局域网地址不算
  if (!window.isSecureContext) {
    return '当前是 http 地址，浏览器不允许安装。双击「启动-HTTPS.cmd」用 https 打开就能装。';
  }
  if (canInstall()) return '点下面的按钮，把这个页面装到桌面或开始菜单。';
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return '在 Safari 里点「分享」→「添加到主屏幕」，就会像 App 一样全屏打开。';
  }
  if (/Android/i.test(navigator.userAgent)) {
    return '在 Chrome 菜单里点「添加到主屏幕」或「安装应用」。';
  }
  return '用 Chrome / Edge 打开时会出现安装入口；也可以把它固定到任务栏当独立窗口用。';
}

/** 调起安装弹窗：返回 'accepted' / 'dismissed' / 'unavailable' */
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  deferredPrompt.prompt();
  let outcome = 'dismissed';
  try {
    const choice = await deferredPrompt.userChoice;
    outcome = choice?.outcome || 'dismissed';
  } catch (e) {
    outcome = 'dismissed';
  }
  deferredPrompt = null;
  syncInstallHints();
  return outcome;
}

/** 页面重绘后刷新安装状态文案（设置页里有对应节点时才动） */
function syncInstallHints() {
  const hint = document.getElementById('pwa-install-hint');
  if (hint) hint.textContent = installHint();
  const btn = document.getElementById('pwa-install-btn');
  if (btn) btn.disabled = !canInstall();
}

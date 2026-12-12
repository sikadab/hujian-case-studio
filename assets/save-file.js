/* 护见 · 个案生产机 — 文件落地
 *
 * 为什么要单独一个模块：
 *   浏览器里 <a download> 就够了，但装成 App 后跑在 Android WebView 里，
 *   WebView 不处理 blob: 链接的下载，点「导出 Word」会静默无反应。
 *   所以打包装成 App 时改走 Filesystem 写缓存 + 系统分享面板，
 *   用户可以直接存到「下载」或发给同事。浏览器行为保持不变。
 */

/** 是否运行在 Capacitor 原生壳里（浏览器里为 false） */
export function isNativeApp() {
  const cap = window.Capacitor;
  return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
}

/**
 * 把 Blob 存到用户设备上。
 * @returns {'downloaded'|'shared'|'saved'} 实际走的路径，调用方据此提示用户
 */
export async function saveBlobAs(blob, filename) {
  if (isNativeApp()) {
    const cap = window.Capacitor;
    const fs = cap.Plugins && cap.Plugins.Filesystem;
    if (fs) {
      const base64 = await blobToBase64(blob);
      // 写应用缓存目录：不需要存储权限，又能通过 FileProvider 交给系统分享
      const { uri } = await fs.writeFile({ path: filename, data: base64, directory: 'CACHE' });
      const share = cap.Plugins && cap.Plugins.Share;
      if (share) {
        await share.share({ title: filename, files: [uri] });
        return 'shared';
      }
      return 'saved';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
  return 'downloaded';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

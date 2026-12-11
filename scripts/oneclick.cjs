/**
 * 一键使用：起本地服务 →（有 cloudflared 就打公网地址）→ 生成二维码 → 打开「启动页」。
 *
 * 设计取舍：
 * - 公网地址是加分项，不是前提。cloudflared 找不到、下不来、连不上，都直接退回局域网，
 *   二维码照给，不阻塞使用。
 * - 局域网走 http：手机浏览器同样能「添加到主屏幕」，只是没有离线缓存；
 *   不需要装证书，比自签 https 少一步，更适合「点开即用」。
 *
 * 用法：node scripts/oneclick.cjs    （或双击 一键使用.cmd）
 * 退出：Ctrl+C，服务和隧道一起收掉。
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const TOOLS = path.resolve(ROOT, '..', 'tmp', 'tools');
const PAGE = path.join(ROOT, '.启动页.html');
const QR = path.join(ROOT, '.启动页-qr.png');
const PY_CANDIDATES = [
  process.env.HJ_PYTHON,
  path.join(os.homedir(), '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe'),
  'python'
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 找局域网 IP。
 * 直接取第一个 IPv4 会拿到 VirtualBox / Hyper-V / 模拟器 的虚拟网卡（在这台机器上是 192.168.56.1），
 * 手机根本连不上。所以先问系统「默认路由走哪块网卡」，再按名字给其余网卡打分。
 */
function defaultRouteIP() {
  try {
    const r = spawnSync('route', ['print', '-4'], { encoding: 'utf8', timeout: 8000 });
    if (r.status !== 0) return null;
    for (const line of String(r.stdout || '').split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      // 0.0.0.0  0.0.0.0  <网关>  <本机IP>  <metric>
      if (cols.length >= 5 && cols[0] === '0.0.0.0' && cols[1] === '0.0.0.0') {
        const ip = cols[3];
        if (/^\d+\.\d+\.\d+\.\d+$/.test(ip) && ip !== '0.0.0.0') return ip;
      }
    }
  } catch {}
  return null;
}

function lanIPs() {
  const all = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const n of list || []) {
      if (n.family !== 'IPv4' || n.internal) continue;
      if (n.address.startsWith('169.254.')) continue; // 没拿到 DHCP 的自分配地址
      all.push({ name, ip: n.address });
    }
  }

  const score = ({ name, ip }) => {
    let s = 0;
    if (/virtualbox|vmware|hyper-?v|vethernet|loopback|tap|tun|vpn|docker|wsl|memu|bluestacks|virtual/i.test(name)) s -= 100;
    if (/wi-?fi|wlan|无线|以太网|ethernet|本地连接/i.test(name)) s += 10;
    if (ip.startsWith('192.168.')) s += 3;
    else if (ip.startsWith('10.')) s += 2;
    else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) s += 1;
    return s;
  };

  const preferred = defaultRouteIP();
  all.sort((a, b) => {
    if (a.ip === preferred) return -1;
    if (b.ip === preferred) return 1;
    return score(b) - score(a);
  });
  return all.map((x) => x.ip);
}

/** 真能跑才算找到：半截下载（EFTYPE）、损坏文件、同名假文件都会被这里挡掉 */
function isRealBinary(p) {
  try {
    const r = spawnSync(p, ['--version'], { encoding: 'utf8', timeout: 8000 });
    const text = String(r.stdout || '') + String(r.stderr || '');
    return r.status === 0 && /cloudflared version/i.test(text);
  } catch {
    return false;
  }
}

/** 找 cloudflared：环境变量 → tmp/tools → PATH → 常见安装目录 */
function findCloudflared() {
  const candidates = [
    process.env.HJ_CLOUDFLARED,
    path.join(TOOLS, 'cloudflared.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe'
  ].filter(Boolean);

  const which = spawnSync('where', ['cloudflared'], { encoding: 'utf8' });
  if (which.status === 0) {
    for (const line of String(which.stdout || '').split(/\r?\n/)) {
      const t = line.trim();
      if (t) candidates.push(t);
    }
  }

  for (const c of candidates) {
    if (fs.existsSync(c) && isRealBinary(c)) return c;
  }
  return null;
}

/** 二维码很小是正常的（色块重复、PNG 压得动），所以只校验 PNG 头和尺寸，不按文件大小猜 */
function isGoodPNG(p) {
  try {
    const fd = fs.openSync(p, 'r');
    const head = Buffer.alloc(33);
    fs.readSync(fd, head, 0, 33, 0);
    fs.closeSync(fd);
    const sig = head.slice(0, 8).toString('hex');
    if (sig !== '89504e470d0a1a0a') return false;
    const w = head.readUInt32BE(16);
    const h = head.readUInt32BE(20);
    return w >= 200 && h >= 200;
  } catch {
    return false;
  }
}

function makeQR(text) {
  try { if (fs.existsSync(QR)) fs.unlinkSync(QR); } catch {}
  for (const py of PY_CANDIDATES) {
    try {
      const r = spawnSync(py, ['-c', `
import qrcode, sys
img = qrcode.make(sys.argv[1]).resize((360, 360))
img.save(sys.argv[2])
`, text, QR], { stdio: 'ignore', timeout: 20000 });
      if (r.status === 0 && fs.existsSync(QR) && isGoodPNG(QR)) return true;
    } catch {}
  }
  return false;
}

function writePage(url, publicMode, localUrl) {
  const hasQR = fs.existsSync(QR);
  const qrTag = hasQR
    ? `<img class="qr" src=".启动页-qr.png?t=${Date.now()}" alt="扫码打开" />`
    : '<p class="warn">二维码没生成出来，把下面的地址发到手机上打开也一样。</p>';
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<title>护见 · 已就绪</title>
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         background:#f7f7f5; color:#1c2620; padding:28px;
         font:16px/1.7 "Microsoft YaHei","PingFang SC",system-ui,sans-serif; }
  .card { width:min(680px,100%); background:#fff; border:1px solid #e3e3dd; border-radius:16px;
          padding:34px 38px; box-shadow:0 18px 50px rgba(20,30,25,.08); }
  .brand { display:flex; align-items:center; gap:10px; margin:0 0 18px; }
  .logo { width:34px; height:34px; border-radius:9px; background:#1f3a2e; color:#fff;
          display:flex; align-items:center; justify-content:center; font-size:17px; font-weight:700; }
  .brand b { font-size:15px; letter-spacing:.02em; }
  .brand span { color:#8a938d; font-size:13px; }
  h1 { margin:0 0 4px; font-size:21px; letter-spacing:.02em; }
  .sub { color:#5f6b64; font-size:14px; margin:0 0 22px; }
  .qr { display:block; width:280px; height:280px; margin:0 auto 16px; border-radius:12px; border:1px solid #e3e3dd; }
  .url { display:block; text-align:center; font-size:18px; font-weight:600; color:#1f6b4a;
         word-break:break-all; text-decoration:none; margin:0 0 24px; }
  ol { margin:0 0 4px; padding-left:1.3em; }
  li { margin:7px 0; }
  .row { display:flex; gap:10px; flex-wrap:wrap; margin:22px 0 0; }
  .btn { flex:1 1 180px; display:inline-flex; align-items:center; justify-content:center;
         padding:11px 16px; border-radius:9px; text-decoration:none; font-size:15px; font-weight:600;
         background:#2f7d5a; color:#fff; border:1px solid #2f7d5a; }
  .btn.ghost { background:#fff; color:#2f7d5a; }
  .note { margin-top:20px; padding:13px 15px; background:#f2f7f3; border-left:3px solid #2f7d5a;
          border-radius:8px; font-size:13.5px; color:#38493f; line-height:1.75; }
  .note b { color:#1f3a2e; }
  .warn { color:#8a5a12; background:#fdf6e8; padding:12px 14px; border-radius:8px; }
</style></head><body>
  <div class="card">
    <div class="brand"><div class="logo">护</div><b>护见</b><span>个案生产机</span></div>
    <h1>${publicMode ? '手机扫这个码就能用' : '手机扫码打开（同一 WiFi）'}</h1>
    <p class="sub">${publicMode
      ? '公网地址，手机在哪都能打开；打开一次后可离线使用。'
      : '手机需要和这台电脑连同一个 WiFi。不用装证书，扫码就能开。'}</p>
    ${qrTag}
    <a class="url" href="${url}" target="_blank" rel="noreferrer">${url}</a>
    <ol>
      <li>手机扫上面的码（用相机或微信都行）</li>
      <li>浏览器右上角菜单点「添加到主屏幕」</li>
      <li>以后点桌面图标直接进，像 App 一样</li>
    </ol>
    <div class="row">
      <a class="btn" href="${localUrl}">在电脑上使用</a>
    </div>
    <div class="note">
      ${publicMode
        ? '这个公网地址只在当前这台电脑开着的时候有效；关掉窗口就失效。想长期有效用，见 <b>DEPLOY.md</b> 里挑一个托管。'
        : '手机第一次打不开，多半是 Windows 防火墙拦了：在弹出的提示里允许「专用网络」即可。'}
      <br />换台手机/换网络时，这个窗口里的二维码会变，重新扫一次就好。
    </div>
  </div>
</body></html>`;
  fs.writeFileSync(PAGE, html, 'utf8');
}

function openFile(p) {
  try {
    spawn('cmd', ['/c', 'start', '', p], { detached: true, stdio: 'ignore' }).unref();
  } catch {}
}

function waitForServer(child) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => resolve(4173), 15000);
    child.stdout.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
    child.on('exit', (code) => {
      if (!buf.match(/http:\/\/127\.0\.0\.1:(\d+)/)) {
        clearTimeout(timer);
        reject(new Error(`本地服务没能起来（node 退出码 ${code}）`));
      }
    });
  });
}

function startTunnel(bin, port, onUrl) {
  let child;
  try {
    child = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch {
    return null;
  }
  let buf = '';
  const onData = (d) => {
    buf += d.toString();
    const m = buf.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m && !child.__got) { child.__got = true; onUrl(m[0]); }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('error', () => {});
  return child;
}

/** 按协议选 http / https —— 之前固定用 http.get 打 https 地址，永远失败 */
function probe(url, timeout = 12000) {
  return new Promise((resolve) => {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, { timeout, headers: { 'user-agent': 'hujian-oneclick' } }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 400);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

(async () => {
  console.log('');
  console.log('  护见 · 一键使用');
  console.log('  ─────────────────────────────');

  let port;
  const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (d) => process.stderr.write(d));
  try {
    port = await waitForServer(server);
  } catch (e) {
    console.log(`\n  启动失败：${e.message}`);
    console.log('  请确认已安装 Node.js（https://nodejs.org），然后重试。\n');
    await sleep(20000);
    process.exit(1);
  }

  const localUrl = `http://127.0.0.1:${port}`;
  console.log(`  本机服务已起：${localUrl}`);

  const ips = lanIPs();
  const lanUrl = ips.length ? `http://${ips[0]}:${port}` : localUrl;

  const bin = findCloudflared();
  let publicUrl = null;
  let tunnel = null;
  if (bin) {
    console.log('  正在申请公网地址（cloudflared 快速隧道，不用账号）…');
    publicUrl = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 40000);
      const t = startTunnel(bin, port, async (u) => {
        clearTimeout(timer);
        const ok = await probe(u);
        if (!ok) { try { t.kill(); } catch {} }
        resolve(ok ? u : null);
      });
      tunnel = t;
      if (!t) { clearTimeout(timer); resolve(null); }
    });
    if (!publicUrl) console.log('  公网地址没打通，改用局域网地址。');
  } else {
    console.log('  没找到 cloudflared，直接用局域网地址。');
  }

  const target = publicUrl || lanUrl;
  const publicMode = !!publicUrl;
  console.log(publicMode ? `  公网地址：${publicUrl}` : `  局域网地址：${lanUrl}`);
  console.log('');

  const qrOk = makeQR(target);
  writePage(target, publicMode, localUrl);
  if (!process.env.HJ_NO_OPEN) openFile(PAGE);

  console.log(qrOk ? '  已打开「启动页」，手机扫上面的二维码即可。' : '  已打开「启动页」（二维码没生成，地址可以直接发到手机上）。');
  console.log('  按 Ctrl+C 结束（会一并关掉服务和隧道）。');
  console.log('');

  const stop = () => {
    try { server.kill(); } catch {}
    try { tunnel && tunnel.kill(); } catch {}
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('exit', () => { try { tunnel && tunnel.kill(); } catch {} });
})();

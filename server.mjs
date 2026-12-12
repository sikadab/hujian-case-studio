import http from 'node:http';
import https from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
// 不写死 0.0.0.0：tunnelmole / serveo 这类隧道连的是 localhost，
// 会先解析到 ::1，只绑 IPv4 就返回 502。留空让 Node 绑双栈（:: 同时收 IPv4）。
const HOST = process.env.HOST || '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.manifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  // 安卓包：给对的类型，手机点链接才会直接进安装器，而不是当成未知文件
  '.apk': 'application/vnd.android.package-archive'
};

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((nic) => nic && nic.family === 'IPv4' && !nic.internal)
    .map((nic) => nic.address);
}

// 端口被占用时自动往后找，避免「重启一下就打不开了」
async function listenWithFallback(server, startPort) {
  for (let port = startPort; port < startPort + 20; port += 1) {
    try {
      await new Promise((resolve, reject) => {
        const onError = (error) => {
          server.removeListener('listening', onListening);
          reject(error);
        };
        const onListening = () => {
          server.removeListener('error', onError);
          resolve();
        };
        server.once('error', onError);
        server.once('listening', onListening);
        if (HOST) server.listen(port, HOST);
        else server.listen(port);
      });
      return port;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      console.log(`端口 ${port} 已被占用，尝试 ${port + 1} …`);
    }
  }
  throw new Error(`${startPort} 起连续 20 个端口都被占用`);
}

const handler = async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const relative = normalize(pathname).replace(/^([/\\])+/, '');
    const filePath = join(ROOT, relative);
    if (!filePath.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    const info = await stat(filePath);
    if (info.isDirectory()) {
      res.writeHead(302, { Location: `${url.pathname.replace(/\/?$/, '/')}index.html` });
      res.end();
      return;
    }
    const body = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(body);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } else {
      console.error(error);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal server error');
    }
  }
};

/* http / https 两种模式共用同一个 handler。
 * https 是为了让局域网地址也算「安全上下文」—— Service Worker 和「装成 App」
 * 都只在安全上下文里可用，http://192.168.x.x 不算，https:// 算。 */
const USE_HTTPS = process.env.HJ_HTTPS === '1' || process.argv.includes('--https');
const CERT_DIR = join(ROOT, '.certs');
const certFile = join(CERT_DIR, 'hujian-cert.pem');
const keyFile = join(CERT_DIR, 'hujian-key.pem');

let server;
if (USE_HTTPS) {
  let key;
  let cert;
  try {
    [key, cert] = await Promise.all([readFile(keyFile, 'utf8'), readFile(certFile, 'utf8')]);
  } catch {
    console.error('');
    console.error('  没找到 .certs 下的证书。先在命令行跑一次：');
    console.error('');
    console.error('    pwsh -File scripts\\make-cert.ps1');
    console.error('');
    console.error('  生成后再启动 https。');
    console.error('');
    process.exit(1);
  }
  server = https.createServer({ key, cert }, handler);
} else {
  server = http.createServer(handler);
}
const SCHEME = USE_HTTPS ? 'https' : 'http';

const startPort = Number(process.env.PORT || (USE_HTTPS ? 4174 : 4173));
const port = await listenWithFallback(server, startPort);

console.log('');
console.log('  护见 · 护理个案工坊已启动');
console.log('');
console.log(`  本机访问   ${SCHEME}://127.0.0.1:${port}`);
lanAddresses().forEach((ip) => {
  console.log(`  局域网访问 ${SCHEME}://${ip}:${port}   （同一 WiFi 下的手机 / 平板可打开）`);
});
if (port !== startPort) {
  console.log('');
  console.log(`  注意：默认端口 ${startPort} 被占用，已改用 ${port}。`);
}
console.log('');
console.log('  按 Ctrl+C 停止。');
console.log('');

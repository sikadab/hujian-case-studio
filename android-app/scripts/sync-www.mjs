import { cp, mkdir, rm, readdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = join(HERE, '..', '..');
const WWW = join(SITE, 'android-app', 'www');
const FILES = ['index.html', 'manifest.webmanifest', 'sw.js', '.nojekyll'];

await rm(WWW, { recursive: true, force: true });
await mkdir(WWW, { recursive: true });
for (const f of FILES) {
  try { await cp(join(SITE, f), join(WWW, f)); } catch { /* 可选文件缺失就跳过 */ }
}
await cp(join(SITE, 'assets'), join(WWW, 'assets'), { recursive: true });
const files = (await readdir(WWW, { recursive: true })).length;
console.log(`www 同步完成：${files} 个条目`);

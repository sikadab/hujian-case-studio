# 部署到公网 + 打包成 APK

目标：让手机**第一次**也不用连你的电脑、不用同一个 WiFi，之后永远离线可用。

现在手上有三条已验证的事实（不是推测）：

- 站内所有引用都是相对路径（`assets/…`、`./sw.js`、manifest 的 `start_url` 是 `./index.html`），
  所以放在**子路径**下也能跑，GitHub Pages 的 `/<仓库名>/` 和 Cloudflare 的根路径都行。
- Service Worker 缓存 27 条，断网后重载、生成报告、导出 Word 全部通过（实测 104,749 字节的 docx）。
- 所以只需要一个**公网 HTTPS 地址**，剩下的浏览器自己处理。

---

## 一、公网托管（先做这步）

### 方案对比

| 方案 | 网址长什么样 | 源码要公开吗 | 免费 | 适合 |
|---|---|---|---|---|
| **Cloudflare Pages** | `https://<项目名>.pages.dev` | 不用（可拖拽直传） | 是 | 推荐，国内访问相对稳 |
| **GitHub Pages** | `https://<用户名>.github.io/<仓库名>/` | 公开仓库免费；私有仓库要 Pro | 是 | 已经用 git 管理，想要"推一下就上线" |
| **Netlify** | `https://<站点名>.netlify.app` | 不用 | 是 | 拖拽上传，和 Cloudflare 类似 |
| **Vercel** | `https://<项目名>.vercel.app` | 不用 | 是 | 同上 |
| **腾讯云 CloudBase / 阿里云 OSS** | 自己的域名或平台域名 | 不用 | 有免费额度/按量 | 要国内稳定、能备案 |

官方入口：

- Cloudflare Pages：https://developers.cloudflare.com/pages/
- Cloudflare 直传（拖文件夹）：https://developers.cloudflare.com/pages/get-started/direct-upload/
- GitHub Pages：https://docs.github.com/en/pages
- Netlify：https://docs.netlify.com/
- Vercel：https://vercel.com/docs
- 腾讯云 CloudBase 静态托管：https://cloud.tencent.com/product/tcb
- 阿里云 OSS 静态网站：https://help.aliyun.com/zh/oss/user-guide/host-a-static-website

### 路线 A：Cloudflare Pages 拖拽直传（最快，不公开源码）

1. 用我打包好的 `护见-公网部署包.zip`，解压得到 `index.html` / `manifest.webmanifest` / `sw.js` / `.nojekyll` / `assets/`
2. 打开 https://dash.cloudflare.com/ 注册（免费），左侧 **Workers & Pages → Create → Pages → Upload assets**
3. 项目名填 `hujian`（决定网址），把上面那堆文件拖进去 → Deploy
4. 得到 **https://hujian.pages.dev**（名字被占用会自动加后缀）
5. 手机开这个网址 → 装成 App

命令行版（装了 Node 之后）：

```bat
npx wrangler pages deploy dist --project-name=hujian
```

再绑自己的域名：该项目的 **Custom domains** 里加一条，CNAME 指过去即可，https 自动签。

### 路线 B：GitHub Pages（推一下就自动发布）

仓库里已经放好 `.github/workflows/pages.yml`，推上去就自动发布，不用手动上传。

1. 在 https://github.com/new 建仓库，名字建议 `hujian-case-studio`，**Public**（私有仓库开 Pages 要 GitHub Pro）
2. 本地加远端并推：

```bat
git remote add origin https://github.com/<你的用户名>/hujian-case-studio.git
git push -u origin main
```

3. 仓库 **Settings → Pages → Build and deployment → Source 选「GitHub Actions」**
4. 等 Actions 跑完，网址是 **https://<你的用户名>.github.io/hujian-case-studio/**
5. 手机开这个网址 → 装成 App

工作流只把 `index.html`、`manifest.webmanifest`、`sw.js`、`.nojekyll`、`assets/` 复制进产物，
`scripts/`、`README.md`、`.certs/` 都不会上线。

> 注意：Pages 是公开的，仓库里的代码谁都能看。这个项目没有密钥（LLM Key 存在用户自己的浏览器里），
> 但如果你不想公开源码，就走路线 A。

### 路线 C：Netlify / Vercel 拖拽

- Netlify：https://app.netlify.com/drop —— 直接把 `dist` 文件夹拖进去
- Vercel：https://vercel.com/new —— 选「Deploy without git」，上传 `dist`

两个都是 `https://<名字>.netlify.app` / `https://<名字>.vercel.app`。

---

## 二、打包成 APK

前提：**先完成第一步**，因为这几个工具都要一个「能公网访问的 HTTPS 网址」去分析你的 manifest。

### 方案对比

| 方案 | 产出 | 要装什么 | 难度 |
|---|---|---|---|
| **PWABuilder** | 签名好的 `.apk` / `.aab`（可直接安装、可上架） | 什么都不用装，纯网页 | ★ |
| **Bubblewrap CLI** | 自己构建的 APK，能控制版本号/签名 | Node + JDK + Android SDK | ★★ |
| **Capacitor** | Android Studio 工程，能加原生能力（相机、文件、推送） | Android Studio | ★★★ |

官方链接：

- PWABuilder：https://www.pwabuilder.com
- PWABuilder 安卓文档：https://docs.pwabuilder.com/#/builder/android
- Bubblewrap：https://github.com/GoogleChromeLabs/bubblewrap
- Capacitor：https://capacitorjs.com/docs

### 路线 A：PWABuilder（推荐先试）

1. 打开 https://www.pwabuilder.com
2. 输入你的公网网址（如 `https://hujian.pages.dev`），点 Start
3. 它会读 `manifest.webmanifest`，给出 Android / Windows 等包
4. Android → **Generate Package**（包名可改成 `com.<你>.hujian`）
5. 下载 zip，里面就是签名好的 **`.apk`** 和上架 Google Play 用的 `.aab`
6. 把 apk 发到手机安装（安卓要允许「安装未知来源应用」）

要求：Android 7.0（API 24）及以上。装完就是普通应用图标，没有地址栏。

### 路线 B：Bubblewrap（想自己控制版本号和签名）

```bat
npm i -g @bubblewrap/cli
bubblewrap init --manifest https://hujian.pages.dev/manifest.webmanifest
bubblewrap build
```

第一次会问你版本号、包名、签名信息（也可以让它自动生成密钥）。
要上架就用 `bubblewrap build` 产出的 `.aab`。

### 路线 C：Capacitor（以后要加相机、文件、推送再做）

```bat
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init 护见 com.you.hujian --web-dir=dist
npx cap add android
npx cap open android     :: 需要装 Android Studio 和 JDK
```

把 `dist/` 当成本地资源打进 APK 的话，连网都不用——但那样就失去了「更新网页即更新 App」的好处。
本项目建议仍然让它指向公网地址。

---

## 三、更新流程（上线之后）

改了代码要上线：

```bat
:: 1. 升 Service Worker 版本号，否则老用户缓存里还是旧壳
::    改 sw.js 里的 VERSION = 'v1' -> 'v2'
:: 2. 提交流程
git add -A && git commit -m "说明" && git push

:: 3A. GitHub Pages：push 完自动跑 Actions，等 1~2 分钟
:: 3B. Cloudflare：重新拖一次，或
npx wrangler pages deploy dist --project-name=hujian
```

APK 不用重打——它是壳，打开时加载的是线上页面。只有在改**图标、名称、权限**时才需要重新生成 APK。

---

## 四、我这边能代做的

| 你要做的 | 我能做的 |
|---|---|
| 建好空仓库，给我一个 PAT（勾 `repo` + `workflow`） | 配远端、推代码、开 Pages、盯 Actions 跑完、把网址给你 |
| 注册 Cloudflare，给我 API Token | 用 wrangler 直接部署，把 `*.pages.dev` 网址给你 |
| 什么都不给 | 你现在就有 `护见-公网部署包.zip`，拖进 Cloudflare 5 分钟搞定 |

PAT 只在当次命令里用，别贴在聊天里；更稳的做法是你自己在本地跑我写好的那几条命令。

---

## 五、上线后验证清单

- [ ] 电脑打开公网网址，`Ctrl+Shift+I → Application → Service Workers` 能看到 activated
- [ ] Manifest 面板显示「护见」和 192/512 图标，地址栏出现安装按钮
- [ ] 手机打开同一网址 → 安装 → 桌面出现图标
- [ ] 手机开飞行模式，点图标 → 能打开 → 填示例 → 生成 → 导出 Word
- [ ] 用另一台设备访问，确认不是只在自己电脑上能开

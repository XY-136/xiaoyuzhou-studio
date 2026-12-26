# 小宇宙 Studio · 轻量播客逐字稿与 AI 讨论工作台

一个**零依赖、极轻量**的小宇宙播客逐字稿提取与阅读工作台，支持 **Cloudflare Workers 一键免费部署** 与 **本地 Python 运行**，专为“**1 秒拿到官方逐字稿 → 喂给 AI 深度讨论**”打造，同时适配 **电脑端** 与 **安卓 / iOS 手机端**。

> 任何访客点击下方按钮，均可 0 元一键部署到他们自己的 Cloudflare 账号：
>
> [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/XY-136/xiaoyuzhou-studio)

---

## 核心特性

- **1 秒直出官方逐字稿**：复用你本人小宇宙账号可见的官方逐字稿（带精确时间戳），免本地算力与 ASR 耗时。
- **双模式安全鉴权（代码开源、凭证分离）**：
  - **站长口令模式**：在 Cloudflare Secrets 配置 `OWNER_PASSWORD` + `OWNER_REFRESH_TOKEN`，你自己在手机/电脑输一次口令即可永久免填 Token。
  - **访客自带 Token（BYO-Token）**：公开网址可放心分享给他人——访客填入他自己的 Token，仅保存在其浏览器 `localStorage`，服务器不存储任何访客凭证。
- **一键喂给 AI 讨论**：自动拼接「AI 深度讨论引导词 + 节目元信息 + Shownotes + 可选精选热评 + 分段带时间戳逐字稿」，一键复制或导出 `.md`。
- **时间戳联动播放**：点击任意逐字稿段落直接跳转对应音频时间点，支持倍速与跟随高亮。
- **安卓手机极速工作流**：
  - 支持 **PWA 安装 + 原生系统分享菜单（Web Share Target）**——无需额外软件，在小宇宙 App 点「分享 → 小宇宙 Studio」自动解析并拉取全文。
  - 提供 `/api/quick` 快捷接口，配合 **HTTP Shortcuts** 或 **iOS 快捷指令** 可做到不切界面 2 秒将全文直接写入剪贴板。

---

## 一、零成本部署到 Cloudflare Workers（无需安装 Node.js）

1. 将本仓库推送到你自己的 GitHub 仓库（公开或私有均可，`.gitignore` 已屏蔽本地凭证与缓存）。
2. 打开 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository**，选择你的 GitHub 仓库。
   - Build command：留空（纯零构建 ES Module）
   - Deploy command：`npx wrangler deploy`（Cloudflare 默认）
3. 部署完成后，进入该 Worker 的 **Settings → Variables and Secrets**，以 **Secret（加密）** 类型添加：
   - `OWNER_PASSWORD`：你自己设定的访问口令（如一串强密码）
   - `OWNER_REFRESH_TOKEN`：你自己的小宇宙 `x-jike-refresh-token`
   - *(可选)* 在 **Bindings** 中绑定一个名为 `XYZ_KV` 的 KV Namespace，用于持久化自动刷新后的 Token（不绑也能正常运行）。
4. **绑定你自己的域名**：进入 Worker 的 **Settings → Domains & Routes → Add → Custom Domain**，填入子域名（例如 `xyz.yourdomain.com`），约 30 秒自动签发 HTTPS 证书，国内手机和电脑即可稳定访问！

---

## 二、手机端与电脑端最顺畅用法

### 1. 安卓手机：原生「分享菜单」一键提取（零额外 App，推荐）
1. 用安卓 **Chrome / Edge** 打开 `https://xyz.yourdomain.com`。
2. 点右上角「配置凭证」→ 输入你的 `OWNER_PASSWORD` 解锁一次。
3. 点浏览器菜单 → **「安装应用 / 添加到主屏幕」**。
4. 以后在 **小宇宙 App** 看到任何想讨论的单集 → 点 **分享 → 小宇宙 Studio** → 自动 1 秒拉出全文 → 点 **「✨ 复制给 AI 讨论」** → 切去 DeepSeek / 豆包 / ChatGPT / Claude / Gemini 粘贴开聊！

### 2. 安卓手机进阶：后台无感直接塞进剪贴板（HTTP Shortcuts）
1. 安装开源免费的 **HTTP Shortcuts**。
2. 新建快捷方式，在「共享菜单」中开启接收共享文本，创建一个变量 `shared_text`（类型：接收共享文本）。
3. 请求配置：
   - Method：`GET`
   - URL：`https://xyz.yourdomain.com/api/quick?prompt=1&comments=1&url={shared_text}`
   - Request Header：`X-Owner-Password: 你的OWNER_PASSWORD`
4. 响应处理选 **「复制到剪贴板」** 并勾选提示通知。以后小宇宙点分享 → 选这条快捷方式，不切页面 1 秒钟整篇逐字稿直接进剪贴板！

### 3. 电脑端用法
- 直接打开 `https://xyz.yourdomain.com` 粘贴链接（支持直接贴小宇宙分享的整段文字），或点击页面右上角 **「📱 快捷用法」**，把一键书签拖到浏览器书签栏。
- 也支持离线纯本地 Python 运行（无需 Cloudflare）：
  ```bash
  python server.py 8765
  ```
  浏览器打开 `http://127.0.0.1:8765` 即可使用。

---

## 如何获取自己的 `x-jike-refresh-token`

1. 电脑浏览器打开 [podcaster.xiaoyuzhoufm.com](https://podcaster.xiaoyuzhoufm.com/) 扫码或手机号登录。
2. 按 `F12` → 顶栏点 **应用程序（Application）** → 左侧展开 **Cookie** → 点击 `xiaoyuzhoufm.com`。
3. 复制 `x-jike-refresh-token`（有效期通常长达数月甚至一年）的 **Cookie Value**。

---

## 免责声明与安全说明

- 本项目采用 **BYO-Token（自备个人凭证）** 架构，仓库内不包含任何账号凭证，也不会保存任何第三方访客的 Token。
- 本项目仅供个人学习、笔记整理与无障碍阅读研究使用，不绕过任何付费内容或权限限制。请勿高频批量抓取，并遵守小宇宙平台服务条款及相关著作权规定。

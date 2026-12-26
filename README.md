<div align="center">

# 小宇宙 Studio · Xiaoyuzhou Studio

**极轻量的小宇宙播客逐字稿提取与 AI 讨论工作台（Cloudflare Workers + 手机 PWA + 本地 Python）**

**简体中文** | [English](./README.en.md) | [日本語](./README.ja.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/XY-136/xiaoyuzhou-studio)

</div>

---

## 核心特性

- **1 秒直出官方逐字稿**：复用你本人小宇宙账号可见的官方逐字稿（带精确时间戳），免本地算力与 ASR 等待。
- **双模式安全鉴权（代码开源、凭证分离）**：
  - **站长口令模式**：在 Cloudflare Secrets 配置 `OWNER_PASSWORD` + `OWNER_REFRESH_TOKEN`，自己手机和电脑输一次口令即可永久免填 Token。
  - **访客自带 Token（BYO-Token）**：公开部署后访客可填入自己的 Token，仅保存在其浏览器 `localStorage`，服务器不存储任何访客凭证。
- **一键喂给 AI 讨论**：自动拼接「AI 深度讨论引导词 + 节目元信息 + Shownotes + 可选精选热评 + 分段带时间戳逐字稿」，一键复制或导出 `.md`。
- **时间戳联动播放**：点击任意逐字稿段落直接跳转对应音频时间点，支持倍速播放与跟随高亮。
- **安卓 / 电脑极速工作流**：
  - 支持 **PWA 安装 + 安卓原生系统分享菜单（Web Share Target）**，在小宇宙 App 点「分享 → 小宇宙 Studio」自动解析并拉取全文。
  - 提供 `/api/quick` 快捷接口，配合 **HTTP Shortcuts** 或 **iOS 快捷指令** 可 2 秒将全文直接写入剪贴板。

---

## 一、零成本部署到 Cloudflare Workers（无需安装 Node.js）

1. Fork 或推送本仓库到你自己的 GitHub 仓库。
2. 打开 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository**，选择你的仓库。
   - Build command：留空
   - Deploy command：`npx wrangler deploy`（默认）
3. 部署完成后，进入该 Worker 的 **Settings → Variables and Secrets**，以 **Secret（加密）** 类型添加：
   - `OWNER_PASSWORD`：你自定义的访问口令
   - `OWNER_REFRESH_TOKEN`：你自己的小宇宙 `x-jike-refresh-token`
   - *(可选)* 在 **Bindings** 中绑定名为 `XYZ_KV` 的 KV Namespace，用于持久化自动刷新后的 Token（不绑也能正常运行）。
4. **绑定自定义域名**：进入 **Settings → Domains & Routes → Add → Custom Domain**，填入子域名（例如 `xyz.yourdomain.com`），约 30 秒自动签发 HTTPS 证书。

---

## 二、手机端与电脑端快捷用法

### 1. 安卓手机：原生「分享菜单」一键提取（免装额外 App）
1. 用安卓 **Chrome / Edge** 打开你的部署网址，点右上角「配置凭证」输入你的 `OWNER_PASSWORD` 解锁一次。
2. 点浏览器菜单 → **「安装应用 / 添加到主屏幕」**。
3. 以后在小宇宙 App 点 **分享 → 小宇宙 Studio**，自动 1 秒拉出全文，点 **「✨ 复制给 AI 讨论」** 切去任意 AI 粘贴开聊。

### 2. 安卓手机进阶：后台无感进剪贴板（HTTP Shortcuts）
- Method：`GET`
- URL：`https://你的域名/api/quick?prompt=1&comments=1&url={shared_text}`
- Header：`X-Owner-Password: 你的OWNER_PASSWORD`
- 响应动作：复制到剪贴板。

### 3. 电脑端本地运行（可选）
```bash
python server.py 8765
```
浏览器打开 `http://127.0.0.1:8765` 即可使用。

---

## 如何获取自己的 `x-jike-refresh-token`

1. 电脑浏览器打开 [podcaster.xiaoyuzhoufm.com](https://podcaster.xiaoyuzhoufm.com/) 扫码或手机号登录。
2. 按 `F12` → 顶栏点 **应用程序（Application）** → 左侧展开 **Cookie** → 点击 `xiaoyuzhoufm.com`。
3. 复制 `x-jike-refresh-token` 的 **Cookie Value**。

---

## 免责声明

- 本项目采用 **BYO-Token（自备个人凭证）** 架构，仓库内不包含任何账号凭证，也不会保存任何访客的 Token。
- 仅供个人学习、笔记整理与无障碍阅读使用，不绕过任何付费内容或权限限制。请勿高频批量抓取，并遵守小宇宙平台服务条款及相关著作权规定。

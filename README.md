<div align="center">

# 小宇宙 Studio · Xiaoyuzhou Studio

**极轻量的小宇宙播客官方逐字稿提取与 AI 讨论工作台（零依赖 Python + 手机 PWA + Cloudflare Tunnel / 安卓 Termux）**

**简体中文** | [English](./README.en.md) | [日本語](./README.ja.md)

</div>

---

## 核心特性

- **1 秒直出官方逐字稿**：复用你本人小宇宙账号可见的官方逐字稿（带精确时间戳），无需本地 GPU/ASR 漫长等待，中英专有名词准确率极高。
- **一键喂给 AI 深度讨论**：自动整理「AI 讨论引导词 + 节目元信息 + Shownotes + 可选精选热评 + 分段带时间戳逐字稿」，一键复制或导出 `.md`，直接粘贴给 Claude / Gemini / ChatGPT / DeepSeek / 豆包。
- **时间戳联动播放器**：点击任意逐字稿段落直接跳转对应音频时间点，支持倍速播放、关键词搜索与播放跟随高亮。
- **零依赖、跨平台**：后端仅用 Python 3.8+ 标准库编写（无需 `pip install`），支持 Windows / macOS / Linux / 安卓 Termux。
- **安卓原生「分享菜单」一键秒提**：配合 HTTPS 域名安装为手机 PWA 后，在小宇宙 App 内点 **分享 → 更多 → 小宇宙 Studio**，1 秒自动拉出全文。
- **隐私安全（BYO-Token）**：代码完全开源，不包含任何账号凭证；你的 Token 仅保存在你自己的设备本地 `config.local.json`。

> ⚠️ **关于 Cloudflare Workers 直接部署的说明**：经实测，小宇宙后端防火墙（OpenResty）会拦截 Cloudflare Workers 机房 IP（返回 `403 Forbidden`）。因此**最稳、100% 不 403** 的方式是在自己电脑、国内服务器或安卓手机 Termux 运行 `server.py`（走正常个人/国内 IP），再按需用 **Cloudflare Tunnel** 绑定自己的域名实现手机与电脑随时访问。

---

## 一、快速开始：电脑端本地运行（最简单，1 分钟上手）

1. 确保电脑已安装 **Python 3.8+**。
2. 下载本仓库代码（点右上角 `Code → Download ZIP` 解压，或 `git clone`）：
   ```bash
   git clone https://github.com/XY-136/xiaoyuzhou-studio.git
   cd xiaoyuzhou-studio
   ```
3. 启动服务：
   - **Windows**：直接双击 `start.bat`（或在终端运行 `python server.py 8765`）
   - **macOS / Linux**：运行 `python3 server.py 8765`
4. 浏览器打开 `http://127.0.0.1:8765`，按下方「步骤二」填入一次自己的小宇宙 Token，即可贴任意单集链接 1 秒出全文！

---

## 二、如何获取自己的 `x-jike-refresh-token`（只需配置一次）

小宇宙官方逐字稿接口需要个人登录态，Token 有效期通常长达数月甚至一年，配置一次后程序会自动刷新续期：

1. 在电脑 Chrome / Edge 浏览器打开小宇宙主播后台：[https://podcaster.xiaoyuzhoufm.com/](https://podcaster.xiaoyuzhoufm.com/)，使用手机小宇宙 App **扫码登录**（或手机号登录）。
2. 登录成功后按 **`F12`** 打开开发者工具。
3. 点顶栏 **应用程序（Application）** → 左侧展开 **Cookie** → 点击 `https://podcaster.xiaoyuzhoufm.com`。
4. 在列表中找到 **`x-jike-refresh-token`**（以及可选的 `x-jike-access-token`），点击它并在下方 **Cookie Value** 框中复制整串内容。
5. 回到小宇宙 Studio 网页，点右上角 **「配置凭证」→「自带 Token」** 粘贴保存即可。

> 🔒 **安全提醒**：Token 等同于你的账号登录凭证，**切勿分享给他人或上传到公开仓库**。本仓库 `.gitignore` 已默认屏蔽 `config.local.json` 与 `cache/`。

---

## 三、进阶用法：用自己的域名，让手机和电脑随时访问（Cloudflare Tunnel，0 元）

如果你有一个托管在 Cloudflare 的域名（例如 `yourdomain.com`），可以用免费的 **Cloudflare Tunnel** 把子域名（如 `fmtool.yourdomain.com`）安全映射到你电脑运行的 `server.py`：

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左侧进入 **Zero Trust / 联网（Networks）→ Tunnels** → **创建隧道（Create a tunnel）** → 选 **Cloudflared** → 起名（如 `xiaoyuzhou-pc`）。
2. 在连接器页面选择你的系统（Windows / macOS / Linux），按页面提示安装 `cloudflared` 并以管理员身份运行它给出的 `service install <隧道令牌>` 命令，直到隧道状态变为绿色 **健康（HEALTHY）**。
3. 进入隧道的 **路由（Routes / Public Hostname）→ 添加路由**：
   - **子域名**：填 `fmtool`（或其他你喜欢的前缀）
   - **域**：选择你的域名
   - **路径**：留空
   - **Service URL**：填 `http://127.0.0.1:8765`
4. 保存后，在电脑和手机浏览器访问 `https://fmtool.yourdomain.com` 即可使用（需保持运行 `server.py` 的设备开机）。

---

## 四、纯安卓手机独立运行（Termux，不依赖电脑开机）

1. 在安卓手机安装开源终端 **Termux**（建议从 F-Droid 或 GitHub Releases 下载）。
2. 打开 Termux，依次运行：
   ```bash
   pkg update -y && pkg install -y python git
   git clone https://github.com/XY-136/xiaoyuzhou-studio.git
   cd xiaoyuzhou-studio
   python server.py 8765
   ```
3. 保持 Termux 在后台运行，手机浏览器打开 `http://127.0.0.1:8765` 填入 Token 即可使用。
4. *(可选)* **让手机 Termux 也接入你的 `https://fmtool.yourdomain.com` 域名**：
   ```bash
   pkg install -y cloudflared
   termux-wake-lock
   cd ~/xiaoyuzhou-studio && python server.py 8765 &
   cloudflared tunnel --protocol http2 run --token 你的Cloudflare隧道令牌
   ```
   *(注：手机开启代理/VPN 时务必加上 `--protocol http2` 防止 QUIC 超时；小米/华为等手机请在「应用管理 → Termux → 省电策略」中设为「无限制」防止后台断连。)*

---

## 五、安卓手机「分享菜单 → 一键提取」设置（最强体验）

1. 用手机 **Chrome 浏览器**打开你的 HTTPS 域名（如 `https://fmtool.yourdomain.com`），并确认右上角凭证已就绪。
2. 点 Chrome 右上角 **`⋮` →「添加到主屏幕」→ 选择「安装（Install）」**，桌面会出现独立图标。
3. 以后在小宇宙 App 看到想聊的播客 → 点右上角 **「分享」→ 底部往右滑点「更多」→ 选择「小宇宙 Studio」** → 1 秒自动出全文 → 点 **「✨ 复制给 AI 讨论」** 切去 AI App 粘贴开聊！

---

## 六、常见问题排查（FAQ）

- **Q：拉取时提示 `HTTP 401` / 鉴权失败？**  
  A：你的小宇宙 Token 已过期，按「步骤二」重新去 `podcaster.xiaoyuzhoufm.com` 的 Cookie 里复制最新的 `x-jike-refresh-token` 覆盖保存即可。
- **Q：提示“未标记官方逐字稿”或拉取为空？**  
  A：极少数早期/冷门单集小宇宙官方未生成文字稿，可点卡片上的「⬇ 音频」下载原音频后交由通义听悟、剪映或 Whisper 转写。
- **Q：打开自己的域名提示 `502 Bad Gateway`？**  
  A：说明运行 `server.py` 的电脑或手机关机/未启动服务，重新运行 `start.bat`（或 `python server.py 8765`）即可恢复。
- **Q：手机 Termux 跑 `cloudflared` 报 `QUIC stream: timeout`？**  
  A：手机开着 VPN 时 UDP 容易超时，在命令中加上 `--protocol http2` 强制走 TCP 即可解决。

---

## 免责声明

- 本项目采用 **BYO-Token（自备个人凭证）** 架构，仓库内不包含任何账号凭证。
- 仅供个人学习、笔记整理与无障碍阅读研究使用，不绕过任何付费内容或权限限制。请勿高频批量抓取，并遵守小宇宙平台服务条款及相关著作权规定。

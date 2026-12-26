<div align="center">

# Xiaoyuzhou Studio

**Lightweight Xiaoyuzhou Podcast Transcript Extractor & AI Discussion Workbench (Cloudflare Workers + Mobile PWA + Local Python)**

[简体中文](./README.md) | **English** | [日本語](./README.ja.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/XY-136/xiaoyuzhou-studio)

</div>

---

## Features

- **1-Second Official Transcript Extraction**: Fetches official timestamped transcripts visible to your own Xiaoyuzhou account—no local GPU/ASR wait required.
- **Dual-Mode Auth (Open Source Code, Isolated Credentials)**:
  - **Owner Passphrase Mode**: Store `OWNER_PASSWORD` and `OWNER_REFRESH_TOKEN` as encrypted Cloudflare Secrets. Unlock once on mobile or desktop and use anywhere.
  - **Visitor BYO-Token Mode**: Public visitors can bring their own token stored strictly in their browser's `localStorage`; the Worker never persists visitor tokens.
- **One-Click AI Discussion Export**: Bundles an AI discussion prompt, episode metadata, Shownotes, optional top comments, and timestamped Markdown transcript—ready to paste into Claude, Gemini, ChatGPT, or DeepSeek.
- **Interactive Audio-Text Sync**: Click any transcript paragraph to jump directly to that timestamp, with playback speed control and auto-scroll highlighting.
- **Seamless Mobile & Desktop Workflows**:
  - **Android PWA Share Target**: Install to home screen and share episodes directly from the Xiaoyuzhou app to **Xiaoyuzhou Studio**.
  - **Quick Clipboard API (`/api/quick`)**: Pair with Android **HTTP Shortcuts** or **iOS Shortcuts** to copy full Markdown transcripts straight to your clipboard in 2 seconds.

---

## 1. Free Deployment on Cloudflare Workers (No Node.js Required)

1. Fork or push this repository to your own GitHub account.
2. Open [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository**, and select your repo.
   - Build command: *(leave empty)*
   - Deploy command: `npx wrangler deploy` (default)
3. Go to **Settings → Variables and Secrets** and add encrypted **Secrets**:
   - `OWNER_PASSWORD`: Your personal passphrase
   - `OWNER_REFRESH_TOKEN`: Your own Xiaoyuzhou `x-jike-refresh-token`
   - *(Optional)* Bind a KV Namespace named `XYZ_KV` under **Bindings** to persist auto-refreshed tokens.
4. **Custom Domain**: Go to **Settings → Domains & Routes → Add → Custom Domain** and attach a subdomain (e.g., `xyz.yourdomain.com`).

---

## 2. Mobile & Desktop Quick Usage

### Android (No Extra Apps Needed)
1. Open your deployed URL in Android Chrome / Edge and unlock once with your `OWNER_PASSWORD`.
2. Tap browser menu → **Install app / Add to Home screen**.
3. In the Xiaoyuzhou app, tap **Share → Xiaoyuzhou Studio** to auto-extract in 1 second, then tap **Copy for AI Discussion**.

### Android Power User (HTTP Shortcuts)
- Method: `GET`
- URL: `https://your-domain/api/quick?prompt=1&comments=1&url={shared_text}`
- Header: `X-Owner-Password: YOUR_OWNER_PASSWORD`
- Response action: Copy to clipboard.

### Local Python Mode (Optional)
```bash
python server.py 8765
```
Open `http://127.0.0.1:8765` in your browser.

---

## How to Get Your `x-jike-refresh-token`

1. Sign in to [podcaster.xiaoyuzhoufm.com](https://podcaster.xiaoyuzhoufm.com/) in a desktop browser.
2. Press `F12` → **Application** → **Cookies** → `xiaoyuzhoufm.com`.
3. Copy the **Cookie Value** of `x-jike-refresh-token`.

---

## Disclaimer

- This project uses a **BYO-Token** architecture. No credentials are included in this repository, and visitor tokens are never stored server-side.
- Intended solely for personal study, note-taking, and accessibility. Does not bypass paywalls or access controls. Please respect Xiaoyuzhou's Terms of Service and creator copyrights.

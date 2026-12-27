<div align="center">

# Xiaoyuzhou Studio

**Lightweight Xiaoyuzhou Podcast Transcript Extractor & AI Discussion Workbench (Zero-Dependency Python + Mobile PWA + Cloudflare Tunnel / Android Termux)**

[简体中文](./README.md) | **English** | [日本語](./README.ja.md)

</div>

---

## Features

- **1-Second Official Transcript Extraction**: Fetches official timestamped transcripts visible to your own Xiaoyuzhou account—no local GPU/ASR wait required.
- **One-Click AI Discussion Export**: Bundles an AI discussion prompt, episode metadata, Shownotes, optional top comments, and timestamped Markdown transcript—ready to paste into Claude, Gemini, ChatGPT, or DeepSeek.
- **Interactive Audio-Text Sync**: Click any transcript paragraph to jump directly to that timestamp, with playback speed control, keyword search, and auto-scroll highlighting.
- **Zero Dependencies**: Powered purely by Python 3.8+ standard library (no `pip install` needed). Runs on Windows, macOS, Linux, and Android Termux.
- **Android Native Share Menu (PWA Share Target)**: Install via Chrome on HTTPS and share episodes directly from the Xiaoyuzhou app to **Xiaoyuzhou Studio**.
- **Privacy First (BYO-Token)**: Open-source code with zero bundled credentials; your token stays strictly on your own device in `config.local.json`.

> ⚠️ **Note on Direct Cloudflare Workers Hosting**: Xiaoyuzhou's WAF (OpenResty) currently blocks Cloudflare Workers datacenter IPs with `403 Forbidden`. For 100% reliable, 403-free access, run `server.py` on your PC, a domestic VPS, or Android Termux, and optionally expose it on your custom domain via **Cloudflare Tunnel**.

---

## 1. Quick Start on Desktop (1 Minute)

1. Install **Python 3.8+**.
2. Clone or download this repository:
   ```bash
   git clone https://github.com/XY-136/xiaoyuzhou-studio.git
   cd xiaoyuzhou-studio
   ```
3. Start the server:
   - **Windows**: Double-click `start.bat` (or run `python server.py 8765`)
   - **macOS / Linux**: Run `python3 server.py 8765`
4. Open `http://127.0.0.1:8765` in your browser and configure your token once (Step 2).

---

## 2. How to Get Your `x-jike-refresh-token` (One-Time Setup)

1. Sign in to [https://podcaster.xiaoyuzhoufm.com/](https://podcaster.xiaoyuzhoufm.com/) in Chrome or Edge (QR scan or SMS).
2. Press **`F12`** → **Application** → **Cookies** → `https://podcaster.xiaoyuzhoufm.com`.
3. Copy the **Cookie Value** of **`x-jike-refresh-token`** (and optionally `x-jike-access-token`).
4. Paste it into **Settings / Configure Credentials** on Xiaoyuzhou Studio and save.

> 🔒 **Security**: Never share your token publicly or commit `config.local.json`.

---

## 3. Custom Domain for Phone & PC (Free Cloudflare Tunnel)

1. In [Cloudflare Dashboard](https://dash.cloudflare.com/), go to **Zero Trust / Networks → Tunnels → Create a tunnel** → choose **Cloudflared**.
2. Install `cloudflared` on your PC using the dashboard command until the tunnel shows **HEALTHY**.
3. Add a **Public Hostname / Route**:
   - Subdomain: `fmtool` (or any name you like)
   - Domain: your domain
   - Path: *(leave empty)*
   - Service URL: `http://127.0.0.1:8765`
4. Access `https://fmtool.yourdomain.com` from both phone and PC whenever your PC is running `server.py`.

---

## 4. Standalone Android Mode (Termux, No PC Needed)

1. Install **Termux** (from F-Droid or GitHub Releases).
2. Run:
   ```bash
   pkg update -y && pkg install -y python git
   git clone https://github.com/XY-136/xiaoyuzhou-studio.git
   cd xiaoyuzhou-studio
   python server.py 8765
   ```
3. Open `http://127.0.0.1:8765` in your phone browser.
4. *(Optional)* Connect Termux to your Cloudflare Tunnel domain:
   ```bash
   pkg install -y cloudflared
   termux-wake-lock
   cd ~/xiaoyuzhou-studio && python server.py 8765 &
   cloudflared tunnel --protocol http2 run --token YOUR_TUNNEL_TOKEN
   ```
   *(Tip: `--protocol http2` avoids QUIC timeouts over VPNs; set Termux battery optimization to "Unrestricted" in Android settings.)*

---

## 5. Android Share Menu One-Tap Extraction

1. Open your HTTPS URL (`https://fmtool.yourdomain.com`) in **Android Chrome**.
2. Tap **`⋮` → Add to Home screen → Install**.
3. In the Xiaoyuzhou app, tap **Share → More → Xiaoyuzhou Studio** to auto-extract in 1 second, then tap **Copy for AI Discussion**.

---

## 6. Troubleshooting (FAQ)

- **`HTTP 401` Unauthorized**: Your Xiaoyuzhou token expired—re-copy `x-jike-refresh-token` from `podcaster.xiaoyuzhoufm.com` cookies.
- **No official transcript**: Some older episodes don't have official transcripts enabled; click **Download Audio** and transcribe with Whisper or your preferred ASR tool.
- **`502 Bad Gateway` on custom domain**: The machine running `server.py` is asleep or stopped; restart `server.py`.
- **`QUIC stream: timeout` in Termux**: Add `--protocol http2` to `cloudflared tunnel`.

---

## Disclaimer

- Uses a **BYO-Token** architecture; no credentials are bundled in this repository.
- For personal study, note-taking, and accessibility only. Does not bypass paywalls or access controls. Please respect Xiaoyuzhou's Terms of Service and creator copyrights.

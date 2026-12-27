<div align="center">

# 小宇宙 Studio · Xiaoyuzhou Studio

**軽量な小宇宙ポッドキャスト公式文字起こし抽出＆AIディスカッション用ワークベンチ（依存なし Python + モバイル PWA + Cloudflare Tunnel / Android Termux）**

[简体中文](./README.md) | [English](./README.en.md) | **日本語**

</div>

---

## 主な機能

- **公式文字起こしを 1 秒で取得**：ご自身の小宇宙アカウントで閲覧可能な公式文字起こし（タイムスタンプ付き）を直接取得。ローカル ASR や待ち時間は不要です。
- **AI ディスカッション用ワンクリック出力**：AI 向けプロンプト、番組メタデータ、Shownotes、人気コメント（任意）、タイムスタンプ付き全文 Markdown を一括コピー・`.md` 出力。
- **音声・テキスト連動再生**：任意の段落をクリックすると該当時間から再生。倍速再生、キーワード検索、再生位置の自動ハイライトに対応。
- **完全ゼロ依存**：Python 3.8+ 標準ライブラリのみで動作（`pip install` 不要）。Windows / macOS / Linux / Android Termux に対応。
- **Android 共有メニュー連携（PWA）**：HTTPS ドメインから Chrome でインストールすると、小宇宙アプリの **共有 → その他 → 小宇宙 Studio** から 1 秒で自動抽出できます。
- **プライバシー重視（BYO-Token）**：認証情報はリポジトリに含まれず、ご自身の端末の `config.local.json` のみに保存されます。

> ⚠️ **Cloudflare Workers 直接デプロイに関する注意**：実測の結果、小宇宙側の WAF（OpenResty）は Cloudflare Workers のデータセンター IP を `403 Forbidden` でブロックします。100% 安定して動作させるには、PC・国内 VPS・または Android の Termux で `server.py` を実行し、必要に応じて **Cloudflare Tunnel** で独自ドメインを公開してください。

---

## 1. PC でのクイックスタート（1 分）

1. **Python 3.8+** をインストールします。
2. リポジトリを取得します：
   ```bash
   git clone https://github.com/XY-136/xiaoyuzhou-studio.git
   cd xiaoyuzhou-studio
   ```
3. サーバーを起動します：
   - **Windows**：`start.bat` をダブルクリック（または `python server.py 8765`）
   - **macOS / Linux**：`python3 server.py 8765`
4. ブラウザで `http://127.0.0.1:8765` を開き、手順 2 でトークンを一度だけ設定します。

---

## 2. `x-jike-refresh-token` の取得方法（初回のみ）

1. PC の Chrome / Edge で [https://podcaster.xiaoyuzhoufm.com/](https://podcaster.xiaoyuzhoufm.com/) にログインします。
2. **`F12`** → **Application（アプリケーション）** → **Cookies** → `https://podcaster.xiaoyuzhoufm.com` を開きます。
3. **`x-jike-refresh-token`**（および任意で `x-jike-access-token`）の **Cookie Value** をコピーします。
4. 小宇宙 Studio 右上の設定パネルに貼り付けて保存します。

> 🔒 **セキュリティ注意**：トークンはログイン認証情報そのものです。他人に共有したり公開リポジトリへアップロードしないでください。

---

## 3. 独自ドメインでスマホ＆PC から利用（無料 Cloudflare Tunnel）

1. [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Zero Trust / Networks → Tunnels → Create a tunnel** → **Cloudflared** を選択して作成します。
2. PC に `cloudflared` をインストールし、案内されたコマンドを実行してステータスが **HEALTHY** になるのを確認します。
3. トンネルの **Routes / Public Hostname** でルートを追加します：
   - サブドメイン：`fmtool`（任意）
   - ドメイン：ご自身のドメイン
   - パス：*（空欄）*
   - Service URL：`http://127.0.0.1:8765`
4. PC で `server.py` が起動していれば、スマホからも `https://fmtool.yourdomain.com` で利用できます。

---

## 4. Android スマホ単体で実行（Termux・PC 不要）

1. Android に **Termux**（F-Droid または GitHub Releases 推奨）をインストールします。
2. 以下を実行します：
   ```bash
   pkg update -y && pkg install -y python git
   git clone https://github.com/XY-136/xiaoyuzhou-studio.git
   cd xiaoyuzhou-studio
   python server.py 8765
   ```
3. スマホのブラウザで `http://127.0.0.1:8765` を開きます。
4. *（任意）* Termux を独自ドメインの Cloudflare Tunnel に接続する場合：
   ```bash
   pkg install -y cloudflared
   termux-wake-lock
   cd ~/xiaoyuzhou-studio && python server.py 8765 &
   cloudflared tunnel --protocol http2 run --token あなたのTunnelトークン
   ```
   *（VPN 利用時は `--protocol http2` を付けると安定します。また Android のバッテリー設定で Termux を「制限なし」にしてください。）*

---

## 5. Android 共有メニューからのワンタップ抽出

1. Android の **Chrome** で HTTPS URL（例：`https://fmtool.yourdomain.com`）を開きます。
2. **`⋮` →「ホーム画面に追加」→「インストール」** を選びます。
3. 小宇宙アプリで **共有 → その他 → 小宇宙 Studio** を選ぶだけで 1 秒抽出され、そのまま AI アプリへ貼り付けて議論できます。

---

## 6. よくあるトラブル（FAQ）

- **`HTTP 401` 認証エラー**：トークンの有効期限切れです。手順 2 で `x-jike-refresh-token` を再取得して保存してください。
- **公式文字起こしがない**：一部の古いエピソードは公式文字起こし未対応です。「音声ダウンロード」から音声を保存し Whisper 等をご利用ください。
- **独自ドメインで `502 Bad Gateway`**：`server.py` を動かしている端末が停止しています。`server.py` を再起動してください。
- **Termux で `QUIC stream: timeout`**：`cloudflared` コマンドに `--protocol http2` を追加してください。

---

## 免責事項

- 本プロジェクトは **BYO-Token（個人認証情報持ち込み）** 方式を採用しており、リポジトリに認証情報は含まれません。
- 個人の学習・メモ整理・アクセシビリティ目的のみでご使用ください。有料コンテンツの制限回避は行わず、小宇宙の利用規約および著作権を遵守してください。

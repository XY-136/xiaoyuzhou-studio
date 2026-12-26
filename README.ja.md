<div align="center">

# 小宇宙 Studio · Xiaoyuzhou Studio

**軽量な小宇宙ポッドキャスト文字起こし抽出＆AIディスカッション用ワークベンチ（Cloudflare Workers + モバイル PWA + ローカル Python）**

[简体中文](./README.md) | [English](./README.en.md) | **日本語**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/XY-136/xiaoyuzhou-studio)

</div>

---

## 主な機能

- **公式文字起こしを 1 秒で取得**：ご自身の小宇宙アカウントで閲覧可能な公式文字起こし（タイムスタンプ付き）を直接取得。ローカル ASR や待ち時間は不要です。
- **2 種類の安全な認証モード（コード公開・認証情報分離）**：
  - **オーナー合言葉モード**：Cloudflare Secrets に `OWNER_PASSWORD` と `OWNER_REFRESH_TOKEN` を暗号化保存。スマホや PC で一度合言葉を入力するだけで利用できます。
  - **ビジター BYO-Token モード**：公開デプロイ時も、訪問者は自身のトークンをブラウザの `localStorage` のみに保存して利用可能（サーバー側には一切保存しません）。
- **AI ディスカッション用ワンクリック出力**：AI 向けプロンプト、番組メタデータ、Shownotes、人気コメント（任意）、タイムスタンプ付き全文 Markdown を一括コピー・`.md` 出力。
- **音声・テキスト連動再生**：任意の段落をクリックすると該当時間から再生。倍速再生や再生位置の自動ハイライトにも対応。
- **スマホ＆PC の高速ワークフロー**：
  - **Android PWA 共有メニュー対応（Web Share Target）**：ホーム画面に追加するだけで、小宇宙アプリの「共有」から直接 **小宇宙 Studio** へ送って自動抽出できます。
  - **クイック API（`/api/quick`）**：Android の **HTTP Shortcuts** や **iOS ショートカット** と連携し、画面を切り替えずに 2 秒で全文をクリップボードへコピー可能。

---

## 1. Cloudflare Workers へ無料デプロイ（Node.js 不要）

1. 本リポジトリをご自身の GitHub アカウントへ Fork またはプッシュします。
2. [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository** からリポジトリを選択します。
   - Build command：空欄のまま
   - Deploy command：`npx wrangler deploy`（デフォルト）
3. デプロイ後、**Settings → Variables and Secrets** で暗号化 **Secret** を追加します：
   - `OWNER_PASSWORD`：任意のアクセス合言葉
   - `OWNER_REFRESH_TOKEN`：ご自身の小宇宙 `x-jike-refresh-token`
   - *（任意）***Bindings** で `XYZ_KV` という名前の KV Namespace を紐づけると、自動更新されたトークンを永続化できます。
4. **カスタムドメイン設定**：**Settings → Domains & Routes → Add → Custom Domain** でサブドメイン（例：`xyz.yourdomain.com`）を追加します。

---

## 2. スマホ＆PC での便利な使い方

### Android（追加アプリ不要・おすすめ）
1. Android の Chrome / Edge でデプロイ先 URL を開き、`OWNER_PASSWORD` を一度入力してロック解除します。
2. ブラウザメニューから **「アプリをインストール / ホーム画面に追加」** を選択します。
3. 小宇宙アプリで **共有 → 小宇宙 Studio** を選ぶだけで 1 秒抽出され、そのまま AI アプリへ貼り付けて議論できます。

### Android 上級者向け（HTTP Shortcuts）
- Method：`GET`
- URL：`https://あなたのドメイン/api/quick?prompt=1&comments=1&url={shared_text}`
- Header：`X-Owner-Password: あなたのOWNER_PASSWORD`
- レスポンス処理：クリップボードにコピー。

### ローカル Python 実行（任意）
```bash
python server.py 8765
```
ブラウザで `http://127.0.0.1:8765` を開きます。

---

## `x-jike-refresh-token` の取得方法

1. PC ブラウザで [podcaster.xiaoyuzhoufm.com](https://podcaster.xiaoyuzhoufm.com/) にログインします。
2. `F12` → **Application** → **Cookies** → `xiaoyuzhoufm.com` を開きます。
3. `x-jike-refresh-token` の **Cookie Value** をコピーします。

---

## 免責事項

- 本プロジェクトは **BYO-Token（個人認証情報持ち込み）** 方式を採用しており、リポジトリに認証情報は含まれず、訪問者のトークンもサーバーに保存しません。
- 個人の学習・メモ整理・アクセシビリティ目的のみでご使用ください。有料コンテンツの制限回避は行わず、小宇宙の利用規約および著作権を遵守してください。

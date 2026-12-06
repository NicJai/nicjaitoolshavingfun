# Cloudflare Pages 密碼保護＋兩公婆同步設定指南

跟足以下步驟將 `stock-dca-tracker/` 部署上 Cloudflare Pages，你同老婆各自用手機打開同一個網址、入密碼後就可以實時同步睇到同一份月供紀錄。

## 步驟 1：建立雲端儲存（Cloudflare KV）
1. 登入 [Cloudflare Dashboard](https://dash.cloudflare.com/)。
2. 左邊選單揀 **Storage & Databases → Workers KV**。
3. 撳 **Create instance**，名稱填 `stock-dca-kv`（任何名都得），撳 **Add**。

## 步驟 2：連結 GitHub Repo 建立 Pages 專案
1. 左邊選單揀 **Workers & Pages → Create → Pages → Connect to Git**。
2. 揀你嘅 GitHub Repo（`NicJai/Nic-Jai-Tool-Box`），Production branch 揀 `main`。
3. Build settings 照以下填：
   - **Framework preset**：`None`
   - **Build command**：留空
   - **Build output directory**：`public`
   - 展開 **Root directory (advanced)** → **Path** 填 **`stock-dca-tracker`**（令 Cloudflare 自動偵測旁邊嘅 `functions/` 後端與密碼鎖）
4. 撳 **Save and Deploy**（第一次部署完先去設定密碼同 KV）。

## 步驟 3：綁定 KV 同設定密碼（最緊要）
進入剛建立嘅 Pages 專案 → **Settings**：

1. **綁定 KV 儲存（Bindings → Add → KV namespace）**：
   - **Variable name**：必須填 **`DCA_KV`**
   - **KV namespace**：揀剛才建立嘅 `stock-dca-kv`
   - **Production** 同 **Preview** 都綁定，撳 Save。

2. **設定密碼（Variables and Secrets → Add）**：
   - **Variable name**：`APP_PASSWORD`（Type 揀 **Secret**）→ 填你同老婆共用（可以記數同修改）嘅密碼。
   - *（可選）* 如果你想分開權限，可以再加一個 **`VIEWER_PASSWORD`**（只讀密碼，用呢個密碼登入嘅人淨係睇到總數同紀錄，唔會改到嘢）。
   - *（可選）* 加一個 **`AUTH_SECRET`**（隨意打一串長英文數字），用來簽署登入 Cookie。

3. 去 **Deployments → Retry deployment** 重新部署一次，等環境變數同 KV 生效。

## 步驟 4：手機「加入主畫面」一齊用
- 你同老婆各自喺 iPhone Safari 打開 Cloudflare 俾你嘅 `https://xxxx.pages.dev` 網址。
- 輸入密碼解鎖後（會記住裝置 30 日），撳 Safari 底部「分享」→ **「加入主畫面」**。
- **使用方式**：
  - 你平時入完一筆月供，系統會自動同步上 Cloudflare KV，右上角會顯示 `已雲端同步`。
  - 老婆一打開佢手機個 App（或者撳右上角重新同步掣），即刻見到最新總入數同入數日期；搭飛機無上網時依然可以離線睇返最後快取資料。

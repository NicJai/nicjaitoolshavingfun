# Cloudflare Pages (`medquickref`) 密碼保護部署指南

跟足以下步驟將 `medquickref/` 部署上 Cloudflare Pages，全個網站同所有 PDF 都會受邊緣密碼鎖（`functions/_middleware.js`）保護，唔使將密碼寫死喺公開 GitHub Repo 入面。

## 步驟 1：連結 GitHub Repo 建立 `medquickref` Pages 專案
1. 登入 [Cloudflare Dashboard](https://dash.cloudflare.com/)。
2. 左邊選單揀 **Workers & Pages → Create → Pages → Connect to Git**。
3. 揀 GitHub Repo（`NicJai/nicjaitoolshavingfun`），Production branch 揀 **`main`**。
4. **Project name** 填 **`medquickref`**（會得到 `https://medquickref.pages.dev`）。
5. Build settings 照以下填：
   - **Framework preset**：`None`
   - **Build command**：留空
   - **Build output directory**：**`public`**
   - 展開 **Root directory (advanced)** → **Path** 填 **`medquickref`**（令 Cloudflare 自動偵測旁邊嘅 `functions/_middleware.js` 密碼鎖）
6. 撳 **Save and Deploy**（第一次部署完先去設定密碼）。

## 步驟 2：設定密碼保護（最緊要）
進入剛建立嘅 `medquickref` 專案 → **Settings → Variables and Secrets → Add**：

1. **Type**：揀 **Secret**
   - **Variable name**：必須填 **`APP_PASSWORD`**
   - **Value**：填入你嘅存取密碼
   - **Production** 同 **Preview** 都設定，撳 **Save**。
2. *（可選）* 再加一個 Secret **`AUTH_SECRET`**（隨意打一串長英數字）用嚟簽署登入 Cookie。
3. 去 **Deployments → Retry deployment** 重新部署一次，等環境變數生效。

## 步驟 3：驗證使用
- 打開 `https://medquickref.pages.dev/`，未輸入密碼前所有網頁同 PDF 都會被擋住並顯示密碼頁。
- 輸入密碼解鎖後（記住裝置 30 日），即可正常預覽所有 PDF 及跳轉 `https://clinicalrecordtrial.pages.dev/`。

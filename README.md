# 衣拍即合 StyleSnap AI（免安裝・免 API Key 純靜態版）

這是一個結合 **單品視覺分析（Image-to-Text）** 與 **平拍穿搭圖生成（Text-to-Image）** 的時尚穿搭建議網頁工具，採用純 HTML / CSS / JavaScript 撰寫，**無需安裝 Node.js、無需編譯、免輸入 API Key 也能直接使用**。

## 使用方式

### 1. 本機直接開啟
直接點兩下打開資料夾裡的 **`index.html`** 即可使用，不需要啟動伺服器！

### 2. 直接上傳 GitHub Pages 公開展示
本專案只有 4 個檔案（`index.html`、`styles.css`、`app.js`、`README.md`），可直接將整個資料夾拖曳上傳至公開（Public）GitHub Repository：
1. 打開 GitHub Repo → **Settings** → **Pages**
2. **Source** 選擇 `Deploy from a branch`
3. **Branch** 選擇 `main`、資料夾選擇 `/ (root)` → 按 **Save**
4. 等約 1 分鐘即可獲得可公開開啟的線上展示網址！

## 核心功能亮點
- **免金鑰開箱即用**：預設使用 `Canvas 色彩視覺吸取` ＋ 免費免金鑰的 `Pollinations AI` 產出 3 套專屬穿搭建議與 `Pollinations.ai Flux` 平拍穿搭圖（若免費文字節點繁忙則自動啟用內建色彩學推理備援，確保不報錯）。
- **選填 Gemini API 升級**：右上角可選填 Google Gemini API Key（存於本機 `localStorage`），切換使用 `gemini-4-hydrogen` 原生多模態看圖分析。
- **3 套穿搭方案切換**：一次提供「質感首選」、「層次進階」、「輕鬆日常」三套搭配與各自對應的平拍視覺圖。
- **專題佐證折疊面板**：可展開檢視完整英文 `image_prompt` 與原始 JSON 輸出，方便作業報告截圖。
- **歷史紀錄（Lookbook）**：自動保留測試紀錄於瀏覽器，點擊縮圖可快速比較不同場合的穿搭結果。

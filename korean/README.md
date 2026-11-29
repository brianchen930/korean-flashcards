# 韓文單字卡 PWA

依 [spec.md](spec.md) 實作。Vite + React + TypeScript、Dexie（IndexedDB）、vite-plugin-pwa，離線可用，資料只存在裝置上。

## 指令

```powershell
npm install      # 安裝套件
npm run dev      # 開發伺服器 http://localhost:5173
npm test         # Vitest：scheduler + importer 單元測試
npm run build    # 型別檢查 + 打包到 dist/
npm run preview  # 預覽打包結果（含 service worker）
```

## 結構

| 檔案 | 內容 |
|---|---|
| `src/scheduler.ts` | 評分規則（Leitner）+ 每日抽字演算法，純函式 |
| `src/importer.ts` | 匯入檔解析、驗證、重複比對，純函式 |
| `src/db.ts` | Dexie schema、匯入寫入、評分寫入、備份 / 還原 |
| `src/tts.ts` | Web Speech API 韓文發音 |
| `src/data/decks/daily.json` | 內建起始卡組（第一次開啟自動匯入） |
| `src/pages/*` | 學習、卡組、單字本、匯入、設定 |

## 部署到 Vercel

線上網址：https://korean-woad.vercel.app （Vercel 專案 `korean`）

修改程式後重新部署（這台電腦的 HTTPS 憑證需要 `--use-system-ca`）：

```powershell
$env:NODE_OPTIONS = '--use-system-ca'; npx vercel deploy --prod
```

在 Android Chrome 打開網址 → 選單「加到主畫面」即可當 App 使用。

## 圖示

`public/favicon.svg` 是原始圖示；修改後執行 `npx pwa-assets-generator` 重新產生 PNG。

# 韓文單字卡 PWA — 規格書（v1）

給 Claude Code 的實作說明。個人使用、手機（Android）優先、可離線。

---

## 1. 目標

- 每天固定一組單字卡（預設 10 張），新字與複習字混合
- 用三段評分（不熟 / 還沒很熟 / 記熟）決定單字之後多久再出現
- 每個單字可播放韓文發音，並標示實際讀音（連音、音變）
- 例句翻譯預設隱藏，鼓勵先自己翻譯（主動學習）

## 2. 技術選擇

| 項目 | 選擇 |
|---|---|
| 框架 | Vite + React + TypeScript |
| 本地資料庫 | IndexedDB，使用 Dexie.js |
| PWA | vite-plugin-pwa（manifest + service worker，離線可用） |
| 發音 | Web Speech API `speechSynthesis`，`lang = "ko-KR"` |
| 部署 | Vercel（靜態網站） |
| 樣式 | 不限，手機直式優先、大按鈕好點擊 |

不需要後端、不需要帳號。所有進度存在裝置本地。

## 3. 資料結構

### 3.1 `words`（單字）

```ts
interface Word {
  id: string;            // 唯一 id，格式「卡組-日期-序號」，例如 "daily-20261129-001"；自訂單字用 "custom-<uuid>"
  deck: string;          // 卡組 id，例如 "daily"
  korean: string;        // 韓文，例如 "같이"
  pronunciation: string; // 實際讀音，例如 "[가치]"
  meaning: string;       // 中文意思，例如 "一起"
  pos: string;           // 詞性，例如 "副詞"
  example: string;       // 韓文例句
  exampleZh: string;     // 例句中文翻譯
  order: number;         // 卡組內順序（新字依此順序出現）
}
```

### 3.1b `decks`（卡組）

```ts
interface Deck {
  id: string;            // 例如 "kpop"
  name: string;          // 顯示名稱，例如 "追星・演唱會"
  createdAt: string;     // "YYYY-MM-DD"
}
```

卡組不寫死在程式裡，由匯入檔自動建立。

### 3.2 `progress`（學習進度，每個學過的單字一筆）

```ts
type Status = "hard" | "medium" | "known";

interface Progress {
  wordId: string;
  status: Status;
  nextReview: string;    // "YYYY-MM-DD"，裝置本地日期
  knownStreak: number;   // 連續按「記熟」的次數（決定記熟間隔）
  reviewCount: number;
  lastReviewed: string;  // "YYYY-MM-DD"
}
```

沒有 `progress` 紀錄的單字 = 新字。

### 3.3 `dailySession`（當天的卡組）

```ts
interface DailySession {
  date: string;          // "YYYY-MM-DD"
  wordIds: string[];     // 當天抽到的單字（固定不變）
  queue: string[];       // 待顯示的順序（含當天重複出現的不熟字）
  requeued: string[];    // 今天已經被重新排入過的字（每字每天最多一次）
  done: string[];        // 已評分的字
}
```

### 3.4 `settings`

```ts
interface Settings {
  dailySize: number;     // 預設 10
  enabledDecks: string[];// 啟用的卡組，新字只從這些卡組抽
}
```

## 4. 複習規則（Leitner 盒子）

### 4.1 評分後的間隔

| 按鈕 | status | nextReview | 其他 |
|---|---|---|---|
| 😵 完全不熟 | hard | 明天 | knownStreak = 0；今天若尚未重排過，加到 queue 最後再出現一次 |
| 🤔 還沒很熟 | medium | 今天 + 3 天 | knownStreak = 0 |
| 😎 完全記熟 | known | 依 knownStreak：第 1 次 14 天、第 2 次 30 天、第 3 次 60 天、之後 120 天 | knownStreak + 1 |
| ✅ 我已經會了（只在新字出現） | known | 今天 + 14 天 | knownStreak = 1 |

- 記熟的字**不會永久消失**，到期會被抽出來抽查；抽查時按不熟就回到 hard。
- 當天重排出現的那一次，評分會覆蓋前一次的結果。

### 4.2 每日抽字演算法

每天第一次開啟 App 時執行（`dailySession.date !== 今天`），結果存起來，當天重開都用同一組。

```
N = settings.dailySize（預設 10）
MIN_NEW = 2

due(status) = progress 中 status 相符且 nextReview <= 今天，依 nextReview 由舊到新排序

1. hardPick   = due("hard") 取前 5 個
2. reviewPick = (due("medium") 接著 due("known")) 取前 3 個
3. newPool    = 啟用卡組中沒有 progress 的字，依卡組順序 → order 排序
4. newCount   = N - hardPick - reviewPick
   若 newCount < MIN_NEW 且 newPool 夠，則壓縮 review 名額讓新字至少 MIN_NEW 個
5. newPick    = newPool 取 newCount 個
6. 若總數仍 < N：先用剩下的到期複習字補（hard → medium → known），再不夠就用新字補
7. queue 順序：複習字與新字交錯排列（避免前半全是複習、後半全是新字）
```

沒被抽到的到期字保持到期狀態，之後的日子優先抽（因為依 nextReview 排序）。

當 queue 全部評分完畢，顯示「今天完成！」畫面與今日統計（新學幾個、複習幾個、不熟幾個）。

## 5. 畫面

### 5.1 單字卡（主畫面）

**新字卡**
```
같이  🔊          [新字]
[가치]
一起（副詞）
──────────────
우리 같이 콘서트 가자!
[顯示翻譯]
──────────────
[😵 不熟] [🤔 還沒很熟] [😎 記熟]
[✅ 我已經會了]
```

**複習卡**
```
같이  🔊
[가치]
[顯示意思]          ← 點了才顯示「一起（副詞）」
──────────────
우리 같이 콘서트 가자!
[顯示翻譯]
──────────────
[😵 不熟] [🤔 還沒很熟] [😎 記熟]
```

- 🔊 按鈕：朗讀 `korean`；例句旁也放一個 🔊 朗讀 `example`
- 「顯示翻譯」：點了展開 `exampleZh`，每張卡重新開始時都是收起狀態
- 上方顯示進度：例如 `4 / 10`
- 評分後自動跳下一張

### 5.2 卡組設定
- 列出所有卡組，可勾選啟用／停用
- 顯示每組已學 / 總數

### 5.3 我的單字本（新增自訂單字）
- 表單：韓文（必填）、中文意思（必填）、讀音、詞性、例句、例句翻譯
- 存進 `words`，deck = `"custom"`，成為新字進入抽字池

### 5.4 匯入單字（主要的單字來源）

使用方式：使用者請 Claude 生成某主題的單字檔 → 匯入 App。不需要重新部署、不需要 API。

**兩種輸入方式**
- 選擇檔案：`<input type="file" accept=".json">`（手機下載的檔案在「下載」資料夾）
- 貼上文字：一個大的 textarea，貼上 JSON 文字（手機上從聊天複製最方便）

**匯入檔格式**
```json
{
  "deck": { "id": "kpop", "name": "追星・演唱會" },
  "words": [
    {
      "id": "kpop-20261129-001",
      "korean": "응원봉",
      "pronunciation": "[응원뽕]",
      "meaning": "應援棒",
      "pos": "名詞",
      "example": "응원봉 꼭 챙겨 와!",
      "exampleZh": "一定要帶應援棒來！"
    }
  ]
}
```
- `words` 內的 `deck` 欄位可省略，匯入時一律設為外層 `deck.id`
- `order` 可省略，匯入時依陣列順序接在該卡組現有單字之後

**匯入流程**
1. 解析 JSON；失敗就顯示錯誤訊息（例如「第 3 行格式錯誤」），不寫入任何資料
2. 逐筆驗證：`id`、`korean`、`meaning` 必填，缺少的標為「格式錯誤」
3. 比對重複：**以 `korean`（去除前後空白）比對整個 `words` 表**，不分卡組；已存在的標為「重複，略過」；同一個 id 也視為重複
4. 顯示預覽：「新增 25 個 / 重複略過 3 個 / 格式錯誤 2 個」，可展開看清單
5. 使用者按「確認匯入」後，用一個 Dexie transaction 寫入：卡組不存在就建立，新單字寫入 `words`
6. **匯入絕不新增、修改或刪除任何 `progress`**
7. 新卡組自動加入 `settings.enabledDecks`

### 5.5 匯出單字清單
- 一個按鈕「複製單字清單」：把所有單字的 `korean` 用頓號串成一行文字，複製到剪貼簿
- 用途：貼給 Claude，請它生成新單字時避開已經有的字

### 5.6 設定
- 每日張數（預設 10）
- 匯出 / 匯入進度（完整備份 words + decks + progress 的 JSON 檔，避免清除瀏覽器資料後進度消失；這和 5.4 的單字匯入是不同功能）

## 6. 發音（TTS）

```ts
function speak(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ko-KR";
  u.rate = 0.9;
  const ko = speechSynthesis.getVoices().find(v => v.lang.startsWith("ko"));
  if (ko) u.voice = ko;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
```

- `getVoices()` 可能一開始是空的，要監聽 `voiceschanged`
- 找不到韓文語音時，顯示提示：到 Android 設定 → 文字轉語音 → Google 語音服務 → 安裝韓文語音資料

## 7. 單字資料

- 單字主要透過「匯入單字」頁面加入（見 5.4），不寫死在程式裡
- 第一次開啟 App（`words` 表是空的）時，自動匯入內建的 `src/data/decks/daily.json` 當起始卡組，走跟 5.4 同一套匯入邏輯
- 卡組規劃（依優先順序）：
  1. `daily` 綜藝・日常高頻詞（已提供 `daily.json`）
  2. `kpop` 追星・演唱會
  3. `awards` 頒獎典禮
  4. `travel` 旅行
  5. `custom` 我的單字本

## 8. 專案結構（建議）

```
src/
  db.ts              Dexie schema（words, decks, progress, dailySession, settings）
  scheduler.ts       評分規則 + 每日抽字演算法（純函式，方便寫測試）
  importer.ts        匯入檔解析、驗證、重複比對（純函式，方便寫測試）
  tts.ts             發音
  data/decks/*.json  內建卡組
  pages/
    Study.tsx        單字卡主畫面
    Decks.tsx
    AddWord.tsx
    Import.tsx
    Settings.tsx
  components/
    WordCard.tsx
```

`scheduler.ts` 請寫單元測試（Vitest），至少涵蓋：
- 全新使用者 → 10 個新字
- 有 7 個 hard 到期 → 只取 5 個，新字至少 2 個
- 新字用完 → 用到期複習字補滿
- 不熟評分 → 當天重排一次且只一次
- 記熟間隔 14 → 30 → 60 → 120

`importer.ts` 也請寫單元測試，至少涵蓋：
- 不合法 JSON → 回傳錯誤、不寫入
- 缺 `korean` 或 `meaning` → 標為格式錯誤
- 韓文已存在（即使在別的卡組）→ 略過
- 匯入已學過的字 → 該字的 progress 完全不變

## 9. 第一版範圍

**要做**：單字卡、三段評分 + 我已經會了、每日抽字、發音、例句翻譯開關、卡組啟用、新增自訂單字、**匯入單字（檔案 / 貼上）**、複製單字清單、進度備份與還原、PWA 離線、部署 Vercel

**之後再做**：測驗模式（聽音選意思）、學習統計圖表、推播提醒、「今天再多學幾個」、雲端同步、自訂單字的 AI 自動補完（需 Claude API，另外計費，金鑰放在 Vercel serverless function，不可放前端）

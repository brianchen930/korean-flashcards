import type { Word } from "./types";

export interface ImportDeck {
  id: string;
  name: string;
}

export interface RawWord {
  id?: unknown;
  korean?: unknown;
  pronunciation?: unknown;
  meaning?: unknown;
  pos?: unknown;
  example?: unknown;
  exampleZh?: unknown;
  order?: unknown;
  [key: string]: unknown;
}

export interface ImportItem {
  index: number;
  korean: string;
  meaning: string;
  reason: string;
}

export interface ImportPlan {
  deck: ImportDeck;
  toAdd: Word[];
  duplicates: ImportItem[];
  invalid: ImportItem[];
}

export type ParseResult = { ok: true; plan: ImportPlan } | { ok: false; error: string };

/** 找出 JSON 第一個語法錯誤的字元位置（JSON.parse 失敗時才用，瀏覽器的錯誤訊息不一定有位置） */
export function findJsonErrorPos(text: string): number {
  let i = 0;
  class Fail extends Error {}
  const fail = (): never => {
    throw new Fail();
  };
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i++;
  };
  const lit = (s: string) => (text.startsWith(s, i) ? (i += s.length) : fail());
  const string = () => {
    if (text[i] !== '"') fail();
    i++;
    while (i < text.length && text[i] !== '"') {
      if (text[i] === "\n") fail();
      i += text[i] === "\\" ? 2 : 1;
    }
    if (i >= text.length) fail();
    i++;
  };
  const value = (): void => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      ws();
      if (text[i] === "}") return void i++;
      for (;;) {
        ws();
        string();
        ws();
        lit(":");
        value();
        ws();
        if (text[i] === ",") i++;
        else if (text[i] === "}") return void i++;
        else fail();
      }
    } else if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") return void i++;
      for (;;) {
        value();
        ws();
        if (text[i] === ",") i++;
        else if (text[i] === "]") return void i++;
        else fail();
      }
    } else if (c === '"') string();
    else if (c === "t") lit("true");
    else if (c === "f") lit("false");
    else if (c === "n") lit("null");
    else {
      const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
      if (!m) fail();
      i += m![0].length;
    }
  };
  try {
    value();
    ws();
    if (i < text.length) fail();
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
  }
  return i;
}

function describeJsonError(text: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (!text.trim()) return "內容是空的，請貼上 JSON 或選擇檔案";
  const lineMatch = msg.match(/line (\d+)/i);
  const posMatch = msg.match(/position (\d+)/i);
  const pos = posMatch ? Number(posMatch[1]) : findJsonErrorPos(text);
  const line = lineMatch ? Number(lineMatch[1]) : text.slice(0, pos).split("\n").length;
  return `JSON 格式錯誤：第 ${line} 行附近有問題`;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export const normalizeKorean = (s: string) => s.trim();

/**
 * 解析 + 驗證 + 重複比對（純函式，不寫入任何資料）。
 * 重複以 korean（去除前後空白）比對整個 words 表，不分卡組；相同 id 也算重複。
 */
export function planImport(text: string, existingWords: Word[]): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: describeJsonError(text, err) };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "格式錯誤：最外層必須是 { \"deck\": ..., \"words\": [...] }" };
  }
  const obj = data as { deck?: unknown; words?: unknown };
  const deckRaw = obj.deck as { id?: unknown; name?: unknown } | undefined;
  const deckId = str(deckRaw?.id);
  if (!deckRaw || typeof deckRaw !== "object" || !deckId) {
    return { ok: false, error: "格式錯誤：缺少 deck.id" };
  }
  if (!Array.isArray(obj.words)) {
    return { ok: false, error: "格式錯誤：words 必須是陣列" };
  }
  const deck: ImportDeck = { id: deckId, name: str(deckRaw.name) || deckId };

  const existingKorean = new Set(existingWords.map((w) => normalizeKorean(w.korean)));
  const existingIds = new Set(existingWords.map((w) => w.id));
  let nextOrder =
    existingWords.filter((w) => w.deck === deck.id).reduce((m, w) => Math.max(m, w.order), 0) + 1;

  const plan: ImportPlan = { deck, toAdd: [], duplicates: [], invalid: [] };

  (obj.words as unknown[]).forEach((item, index) => {
    const raw = (item && typeof item === "object" ? item : {}) as RawWord;
    const id = str(raw.id);
    const korean = str(raw.korean);
    const meaning = str(raw.meaning);
    const summary = { index, korean, meaning };

    const missing = [!id && "id", !korean && "korean", !meaning && "meaning"].filter(Boolean);
    if (missing.length) {
      plan.invalid.push({ ...summary, reason: `缺少 ${missing.join("、")}` });
      return;
    }
    if (existingKorean.has(korean)) {
      plan.duplicates.push({ ...summary, reason: "韓文已存在" });
      return;
    }
    if (existingIds.has(id)) {
      plan.duplicates.push({ ...summary, reason: "id 已存在" });
      return;
    }
    existingKorean.add(korean);
    existingIds.add(id);
    plan.toAdd.push({
      id,
      deck: deck.id,
      korean,
      pronunciation: str(raw.pronunciation),
      meaning,
      pos: str(raw.pos),
      example: str(raw.example),
      exampleZh: str(raw.exampleZh),
      order: typeof raw.order === "number" && Number.isFinite(raw.order) ? raw.order : nextOrder++
    });
  });

  return { ok: true, plan };
}

/** 5.5 匯出單字清單：用頓號串成一行 */
export function wordListText(words: Word[]): string {
  return words.map((w) => w.korean).join("、");
}

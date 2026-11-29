import Dexie, { type Table } from "dexie";
import { localDate } from "./dates";
import { planImport, type ImportPlan } from "./importer";
import { advanceSession, buildDailySession, rate } from "./scheduler";
import {
  DEFAULT_SETTINGS,
  type DailySession,
  type Deck,
  type Progress,
  type Rating,
  type Settings,
  type Word
} from "./types";

type Keyed<T> = T & { key: string };

export class KoreanDB extends Dexie {
  words!: Table<Word, string>;
  decks!: Table<Deck, string>;
  progress!: Table<Progress, string>;
  dailySession!: Table<Keyed<DailySession>, string>;
  settings!: Table<Keyed<Settings>, string>;

  constructor(name = "korean-flashcards") {
    super(name);
    this.version(1).stores({
      words: "id, deck, korean, order",
      decks: "id",
      progress: "wordId, status, nextReview",
      dailySession: "key",
      settings: "key"
    });
  }
}

export const db = new KoreanDB();

const SETTINGS_KEY = "main";
const SESSION_KEY = "current";
export const CUSTOM_DECK: Omit<Deck, "createdAt"> = { id: "custom", name: "我的單字本" };

function strip<T extends { key: string }>(row: T): Omit<T, "key"> {
  const { key: _key, ...rest } = row;
  return rest;
}

export async function getSettings(d: KoreanDB = db): Promise<Settings> {
  const row = await d.settings.get(SETTINGS_KEY);
  return row ? { ...DEFAULT_SETTINGS, ...strip(row) } : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(patch: Partial<Settings>, d: KoreanDB = db) {
  await d.transaction("rw", d.settings, async () => {
    const cur = await getSettings(d);
    await d.settings.put({ ...cur, ...patch, key: SETTINGS_KEY });
  });
}

/** 確認匯入：一個 transaction 寫入卡組與新單字。絕不碰 progress。 */
export async function commitImport(plan: ImportPlan, d: KoreanDB = db) {
  await d.transaction("rw", d.words, d.decks, d.settings, async () => {
    const existing = await d.decks.get(plan.deck.id);
    if (!existing) {
      await d.decks.add({ ...plan.deck, createdAt: localDate() });
      const s = await getSettings(d);
      if (!s.enabledDecks.includes(plan.deck.id)) {
        await d.settings.put({ ...s, enabledDecks: [...s.enabledDecks, plan.deck.id], key: SETTINGS_KEY });
      }
    }
    if (plan.toAdd.length) await d.words.bulkAdd(plan.toAdd);
  });
}

/** 解析 + 預覽（讀目前 words 表比對重複） */
export async function previewImport(text: string, d: KoreanDB = db) {
  return planImport(text, await d.words.toArray());
}

let seeding: Promise<void> | null = null;
/** 第一次開啟（words 是空的）時匯入內建 daily.json，走同一套匯入邏輯 */
export function seedIfEmpty(d: KoreanDB = db): Promise<void> {
  if (!seeding) {
    seeding = (async () => {
      if ((await d.words.count()) > 0) return;
      const daily = await import("./data/decks/daily.json");
      const result = planImport(JSON.stringify(daily.default), []);
      if (result.ok) await commitImport(result.plan, d);
    })();
  }
  return seeding;
}

export async function getSession(d: KoreanDB = db): Promise<DailySession | undefined> {
  const row = await d.dailySession.get(SESSION_KEY);
  return row ? strip(row) : undefined;
}

/** 今天第一次開啟時抽字，之後當天都用同一組 */
export async function ensureTodaySession(d: KoreanDB = db, today = localDate()): Promise<DailySession> {
  return d.transaction("rw", d.dailySession, d.words, d.progress, d.settings, async () => {
    const cur = await getSession(d);
    if (cur && cur.date === today) return cur;
    const session = buildDailySession({
      words: await d.words.toArray(),
      progress: await d.progress.toArray(),
      settings: await getSettings(d),
      today
    });
    await d.dailySession.put({ ...session, key: SESSION_KEY });
    return session;
  });
}

/** 評分：寫入 progress 並推進 session */
export async function submitRating(wordId: string, rating: Rating, d: KoreanDB = db) {
  await d.transaction("rw", d.progress, d.dailySession, async () => {
    const session = await getSession(d);
    if (!session) return;
    const prev = await d.progress.get(wordId);
    await d.progress.put(rate(prev, wordId, rating, session.date));
    await d.dailySession.put({ ...advanceSession(session, wordId, rating), key: SESSION_KEY });
  });
}

export async function addCustomWord(
  fields: Omit<Word, "id" | "deck" | "order">,
  d: KoreanDB = db
): Promise<{ ok: true } | { ok: false; error: string }> {
  return d.transaction("rw", d.words, d.decks, d.settings, async () => {
    const korean = fields.korean.trim();
    if (await d.words.where("korean").equals(korean).count()) {
      return { ok: false as const, error: `「${korean}」已經在單字庫裡了` };
    }
    if (!(await d.decks.get(CUSTOM_DECK.id))) {
      await d.decks.add({ ...CUSTOM_DECK, createdAt: localDate() });
      const s = await getSettings(d);
      if (!s.enabledDecks.includes(CUSTOM_DECK.id)) {
        await d.settings.put({ ...s, enabledDecks: [...s.enabledDecks, CUSTOM_DECK.id], key: SETTINGS_KEY });
      }
    }
    const last = await d.words.where("deck").equals(CUSTOM_DECK.id).toArray();
    const order = last.reduce((m, w) => Math.max(m, w.order), 0) + 1;
    await d.words.add({
      ...fields,
      korean,
      id: `custom-${crypto.randomUUID()}`,
      deck: CUSTOM_DECK.id,
      order
    });
    return { ok: true as const };
  });
}

/* ---------- 進度備份 / 還原 ---------- */

export interface Backup {
  app: "korean-flashcards";
  version: 1;
  exportedAt: string;
  words: Word[];
  decks: Deck[];
  progress: Progress[];
  settings: Settings;
}

export async function exportBackup(d: KoreanDB = db): Promise<Backup> {
  return {
    app: "korean-flashcards",
    version: 1,
    exportedAt: new Date().toISOString(),
    words: await d.words.toArray(),
    decks: await d.decks.toArray(),
    progress: await d.progress.toArray(),
    settings: await getSettings(d)
  };
}

export function parseBackup(text: string): { ok: true; backup: Backup } | { ok: false; error: string } {
  let data: Partial<Backup>;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "檔案不是有效的 JSON" };
  }
  if (data?.app !== "korean-flashcards" || !Array.isArray(data.words) || !Array.isArray(data.progress) || !Array.isArray(data.decks)) {
    return { ok: false, error: "這不是本 App 匯出的進度備份檔" };
  }
  return { ok: true, backup: data as Backup };
}

/** 還原會整個取代 words / decks / progress / settings，並重新抽今天的字 */
export async function restoreBackup(backup: Backup, d: KoreanDB = db) {
  await d.transaction("rw", [d.words, d.decks, d.progress, d.settings, d.dailySession], async () => {
    await Promise.all([d.words.clear(), d.decks.clear(), d.progress.clear(), d.dailySession.clear()]);
    await d.words.bulkAdd(backup.words);
    await d.decks.bulkAdd(backup.decks);
    await d.progress.bulkAdd(backup.progress);
    await d.settings.put({ ...DEFAULT_SETTINGS, ...backup.settings, key: SETTINGS_KEY });
  });
}

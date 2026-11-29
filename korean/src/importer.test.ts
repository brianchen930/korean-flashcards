import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KoreanDB, commitImport, getSettings, previewImport, restoreBackup, exportBackup } from "./db";
import { findJsonErrorPos, planImport, wordListText } from "./importer";
import type { Word } from "./types";

const existing: Word[] = [
  { id: "daily-001", deck: "daily", korean: "같이", pronunciation: "[가치]", meaning: "一起", pos: "副詞", example: "", exampleZh: "", order: 1 },
  { id: "daily-002", deck: "daily", korean: "대박", pronunciation: "", meaning: "太讚了", pos: "", example: "", exampleZh: "", order: 2 }
];

const file = (words: unknown[], deck: unknown = { id: "kpop", name: "追星・演唱會" }) =>
  JSON.stringify({ deck, words }, null, 2);

describe("planImport", () => {
  it("不合法 JSON → 回傳錯誤（含行號）", () => {
    const text = '{\n  "deck": { "id": "kpop" },\n  "words": [\n    { "id": "a" ,, }\n  ]\n}';
    const r = planImport(text, existing);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/第 4 行/);
  });

  it("錯誤訊息沒有位置時，自己找出錯誤行號", () => {
    const text = '{\n  "deck": {"id": "k"},\n  "words": [\n    {"id": x}\n  ]\n}';
    expect(text.slice(0, findJsonErrorPos(text)).split("\n").length).toBe(4);
    const missingComma = '{\n  "a": 1\n  "b": 2\n}';
    expect(missingComma.slice(0, findJsonErrorPos(missingComma)).split("\n").length).toBe(3);
    expect(findJsonErrorPos('{"a": [1, 2]}')).toBe(13);
  });

  it("缺 deck.id 或 words 不是陣列 → 錯誤", () => {
    expect(planImport(JSON.stringify({ words: [] }), []).ok).toBe(false);
    expect(planImport(JSON.stringify({ deck: { id: "x" }, words: {} }), []).ok).toBe(false);
  });

  it("缺 korean 或 meaning（或 id）→ 標為格式錯誤", () => {
    const r = planImport(
      file([
        { id: "kpop-1", meaning: "應援棒" },
        { id: "kpop-2", korean: "응원봉" },
        { korean: "직캠", meaning: "直拍" },
        { id: "kpop-4", korean: "  팬싸  ", meaning: "簽售會" }
      ]),
      existing
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.invalid.map((i) => i.index)).toEqual([0, 1, 2]);
    expect(r.plan.invalid[0].reason).toContain("korean");
    expect(r.plan.invalid[1].reason).toContain("meaning");
    expect(r.plan.toAdd).toHaveLength(1);
    expect(r.plan.toAdd[0].korean).toBe("팬싸");
  });

  it("韓文已存在（即使在別的卡組，或前後有空白）→ 略過", () => {
    const r = planImport(
      file([
        { id: "kpop-1", korean: " 같이 ", meaning: "一起" },
        { id: "kpop-2", korean: "응원봉", meaning: "應援棒" },
        { id: "kpop-3", korean: "응원봉", meaning: "應援棒（同檔重複）" },
        { id: "daily-002", korean: "새거", meaning: "id 重複" }
      ]),
      existing
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.duplicates.map((d) => d.index)).toEqual([0, 2, 3]);
    expect(r.plan.toAdd.map((w) => w.id)).toEqual(["kpop-2"]);
  });

  it("deck 一律設為外層 deck.id；order 依陣列順序接在現有單字之後", () => {
    const r = planImport(
      file(
        [
          { id: "d-3", deck: "other", korean: "헐", meaning: "天啊" },
          { id: "d-4", korean: "진짜", meaning: "真的" }
        ],
        { id: "daily", name: "日常" }
      ),
      existing
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.toAdd.map((w) => [w.deck, w.order])).toEqual([
      ["daily", 3],
      ["daily", 4]
    ]);
  });
});

describe("commitImport（IndexedDB）", () => {
  let d: KoreanDB;
  beforeEach(async () => {
    d = new KoreanDB(`test-${Math.random()}`);
    await d.open();
  });
  afterEach(async () => {
    await d.delete();
  });

  it("匯入已學過的字 → 該字的 progress 完全不變；新卡組自動啟用", async () => {
    await d.words.bulkAdd(existing);
    await d.decks.add({ id: "daily", name: "日常", createdAt: "2026-11-01" });
    const learned = { wordId: "daily-001", status: "known" as const, nextReview: "2026-12-10", knownStreak: 2, reviewCount: 5, lastReviewed: "2026-11-10" };
    await d.progress.add(learned);

    const r = await previewImport(
      file([
        { id: "kpop-1", korean: "같이", meaning: "一起（重複）" },
        { id: "daily-001", korean: "다른", meaning: "同 id" },
        { id: "kpop-2", korean: "응원봉", meaning: "應援棒" }
      ]),
      d
    );
    if (!r.ok) throw new Error(r.error);
    await commitImport(r.plan, d);

    expect(await d.progress.toArray()).toEqual([learned]);
    expect((await d.words.get("daily-001"))?.korean).toBe("같이");
    expect(await d.words.count()).toBe(3);
    expect(await d.decks.get("kpop")).toMatchObject({ name: "追星・演唱會" });
    expect((await getSettings(d)).enabledDecks).toEqual(["kpop"]);
  });

  it("備份 → 還原 會還原 words / decks / progress", async () => {
    await d.words.bulkAdd(existing);
    await d.progress.add({ wordId: "daily-002", status: "hard", nextReview: "2026-11-30", knownStreak: 0, reviewCount: 1, lastReviewed: "2026-11-29" });
    const backup = await exportBackup(d);
    await d.words.clear();
    await d.progress.clear();
    await restoreBackup(JSON.parse(JSON.stringify(backup)), d);
    expect(await d.words.count()).toBe(2);
    expect(await d.progress.get("daily-002")).toMatchObject({ status: "hard" });
  });
});

describe("wordListText", () => {
  it("用頓號串成一行", () => {
    expect(wordListText(existing)).toBe("같이、대박");
  });
});

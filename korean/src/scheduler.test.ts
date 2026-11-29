import { describe, expect, it } from "vitest";
import { advanceSession, buildDailySession, interleave, rate, sessionProgress, sessionStats } from "./scheduler";
import type { Progress, Settings, Word } from "./types";

const TODAY = "2026-11-29";
const settings: Settings = { dailySize: 10, enabledDecks: ["daily"] };

function makeWords(n: number, deck = "daily", start = 1): Word[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${deck}-${String(start + i).padStart(3, "0")}`,
    deck,
    korean: `${deck}${start + i}`,
    pronunciation: "",
    meaning: "m",
    pos: "",
    example: "",
    exampleZh: "",
    order: start + i
  }));
}

function due(word: Word, status: Progress["status"], nextReview = "2026-11-28"): Progress {
  return { wordId: word.id, status, nextReview, knownStreak: 0, reviewCount: 1, lastReviewed: "2026-11-27" };
}

describe("buildDailySession", () => {
  it("全新使用者 → 10 個新字，依 order 排序", () => {
    const words = makeWords(30);
    const s = buildDailySession({ words, progress: [], settings, today: TODAY });
    expect(s.wordIds).toHaveLength(10);
    expect(s.newIds).toEqual(words.slice(0, 10).map((w) => w.id));
    expect(s.queue).toEqual(s.wordIds);
  });

  it("有 7 個 hard 到期 → 只取 5 個，新字至少 2 個", () => {
    const words = makeWords(30);
    const progress = words.slice(0, 7).map((w) => due(w, "hard"));
    const s = buildDailySession({ words, progress, settings, today: TODAY });
    const hardIds = new Set(progress.map((p) => p.wordId));
    expect(s.wordIds).toHaveLength(10);
    expect(s.wordIds.filter((id) => hardIds.has(id))).toHaveLength(5);
    expect(s.newIds.length).toBeGreaterThanOrEqual(2);
  });

  it("hard 5 + review 3 + 新字 2，且新字至少 2 個（dailySize 小時壓縮複習名額）", () => {
    const words = makeWords(30);
    const progress = [
      ...words.slice(0, 6).map((w) => due(w, "hard")),
      ...words.slice(6, 10).map((w) => due(w, "medium")),
      ...words.slice(10, 14).map((w) => due(w, "known"))
    ];
    const s10 = buildDailySession({ words, progress, settings, today: TODAY });
    expect(s10.wordIds).toHaveLength(10);
    expect(s10.newIds).toHaveLength(2);

    const s6 = buildDailySession({ words, progress, settings: { ...settings, dailySize: 6 }, today: TODAY });
    expect(s6.wordIds).toHaveLength(6);
    expect(s6.newIds).toHaveLength(2);
  });

  it("新字用完 → 用到期複習字補滿（hard → medium → known）", () => {
    const words = makeWords(12);
    const progress = [
      ...words.slice(0, 7).map((w) => due(w, "hard")),
      ...words.slice(7, 12).map((w) => due(w, "known"))
    ];
    const s = buildDailySession({ words, progress, settings, today: TODAY });
    expect(s.wordIds).toHaveLength(10);
    expect(s.newIds).toHaveLength(0);
    // 7 個 hard 全部進來（5 + 補 2），known 3 個
    expect(s.wordIds.filter((id) => progress.find((p) => p.wordId === id)?.status === "hard")).toHaveLength(7);
  });

  it("複習字不夠 → 用新字補滿", () => {
    const words = makeWords(30);
    const progress = [due(words[0], "hard")];
    const s = buildDailySession({ words, progress, settings, today: TODAY });
    expect(s.wordIds).toHaveLength(10);
    expect(s.newIds).toHaveLength(9);
  });

  it("未到期的字不會被抽；依 nextReview 由舊到新", () => {
    const words = makeWords(20);
    const progress = [
      due(words[0], "hard", "2026-11-30"), // 未到期
      due(words[1], "hard", "2026-11-28"),
      due(words[2], "hard", "2026-11-20")
    ];
    const s = buildDailySession({ words, progress, settings, today: TODAY });
    expect(s.wordIds).not.toContain(words[0].id);
    const reviewOrder = s.queue.filter((id) => id === words[1].id || id === words[2].id);
    expect(reviewOrder).toEqual([words[2].id, words[1].id]);
  });

  it("新字只從啟用的卡組抽，依卡組順序 → order", () => {
    const words = [...makeWords(5, "daily"), ...makeWords(5, "kpop"), ...makeWords(5, "travel")];
    const s = buildDailySession({
      words,
      progress: [],
      settings: { dailySize: 10, enabledDecks: ["kpop", "daily"] },
      today: TODAY
    });
    expect(s.newIds).toEqual([...makeWords(5, "kpop"), ...makeWords(5, "daily")].map((w) => w.id));
  });

  it("複習字與新字交錯排列", () => {
    const words = makeWords(30);
    const progress = words.slice(0, 5).map((w) => due(w, "hard"));
    const s = buildDailySession({ words, progress, settings, today: TODAY });
    const isNew = s.queue.map((id) => s.newIds.includes(id));
    // 前半與後半都有新字和複習字
    expect(isNew.slice(0, 5)).toContain(true);
    expect(isNew.slice(0, 5)).toContain(false);
    expect(isNew.slice(5)).toContain(true);
    expect(isNew.slice(5)).toContain(false);
  });
});

describe("interleave", () => {
  it("依比例交錯", () => {
    expect(interleave<string | number>(["a", "b"], [1, 2, 3, 4])).toEqual(["a", 1, 2, "b", 3, 4]);
    expect(interleave([], [1, 2])).toEqual([1, 2]);
  });
});

describe("rate", () => {
  it("不熟 → 明天、streak 歸零", () => {
    const p = rate({ wordId: "w", status: "known", nextReview: TODAY, knownStreak: 3, reviewCount: 4, lastReviewed: "x" }, "w", "hard", TODAY);
    expect(p).toMatchObject({ status: "hard", nextReview: "2026-11-30", knownStreak: 0, reviewCount: 5, lastReviewed: TODAY });
  });

  it("還沒很熟 → 3 天後", () => {
    expect(rate(undefined, "w", "medium", TODAY)).toMatchObject({ status: "medium", nextReview: "2026-12-02", knownStreak: 0 });
  });

  it("記熟間隔 14 → 30 → 60 → 120 → 120", () => {
    let p: Progress | undefined;
    let day = TODAY;
    const gaps: string[] = [];
    for (let i = 0; i < 5; i++) {
      p = rate(p, "w", "known", day);
      gaps.push(p.nextReview);
      day = p.nextReview;
    }
    expect(gaps).toEqual(["2026-12-13", "2027-01-12", "2027-03-13", "2027-07-11", "2027-11-08"]);
    expect(p!.knownStreak).toBe(5);
  });

  it("我已經會了 → 14 天、streak = 1，下次記熟是 30 天", () => {
    const p = rate(undefined, "w", "alreadyKnown", TODAY);
    expect(p).toMatchObject({ status: "known", nextReview: "2026-12-13", knownStreak: 1 });
    expect(rate(p, "w", "known", TODAY).nextReview).toBe("2026-12-29");
  });
});

describe("advanceSession", () => {
  const words = makeWords(3);
  const base = buildDailySession({ words, progress: [], settings: { dailySize: 3, enabledDecks: ["daily"] }, today: TODAY });
  const [a, b, c] = base.queue;

  it("不熟評分 → 當天重排一次且只一次", () => {
    let s = advanceSession(base, a, "hard");
    expect(s.queue).toEqual([b, c, a]);
    expect(s.requeued).toEqual([a]);
    s = advanceSession(s, b, "known");
    s = advanceSession(s, c, "medium");
    expect(s.queue).toEqual([a]);
    s = advanceSession(s, a, "hard"); // 第二次不熟不再重排
    expect(s.queue).toEqual([]);
    expect(s.requeued).toEqual([a]);
    expect(sessionStats(s)).toEqual({ newLearned: 3, reviewed: 0, hard: 1 });
  });

  it("重排那一次的評分會覆蓋前一次結果", () => {
    let s = advanceSession(base, a, "hard");
    s = advanceSession(s, b, "known");
    s = advanceSession(s, c, "known");
    s = advanceSession(s, a, "known");
    expect(s.results[a]).toBe("known");
    expect(sessionStats(s).hard).toBe(0);
  });

  it("進度：重排會讓總數 +1", () => {
    let s = advanceSession(base, a, "hard");
    expect(sessionProgress(s)).toEqual({ completed: 1, total: 4 });
    s = advanceSession(s, b, "known");
    expect(sessionProgress(s)).toEqual({ completed: 2, total: 4 });
  });
});

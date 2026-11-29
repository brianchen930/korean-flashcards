import { addDays } from "./dates";
import type { DailySession, Progress, Rating, Settings, Word } from "./types";

export const MIN_NEW = 2;
export const MAX_HARD = 5;
export const MAX_REVIEW = 3;
/** 記熟間隔：第 1 次 14 天、第 2 次 30 天、第 3 次 60 天、之後 120 天 */
export const KNOWN_INTERVALS = [14, 30, 60, 120];

export function knownInterval(streakBefore: number): number {
  return KNOWN_INTERVALS[Math.min(streakBefore, KNOWN_INTERVALS.length - 1)];
}

/** 評分 → 新的 progress（純函式） */
export function rate(
  prev: Progress | undefined,
  wordId: string,
  rating: Rating,
  today: string
): Progress {
  const base = {
    wordId,
    reviewCount: (prev?.reviewCount ?? 0) + 1,
    lastReviewed: today
  };
  switch (rating) {
    case "hard":
      return { ...base, status: "hard", nextReview: addDays(today, 1), knownStreak: 0 };
    case "medium":
      return { ...base, status: "medium", nextReview: addDays(today, 3), knownStreak: 0 };
    case "known": {
      const streak = prev?.knownStreak ?? 0;
      return {
        ...base,
        status: "known",
        nextReview: addDays(today, knownInterval(streak)),
        knownStreak: streak + 1
      };
    }
    case "alreadyKnown":
      return { ...base, status: "known", nextReview: addDays(today, 14), knownStreak: 1 };
  }
}

/** 評分後更新當天 session（純函式）：不熟且今天還沒重排過 → 排到最後再出現一次 */
export function advanceSession(
  session: DailySession,
  wordId: string,
  rating: Rating
): DailySession {
  const idx = session.queue.indexOf(wordId);
  const queue = idx >= 0 ? [...session.queue.slice(0, idx), ...session.queue.slice(idx + 1)] : [...session.queue];
  const requeued = [...session.requeued];
  if (rating === "hard" && !requeued.includes(wordId)) {
    queue.push(wordId);
    requeued.push(wordId);
  }
  const done = session.done.includes(wordId) ? session.done : [...session.done, wordId];
  return { ...session, queue, requeued, done, results: { ...session.results, [wordId]: rating } };
}

/** 新字卡只在「今天第一次出現且抽字時是新字」時顯示 */
export function isNewCard(session: DailySession, wordId: string): boolean {
  return session.newIds.includes(wordId) && !session.done.includes(wordId);
}

export function sessionProgress(session: DailySession) {
  const total = session.wordIds.length + session.requeued.length;
  return { completed: total - session.queue.length, total };
}

export function sessionStats(session: DailySession) {
  const newLearned = session.wordIds.filter((id) => session.newIds.includes(id)).length;
  const reviewed = session.wordIds.length - newLearned;
  const hard = Object.values(session.results).filter((r) => r === "hard").length;
  return { newLearned, reviewed, hard };
}

/** 依比例交錯兩個清單，避免前半全是複習、後半全是新字 */
export function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    // 誰的完成比例比較落後就先放誰
    const ra = a.length ? i / a.length : 1;
    const rb = b.length ? j / b.length : 1;
    if (i < a.length && (ra <= rb || j >= b.length)) out.push(a[i++]);
    else out.push(b[j++]);
  }
  return out;
}

export interface BuildInput {
  words: Word[];
  progress: Progress[];
  settings: Settings;
  today: string;
}

/** 每日抽字演算法（純函式），規則見 spec 4.2 */
export function buildDailySession({ words, progress, settings, today }: BuildInput): DailySession {
  const N = Math.max(1, settings.dailySize);
  const wordById = new Map(words.map((w) => [w.id, w]));
  const progressById = new Map(progress.map((p) => [p.wordId, p]));

  const due = (status: Progress["status"]) =>
    progress
      .filter((p) => p.status === status && p.nextReview <= today && wordById.has(p.wordId))
      .sort((x, y) => (x.nextReview < y.nextReview ? -1 : x.nextReview > y.nextReview ? 1 : 0))
      .map((p) => p.wordId);

  const hardDue = due("hard");
  const reviewDue = [...due("medium"), ...due("known")];

  const deckRank = new Map(settings.enabledDecks.map((d, i) => [d, i]));
  const newPool = words
    .filter((w) => deckRank.has(w.deck) && !progressById.has(w.id))
    .sort((x, y) => deckRank.get(x.deck)! - deckRank.get(y.deck)! || x.order - y.order)
    .map((w) => w.id);

  // 1–2. 複習名額
  const hardPick = hardDue.slice(0, MAX_HARD);
  const reviewPick = reviewDue.slice(0, MAX_REVIEW);

  // 4. 新字至少 MIN_NEW（若新字池夠），不夠就壓縮複習名額
  const minNew = Math.min(MIN_NEW, newPool.length, N);
  while (hardPick.length + reviewPick.length + minNew > N) {
    if (reviewPick.length) reviewPick.pop();
    else hardPick.pop();
  }
  const newCount = Math.max(0, N - hardPick.length - reviewPick.length);

  // 5. 新字
  const newPick = newPool.slice(0, newCount);

  // 6. 不足 N：先用剩下的到期複習字補（hard → medium → known），再用新字補
  const reviews = [...hardPick, ...reviewPick];
  const picked = new Set([...reviews, ...newPick]);
  for (const id of [...hardDue, ...reviewDue]) {
    if (picked.size >= N) break;
    if (!picked.has(id)) {
      reviews.push(id);
      picked.add(id);
    }
  }
  for (const id of newPool) {
    if (picked.size >= N) break;
    if (!picked.has(id)) {
      newPick.push(id);
      picked.add(id);
    }
  }

  // 7. 交錯排列
  const queue = interleave(reviews, newPick);
  return {
    date: today,
    wordIds: [...queue],
    queue,
    requeued: [],
    done: [],
    newIds: [...newPick],
    results: {}
  };
}

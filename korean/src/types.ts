export interface Word {
  id: string;
  deck: string;
  korean: string;
  pronunciation: string;
  meaning: string;
  pos: string;
  example: string;
  exampleZh: string;
  order: number;
}

export interface Deck {
  id: string;
  name: string;
  createdAt: string;
}

export type Status = "hard" | "medium" | "known";

/** 評分按鈕：三段評分 + 新字專用的「我已經會了」 */
export type Rating = Status | "alreadyKnown";

export interface Progress {
  wordId: string;
  status: Status;
  nextReview: string;
  knownStreak: number;
  reviewCount: number;
  lastReviewed: string;
}

export interface DailySession {
  date: string;
  wordIds: string[];
  queue: string[];
  requeued: string[];
  done: string[];
  /** 抽字時還沒有 progress 的字（決定顯示新字卡、統計「新學」） */
  newIds: string[];
  /** 每個字今天最後一次的評分（重排那一次會覆蓋） */
  results: Record<string, Rating>;
}

export interface Settings {
  dailySize: number;
  enabledDecks: string[];
}

export const DEFAULT_SETTINGS: Settings = { dailySize: 10, enabledDecks: [] };

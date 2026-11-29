import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import WordCard from "../components/WordCard";
import { db, getSession, submitRating } from "../db";
import { isNewCard, sessionProgress, sessionStats } from "../scheduler";
import { useKoreanVoice, VOICE_HINT } from "../tts";
import type { Rating } from "../types";

export default function Study({ onGoto }: { onGoto: (tab: string) => void }) {
  const session = useLiveQuery(() => getSession());
  const currentId = session?.queue[0];
  const word = useLiveQuery(() => (currentId ? db.words.get(currentId) : undefined), [currentId]);
  const voice = useKoreanVoice();
  const [busy, setBusy] = useState(false);

  if (!session) return <div className="center muted">載入中…</div>;

  const { completed, total } = sessionProgress(session);

  if (session.wordIds.length === 0) {
    return (
      <div className="done">
        <div className="done-mark">📭</div>
        <h2>今天沒有可以學的字</h2>
        <p className="muted">所有啟用卡組的新字都學完了，也沒有到期的複習字。</p>
        <div className="stack">
          <button className="btn primary" onClick={() => onGoto("import")}>匯入新單字</button>
          <button className="btn" onClick={() => onGoto("decks")}>啟用其他卡組</button>
        </div>
      </div>
    );
  }

  if (!currentId) {
    const stats = sessionStats(session);
    return (
      <div className="done">
        <div className="done-mark">🎉</div>
        <h2>今天完成！</h2>
        <div className="stats">
          <div><strong>{stats.newLearned}</strong><span>新學</span></div>
          <div><strong>{stats.reviewed}</strong><span>複習</span></div>
          <div><strong>{stats.hard}</strong><span>不熟</span></div>
        </div>
        <p className="muted">明天見！不熟的字明天會再出現。</p>
      </div>
    );
  }

  const rate = async (rating: Rating) => {
    if (busy) return;
    setBusy(true);
    try {
      await submitRating(currentId, rating);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="study">
      <div className="progress" aria-label={`進度 ${completed} / ${total}`}>
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${(completed / total) * 100}%` }} />
        </div>
        <span className="progress-text">
          {Math.min(completed + 1, total)} / {total}
        </span>
      </div>

      {voice === "missing" && <p className="hint">{VOICE_HINT}</p>}

      {word ? (
        <WordCard
          key={`${currentId}-${completed}`}
          word={word}
          isNew={isNewCard(session, currentId)}
          busy={busy}
          onRate={rate}
        />
      ) : (
        <div className="center muted">載入中…</div>
      )}
    </div>
  );
}

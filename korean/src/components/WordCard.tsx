import { useState } from "react";
import { speak } from "../tts";
import type { Rating, Word } from "../types";

interface Props {
  word: Word;
  isNew: boolean;
  busy: boolean;
  onRate: (rating: Rating) => void;
}

function SpeakButton({ text, small }: { text: string; small?: boolean }) {
  return (
    <button
      type="button"
      className={`speak ${small ? "speak-sm" : ""}`}
      aria-label="播放發音"
      onClick={() => speak(text)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );
}

export default function WordCard({ word, isNew, busy, onRate }: Props) {
  const [showMeaning, setShowMeaning] = useState(isNew);
  const [showZh, setShowZh] = useState(false);
  const meaning = word.pos ? `${word.meaning}（${word.pos}）` : word.meaning;

  return (
    <article className="card card-enter">
      <header className="card-head">
        <div className="word-row">
          <h1 className="korean" lang="ko">{word.korean}</h1>
          <SpeakButton text={word.korean} />
        </div>
        {isNew && <span className="badge">新字</span>}
      </header>

      {word.pronunciation && (
        <p className="pron" lang="ko">
          {word.pronunciation}
        </p>
      )}

      {showMeaning ? (
        <p className="meaning">{meaning}</p>
      ) : (
        <button type="button" className="reveal" onClick={() => setShowMeaning(true)}>
          顯示意思
        </button>
      )}

      {word.example && (
        <section className="example">
          <div className="example-row">
            <p className="example-ko" lang="ko">
              {word.example}
            </p>
            <SpeakButton text={word.example} small />
          </div>
          {showZh ? (
            <p className="example-zh">{word.exampleZh || "（沒有提供翻譯）"}</p>
          ) : (
            <button type="button" className="reveal reveal-sm" onClick={() => setShowZh(true)}>
              顯示翻譯
            </button>
          )}
        </section>
      )}

      <footer className="rate">
        <div className="rate-row">
          <button type="button" className="rate-btn hard" disabled={busy} onClick={() => onRate("hard")}>
            <span className="emoji">😵</span>不熟
          </button>
          <button type="button" className="rate-btn medium" disabled={busy} onClick={() => onRate("medium")}>
            <span className="emoji">🤔</span>還沒很熟
          </button>
          <button type="button" className="rate-btn known" disabled={busy} onClick={() => onRate("known")}>
            <span className="emoji">😎</span>記熟
          </button>
        </div>
        {isNew && (
          <button type="button" className="already" disabled={busy} onClick={() => onRate("alreadyKnown")}>
            ✅ 我已經會了
          </button>
        )}
      </footer>
    </article>
  );
}

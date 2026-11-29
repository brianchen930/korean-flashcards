import { useLiveQuery } from "dexie-react-hooks";
import { db, getSettings, saveSettings } from "../db";

export default function Decks() {
  const data = useLiveQuery(async () => {
    const [decks, words, progress, settings] = await Promise.all([
      db.decks.toArray(),
      db.words.toArray(),
      db.progress.toArray(),
      getSettings()
    ]);
    const learned = new Set(progress.map((p) => p.wordId));
    const rank = (id: string) => {
      const i = settings.enabledDecks.indexOf(id);
      return i < 0 ? Number.MAX_SAFE_INTEGER : i;
    };
    return {
      settings,
      decks: decks
        .map((d) => {
          const ws = words.filter((w) => w.deck === d.id);
          return { ...d, total: ws.length, learned: ws.filter((w) => learned.has(w.id)).length };
        })
        .sort((a, b) => rank(a.id) - rank(b.id) || a.createdAt.localeCompare(b.createdAt))
    };
  });

  if (!data) return <div className="center muted">載入中…</div>;

  const toggle = async (id: string, on: boolean) => {
    const s = await getSettings();
    const enabledDecks = on ? [...s.enabledDecks.filter((d) => d !== id), id] : s.enabledDecks.filter((d) => d !== id);
    await saveSettings({ enabledDecks });
  };

  return (
    <div className="page">
      <h2 className="page-title">卡組</h2>
      <p className="muted small">新字只會從啟用的卡組抽出。變更從明天的卡組開始生效。</p>
      {data.decks.length === 0 && <p className="muted">還沒有卡組，到「匯入」頁加入單字吧。</p>}
      <ul className="deck-list">
        {data.decks.map((d) => {
          const on = data.settings.enabledDecks.includes(d.id);
          const pct = d.total ? Math.round((d.learned / d.total) * 100) : 0;
          return (
            <li key={d.id} className={`deck ${on ? "" : "off"}`}>
              <label className="deck-label">
                <input type="checkbox" checked={on} onChange={(e) => toggle(d.id, e.target.checked)} />
                <span className="deck-body">
                  <span className="deck-name">{d.name}</span>
                  <span className="deck-meta">
                    已學 {d.learned} / {d.total}
                  </span>
                  <span className="mini-bar">
                    <span style={{ width: `${pct}%` }} />
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

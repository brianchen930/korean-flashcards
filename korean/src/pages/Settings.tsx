import { useLiveQuery } from "dexie-react-hooks";
import { useRef, useState } from "react";
import { compactDate, localDate } from "../dates";
import { ensureTodaySession, exportBackup, getSettings, parseBackup, restoreBackup, saveSettings } from "../db";
import { speak, useKoreanVoice, VOICE_HINT } from "../tts";

export default function Settings() {
  const settings = useLiveQuery(() => getSettings());
  const voice = useKoreanVoice();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!settings) return <div className="center muted">載入中…</div>;

  const setSize = (n: number) => saveSettings({ dailySize: Math.max(1, Math.min(50, n)) });

  const doExport = async () => {
    const backup = await exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `korean-backup-${compactDate(localDate())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg({ ok: true, text: `已匯出 ${backup.words.length} 個單字、${backup.progress.length} 筆進度` });
  };

  const doRestore = async (f: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    const r = parseBackup(await f.text());
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      return;
    }
    const { words, progress } = r.backup;
    if (!window.confirm(`還原會用備份檔「取代」目前所有單字與進度（${words.length} 個單字、${progress.length} 筆進度）。確定嗎？`)) return;
    await restoreBackup(r.backup);
    await ensureTodaySession();
    setMsg({ ok: true, text: "還原完成" });
  };

  return (
    <div className="page">
      <h2 className="page-title">設定</h2>

      <section className="setting">
        <div className="setting-head">
          <span>每日張數</span>
          <div className="stepper">
            <button type="button" aria-label="減少" onClick={() => setSize(settings.dailySize - 1)}>−</button>
            <output>{settings.dailySize}</output>
            <button type="button" aria-label="增加" onClick={() => setSize(settings.dailySize + 1)}>＋</button>
          </div>
        </div>
        <p className="muted small">從明天的卡組開始生效。</p>
      </section>

      <section className="setting">
        <div className="setting-head">
          <span>韓文發音</span>
          <button type="button" className="btn sm" onClick={() => speak("안녕하세요")}>🔊 試聽</button>
        </div>
        <p className="muted small">
          {voice === "ready" && "已找到韓文語音。"}
          {voice === "checking" && "正在檢查語音…"}
          {voice === "missing" && VOICE_HINT}
          {voice === "unsupported" && "這個瀏覽器不支援語音朗讀。"}
        </p>
      </section>

      <section className="setting">
        <div className="setting-head">
          <span>進度備份</span>
        </div>
        <p className="muted small">完整備份單字、卡組與學習進度。清除瀏覽器資料或換手機前，記得先匯出。</p>
        <div className="stack">
          <button type="button" className="btn" onClick={doExport}>⬇️ 匯出進度</button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>⬆️ 從備份還原</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => doRestore(e.target.files?.[0])} />
        {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
      </section>

      <p className="muted small center-text">所有資料都只存在這台裝置上。</p>
    </div>
  );
}

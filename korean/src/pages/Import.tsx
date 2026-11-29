import { useLiveQuery } from "dexie-react-hooks";
import { useRef, useState } from "react";
import { commitImport, db, previewImport } from "../db";
import { wordListText, type ImportItem, type ImportPlan } from "../importer";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function ItemList({ items }: { items: ImportItem[] }) {
  return (
    <ul className="item-list">
      {items.map((it) => (
        <li key={it.index}>
          <span className="idx">#{it.index + 1}</span>
          <span lang="ko">{it.korean || "（無韓文）"}</span>
          <span className="muted">{it.meaning}</span>
          <span className="reason">{it.reason}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Import() {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wordCount = useLiveQuery(() => db.words.count());

  const preview = async (src: string) => {
    setResult(null);
    setPlan(null);
    const r = await previewImport(src);
    if (r.ok) {
      setError(null);
      setPlan(r.plan);
    } else setError(r.error);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const content = await f.text();
    setText(content);
    await preview(content);
    if (fileRef.current) fileRef.current.value = "";
  };

  const confirm = async () => {
    if (!plan) return;
    await commitImport(plan);
    setResult(`已匯入 ${plan.toAdd.length} 個單字到「${plan.deck.name}」`);
    setPlan(null);
    setText("");
  };

  const copyList = async () => {
    const words = await db.words.toArray();
    const ok = await copyText(wordListText(words));
    setCopied(ok ? `已複製 ${words.length} 個單字` : "複製失敗，請手動選取");
    window.setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div className="page">
      <h2 className="page-title">匯入單字</h2>
      <p className="muted small">請 Claude 生成某主題的單字檔，再從這裡匯入。已存在的韓文會自動略過，學習進度不會被改動。</p>

      <div className="import-box">
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          📄 選擇 JSON 檔案
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <div className="or">或貼上文字</div>
        <textarea
          className="json-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPlan(null);
            setError(null);
          }}
          placeholder={'{\n  "deck": { "id": "kpop", "name": "追星・演唱會" },\n  "words": [ ... ]\n}'}
          spellCheck={false}
          rows={8}
        />
        <button type="button" className="btn primary" disabled={!text.trim()} onClick={() => preview(text)}>
          預覽
        </button>
      </div>

      {error && <p className="err">{error}</p>}
      {result && <p className="ok">{result}</p>}

      {plan && (
        <section className="preview">
          <h3 className="section-title">
            卡組：{plan.deck.name} <span className="muted small">({plan.deck.id})</span>
          </h3>
          <div className="preview-counts">
            <span className="c-add">新增 {plan.toAdd.length} 個</span>
            <span className="c-dup">重複略過 {plan.duplicates.length} 個</span>
            <span className="c-bad">格式錯誤 {plan.invalid.length} 個</span>
          </div>
          {plan.toAdd.length > 0 && (
            <details>
              <summary>新增清單</summary>
              <ul className="item-list">
                {plan.toAdd.map((w) => (
                  <li key={w.id}>
                    <span lang="ko">{w.korean}</span>
                    <span className="muted">{w.meaning}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plan.duplicates.length > 0 && (
            <details>
              <summary>重複略過</summary>
              <ItemList items={plan.duplicates} />
            </details>
          )}
          {plan.invalid.length > 0 && (
            <details open>
              <summary>格式錯誤</summary>
              <ItemList items={plan.invalid} />
            </details>
          )}
          <div className="stack">
            <button type="button" className="btn primary" disabled={plan.toAdd.length === 0} onClick={confirm}>
              確認匯入
            </button>
            <button type="button" className="btn ghost" onClick={() => setPlan(null)}>
              取消
            </button>
          </div>
        </section>
      )}

      <section className="export">
        <h3 className="section-title">匯出單字清單</h3>
        <p className="muted small">把所有單字用頓號串成一行，貼給 Claude，請它生成新單字時避開已經有的字。</p>
        <button type="button" className="btn" onClick={copyList} disabled={!wordCount}>
          📋 複製單字清單（{wordCount ?? 0} 個）
        </button>
        {copied && <p className="ok">{copied}</p>}
      </section>
    </div>
  );
}

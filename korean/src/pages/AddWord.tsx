import { useLiveQuery } from "dexie-react-hooks";
import { useState, type FormEvent } from "react";
import { addCustomWord, CUSTOM_DECK, db } from "../db";
import { speak } from "../tts";

const EMPTY = { korean: "", meaning: "", pronunciation: "", pos: "", example: "", exampleZh: "" };

export default function AddWord() {
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const customWords = useLiveQuery(() => db.words.where("deck").equals(CUSTOM_DECK.id).reverse().sortBy("order"));

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.korean.trim() || !form.meaning.trim()) {
      setMsg({ ok: false, text: "韓文和中文意思是必填的" });
      return;
    }
    const trimmed = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) as typeof EMPTY;
    const r = await addCustomWord(trimmed);
    if (r.ok) {
      setMsg({ ok: true, text: `已加入「${trimmed.korean}」，會當作新字出現` });
      setForm(EMPTY);
    } else setMsg({ ok: false, text: r.error });
  };

  return (
    <div className="page">
      <h2 className="page-title">我的單字本</h2>
      <form className="form" onSubmit={submit}>
        <label>
          <span>韓文 <em>必填</em></span>
          <input lang="ko" value={form.korean} onChange={set("korean")} placeholder="같이" autoComplete="off" />
        </label>
        <label>
          <span>中文意思 <em>必填</em></span>
          <input value={form.meaning} onChange={set("meaning")} placeholder="一起" autoComplete="off" />
        </label>
        <div className="form-2">
          <label>
            讀音
            <input lang="ko" value={form.pronunciation} onChange={set("pronunciation")} placeholder="[가치]" autoComplete="off" />
          </label>
          <label>
            詞性
            <input value={form.pos} onChange={set("pos")} placeholder="副詞" autoComplete="off" />
          </label>
        </div>
        <label>
          例句
          <input lang="ko" value={form.example} onChange={set("example")} placeholder="우리 같이 콘서트 가자!" autoComplete="off" />
        </label>
        <label>
          例句翻譯
          <input value={form.exampleZh} onChange={set("exampleZh")} placeholder="我們一起去演唱會吧！" autoComplete="off" />
        </label>
        {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
        <button className="btn primary" type="submit">加入單字本</button>
      </form>

      {customWords && customWords.length > 0 && (
        <>
          <h3 className="section-title">已加入 {customWords.length} 個</h3>
          <ul className="word-list">
            {customWords.map((w) => (
              <li key={w.id}>
                <button type="button" className="link-ko" lang="ko" onClick={() => speak(w.korean)}>
                  {w.korean}
                </button>
                <span className="muted">{w.meaning}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

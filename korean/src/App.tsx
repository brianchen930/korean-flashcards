import { useEffect, useState, type ReactNode } from "react";
import { ensureTodaySession, seedIfEmpty } from "./db";
import AddWord from "./pages/AddWord";
import Decks from "./pages/Decks";
import Import from "./pages/Import";
import Settings from "./pages/Settings";
import Study from "./pages/Study";

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

const TABS = [
  { id: "study", label: "學習", icon: icon(<><rect x="4" y="5" width="13" height="15" rx="2" /><path d="M8 3h10a2 2 0 0 1 2 2v12" /></>) },
  { id: "decks", label: "卡組", icon: icon(<><path d="M4 7h16M4 12h16M4 17h10" /></>) },
  { id: "add", label: "單字本", icon: icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 8v8M8 12h8" /></>) },
  { id: "import", label: "匯入", icon: icon(<><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></>) },
  { id: "settings", label: "設定", icon: icon(<><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>) }
] as const;

type TabId = (typeof TABS)[number]["id"];

const tabFromHash = (): TabId => {
  const h = window.location.hash.slice(1);
  return (TABS.find((t) => t.id === h)?.id ?? "study") as TabId;
};

export default function App() {
  const [tab, setTab] = useState<TabId>(tabFromHash);
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        await seedIfEmpty();
        await ensureTodaySession();
        setReady(true);
        navigator.storage?.persist?.().catch(() => {});
      } catch (e) {
        setInitError(e instanceof Error ? e.message : String(e));
      }
    })();
    // App 一直開著跨過午夜，回到前景時換成新的一天
    const onVisible = () => {
      if (document.visibilityState === "visible") ensureTodaySession().catch(() => {});
    };
    const onHash = () => setTab(tabFromHash());
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("hashchange", onHash);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const goto = (id: string) => {
    window.location.hash = id === "study" ? "" : id;
    setTab(tabFromHash());
  };

  let page: ReactNode;
  if (initError) page = <p className="err page">無法開啟資料庫：{initError}</p>;
  else if (!ready) page = <div className="center muted">載入中…</div>;
  else if (tab === "study") page = <Study onGoto={goto} />;
  else if (tab === "decks") page = <Decks />;
  else if (tab === "add") page = <AddWord />;
  else if (tab === "import") page = <Import />;
  else page = <Settings />;

  return (
    <div className="app">
      <main className="main">{page}</main>
      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tab ${tab === t.id ? "active" : ""}`}
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => goto(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

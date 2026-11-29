import { useEffect, useState } from "react";

const supported = typeof window !== "undefined" && "speechSynthesis" in window;

function koreanVoice(): SpeechSynthesisVoice | undefined {
  if (!supported) return undefined;
  return speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("ko"));
}

export function speak(text: string) {
  if (!supported || !text) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ko-KR";
  u.rate = 0.9;
  const ko = koreanVoice();
  if (ko) u.voice = ko;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export type VoiceState = "checking" | "ready" | "missing" | "unsupported";

/** getVoices() 一開始可能是空的，要監聽 voiceschanged */
export function useKoreanVoice(): VoiceState {
  const [state, setState] = useState<VoiceState>(supported ? "checking" : "unsupported");
  useEffect(() => {
    if (!supported) return;
    const check = () => {
      const voices = speechSynthesis.getVoices();
      if (koreanVoice()) setState("ready");
      else if (voices.length) setState("missing");
    };
    check();
    speechSynthesis.addEventListener("voiceschanged", check);
    // 有些瀏覽器永遠不觸發 voiceschanged，等一下還是沒有就當作沒有
    const t = window.setTimeout(() => setState((s) => (s === "checking" ? (koreanVoice() ? "ready" : "missing") : s)), 2500);
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", check);
      window.clearTimeout(t);
    };
  }, []);
  return state;
}

export const VOICE_HINT =
  "找不到韓文語音。請到 Android「設定 → 文字轉語音 → Google 語音服務 → 安裝語音資料」下載韓文（한국어）。";

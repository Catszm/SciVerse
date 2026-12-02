import { useEffect, useRef, useState } from "react";

export function SpeechButton({ word }: { word: string }) {
  const [accent, setAccent] = useState("en-GB");
  const [message, setMessage] = useState("点击发音；语音由本机浏览器提供。");
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const supported =
    typeof window.speechSynthesis !== "undefined" &&
    typeof window.SpeechSynthesisUtterance !== "undefined";
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (speech.current && supported) window.speechSynthesis.cancel();
    },
    [word],
  );
  function speak() {
    if (!supported) {
      setMessage("当前浏览器不支持语音发音。请参考音标继续练习。");
      return;
    }
    if (playing) {
      window.speechSynthesis.cancel();
      setPlaying(false);
      setMessage("已停止发音。");
      return;
    }
    const voices = window.speechSynthesis
      .getVoices()
      .filter((v) => /^en(?:-|_)/i.test(v.lang));
    const voice =
      voices.find((v) => v.lang.replace("_", "-") === accent) ?? voices[0];
    if (!voice) {
      setMessage(
        "当前设备没有可用的英语语音。可稍后重试，或参考音标继续练习。",
      );
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(word);
      speech.current = utterance;
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.8;
      utterance.onstart = () => {
        clearTimeout(timer.current);
        setPlaying(true);
        setMessage(
          `正在播放${voice.lang.replace("_", "-") === "en-GB" ? "英式" : voice.lang.replace("_", "-") === "en-US" ? "美式" : "英语"}发音。`,
        );
      };
      utterance.onend = () => {
        clearTimeout(timer.current);
        setPlaying(false);
        setMessage("发音已结束，可再次播放。");
      };
      utterance.onerror = () => {
        clearTimeout(timer.current);
        setPlaying(false);
        setMessage("发音未能完成。请检查设备声音，或参考音标继续练习。");
      };
      setMessage("正在请求本机语音…");
      timer.current = setTimeout(() => {
        window.speechSynthesis.cancel();
        setPlaying(false);
        setMessage("语音未启动。请检查浏览器语音设置，或参考音标继续练习。");
      }, 4000);
      window.speechSynthesis.speak(utterance);
    } catch {
      clearTimeout(timer.current);
      setPlaying(false);
      setMessage("发音不可用，请参考音标继续练习。");
    }
  }
  return (
    <div className="speech-control">
      <div>
        <button type="button" onClick={speak}>
          {playing ? "停止发音" : "播放单词发音"}
        </button>
        <label>
          发音口音
          <select
            aria-label="发音口音"
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
          >
            <option value="en-GB">英式优先</option>
            <option value="en-US">美式优先</option>
          </select>
        </label>
      </div>
      <p role="status">
        {supported ? message : "当前浏览器不支持语音发音。请参考音标继续练习。"}
      </p>
    </div>
  );
}

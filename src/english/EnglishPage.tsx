import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type CSSProperties,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthProvider";
import { SpeechButton } from "./SpeechButton";
import { TextbookLibrary } from "./TextbookLibrary";
import { QuizPractice } from "./QuizPractice";
import {
  regions,
  methods,
  levelStatus,
  localTime,
  type Word,
  type Memory,
  type Run,
  type EnglishState,
  type AnswerResult,
  type Region,
  type Level,
} from "./types";
import "./english.css";

function Picture({ word }: { word: Word }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <div className="word-picture picture-fallback">
      插图暂不可用：{word.imageAlt}
    </div>
  ) : (
    <img
      className="word-picture"
      src={word.imagePath}
      alt={word.imageAlt}
      onError={() => setFailed(true)}
    />
  );
}
function RegionArt({ region }: { region: Region }) {
  return (
    <svg viewBox="0 0 200 100" aria-hidden="true" className="region-art">
      <ellipse
        cx="100"
        cy="80"
        rx="80"
        ry="13"
        fill="currentColor"
        opacity=".18"
      />
      {region === "village" ? (
        <>
          <path
            d="m63 48 36-28 36 28v34H63z"
            fill="currentColor"
            opacity=".65"
          />
          <path
            d="M53 48 99 12l46 36M94 82V57h15v25"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
          />
          <circle cx="153" cy="23" r="12" fill="#dfbd62" />
        </>
      ) : region === "forest" ? (
        <>
          {[50, 100, 150].map((x, i) => (
            <g key={x} transform={`translate(${x} ${i === 1 ? -7 : 5})`}>
              <path d="m-25 66 25-45 25 45z" fill="currentColor" opacity=".7" />
              <path d="M0 62v25" stroke="currentColor" strokeWidth="7" />
            </g>
          ))}
        </>
      ) : region === "ocean" ? (
        <>
          <path
            d="M23 69q20-18 39 0t39 0 39 0 39 0M30 85q20-18 39 0t39 0 39 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
          />
          <path d="M82 56h51l-12 16H93z" fill="currentColor" />
          <path d="M107 53V15l-26 38z" fill="currentColor" opacity=".7" />
        </>
      ) : region === "city" ? (
        <>
          {[44, 82, 125].map((x, i) => (
            <g key={x}>
              <rect
                x={x}
                y={35 - (i % 2) * 15}
                width="30"
                height={46 + (i % 2) * 15}
                rx="3"
                fill="currentColor"
                opacity=".6"
              />
              <path
                d={`M${x + 8} 47h13m-13 12h13m-13 12h13`}
                stroke="var(--surface-solid)"
                strokeWidth="3"
              />
            </g>
          ))}
        </>
      ) : (
        <>
          <circle cx="100" cy="48" r="25" fill="currentColor" opacity=".6" />
          <ellipse
            cx="100"
            cy="48"
            rx="51"
            ry="12"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            transform="rotate(-25 100 48)"
          />
          <path
            d="m47 28 4 7 8 2-8 3-4 8-3-8-8-3 8-2zm111 28 3 6 7 2-7 3-3 7-3-7-7-3 7-2z"
            fill="currentColor"
          />
        </>
      )}
    </svg>
  );
}
function WordDetails({ word, memory }: { word: Word; memory?: Memory | null }) {
  return (
    <>
      <Picture word={word} />
      <div className="word-name">
        <h2 lang="en">{word.spelling}</h2>
        <span lang="en">{word.ipa}</span>
        <p>
          {word.partOfSpeech} · {word.meaningZh}
        </p>
      </div>
      <SpeechButton word={word.spelling} />
      <div className="memory-note">
        <strong>{methods[word.memoryMethod]}</strong>
        <p>{word.associationNoteZh}</p>
      </div>
      <blockquote>
        <p lang="en">{word.exampleEn}</p>
        <p>{word.exampleZh}</p>
      </blockquote>
      <p className="word-meta">
        {["七", "八", "九"][word.grade - 7]}年级 · {word.book} ·{" "}
        {word.unitTitle}
      </p>
      {memory && (
        <div className="word-metrics">
          <span>已学 {memory.studyCount} 次</span>
          <span>全对 {memory.correctCount} 次</span>
          <span>
            拼写正确率{" "}
            {Math.round(
              (memory.spellingCorrect / Math.max(1, memory.spellingAttempts)) *
                100,
            )}
            %
          </span>
          <span>连续全对 {memory.consecutiveCorrect} 次</span>
          <span>最近学习：{localTime(memory.lastStudiedAt)}</span>
          <span>下次复习：{localTime(memory.nextReviewAt)}</span>
        </div>
      )}
      <details className="word-source">
        <summary>词库来源与核对说明</summary>
        <p>{word.version}</p>
        <p>{word.checkedNote}</p>
        <a href={word.sourceUrl} target="_blank" rel="noreferrer">
          查看词典核对来源
        </a>
      </details>
    </>
  );
}
function Preview({
  word,
  memory,
  canLearn,
  onClose,
  onStart,
}: {
  word: Word;
  memory?: Memory;
  canLearn: boolean;
  onClose: () => void;
  onStart: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="word-dialog"
      ref={dialog}
      onCancel={onClose}
      aria-label={`${word.spelling} 单词卡片`}
    >
      <div className="dialog-top">
        <span>单词图鉴</span>
        <button autoFocus onClick={onClose}>
          关闭词卡
        </button>
      </div>
      <WordDetails word={word} memory={memory} />
      <div className="dialog-actions">
        <button
          className="english-primary"
          disabled={!canLearn}
          onClick={onStart}
        >
          {memory
            ? "复习这个词"
            : canLearn
              ? "开始练习"
              : "请先登录或完成前一关"}
        </button>
      </div>
    </dialog>
  );
}
const steps = [
  "观察与联想",
  "词义辨认",
  "图片提示回忆",
  "拼写挑战",
  "例句应用",
  "本次结果",
];
function LearningRun({
  run,
  busy,
  feedback,
  onAnswer,
  onContinue,
  onLeave,
  onAgain,
}: {
  run: Run;
  busy: boolean;
  feedback: AnswerResult["feedback"] | null;
  onAnswer: (answer: string, rating?: string) => void;
  onContinue: () => void;
  onLeave: () => void;
  onAgain: () => void;
}) {
  const [answer, setAnswer] = useState(""),
    [rating, setRating] = useState("");
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    setAnswer("");
    setRating("");
  }, [run.id, run.currentStep]);
  useEffect(() => {
    if (feedback) section.current?.focus();
  }, [feedback]);
  function submit(e: FormEvent) {
    e.preventDefault();
    onAnswer(answer, run.currentStep === 2 ? rating : undefined);
  }
  const word = run.word;
  return (
    <section
      className="panel learning-run"
      tabIndex={-1}
      ref={section}
      aria-label="单词学习关卡"
    >
      <div className="learning-top">
        <span className="section-label">
          {run.purpose === "review" ? "复习任务" : "冒险关卡"}
        </span>
        <button onClick={onLeave} disabled={busy}>
          返回地图
        </button>
      </div>
      <ol className="learning-steps" aria-label="学习步骤">
        {steps.slice(0, 5).map((s, i) => (
          <li
            key={s}
            aria-current={run.currentStep === i ? "step" : undefined}
            className={i < run.currentStep ? "step-done" : ""}
          >
            {s}
          </li>
        ))}
      </ol>
      {feedback ? (
        <div
          className={`answer-feedback ${feedback.correct ? "is-correct" : "needs-work"}`}
          role="status"
        >
          <span className="result-symbol" aria-hidden="true">
            {feedback.correct ? "✓" : "再试一次"}
          </span>
          <h2>{feedback.correct ? "这一步答对了" : "这个词还需要巩固"}</h2>
          <p>
            正确答案：
            <strong lang={feedback.step === 1 ? "zh-CN" : "en"}>
              {feedback.expected}
            </strong>
          </p>
          <p>{feedback.explanation}</p>
          <button className="english-primary" onClick={onContinue}>
            {run.currentStep === 5
              ? "查看本次结果"
              : `继续${steps[run.currentStep]}`}
          </button>
        </div>
      ) : run.currentStep === 5 ? (
        <div className="run-result">
          <span
            className="result-stars"
            aria-label={`${run.stars} 颗星，共 3 颗`}
          >
            {"★".repeat(run.stars)}
            {"☆".repeat(3 - run.stars)}
          </span>
          <h2>{run.stars > 0 ? "本次挑战完成" : "完成学习，继续巩固"}</h2>
          <p>
            本次获得 <strong>{run.reward}</strong> 经验，已计入统一积分。
          </p>
          <p>
            {run.reward === 0
              ? "已领过的学习奖励不会重复发放；多次练习仍会更新复习记录。"
              : "首次有效学习奖励 10 分，首次满星额外 5 分。"}
          </p>
          <div className="mastery-grid">
            {[
              ["认识", run.memory?.recognizes],
              ["能够回忆", run.memory?.recalls],
              ["能够拼写", run.memory?.spells],
              ["语境运用", run.memory?.usesInContext],
            ].map(([label, passed]) => (
              <div key={String(label)}>
                <span>{label}</span>
                <strong>{passed ? "本次通过" : "需要巩固"}</strong>
              </div>
            ))}
          </div>
          <p>
            {run.memory?.masteryLevel === 4
              ? "已掌握：连续两次完整客观练习全对，并自评“记住了”。"
              : "当前处于巩固阶段：一次全对或只选择“记住了”不会直接判为掌握。"}
          </p>
          <p>
            下次复习：{localTime(run.memory?.nextReviewAt ?? null)}（北京时间）
          </p>
          <div className="run-actions">
            <button className="english-primary" onClick={onLeave}>
              查看地图与进度
            </button>
            <button onClick={onAgain} disabled={busy}>
              再练一次
            </button>
          </div>
        </div>
      ) : (
        <>
          <h2 className="step-heading">{steps[run.currentStep]}</h2>
          {run.currentStep === 0 ? (
            <>
              <div className="study-layout">
                <WordDetails word={word} memory={run.memory} />
              </div>
              <button
                className="english-primary"
                disabled={busy}
                onClick={() => onAnswer("")}
              >
                开始词义辨认
              </button>
            </>
          ) : run.currentStep === 1 ? (
            <>
              <p>请选择这个单词的中文意思。</p>
              <div className="recognition-word">
                <strong lang="en">{word.spelling}</strong>
                <span lang="en">{word.ipa}</span>
              </div>
              <div className="meaning-choices">
                {run.choices.map((choice) => (
                  <button
                    key={choice}
                    disabled={busy}
                    onClick={() => onAnswer(choice)}
                  >
                    {choice}
                  </button>
                ))}
              </div>
              <button
                className="skip-answer"
                disabled={busy}
                onClick={() => onAnswer("")}
              >
                暂时不会
              </button>
            </>
          ) : (
            <form
              onSubmit={submit}
              className="challenge-form"
              key={`${run.id}-${run.currentStep}`}
            >
              {run.currentStep === 2 ? (
                <>
                  <Picture word={word} />
                  <p>
                    看图回忆英文，先尝试写出单词，再选择现在的感受。提交后才会显示答案。
                  </p>
                </>
              ) : run.currentStep === 3 ? (
                <>
                  <SpeechButton word={word.spelling} />
                  <div className="spelling-prompt">
                    <p>
                      {word.partOfSpeech} · {word.meaningZh}
                    </p>
                    <p lang="en">{word.ipa}</p>
                    <p>可听音作答；语音不可用时，根据词义和音标完成拼写。</p>
                  </div>
                </>
              ) : (
                <>
                  <p className="context-prompt" lang="en">
                    {word.contextPrompt}
                  </p>
                  <p>{word.contextZh}</p>
                  <p>填写一个合适的英文单词，注意词形。</p>
                </>
              )}
              <label className="answer-label">
                {run.currentStep === 2
                  ? "回忆出的英文"
                  : run.currentStep === 3
                    ? "英文拼写"
                    : "例句中的单词"}
                <input
                  name="answer"
                  aria-label={
                    run.currentStep === 2
                      ? "回忆出的英文"
                      : run.currentStep === 3
                        ? "英文拼写"
                        : "例句中的单词"
                  }
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  maxLength={100}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode="text"
                  disabled={busy}
                />
              </label>
              {run.currentStep === 2 && (
                <fieldset className="self-rating">
                  <legend>你现在的感受</legend>
                  {[
                    ["unknown", "不会"],
                    ["fuzzy", "模糊"],
                    ["remember", "记住了"],
                  ].map(([value, label]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="rating"
                        value={value}
                        required
                        checked={rating === value}
                        onChange={() => setRating(value)}
                        disabled={busy}
                      />
                      {label}
                    </label>
                  ))}
                  <p>自评帮助安排复习，掌握程度还需通过实际练习判断。</p>
                </fieldset>
              )}
              <div className="run-actions">
                <button
                  className="english-primary"
                  type="submit"
                  disabled={busy}
                >
                  {busy
                    ? "正在判分…"
                    : run.currentStep === 2
                      ? "提交回忆"
                      : run.currentStep === 3
                        ? "检查拼写"
                        : "检查例句"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAnswer("", run.currentStep === 2 ? "unknown" : undefined)
                  }
                >
                  暂时不会，继续巩固
                </button>
              </div>
            </form>
          )}
        </>
      )}
      <p className="session-note">
        已提交的步骤保存在账号中，24 小时内可继续。未提交的输入不会保存。
      </p>
    </section>
  );
}

export function EnglishPage() {
  const { account, loading } = useAuth();
  return loading ? (
    <section className="panel">
      <h1>英语冒险岛</h1>
      <p>正在恢复学习账号…</p>
    </section>
  ) : (
    <Island key={account?.id ?? "guest"} />
  );
}
function Island() {
  const { account, mutate, refreshAccount, visit } = useAuth();
  const [params, setParams] = useSearchParams();
  const latestParams = useRef(params);
  useEffect(() => {
    latestParams.current = params;
  }, [params]);
  const gradeParam = Number(params.get("grade"));
  const grade = [7, 8, 9].includes(gradeParam)
    ? gradeParam
    : (account?.grade ?? 7);
  const tab = ["quiz", "map", "words", "review", "textbooks"].includes(params.get("tab") ?? "")
    ? params.get("tab")!
    : "quiz";
  const unit = params.get("unit") ?? "all";
  const runId = params.get("run");
  const [words, setWords] = useState<Word[]>([]),
    [state, setState] = useState<EnglishState | null>(null),
    [run, setRun] = useState<Run | null>(null);
  const [feedback, setFeedback] = useState<AnswerResult["feedback"] | null>(
      null,
    ),
    [preview, setPreview] = useState<Word | null>(null);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const [reviewFilter, setReviewFilter] = useState("today"),
    [search, setSearch] = useState(""),
    [version, setVersion] = useState("all"),
    [book, setBook] = useState("all"),
    [tag, setTag] = useState("all");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (account) void visit("english");
  }, [account?.id]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      api<Word[]>("/english/catalog"),
      account ? api<EnglishState>("/english/state") : Promise.resolve(null),
      account && runId
        ? api<Run>(`/english/runs/${encodeURIComponent(runId)}`)
        : Promise.resolve(null),
    ])
      .then(([cards, progress, task]) => {
        if (active) {
          setWords(cards);
          setState(progress);
          setRun(task);
          setFeedback(null);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [account?.id, runId, reload]);
  function navigate(change: Record<string, string | null>) {
    const next = new URLSearchParams(latestParams.current);
    for (const [key, value] of Object.entries(change)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    latestParams.current = next;
    setParams(next);
  }
  async function start(levelId: string, wordId?: string, review = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const task = await mutate<Run>("/english/runs", {
        levelId,
        wordId,
        purpose: review ? "review" : "learn",
      });
      if (!mounted.current) return;
      setPreview(null);
      setFeedback(null);
      navigate({ run: task.id, grade: String(task.word.grade) });
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function answer(text: string, rating?: string) {
    if (!run || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await mutate<AnswerResult>(
        `/english/runs/${run.id}/answer`,
        { step: run.currentStep, answer: text, selfRating: rating },
      );
      if (!mounted.current) return;
      setRun(result.run);
      if (result.feedback.step !== 0) setFeedback(result.feedback);
      if (result.run.currentStep === 5) {
        const updated = await api<EnglishState>("/english/state");
        if (mounted.current) setState(updated);
        await refreshAccount();
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const memoryFor = (id: string) =>
    state?.memories.find((m) => m.wordId === id);
  const allGrade = words.filter((w) => w.grade === grade);
  const units = [
    ...new Map(allGrade.map((w) => [w.unitKey, w.unitTitle])).entries(),
  ];
  const filtered = allGrade.filter(
    (w) =>
      (unit === "all" || w.unitKey === unit) &&
      (version === "all" || w.version === version) &&
      (book === "all" || w.book === book) &&
      (tag === "all" || w.tags.includes(tag)) &&
      (!search ||
        `${w.spelling} ${w.meaningZh}`
          .toLowerCase()
          .includes(search.trim().toLowerCase())),
  );
  const visibleIds = new Set(filtered.map((w) => w.id));
  const guestLevels: Level[] = regions.flatMap((r, i) =>
    [1, 2].map((slot) => ({
      id: `g${grade}-${r.id}-${slot}`,
      grade,
      region: r.id,
      position: i * 2 + slot,
      title: `${r.name} · ${slot === 1 ? "初探" : "进阶"}`,
      unlocked: false,
      bestStars: 0,
      status: "locked",
      wordIds: words
        .filter(
          (w) => w.grade === grade && w.region === r.id && w.level === slot,
        )
        .map((w) => w.id),
    })),
  );
  const levels = (state?.levels ?? guestLevels).filter(
    (l) => l.grade === grade,
  );
  const wordLevel = (w: Word) =>
    levels.find((l) => l.id === `g${w.grade}-${w.region}-${w.level}`);
  const summary = state?.summary;
  const reviewWords = filtered.filter((w) => {
    const m = memoryFor(w.id);
    return (
      reviewFilter === "all" ||
      (m &&
        (reviewFilter === "today"
          ? m.dueToday
          : reviewFilter === "fragile"
            ? m.fragile
            : m.masteryLevel === 4))
    );
  });
  return (
    <div className="english-page">
      <section className="english-hero panel">
        <div>
          <span className="section-label">每天练一点，英语更熟练</span>
          <h1>英语冒险岛</h1>
          <p>
            从课本单词开始，做一轮自己的英语练习。
            <br />
            选词义、练拼写，把答错的词再练一次。
          </p>
          <span className="sample-note">
            {tab === "quiz" ? "八上教材词表出题 · 选择单元与题数即可开始" : tab === "textbooks" ? "教材照片词表 · 按原书单元查词" : `原创示例词库 · ${words.length} 张完整词卡 · 非官方教材词表`}
          </span>
        </div>
        <div className="english-hero-art" aria-hidden="true">
          <RegionArt region="stars" />
        </div>
      </section>
      {tab === "quiz" ? null : account ? (
        <div className="english-summary" aria-label="英语学习概况">
          {[
            ["已学习", summary?.learned ?? 0, "词"],
            ["已掌握", summary?.mastered ?? 0, "词"],
            ["今日复习", summary?.todayReview ?? 0, "词"],
            ["连续学习", summary?.streakDays ?? 0, "天"],
            ["英语经验", summary?.xp ?? 0, "分"],
          ].map(([label, value, suffix]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>
                {value}
                <small>{suffix}</small>
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="english-guest panel">
          <p>可以先浏览词卡。登录后即可闯关、保存星级和接收个人复习安排。</p>
          <Link className="english-primary" to="/account">
            登录或注册
          </Link>
        </div>
      )}
      <nav className="english-tabs" aria-label="英语学习导航">
        {[
          ["quiz", "答题练习"],
          ["map", "冒险地图"],
          ["words", "单词图鉴"],
          ["textbooks", "教材词表"],
          ["review", "复习营地"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key && !runId}
            onClick={() => navigate({ tab: key, run: null })}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && tab !== "quiz" && (
        <div className="english-error" role="alert">
          <p>{error}</p>
          <button onClick={() => setReload((v) => v + 1)}>重新加载</button>
        </div>
      )}
      {!runId && tab === "quiz" ? <QuizPractice key={account?.id ?? "guest"} /> : loading ? (
        <section className="panel">
          <p>正在读取词卡与学习进度…</p>
        </section>
      ) : runId && account && run ? (
        <LearningRun
          key={run.id}
          run={run}
          busy={busy}
          feedback={feedback}
          onAnswer={(text, rating) => void answer(text, rating)}
          onContinue={() => setFeedback(null)}
          onLeave={() => navigate({ run: null, tab: "map" })}
          onAgain={() =>
            void start(run.levelId, run.word.id, run.purpose === "review")
          }
        />
      ) : !runId && tab === "textbooks" ? <TextbookLibrary /> : !runId ? (
        <>
          <section className="english-filters panel" aria-label="词库筛选">
            <label>
              学习年级
              <select
                aria-label="学习年级"
                value={grade}
                onChange={(e) => {
                  navigate({ grade: e.target.value, unit: null });
                  setTag("all");
                  setVersion("all");
                  setBook("all");
                }}
              >
                {[7, 8, 9].map((n) => (
                  <option key={n} value={n}>
                    {["七", "八", "九"][n - 7]}年级
                  </option>
                ))}
              </select>
            </label>
            <label>
              单元
              <select
                aria-label="学习单元"
                value={unit}
                onChange={(e) => navigate({ unit: e.target.value })}
              >
                <option value="all">全部单元</option>
                {units.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              词库版本
              <select
                aria-label="词库版本"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
              >
                <option value="all">全部版本</option>
                {[...new Set(allGrade.map((w) => w.version))].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              册次
              <select
                aria-label="词库册次"
                value={book}
                onChange={(e) => setBook(e.target.value)}
              >
                <option value="all">全部册次</option>
                {[...new Set(allGrade.map((w) => w.book))].map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
            <label>
              主题
              <select
                aria-label="词库主题"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              >
                <option value="all">全部主题</option>
                {[...new Set(allGrade.flatMap((w) => w.tags))].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </section>
          {tab === "map" ? (
            <>
              <div className="english-section-heading">
                <div>
                  <h2>你的冒险地图</h2>
                  <p>每个年级从新手村开始。前一关至少一星，就能解锁下一关。</p>
                </div>
                {state?.activeRun && (
                  <button onClick={() => navigate({ run: state.activeRun })}>
                    继续上次学习
                  </button>
                )}
              </div>
              <p className="map-scroll-hint">
                地图可左右滚动。微关卡包含观察、辨认、回忆、拼写和例句应用。
              </p>
              <div
                className="island-map-scroll"
                tabIndex={0}
                role="region"
                aria-label="可左右滚动的冒险地图"
              >
                <div className="island-map">
                  {regions.map((region) => (
                    <article
                      className="map-region"
                      style={
                        { "--region-color": region.color } as CSSProperties
                      }
                      key={region.id}
                    >
                      <RegionArt region={region.id} />
                      <h3>{region.name}</h3>
                      <p>{region.subtitle}</p>
                      <div className="map-levels">
                        {levels
                          .filter((l) => l.region === region.id)
                          .map((level) => {
                            const included = level.wordIds.some((id) =>
                              visibleIds.has(id),
                            );
                            return (
                              <div
                                key={level.id}
                                className={`map-level level-${level.status}`}
                              >
                                <button
                                  aria-label={`${level.title}，${account ? levelStatus[level.status] : "登录后解锁"}`}
                                  disabled={
                                    busy ||
                                    !account ||
                                    !level.unlocked ||
                                    !included
                                  }
                                  onClick={() => void start(level.id)}
                                >
                                  <span className="level-orb">
                                    {level.status === "locked"
                                      ? "◇"
                                      : level.bestStars === 3
                                        ? "✦"
                                        : level.position}
                                  </span>
                                  <strong>{level.title.split(" · ")[1]}</strong>
                                  <span>
                                    {account
                                      ? levelStatus[level.status]
                                      : "登录后解锁"}
                                  </span>
                                  <span
                                    aria-label={`星级 ${level.bestStars} / 3`}
                                    className="level-stars"
                                  >
                                    {"★".repeat(level.bestStars)}
                                    {"☆".repeat(3 - level.bestStars)}
                                  </span>
                                  <small>
                                    {included
                                      ? `${level.wordIds.length} 个单词`
                                      : "不在当前筛选中"}
                                  </small>
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
              <div className="english-map-footer panel">
                <div>
                  <h3>怎么点亮三颗星？</h3>
                  <p>
                    四项练习全部答对，并选择“记住了”，可获得三星；至少答对两项获得一星。一次三星仍需继续复习，连续两次完整全对后才计为已掌握。
                  </p>
                </div>
                <div>
                  <h3>适合短时学习</h3>
                  <p>
                    当前每个微关卡学习一个词。可从单词图鉴查看所有例句与联想；示例年级只表示难度分组。
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="english-section-heading">
                <div>
                  <h2>{tab === "words" ? "单词图鉴" : "复习营地"}</h2>
                  <p>
                    {tab === "words"
                      ? "每个词都有对应插图、例句和记忆方法。"
                      : "答错后 10 分钟再练；全对后逐步延长到 1、3、7、14、30 天。"}
                  </p>
                </div>
                <label className="word-search">
                  查找单词
                  <input
                    aria-label="查找单词"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="英文或中文释义"
                  />
                </label>
              </div>
              {tab === "review" && (
                <>
                  <div className="review-filters" aria-label="复习分类">
                    {[
                      ["today", "今日待复习"],
                      ["fragile", "容易遗忘"],
                      ["mastered", "已掌握"],
                      ["all", "全部单词"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        aria-pressed={reviewFilter === id}
                        onClick={() => setReviewFilter(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="review-note">
                    按北京时间安排。今日列表包含今天稍后到期的词，提前练习也可保存表现；到期复习奖励同一词每天最多一次。英语经验计入统一积分。
                  </p>
                  {!account && (
                    <p className="english-empty">
                      登录后显示你的个人复习计划。也可以切换“全部单词”浏览。
                    </p>
                  )}
                </>
              )}
              <p className="word-count">
                当前显示{" "}
                {tab === "review" ? reviewWords.length : filtered.length} 张词卡
              </p>
              <div className="word-library">
                {(tab === "review" ? reviewWords : filtered).map((word) => {
                  const memory = memoryFor(word.id);
                  return (
                    <article key={word.id} className="word-tile panel">
                      <Picture word={word} />
                      <div className="word-tile-body">
                        <span className="method-chip">
                          {methods[word.memoryMethod]}
                        </span>
                        <h3 lang="en">{word.spelling}</h3>
                        <p>{word.meaningZh}</p>
                        <span className="word-meta">
                          {memory?.masteryLevel === 4
                            ? "已掌握"
                            : memory
                              ? `巩固中 · 已练 ${memory.studyCount} 次`
                              : "尚未学习"}
                        </span>
                        {memory && (
                          <p className="next-review">
                            {memory.dueNow
                              ? "现在可以复习"
                              : `下次：${localTime(memory.nextReviewAt)}`}
                          </p>
                        )}
                        <button onClick={() => setPreview(word)}>
                          查看词卡
                        </button>
                        {tab === "review" && memory && (
                          <button
                            className="english-primary"
                            disabled={busy}
                            onClick={() =>
                              void start(
                                `g${word.grade}-${word.region}-${word.level}`,
                                word.id,
                                true,
                              )
                            }
                          >
                            复习这个词
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              {(tab === "review" ? reviewWords : filtered).length === 0 && (
                <p className="english-empty">
                  当前分类没有单词。可以调整年级／单元筛选，或先去地图完成一个关卡。
                </p>
              )}
            </>
          )}
        </>
      ) : !account ? (
        <p className="english-empty">
          请先<Link to="/account">登录账号</Link>，再从冒险地图继续学习。
        </p>
      ) : null}
      {preview && (
        <Preview
          word={preview}
          memory={memoryFor(preview.id)}
          canLearn={
            !!account &&
            (!!memoryFor(preview.id) || !!wordLevel(preview)?.unlocked)
          }
          onClose={() => setPreview(null)}
          onStart={() =>
            void start(
              `g${preview.grade}-${preview.region}-${preview.level}`,
              preview.id,
              !!memoryFor(preview.id),
            )
          }
        />
      )}
    </div>
  );
}

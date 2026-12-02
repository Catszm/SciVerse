import { useEffect, useRef, useState } from "react";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthProvider";
import type { Book } from "./TextbookLibrary";
import { isQuizAnswerCorrect, makeQuestions, quizLabels, type Answer, type Question, type QuizKind } from "./quiz";

type Record = { wrong: string[]; answered: number; correct: number };
const emptyRecord = (): Record => ({ wrong: [], answered: 0, correct: 0 });
function readRecord(key: string): Record {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (value && Array.isArray(value.wrong) && value.wrong.every((v: unknown) => typeof v === "string") && Number.isSafeInteger(value.answered) && value.answered >= 0 && Number.isSafeInteger(value.correct) && value.correct >= 0 && value.correct <= value.answered) return value;
  } catch { /* Storage may be unavailable; practice still works. */ }
  return emptyRecord();
}
export function QuizPractice() {
  const { account } = useAuth();
  const storageKey = `sciverse:english-quiz:v1:${account?.id ?? "guest"}`;
  const [record, setRecord] = useState(() => readRecord(storageKey));
  const [storageError, setStorageError] = useState(false);
  const [books, setBooks] = useState<Book[]>([]), [bookId, setBookId] = useState("");
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [unit, setUnit] = useState("all"), [count, setCount] = useState("10");
  const [mode, setMode] = useState<QuizKind | "mixed">("mixed");
  const [questions, setQuestions] = useState<Question[]>([]), [answers, setAnswers] = useState<Answer[]>([]);
  const [index, setIndex] = useState(0), [response, setResponse] = useState("");
  const [feedback, setFeedback] = useState<Answer | null>(null), [finished, setFinished] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    api<Book[]>("/english/textbooks").then(data => {
      if (active) { setBooks(data); setBookId(data[0]?.id ?? ""); }
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => { if (questions.length) heading.current?.focus(); }, [index, finished, questions]);
  const book = books.find(b => b.id === bookId);
  const pool = book?.entries.filter(e => e.kind === "vocabulary") ?? [];
  const available = pool.filter(e => unit === "all" || e.unit === Number(unit));
  const wrong = available.filter(e => record.wrong.includes(e.id));
  const question = questions[index];
  function begin(review = false) {
    const entries = review ? wrong : available;
    const next = makeQuestions(entries, pool, mode, count === "all" ? entries.length : Number(count));
    if (!next.length) return;
    submitted.current = false;
    setQuestions(next); setAnswers([]); setIndex(0); setResponse(""); setFeedback(null); setFinished(false); setReviewing(review);
  }
  function submit() {
    if (!question || submitted.current || !response.trim()) return;
    submitted.current = true;
    const answer = { question, response: response.trim(), correct: isQuizAnswerCorrect(question, response, pool) };
    setFeedback(answer); setAnswers(previous => [...previous, answer]);
    const next: Record = {
      answered: record.answered + 1, correct: record.correct + Number(answer.correct),
      wrong: answer.correct ? record.wrong.filter(id => id !== question.entry.id) : [...new Set([...record.wrong, question.entry.id])],
    };
    setRecord(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { setStorageError(true); }
  }
  function next() {
    if (index === questions.length - 1) setFinished(true);
    else { submitted.current = false; setIndex(n => n + 1); setFeedback(null); setResponse(""); }
  }
  const score = answers.filter(a => a.correct).length;
  return <section className="quiz-practice" aria-label="教材答题练习">
    <div className="english-section-heading"><div><h2>今天，答几道题？</h2><p>用课本词表练词义、拼写和中英匹配。先作答，再看解析。</p></div><span className="section-label">八上 · 按单元练习</span></div>
    <p className="quiz-storage">答题记录与错题保存在当前浏览器，{account ? "按当前网站账号区分" : "当前为游客记录"}。此练习不计入冒险地图积分。</p>
    {storageError && <p role="alert">浏览器暂时无法保存记录，本次仍可继续答题。</p>}
    {loading ? <p role="status">正在准备教材题库…</p> : error ? <div className="english-error" role="alert"><p>{error}</p><button onClick={() => setReload(n => n + 1)}>重试题库</button></div> : !book ? <p>暂时没有教材词表。</p> : !questions.length ? <>
      <div className="quiz-stats"><div><strong>{pool.length}</strong><span>单词与短语</span></div><div><strong>{record.answered}</strong><span>累计作答</span></div><div><strong>{record.answered ? `${Math.round(record.correct / record.answered * 100)}%` : "—"}</strong><span>累计正确率</span></div><div><strong>{wrong.length}</strong><span>当前范围错词</span></div></div>
      <div className="panel quiz-setup">
        <label>练习教材<select value={bookId} onChange={e => { setBookId(e.target.value); setUnit("all"); }}>{books.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
        <label>练习单元<select value={unit} onChange={e => setUnit(e.target.value)}><option value="all">全部单元</option>{book.units.map(u => <option key={u.number} value={u.number}>{u.title}</option>)}</select></label>
        <label>练习题型<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="mixed">混合练习</option>{Object.entries(quizLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>每次题数<select value={count} onChange={e => setCount(e.target.value)}>{[5,10,20].map(n => <option key={n} value={n}>{n} 题</option>)}<option value="all">当前范围全部</option></select></label>
        <p className="quiz-scope">当前范围 {available.length} 个词目；每轮随机抽取，不重复出同一词。含 sb / sth 等占位符的短语使用词义选择题。</p>
        <div className="quiz-actions"><button className="english-primary" disabled={!available.length} onClick={() => begin()}>开始答题</button><button disabled={!wrong.length} onClick={() => begin(true)}>错题重练（{wrong.length}）</button></div>
      </div>
    </> : finished ? <div className="panel quiz-result">
      <h2 ref={heading} tabIndex={-1}>本轮练习完成</h2><p className="quiz-score">{score}<small> / {questions.length} 题正确</small></p><p>正确率 {Math.round(score / questions.length * 100)}% · {answers.length - score ? "答错的词已放入错题，稍后再回忆一次。" : "本轮全部答对，可以试试其他题型。"}</p>
      <div className="quiz-actions"><button className="english-primary" onClick={() => begin(reviewing && wrong.length > 0)}>再练一轮</button><button disabled={!wrong.length} onClick={() => begin(true)}>错题重练（{wrong.length}）</button><button onClick={() => setQuestions([])}>选择其他单元</button></div>
      <h3>逐题回顾</h3><ol className="quiz-recap">{answers.map((a, i) => <li key={i}><strong>{a.correct ? "答对" : "待巩固"} · {a.question.entry.spelling}</strong><p>{a.question.entry.meaningZh}</p><p>你的答案：{a.response}{!a.correct && `；正确答案：${a.question.expected}`}</p></li>)}</ol>
    </div> : <div className="panel quiz-question">
      <div className="quiz-question-top"><span>{reviewing ? "错题重练" : quizLabels[question.kind]} · 第 {index + 1} / {questions.length} 题</span><button onClick={() => setQuestions([])}>结束本轮</button></div>
      <progress aria-label="答题进度" value={answers.length} max={questions.length} />
      <h2 ref={heading} tabIndex={-1}>{question.kind === "meaning" ? "选出正确的中文释义" : question.kind === "spelling" ? "根据释义写出英文" : "为中文释义匹配英文"}</h2>
      <p className="quiz-prompt" lang={question.kind === "meaning" ? "en" : "zh"}>{question.kind === "meaning" ? question.entry.spelling : question.entry.meaningZh}</p>
      <form onSubmit={e => { e.preventDefault(); if (!feedback) submit(); }}>
        {question.kind === "spelling" ? <label>英文答案<input key={index} aria-label="英文答案" value={response} onChange={e => setResponse(e.target.value)} disabled={!!feedback} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} /></label> : <fieldset disabled={!!feedback} className="quiz-options"><legend className="sr-only">选择答案</legend>{question.choices.map((choice, i) => <label key={choice} className={`${response === choice ? "chosen" : ""} ${feedback && choice === question.expected ? "correct-choice" : ""}`}><input type="radio" name="quiz-answer" value={choice} checked={response === choice} onChange={() => setResponse(choice)} /><span className="quiz-letter">{String.fromCharCode(65 + i)}</span><span>{choice}</span></label>)}</fieldset>}
        {!feedback && <button className="english-primary" type="submit" disabled={!response.trim()}>提交答案</button>}
      </form>
      {feedback && <div className={`quiz-feedback ${feedback.correct ? "is-correct" : "is-wrong"}`} role="status"><h3>{feedback.correct ? "答对了" : "再记一次这个词"}</h3><p><strong lang="en">{question.entry.spelling}</strong> · {question.entry.partOfSpeech} {question.entry.meaningZh}</p>{!feedback.correct && <p>你的答案：{feedback.response}<br />正确答案：{question.expected}</p>}<p>Unit {question.entry.unit} · 课文 p.{question.entry.textPage} · 词表 p.{question.entry.sourcePage}</p>{question.entry.formNote && <p>{question.entry.formNote}</p>}<button className="english-primary" onClick={next}>{index === questions.length - 1 ? "查看本轮结果" : "下一题"}</button></div>}
    </div>}
  </section>;
}

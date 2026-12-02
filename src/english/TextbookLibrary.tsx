import { useEffect, useState } from "react";
import { api } from "../auth/api";
import { SpeechButton } from "./SpeechButton";

export type Entry = {
  id: string; unit: number; spelling: string; ipa: string | null; partOfSpeech: string;
  meaningZh: string; textPage: number; sourcePage: number; printedBold: boolean;
  kind: "vocabulary" | "proper"; formNote: string;
};
export type Book = {
  id: string; publisher: string; series: string; grade: number; term: string; title: string;
  identityStatus: string; isbn: string | null; sourceDescription: string; transcriptionNote: string;
  sourcePages: number[]; units: { number: number; title: string }[]; entries: Entry[];
};
const pageSize = 30;
export function TextbookLibrary() {
  const [books, setBooks] = useState<Book[]>([]);
  const [bookId, setBookId] = useState("");
  const [unit, setUnit] = useState("all"), [kind, setKind] = useState("all");
  const [search, setSearch] = useState(""), [page, setPage] = useState(0);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0), [spoken, setSpoken] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    api<Book[]>("/english/textbooks").then(result => {
      if (active) { setBooks(result); setBookId(current => result.some(b => b.id === current) ? current : (result[0]?.id ?? "")); }
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const book = books.find(b => b.id === bookId);
  const query = search.trim().toLocaleLowerCase("en");
  const filtered = book?.entries.filter(entry =>
    (unit === "all" || entry.unit === Number(unit)) && (kind === "all" || entry.kind === kind) &&
    (!query || `${entry.spelling} ${entry.meaningZh} ${entry.formNote}`.toLocaleLowerCase("en").includes(query))) ?? [];
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  function reset() { setPage(0); setSpoken(null); }
  return <section className="textbook-library" aria-label="教材词表">
    <div className="english-section-heading">
      <div><h2>跟着课本查单词</h2><p>按原书单元排列，短语、词形和专名一起保留。</p></div>
      <span className="section-label">人教版 · 新版词表</span>
    </div>
    {loading ? <div className="panel" role="status">正在读取教材词表…</div> : error ?
      <div className="english-error" role="alert"><p>{error}</p><button onClick={() => setReload(n => n + 1)}>重试教材词表</button></div> : !book ?
      <div className="panel">当前尚无已录入教材。</div> : <>
      <div className="panel textbook-intro">
        <h3>{book.title} <small>{book.entries.length} 个词目</small></h3>
        <p>{book.entries.filter(e => e.kind === "vocabulary").length} 个单词及短语 · {book.entries.filter(e => e.kind === "proper").length} 个专名 · {book.units.length} 个单元</p>
        <p className="textbook-status">{book.identityStatus === "confirmed" ? `册次已核对 · ISBN ${book.isbn}` : book.identityStatus === "user_confirmed_book" ? "册次已由用户确认 · 具体版次与 ISBN 待补全" : "词表已转录 · 册次待封面及版权页确认"}</p>
        <p>本页可查词、读音与释义。切换“答题练习”，可按这些教材词目练习词义、拼写和中英匹配。</p>
        <details><summary>来源与录入说明</summary><p>{book.sourceDescription}</p><p>{book.transcriptionNote}</p></details>
      </div>
      <div className="english-filters panel textbook-filters">
        <label>教材册次<select aria-label="教材册次" value={bookId} onChange={e => { setBookId(e.target.value); setUnit("all"); reset(); }}>
          {books.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select></label>
        <label>教材单元<select aria-label="教材单元" value={unit} onChange={e => { setUnit(e.target.value); reset(); }}>
          <option value="all">全部单元</option>{book.units.map(u => <option key={u.number} value={u.number}>{u.title}（{book.entries.filter(e => e.unit === u.number).length}）</option>)}
        </select></label>
        <label>词目类型<select aria-label="词目类型" value={kind} onChange={e => { setKind(e.target.value); reset(); }}>
          <option value="all">全部词目</option><option value="vocabulary">单词与短语</option><option value="proper">人名与地名等专名</option>
        </select></label>
        <label>中英文搜索<input type="search" aria-label="搜索教材词目" value={search} placeholder="英文、中文或词形，如 wives" onChange={e => { setSearch(e.target.value); reset(); }} /></label>
      </div>
      <p className="textbook-count" role="status">找到 {filtered.length} 个词目{filtered.length > 0 && ` · 第 ${currentPage * pageSize + 1}—${Math.min((currentPage + 1) * pageSize, filtered.length)} 个`}</p>
      <div className="textbook-entries">
        {filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(entry => <article key={entry.id} className="panel textbook-entry">
          <div className="textbook-entry-heading"><h3 lang="en" className={entry.printedBold ? "printed-bold" : "printed-regular"}>{entry.spelling}</h3><span>Unit {entry.unit}{entry.kind === "proper" ? " · 专名" : ""}</span></div>
          {entry.ipa && <p className="textbook-ipa" lang="en">{entry.ipa}</p>}
          <p><span className="textbook-pos">{entry.partOfSpeech}</span> {entry.meaningZh}</p>
          {entry.formNote && <p className="textbook-form">{entry.formNote}</p>}
          <div className="textbook-entry-footer"><small>课文 p.{entry.textPage} · 词表 p.{entry.sourcePage}</small>
            {!entry.spelling.includes("…") && !entry.spelling.includes("sb") && !entry.spelling.includes("sth") && !entry.spelling.includes("/") &&
              <button aria-label={`朗读 ${entry.spelling}`} aria-expanded={spoken === entry.id} onClick={() => setSpoken(spoken === entry.id ? null : entry.id)}>朗读</button>}
          </div>
          {spoken === entry.id && <SpeechButton key={entry.id} word={entry.spelling} />}
        </article>)}
      </div>
      {!filtered.length && <div className="panel">没有匹配词目，可清空搜索或切换单元。</div>}
      <nav className="textbook-pagination" aria-label="教材词表分页">
        <button disabled={currentPage === 0} onClick={() => { setPage(currentPage - 1); setSpoken(null); }}>上一页</button>
        <span>第 {currentPage + 1} / {pageCount} 页</span>
        <button disabled={currentPage >= pageCount - 1} onClick={() => { setPage(currentPage + 1); setSpoken(null); }}>下一页</button>
      </nav>
    </>}
    <details className="panel textbook-coverage"><summary>七至九年级收录进度</summary>
      <ul>{[7, 8, 9].flatMap(grade => ["upper", "lower"].map(term => {
        const item = books.find(b => b.grade === grade && b.term === term);
        return <li key={`${grade}-${term}`}>{["七", "八", "九"][grade - 7]}年级{term === "upper" ? "上" : "下"}册：{item ? `${item.entries.length} 个词目已转录${item.identityStatus !== "confirmed" ? "，版次信息待补全" : ""}` : "待取得并核对原书词表"}</li>;
      }))}</ul><p>当前收录状态不代表全套教材已经完成，也不用于判断某册是否已出版。</p>
    </details>
  </section>;
}

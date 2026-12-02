import type { Entry } from "./TextbookLibrary";

export type QuizKind = "meaning" | "spelling" | "reverse";
export type Question = { entry: Entry; kind: QuizKind; choices: string[]; expected: string };
export type Answer = { question: Question; response: string; correct: boolean };
export const quizLabels = { meaning: "词义选择", spelling: "拼写填空", reverse: "中英匹配" };
export function shuffle<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function normalizeAnswer(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
}
export function isQuizAnswerCorrect(question: Question, response: string, pool: Entry[]) {
  const normalized = normalizeAnswer(response);
  if (normalized === normalizeAnswer(question.expected)) return true;
  // The same printed Chinese gloss can describe more than one valid English word.
  return question.kind === "spelling" && pool.some(entry => entry.meaningZh === question.entry.meaningZh && normalizeAnswer(entry.spelling) === normalized);
}
export function makeQuestions(entries: Entry[], pool: Entry[], mode: QuizKind | "mixed", count: number): Question[] {
  const kinds: QuizKind[] = ["meaning", "spelling", "reverse"];
  return shuffle(entries).slice(0, count).map((entry, index) => {
    // Template phrases have placeholders rather than one unambiguous spelling.
    const kind = mode === "mixed" ? kinds[index % kinds.length] : mode;
    const actualKind = kind === "spelling" && /[.…/]|\b(?:sb|sth)\b/.test(entry.spelling) ? "meaning" : kind;
    const expected = actualKind === "meaning" ? entry.meaningZh : entry.spelling;
    const candidates = shuffle(pool.filter(e => normalizeAnswer(e.spelling) !== normalizeAnswer(entry.spelling) && e.meaningZh !== entry.meaningZh));
    const distractors = [...new Set(candidates.map(e => actualKind === "meaning" ? e.meaningZh : e.spelling))].filter(v => v !== expected).slice(0, 3);
    // A tiny custom pool should still produce a real, answerable question.
    if (actualKind !== "spelling" && !distractors.length) return { entry, kind: "spelling", choices: [], expected: entry.spelling };
    return { entry, kind: actualKind, choices: actualKind === "spelling" ? [] : shuffle([expected, ...distractors]), expected };
  });
}

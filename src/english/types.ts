import type { EnglishSummary } from "../auth/api";
export type Region = "village" | "forest" | "ocean" | "city" | "stars";
export type Word = {
  id: string;
  spelling: string;
  ipa: string;
  partOfSpeech: string;
  meaningZh: string;
  memoryMethod: "scene" | "compound" | "story";
  imageAlt: string;
  imagePath: string;
  associationNoteZh: string;
  exampleEn: string;
  exampleZh: string;
  contextPrompt: string;
  contextZh: string;
  grade: number;
  region: Region;
  level: number;
  version: string;
  book: string;
  unitKey: string;
  unitTitle: string;
  tags: string[];
  sourceUrl: string;
  checkedNote: string;
};
export type Memory = {
  wordId: string;
  recognizes: boolean;
  recalls: boolean;
  spells: boolean;
  usesInContext: boolean;
  masteryLevel: number;
  studyCount: number;
  correctCount: number;
  spellingAttempts: number;
  spellingCorrect: number;
  consecutiveCorrect: number;
  lastStudiedAt: string | null;
  nextReviewAt: string | null;
  lastRating: string;
  dueToday: boolean;
  dueNow: boolean;
  fragile: boolean;
};
export type Level = {
  id: string;
  grade: number;
  region: Region;
  position: number;
  title: string;
  unlocked: boolean;
  bestStars: number;
  status: "locked" | "unlocked" | "in_progress" | "completed" | "full_stars";
  wordIds: string[];
};
export type EnglishState = {
  summary: EnglishSummary;
  memories: Memory[];
  levels: Level[];
  activeRun: string | null;
};
export type Run = {
  id: string;
  word: Word;
  levelId: string;
  purpose: "learn" | "review";
  currentStep: number;
  choices: string[];
  stars: number;
  reward: number;
  memory: Memory | null;
};
export type AnswerResult = {
  run: Run;
  feedback: {
    step: number;
    correct: boolean;
    expected: string;
    explanation: string;
  };
  duplicate: boolean;
};
export const regions: {
  id: Region;
  name: string;
  subtitle: string;
  color: string;
}[] = [
  { id: "village", name: "新手村", subtitle: "基础启航", color: "#7d92cf" },
  { id: "forest", name: "森林", subtitle: "日常生活", color: "#4c9b7e" },
  { id: "ocean", name: "海洋", subtitle: "自然与环境", color: "#4a9dbe" },
  { id: "city", name: "城市", subtitle: "校园与社会", color: "#b68a54" },
  { id: "stars", name: "星空", subtitle: "综合挑战", color: "#9a7bbc" },
];
export const methods = {
  scene: "图片场景记忆",
  compound: "合理构词记忆",
  story: "故事联想记忆",
};
export const levelStatus = {
  locked: "未解锁",
  unlocked: "已解锁",
  in_progress: "学习中",
  completed: "已完成",
  full_stars: "满星通关",
};
export function localTime(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(value.replace(" ", "T") + "Z"))
    : "尚未安排";
}

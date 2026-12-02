export type EnglishSummary = {
  learned: number;
  mastered: number;
  todayReview: number;
  streakDays: number;
  xp: number;
  completedLevels: number;
  totalLevels: number;
};
export type Account = {
  id: number;
  username: string;
  email: string;
  grade: number;
  points: number;
  exploredSubjects: number;
  totalActivities: number;
  wrongCount: number;
  wordCount: number;
  english: EnglishSummary;
  settings: {
    themeStyle: "tech" | "realistic";
    themeMode: "light" | "dark" | "system";
  };
  achievements: {
    id: string;
    title: string;
    description: string;
    earnedAt: string;
  }[];
  recentRecords: {
    id: number;
    subjectName: string;
    activityKind: string;
    activityTitle?: string;
    createdAt: string;
  }[];
};
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  csrf?: string,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      data.error ??
        (response.status === 401 ? "请先登录" : "请求失败，请稍后重试"),
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

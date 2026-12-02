export type ScienceSubject = 'physics' | 'chemistry' | 'biology';
export type Values = Record<string, number>;
export type Control = { key: string; label: string; initial: number; unit?: string; min?: number; max?: number; step?: number; options?: {value: number; label: string}[] };
export type Lab = { id: string; subjectId: ScienceSubject; title: string; topic: string; grade: string; duration: string; description: string; goal: string; modelNote: string; controls: Control[]; question: {prompt: string; options: string[]} };
export type Observation = {values: Values; metrics: {label: string; number: number; value: string; unit: string}[]; summary: string};
export type Result = {experimentId: string; correct: boolean; answer: number; explanation: string; pointsEarned: number; observations: Observation[]; saved: boolean};
export type SavedReport = {experimentId: string; result: Result; createdAt: string; request: {answer: number; observations: {values: Values}[]}};
export type ScienceState = {completed: string[]; reports: SavedReport[]};
export const initialValues = (lab: Lab): Values => Object.fromEntries(lab.controls.map(c => [c.key, c.initial]));
export function condition(lab: Lab, values: Values) {
  return lab.controls.map(c => `${c.label} ${c.options?.find(o=>o.value===values[c.key])?.label ?? `${values[c.key]}${c.unit ?? ''}`}`).join(' · ');
}

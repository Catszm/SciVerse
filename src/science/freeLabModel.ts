import type { ScienceSubject } from './types';

export type PartKind = 'battery' | 'resistor' | 'lamp' | 'switch';
export type Part = { id: string; kind: PartKind; x: number; y: number; value: number };
export type Wire = { from: string; to: string };
export type Circuit = { kind: 'circuit'; parts: Part[]; wires: Wire[] };
export type Vessel = { id: string; name: string; water: number; salt: number; sand: number; acid: number; base: number; temperature: number; indicator: 'none' | 'litmus' | 'phenol' };
export type Chemistry = { kind: 'chemistry'; vessels: Vessel[]; selected: string; log: string[] };
export type Microscopy = { kind: 'microscopy'; specimen: 'onion' | 'cheek' | 'leaf'; eyepiece: number; objective: number; focus: number; light: number; stain: boolean; salt: number };
export type Scene = Circuit | Chemistry | Microscopy;
export type Workspace = { title: string; scene: Scene; notes: string; revision: number; updatedAt?: string };
export type Preset = { name: string; description: string; scene: () => Scene };
export const partNames: Record<PartKind, string> = { battery: '电源', resistor: '电阻', lamp: '小灯泡', switch: '开关' };
export const freshVessel = (id: string, name: string): Vessel => ({ id, name, water: 0, salt: 0, sand: 0, acid: 0, base: 0, temperature: 20, indicator: 'none' });
const part = (id: string, kind: PartKind, x: number, y: number, value: number): Part => ({ id, kind, x, y, value });
const wire = (from: string, to: string): Wire => ({ from, to });
function circuit(type: 'empty' | 'open' | 'series' | 'parallel' | 'ohm'): Circuit {
  if (type === 'empty') return { kind: 'circuit', parts: [], wires: [] };
  const parts = [part('power', 'battery', 180, 110, 6), part('switch', 'switch', 540, 110, type === 'open' ? 0 : 1), part('load', type === 'ohm' ? 'resistor' : 'lamp', 540, 330, 20)];
  const wires = [wire('power:b', 'switch:a'), wire('switch:b', 'load:a'), wire('load:b', 'power:a')];
  if (type === 'series') { parts.push(part('load2', 'lamp', 180, 330, 20)); wires[2] = wire('load:b', 'load2:b'); wires.push(wire('load2:a', 'power:a')); }
  if (type === 'parallel') { parts.push(part('load2', 'lamp', 320, 240, 40)); wires.push(wire('switch:b', 'load2:a'), wire('load2:b', 'power:a')); }
  return { kind: 'circuit', parts, wires };
}
function chemistry(vessels: Partial<Vessel>[]): Chemistry {
  return { kind: 'chemistry', vessels: vessels.map((v, i) => ({ ...freshVessel(`beaker${i + 1}`, `烧杯 ${i + 1}`), ...v })), selected: 'beaker1', log: [] };
}
const microscope = (specimen: Microscopy['specimen'], extra: Partial<Microscopy> = {}): Microscopy => ({ kind: 'microscopy', specimen, eyepiece: 10, objective: 10, focus: 55, light: 80, stain: false, salt: 0, ...extra });
export const presets: Record<ScienceSubject, Preset[]> = {
  physics: [
    { name: '空白电路台', description: '选择器材，连接接线柱，自由组成直流电路。', scene: () => circuit('empty') },
    { name: '开关与灯泡', description: '闭合、断开开关，观察通路与断路。', scene: () => circuit('open') },
    { name: '串联电路', description: '改变其中一个灯泡的电阻，比较两处电流。', scene: () => circuit('series') },
    { name: '并联电路', description: '改变支路电阻，观察干路与支路电流。', scene: () => circuit('parallel') },
    { name: '电流与电压', description: '调整电源电压、电阻，直接读取电流与功率。', scene: () => circuit('ohm') },
  ],
  chemistry: [
    { name: '空白化学台', description: '添加烧杯，自选试剂，混合、转移或过滤。', scene: () => chemistry([{}, {}]) },
    { name: '食盐溶解', description: '逐次加盐、加水，观察溶解与固体剩余。', scene: () => chemistry([{ water: 100 }, {}]) },
    { name: '饱和与稀释', description: '从有固体剩余的盐水开始，比较加水前后。', scene: () => chemistry([{ water: 50, salt: 25 }, {}]) },
    { name: '过滤含沙盐水', description: '过滤去沙，再比较溶解的盐与截留的固体。', scene: () => chemistry([{ water: 100, salt: 10, sand: 5 }, {}]) },
    { name: '酸碱指示剂', description: '给酸、碱与清水分别加指示剂。', scene: () => chemistry([{ water: 50, acid: 5 }, { water: 50 }, { water: 50, base: 5 }]) },
    { name: '酸碱中和', description: '向酸中逐次加入等浓度碱液，记录 pH 变化。', scene: () => chemistry([{ water: 50, acid: 5, indicator: 'phenol' }, { water: 50, base: 5 }]) },
    { name: '蒸发结晶', description: '加热至沸腾并蒸发水，观察剩余食盐。', scene: () => chemistry([{ water: 10, salt: 3 }, {}]) },
  ],
  biology: [
    { name: '洋葱表皮装片', description: '换物镜、调焦，观察植物细胞结构。', scene: () => microscope('onion') },
    { name: '口腔上皮装片', description: '染色后观察细胞核，对比植物细胞。', scene: () => microscope('cheek') },
    { name: '叶片细胞装片', description: '观察细胞壁、叶绿体与细胞核的示意结构。', scene: () => microscope('leaf') },
    { name: '低倍与高倍观察', description: '更换目镜和物镜，比较放大倍数与视野。', scene: () => microscope('onion', { objective: 4 }) },
    { name: '染色对比', description: '切换染色，比较细胞核的可辨识程度。', scene: () => microscope('cheek', { stain: true }) },
    { name: '植物细胞失水', description: '增加外液食盐浓度，观察原生质体收缩示意。', scene: () => microscope('onion', { salt: 5, stain: true }) },
  ],
};
export const initialScene = (subject: ScienceSubject): Scene => presets[subject][0].scene();

// Kirchhoff's laws for a resistive DC network. Wires and a closed switch are ideal conductors.
export function solveCircuit(scene: Circuit): { error?: string; current: number; readings: Record<string, { voltage: number; current: number; power: number }> } {
  const readings: Record<string, { voltage: number; current: number; power: number }> = {};
  const parent = new Map<string, string>();
  scene.parts.forEach(p => { parent.set(`${p.id}:a`, `${p.id}:a`); parent.set(`${p.id}:b`, `${p.id}:b`); });
  const find = (k: string): string => { const p = parent.get(k); if (!p || p === k) return k; const root = find(p); parent.set(k, root); return root; };
  const union = (a: string, b: string) => { if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b)); };
  scene.wires.forEach(w => union(w.from, w.to));
  scene.parts.filter(p => p.kind === 'switch' && p.value === 1).forEach(p => union(`${p.id}:a`, `${p.id}:b`));
  const batteries = scene.parts.filter(p => p.kind === 'battery');
  if (batteries.length > 1) return { error: '当前模型支持一个理想电源，请保留一个电源。', current: 0, readings };
  if (!batteries.length) return { current: 0, readings };
  const battery = batteries[0], low = find(`${battery.id}:a`), high = find(`${battery.id}:b`);
  if (low === high) return { error: '电源被短路：请断开直接跨接电源两端的导线。', current: 0, readings };
  const loads = scene.parts.filter(p => p.kind === 'lamp' || p.kind === 'resistor');
  const adjacency = new Map<string, Set<string>>();
  for (const p of loads) {
    const a = find(`${p.id}:a`), b = find(`${p.id}:b`);
    if (!adjacency.has(a)) adjacency.set(a, new Set()); if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a)!.add(b); adjacency.get(b)!.add(a);
  }
  const reached = new Set([low, high]), queue = [low, high];
  while (queue.length) for (const n of adjacency.get(queue.shift()!) ?? []) if (!reached.has(n)) { reached.add(n); queue.push(n); }
  const unknown = [...reached].filter(k => k !== low && k !== high), n = unknown.length;
  const index = new Map(unknown.map((k, i) => [k, i]));
  const matrix = Array.from({ length: n }, () => Array(n + 1).fill(0) as number[]);
  for (const p of loads) {
    const a = find(`${p.id}:a`), b = find(`${p.id}:b`), g = 1 / p.value;
    if (a === b) continue;
    for (const [from, to] of [[a, b], [b, a]]) {
      const i = index.get(from); if (i === undefined) continue;
      matrix[i][i] += g;
      const j = index.get(to);
      if (j !== undefined) matrix[i][j] -= g; else if (to === high) matrix[i][n] += g * battery.value;
    }
  }
  for (let k = 0; k < n; k++) {
    let pivot = k; for (let i = k + 1; i < n; i++) if (Math.abs(matrix[i][k]) > Math.abs(matrix[pivot][k])) pivot = i;
    [matrix[k], matrix[pivot]] = [matrix[pivot], matrix[k]];
    const scale = matrix[k][k]; if (Math.abs(scale) < 1e-12) continue;
    for (let j = k; j <= n; j++) matrix[k][j] /= scale;
    for (let i = 0; i < n; i++) if (i !== k) { const factor = matrix[i][k]; for (let j = k; j <= n; j++) matrix[i][j] -= factor * matrix[k][j]; }
  }
  const volts = (key: string) => key === high ? battery.value : key === low ? 0 : matrix[index.get(key) ?? -1]?.[n] ?? 0;
  let total = 0;
  for (const p of loads) {
    const a = find(`${p.id}:a`), b = find(`${p.id}:b`), voltage = volts(a) - volts(b), current = voltage / p.value;
    readings[p.id] = { voltage: Math.abs(voltage), current: Math.abs(current), power: current * current * p.value };
    if (a === high) total += current; if (b === high) total -= current;
  }
  return { current: Math.max(0, total), readings };
}

export function solution(v: Vessel) {
  const capacity = v.water * .36, dissolved = Math.min(v.salt, capacity), residue = Math.max(0, v.salt - capacity);
  const excess = v.acid - v.base;
  // Ideal strong acid/base at 25 °C. The stable quadratic also handles near-neutral dilution.
  const c = v.water > 0 ? Math.abs(excess) / v.water : 0;
  const ion = (c + Math.sqrt(c * c + 4e-14)) / 2;
  const pH = v.water > 0 ? Math.max(0, Math.min(14, excess >= 0 ? -Math.log10(ion) : 14 + Math.log10(ion))) : null;
  const color = v.indicator === 'litmus' ? (pH === null ? '#9cbecb' : pH < 5 ? '#f3758e' : pH > 8 ? '#659df1' : '#bd8dda') : v.indicator === 'phenol' && pH !== null && pH > 8.2 ? '#ee72bb' : '#91d9ee';
  return { dissolved, residue, pH, color };
}

export type Reagent = 'water' | 'salt' | 'sand' | 'acid' | 'base' | 'litmus' | 'phenol' | 'heat' | 'cool' | 'evaporate' | 'filter';
export const reagentNames: Record<Reagent, string> = { water: '加水 10 mL', salt: '加食盐 5 g', sand: '加沙 1 g', acid: '加酸液 10 mL', base: '加碱液 10 mL', litmus: '滴加石蕊', phenol: '滴加酚酞', heat: '加热 10 ℃', cool: '冷却至 20 ℃', evaporate: '蒸发水 5 mL', filter: '过滤固体' };
export function addReagent(scene: Chemistry, reagent: Reagent): Chemistry {
  const selected = scene.vessels.find(v => v.id === scene.selected); if (!selected) return scene;
  if (['water', 'acid', 'base'].includes(reagent) && selected.water > 490) return scene;
  if ((reagent === 'salt' && selected.salt >= 200) || (reagent === 'sand' && selected.sand >= 50)) return scene;
  if (reagent === 'evaporate' && (selected.temperature < 100 || selected.water === 0)) return scene;
  const vessels = scene.vessels.map(v => {
    if (v.id !== scene.selected) return v;
    const next = { ...v };
    if (reagent === 'water') next.water += 10;
    if (reagent === 'acid' || reagent === 'base') { next.water += 10; next[reagent] += 1; }
    if (reagent === 'salt') next.salt += 5;
    if (reagent === 'sand') next.sand += 1;
    if (reagent === 'litmus' || reagent === 'phenol') next.indicator = reagent;
    if (reagent === 'heat') next.temperature = Math.min(100, next.temperature + 10);
    if (reagent === 'cool') next.temperature = 20;
    if (reagent === 'evaporate') next.water = Math.max(0, next.water - 5);
    if (reagent === 'filter') { next.sand = 0; next.salt = solution(next).dissolved; }
    return next;
  });
  return { ...scene, vessels, log: [`${selected.name} · ${reagentNames[reagent]}`, ...scene.log].slice(0, 30) };
}
export function transfer(scene: Chemistry, targetId: string): Chemistry {
  const source = scene.vessels.find(v => v.id === scene.selected), target = scene.vessels.find(v => v.id === targetId);
  if (!source || !target || source.id === target.id || source.water <= 0 || target.water >= 500) return scene;
  const amount = Math.min(10, source.water, 500 - target.water), fraction = amount / source.water;
  const dissolved = solution(source).dissolved * fraction;
  const vessels = scene.vessels.map(v => v.id === source.id ? { ...v, water: v.water - amount, salt: Math.max(0, v.salt - dissolved), acid: v.acid * (1 - fraction), base: v.base * (1 - fraction) } : v.id === target.id ? { ...v, water: v.water + amount, salt: v.salt + dissolved, acid: v.acid + source.acid * fraction, base: v.base + source.base * fraction, indicator: source.indicator !== 'none' ? source.indicator : v.indicator, temperature: (v.temperature * v.water + source.temperature * amount) / (v.water + amount) } : v);
  return { ...scene, vessels, log: [`${source.name} → ${target.name} · 转移上层溶液 ${amount.toFixed(1)} mL（不带走固体）`, ...scene.log].slice(0, 30) };
}

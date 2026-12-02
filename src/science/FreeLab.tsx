import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import type { ScienceSubject } from './types';
import { addReagent, freshVessel, initialScene, partNames, presets, reagentNames, solution, solveCircuit, transfer, type Chemistry, type Circuit, type Microscopy, type Part, type PartKind, type Reagent, type Workspace } from './freeLabModel';
import './freeLab.css';

const subjects = { physics: '直流电路搭建', chemistry: '溶液与分离实验', biology: '显微观察与细胞失水' };
function CircuitPart({ part, power = 0 }: { part: Part; power?: number }) {
  return <g className={`circuit-part part-${part.kind}`}>
    <path d="M-64 0H-28M28 0H64" stroke="#a8dce7" strokeWidth="4" />
    {part.kind === 'battery' && <><path d="M-10-28V28M12-16V16" stroke="#8ae8f7" strokeWidth="6" /><text x="-23" y="-35">−</text><text x="13" y="-30">+</text></>}
    {part.kind === 'resistor' && <rect x="-28" y="-17" width="56" height="34" rx="5" fill="#39556a" stroke="#9cd8e4" strokeWidth="3" />}
    {part.kind === 'lamp' && <><circle r="29" fill={power > .001 ? '#ffd573' : '#344d60'} opacity={power > .001 ? Math.min(.95, .4 + power / 8) : 1} stroke="#c2e1e7" strokeWidth="3" /><path d="M-18-18L18 18M18-18L-18 18" stroke={power > .001 ? '#fff6c1' : '#a8c2cb'} strokeWidth="3" /></>}
    {part.kind === 'switch' && <><circle cx="-27" r="5" fill="#a8dce7" /><circle cx="27" r="5" fill="#a8dce7" /><path d={part.value ? 'M-27 0H27' : 'M-27 0L23-30'} stroke={part.value ? '#83eed1' : '#d2e5e7'} strokeWidth="5" /></>}
    <text textAnchor="middle" y="56">{partNames[part.kind]} {part.kind === 'battery' ? `${part.value} V` : part.kind === 'switch' ? part.value ? '闭合' : '断开' : `${part.value} Ω`}</text>
  </g>;
}

function CircuitBench({ scene, onChange }: { scene: Circuit; onChange: (scene: Circuit) => void }) {
  const [selected, setSelected] = useState<string | null>(null), [terminal, setTerminal] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(null);
  const result = solveCircuit(scene), active = scene.parts.find(p => p.id === selected);
  function add(kind: PartKind) {
    if (scene.parts.length >= 20 || (kind === 'battery' && scene.parts.some(p => p.kind === 'battery'))) return;
    const id = crypto.randomUUID();
    onChange({ ...scene, parts: [...scene.parts, { id, kind, x: 135 + scene.parts.length % 4 * 170, y: Math.min(385, 110 + Math.floor(scene.parts.length / 4) * 80), value: kind === 'battery' ? 6 : kind === 'switch' ? 0 : 20 }] }); setSelected(id);
  }
  function connect(id: string) {
    if (!terminal || !endpoint(terminal)) { setTerminal(id); return; }
    if (terminal !== id && !scene.wires.some(w => w.from === terminal && w.to === id || w.to === terminal && w.from === id) && scene.wires.length < 40) onChange({ ...scene, wires: [...scene.wires, { from: terminal, to: id }] });
    setTerminal(null);
  }
  const point = (event: React.PointerEvent) => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : new DOMPoint();
  };
  function move(event: React.PointerEvent) {
    if (!drag.current) return; const d = drag.current, pos = point(event);
    onChange({ ...scene, parts: scene.parts.map(p => p.id === d.id ? { ...p, x: Math.max(80, Math.min(720, d.x + pos.x - d.startX)), y: Math.max(65, Math.min(385, d.y + pos.y - d.startY)) } : p) });
  }
  function endpoint(id: string) {
    const [partId, end] = id.split(':'), p = scene.parts.find(p => p.id === partId);
    return p ? { x: p.x + (end === 'a' ? -64 : 64), y: p.y } : null;
  }
  return <><div className="free-palette" aria-label="电路器材">{(Object.keys(partNames) as PartKind[]).map(kind => <button className="science-button secondary" key={kind} disabled={scene.parts.length >= 20 || kind === 'battery' && scene.parts.some(p => p.kind === 'battery')} onClick={() => add(kind)}>＋ {partNames[kind]}</button>)}</div>
    <p className="free-hint" role="status">{terminal ? '再点一个接线柱完成连线；点“取消接线”退出。' : '拖动器材调整位置；依次点两个接线柱连线。选中器材后可调节或删除。'}</p>
    {terminal && <button className="science-button secondary" onClick={() => setTerminal(null)}>取消接线</button>}
    <div className="free-stage"><svg ref={svg} className="free-circuit" viewBox="0 0 800 460" aria-label="可搭建的电路实验台" onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <defs><pattern id="bench-grid" width="25" height="25" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#36515f" /></pattern></defs><rect width="800" height="460" fill="url(#bench-grid)" />
      {scene.wires.map((w, i) => { const a = endpoint(w.from), b = endpoint(w.to); return a && b ? <g key={`${w.from}-${w.to}`} role="button" tabIndex={0} aria-label={`删除导线 ${i + 1}`} className="free-wire" onClick={() => onChange({ ...scene, wires: scene.wires.filter((_, n) => i !== n) })} onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Delete') { e.preventDefault(); onChange({ ...scene, wires: scene.wires.filter((_, n) => i !== n) }); } }}><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="transparent" strokeWidth="18" /><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="#62d9c3" strokeWidth="4" pointerEvents="none" /></g> : null; })}
      {!scene.parts.length && <text x="400" y="225" textAnchor="middle" fill="#acd1db">从上方添加第一件器材</text>}
      {scene.parts.map(p => <g key={p.id} transform={`translate(${p.x},${p.y})`}>
        <g className="free-movable" role="button" tabIndex={0} aria-label={`选择${partNames[p.kind]} ${p.id}`} aria-pressed={selected === p.id} onPointerDown={e => { setSelected(p.id); const pos = point(e); drag.current = { id: p.id, x: p.x, y: p.y, startX: pos.x, startY: pos.y }; e.currentTarget.setPointerCapture(e.pointerId); }} onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(p.id); }
          const delta: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
          if (delta[e.key]) { e.preventDefault(); setSelected(p.id); onChange({ ...scene, parts: scene.parts.map(v => v.id === p.id ? { ...v, x: Math.max(80, Math.min(720, v.x + delta[e.key][0])), y: Math.max(65, Math.min(385, v.y + delta[e.key][1])) } : v) }); }
        }}><rect x="-50" y="-45" width="100" height="112" rx="12" fill={selected === p.id ? '#244b5b' : '#142e3f'} stroke={selected === p.id ? '#7fe8ef' : '#365362'} strokeWidth="2" /><CircuitPart part={p} power={result.readings[p.id]?.power} /></g>
        {(['a', 'b'] as const).map((end, i) => <circle key={end} role="button" tabIndex={0} aria-label={`${partNames[p.kind]} ${p.id} 接线柱 ${i + 1}`} className={`free-terminal ${terminal === `${p.id}:${end}` ? 'active' : ''}`} cx={end === 'a' ? -64 : 64} r="11" onPointerDown={e => e.stopPropagation()} onClick={() => connect(`${p.id}:${end}`)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); connect(`${p.id}:${end}`); } }} />)}
      </g>)}
    </svg></div>
    <div className="free-readings" aria-live="polite"><span>电源总电流 <strong>{result.current.toFixed(3)} A</strong></span><span>器材 <strong>{scene.parts.length} / 20</strong></span><span>导线 <strong>{scene.wires.length} / 40</strong></span></div>
    {result.error && <p className="science-error" role="alert">{result.error}</p>}
    {active && <div className="free-inspector"><h3>调节{partNames[active.kind]}</h3>{active.kind === 'switch' ? <button className="science-button" onClick={() => onChange({ ...scene, parts: scene.parts.map(p => p.id === active.id ? { ...p, value: 1 - p.value } : p) })}>{active.value ? '断开开关' : '闭合开关'}</button> : <label>{active.kind === 'battery' ? '电源电压' : '电阻值'}<input type="number" aria-label={active.kind === 'battery' ? '电源电压' : '电阻值'} min="1" max={active.kind === 'battery' ? 24 : 1000} value={active.value} onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= (active.kind === 'battery' ? 24 : 1000)) onChange({ ...scene, parts: scene.parts.map(p => p.id === active.id ? { ...p, value: n } : p) }); }} />{active.kind === 'battery' ? 'V' : 'Ω'}</label>}
      {result.readings[active.id] && <p>两端电压 {result.readings[active.id].voltage.toFixed(3)} V · 电流 {result.readings[active.id].current.toFixed(3)} A · 功率 {result.readings[active.id].power.toFixed(3)} W</p>}
      <button className="science-button secondary" onClick={() => { onChange({ ...scene, parts: scene.parts.filter(p => p.id !== active.id), wires: scene.wires.filter(w => !w.from.startsWith(`${active.id}:`) && !w.to.startsWith(`${active.id}:`)) }); setSelected(null); setTerminal(null); }}>删除选中器材</button></div>}
    <details className="science-model-note"><summary>电路模型范围</summary><p>一个理想直流电源、理想导线、开关和定值电阻。灯泡按固定电阻计算，亮度只作功率示意；不模拟灯丝温度、交流电与电磁过程。按节点电压法计算串联、并联和桥式电阻网络；短路时停止显示电流。</p></details>
  </>;
}

function ChemistryBench({ scene, onChange }: { scene: Chemistry; onChange: (scene: Chemistry) => void }) {
  const [target, setTarget] = useState('');
  const selected = scene.vessels.find(v => v.id === scene.selected) ?? scene.vessels[0], reading = solution(selected);
  const targetId = scene.vessels.some(v => v.id === target && v.id !== selected.id) ? target : scene.vessels.find(v => v.id !== selected.id)?.id ?? '';
  return <><div className="free-palette"><button className="science-button secondary" disabled={scene.vessels.length >= 6} onClick={() => { const id = crypto.randomUUID(); onChange({ ...scene, selected: id, vessels: [...scene.vessels, freshVessel(id, `烧杯 ${scene.vessels.length + 1}`)] }); }}>＋ 添加烧杯</button><span className="science-muted">选中一个烧杯，再添加试剂或操作器材。</span></div>
    <div className="free-beakers" aria-label="化学实验台">{scene.vessels.map(v => { const r = solution(v), level = Math.max(2, Math.min(133, v.water / 500 * 133)); return <button key={v.id} aria-label={`选择${v.name}`} aria-pressed={selected.id === v.id} className={`free-beaker ${selected.id === v.id ? 'selected' : ''}`} onClick={() => onChange({ ...scene, selected: v.id })}>
      <svg viewBox="0 0 160 210" aria-hidden="true"><defs><clipPath id={`clip-${v.id}`}><path d="M35 35V171Q35 182 47 182H118Q130 182 130 170V35Z" /></clipPath></defs><g clipPath={`url(#clip-${v.id})`}><rect x="35" y={182 - level} width="95" height={level} fill={r.color} opacity=".75" />{(v.sand > 0 || r.residue > 0) && <rect x="35" y="174" width="95" height="8" fill={v.sand > 0 ? '#c5a66e' : '#f0f0ee'} />}</g><path d="M29 29H35V171Q35 182 47 182H118Q130 182 130 170V29H139" fill="none" stroke="#c1dde4" strokeWidth="3" />{[60, 85, 110, 135, 160].map(y => <path key={y} d={`M115 ${y}H129`} stroke="#a2bdca" />)}<text x="82" y="202" textAnchor="middle">{v.name}</text></svg><strong>{v.water.toFixed(1)} mL</strong><small>pH {r.pH === null ? '—' : r.pH.toFixed(2)} · {v.temperature.toFixed(0)} ℃</small></button>; })}</div>
    <div className="free-inspector"><h3>{selected.name} · 试剂架</h3><div className="free-palette">{(['water', 'salt', 'sand', 'acid', 'base', 'litmus', 'phenol'] as Reagent[]).map(r => <button className="science-button secondary" key={r} disabled={(['water', 'acid', 'base'].includes(r) && selected.water > 490) || r === 'salt' && selected.salt >= 200 || r === 'sand' && selected.sand >= 50} onClick={() => onChange(addReagent(scene, r))}>{reagentNames[r]}</button>)}</div><p className="science-muted">酸液为 0.1 mol/L HCl，碱液为 0.1 mol/L NaOH。指示剂按微量处理。</p>
    <h3>器材操作</h3><div className="free-palette">{(['heat', 'cool', 'evaporate', 'filter'] as Reagent[]).map(r => <button className="science-button secondary" key={r} disabled={r === 'evaporate' && (selected.temperature < 100 || selected.water <= 0) || r === 'heat' && selected.temperature >= 100} onClick={() => onChange(addReagent(scene, r))}>{reagentNames[r]}</button>)}<button className="science-button secondary" onClick={() => onChange({ ...scene, vessels: scene.vessels.map(v => v.id === selected.id ? freshVessel(v.id, v.name) : v), log: [`${selected.name} · 清空并清洗`, ...scene.log].slice(0, 30) })}>清洗当前烧杯</button></div>
    <div className="free-transfer"><label>转移到<select aria-label="转移目标烧杯" value={targetId} onChange={e => setTarget(e.target.value)}>{scene.vessels.filter(v => v.id !== selected.id).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label><button className="science-button" disabled={!targetId || selected.water <= 0 || (scene.vessels.find(v => v.id === targetId)?.water ?? 500) >= 500} onClick={() => onChange(transfer(scene, targetId))}>转移上层溶液 10 mL</button></div>
    <div className="free-readings" aria-live="polite"><span>溶解食盐<strong>{reading.dissolved.toFixed(2)} g</strong></span><span>未溶食盐<strong>{reading.residue.toFixed(2)} g</strong></span><span>沙<strong>{selected.sand.toFixed(2)} g</strong></span><span>过量酸 / 碱<strong>{Math.abs(selected.acid - selected.base).toFixed(2)} mmol {selected.acid > selected.base ? '酸' : selected.base > selected.acid ? '碱' : ''}</strong></span></div></div>
    <details className="science-model-note"><summary>溶液模型范围</summary><p>理想强酸、强碱中和，pH 统一按 25 ℃ 稀溶液估算；水量作为总体积近似。食盐溶解度固定为每 100 mL 水约 36 g，不模拟温度对溶解度的影响。加热按操作逐次升温，沸腾后才可蒸发；过滤截留沙和未溶固体，上层液转移不带走固体。蒸发仅减少水量，不模拟挥发性溶质。容器上限 500 mL。</p></details>
    <section className="free-log"><h3>操作记录</h3>{scene.log.length ? <ol>{scene.log.map((text, i) => <li key={`${i}-${text}`}>{text}</li>)}</ol> : <p className="science-muted">添加试剂或操作器材后，这里会记录最近 30 步。</p>}</section>
  </>;
}

function MicroscopyBench({ scene, onChange }: { scene: Microscopy; onChange: (scene: Microscopy) => void }) {
  const magnification = scene.eyepiece * scene.objective, scale = magnification / 100;
  const shrink = scene.specimen === 'cheek' ? 1 : 1 - Math.max(0, scene.salt - 1) * .045;
  const blur = Math.abs(scene.focus - 55) / 12;
  return <div className="free-microscopy"><div><div className="free-palette" aria-label="装片架">{([['onion', '洋葱表皮'], ['cheek', '口腔上皮'], ['leaf', '叶片']] as const).map(([value, label]) => <button key={value} aria-pressed={scene.specimen === value} className={`science-button ${scene.specimen === value ? '' : 'secondary'}`} onClick={() => onChange({ ...scene, specimen: value })}>{label}装片</button>)}</div>
    <div className="free-stage"><svg viewBox="0 0 500 450" className="free-micro-view" aria-label="显微镜视野"><defs><clipPath id="microscope-view"><circle cx="250" cy="220" r="190" /></clipPath><filter id="focus-blur"><feGaussianBlur stdDeviation={blur} /></filter></defs><circle cx="250" cy="220" r="199" fill="#122536" stroke="#517184" strokeWidth="7" /><g clipPath="url(#microscope-view)"><rect x="50" y="20" width="400" height="400" fill={scene.specimen === 'leaf' ? '#cbdc93' : '#e3d9b8'} style={{ filter: `brightness(${.3 + scene.light / 100})` }} /><g transform={`translate(250 220) scale(${scale}) translate(-250 -220)`} filter="url(#focus-blur)">{Array.from({ length: 72 }, (_, i) => { const x = (i % 9) * 76 - 65, y = Math.floor(i / 9) * 64 - 35, cheek = scene.specimen === 'cheek'; return <g key={i} transform={`translate(${x} ${y})`}>
      {!cheek && <rect x="1" y="1" width="74" height="62" rx="7" fill="none" stroke="#647943" strokeWidth="2" />}
      <g transform={`translate(38 32) scale(${shrink}) translate(-38 -32)`}>{cheek ? <ellipse cx="38" cy="32" rx="31" ry="25" fill="#dfcfac" stroke="#a28c80" /> : <rect x="5" y="5" width="66" height="54" rx="7" fill={scene.specimen === 'leaf' ? '#b4d080' : '#e4d5ac'} stroke="#b08f70" />}
      <ellipse cx="26" cy="28" rx="9" ry="7" fill={scene.stain ? '#795396' : '#beaf99'} opacity={scene.stain ? .95 : .45} />{scene.specimen === 'leaf' && Array.from({ length: 7 }, (_, n) => <ellipse key={n} cx={12 + n % 4 * 16} cy={n < 4 ? 12 : 50} rx="5" ry="3" fill="#548a39" />)}</g></g>; })}</g></g><text x="250" y="438" textAnchor="middle" fill="#bcd7df">总放大倍数 {magnification} ×</text></svg></div>
    <p className="free-hint" role="status">{blur > 1 ? '视野模糊，调节焦距寻找清晰位置。' : scene.salt > 2 && scene.specimen !== 'cheek' ? '原生质体收缩，细胞壁外形保持不变（定性示意）。' : scene.specimen === 'cheek' ? '动物细胞无细胞壁；染色后细胞核更易辨识。' : '观察细胞壁、细胞内部与细胞核。'}</p></div>
    <aside className="free-inspector"><h3>显微镜与装片</h3><label>目镜<select aria-label="目镜" value={scene.eyepiece} onChange={e => onChange({ ...scene, eyepiece: +e.target.value })}>{[10, 16].map(n => <option key={n} value={n}>{n} ×</option>)}</select></label><label>物镜<select aria-label="物镜" value={scene.objective} onChange={e => onChange({ ...scene, objective: +e.target.value })}>{[4, 10, 40].map(n => <option key={n} value={n}>{n} ×</option>)}</select></label><label>调焦 {scene.focus}<input aria-label="调焦" type="range" min="0" max="100" value={scene.focus} onChange={e => onChange({ ...scene, focus: +e.target.value })} /></label><label>光照 {scene.light}%<input aria-label="光照" type="range" min="20" max="100" value={scene.light} onChange={e => onChange({ ...scene, light: +e.target.value })} /></label><button className="science-button secondary" aria-pressed={scene.stain} onClick={() => onChange({ ...scene, stain: !scene.stain })}>{scene.stain ? '移除染色对比' : '染色观察'}</button><label>外液食盐浓度 {scene.salt}%<input aria-label="外液食盐浓度" type="range" min="0" max="10" step="1" value={scene.salt} onChange={e => onChange({ ...scene, salt: +e.target.value })} /></label><p className="science-muted">调整为 0% 可比较清水条件。</p></aside>
    <details className="science-model-note"><summary>显微观察模型范围</summary><p>细胞图为结构示意，未按实际细胞大小或颜色绘制。总放大倍数为目镜与物镜倍数之积；高倍时可见细胞数量减少。食盐浓度与收缩程度仅用于定性对比，不表示真实阈值、时间过程或可直接用于测量的实验数据。</p></details></div>;
}

export function FreeLab({ subject }: { subject: ScienceSubject }) {
  const { account, mutate } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace>(() => ({ title: `${subjects[subject]}方案`, scene: initialScene(subject), notes: '', revision: 0 }));
  const [selectedPreset, setSelectedPreset] = useState(0), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [loading, setLoading] = useState(!!account), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [confirmPreset, setConfirmPreset] = useState<number | null>(null), [retry, setRetry] = useState(0);
  const latest = useRef(0), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!account) return;
    let active = true; setLoading(true); setError('');
    api<{ workspace: Workspace | null }>(`/science/workspaces/${subject}`).then(data => { if (active && data.workspace) { setWorkspace(data.workspace); setNotice('已恢复账号中保存的实验方案。'); setDirty(false); } }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [subject, account?.id, retry]);
  useEffect(() => { const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  function update(patch: Partial<Workspace>) { latest.current++; setWorkspace(w => ({ ...w, ...patch })); setDirty(true); setNotice(''); }
  function applyPreset(index: number) { update({ title: presets[subject][index].name, scene: presets[subject][index].scene(), notes: '' }); setSelectedPreset(index); setConfirmPreset(null); }
  async function save() {
    const edit = latest.current; setBusy(true); setError('');
    try { const data = await mutate<{ revision: number; updatedAt: string }>(`/science/workspaces/${subject}`, workspace); if (!mounted.current) return; setWorkspace(w => ({ ...w, revision: data.revision, updatedAt: data.updatedAt })); if (latest.current === edit) setDirty(false); setNotice('实验方案已保存到当前账号，可在其他设备恢复。'); }
    catch (e) { if (mounted.current) setError((e as Error).message); } finally { if (mounted.current) setBusy(false); }
  }
  function exportScene() {
    const blob = new Blob([JSON.stringify({ format: 'sciverse-free-lab-v1', subject, ...workspace }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = `sciverse-${subject}-lab.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="panel free-lab"><div className="free-heading"><div><span className="section-label">自选器材 · 反复操作</span><h2>自由实验台{subject === 'biology' && <span className="science-chip">仅做展示</span>}</h2>{subject === 'biology' && <p>当前为显微观察与细胞失水的原理示意，仅做展示，尚未接入完整生物仿真实验。</p>}<p>{subjects[subject]} · 从空白台开始，也可以载入预设场景。</p></div><span className="science-chip">{dirty ? '有未保存修改' : workspace.revision ? `已保存 · 第 ${workspace.revision} 版` : '尚未保存'}</span></div>
    {loading ? <p role="status">正在恢复实验方案…</p> : <><div className="free-presets" aria-label="自由实验预设">{presets[subject].map((p, i) => <button key={p.name} className="science-button secondary" onClick={() => dirty ? setConfirmPreset(i) : applyPreset(i)}>{p.name}</button>)}</div>
    {confirmPreset !== null && <div className="free-confirm" role="alert"><p>载入“{presets[subject][confirmPreset].name}”会替换当前台面和手记。请先保存或导出要保留的方案。</p><button className="science-button" onClick={() => applyPreset(confirmPreset)}>替换当前台面</button><button className="science-button secondary" onClick={() => setConfirmPreset(null)}>继续当前实验</button></div>}
    <p className="free-hint">{presets[subject][selectedPreset].description}</p>
    {error && <div className="science-error" role="alert">{error} {account && <button className="science-button secondary" onClick={() => { if (dirty) { setNotice('请先导出当前方案，再刷新页面读取服务器版本。'); return; } setRetry(n => n + 1); }}>重新读取已存方案</button>}</div>}
    <div className="free-bench-body" aria-busy={busy}>
      {workspace.scene.kind === 'circuit' ? <CircuitBench scene={workspace.scene} onChange={scene => update({ scene })} /> : workspace.scene.kind === 'chemistry' ? <ChemistryBench scene={workspace.scene} onChange={scene => update({ scene })} /> : <MicroscopyBench scene={workspace.scene} onChange={scene => update({ scene })} />}
    </div><div className="free-save"><label>方案名称<input maxLength={80} value={workspace.title} onChange={e => update({ title: e.target.value })} /></label><label>实验手记<textarea maxLength={1500} rows={3} placeholder="记录操作条件、现象和下一步想法…" value={workspace.notes} onChange={e => update({ notes: e.target.value })} /></label><div className="science-actions">{account ? <button className="science-button" disabled={busy || !dirty || !workspace.title.trim()} onClick={() => void save()}>{busy ? '正在保存…' : '保存实验方案'}</button> : <Link className="science-button" to="/account">登录后保存到账号</Link>}<button className="science-button secondary" onClick={exportScene}>导出方案 JSON</button></div><p className="science-muted">每科保留一份最新方案。自由探索不自动判定通过或发放积分；有结论任务的报告请到“实验课程”提交。</p><p role="status" className="science-notice">{notice}</p></div></>}
  </section>;
}

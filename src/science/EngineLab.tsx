import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import './engineLab.css';

type Subject = 'physics' | 'chemistry';
type Scene = { id: string; title: string; topic: string; guide?: string; module?: string };
type Equipment = { id: string; name: string };
type Property = { name: string; label: string; unit?: { name: string; label: string }[]; validate?: { minValue?: number; maxValue?: number } };
type Selection = { uid: number; name: string; isWire?: boolean; values: Record<string, Record<string, string | number>>; settings: Property[]; readouts: Property[] };
type Saved = { version: 1; subject: Subject; scene: string; title: string; savedAt: string; data: unknown };
type Liquid = { volume: string; capacity: string; inBottle: boolean };

function ChemistryGuide() {
  const [step, setStep] = useState(0);
  const steps = [
    ['准备器材', '台面已放好双氧水瓶、二氧化锰瓶、锥形瓶、药匙、酒精灯、火柴盒和木条。拖动器材分开摆放；需要补充时，点左侧“＋”按钮，新增器材会出现在画面中央附近。'],
    ['取用双氧水', '拖动褐色滴管的玻璃管部分，将滴管从双氧水瓶取出。让滴管尖端位于锥形瓶口上方，按住胶头滴液，松开停止；上方容量读数会减少。初始滴管已满，不需要再次吸液。将它放回原双氧水瓶可自动补液。'],
    ['加入二氧化锰', '拖开二氧化锰瓶的瓶塞，把药匙的匙端伸入试剂瓶取少量固体，再将匙端移至锥形瓶口加入。观察容器中是否有气泡等变化；这一步用于比较加入二氧化锰前后的现象。'],
    ['点燃酒精灯', '先拖开酒精灯灯帽，再点击火柴盒取一根燃烧的火柴，将火柴头拖到灯芯附近。看到灯芯出现火焰后移开火柴。点击火柴盒可以再次取火柴；新增火柴盒也可使用。'],
    ['观察助燃现象', '把木条一端靠近酒精灯火焰，观察木条的燃烧状态，再移至锥形瓶口，观察燃烧是否增强。教材中的检验方法是将带火星的木条伸入氧气中，观察复燃；此处的动画由仿真模型计算，页面不自动判定实验成功。'],
    ['结束与记录', '将酒精灯灯帽拖回灯芯上方盖灭。可用“保存到本机”保存台面，或“导出方案”备份。想重复操作，点击“重新实验”；“空白台面”会移除现有器材与试剂，请先保存需要保留的方案。'],
  ];
  return <section className="engine-guide" aria-label="化学实验详细指导"><div className="engine-guide-heading"><h3>氧气的助燃性 · 操作指导</h3><span>第 {step + 1} / {steps.length} 步</span></div><h4>{steps[step][0]}</h4><p>{steps[step][1]}</p><div className="engine-guide-actions"><button className="science-button secondary" disabled={step === 0} onClick={() => setStep(n => n - 1)}>上一步</button><button className="science-button secondary" disabled={step === steps.length - 1} onClick={() => setStep(n => n + 1)}>下一步</button><span className="science-muted">按需翻阅，不作为完成判定</span></div><details><summary>查看全部步骤与操作排查</summary><ol>{steps.map(([title, text]) => <li key={title}><strong>{title}</strong><p>{text}</p></li>)}</ol><p>滴不出液体：检查尖端位置，并按住胶头而非玻璃管；滴管已满时放回原瓶，液量不会再增加。点不着灯：先移开灯帽，再让燃烧火柴头靠近灯芯。添加后找不到：查看画面中央附近，器材可能与现有物品重叠，拖开后即可看到。</p></details></section>;
}

function PropertyEditor({ property, selection, change }: { property: Property; selection: Selection; change: (name: string, unit: string, value: number) => void }) {
  const unit = property.unit?.[0];
  const initial = unit ? selection.values[property.name]?.[unit.name] : undefined;
  const [value, setValue] = useState(String(initial ?? ''));
  useEffect(() => setValue(String(initial ?? '')), [selection.uid, property.name, initial]);
  if (!unit) return null;
  return <form className="engine-property" onSubmit={event => { event.preventDefault(); change(property.name, unit.name, Number(value)); }}><label><span>{property.label} · {unit.label}</span><input type="number" aria-label={property.label} value={value} step="any" min={property.validate?.minValue} max={property.validate?.maxValue} required onChange={event => setValue(event.target.value)} /></label><button className="science-button secondary" type="submit">应用</button></form>;
}

export function EngineLab({ subject }: { subject: Subject }) {
  const { account } = useAuth();
  const frame = useRef<HTMLIFrameElement>(null), stage = useRef<HTMLDivElement>(null);
  const [channel] = useState(() => crypto.randomUUID());
  const [catalog, setCatalog] = useState<Scene[]>([]), [scene, setScene] = useState(subject === 'physics' ? '333' : 'oxygen');
  const [choice, setChoice] = useState(scene), [generation, setGeneration] = useState(0), [ready, setReady] = useState(false);
  const [equipment, setEquipment] = useState<Equipment[]>([]), [selection, setSelection] = useState<Selection | null>(null);
  const [liquid, setLiquid] = useState<Liquid | null>(null);
  const [connection, setConnection] = useState({ pending: false, message: '依次点击两个接线柱即可连接；点击导线后可删除。' });
  const [search, setSearch] = useState(''), [running, setRunning] = useState(true), [dirty, setDirty] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [saved, setSaved] = useState<Saved | null>(null);
  const [confirm, setConfirm] = useState<'scene' | 'reset' | 'clear' | 'restore' | null>(null);
  const requests = useRef(new Map<string, 'save' | 'export'>());
  const restoring = useRef<Saved | null>(null);
  const storageKey = `sciverse.apparatus.v1.${account?.id ?? 'guest'}.${subject}`;
  const entry = catalog.find(item => item.id === scene);
  const name = subject === 'physics' ? '物理' : '化学';
  function command(action: string, payload: Record<string, unknown> = {}) {
    frame.current?.contentWindow?.postMessage({ scope: 'sciverse-engine', channel, action, ...payload }, location.origin);
  }
  useEffect(() => {
    let active = true;
    fetch(`/api/labs/${subject}/catalog`).then(response => { if (!response.ok) throw new Error('实验目录加载失败。'); return response.json() as Promise<Scene[]>; }).then(data => { if (active) {setCatalog(data);if(data.length&&!data.some(item=>item.id===scene)){setScene(data[0].id);setChoice(data[0].id);}} }).catch(e => { if (active) setError(e.message); });
    try { const stored = JSON.parse(localStorage.getItem(storageKey) || 'null') as Saved | null; if (stored?.version === 1 && stored.subject === subject) setSaved(stored); } catch { setSaved(null); }
    return () => { active = false; };
  }, [subject, storageKey]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin || event.data?.scope !== 'sciverse-engine' || event.data.channel !== channel) return;
      const message = event.data;
      if (message.type === 'ready') {
        setReady(true); setError(''); setEquipment(message.equipment); setRunning(true);
        if (restoring.current) { command('restore', { data: restoring.current.data }); restoring.current = null; }
      }
      if (message.type === 'error') setError(message.message || '实验加载失败，请重新载入。');
      if (message.type === 'selection') setSelection(message.selection);
      if (message.type === 'notice') setNotice(message.message);
      if (message.type === 'connection') setConnection(previous => ({ pending: message.pending, message: message.message || previous.message }));
      if (message.type === 'liquid') setLiquid(message.liquid);
      if (message.type === 'running') setRunning(message.running);
      if (message.type === 'changed') setDirty(true);
      if (message.type === 'snapshot') {
        const intent = requests.current.get(message.requestId);
        if (!intent) return;
        requests.current.delete(message.requestId);
        const result: Saved = { version: 1, subject, scene, title: catalog.find(item => item.id === scene)?.title ?? name, savedAt: new Date().toISOString(), data: message.data };
        try {
          const json = JSON.stringify(result);
          if (!message.data || json.length > 2_000_000) throw new Error('方案过大或没有取得实验数据。');
          if (intent === 'save') { localStorage.setItem(storageKey, json); setSaved(result); setDirty(false); setNotice('已保存到此浏览器；下次可恢复本机方案。'); }
          else {
            const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            const link = document.createElement('a'); link.href = url; link.download = `${subject}-${scene}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice('已导出当前器材、连接和实验状态。');
          }
        } catch (e) { setError((e as Error).message || '本机存储空间不足，请导出方案。'); }
      }
    }
    addEventListener('message', receive);
    return () => removeEventListener('message', receive);
  }, [catalog, channel, scene, storageKey, subject]);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setError('实验载入时间较长，请重新载入。'), 30000);
    return () => clearTimeout(timer);
  }, [ready, generation, scene]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  function reload(id = scene) { setConnection({ pending: false, message: '依次点击两个接线柱即可连接；点击导线后可删除。' }); setReady(false); setError(''); setSelection(null); setLiquid(null); setEquipment([]); setDirty(false); setScene(id); setChoice(id); setGeneration(value => value + 1); requests.current.clear(); }
  function accept() {
    if (confirm === 'scene') reload(choice);
    if (confirm === 'reset') reload();
    if (confirm === 'clear') command('clear');
    if (confirm === 'restore' && saved) { restoring.current = saved; reload(saved.scene); }
    setConfirm(null); setNotice('');
  }
  function snapshot(intent: 'save' | 'export') { const requestId = crypto.randomUUID(); requests.current.set(requestId, intent); command('snapshot', { requestId }); }
  return <section className="panel engine-lab"><div className="engine-heading"><div><span className="section-label">动手搭建 · 器材操作</span><h2>{entry?.title ?? `${name}器材实验台`}</h2><p>{subject === 'physics' ? '点击一个接线柱，再点另一个即可自动连线。拖动器材时导线跟随；点击线身可选中并删除。' : '拖动瓶塞、滴管与药匙取用试剂，使用火柴、酒精灯和木条观察反应。'}</p></div><span className="science-chip">{catalog.length || '…'} 项实验已接入</span></div>
    {entry?.guide&&<section className="engine-guide"><h3>操作指导</h3><p style={{whiteSpace:"pre-wrap"}}>{entry.guide}</p></section>}<div className="engine-scene-picker"><label><span>选择实验</span><select aria-label="选择器材实验" value={choice} onChange={event => setChoice(event.target.value)}>{catalog.map(item => <option key={item.id} value={item.id}>{item.topic} · {item.title}</option>)}</select></label><button className="science-button" disabled={choice === scene} onClick={() => dirty ? setConfirm('scene') : reload(choice)}>载入实验</button></div>
    <div className="engine-toolbar">{subject === 'physics' && <><button className="science-button secondary" disabled={!ready || !selection} onClick={() => command('delete')}>{selection?.isWire ? '删除所选导线' : '删除所选器材'}</button><button className="science-button secondary" disabled={!ready || !connection.pending} onClick={() => command('cancel-connection')}>取消接线</button></>}<button className="science-button secondary" disabled={!ready} onClick={() => setConfirm('reset')}>重新实验</button><button className="science-button secondary" disabled={!ready} onClick={() => setConfirm('clear')}>空白台面</button><button className="science-button secondary" disabled={!ready} onClick={() => command('pause')}>{running ? '暂停模拟' : '继续模拟'}</button><button className="science-button secondary" disabled={!ready} onClick={() => snapshot('save')}>保存到本机</button><button className="science-button secondary" disabled={!ready || !saved} onClick={() => setConfirm('restore')}>恢复本机方案</button><button className="science-button secondary" disabled={!ready} onClick={() => snapshot('export')}>导出方案</button><button className="science-button secondary" onClick={() => void stage.current?.requestFullscreen?.().catch(() => setError('当前浏览器无法进入全屏。'))}>全屏操作</button></div>
    {confirm && <div className="engine-confirm" role="alertdialog" aria-label="确认更换实验台"><p>{confirm === 'restore' ? `恢复“${saved?.title}”？` : confirm === 'clear' ? '清空器材，开始自己搭建？' : confirm === 'reset' ? '重新载入这个实验？' : '载入所选实验？'} 当前台面将被替换，请先保存需要保留的方案。</p><button className="science-button" onClick={accept}>确认替换</button><button className="science-button secondary" onClick={() => setConfirm(null)}>继续当前实验</button></div>}
    {error && <div className="science-error engine-error" role="alert">{error} <button className="science-button secondary" onClick={() => reload()}>重新载入</button></div>}
    {subject === 'physics' && <p className="engine-connection-status" role="status">{connection.message}</p>}{subject === 'chemistry' && <ChemistryGuide />}
    {subject === 'chemistry' && <p className="engine-chemistry-help">点击火柴盒取出燃烧的火柴，拖到已取帽的灯芯旁点灯。拖动滴管玻璃管取出，移到瓶口上方后按住胶头滴液；放回双氧水瓶会自动补液。{liquid && <strong className="engine-liquid-status"> 滴管：{liquid.volume} / {liquid.capacity} mL{liquid.volume === liquid.capacity ? '（已满）' : liquid.inBottle ? '（瓶中取液）' : '（按住胶头滴液）'}</strong>}</p>}
    <div className="engine-layout"><aside className="engine-equipment"><h3>器材架</h3><input type="search" aria-label="搜索器材" placeholder="搜索器材" value={search} onChange={event => setSearch(event.target.value)} /><div className="engine-equipment-list">{equipment.filter(item => item.name.includes(search)).map(item => <button key={item.id} disabled={!ready} onClick={() => command('add', { id: item.id })}>＋ {item.name}</button>)}</div><p className="science-muted">点击添加，拖动摆放。<br />{subject === 'physics' ? '点两个接线柱自动连线。点击线身后可删除。' : '瓶塞和滴管可单独取下。'}</p></aside>
      <div className="engine-stage" ref={stage}>{!ready && <div className="engine-loading" role="status">正在准备器材和实验场景…</div>}<iframe key={`${scene}-${generation}`} ref={frame} title={`${name}器材实验画面`} src={`/lab-engines/${subject}/index.html?scene=${encodeURIComponent(scene)}&channel=${channel}`} sandbox="allow-scripts allow-same-origin" allow="fullscreen" /><div className="engine-view-tools"><button aria-label="缩小实验画面" disabled={!ready} onClick={() => command('zoom', { value: .8 })}>−</button><button aria-label="放大实验画面" disabled={!ready} onClick={() => command('zoom', { value: 1.25 })}>＋</button></div></div></div>
    {subject === 'physics' && <section className="engine-inspector"><div><h3>{selection?.name || '器材参数与读数'}</h3><p className="science-muted">{selection ? '改变参数后点“应用”；读数随实验更新。' : '点击实验台上的器材，查看读数或调整参数。'}</p></div>{selection && <><div className="engine-readouts">{selection.readouts.map(property => { const unit = property.unit?.[0]; const value = unit && selection.values[property.name]?.[unit.name]; return value === undefined ? null : <div key={property.name}><span>{property.label}</span><strong>{value} <small>{unit?.label}</small></strong></div>; })}</div><div className="engine-settings">{selection.settings.map(property => <PropertyEditor key={`${selection.uid}-${property.name}`} property={property} selection={selection} change={(property, unit, value) => command('set', { id: selection.uid, property, unit, value })} />)}</div></>}</section>}

    <p className="engine-notice" role="status">{notice || (dirty ? '当前方案有改动，可保存到本机或导出。' : '方案保存在当前浏览器；暂不跨设备同步。')}</p><p className="science-muted engine-scope">{subject === 'physics' ? '已接入 18 项器材实验，覆盖电学、光学、力学和测温。' : '当前仅“氧气的助燃性”具备完整可运行场景，故器材实验目录为 1 项；其余化学实验资源与场景尚未接齐。'} 本页面运行提取的 NOBOOK 二维仿真引擎，实验反馈仍受模型范围限制。</p><Link className="engine-legacy" to="?tab=principle">原理示意与旧方案</Link></section>;
}

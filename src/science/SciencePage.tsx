import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';
import { SubjectIcon } from '../components/SubjectIcon';
import type { Subject } from '../data/subjects';
import { LabVisual } from './LabVisual';
import { FreeLab } from './FreeLab';
import { EngineLab } from './EngineLab';
import { condition, initialValues, type Lab, type Observation, type Result, type SavedReport, type ScienceState, type ScienceSubject, type Values } from './types';
import './science.css';

const names: Record<ScienceSubject,string>={physics:'物理',chemistry:'化学',biology:'生物'};
function Experiment({lab,saved,onSaved}:{lab:Lab;saved:SavedReport|undefined;onSaved:()=>Promise<void>}) {
  const {account,mutate,refreshAccount}=useAuth();
  const [values,setValues]=useState<Values>(()=>initialValues(lab));
  const [observation,setObservation]=useState<Observation|null>(null),[pending,setPending]=useState(true),[calcError,setCalcError]=useState(''),[calcRetry,setCalcRetry]=useState(0);
  const [notes,setNotes]=useState<Observation[]>([]),[answer,setAnswer]=useState<number|null>(null),[result,setResult]=useState<Result|null>(null),[error,setError]=useState(''),[saving,setSaving]=useState(false),[notice,setNotice]=useState('');
  const identity=useRef(account?.id);identity.current=account?.id;
  const submission=useRef<{signature:string;id:string}|null>(null);
  // The server calculates readouts and re-calculates every submitted observation.
  useEffect(()=>{let active=true;setPending(true);setCalcError('');const timer=setTimeout(()=>{
    api<Observation>(`/science/experiments/${lab.id}/observe`,'POST',{values}).then(o=>{if(active)setObservation(o);}).catch(e=>{if(active)setCalcError(e.message);}).finally(()=>{if(active)setPending(false);});
  },100);return()=>{active=false;clearTimeout(timer);};},[lab.id,values,calcRetry]);
  useEffect(()=>{setResult(null);setError('');setNotice('');},[account?.id]);
  function change(key:string,n:number) {setValues(v=>({...v,[key]:n}));setNotice('');}
  function record() {
    if(!observation||pending||calcError)return;
    if(notes.some(n=>JSON.stringify(n.values)===JSON.stringify(observation.values))) {setNotice('这组条件已经记录过了，请改变参数后再记录。');return;}
    setNotes(n=>[...n,observation]);setResult(null);setNotice('已加入本次观察表；提交结论后保存到账号。');
  }
  async function submit() {
    if(answer===null||!account)return;
    const owner=account.id;setSaving(true);setError('');
    try {
      const observations=notes.map(n=>({values:n.values}));
      const signature=JSON.stringify({observations,answer});
      if(submission.current?.signature!==signature) submission.current={signature,id:crypto.randomUUID()};
      const response=await mutate<Result>(`/science/experiments/${lab.id}/report`,{submissionId:submission.current.id,observations,answer});
      submission.current=null;
      if(identity.current!==owner)return;
      setResult(response);
      try {await onSaved();await refreshAccount();}catch {setError('报告已保存，成长记录暂未刷新。重新进入页面即可查看。');}
    }catch(e){if(identity.current===owner)setError((e as Error).message);}finally{setSaving(false);}
  }
  function restore() {if(!saved)return;setNotes(saved.result.observations);setAnswer(saved.request.answer);setResult(saved.result);setValues(saved.request.observations.at(-1)?.values??initialValues(lab));setNotice('已恢复上次提交的报告。');}
  return <div className="science-workspace"><section className="panel science-experiment"><div className="science-experiment-heading"><div><span className="section-label">{lab.topic} · {lab.grade}</span><h2>{lab.title}</h2><p>{lab.description}</p></div><button className="science-button secondary" onClick={()=>{setValues(initialValues(lab));setNotes([]);setAnswer(null);setResult(null);setError('');setNotice('已开始新的观察，已提交的历史报告仍保存在账号中。');}}>重新实验</button></div><div className="science-stage"><div className="science-stage-top"><span>实验观察台</span><span>二维教学模型</span></div><LabVisual id={lab.id} values={values}/></div><div className="science-readouts" aria-live="polite" aria-busy={pending}>{observation?.metrics.map(m=><div key={m.label}><span>{m.label}</span><strong>{m.value}<small>{m.unit}</small></strong></div>)}<p>{pending?'正在计算…':calcError||observation?.summary}</p></div>{calcError&&<button className="science-button secondary" onClick={()=>setCalcRetry(n=>n+1)}>重新计算</button>}<details className="science-model-note"><summary>模型范围与假设</summary><p>{lab.modelNote}</p></details></section><aside className="panel science-controls"><span className="section-label">动手探究</span><h2>调节实验条件</h2><p className="science-goal">{lab.goal}</p>{lab.controls.map(c=><label className="science-control" key={c.key}><span>{c.label}{!c.options&&<output>{values[c.key]} {c.unit}</output>}</span>{c.options?<select aria-label={c.label} value={values[c.key]} onChange={e=>change(c.key,Number(e.target.value))}>{c.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<><input type="range" aria-label={c.label} min={c.min} max={c.max} step={c.step} value={values[c.key]} onChange={e=>change(c.key,Number(e.target.value))}/><div className="science-range-bounds"><span>{c.min} {c.unit}</span><span>{c.max} {c.unit}</span></div></>}</label>)}<button className="science-button" disabled={pending||!!calcError||notes.length>=12} onClick={record}>记录这组观察</button><p className="science-muted">每次最多记录 12 组；至少比较两组不同条件。</p>{saved&&<div className="science-previous"><p>此账号有上次提交的报告</p><button className="science-button secondary" onClick={restore}>恢复上次报告</button></div>}<p role="status" className="science-notice">{notice}</p></aside><section className="panel science-notebook"><div className="science-notebook-heading"><div><span className="section-label">我的实验手记</span><h2>观察与结论</h2></div><span className="science-chip">{notes.length} 组观察</span></div>{!notes.length?<p className="science-empty">先调节参数，再点“记录这组观察”。</p>:<ol className="science-observations">{notes.map((n,i)=><li key={i}><div><strong>{condition(lab,n.values)}</strong><p>{n.metrics.length?n.metrics.map(m=>`${m.label} ${m.value}${m.unit}`).join(' · '):n.summary}</p></div><button className="science-remove" aria-label={`删除第 ${i+1} 组观察`} onClick={()=>{setNotes(ns=>ns.filter((_,index)=>index!==i));setResult(null);}}>删除</button></li>)}</ol>}<fieldset className="science-question"><legend>{lab.question.prompt}</legend>{lab.question.options.map((option,i)=><label key={option} className={answer===i?'chosen':''}><input type="radio" name={`answer-${lab.id}`} checked={answer===i} onChange={()=>{setAnswer(i);setResult(null);}}/>{option}</label>)}</fieldset><div className="science-submit-line">{account?<button className="science-button" disabled={notes.length<2||answer===null||saving} onClick={()=>void submit()}>{saving?'正在保存…':'提交结论并保存报告'}</button>:<Link className="science-button" to="/account">登录后保存实验报告</Link>}<span className="science-muted">首次通过本实验 +10 积分；再次练习保留记录。</span></div>{error&&<p className="science-error" role="alert">{error}</p>}{result&&<div className={`science-result ${result.correct?'passed':'review'}`} role="status"><strong>{result.correct?'结论正确 · 报告已保存':'报告已保存 · 再想一想'}</strong><p>{result.explanation}</p><span>{result.pointsEarned>0?`本次获得 ${result.pointsEarned} 积分。`:'可继续改变条件并重新提交。'}</span></div>}</section></div>;
}

export function SciencePage({subject}:{subject:Subject}) {
  const subjectId=subject.id as ScienceSubject;
  const {account,visit}=useAuth();
  const [params,setParams]=useSearchParams();
  const tab=params.get('tab')==='builder'?'builder':params.get('tab')==='principle'&&subjectId!=='biology'?'principle':'labs';
  const [labs,setLabs]=useState<Lab[]>([]),[error,setError]=useState(''),[retry,setRetry]=useState(0),[state,setState]=useState<ScienceState>({completed:[],reports:[]}),[stateError,setStateError]=useState('');
  const user=useRef(account?.id);user.current=account?.id;
  useEffect(()=>{let active=true;api<{experiments:Lab[]}>('/science/catalog').then(d=>{if(active){setLabs(d.experiments);setError('');}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[retry]);
  useEffect(()=>{if(account)void visit(subjectId);},[account?.id,subjectId]);
  async function loadState() {
    const owner=user.current;if(!owner)return;
    const data=await api<ScienceState>('/science/state');if(user.current===owner){setState(data);setStateError('');}
  }
  useEffect(()=>{setState({completed:[],reports:[]});setStateError('');if(account)void loadState().catch(e=>{if(user.current===account.id)setStateError(e.message);});},[account?.id]);
  const items=labs.filter(l=>l.subjectId===subjectId);
  const selected=items.find(l=>l.id===params.get('lab'))??items[0];
  const completed=items.filter(l=>state.completed.includes(l.id)).length;
  function chooseTab(next:string) {setParams(next==='labs'?{}:{tab:next});}
  return <div className={`science-page accent-${subject.color}`}><Link to="/" className="back-link">返回探索首页</Link><section className="panel science-hero"><div className="science-hero-copy"><span className="icon-tile"><SubjectIcon name={subject.id} size={28}/></span><div><span className="section-label">观察 · 比较 · 发现</span><h1>{subject.name}</h1><p>亲手改变一个条件，让规律在眼前发生。</p></div></div><div className="science-progress"><strong>{account?`${completed} / ${items.length||3}`:'自由探索'}</strong><span>{account?'基础实验已通过':'游客也能操作实验'}</span></div></section><nav className="science-tabs" aria-label={`${names[subjectId]}实验内容`}><button className={tab==='labs'?'active':''} onClick={()=>chooseTab('labs')}>实验课程</button><button className={tab==='builder'?'active':''} onClick={()=>chooseTab('builder')}>自由实验台</button></nav>{stateError&&<p className="science-error" role="alert">学习记录读取失败：{stateError} <button className="science-button secondary" onClick={()=>void loadState().catch(e=>setStateError(e.message))}>重试读取</button></p>}{tab==='builder'?(subjectId==='biology'?<FreeLab key={`${subjectId}-${account?.id??'guest'}`} subject={subjectId}/>:<EngineLab key={`${subjectId}-${account?.id??'guest'}`} subject={subjectId}/>):tab==='principle'?<><p className="science-muted">原理示意与此前保存的方案</p><FreeLab key={`${subjectId}-${account?.id??'guest'}`} subject={subjectId}/></>:<>{error&&<div className="panel science-empty" role="alert">实验目录暂时无法加载：{error} <button className="science-button secondary" onClick={()=>setRetry(n=>n+1)}>重新加载实验</button></div>}{!labs.length&&!error&&<p role="status">正在准备实验台…</p>}<div className="science-lab-list" aria-label="选择基础实验">{items.map(l=><button key={l.id} className={`science-lab-card ${selected?.id===l.id?'selected':''}`} aria-pressed={selected?.id===l.id} onClick={()=>setParams({lab:l.id})}><span className="science-card-topic">{l.topic}<span>{state.completed.includes(l.id)?'已通过':l.duration}</span></span><strong>{l.title}</strong><small>{l.grade} · 站内基础模型</small></button>)}</div>{selected&&<Experiment key={`${subjectId}-${selected.id}-${account?.id??'guest'}`} lab={selected} saved={state.reports.find(r=>r.experimentId===selected.id)} onSaved={loadState}/>}<p className="science-footnote">实验课程提供有步骤的探究；自由实验台可以选择器材、搭建场景并重复观察。</p></>}</div>;
}

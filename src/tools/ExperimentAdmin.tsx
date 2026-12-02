import { useEffect, useState } from 'react';
import { api } from '../auth/api';
export type ExperimentEdit={title?:string;topic?:string;description?:string;goal?:string;modelNote?:string;guide?:string;enabled?:boolean};
type Entry=ExperimentEdit&{key:string;subject:string};
export function ExperimentAdmin({value,onChange,onSave,busy}:{value:Record<string,ExperimentEdit>;onChange:(v:Record<string,ExperimentEdit>)=>void;onSave:()=>void;busy:boolean}){
 const [entries,setEntries]=useState<Entry[]>([]),[key,setKey]=useState(''),[error,setError]=useState('');
 useEffect(()=>{api<Entry[]>('/admin/catalog').then(v=>{setEntries(v);setKey(v[0]?.key??'')}).catch(e=>setError(e.message))},[]);
 const item=entries.find(e=>e.key===key);const edit=value[key]??{};
 function change(field:string,text:string|boolean){onChange({...value,[key]:{...edit,[field]:text}})}
 return <section className="panel tool-panel admin-form"><h2>实验内容与上下架</h2><p>管理已有实验的名称、分类、说明和指导。器材引擎与计算逻辑保留在源码中；新增仿真实验需要实现对应模型。</p>{error&&<p role="alert">{error}</p>}<label>选择管理实验<select value={key} onChange={e=>setKey(e.target.value)}>{entries.map(e=><option key={e.key} value={e.key}>{e.subject==='physics'?'物理':e.subject==='chemistry'?'化学':'生物'} · {e.key.startsWith('basic:')?'基础课程':'器材实验'} · {e.title}</option>)}</select></label>{item&&<><label><input type="checkbox" checked={edit.enabled!==false} onChange={e=>change('enabled',e.target.checked)}/>在实验目录展示</label>{(['title','topic',...(key.startsWith('basic:')?['description','goal','modelNote']:['guide'])] as const).map(field=><label key={field}>{({title:'实验名称',topic:'分类',description:'实验介绍',goal:'探究目标',modelNote:'模型说明',guide:'操作指导（可分行填写）'} as Record<string,string>)[field]}<textarea rows={field==='guide'?8:2} value={String(edit[field as keyof ExperimentEdit]??item[field as keyof Entry]??'')} onChange={e=>change(field,e.target.value)}/></label>)}<button disabled={busy} onClick={onSave}>保存实验配置</button></>}</section>
}

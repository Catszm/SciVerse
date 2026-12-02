import { useEffect, useState } from 'react';
import { api } from '../auth/api';
import { useAuth } from '../auth/AuthProvider';

type Row = {id:number; [key:string]:unknown};
type Details = {userId:number;records:Record<string,Row[]>;achievements:{id:string;title:string}[]};
const labels:Record<string,string>={worksheet_attempts:'课堂练习册',paper_attempts:'英语答题',science_reports:'实验报告',lab_workspaces:'账号实验方案',learning_records:'学习足迹',assistant_messages:'AI 对话',point_entries:'积分流水',user_achievements:'成就',sessions:'登录会话',experiment_completions:'实验完成记录'};
export function UserRecords({id,selected,onAchievements}:{id:number;selected?:string[];onAchievements:(ids:string[])=>void}){
 const {mutate}=useAuth();const [data,setData]=useState<Details|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setError('');try{setData(await api<Details>(`/admin/users/${id}`))}catch(e){setError((e as Error).message)}}
 useEffect(()=>{setData(null);if(id)void load()},[id]);
 async function remove(category:string,recordId:number){if(!window.confirm('确认删除这条记录？此操作会写入管理日志。'))return;setBusy(true);try{await mutate('/admin/user-record',{userId:id,category,id:recordId});await load()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 if(!id)return null;
 const earned=selected??data?.records.user_achievements.map(r=>String(r.achievement_id))??[];
 return <section className="admin-records"><h3>用户数据与登录管理</h3><p>每类显示最近 100 条。记录删除后无法恢复，请先导出。积分流水删除会影响总积分；完成记录、报告和成就分别管理。</p>{error&&<p role="alert">{error}</p>}{data?<><fieldset><legend>配置用户成就（随“保存用户”生效）</legend>{data.achievements.map(a=><label key={a.id}><input type="checkbox" checked={earned.includes(a.id)} onChange={e=>onAchievements(e.target.checked?[...earned,a.id]:earned.filter(v=>v!==a.id))}/>{a.title}</label>)}</fieldset><button type="button" onClick={()=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`user-${id}-records.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>导出当前用户记录</button>{Object.entries(data.records).map(([category,rows])=><details key={category}><summary>{labels[category]??category} · {rows.length} 条</summary>{rows.map(r=><article key={r.id}><pre>{JSON.stringify(r,null,2)}</pre><button disabled={busy} type="button" onClick={()=>void remove(category,r.id)}>{category==='sessions'?'撤销此登录会话':'删除此记录'}</button></article>)}{!rows.length&&<p>暂无记录</p>}</details>)}</>:<p>正在读取用户数据…</p>}</section>
}

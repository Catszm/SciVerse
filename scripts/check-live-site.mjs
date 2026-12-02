import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
const base=process.argv[2]??'http://192.168.31.164:8088';
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const context=await browser.newContext({baseURL:base,viewport:{width:1440,height:1000}});
 const request=context.request;
 assert.equal((await request.get('/api/health')).status(),200);
 const setup=await(await request.get('/api/setup')).json();
 const bank=await(await request.get('/api/worksheets')).json();
 assert.equal(bank.length,14);assert.equal(bank.reduce((n,p)=>n+p.questionCount,0),301);
 const images=new Set();
 for(const item of bank){const r=await request.get(`/api/worksheets/${item.id}`);assert.equal(r.status(),200);const p=await r.json();p.pages.forEach(u=>images.add(u));assert.equal(p.questions.length,item.questionCount);assert(p.questions.every(q=>q.answer===undefined&&q.reference===undefined));}
 for(const path of images){const r=await request.get(path);assert.equal(r.status(),200,path);assert((await r.body()).length>1000,path);}
 const result=await request.post('/api/worksheets/submit',{headers:{Origin:base},data:{paper_id:'reading-1',answers:{'r1-1':3,'r1-2':2,'r1-3':1,'r1-4':2}}});
 assert.equal(result.status(),200);const grade=await result.json();assert.equal(grade.score,4);assert.equal(grade.total,4);assert.equal(grade.savedToAccount,false);
 for(const path of grade.reviewPages??[])assert.equal((await request.get(path)).status(),200);
 assert.equal((await request.get('/api/admin/worksheets')).status(),401);
 const invalid=await request.post('/api/worksheets/submit',{headers:{Origin:base},data:{paper_id:'reading-1',answers:{'r1-1':99}}});assert.equal(invalid.status(),400);
 const blocked=await request.post('/api/worksheets/submit',{headers:{Origin:'https://untrusted.example','Sec-Fetch-Site':'cross-site'},data:{paper_id:'reading-1',answers:{'r1-1':3}}});assert.equal(blocked.status(),403);
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/practice');
 if(!setup.installed){await page.getByRole('heading',{name:'配置你的学习空间'}).waitFor();await page.screenshot({path:'outputs/live-first-install.png',fullPage:true});}else await page.getByRole('heading',{name:'课堂练习册'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({base,installed:setup.installed,sets:bank.length,questions:301,questionImages:images.size,readingScore:'4/4',privateAdmin:'401',invalidAnswer:'400',hostileOrigin:'403',browserErrors:errors.length}));
 await context.close();
}finally{await browser.close()}

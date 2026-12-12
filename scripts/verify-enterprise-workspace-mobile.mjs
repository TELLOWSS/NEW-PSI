// Synthetic component-level Chromium QA. No real account, API or Storage access.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from 'playwright';
const dir=await mkdtemp(join(process.cwd(),'.psi-workspace-qa-'));
let server,browser;
try{
 await writeFile(join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>');
 await writeFile(join(dir,'main.tsx'),`
 import React from 'react';import {createRoot} from 'react-dom/client';import '../styles.css';
 import Receipt from '../components/TenantEquipmentReceiptPanel';import Command from '../components/TenantEquipmentCommandPanel';
 const id=(n:number)=>'e9700000-0000-4000-8000-'+String(n).padStart(12,'0');
 const userId=id(1),tenantId=id(2),siteId=id(3);
 const role=new URLSearchParams(location.search).get('role')||'field';
 const checks:any[]=[];const events:any={};const acks:any={};
 const sha=async(b:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',Uint8Array.from(atob(b),x=>x.charCodeAt(0))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const request=async(o:any)=>{
  if(o.resource==='equipment-command')return {result:{asOf:new Date().toISOString(),sites:[{tenant_id:tenantId,tenant_name:'Synthetic company',site_id:siteId,site_name:'Synthetic HQ',work_role:'hq',submitted:1,returned:2,reviewed:3,unread:1},{tenant_id:tenantId,tenant_name:'Synthetic company',site_id:id(4),site_name:'Synthetic executive',work_role:'executive',submitted:1,returned:0,reviewed:3,unread:0}],notices:[{tenant_id:tenantId,site_id:siteId,check_id:id(5),request_id:id(6),revision:1,received_at:new Date().toISOString()}],unreadTotal:1}};
  if(o.method==='POST'){const p=o.body;if(acks[p.requestId])return {result:acks[p.requestId]};const hash=await sha(p.base64);const now=new Date().toISOString();checks.push({id:p.id,equipment:p.equipment,state:'submitted',revision:1,created_at:now});events[p.id]=[{revision:1,action:'submit',state:'submitted',note:p.note,media:p.media,sha256:hash,received_at:now}];return {result:acks[p.requestId]={id:p.id,requestId:p.requestId,revision:1,state:'submitted',receivedAt:now,sha256:hash}};}
  return {result:o.query?.id?{role,history:events[o.query.id]||[]}:{role,items:checks,summary:{submitted:checks.length,returned:0,reviewed:0}}};
 };
 createRoot(document.getElementById('root')!).render(<main className="mx-auto max-w-3xl p-2">{role==='field'?<Receipt userId={userId} tenantId={tenantId} siteId={siteId} workRole={role} request={request} transferOriginal={async()=>{throw Error('unexpected transfer')}} onAccessLost={()=>{throw Error('unexpected denial')}} registerExitGuard={()=>()=>{}}/>:<Command audience={role==='hq'?'hq':'executive'} request={request} onAccessLost={()=>{throw Error('unexpected denial')}} onOpenSite={()=>{}}/>}</main>);
 `);
 server=await createServer({configFile:false,plugins:[react()],server:{host:'127.0.0.1',port:0,strictPort:true}});await server.listen();
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/'+basename(dir)+'/index.html';
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:320,height:800}}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'?role=field');
 const button=(name)=>page.getByRole('button',{name,exact:true});
 await page.getByLabel('장비명·식별번호').fill('Synthetic crane');
 await page.getByLabel('사용전 점검 내용').fill('Synthetic inspection');
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=32;c.height=32;c.getContext('2d').fillRect(0,0,32,32);return c.toDataURL('image/png').split(',')[1];});
 await page.getByLabel('사진 선택',{exact:true}).setInputFiles({name:'original.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await page.getByRole('img',{name:'선택한 원본 점검 사진 미리보기'}).waitFor();
 await page.getByLabel('사진 촬영',{exact:true}).setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from('not a photo')});
 await page.getByRole('alert').waitFor();assert.match(await page.locator('body').innerText(),/original.png/);
 await button('보관함 0').click();await button('사진 등록').click();assert.equal(await page.getByLabel('장비명·식별번호').inputValue(),'Synthetic crane');
 await page.getByLabel('별도 복구 암호 (12자 이상)',{exact:true}).fill('synthetic-qa-passphrase');await page.getByLabel('복구 암호 확인',{exact:true}).fill('synthetic-qa-passphrase');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'field overflow '+width);}
 await context.setOffline(true);await page.getByText('오프라인 · 기기 보관만 가능',{exact:true}).waitFor();
 await button('점검 원본 보관 및 전송').click();await page.getByText('기기 보관 · 서버 미확인',{exact:true}).waitFor();assert.match(await page.locator('body').innerText(),/1 \/ 20건/);
 assert.equal(await page.getByText(/서버 접수 확인 · 서버 접수/).count(),0);
 await button('보관 후 다음 등록').click();await context.setOffline(false);
 await page.getByLabel('보관할 때 사용한 복구 암호 (12자 이상)',{exact:true}).fill('synthetic-qa-passphrase');
 await button('대기 건 순차 전송').click();await page.getByText(/서버 접수 확인 · 서버 접수/).waitFor();
 await page.getByText(/미접수 또는 접수 확인 대기 0 \/ 20건/).waitFor();
 await button('내 기록').click();await page.getByText(/내 점검기록 및 보완 요청 · 1건/).click();await page.getByRole('button',{name:/Synthetic crane/}).waitFor();
 await page.goto(base+'?role=hq');await page.getByText('Synthetic HQ',{exact:true}).first().waitFor();assert.equal(await page.getByText('Synthetic executive',{exact:true}).count(),0);await page.getByRole('button',{name:'알림 확인',exact:true}).waitFor();
 await page.goto(base+'?role=executive');await page.getByText('Synthetic executive',{exact:true}).waitFor();assert.equal(await page.getByText('Synthetic HQ',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'알림 확인',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'현장 검토 업무함',exact:true}).count(),0);await page.getByText('75%',{exact:true}).waitFor();
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'executive overflow '+width);}
 assert.deepEqual(errors,[]);console.log('PASS synthetic mobile entry, original preview, draft retention, offline queue and verified replay, isolated HQ/executive rendering and viewport checks');
 await context.close();
}finally{await browser?.close();await server?.close();await rm(dir,{recursive:true,force:true});}

// Separate browser context and synthetic API; also exercise comprehension workflow.
await import('./verify-enterprise-quiz-browser.mjs');

await import('./verify-enterprise-assessment-browser.mjs');

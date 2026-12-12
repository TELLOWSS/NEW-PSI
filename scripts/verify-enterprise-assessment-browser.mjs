// Full isolated candidate UI. Real browser+IndexedDB+WebCrypto, synthetic HTTP adapter only.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from 'playwright';
const dir=await mkdtemp(join(process.cwd(),'.psi-assessment-qa-'));let server,browser;
try{
 await writeFile(join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>');
 await writeFile(join(dir,'main.tsx'),`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import '../styles.css';
 import Entry from '../components/WorkerAssessmentAccessPanel';import Panel from '../components/WorkerAssessmentPilotPanel';import {workerAssessmentCopy} from '../utils/workerAssessmentCopy';
 const id=(n:number)=>'e9850000-0000-4000-8000-'+String(n).padStart(12,'0');
 const language=new URLSearchParams(location.search).get('lang')||'ko',copy=workerAssessmentCopy(language)!;
 const pin={candidateId:id(2),languageReceiptId:id(3),snapshotHash:'a'.repeat(64),sourceHash:'b'.repeat(64),rubricHash:'c'.repeat(64),language,localizationId:language==='ko'?null:id(5),localizedHash:language==='ko'?null:'d'.repeat(64),translationId:language==='ko'?null:id(6),translationHash:language==='ko'?null:'e'.repeat(64)};
 const at=(n:number)=>new Date(Date.now()+n).toISOString(),grantId=id(4);
 const proof=()=>({state:'design_only',assessmentEnabled:false,grantId,pin,opportunities:[{code:'FALL_01',choiceCount:2},{code:'FALL_02',choiceCount:2}],checkedAt:at(-1000),startsAt:at(-10000),endsAt:at(300000)});
 const material={task:'Synthetic work',zone:'Synthetic zone',scenario:'Synthetic scenario',opportunities:[{code:'FALL_01',prompt:'Synthetic question one?',choices:['Option A','Option B']},{code:'FALL_02',prompt:'Synthetic question two?',choices:['Option C','Option D']}]};
 let original:any=null;(window as any).calls=[];(window as any).copy=copy;
 const request=async(o:any)=>{
  if(o.resource!=='scenario-assessment-pilot'||o.method!=='POST'||o.query||o.signal.aborted)throw Error('invalid request');
  const b=o.body;(window as any).calls.push(b.action);
  if(b.action==='discover')return {result:{state:'available',assessmentEnabled:false,accessId:b.accessId,grantId,candidateId:pin.candidateId,language,checkedAt:at(0),receiptUntil:at(300000),canWrite:new URLSearchParams(location.search).get('entry')!=='receipt'}};
  if(b.action==='material')return {result:{...proof(),material}};
  if(b.action==='proof')return {result:proof()};
  const receipt={state:'not_confirmed',requestId:b.requestId,grantId:b.grantId,recordedAt:null,checkedAt:at(0),verification:'self_exact_historical',assessmentEnabled:false};
  if(b.action==='receipt')return {result:original&&original.requestId===b.requestId?{...receipt,...original,state:'received'}:receipt};
  if(b.action==='write'){original={requestId:b.requestId,grantId:b.grantId,responseHash:'f'.repeat(64),recordedAt:at(0),assessmentEnabled:false};return {result:{state:'recorded',...original}};}
  throw Error('unexpected request');
 };
 let session=1;
 function App(){const [epoch,setEpoch]=useState(1);return <main className="p-2"><button onClick={()=>{session++;setEpoch(session)}}>Switch account</button>{new URLSearchParams(location.search).has('entry')?<Entry userId={id(epoch===1?1:9)} accessId={id(10)} language={language} sessionEpoch={epoch} isCurrent={()=>session===epoch} request={request}/>:<Panel userId={id(epoch===1?1:9)} candidateId={id(2)} grantId={grantId} language={language} sessionEpoch={epoch} isCurrent={()=>session===epoch} request={request}/>}</main>;}
 createRoot(document.getElementById('root')!).render(<App/>);
 `);
 server=await createServer({configFile:false,plugins:[react()],server:{host:'127.0.0.1',port:0,strictPort:true}});await server.listen();
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+basename(dir)+'/index.html';
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:320,height:850}}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(url);const c=await page.evaluate(()=>window.copy);const btn=name=>page.getByRole('button',{name,exact:true});
 await btn(c.load).waitFor();assert.deepEqual(await page.evaluate(()=>window.calls),[]);
 await btn(c.load).click();await page.getByText('Synthetic question one?',{exact:true}).waitFor();
 assert.equal(await page.getByText('Synthetic question two?',{exact:true}).count(),0);
 assert.equal(await btn(c.next).isEnabled(),false);await btn('Option A').click();await btn(c.next).click();
 await btn(c.decline).click();
 await page.getByLabel(c.pass,{exact:true}).fill('synthetic-recovery-password');await page.getByLabel(c.confirm,{exact:true}).fill('synthetic-recovery-password');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width);}
 await context.setOffline(true);await btn(c.save).click();await page.getByTestId('assessment-pending-slot').waitFor();assert.deepEqual(await page.evaluate(()=>window.calls),['material']);
 assert.equal(await page.getByText(c.success,{exact:true}).count(),0);assert.equal(await btn(c.retry).isEnabled(),false);
 await context.setOffline(false);await page.reload();await page.getByTestId('assessment-pending-slot').waitFor();
 assert.deepEqual(await page.evaluate(()=>window.calls),[]);
 await page.getByLabel(c.pass,{exact:true}).fill('synthetic-recovery-password');await btn(c.receipt).click();await page.getByTestId('assessment-transfer-status').waitFor();assert.equal(await page.getByTestId('assessment-transfer-status').innerText(),c.uncertain);
 assert.deepEqual(await page.evaluate(()=>window.calls),['receipt']);
 await page.getByLabel(c.pass,{exact:true}).fill('synthetic-recovery-password');await btn(c.retry).click();await page.getByText(c.success,{exact:true}).waitFor();assert.deepEqual(await page.evaluate(()=>window.calls),['receipt','receipt','proof','write','receipt']);
 await page.getByTestId('assessment-pending-slot').waitFor({state:'detached'});await btn('Switch account').click();await btn(c.load).waitFor();assert.equal(await page.getByText(c.success,{exact:true}).count(),0);
 await context.close();
 for(const lang of ['vi','zh','th','km','uz','id','mn','ru','my','kk','bn']){
  const ctx=await browser.newContext({viewport:{width:320,height:850}}),p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(url+'?lang='+lang);
  const copy=await p.evaluate(()=>window.copy);await p.getByRole('button',{name:copy.load,exact:true}).click();await p.getByText('Synthetic question one?',{exact:true}).waitFor();
  assert.equal(await p.getByTestId('assessment-pilot-panel').getAttribute('lang'),lang);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+lang);await ctx.close();
 }
 const entryContext=await browser.newContext({viewport:{width:320,height:850}}),entryPage=await entryContext.newPage();entryPage.on('pageerror',e=>errors.push(e.message));
 await entryPage.goto(url+'?entry=write');await entryPage.getByTestId('assessment-access-panel').waitFor();const entryCopy=await entryPage.evaluate(()=>window.copy);
 assert.deepEqual(await entryPage.evaluate(()=>window.calls),[]);assert.equal(await entryPage.getByTestId('assessment-pilot-panel').count(),0);
 await entryPage.getByRole('button',{name:entryCopy.load,exact:true}).click();await entryPage.getByTestId('assessment-pilot-panel').waitFor();assert.deepEqual(await entryPage.evaluate(()=>window.calls),['discover']);
 await entryPage.getByTestId('assessment-pilot-panel').getByRole('button',{name:entryCopy.load,exact:true}).click();await entryPage.getByText('Synthetic question one?',{exact:true}).waitFor();assert.deepEqual(await entryPage.evaluate(()=>window.calls),['discover','material']);
 await entryPage.getByRole('button',{name:'Switch account',exact:true}).click();await entryPage.getByTestId('assessment-pilot-panel').waitFor({state:'detached'});
 await entryPage.goto(url+'?entry=receipt');await entryPage.getByRole('button',{name:entryCopy.load,exact:true}).click();await entryPage.getByTestId('assessment-pilot-panel').waitFor();await entryPage.getByText(entryCopy.unavailable,{exact:true}).waitFor();
 assert.equal(await entryPage.getByTestId('assessment-pilot-panel').getByRole('button',{name:entryCopy.load,exact:true}).count(),0);assert.equal(await entryPage.getByRole('button',{name:entryCopy.retry,exact:true}).count(),0);assert.deepEqual(await entryPage.evaluate(()=>window.calls),['discover']);await entryContext.close();
 console.log('PASS assessment access entry: explicit discovery before panel, receipt-only no material or write, account switch invalidation');
 assert.deepEqual(errors,[]);console.log('PASS assessment full panel: explicit material load, one-question draft, offline encrypted save, reload receipt-first retry, receipt-only and scope invalidation, 12 languages and responsive viewport');
}finally{await browser?.close();await server?.close();await rm(dir,{recursive:true,force:true});}

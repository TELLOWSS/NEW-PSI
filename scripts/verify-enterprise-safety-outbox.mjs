import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {chromium} from 'playwright';
const source=await readFile('utils/enterpriseSafetyOutbox.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const modules=new Map([['/outbox.js',js],['/enterpriseSafetyOutbox',js]]);
for(const name of ['workerAssessmentOutbox','workerEducationUi']){
 const src=await readFile('utils/'+name+'.ts','utf8');
 modules.set('/'+name,ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
}
const server=createServer((req,res)=>{if(modules.has(req.url)){res.setHeader('Content-Type','text/javascript');res.end(modules.get(req.url));}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Synthetic safety outbox QA</title>');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true});const context=await browser.newContext();
 const page=await context.newPage();await page.goto(url);
 const first=await page.evaluate(async()=>{
  const m=await import('/outbox.js');
  const id=n=>'e9600000-0000-4000-8000-'+String(n).padStart(12,'0');
  const scope={kind:'risk-action',userId:id(1),tenantId:id(2),siteId:id(3),releaseId:id(4),role:'field'};
  const key=await m.safetyScopeKey(scope);
  const payload={responseId:id(5),requestId:id(6),expected:0,action:'report',note:'Synthetic control evidence',evidence:{body:{beforeBase64:'synthetic-before',afterBase64:'synthetic-after'},beforeHash:'a'.repeat(64),afterHash:'b'.repeat(64)}};
  const envelope=await m.sealSafetyRequest(key,payload,'synthetic-test-passphrase');await m.addSafetyOutbox(envelope);
  return {key,slotId:envelope.slotId,payload,scope};
 });
 await page.close();const second=await context.newPage();await second.goto(url);
 await second.evaluate(async()=>{await import('/outbox.js');});await context.setOffline(true);
 const recovered=await second.evaluate(async(first)=>{
  const m=await import('/outbox.js');const e=await m.readSafetyOutbox(first.key);
  const other=await m.safetyScopeKey({...first.scope,role:'hq'});
  let wrong=false,duplicate=false,stale=false;
  try{await m.openSafetyRequest(first.key,e,'synthetic-wrong-passphrase');}catch{wrong=true;}
  const decoded=await m.openSafetyRequest(first.key,e,'synthetic-test-passphrase');
  const next=await m.sealSafetyRequest(first.key,{...decoded,requestId:crypto.randomUUID()},'synthetic-test-passphrase');
  try{await m.addSafetyOutbox(next);}catch{duplicate=true;}
  try{await m.acknowledgeSafetyOutbox(first.key,crypto.randomUUID());}catch{stale=true;}
  return {wrong,duplicate,stale,decoded,isolated:(await m.readSafetyOutbox(other))===null,preserved:(await m.readSafetyOutbox(first.key)).slotId===first.slotId};
 },first);
 assert.deepEqual(recovered,{wrong:true,duplicate:true,stale:true,decoded:first.payload,isolated:true,preserved:true});
 await context.setOffline(false);
 const cleared=await second.evaluate(async(first)=>{const m=await import('/outbox.js');await m.acknowledgeSafetyOutbox(first.key,first.slotId);return (await m.readSafetyOutbox(first.key))===null;},first);
 assert.equal(cleared,true);
 // Real browser IndexedDB and WebCrypto; no assessment endpoint or server calls.
 await second.evaluate(async()=>{await import('/workerAssessmentOutbox');});
 await context.setOffline(true);
 const saved=await second.evaluate(async()=>{
  const m=await import('/workerAssessmentOutbox');
  const id=n=>'e9820000-0000-4000-8000-'+String(n).padStart(12,'0');
  const s={userId:id(1),candidateId:id(2)},now=Date.now(),at=n=>new Date(now+n).toISOString();
  const pin={candidateId:s.candidateId,languageReceiptId:id(3),snapshotHash:'a'.repeat(64),sourceHash:'b'.repeat(64),rubricHash:'c'.repeat(64),language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null};
  const p={grantId:id(4),requestId:id(5),pin,decisions:[{code:'HAZARD_1',state:'selected',index:0}]};
  const proof={state:'design_only',assessmentEnabled:false,grantId:p.grantId,pin,opportunities:[{code:'HAZARD_1',choiceCount:2}],checkedAt:at(-1000),startsAt:at(-10000),endsAt:at(300000)};
  const slot=await m.saveAssessmentPending(s,p,proof,'synthetic-recovery-password',now);
  let duplicate=false;try{await m.saveAssessmentPending(s,{...p,grantId:id(6),requestId:id(7)},{...proof,grantId:id(6)},'synthetic-recovery-password',now);}catch{duplicate=true;}
  return {s,p,slot,duplicate};
 });
 assert.equal(saved.duplicate,true);assert.deepEqual(saved.slot.payload,saved.p);
 // A real reload after connectivity returns, then recover while offline.
 await context.setOffline(false);await second.reload();
 await second.evaluate(async()=>{await import('/workerAssessmentOutbox');});await context.setOffline(true);
 const checked=await second.evaluate(async(saved)=>{
  const m=await import('/workerAssessmentOutbox'),o=await import('/enterpriseSafetyOutbox');
  const {s,p,slot}=saved,pass='synthetic-recovery-password';
  const key=await o.safetyScopeKey({kind:'worker-assessment-response',role:'worker',...s}),e=await o.readSafetyOutbox(key);
  const ack={state:'recorded',requestId:p.requestId,grantId:p.grantId,responseHash:'f'.repeat(64),recordedAt:new Date(Date.now()-1000).toISOString(),assessmentEnabled:false};
  const receipt={...ack,state:'received',checkedAt:new Date().toISOString(),verification:'self_exact_historical'};
  const recovered=await m.restoreAssessmentPending(s,pass);
  let wrong=false,denied=0;try{await m.restoreAssessmentPending(s,'synthetic-wrong-password');}catch{wrong=true;}
  for(const [sid,payload,r] of [[slot.slotId,p,ack],[slot.slotId,p,{...receipt,state:'not_confirmed',recordedAt:null}],[slot.slotId,p,{...receipt,responseHash:'0'.repeat(64)}],[crypto.randomUUID(),p,receipt],[slot.slotId,{...p,decisions:[{code:'HAZARD_1',state:'declined'}]},receipt]]){
   try{await m.clearConfirmedAssessment(s,sid,payload,r,pass,ack);}catch{denied++;}
  }
  return {recovered,wrong,denied,encrypted:!JSON.stringify(e).includes(p.requestId)&&!JSON.stringify(e).includes('HAZARD_1'),preserved:(await o.readSafetyOutbox(key)).slotId===slot.slotId,isolated:(await m.restoreAssessmentPending({...s,userId:crypto.randomUUID()},pass))===null};
 },saved);
 assert.deepEqual(checked,{recovered:saved.slot,wrong:true,denied:5,encrypted:true,preserved:true,isolated:true});
 await context.setOffline(false);
 const removed=await second.evaluate(async({s,p,slot})=>{
  const m=await import('/workerAssessmentOutbox'),pass='synthetic-recovery-password';
  const receipt={state:'received',requestId:p.requestId,grantId:p.grantId,responseHash:'f'.repeat(64),recordedAt:new Date(Date.now()-1000).toISOString(),checkedAt:new Date().toISOString(),verification:'self_exact_historical',assessmentEnabled:false};
  await m.clearConfirmedAssessment(s,slot.slotId,p,receipt,pass);return (await m.restoreAssessmentPending(s,pass))===null;
 },saved);
 assert.equal(removed,true);await context.close();
 console.log('PASS assessment outbox: offline encrypted save and reload, one candidate slot across grants, exact receipt only cleanup, scope isolation');
 console.log('PASS safety outbox encrypted reload recovery, offline read, scope isolation, duplicate and stale slot rejection');
}finally{await browser?.close();await new Promise(r=>server.close(r));}

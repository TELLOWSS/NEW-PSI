import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {chromium} from 'playwright';
const source=await readFile('utils/enterpriseSafetyOutbox.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const server=createServer((req,res)=>{if(req.url==='/outbox.js'){res.setHeader('Content-Type','text/javascript');res.end(js);}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Synthetic safety outbox QA</title>');}});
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
 assert.equal(cleared,true);await context.close();
 console.log('PASS safety outbox encrypted reload recovery, offline read, scope isolation, duplicate and stale slot rejection');
}finally{await browser?.close();await new Promise(r=>server.close(r));}

import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {chromium} from 'playwright';
const source=await readFile('utils/enterpriseEquipmentOutbox.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const server=createServer((req,res)=>{if(req.url==='/outbox.js'){res.setHeader('Content-Type','text/javascript');res.end(js);}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Synthetic equipment outbox QA</title>');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true});const context=await browser.newContext();
 const page=await context.newPage();await page.goto(url);
 const first=await page.evaluate(async()=>{
  const m=await import('/outbox.js');
  const id=n=>'e9600000-0000-4000-8000-'+String(n).padStart(12,'0');
  const key=await m.equipmentQueueScopeKey({userId:id(1),tenantId:id(2),siteId:id(3),role:'field'});
  const payload={id:id(4),requestId:id(5),expected:0,action:'submit',equipment:'Synthetic pump',note:'Synthetic photo',media:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKp0AAAAASUVORK5CYII='};
  const e=await m.sealEquipmentRequest(key,payload,'synthetic-test-passphrase');
  // Seed the actual v1 database layout before using the v2 repository.
  await new Promise((resolve,reject)=>{
   const request=indexedDB.open('psi-enterprise-equipment-outbox-v1',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('pending',{keyPath:'scopeKey'});
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{const db=request.result,tx=db.transaction('pending','readwrite');tx.objectStore('pending').add(e);tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};};
  });
  return {key,slotId:e.slotId,payload};
 });
 await page.close();const next=await context.newPage();await next.goto(url);
 const recovered=await next.evaluate(async(first)=>{
  const m=await import('/outbox.js'),e=await m.readEquipmentOutbox(first.key);
  let denied=false,overwrite=false,mismatch=false;
  try{await m.openEquipmentRequest(first.key,e,'synthetic-wrong-password');}catch{denied=true;}
  const decoded=await m.openEquipmentRequest(first.key,e,'synthetic-test-passphrase');
  try{await m.addEquipmentOutbox(e);}catch{overwrite=true;}
  const second=await m.sealEquipmentRequest(first.key,{...decoded,id:crypto.randomUUID(),requestId:crypto.randomUUID()},'synthetic-test-passphrase');await m.addEquipmentOutbox(second);
  try{await m.acknowledgeEquipmentOutbox(first.key,crypto.randomUUID());}catch{mismatch=true;}
  const preserved=(await m.readEquipmentOutbox(first.key)).slotId===first.slotId;
  await m.acknowledgeEquipmentOutbox(first.key,first.slotId);
  const nextHead=await m.getEquipmentOutboxState(first.key);const fifo=nextHead.count===1&&nextHead.head.slotId===second.slotId;
  await m.acknowledgeEquipmentOutbox(first.key,second.slotId);
  return {denied,overwrite,mismatch,preserved,decoded,fifo,cleared:(await m.readEquipmentOutbox(first.key))===null};
 },first);
 assert.deepEqual(recovered.decoded,first.payload);
 for(const flag of ['denied','overwrite','mismatch','preserved','fifo','cleared'])assert.equal(recovered[flag],true,flag);
 console.log('PASS encrypted IndexedDB v1 migration, close/reopen, wrong passphrase, no overwrite, FIFO and exact-slot ACK removal');
 await context.close();
}finally{await browser?.close();await new Promise(r=>server.close(r));}

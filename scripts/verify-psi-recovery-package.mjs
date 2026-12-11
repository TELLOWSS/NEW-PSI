// Read-only offline recovery evidence verifier. Never connects to a provider or restores data.
import {createHash,timingSafeEqual} from 'node:crypto';
import {open,lstat,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join,isAbsolute,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const valid=(v,msg)=>{if(!v)throw new Error(msg);};
const equal=(a,b)=>sha.test(a)&&sha.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const hash=v=>createHash('sha256').update(v).digest('hex');
const strict=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v));
const maxRows=100000,maxJson=100*1024*1024;
async function safeFile(root,path){
 valid(typeof path==='string'&&!isAbsolute(path)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!/[\\:\x00-\x1f]/.test(p)),'Invalid relative path');
 let cursor=root;
 for(const p of path.split('/')){cursor=join(cursor,p);const s=await lstat(cursor);valid(!s.isSymbolicLink(),'Symlink not allowed');}
 valid(!relative(root,await realpath(cursor)).startsWith('..'),'Path outside package');
 const handle=await open(cursor,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
 try{valid((await handle.stat()).isFile(),'Regular file required');return handle;}catch(e){await handle.close();throw e;}
}
async function checkedFile(root,path,expectedBytes,expectedHash,readJson=false){
 const f=await safeFile(root,path);
 try{
  const before=await f.stat();
  valid(before.size===expectedBytes&&(!readJson||before.size<=maxJson),'File size mismatch: '+path);
  const h=createHash('sha256');let total=0;const chunks=[];
  for await(const chunk of f.createReadStream({autoClose:false})){total+=chunk.length;valid(total<=expectedBytes,'File grew during verification');h.update(chunk);if(readJson)chunks.push(chunk);}
  const after=await f.stat();
  valid(total===expectedBytes&&before.size===after.size&&before.mtimeMs===after.mtimeMs&&before.ctimeMs===after.ctimeMs&&equal(h.digest('hex'),expectedHash),'File digest mismatch: '+path);
  return readJson?JSON.parse(Buffer.concat(chunks).toString('utf8')):null;
 }finally{await f.close();}
}
async function pinnedJson(root,path,digest){
 valid(typeof digest==='string'&&sha.test(digest),'Independent SHA-256 required');
 const f=await safeFile(root,path);let n;try{n=(await f.stat()).size;}finally{await f.close();}
 valid(n<=maxJson,'JSON too large');
 return checkedFile(root,path,n,digest,true);
}
export function validateInventory(data,tenant){
 valid(strict(data,['version','tenantId','capturedAt','checks','events'])&&data.version===1&&uuid.test(tenant)&&data.tenantId===tenant&&iso(data.capturedAt)&&Array.isArray(data.checks)&&Array.isArray(data.events)&&data.checks.length<=maxRows&&data.events.length<=maxRows,'Invalid inventory');
 const checks=new Map(),events=new Map(),paths=new Set(),requests=new Set();
 for(const c of data.checks){
  valid(strict(c,['siteId','checkId','state','revision','recordHash'])&&uuid.test(c.siteId)&&uuid.test(c.checkId)&&['submitted','returned','reviewed'].includes(c.state)&&int(c.revision,1,2147483647)&&sha.test(c.recordHash),'Invalid check');
  const k=c.siteId+'/'+c.checkId;valid(!checks.has(k),'Duplicate check');checks.set(k,c);
 }
 for(const e of data.events){
  valid(strict(e,['siteId','checkId','requestId','revision','action','state','media','sha256','bytes','storagePath','recordHash'])&&uuid.test(e.siteId)&&uuid.test(e.checkId)&&uuid.test(e.requestId)&&int(e.revision,1,2147483647)&&['submit','resubmit','return','review'].includes(e.action)&&sha.test(e.recordHash),'Invalid event');
  const k=e.siteId+'/'+e.checkId,req=e.siteId+'/'+e.requestId;
  valid(checks.has(k)&&!requests.has(req),'Orphan or duplicate request');requests.add(req);
  const expected={submit:'submitted',resubmit:'submitted',return:'returned',review:'reviewed'}[e.action];valid(e.state===expected,'Invalid event state');
  if(e.action==='submit'||e.action==='resubmit'){
   valid(['image/jpeg','image/png'].includes(e.media)&&sha.test(e.sha256)&&int(e.bytes,8,20971520),'Invalid original metadata');
   if(e.storagePath!==null){
    const p=typeof e.storagePath==='string'?e.storagePath.split('/'):[];
    valid(e.bytes>2097152&&p.length===5&&p[0]===tenant&&p[1]===e.siteId&&uuid.test(p[2])&&p[3]===e.requestId&&p[4]==='original'&&!paths.has(e.storagePath),'Invalid or duplicate storage path');paths.add(e.storagePath);
   }else valid(e.bytes<=2097152,'Invalid inline size');
  }else valid(e.media===null&&e.sha256===null&&e.bytes===null&&e.storagePath===null,'Unexpected original');
  const list=events.get(k)||[];list.push(e);events.set(k,list);
 }
 for(const [k,c] of checks){const list=(events.get(k)||[]).sort((a,b)=>a.revision-b.revision);
  valid(list.length===c.revision&&list[0]?.action==='submit'&&list.every((e,i)=>e.revision===i+1&&(i===0||(list[i-1].state==='submitted'?['return','review'].includes(e.action):list[i-1].state==='returned'?e.action==='resubmit':false)))&&list.at(-1)?.state===c.state,'Revision history mismatch');
 }
 const canonical={tenantId:tenant,checks:[...checks.values()].sort((a,b)=>(a.siteId+'/'+a.checkId).localeCompare(b.siteId+'/'+b.checkId)).map(c=>[c.siteId,c.checkId,c.state,c.revision,c.recordHash]),events:[...events.values()].flat().sort((a,b)=>(a.siteId+'/'+a.checkId).localeCompare(b.siteId+'/'+b.checkId)||a.revision-b.revision).map(e=>[e.siteId,e.checkId,e.requestId,e.revision,e.action,e.state,e.media,e.sha256,e.bytes,e.storagePath,e.recordHash])};
 return {fingerprint:hash(JSON.stringify(canonical)),checks:checks.size,events:data.events.length,objects:data.events.filter(e=>e.storagePath!==null),inline:data.events.filter(e=>e.sha256!==null&&e.storagePath===null).length};
}
export async function verifyPackage(directory,manifestHash){
 const root=await realpath(directory);valid((await lstat(directory)).isDirectory()&&!(await lstat(directory)).isSymbolicLink(),'Package root must be a directory');
 const m=await pinnedJson(root,'manifest.json',manifestHash);
 valid(strict(m,['version','tenantId','capturedAt','database','inventory'])&&m.version===1&&uuid.test(m.tenantId)&&iso(m.capturedAt),'Invalid manifest');
 for(const x of [m.database,m.inventory])valid(strict(x,['path','bytes','sha256'])&&int(x.bytes,1,Number.MAX_SAFE_INTEGER)&&sha.test(x.sha256),'Invalid manifest file');
 valid(m.database.path==='database.dump'&&m.inventory.path==='inventory.json','Unexpected package paths');
 await checkedFile(root,m.database.path,m.database.bytes,m.database.sha256);
 const inventory=await checkedFile(root,m.inventory.path,m.inventory.bytes,m.inventory.sha256,true);
 valid(inventory.capturedAt===m.capturedAt,'Snapshot time mismatch');
 const state=validateInventory(inventory,m.tenantId);
 for(const e of state.objects)await checkedFile(root,'objects/'+e.storagePath,e.bytes,e.sha256);
 return {status:'package_bytes_verified',tenantId:m.tenantId,manifestSha256:manifestHash,capturedAt:m.capturedAt,fingerprint:state.fingerprint,checks:state.checks,events:state.events,storageOriginals:state.objects.length,inlineOriginals:state.inline,databaseRestoreVerified:false};
}
export async function compareRestoredPackages(sourceDir,sourceHash,restoredDir,restoredHash){
 const source=await verifyPackage(sourceDir,sourceHash),restored=await verifyPackage(restoredDir,restoredHash);
 valid(source.tenantId===restored.tenantId&&equal(source.fingerprint,restored.fingerprint),'Restored inventory does not match source');
 return {status:'package_and_equipment_inventory_match',tenantId:source.tenantId,sourceManifestSha256:sourceHash,restoredManifestSha256:restoredHash,fingerprint:source.fingerprint,checks:source.checks,events:source.events,storageOriginals:source.storageOriginals,inlineOriginals:source.inline,databaseRestoreVerified:false};
}
const safetyTables=["education_quiz_events","education_quiz_receipt_audits","education_quiz_localization_events","education_quiz_localizations","education_quiz_responses","education_quiz_sets","education_releases","education_translation_candidates","education_translation_events","participation_action_events","participation_action_originals","participation_releases","participation_responses","participation_targets","safety_scenario_events","safety_scenario_sets","safety_scenario_receipt_audits","safety_scenario_reviewer_qualifications","safety_scenario_reviewer_events","safety_scenario_recheck_holds","safety_scenario_qualification_audits","safety_scenario_localizations","safety_scenario_localization_events","safety_scenario_language_qualifications","safety_scenario_language_events","safety_scenario_localization_receipt_audits","safety_scenario_localization_recheck_holds","safety_scenario_deployment_candidates","safety_scenario_deployment_events","safety_scenario_deployment_recheck_holds","safety_work_events","safety_work_records","training_drafts","worker_accounts","workers","worker_account_events","education_release_events","safety_scenario_worker_links","safety_scenario_worker_language_receipts"];
const safetyTablesV20=[...safetyTables,'safety_scenario_assessment_requests','safety_scenario_assessment_decisions'];
const safetyTablesV21=[...safetyTablesV20,'safety_scenario_assessment_responses'];
const safetyTablesV22=[...safetyTablesV21,'safety_scenario_assessment_authority_witnesses'];
export function validateSafetyInventory(data,expectedVersion=19){
 valid([19,20,21,22].includes(expectedVersion),'Unsupported expected safety inventory version');
 const names=expectedVersion===22?safetyTablesV22:expectedVersion===21?safetyTablesV21:expectedVersion===20?safetyTablesV20:safetyTables;
 valid(strict(data,['version','tenantId','capturedAt','tables'])&&data.version===expectedVersion&&uuid.test(data.tenantId)&&iso(data.capturedAt)&&Array.isArray(data.tables)&&data.tables.length===names.length,'Invalid supplemental safety inventory');
 const byName=new Map();
 for(const t of data.tables){valid(strict(t,['name','count','digest'])&&names.includes(t.name)&&!byName.has(t.name)&&int(t.count,0,maxRows)&&sha.test(t.digest),'Invalid safety inventory table');byName.set(t.name,t);}
 valid(names.every(n=>byName.has(n)),'Incomplete safety inventory');
 const canonical=names.map(n=>[n,byName.get(n).count,byName.get(n).digest]);
 return {tenantId:data.tenantId,fingerprint:hash(JSON.stringify([data.tenantId,canonical])),tables:canonical.map(([name,count])=>({name,count}))};
}
async function loadSafetyInventory(directory,pinnedHash,expectedVersion){
 const root=await realpath(directory),s=await lstat(directory);valid(s.isDirectory()&&!s.isSymbolicLink(),'Inventory root must be a directory');
 return validateSafetyInventory(await pinnedJson(root,'safety-inventory.json',pinnedHash),expectedVersion);
}
export async function compareSafetyInventories(sourceDir,sourceHash,restoredDir,restoredHash,expectedVersion=19){
 const a=await loadSafetyInventory(sourceDir,sourceHash,expectedVersion),b=await loadSafetyInventory(restoredDir,restoredHash,expectedVersion);
 valid(a.tenantId===b.tenantId&&equal(a.fingerprint,b.fingerprint),'Restored supplemental safety inventory mismatch');
 return {status:'supplemental_safety_inventory_match',tenantId:a.tenantId,fingerprint:a.fingerprint,tables:a.tables,sourceInventorySha256:sourceHash,restoredInventorySha256:restoredHash,databaseRestoreVerified:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const [mode,...args]=process.argv.slice(2);valid((mode==='verify'&&args.length===2)||(['compare','compare-safety','compare-safety-v20','compare-safety-v21','compare-safety-v22'].includes(mode)&&args.length===4),'Usage: verify <dir> <pinned-manifest-sha256> | compare <source-dir> <source-sha256> <restored-dir> <restored-sha256> | compare-safety[-v20|-v21|-v22] <source-dir> <source-inventory-sha256> <restored-dir> <restored-inventory-sha256>');
  console.log(JSON.stringify(await(mode==='verify'?verifyPackage(...args):['compare-safety','compare-safety-v20','compare-safety-v21','compare-safety-v22'].includes(mode)?compareSafetyInventories(...args,mode==='compare-safety-v22'?22:mode==='compare-safety-v21'?21:mode==='compare-safety-v20'?20:19):compareRestoredPackages(...args)),null,2));
 }catch(e){console.error('FAIL: '+(e instanceof Error?e.message:'Verification failed'));process.exitCode=1;}
}

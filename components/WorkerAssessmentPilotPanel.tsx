import React,{useEffect,useRef,useState} from 'react';
import WorkerAssessmentQuestions from './WorkerAssessmentQuestions';
import {workerAssessmentCopy} from '../utils/workerAssessmentCopy';
import {parseAssessmentMaterial,parseAssessmentDraft,prepareAssessmentDraft,type AssessmentMaterialPacket} from '../utils/workerAssessmentMaterial';
import {saveAssessmentPending,type AssessmentDecision} from '../utils/workerAssessmentOutbox';
import {safetyScopeKey,readSafetyOutbox} from '../utils/enterpriseSafetyOutbox';
import {transferAssessmentPending} from '../utils/workerAssessmentTransfer';
import type {TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Props={key?:string;receiptOnly?:boolean;userId:string;candidateId:string;grantId:string;language:string;sessionEpoch:number;isCurrent:()=>boolean;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const btn='min-h-12 w-full rounded-xl border px-3 py-3 text-base font-semibold break-words disabled:opacity-50';
const input='block w-full min-w-0 min-h-12 rounded-lg border p-2';
const sameMaterial=(a:AssessmentMaterialPacket,b:AssessmentMaterialPacket)=>JSON.stringify(a.pin)===JSON.stringify(b.pin)&&JSON.stringify(a.material)===JSON.stringify(b.material);
// Mounted only by the opt-in access controller. The parent must supply a verified identity,
// permit grant and generation-bound request without a tenant header.
export default function WorkerAssessmentPilotPanel(p:Props){
 if(![p.userId,p.candidateId,p.grantId].every(x=>uuid.test(x))||!workerAssessmentCopy(p.language)||!p.isCurrent())return null;
 return <Session key={JSON.stringify([p.userId,p.candidateId,p.grantId,p.language,p.sessionEpoch,p.receiptOnly===true])} {...p}/>;
}
function Session(p:Props){
 const copy=workerAssessmentCopy(p.language)!;
 const scope={userId:p.userId,candidateId:p.candidateId};
 const [packet,setPacket]=useState<AssessmentMaterialPacket|null>(null),[draft,setDraft]=useState<AssessmentDecision[]>([]),[step,setStep]=useState(0);
 const [slot,setSlot]=useState<'checking'|'empty'|'stored'|'error'>('checking'),[pass,setPass]=useState(''),[confirm,setConfirm]=useState('');
 const [status,setStatus]=useState<'received'|'uncertain'|null>(null),[busy,setBusy]=useState(false),[online,setOnline]=useState(typeof navigator!=='undefined'&&navigator.onLine),[now,setNow]=useState(Date.now);
 const alive=useRef(false),lock=useRef(false),epoch=useRef(0),abort=useRef<AbortController|null>(null),latest=useRef(p);
 latest.current=p;
 const current=()=>alive.current&&latest.current.isCurrent()&&document.visibilityState==='visible';
 const clearDraft=()=>{setPacket(null);setDraft([]);setStep(0);};
 const clearSecrets=()=>{setPass('');setConfirm('');};
 const readSlot=async(guard:()=>void)=>{const k=await safetyScopeKey({kind:'worker-assessment-response',role:'worker',...scope});guard();const e=await readSafetyOutbox(k);guard();setSlot(e?'stored':'empty');return e;};
 useEffect(()=>{
  alive.current=true;
  const invalidate=(drop:boolean)=>{epoch.current++;abort.current?.abort();clearSecrets();setStatus(null);if(drop)clearDraft();setSlot('checking');};
  const hidden=()=>{if(document.visibilityState!=='visible')invalidate(true);else if(current()&&!lock.current)void readSlot(()=>{if(!current())throw Error('inactive');}).catch(()=>{if(current())setSlot('error');});};
  const disconnected=()=>{setOnline(false);if(lock.current){invalidate(false);}};
  const connected=()=>{setOnline(true);};
  const timer=window.setInterval(()=>{if(!latest.current.isCurrent()){invalidate(true);return;}setNow(Date.now());},1000);
  window.addEventListener('offline',disconnected);window.addEventListener('online',connected);document.addEventListener('visibilitychange',hidden);
  void readSlot(()=>{if(!current())throw Error('inactive');}).catch(()=>{if(current())setSlot('error');});
  return()=>{alive.current=false;epoch.current++;abort.current?.abort();window.clearInterval(timer);window.removeEventListener('offline',disconnected);window.removeEventListener('online',connected);document.removeEventListener('visibilitychange',hidden);};
 },[]);
 const run=(network:boolean,fn:(guard:()=>void,signal:AbortSignal)=>Promise<void>)=>{
  if(lock.current||!current()||(network&&!navigator.onLine))return;
  lock.current=true;setBusy(true);setStatus(null);
  const ticket=++epoch.current,c=new AbortController();abort.current=c;
  const guard=()=>{if(!current()||ticket!==epoch.current||c.signal.aborted||(network&&!navigator.onLine))throw Error('interrupted');};
  const timer=window.setTimeout(()=>{c.abort();if(alive.current&&ticket===epoch.current){clearSecrets();clearDraft();setStatus('uncertain');setSlot('checking');}},20000);
  void (async()=>{try{guard();await fn(guard,c.signal);}
   catch{if(current()&&ticket===epoch.current){setStatus('uncertain');}}
   finally{window.clearTimeout(timer);lock.current=false;if(alive.current){clearSecrets();setBusy(false);if(current())void readSlot(()=>{if(!current()||lock.current)throw Error('inactive');}).catch(()=>{if(current()&&!lock.current)setSlot('error');});}}
  })();
 };
 const fresh=packet&&parseAssessmentMaterial(packet,p.grantId,p.candidateId,p.language,now);
 const complete=!!fresh&&draft.length===fresh.material.opportunities.length;
 const canSave=!p.receiptOnly&&complete&&slot==='empty'&&pass.length>=12&&pass===confirm&&!busy;
 const call=async(body:unknown,signal:AbortSignal)=>(await latest.current.request({resource:'scenario-assessment-pilot',method:'POST',body,signal})).result;
 const load=()=>{if(p.receiptOnly)return;run(true,async(guard,signal)=>{
  if(await readSlot(guard)) {clearDraft();return;}
  const result=await call({action:'material',grantId:p.grantId},signal);guard();
  const next=parseAssessmentMaterial(result,p.grantId,p.candidateId,p.language);
  if(!next){clearDraft();throw Error('unavailable');}
  if(!packet||!sameMaterial(packet,next)){setDraft([]);setStep(0);}
  setPacket(next);setNow(Date.now());
 });};
 const choose=(d:AssessmentDecision)=>{
  if(lock.current||!current()||!packet||!parseAssessmentMaterial(packet,p.grantId,p.candidateId,p.language))return;
  setDraft(old=>parseAssessmentDraft(packet,[...old.filter(x=>x.code!==d.code),d])??old);
 };
 const save=()=>{
  if(!canSave||!packet||!current()||!window.confirm(copy.localOnly))return;
  const t=Date.now(),payload=prepareAssessmentDraft(packet,draft,crypto.randomUUID(),t);
  if(!payload)return;
  const {material,...proof}=packet;
  run(false,async(guard)=>{
   if(await readSlot(guard))throw Error('already stored');
   await saveAssessmentPending(scope,payload,proof,pass,t,guard);guard();
   setSlot('stored');clearDraft();
  });
 };
 const transmit=(mode:'receipt'|'retry')=>{
  if((mode==='retry'&&p.receiptOnly)||slot!=='stored'||pass.length<12||!current()||!online||busy)return;
  if(mode==='retry'&&!window.confirm(copy.retry+'?'))return;
  run(true,async(guard,signal)=>{
   const result=await transferAssessmentPending(scope,pass,mode,call,signal,()=>{try{guard();return true;}catch{return false;}});
   guard();setStatus(result==='received'?'received':'uncertain');clearDraft();
   await readSlot(guard);
  });
 };
 if(!p.isCurrent())return null;
 return <section lang={p.language} className="mx-auto min-w-0 max-w-2xl space-y-4 rounded-xl border p-3" data-testid="assessment-pilot-panel">
  {status&&<p role={status==='received'?'status':'alert'} data-testid="assessment-transfer-status" className="break-words font-semibold">{status==='received'?copy.success:copy.uncertain}</p>}
  {slot==='checking'&&<p>{copy.checking}</p>}
  {slot==='error'&&<p role="alert">{copy.error}</p>}
  {slot==='empty'&&p.receiptOnly&&status!=='received'&&<p role="status">{copy.unavailable}</p>}
  {slot==='empty'&&!p.receiptOnly&&status!=='received'&&<>
   <button type="button" className={btn} disabled={busy||!online} onClick={load}>{copy.load}</button>
   {packet&&<><WorkerAssessmentQuestions packet={packet} grantId={p.grantId} candidateId={p.candidateId} language={p.language} decisions={draft} step={step} onStep={setStep} onDecision={choose} disabled={busy} copy={copy} now={now}/>
    <p className="text-sm break-words">{copy.draftWarning}</p></>}
   {complete&&<div className="space-y-2">
    <p className="text-sm break-words">{copy.warning}</p>
    <label className="block">{copy.pass}<input type="password" autoComplete="new-password" maxLength={256} className={input} value={pass} disabled={busy} onChange={e=>setPass(e.target.value)}/></label>
    <label className="block">{copy.confirm}<input type="password" autoComplete="new-password" maxLength={256} className={input} value={confirm} disabled={busy} onChange={e=>setConfirm(e.target.value)}/></label>
    <button type="button" className={btn} disabled={!canSave} onClick={save}>{copy.save}</button>
   </div>}
  </>}
  {slot==='stored'&&<div className="space-y-3" data-testid="assessment-pending-slot">
   <p className="font-semibold break-words">{copy.pending}</p><p className="text-sm break-words">{copy.localOnly}</p><p className="text-sm break-words">{copy.warning}</p>
   <label className="block">{copy.pass}<input type="password" autoComplete="new-password" maxLength={256} className={input} value={pass} disabled={busy} onChange={e=>setPass(e.target.value)}/></label>
   <button type="button" className={btn} disabled={busy||!online||pass.length<12} onClick={()=>transmit('receipt')}>{copy.receipt}</button>
   {!p.receiptOnly&&<button type="button" className={btn} disabled={busy||!online||pass.length<12} onClick={()=>transmit('retry')}>{copy.retry}</button>}
  </div>}
  <button type="button" className={btn} disabled={busy} onClick={()=>run(false,async guard=>{if(await readSlot(guard))clearDraft();})}>{copy.refresh}</button>
 </section>;
}

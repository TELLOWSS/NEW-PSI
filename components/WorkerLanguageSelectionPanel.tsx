import React,{useEffect,useRef,useState} from 'react';
import {useSafetyOutbox} from './SafetyOutboxControls';
import {workerLanguageCopy} from '../utils/workerLanguageCopy';
import {workerUiLanguages,workerEducationUi} from '../utils/workerEducationUi';
import {parseWorkerLinkCandidate,type WorkerLinkCandidate} from '../utils/workerScenarioCandidate';
import {parseWorkerLanguagePending,prepareWorkerLanguagePending,workerLanguageBody,parseWorkerLanguageAck,parseWorkerLanguageReceipt,type WorkerLanguagePending} from '../utils/workerLanguageSelection';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Props={key?:string;parentBusy:boolean;onBusy:(v:boolean)=>void;onProofLost:()=>void;userId:string;accessId:string;language:string;candidate:WorkerLinkCandidate|null;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>};
const btn='min-h-12 w-full rounded-lg border px-3 py-3 text-base font-semibold break-words disabled:opacity-50';
export default function WorkerLanguageSelectionPanel({userId,accessId,language,candidate,request,parentBusy,onBusy,onProofLost}:Props){
 const copy=workerLanguageCopy(language),ui=workerEducationUi(language);
 const box=useSafetyOutbox<WorkerLanguagePending>({kind:'worker-language-selection',role:'worker',userId,accessId});
 const [busy,setBusy]=useState(false),[denied,setDenied]=useState(false),[status,setStatus]=useState<'success'|'uncertain'|null>(null);
 const [savedLanguage,setSavedLanguage]=useState<string|null>(null);
 const alive=useRef(false),generation=useRef(0),lock=useRef(false),abort=useRef<AbortController|null>(null),lastConfirmed=useRef<string|null>(null);
 const latest=useRef({request,candidate,box,onBusy,parentBusy,onProofLost});latest.current={request,candidate,box,onBusy,parentBusy,onProofLost};
 const invalidate=()=>{generation.current++;abort.current?.abort();latest.current.box.setPass('');latest.current.box.setConfirm('');setSavedLanguage(null);setStatus(null);};
 useEffect(()=>{
  alive.current=true;
  const hidden=()=>{if(document.visibilityState!=='visible')invalidate();};
  window.addEventListener('offline',invalidate);document.addEventListener('visibilitychange',hidden);
  return()=>{alive.current=false;generation.current++;abort.current?.abort();window.removeEventListener('offline',invalidate);document.removeEventListener('visibilitychange',hidden);};
 },[userId,accessId]);
 const current=candidate&&candidate.languageSelectionEnabled===true&&candidate.selectedLanguage!==null?parseWorkerLinkCandidate(candidate,accessId,candidate.selectedLanguage):null;
 const hasCurrent=!!current;
 useEffect(()=>{if(!hasCurrent){latest.current.box.setPass('');latest.current.box.setConfirm('');}},[hasCurrent]);
 const guard=(signal:AbortSignal,ticket:number)=>{if(!alive.current||ticket!==generation.current||signal.aborted||!navigator.onLine||document.visibilityState!=='visible')throw Error('cancelled');};
 const run=async(fn:(signal:AbortSignal,ticket:number)=>Promise<void>)=>{
  if(!alive.current||lock.current||denied||latest.current.parentBusy)return;
  lock.current=true;setBusy(true);latest.current.onBusy(true);setStatus(null);
  const ticket=++generation.current,c=new AbortController();abort.current=c;const timer=window.setTimeout(()=>{c.abort();if(alive.current&&ticket===generation.current){latest.current.box.setPass('');latest.current.box.setConfirm('');latest.current.onProofLost();}},20000);
  try{guard(c.signal,ticket);await fn(c.signal,ticket);}
  catch(e){if(alive.current&&ticket===generation.current){latest.current.box.setPass('');latest.current.box.setConfirm('');setStatus('uncertain');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){latest.current.box.setPass('');latest.current.box.setConfirm('');latest.current.onProofLost();setDenied(true);}}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current){setBusy(false);latest.current.onBusy(false);if(ticket===generation.current&&c.signal.aborted)setStatus('uncertain');}}
 };
 const call=async(p:WorkerLanguagePending,action:'select'|'receipt',signal:AbortSignal,ticket:number)=>{
  guard(signal,ticket);const r=await latest.current.request({resource:'scenario-worker-language-selection',method:'POST',body:workerLanguageBody(p,action),signal});guard(signal,ticket);return r.result;
 };
 const verifyFresh=async(p:WorkerLanguagePending,signal:AbortSignal,ticket:number,expected?:WorkerLinkCandidate)=>{
  guard(signal,ticket);
  let r:any;
  try{r=await latest.current.request({resource:'scenario-worker-link',method:'GET',query:{accessId,language:p.language},signal});}
  catch(e){guard(signal,ticket);latest.current.box.setPass('');latest.current.box.setConfirm('');latest.current.onProofLost();throw e;}
  guard(signal,ticket);
  const fresh=parseWorkerLinkCandidate(r.result,accessId,p.language,Date.now(),expected);
  if(!fresh||fresh.languageSelectionEnabled!==true){latest.current.box.setPass('');latest.current.box.setConfirm('');latest.current.onProofLost();throw Error('unavailable');}
  return fresh;
 };
 const transmit=async(p:WorkerLanguagePending,slotId:string,receiptOnly:boolean,signal:AbortSignal,ticket:number,expected?:WorkerLinkCandidate)=>{
  if(!parseWorkerLanguagePending(p,accessId))throw Error('scope');
  let recordedAt:string|undefined;
  if(!receiptOnly){
   await verifyFresh(p,signal,ticket,expected);
   const ack=parseWorkerLanguageAck(await call(p,'select',signal,ticket),p);
   if(ack?.state==='unavailable'){latest.current.box.setPass('');latest.current.box.setConfirm('');latest.current.onProofLost();throw Error('unavailable');}
   if(!ack||ack.state!=='recorded')throw Error('ack');
   recordedAt=ack.recordedAt;
  }
  const r=parseWorkerLanguageReceipt(await call(p,'receipt',signal,ticket),p);
  if(!r||r.state!=='received'||(recordedAt!==undefined&&r.recordedAt!==recordedAt)){setStatus('uncertain');return;}
  // Historical confirmation is not authorization to re-submit or to open an assessment.
  lastConfirmed.current=p.language;
  if(receiptOnly&&!window.confirm(copy.cleanup)){setSavedLanguage(p.language);setStatus('success');return;}
  guard(signal,ticket);await box.ack(slotId);guard(signal,ticket);setSavedLanguage(p.language);setStatus('success');
 };
 const save=()=>{
  if(!current||!box.canSave||busy||parentBusy||denied||lock.current||lastConfirmed.current===current.selectedLanguage)return;
  if(!window.confirm(copy.ask+' · '+(workerUiLanguages.find(x=>x.code===current.selectedLanguage)?.label||'')))return;
  const p=prepareWorkerLanguagePending(current,accessId,crypto.randomUUID());if(!p)return;
  void run(async(signal,ticket)=>{
   const fresh=await verifyFresh(p,signal,ticket,current);
   const slot=await box.save(p);guard(signal,ticket);
   await transmit(p,slot,false,signal,ticket,fresh);
  });
 };
 const retry=(receiptOnly:boolean)=>{
  if(busy||parentBusy||denied||lock.current||!box.canRetry)return;
  // Retry is explicit and requires a fresh current proof in transmit; receipt-only never writes.
  void run(async(signal,ticket)=>{const restored=await box.restore();guard(signal,ticket);const p=parseWorkerLanguagePending(restored.payload,accessId);if(!p)throw Error('scope');if(!receiptOnly){const selected=latest.current.candidate;if(!selected||selected.selectedLanguage!==p.language||selected.languageSelectionEnabled!==true)throw Error('selection');if(!window.confirm(copy.retry+' · '+(workerUiLanguages.find(x=>x.code===p.language)?.label||'')))return;}await transmit(p,restored.slotId,receiptOnly,signal,ticket,receiptOnly?undefined:latest.current.candidate||undefined);});
 };
 const refresh=()=>{setStatus(null);void box.refresh().catch(()=>setStatus('uncertain'));};
 // An encrypted pending slot remains recoverable after expiry/revoke/reload; no new
 // write controls without fresh capability. Empty disabled scopes have no visible panel.
 if(!current&&box.status!=='stored'&&status===null)return null;
 const name=workerUiLanguages.find(x=>x.code===savedLanguage)?.label;
 return <section data-testid="worker-language-save-panel" aria-label={copy.save} lang={language} className="min-w-0 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
  {status&&<p role={status==='success'?'status':'alert'} data-testid="worker-language-status" className="break-words text-sm font-semibold">{status==='success'?copy.success:copy.uncertain}{status==='success'&&name&&<> · <span lang={savedLanguage||undefined}>{name}</span></>}</p>}
  {box.status==='stored'&&<p className="break-words text-sm font-semibold">{copy.pending}</p>}
  {box.status==='checking'&&<p className="text-sm">{copy.checking}</p>}
  {box.status==='error'&&<p role="alert" className="text-sm">{copy.error}</p>}
  {!denied&&(box.status==='stored'||(box.status==='empty'&&current))&&<>
   <p className="break-words text-xs leading-relaxed">{copy.warning}</p>
   <label className="block break-words text-sm">{copy.pass}<input data-testid="worker-language-pass" type="password" autoComplete="new-password" value={box.pass} disabled={busy||parentBusy} maxLength={256} onChange={e=>box.setPass(e.target.value)} className="mt-1 block min-h-12 w-full min-w-0 rounded-lg border bg-white p-3 text-base"/></label>
   {box.status==='empty'&&current&&<><label className="block break-words text-sm">{copy.confirm}<input data-testid="worker-language-confirm" type="password" autoComplete="new-password" value={box.confirm} disabled={busy||parentBusy} maxLength={256} onChange={e=>box.setConfirm(e.target.value)} className="mt-1 block min-h-12 w-full min-w-0 rounded-lg border bg-white p-3 text-base"/></label>
    <button type="button" data-testid="worker-language-save" disabled={busy||parentBusy||!box.canSave||lastConfirmed.current===current.selectedLanguage} onClick={save} className={btn+' bg-indigo-700 text-white'}>{busy?ui.busy:copy.save}</button></>}
   {box.status==='stored'&&<><button type="button" data-testid="worker-language-receipt" disabled={busy||parentBusy||!box.canRetry} onClick={()=>retry(true)} className={btn+' bg-indigo-700 text-white'}>{copy.receipt}</button>
    {current&&<button type="button" data-testid="worker-language-retry" disabled={busy||parentBusy||!box.canRetry} onClick={()=>retry(false)} className={btn+' bg-white'}>{copy.retry}</button>}</>}
  </>}
  {!denied&&<button type="button" data-testid="worker-language-refresh" disabled={busy||parentBusy||box.status==='checking'} onClick={refresh} className="min-h-11 w-full break-words text-sm underline">{copy.refresh}</button>}
 </section>;
}

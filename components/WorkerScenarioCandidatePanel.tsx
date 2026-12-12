import React,{useEffect,useRef,useState} from 'react';
import WorkerLanguageSelectionPanel from './WorkerLanguageSelectionPanel';
import {workerLanguageCopy} from '../utils/workerLanguageCopy';
import {workerUiLanguages,workerEducationUi} from '../utils/workerEducationUi';
import {parseWorkerCandidate,parseWorkerLinkCandidate,workerCandidateCopy,type WorkerCandidate,type WorkerLinkCandidate} from '../utils/workerScenarioCandidate';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Props={key?:string;userId:string;language:string;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>}&({accessId:string;link?:never;candidateId?:never}|{accessId?:never;link:{releaseId:string;workerId:string};candidateId:string});
export default function WorkerScenarioCandidatePanel({userId,link,candidateId,accessId,language,request}:Props){
 const ui=workerCandidateCopy(language),educationUi=workerEducationUi(language);
 const [data,setData]=useState<WorkerCandidate|WorkerLinkCandidate|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(false),[denied,setDenied]=useState(false);
 const [selectionBusy,setSelectionBusy]=useState(false);
 const qrCandidate=data&&'accessId' in data?data:null;
 const latest=useRef(request),alive=useRef(false),generation=useRef(0),controller=useRef<AbortController|null>(null),lock=useRef(false);
 latest.current=request;
 const invalidate=()=>{generation.current++;controller.current?.abort();setData(null);setMessage(true);};
 useEffect(()=>{
  alive.current=true;
  const hidden=()=>{if(document.visibilityState!=='visible')invalidate();};
  window.addEventListener('offline',invalidate);document.addEventListener('visibilitychange',hidden);
  return()=>{alive.current=false;generation.current++;controller.current?.abort();window.removeEventListener('offline',invalidate);document.removeEventListener('visibilitychange',hidden);};
 },[userId,link?.releaseId,link?.workerId,candidateId,accessId]);
 useEffect(()=>{
  if(!data)return;const timer=window.setTimeout(invalidate,Math.max(0,Math.min(Date.parse(data.checkedAt)+60000,Date.parse(data.startsAt),'expiresAt' in data?Date.parse(data.expiresAt):Infinity)-Date.now()));
  return()=>window.clearTimeout(timer);
 },[data]);
 const read=async(selected:string|null)=>{
  if(!alive.current||lock.current||denied||selectionBusy)return;
  if(!navigator.onLine||document.visibilityState!=='visible'){invalidate();return;}
  const previous=data&&'accessId' in data?data:null;
  if(selected!==null&&(!data||!data.languages.includes(selected)||!(accessId?parseWorkerLinkCandidate(data,accessId,data.selectedLanguage):link&&candidateId&&parseWorkerCandidate(data,link.releaseId,candidateId,data.selectedLanguage)))){invalidate();return;}
  const ticket=++generation.current,ctrl=new AbortController();controller.current=ctrl;lock.current=true;setBusy(true);setData(null);setMessage(false);
  const timeout=window.setTimeout(()=>ctrl.abort(),20000);
  try{
   const scope:Record<string,string>|null=accessId?{accessId}:link&&candidateId?{releaseId:link.releaseId,workerId:link.workerId,candidateId}:null;
   if(!scope){setMessage(true);return;}
   const result=await latest.current({resource:accessId?'scenario-worker-link':'scenario-worker-access-candidate',method:'GET',query:{...scope,...(selected===null?{}:{language:selected})},signal:ctrl.signal});
   if(!alive.current||ticket!==generation.current||ctrl.signal.aborted||!navigator.onLine||document.visibilityState!=='visible')return;
   const verified=accessId?parseWorkerLinkCandidate(result.result,accessId,selected,Date.now(),selected===null?null:previous):link&&candidateId?parseWorkerCandidate(result.result,link.releaseId,candidateId,selected):null;
   if(!verified){setMessage(true);return;}setData(verified);
  }catch(e){
   if(alive.current&&ticket===generation.current){setMessage(true);if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status))setDenied(true);}
  }finally{
   window.clearTimeout(timeout);lock.current=false;
   if(alive.current){setBusy(false);if(ticket===generation.current&&ctrl.signal.aborted)setMessage(true);}
  }
 };
 return <section aria-label={ui.title} lang={language} className="mt-6 min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-5">
  <h2 className="break-words text-lg font-bold">{ui.title}</h2>
  <p className="break-words text-sm leading-relaxed">{ui.guide}</p>
  <p className="rounded-lg bg-slate-100 p-3 text-sm leading-relaxed">{qrCandidate?.languageSelectionEnabled===true?workerLanguageCopy(language).guide:ui.disabled}</p>
  <button type="button" data-testid="worker-candidate-check" disabled={busy||denied||selectionBusy} onClick={()=>void read(null)} className="min-h-12 w-full rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50">{busy?educationUi.busy:ui.check}</button>
  {message&&<p role="alert" className="break-words text-sm text-slate-700">{denied?educationUi.error:ui.retry}</p>}
  {data&&<div data-testid="worker-candidate-options" className="space-y-3">
   <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">{workerUiLanguages.filter(l=>data.languages.includes(l.code)).map(l=><button key={l.code} data-testid={'worker-candidate-language-'+l.code} type="button" lang={l.code} aria-pressed={data.selectedLanguage===l.code} disabled={busy||selectionBusy} onClick={()=>void read(l.code)} className={'min-h-12 min-w-0 break-words rounded-lg border px-3 py-3 text-left text-base font-semibold '+(data.selectedLanguage===l.code?'border-indigo-700 bg-indigo-50 text-indigo-900':'border-slate-300 bg-white')}>{l.label}</button>)}</div>
   {data.selectedLanguage!==null&&<p role="status" data-testid="worker-candidate-selected" className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm font-semibold">{ui.confirmed} · <span lang={data.selectedLanguage}>{workerUiLanguages.find(l=>l.code===data.selectedLanguage)?.label}</span></p>}
  </div>}
  {accessId&&!denied&&<WorkerLanguageSelectionPanel key={userId+':'+accessId} userId={userId} accessId={accessId} language={language} candidate={qrCandidate} request={request} parentBusy={busy} onBusy={setSelectionBusy} onProofLost={invalidate}/>}
 </section>;
}

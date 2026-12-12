import React,{useEffect,useRef,useState} from 'react';
import {parseAssessmentAccess,type AssessmentAccess} from '../utils/workerAssessmentAccess';
import {workerAssessmentCopy} from '../utils/workerAssessmentCopy';
import WorkerAssessmentPilotPanel from './WorkerAssessmentPilotPanel';
import type {TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Props={key?:string;accessId:string;userId:string;language:string;sessionEpoch:number;isCurrent:()=>boolean;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export default function WorkerAssessmentAccessPanel(p:Props){
 if(!uuid.test(p.accessId)||!uuid.test(p.userId)||!workerAssessmentCopy(p.language)||!p.isCurrent())return null;
 return <Entry key={JSON.stringify([p.userId,p.accessId,p.sessionEpoch])} {...p}/>;
}
function Entry(p:Props){
 const [access,setAccess]=useState<AssessmentAccess|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const alive=useRef(false),pending=useRef<AbortController|null>(null),latest=useRef(p);latest.current=p;
 const copy=workerAssessmentCopy(p.language)!;
 const valid=()=>alive.current&&latest.current.isCurrent()&&document.visibilityState==='visible';
 useEffect(()=>{
  alive.current=true;
  const hide=()=>{if(document.visibilityState!=='visible'){pending.current?.abort();setAccess(null);}};
  const expiry=window.setInterval(()=>{if(!latest.current.isCurrent()){pending.current?.abort();setAccess(null);}else setAccess(old=>old&&Date.parse(old.receiptUntil)<=Date.now()?null:old);},1000);
  document.addEventListener('visibilitychange',hide);
  return()=>{alive.current=false;pending.current?.abort();window.clearInterval(expiry);document.removeEventListener('visibilitychange',hide);};
 },[]);
 const discover=()=>{
  if(pending.current||!valid()||!navigator.onLine)return;
  const c=new AbortController();pending.current=c;setBusy(true);setFailed(false);setAccess(null);
  const timer=window.setTimeout(()=>c.abort(),20000);
  void (async()=>{try{
   const result=await latest.current.request({resource:'scenario-assessment-pilot',method:'POST',body:{action:'discover',accessId:p.accessId},signal:c.signal});
   if(!valid()||c.signal.aborted)return;
   const parsed=parseAssessmentAccess(result.result,p.accessId);
   if(parsed)setAccess(parsed);else setFailed(true);
  }catch{if(valid())setFailed(true);}
  finally{window.clearTimeout(timer);if(pending.current===c)pending.current=null;if(alive.current)setBusy(false);}})();
 };
 if(!p.isCurrent())return null;
 return <section className="mt-4 min-w-0 space-y-3" lang={p.language} data-testid="assessment-access-panel">
  {!access&&<button type="button" className="min-h-12 w-full rounded-xl border px-3 py-3 font-semibold" disabled={busy} onClick={discover}>{copy.load}</button>}
  {failed&&<p role="alert">{copy.unavailable}</p>}
  {access&&<WorkerAssessmentPilotPanel key={access.grantId+':'+access.checkedAt} userId={p.userId} candidateId={access.candidateId} grantId={access.grantId} language={access.language} sessionEpoch={p.sessionEpoch} receiptOnly={!access.canWrite} isCurrent={()=>latest.current.isCurrent()&&Date.now()<Date.parse(access.receiptUntil)} request={p.request}/>}
 </section>;
}

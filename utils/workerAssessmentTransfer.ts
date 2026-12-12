// Explicit assessment transfer coordinator. No auto-send or exposed endpoint.
// Transport is injected; production must bind it to authenticated self-only API.
// Cross-tab Web Locks protect the candidate slot. Server uniqueness is still
// required for multiple devices, crashes and ambiguous network outcomes.
import {safetyScopeKey} from './enterpriseSafetyOutbox.js';
import {restoreAssessmentPending,prepareAssessmentWrite,assessmentBody,parseAssessmentAck,parseAssessmentReceipt,clearConfirmedAssessment,type AssessmentScope,type AssessmentPending,type AssessmentAck} from './workerAssessmentOutbox.js';
export type AssessmentTransportBody={action:'proof';grantId:string}|ReturnType<typeof assessmentBody>;
export type AssessmentTransport=(body:AssessmentTransportBody,signal:AbortSignal)=>Promise<unknown>;
export type TransferResult='busy'|'empty'|'unavailable'|'unconfirmed'|'received'|'interrupted';
const keys=(v:any,k:string[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const sha=/^[a-f0-9]{64}$/;
function exactNegative(d:any,p:AssessmentPending,now:number){
 const fields=['state','requestId','grantId','recordedAt','checkedAt','verification','assessmentEnabled'];
 if(!keys(d,fields)&&!keys(d,[...fields,'responseHash']))return false;
 return d.state==='not_confirmed'&&d.requestId===p.requestId&&d.grantId===p.grantId&&d.recordedAt===null&&d.verification==='self_exact_historical'&&d.assessmentEnabled===false
 &&(!Object.prototype.hasOwnProperty.call(d,'responseHash')||(typeof d.responseHash==='string'&&sha.test(d.responseHash)))
 &&typeof d.checkedAt==='string'&&Number.isFinite(Date.parse(d.checkedAt))&&Date.parse(d.checkedAt)>now-60000&&Date.parse(d.checkedAt)<=now+5000;
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export async function transferAssessmentPending(s:AssessmentScope,pass:string,mode:'receipt'|'retry',transport:AssessmentTransport,signal:AbortSignal,isCurrent:()=>boolean):Promise<TransferResult>{
 if(mode!=='receipt'&&mode!=='retry')return 'unavailable';
 const guard=()=>{
  if(signal.aborted||!isCurrent()||!navigator.onLine||document.visibilityState!=='visible')throw Error('Interrupted');
 };
 try{
  guard();
  if(!navigator.locks)return 'unavailable'; // fail closed, never unsafe fallback
  const scope={...s};
  const key=await safetyScopeKey({kind:'worker-assessment-response',role:'worker',...scope});
  guard();
  return await navigator.locks.request('psi-assessment-transfer:'+key,{mode:'exclusive',ifAvailable:true},async lock=>{
   if(!lock)return 'busy';
   guard();
   const saved=await restoreAssessmentPending(scope,pass);guard();
   if(!saved)return 'empty';
   const p=saved.payload;
   const call=async(body:AssessmentTransportBody)=>{guard();const value=await transport(body,signal);guard();return value;};
   const confirm=async(value:unknown,ack?:AssessmentAck):Promise<boolean>=>{
    if(!parseAssessmentReceipt(value,p,ack))return false;
    guard();await clearConfirmedAssessment(scope,saved.slotId,p,value,pass,ack,Date.now(),guard);
    guard();return true;
   };
   // Always check the exact historical original first. Lost ACK needs no write.
   const prior=await call(assessmentBody(p,'receipt'));
   if(await confirm(prior))return 'received';
   if(mode==='receipt'||!exactNegative(prior,p,Date.now()))return 'unconfirmed';
   // Only a deliberate retry after fresh current material proof may write.
   const proof=await call({action:'proof',grantId:p.grantId});
   const prepared=prepareAssessmentWrite(p,proof,scope.candidateId);
   if(!prepared||!same(prepared,p))return 'unavailable';
   const current=await restoreAssessmentPending(scope,pass);guard();
   if(!current||current.slotId!==saved.slotId||!same(current.payload,p))return 'unconfirmed';
   const ack=parseAssessmentAck(await call(assessmentBody(p,'write')),p);
   if(!ack)return 'unconfirmed';
   return await confirm(await call(assessmentBody(p,'receipt')),ack)?'received':'unconfirmed';
  });
 }catch{return 'interrupted';}
}

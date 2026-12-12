// Isolated response client contract: no route, UI, auto-send, score or activation.
// This layer cannot authorize a worker. Future authenticated server adapter must
// supply current material proof and exact historical receipt, not cached claims.
import {safetyScopeKey,sealSafetyRequest,openSafetyRequest,addSafetyOutbox,readSafetyOutbox,acknowledgeSafetyOutbox} from './enterpriseSafetyOutbox.js';
import {workerUiLanguages} from './workerEducationUi.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha=/^[a-f0-9]{64}$/;
const id=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const hash=(v:unknown):v is string=>typeof v==='string'&&sha.test(v);
const keys=(v:any,k:string[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const stamp=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const code=(v:unknown):v is string=>typeof v==='string'&&/^[A-Z][A-Z0-9_-]{1,39}$/.test(v);
const pinKeys=['candidateId','languageReceiptId','snapshotHash','sourceHash','rubricHash','language','localizationId','localizedHash','translationId','translationHash'];
export type AssessmentPin={candidateId:string;languageReceiptId:string;snapshotHash:string;sourceHash:string;rubricHash:string;language:string;localizationId:string|null;localizedHash:string|null;translationId:string|null;translationHash:string|null};
export type AssessmentDecision={code:string;state:'declined'}|{code:string;state:'selected';index:number};
export type AssessmentPending={grantId:string;requestId:string;pin:AssessmentPin;decisions:AssessmentDecision[]};
export type AssessmentScope={userId:string;candidateId:string};
export type AssessmentOpportunity={code:string;choiceCount:number};
// Future transport contract, not a currently exposed server capability.
export type AssessmentProof={state:'design_only';assessmentEnabled:false;grantId:string;pin:AssessmentPin;opportunities:AssessmentOpportunity[];checkedAt:string;startsAt:string;endsAt:string};
export function parseAssessmentPin(v:any,candidateId:string):AssessmentPin|null{
 if(!keys(v,pinKeys)||!id(candidateId)||v.candidateId!==candidateId||!id(v.languageReceiptId)||![v.snapshotHash,v.sourceHash,v.rubricHash].every(hash)||!workerUiLanguages.some(x=>x.code===v.language))return null;
 if(v.language==='ko'?![v.localizationId,v.localizedHash,v.translationId,v.translationHash].every(x=>x===null):!id(v.localizationId)||!hash(v.localizedHash)||!id(v.translationId)||!hash(v.translationHash))return null;
 return Object.fromEntries(pinKeys.map(k=>[k,v[k]])) as AssessmentPin;
}
export function parseAssessmentPending(v:any,candidateId:string):AssessmentPending|null{
 if(!keys(v,['grantId','requestId','pin','decisions'])||!id(v.grantId)||!id(v.requestId))return null;
 const pin=parseAssessmentPin(v.pin,candidateId);
 if(!pin||!Array.isArray(v.decisions)||v.decisions.length<1||v.decisions.length>20)return null;
 const decisions:AssessmentDecision[]=[],seen=new Set<string>();
 for(const d of v.decisions){
  if(!d||!code(d.code)||seen.has(d.code))return null;
  if(d.state==='declined'&&keys(d,['code','state']))decisions.push({code:d.code,state:'declined'});
  else if(d.state==='selected'&&keys(d,['code','state','index'])&&Number.isInteger(d.index)&&d.index>=0&&d.index<=3)decisions.push({code:d.code,state:'selected',index:d.index});
  else return null;
  seen.add(d.code);
 }
 return {grantId:v.grantId,requestId:v.requestId,pin,decisions};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
// Explicit submission only, against a short-lived proof and a complete ordered
// opportunity list WITHOUT correct answers. The DB still validates exact material.
export function prepareAssessmentWrite(v:unknown,proof:any,candidateId:string,now=Date.now()):AssessmentPending|null{
 const p=parseAssessmentPending(v,candidateId);
 if(!p||!Number.isFinite(now)||!keys(proof,['state','assessmentEnabled','grantId','pin','opportunities','checkedAt','startsAt','endsAt'])||proof.state!=='design_only'||proof.assessmentEnabled!==false||proof.grantId!==p.grantId)return null;
 const pin=parseAssessmentPin(proof.pin,candidateId);
 if(!pin||!same(pin,p.pin)||![proof.checkedAt,proof.startsAt,proof.endsAt].every(stamp))return null;
 const checked=Date.parse(proof.checkedAt),start=Date.parse(proof.startsAt),end=Date.parse(proof.endsAt);
 if(start>=end||end-start>7*86400000||checked<start||checked>=end||now<start||now>=end||checked>now+5000||checked<=now-60000)return null;
 if(!Array.isArray(proof.opportunities)||proof.opportunities.length!==p.decisions.length)return null;
 const ordered:AssessmentDecision[]=[],seen=new Set<string>();
 for(const o of proof.opportunities){
  if(!keys(o,['code','choiceCount'])||!code(o.code)||seen.has(o.code)||!Number.isInteger(o.choiceCount)||o.choiceCount<2||o.choiceCount>4)return null;
  const d=p.decisions.find(x=>x.code===o.code);
  if(!d||(d.state==='selected'&&d.index>=o.choiceCount))return null;
  seen.add(o.code);ordered.push(d);
 }
 return {...p,decisions:ordered};
}
export function assessmentBody(p:AssessmentPending,action:'write'|'receipt'){
 const valid=parseAssessmentPending(p,p?.pin?.candidateId);
 if(!valid||!['write','receipt'].includes(action))throw Error('Invalid assessment payload');
 return {action,...valid};
}
export type AssessmentAck={state:'recorded';requestId:string;grantId:string;responseHash:string;recordedAt:string;assessmentEnabled:false};
export type AssessmentReceipt={state:'received';requestId:string;grantId:string;responseHash:string;recordedAt:string;checkedAt:string;verification:'self_exact_historical';assessmentEnabled:false};
const ackKeys=['state','requestId','grantId','responseHash','recordedAt','assessmentEnabled'];
const matches=(d:any,p:AssessmentPending)=>d.requestId===p.requestId&&d.grantId===p.grantId&&d.assessmentEnabled===false;
export function parseAssessmentAck(d:any,p:AssessmentPending,now=Date.now()):AssessmentAck|null{
 if(!parseAssessmentPending(p,p?.pin?.candidateId)||!Number.isFinite(now)||!keys(d,ackKeys)||d.state!=='recorded'||!matches(d,p)||!hash(d.responseHash)||!stamp(d.recordedAt)||Date.parse(d.recordedAt)>now+5000)return null;
 return {...d};
}
// Only exact positive historical confirmation can remove a slot. A write ACK,
// unavailable/not_confirmed, incorrect ID/hash/time or stale receipt cannot.
export function parseAssessmentReceipt(d:any,p:AssessmentPending,ack?:AssessmentAck,now=Date.now()):AssessmentReceipt|null{
 if(!parseAssessmentPending(p,p?.pin?.candidateId)||!Number.isFinite(now)||!keys(d,[...ackKeys,'checkedAt','verification'])||d.state!=='received'||!matches(d,p)||d.verification!=='self_exact_historical'||!hash(d.responseHash)||!stamp(d.recordedAt)||!stamp(d.checkedAt))return null;
 if(Date.parse(d.recordedAt)>Date.parse(d.checkedAt)||Date.parse(d.checkedAt)>now+5000||Date.parse(d.checkedAt)<=now-60000)return null;
 if(ack&&(!parseAssessmentAck(ack,p,now)||ack.responseHash!==d.responseHash||ack.recordedAt!==d.recordedAt))return null;
 return {...d};
}
async function scopeKey(s:AssessmentScope){
 if(!keys(s,['userId','candidateId'])||!id(s.userId)||!id(s.candidateId))throw Error('Invalid assessment scope');
 return safetyScopeKey({kind:'worker-assessment-response',role:'worker',...s});
}
// Save locally first, even if network is unavailable, only with the previously
// obtained fresh proof. No call to fetch, no background sync, no UUID generation.
export async function saveAssessmentPending(s:AssessmentScope,v:unknown,proof:AssessmentProof,pass:string,now=Date.now(),guard:()=>void=()=>{}){
 guard();const key=await scopeKey(s),p=prepareAssessmentWrite(v,proof,s.candidateId,now);
 if(!p)throw Error('Assessment material or decisions unavailable');
 const e=await sealSafetyRequest(key,p,pass);
 guard();await addSafetyOutbox(e,guard);return {slotId:e.slotId,payload:p};
}
export async function restoreAssessmentPending(s:AssessmentScope,pass:string){
 const key=await scopeKey(s),e=await readSafetyOutbox(key);
 if(!e)return null;
 const p=parseAssessmentPending(await openSafetyRequest(key,e,pass),s.candidateId);
 if(!p)throw Error('Invalid encrypted assessment payload');
 return {slotId:e.slotId,payload:p};
}
// Caller MUST use a fresh, authenticated exact-payload receipt endpoint.
// Reopen current slot; reject stale caller snapshot or mismatched payload.
// No receipt hash is fabricated from JS (server uses PostgreSQL canonical JSONB).
export async function clearConfirmedAssessment(s:AssessmentScope,slotId:string,payload:AssessmentPending,receipt:unknown,pass:string,ack?:AssessmentAck,now=Date.now(),guard:()=>void=()=>{}){
 guard();
 const current=await restoreAssessmentPending(s,pass);
 if(!current||current.slotId!==slotId||!same(current.payload,parseAssessmentPending(payload,s.candidateId))||!parseAssessmentReceipt(receipt,current.payload,ack,now))throw Error('Exact receipt required; encrypted record retained');
 guard();const key=await scopeKey(s);guard();
 await acknowledgeSafetyOutbox(key,slotId,guard);
}

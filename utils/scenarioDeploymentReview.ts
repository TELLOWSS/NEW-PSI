import {deploymentId,deploymentLanguages,parseDeploymentCandidate,type DeploymentCandidate,type DeploymentPin} from './scenarioDeploymentCandidate';
import {scenarioDimension,type ScenarioDimension} from './safetyScenarioRubric';
export type Snapshot={siteId:string;releaseId:string;scenarioId:string;dimension:ScenarioDimension;sourceHash:string;rubricHash:string;startsAt:string;endsAt:string;state:'candidate_only';assessmentEnabled:false;targetCount:number;cohortHash:string;languages:DeploymentPin[]};
export type ReviewRow={id:string;scenarioId:string;dimension:ScenarioDimension;snapshotHash:string;createdAt:string;startsAt:string;endsAt:string;targetCount:number;ownSubmission:boolean;state:'pending'|'approve'|'revoke'};
export const deploymentHoldReasons=['canonical_withdrawn','canonical_held','localization_withdrawn','localization_held','snapshot_recheck_failed','worker_account_changed','education_release_revoked'] as const;
export type DeploymentHoldReason=typeof deploymentHoldReasons[number];
export type ReviewDetail=ReviewRow&{snapshot:Snapshot;decidedAt:string|null;checkedAt:string;eligibility:'review_ready'|'recheck_required'|'window_started'|'window_ended'|'withdrawn';holdReason:DeploymentHoldReason|null;heldAt:string|null;previousCandidateId:string|null};
export type ReviewPending={requestId:string;site:string;releaseId:string;id:string}&({action:'submit';snapshot:Snapshot}|{action:'approve'|'revoke';snapshotHash:string;reasonCode:'deployment_evidence_verified'|'candidate_withdrawn'});
export const reviewHash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const reviewStamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const stable=(v:any):any=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const sameReview=(a:unknown,b:unknown)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
export function reviewSnapshot(d:DeploymentCandidate):Snapshot{return {siteId:d.site,releaseId:d.releaseId,scenarioId:d.scenarioId,dimension:d.dimension,sourceHash:d.sourceHash,rubricHash:d.rubricHash,startsAt:d.startsAt,endsAt:d.endsAt,state:'candidate_only',assessmentEnabled:false,targetCount:d.targetCount,cohortHash:d.cohortHash,languages:d.pins.map(p=>({...p}))};}
export function parseReviewSnapshot(v:any,site:string,releaseId:string):Snapshot|null{
 if(v?.siteId!==site||v.releaseId!==releaseId||!deploymentId(v.scenarioId)||!scenarioDimension(v.dimension)||!reviewHash(v.sourceHash)||!reviewHash(v.rubricHash)||!reviewStamp(v.startsAt)||!reviewStamp(v.endsAt)||Date.parse(v.endsAt)<=Date.parse(v.startsAt)||Date.parse(v.endsAt)-Date.parse(v.startsAt)>7*86400000||!Array.isArray(v.languages)||v.languages.length<1||v.languages.length>12||!v.languages.every((x:any)=>x&&typeof x==='object'&&(deploymentLanguages as readonly string[]).includes(x.language)))return null;
 const d=parseDeploymentCandidate({...v,checkedAt:new Date(Date.parse(v.startsAt)-1000).toISOString()},{site,releaseId,scenarioId:v.scenarioId,dimension:v.dimension,sourceHash:v.sourceHash,rubricHash:v.rubricHash},{startsAt:v.startsAt,endsAt:v.endsAt,languages:v.languages.map((x:any)=>x?.language)});
 if(!d)return null;const projected=reviewSnapshot(d);return sameReview(v,projected)?projected:null;
}
function row(v:any):ReviewRow|null{
 if(!deploymentId(v?.id)||!deploymentId(v.scenarioId)||!scenarioDimension(v.dimension)||!reviewHash(v.snapshotHash)||!reviewStamp(v.createdAt)||!reviewStamp(v.startsAt)||!reviewStamp(v.endsAt)||Date.parse(v.createdAt)>=Date.parse(v.startsAt)||Date.parse(v.startsAt)>=Date.parse(v.endsAt)||!Number.isInteger(v.targetCount)||v.targetCount<1||v.targetCount>10000||typeof v.ownSubmission!=='boolean'||!['pending','approve','revoke'].includes(v.state))return null;
 return {id:v.id,scenarioId:v.scenarioId,dimension:v.dimension,snapshotHash:v.snapshotHash,createdAt:v.createdAt,startsAt:v.startsAt,endsAt:v.endsAt,targetCount:v.targetCount,ownSubmission:v.ownSubmission,state:v.state};
}
export function parseReviewList(d:any,site:string,releaseId:string):ReviewRow[]|null{
 if(d?.siteId!==site||d.releaseId!==releaseId||d.assessmentEnabled!==false||d.verification!=='historical_only'||!Array.isArray(d.rows)||d.rows.length>200)return null;
 const out:ReviewRow[]=[],seen=new Set<string>();for(const v of d.rows){const r=row(v);if(!r||seen.has(r.id))return null;seen.add(r.id);out.push(r);}return out;
}
export function parseReviewDetail(d:any,site:string,releaseId:string,id:string):ReviewDetail|null{
 if(d?.id!==id||d.assessmentEnabled!==false||!reviewStamp(d.checkedAt))return null;
 const snapshot=parseReviewSnapshot(d.snapshot,site,releaseId);if(!snapshot)return null;
 const r=row({...d,scenarioId:snapshot.scenarioId,dimension:snapshot.dimension,startsAt:snapshot.startsAt,endsAt:snapshot.endsAt,targetCount:snapshot.targetCount});if(!r)return null;
 const checked=Date.parse(d.checkedAt);
 if(checked<Date.parse(r.createdAt)||!(r.state==='pending'?d.decidedAt===null:reviewStamp(d.decidedAt)&&Date.parse(d.decidedAt)>=Date.parse(r.createdAt)&&Date.parse(d.decidedAt)<=checked))return null;
 if(r.state==='revoke'?d.eligibility!=='withdrawn':checked>=Date.parse(r.endsAt)?d.eligibility!=='window_ended':checked>=Date.parse(r.startsAt)?d.eligibility!=='window_started':!['review_ready','recheck_required'].includes(d.eligibility))return null;
 if(!(d.holdReason===null?d.heldAt===null:(deploymentHoldReasons as readonly string[]).includes(d.holdReason)&&reviewStamp(d.heldAt)&&r.state!=='pending'&&Date.parse(d.heldAt)>=Date.parse(r.createdAt)&&Date.parse(d.heldAt)<=checked&&d.eligibility!=='review_ready'&&(r.state==='revoke'?Date.parse(d.heldAt)<=Date.parse(d.decidedAt):Date.parse(d.heldAt)>=Date.parse(d.decidedAt))))return null;
 if(!(d.previousCandidateId===null||(deploymentId(d.previousCandidateId)&&d.previousCandidateId!==id)))return null;
 return {...r,snapshot,decidedAt:d.decidedAt,checkedAt:d.checkedAt,eligibility:d.eligibility,holdReason:d.holdReason,heldAt:d.heldAt,previousCandidateId:d.previousCandidateId};
}
export function validReviewPending(p:any,site:string,releaseId:string):p is ReviewPending{
 if(!deploymentId(p?.requestId)||!deploymentId(p.id)||p.site!==site||p.releaseId!==releaseId)return false;
 const base={requestId:p.requestId,site,releaseId,id:p.id};
 if(p.action==='submit'){const snapshot=parseReviewSnapshot(p.snapshot,site,releaseId);return !!snapshot&&sameReview(p,{...base,action:p.action,snapshot});}
 return ['approve','revoke'].includes(p.action)&&reviewHash(p.snapshotHash)&&p.reasonCode===(p.action==='approve'?'deployment_evidence_verified':'candidate_withdrawn')&&sameReview(p,{...base,action:p.action,snapshotHash:p.snapshotHash,reasonCode:p.reasonCode});
}
export function reviewBody(p:ReviewPending,receipt=false){return {action:(receipt?'receipt-':'')+p.action,id:p.id,...(p.action==='submit'?{snapshot:p.snapshot}:{snapshotHash:p.snapshotHash,reasonCode:p.reasonCode})};}

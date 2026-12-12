// The opaque locator identifies an existing preview QR; it is not a credential.
// No grant, candidate, tenant, worker or account identifiers accepted from URL.
import {workerUiLanguages} from './workerEducationUi.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id=(x:unknown):x is string=>typeof x==='string'&&uuid.test(x);
const exact=(v:any,k:string[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
export function assessmentAccessLink(search:string):string|null{
 const q=new URLSearchParams(search),ids=q.getAll('assessmentAccessId');
 return ids.length===1&&id(ids[0])&&Array.from(q.keys()).every(k=>k==='assessmentAccessId')?ids[0]:null;
}
export type AssessmentAccess={state:'available';assessmentEnabled:false;accessId:string;grantId:string;candidateId:string;language:string;checkedAt:string;receiptUntil:string;canWrite:boolean};
export function parseAssessmentAccess(v:any,accessId:string,now=Date.now()):AssessmentAccess|null{
 if(!exact(v,['state','assessmentEnabled','accessId','grantId','candidateId','language','checkedAt','receiptUntil','canWrite'])||v.state!=='available'||v.assessmentEnabled!==false||!id(accessId)||v.accessId!==accessId||!id(v.grantId)||!id(v.candidateId)||!workerUiLanguages.some(x=>x.code===v.language)||typeof v.canWrite!=='boolean'||!Number.isFinite(now)||typeof v.checkedAt!=='string'||typeof v.receiptUntil!=='string')return null;
 const t=Date.parse(v.checkedAt),end=Date.parse(v.receiptUntil);
 if(!Number.isFinite(t)||!Number.isFinite(end)||t>now+5000||t<=now-60000||end<=Math.max(t,now))return null;
 return {state:'available',assessmentEnabled:false,accessId,grantId:v.grantId,candidateId:v.candidateId,language:v.language,checkedAt:v.checkedAt,receiptUntil:v.receiptUntil,canWrite:v.canWrite};
}

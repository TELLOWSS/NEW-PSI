import {deploymentId} from './scenarioDeploymentCandidate';
import {reviewStamp} from './scenarioDeploymentReview';
export type LinkScope={site:string;releaseId:string;candidateId:string};
export type LinkRecord={id:string;issuedAt:string;expiresAt:string};
export type LinkTarget={workerId:string;name:string;workerCode:string;link:LinkRecord|null};
export type LinkPage={siteId:string;releaseId:string;candidateId:string;checkedAt:string;startsAt:string;canIssue:boolean;rows:LinkTarget[];nextAfter:string|null;assessmentEnabled:false};
export type LinkPending=LinkScope&{requestId:string;workerId:string;id:string}&({action:'issue';expiresAt:string}|{action:'revoke'});
const text=(s:any)=>typeof s==='string'&&s.trim().length>0&&s.length<=200;
export function parseLinkPage(d:any,s:LinkScope,after:string|null,now=Date.now()):LinkPage|null{
 if(d?.siteId!==s.site||d.releaseId!==s.releaseId||d.candidateId!==s.candidateId||d.assessmentEnabled!==false||!reviewStamp(d.checkedAt)||!reviewStamp(d.startsAt)||typeof d.canIssue!=='boolean'||!Array.isArray(d.rows)||d.rows.length>100)return null;
 const checked=Date.parse(d.checkedAt),starts=Date.parse(d.startsAt);
 if(checked<=now-60000||checked>now+5000||d.canIssue&&starts<=Math.max(now,checked))return null;
 const rows:LinkTarget[]=[],ids=new Set<string>();let previous=after;
 for(const r of d.rows){
  if(!deploymentId(r?.workerId)||(previous!==null&&r.workerId<=previous)||!text(r.name)||!text(r.workerCode))return null;
  const l=r.link;
  if(l!==null&&(!deploymentId(l?.id)||ids.has(l.id)||!reviewStamp(l.issuedAt)||!reviewStamp(l.expiresAt)||Date.parse(l.issuedAt)>checked||Date.parse(l.expiresAt)<=Math.max(checked,now)||Date.parse(l.expiresAt)>starts||Date.parse(l.expiresAt)<=Date.parse(l.issuedAt)||Date.parse(l.expiresAt)-Date.parse(l.issuedAt)>86400000))return null;
  if(l)ids.add(l.id);previous=r.workerId;rows.push({workerId:r.workerId,name:r.name,workerCode:r.workerCode,link:l===null?null:{id:l.id,issuedAt:l.issuedAt,expiresAt:l.expiresAt}});
 }
 if(d.nextAfter!==null&&(rows.length!==100||d.nextAfter!==previous))return null;
 return {siteId:s.site,releaseId:s.releaseId,candidateId:s.candidateId,checkedAt:d.checkedAt,startsAt:d.startsAt,canIssue:d.canIssue,rows,nextAfter:d.nextAfter,assessmentEnabled:false};
}
export function validLinkPending(p:any,site:string,releaseId:string):p is LinkPending{
 if(!p||p.site!==site||p.releaseId!==releaseId||!deploymentId(p.candidateId)||!deploymentId(p.requestId)||!deploymentId(p.workerId)||!deploymentId(p.id)||!['issue','revoke'].includes(p.action))return false;
 const keys=['action','candidateId','id','releaseId','requestId','site','workerId',...(p.action==='issue'?['expiresAt']:[])].sort();
 return JSON.stringify(Object.keys(p).sort())===JSON.stringify(keys)&&(p.action==='revoke'||(reviewStamp(p.expiresAt)&&new Date(p.expiresAt).toISOString()===p.expiresAt));
}
export function linkBody(p:LinkPending,receipt=false){
 return {action:receipt?'receipt-'+p.action:p.action,id:p.id,workerId:p.workerId,...(p.action==='issue'?{expiresAt:p.expiresAt}:{})};
}
export function validLinkAck(a:any,p:LinkPending):boolean{
 if(a?.id!==p.id||a.assessmentEnabled!==false)return false;
 if(p.action==='revoke')return a.state==='revoked'&&reviewStamp(a.revokedAt);
 return a.state==='issued'&&reviewStamp(a.issuedAt)&&reviewStamp(a.expiresAt)&&Date.parse(a.expiresAt)===Date.parse(p.expiresAt)&&Date.parse(a.issuedAt)<Date.parse(a.expiresAt)&&Date.parse(a.expiresAt)-Date.parse(a.issuedAt)<=86400000;
}
export function linkReceipt(a:any,p:LinkPending):'received'|'not_confirmed'|null{
 if(a?.id!==p.id||a.action!==p.action||a.assessmentEnabled!==false||a.verification!=='self_exact'||!reviewStamp(a.checkedAt))return null;
 if(a.state==='not_confirmed'&&a.receivedAt===null)return 'not_confirmed';
 if(a.state==='received'&&reviewStamp(a.receivedAt)&&Date.parse(a.receivedAt)<=Date.parse(a.checkedAt))return 'received';
 return null;
}

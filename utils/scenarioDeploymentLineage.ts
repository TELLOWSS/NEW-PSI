import {scenarioDimension,type ScenarioDimension} from './safetyScenarioRubric.js';
export type DeploymentLineageScope={siteId:string;releaseId:string;id:string;dimension?:ScenarioDimension};
export type DeploymentLineageRow={id:string;scenarioId:string;previousCandidateId:string|null;createdAt:string;approvedAt:string|null;withdrawnAt:string|null;holdReason:string|null;heldAt:string|null;state:'pending'|'approve'|'revoke'};
export type DeploymentLineage={siteId:string;releaseId:string;id:string;dimension:ScenarioDimension;assessmentEnabled:false;verification:'metadata_only';rows:DeploymentLineageRow[]};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const stamp=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(v)&&Number.isFinite(Date.parse(v));
// Compare UTC instants including PostgreSQL microseconds rather than losing precision in Date.parse.
const instant=(v:string)=>Date.parse(v)*1000+Number(((v.match(/\.(\d+)/)?.[1]||'').padEnd(6,'0')).slice(3,6));
const reasons=['canonical_withdrawn','canonical_held','localization_withdrawn','localization_held','snapshot_recheck_failed','worker_account_changed','education_release_revoked'];
export function parseDeploymentLineage(d:any,s:DeploymentLineageScope):DeploymentLineage|null{
 if(!d||d.siteId!==s.siteId||d.releaseId!==s.releaseId||d.id!==s.id||!scenarioDimension(d.dimension)||(s.dimension!==undefined&&d.dimension!==s.dimension)||d.assessmentEnabled!==false||d.verification!=='metadata_only'||!Array.isArray(d.rows)||d.rows.length<1||d.rows.length>200)return null;
 const rows:DeploymentLineageRow[]=[],seen=new Set<string>();
 for(const r of d.rows){
  if(!r||!uuid(r.id)||seen.has(r.id)||!uuid(r.scenarioId)||!stamp(r.createdAt)||!(r.approvedAt===null||stamp(r.approvedAt))||!(r.withdrawnAt===null||stamp(r.withdrawnAt))||!(r.holdReason===null?r.heldAt===null:reasons.includes(r.holdReason)&&stamp(r.heldAt)&&r.approvedAt!==null))return null;
  const created=instant(r.createdAt),approved=r.approvedAt===null?null:instant(r.approvedAt),withdrawn=r.withdrawnAt===null?null:instant(r.withdrawnAt),held=r.heldAt===null?null:instant(r.heldAt);
  if((approved!==null&&approved<created)||(withdrawn!==null&&(withdrawn<created||(approved!==null&&withdrawn<approved)))||(held!==null&&(approved===null||held<approved||(withdrawn!==null&&held>withdrawn)))||r.state!==(withdrawn!==null?'revoke':approved!==null?'approve':'pending'))return null;
  const prev=rows[rows.length-1];if(!prev?r.previousCandidateId!==null:r.previousCandidateId!==prev.id||prev.withdrawnAt===null||instant(prev.createdAt)>=created||instant(prev.withdrawnAt)>created)return null;
  seen.add(r.id);rows.push({id:r.id,scenarioId:r.scenarioId,previousCandidateId:r.previousCandidateId,createdAt:r.createdAt,approvedAt:r.approvedAt,withdrawnAt:r.withdrawnAt,holdReason:r.holdReason,heldAt:r.heldAt,state:r.state});
 }
 return seen.has(s.id)?{siteId:s.siteId,releaseId:s.releaseId,id:s.id,dimension:d.dimension,assessmentEnabled:false,verification:'metadata_only',rows}:null;
}

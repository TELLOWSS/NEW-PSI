import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
import {CREATOR_EMERGENCY_ACTIONS} from './creatorEmergencyPolicy.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const invalid=():never=>{throw new TenantAccessError(400,'CREATOR_INPUT','비상권한 요청 내용을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'CREATOR_UNAVAILABLE','제작자 통제센터를 사용할 수 없습니다. 운영 승인을 확인하세요.');};
const text=(v:unknown,min:number,max:number):string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max?v.trim():invalid();
const actions=new Set<string>(CREATOR_EMERGENCY_ACTIONS);
const system=new Set(['maintenance_enable','maintenance_disable','feature_pause','feature_resume','rollback_request']);
export default async function creatorControl(req:any,res:any){
 if(process.env.PSI_CREATOR_CONTROL_ENABLED!=='true')return res.status(503).json({ok:false,code:'CREATOR_DISABLED',message:'제작자 통제센터는 아직 운영 승인되지 않았습니다.'});
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>k!=='resource')||req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
  const c=await authenticateTenantUser(req);
  let op='list',params:any={p_op:'list'};
  if(req.method==='POST'){
   const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
   if(!raw||Buffer.byteLength(raw)>6000)return invalid();
   let b:any;try{b=JSON.parse(raw)}catch{return invalid()}
   if(!b||typeof b!=='object'||Array.isArray(b)||!['request','approve','revoke','diagnose','execute','audit'].includes(b.operation))return invalid();
   op=b.operation;params={p_op:op,p_id:key(b.id)};
   if(op==='request'){
    if(Object.keys(b).some(k=>!['operation','id','kind','tenantId','action','incident','reason','targetKind','targetId','restoreOf','recoveryRef','recoveryDigest','recoveryDestination'].includes(k))||!['system','tenant'].includes(b.kind)||!actions.has(b.action)||system.has(b.action)!==(b.kind==='system')||(b.kind==='system'&&b.tenantId!==undefined))return invalid();
    Object.assign(params,{p_kind:b.kind,p_tenant:b.kind==='tenant'?key(b.tenantId):null,p_action:b.action,p_incident:text(b.incident,3,100),p_reason:text(b.reason,10,1000)});
    if(['account_suspend','account_restore'].includes(b.action)){
     if(b.kind!=='tenant'||!['tenant','site','account'].includes(b.targetKind))return invalid();
     const targetId=key(b.targetId);
     if(b.targetKind==='tenant'&&targetId!==params.p_tenant)return invalid();
     if(b.action==='account_suspend'&&b.restoreOf!==undefined)return invalid();
     Object.assign(params,{p_target_kind:b.targetKind,p_target_id:targetId,p_restore_of:b.action==='account_restore'?key(b.restoreOf):null});
    }else if(b.targetKind!==undefined||b.targetId!==undefined||b.restoreOf!==undefined)return invalid();
    if(['backup_verify','restore_request','rollback_request'].includes(b.action)){
     const rollback=b.action==='rollback_request',restore=b.action==='restore_request';
     if(typeof b.recoveryRef!=='string'||!(rollback?/^dpl_[A-Za-z0-9]{10,80}$/:/^[A-Za-z0-9_.:-]{3,100}$/).test(b.recoveryRef)||typeof b.recoveryDigest!=='string'||!(rollback?/^[0-9a-f]{40}$/:/^[0-9a-f]{64}$/).test(b.recoveryDigest))return invalid();
     if(rollback?(typeof b.recoveryDestination!=='string'||!/^prj_[A-Za-z0-9]{10,80}$/.test(b.recoveryDestination)):restore?(typeof b.recoveryDestination!=='string'||!(/^[a-z0-9]{20}$/).test(b.recoveryDestination)):b.recoveryDestination!==undefined)return invalid();
     Object.assign(params,{p_recovery_ref:b.recoveryRef,p_recovery_digest:b.recoveryDigest,p_recovery_destination:b.recoveryDestination??null});
    }else if(b.recoveryRef!==undefined||b.recoveryDigest!==undefined||b.recoveryDestination!==undefined)return invalid();
   }else if(Object.keys(b).some(k=>!['operation','id'].includes(k)))return invalid();
  }
  const {data,error}=await c.client.rpc('psi_creator_control',params);
  if(error){
   if(error.code==='42501')throw new TenantAccessError(403,'CREATOR_FORBIDDEN','등록된 통제권한, 독립 승인, 세션 및 최근 5분 이내 OTP 재인증을 확인하세요.');
   if(error.code==='23505')throw new TenantAccessError(409,'CREATOR_CONFLICT','이미 다른 내용으로 접수된 요청입니다.');
   if(['22023','23514','23502'].includes(error.code))return invalid();return unavailable();
  }
  if(op==='list'){
   if(!data||!Array.isArray(data.commandPauses)||data.commandPauses.length>2||!['creator','approver'].includes(data.role)||!Array.isArray(data.scopes)||data.scopes.length>200||!Array.isArray(data.requests)||data.requests.length>100)return unavailable();
   return res.status(200).json({ok:true,result:{role:data.role,scopes:data.scopes,requests:data.requests,commandPauses:data.commandPauses}});
  }
  const states:Record<string,string>={request:'request_recorded',approve:'approved_not_executed',revoke:'revoked',diagnose:'diagnosed',execute:'control_recorded',audit:'audit_read'};
  if(!data||data.id!==params.p_id||data.state!==states[op])return unavailable();
  if(op==='approve'&&(typeof data.expiresAt!=='string'||!Number.isFinite(Date.parse(data.expiresAt))))return unavailable();
  if(op==='diagnose'&&(!data.diagnostic||!['activeSites','equipmentChecks','pendingReview'].every(k=>Number.isSafeInteger(data.diagnostic[k])&&data.diagnostic[k]>=0)))return unavailable();
  if(op==='audit'){
   if(!Array.isArray(data.events)||data.events.length>100)return unavailable();
   const events=data.events.map((e:any)=>{
    if(!e||typeof e.id!=='string'||!uuid.test(e.id)||typeof e.actor_id!=='string'||!uuid.test(e.actor_id)||!['requested','approved','revoked','diagnosed','control_executed'].includes(e.event)||typeof e.recorded_at!=='string'||!Number.isFinite(Date.parse(e.recorded_at)))return unavailable();
    return {id:e.id,actor_id:e.actor_id,event:e.event,recorded_at:e.recorded_at};
   });
   return res.status(200).json({ok:true,result:{id:data.id,state:data.state,events}});
  }
  if(op==='execute'&&(!['maintenance','feature','target'].includes(data.mode)||!['pause','resume'].includes(data.operation)||typeof data.executedAt!=='string'||!Number.isFinite(Date.parse(data.executedAt))||(data.operation==='pause'?(typeof data.pauseUntil!=='string'||!Number.isFinite(Date.parse(data.pauseUntil))):data.pauseUntil!==null)||!Array.isArray(data.commandPauses)||data.commandPauses.length>2))return unavailable();
  return res.status(200).json({ok:true,result:{id:data.id,state:data.state,...(op==='execute'?{mode:data.mode,operation:data.operation,executedAt:data.executedAt,pauseUntil:data.pauseUntil,commandPauses:data.commandPauses}:{}),...(op==='approve'?{expiresAt:data.expiresAt}:{}),...(op==='diagnose'?{diagnostic:{activeSites:data.diagnostic.activeSites,equipmentChecks:data.diagnostic.equipmentChecks,pendingReview:data.diagnostic.pendingReview}}:{})}});
 }catch(e){return sendTenantError(res,e)}
}

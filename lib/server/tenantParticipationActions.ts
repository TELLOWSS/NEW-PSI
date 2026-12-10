import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid=():never=>{throw new TenantAccessError(400,'RISK_ACTION_INPUT','대상 및 조치 내용을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'RISK_ACTION_UNAVAILABLE','서버 조치 기록을 확인하지 못했습니다.');};
const id=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const timestamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const actions=['report','confirm','return','reopen'];
const states=['pending','reported','confirmed','returned'];
const stateFor=(a:string)=>a==='report'?'reported':a==='confirm'?'confirmed':'returned';
const bounded=(v:unknown,min:number,max:number):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
function fail(e:any):never{if(e?.code==='42501')throw new TenantAccessError(403,'RISK_ACTION_FORBIDDEN','배정 현장 및 조치 권한을 확인하세요.');if(e?.code==='55000')throw new TenantAccessError(503,'RISK_ACTION_PAUSED','통합집계가 일시 제한되었습니다. 현장별 조치 업무는 계속 이용하세요.');if(['40001','23505'].includes(e?.code))throw new TenantAccessError(409,'RISK_ACTION_CONFLICT','조치 이력이 변경되었거나 동일 요청 내용이 다릅니다. 기존 접수번호를 확인하세요.');if(e?.code==='22023')return invalid();return unavailable();}
export default async function tenantParticipationActions(req:any,res:any){
 if(!['PSI_ENTERPRISE_PARTICIPATION_ACTIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'RISK_ACTION_NOT_READY',message:'위험응답 조치 기능은 아직 운영 승인되지 않았습니다.'});
 const overview=req.query?.resource==='participation-action-overview';
 if(!(overview?['GET']:['GET','POST']).includes(req.method)){res.setHeader('Allow',overview?'GET':'GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>!(overview?['resource']:['resource','site','releaseId',...(req.method==='GET'?['responseId']:[])]).includes(k)))return invalid();
  const c=await authenticateTenantUser(req);
  if(overview){
   if(req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
   const {data,error}=await c.client.rpc('psi_enterprise_participation_action_overview',{});if(error)fail(error);
   if(!data||!timestamp(data.asOf)||!count(data.restrictedSites)||!Array.isArray(data.rows)||data.rows.length>200)return unavailable();
   const rows=data.rows.map((r:any)=>{
    const keys=['response_count','high_count','pending_count','reported_count','returned_count','confirmed_count','high_unconfirmed'];
    if(!r||typeof r.tenant_id!=='string'||!uuid.test(r.tenant_id)||typeof r.site_id!=='string'||!uuid.test(r.site_id)||!['hq','executive'].includes(r.work_role)||typeof r.tenant_name!=='string'||typeof r.site_name!=='string'||!keys.every(k=>count(r[k]))||r.response_count!==r.pending_count+r.reported_count+r.returned_count+r.confirmed_count||r.high_count>r.response_count||r.high_unconfirmed>Math.min(r.high_count,r.response_count-r.confirmed_count))return unavailable();
    return {tenant_id:r.tenant_id,site_id:r.site_id,work_role:r.work_role,tenant_name:r.tenant_name,site_name:r.site_name,response_count:r.response_count,high_count:r.high_count,pending_count:r.pending_count,reported_count:r.reported_count,returned_count:r.returned_count,confirmed_count:r.confirmed_count,high_unconfirmed:r.high_unconfirmed};
   });
   if(new Set(rows.map((r:any)=>r.tenant_id+':'+r.site_id)).size!==rows.length)return unavailable();
   return res.status(200).json({ok:true,result:{asOf:data.asOf,restrictedSites:data.restrictedSites,rows}});
  }
  const tenant=id(req.headers?.['x-psi-tenant-id']),site=id(req.query?.site),release=id(req.query?.releaseId);
  if(req.method==='GET'){
   const response=req.query?.responseId===undefined?null:id(req.query.responseId);
   const {data,error}=await c.client.rpc('psi_enterprise_participation_action_read',{p_tenant:tenant,p_site:site,p_release:release,p_response:response});if(error)fail(error);
   if(!data||!['field','hq'].includes(data.role))return unavailable();
   const list=response?data.history:data.rows;if(!Array.isArray(list)||list.length>(response?100:200))return unavailable();
   const rows=list.map((r:any)=>{
    if(!r||!count(r.revision)||!states.includes(r.state))return unavailable();
    if(response){if(r.revision<1||!actions.includes(r.action)||stateFor(r.action)!==r.state||!bounded(r.note,10,2000)||!timestamp(r.occurred_at))return unavailable();return {revision:r.revision,action:r.action,state:r.state,note:r.note,occurred_at:r.occurred_at};}
    if(typeof r.response_id!=='string'||!uuid.test(r.response_id)||!['high','medium','low'].includes(r.grade)||!timestamp(r.received_at)||(r.revision===0)!==(r.state==='pending')||!bounded(r.task,2,500)||![r.hazard,r.measure,r.commitment].every(v=>bounded(v,2,1000)))return unavailable();
    return {response_id:r.response_id,task:r.task,hazard:r.hazard,grade:r.grade,measure:r.measure,commitment:r.commitment,received_at:r.received_at,state:r.state,revision:r.revision};
   });
   if(new Set(rows.map((r:any)=>response?r.revision:r.response_id)).size!==rows.length)return unavailable();
   return res.status(200).json({ok:true,result:{role:data.role,[response?'history':'rows']:rows}});
  }
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(!raw||Buffer.byteLength(raw)>10000)return invalid();
  let b:any;try{b=JSON.parse(raw)}catch{return invalid();}
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['responseId','requestId','expected','action','note'].includes(k))||!actions.includes(b.action)||!count(b.expected)||b.expected>=1000000||!bounded(b.note,10,2000))return invalid();
  const response=id(b.responseId),request=id(b.requestId);
  const {data,error}=await c.client.rpc('psi_enterprise_participation_action_write',{p_tenant:tenant,p_site:site,p_release:release,p_response:response,p_request:request,p_expected:b.expected,p_action:b.action,p_note:b.note.trim()});if(error)fail(error);
  if(data?.responseId!==response||data?.requestId!==request||data?.revision!==b.expected+1||data?.state!==stateFor(b.action)||!timestamp(data.receivedAt))return unavailable();
  return res.status(200).json({ok:true,result:{responseId:response,requestId:request,revision:data.revision,state:data.state,receivedAt:data.receivedAt}});
 }catch(e){return sendTenantError(res,e);}
}

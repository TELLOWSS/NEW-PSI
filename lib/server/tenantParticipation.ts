import {authenticateTenantUser,requireTenantContext,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid=():never=>{throw new TenantAccessError(400,'PARTICIPATION_INPUT','참여 대상 및 응답 내용을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'PARTICIPATION_UNAVAILABLE','서버 참여기록을 확인할 수 없습니다.');};
const id=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const text=(v:unknown,max:number):string=>typeof v==='string'&&v.trim().length>=2&&v.length<=max?v.trim():invalid();
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function fail(e:any):never{if(e?.code==='42501')throw new TenantAccessError(403,'PARTICIPATION_FORBIDDEN','배정된 개인계정·교육·현장을 확인하세요.');if(e?.code==='55000')throw new TenantAccessError(503,'PARTICIPATION_PAUSED','통합집계가 일시 제한되었습니다.');if(['23505','23514','40001'].includes(e?.code))throw new TenantAccessError(409,'PARTICIPATION_CONFLICT','기존 접수 또는 대상 배정을 확인하세요.');if(e?.code==='22023')return invalid();return unavailable();}
export default async function tenantParticipation(req:any,res:any){
 if(!['PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'PARTICIPATION_NOT_READY',message:'근로자 참여 서버 기능은 아직 운영 승인되지 않았습니다.'});
 const resource=req.query?.resource,bind=resource==='participation-bind',worker=resource==='worker-participation';
 if(!(bind?['POST']:worker?['GET','POST']:['GET']).includes(req.method)){res.setHeader('Allow',bind?'POST':worker?'GET, POST':'GET');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>!['resource',...(worker?['releaseId','workerId']:bind?[]:['site'])].includes(k)))return invalid();
  let b:any={};if(req.method==='POST'){const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(!raw||Buffer.byteLength(raw)>16000)return invalid();try{b=JSON.parse(raw)}catch{return invalid();}if(!b||typeof b!=='object'||Array.isArray(b))return invalid();}
  if(bind){
   if(Object.keys(b).some(k=>!['siteId','releaseId'].includes(k)))return invalid();
   const c=await requireTenantContext(req,['owner','admin']),site=id(b.siteId),release=id(b.releaseId);
   const {data,error}=await c.client.rpc('psi_enterprise_participation_bind',{p_tenant:c.tenantId,p_site:site,p_release:release});
   if(error)fail(error);
   if(data?.releaseId!==release||data?.siteId!==site||data?.state!=='bound'||!count(data.targetCount)||data.targetCount<1||data.targetCount>200)return unavailable();
   return res.status(200).json({ok:true,result:{releaseId:release,siteId:site,state:'bound',targetCount:data.targetCount}});
  }
  const c=await authenticateTenantUser(req);
  if(worker){
   if(req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
   const release=id(req.query?.releaseId),workerId=id(req.query?.workerId);
   const params:any={p_release:release,p_worker:workerId};
   if(req.method==='POST'){
    if(Object.keys(b).some(k=>!['requestId','task','hazard','grade','measure','commitment'].includes(k))||!['high','medium','low'].includes(b.grade))return invalid();
    Object.assign(params,{p_request:id(b.requestId),p_task:text(b.task,500),p_hazard:text(b.hazard,1000),p_grade:b.grade,p_measure:text(b.measure,1000),p_commitment:text(b.commitment,1000)});
   }
   const {data,error}=await c.client.rpc('psi_enterprise_participation_worker',params);if(error)fail(error);
   if(data?.state==='received'&&typeof data.requestId==='string'&&uuid.test(data.requestId)&&date(data.receivedAt)&&(req.method==='GET'||data.requestId===params.p_request))return res.status(200).json({ok:true,result:{state:'received',requestId:data.requestId,receivedAt:data.receivedAt}});
   if(req.method==='GET'&&['open','not_enabled'].includes(data?.state))return res.status(200).json({ok:true,result:{state:data.state}});
   return unavailable();
  }
  const tenant=id(req.headers?.['x-psi-tenant-id']),site=id(req.query?.site);
  const {data,error}=await c.client.rpc('psi_enterprise_participation_summary',{p_tenant:tenant,p_site:site});if(error)fail(error);
  if(!data||!['field','hq','executive'].includes(data.role)||!date(data.asOf)||!Array.isArray(data.rows)||data.rows.length>100)return unavailable();
  const rows=data.rows.map((r:any)=>{if(!r||typeof r.release_id!=='string'||!uuid.test(r.release_id)||typeof r.title!=='string'||!date(r.expires_at)||typeof r.revoked!=='boolean'||!count(r.target_count)||r.target_count<1||r.target_count>200||!count(r.received_count)||r.received_count>r.target_count||!count(r.high_count)||r.high_count>r.received_count)return unavailable();return {release_id:r.release_id,title:r.title,expires_at:r.expires_at,revoked:r.revoked,target_count:r.target_count,received_count:r.received_count,high_count:r.high_count};});
  if(new Set(rows.map((r:any)=>r.release_id)).size!==rows.length)return unavailable();
  return res.status(200).json({ok:true,result:{role:data.role,asOf:data.asOf,rows}});
 }catch(e){return sendTenantError(res,e);}
}

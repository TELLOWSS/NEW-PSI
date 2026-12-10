import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const unavailable=():never=>{throw new TenantAccessError(503,'COMMAND_UNAVAILABLE','본사 서버 현황을 확인할 수 없습니다. 기존 수치를 현재 현황으로 표시하지 않습니다.');};
const invalid=():never=>{throw new TenantAccessError(400,'COMMAND_INPUT','알림 확인 요청을 점검하세요.');};
function fail(e:any):never{
 if(e?.code==='55000')throw new TenantAccessError(503,'COMMAND_TEMPORARILY_PAUSED','통합관제 및 알림 확인 기능이 일시 중지되었습니다. 현장별 업무함의 증빙 등록·조회·본사 검토는 계속 이용하세요.');
 if(e?.code==='42501')throw new TenantAccessError(403,'COMMAND_FORBIDDEN','현재 배정된 본사 권한을 확인하세요.');
 return unavailable();
}
export default async function tenantEquipmentCommand(req:any,res:any){
 if(!['PSI_ENTERPRISE_EQUIPMENT_COMMAND_ENABLED','PSI_ENTERPRISE_EQUIPMENT_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'COMMAND_NOT_READY',message:'본사 서버 통합관제는 아직 운영 승인되지 않았습니다.'});
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>k!=='resource')||req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
  const c=await authenticateTenantUser(req);
  if(req.method==='GET'){
   const {data,error}=await c.client.rpc('psi_enterprise_equipment_command_snapshot',{});
   if(error)fail(error);
   if(!data||!date(data.asOf)||!count(data.unreadTotal)||(data.restrictedSites!==undefined&&!count(data.restrictedSites))||!Array.isArray(data.sites)||data.sites.length>200||!Array.isArray(data.notices)||data.notices.length>50)return unavailable();
   const sites=data.sites.map((s:any)=>{
    if(!s||!validId(s.tenant_id)||!validId(s.site_id)||!['hq','executive'].includes(s.work_role)||typeof s.tenant_name!=='string'||typeof s.site_name!=='string'||!['submitted','returned','reviewed','unread'].every(k=>count(s[k]))||(s.work_role==='executive'&&s.unread!==0))return unavailable();
    return {tenant_id:s.tenant_id,site_id:s.site_id,tenant_name:s.tenant_name,site_name:s.site_name,work_role:s.work_role,submitted:s.submitted,returned:s.returned,reviewed:s.reviewed,unread:s.unread};
   });
   const scopes=new Map<string,string>(sites.map((s:any):[string,string]=>[s.tenant_id+':'+s.site_id,s.work_role]));
   if(scopes.size!==sites.length||sites.reduce((n:number,s:any)=>n+s.unread,0)!==data.unreadTotal||data.notices.length!==Math.min(data.unreadTotal,50))return unavailable();
   const notices=data.notices.map((n:any)=>{
    if(!n||!validId(n.tenant_id)||!validId(n.site_id)||!validId(n.check_id)||!validId(n.request_id)||!count(n.revision)||n.revision<1||!date(n.received_at)||scopes.get(n.tenant_id+':'+n.site_id)!=='hq')return unavailable();
    return {tenant_id:n.tenant_id,site_id:n.site_id,check_id:n.check_id,request_id:n.request_id,revision:n.revision,received_at:n.received_at};
   });
   if(new Set(notices.map((n:any)=>n.tenant_id+':'+n.site_id+':'+n.request_id)).size!==notices.length)return unavailable();
   return res.status(200).json({ok:true,result:{asOf:data.asOf,sites,notices,unreadTotal:data.unreadTotal,...(data.restrictedSites!==undefined?{restrictedSites:data.restrictedSites}:{})}});
  }
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!raw||Buffer.byteLength(raw)>2048)return invalid();
  let b:any;try{b=JSON.parse(raw)}catch{return invalid()}
  if(!b||Object.keys(b).some(k=>!['tenantId','siteId','requestId'].includes(k))||!validId(b.tenantId)||!validId(b.siteId)||!validId(b.requestId))return invalid();
  const tenantId=b.tenantId.toLowerCase(),siteId=b.siteId.toLowerCase(),requestId=b.requestId.toLowerCase();
  const {data,error}=await c.client.rpc('psi_enterprise_equipment_notice_ack',{p_tenant:tenantId,p_site:siteId,p_request:requestId});
  if(error)fail(error);
  if(data?.tenantId!==tenantId||data?.siteId!==siteId||data?.requestId!==requestId||!date(data.readAt))return unavailable();
  return res.status(200).json({ok:true,result:{tenantId,siteId,requestId,readAt:data.readAt}});
 }catch(e){return sendTenantError(res,e)}
}

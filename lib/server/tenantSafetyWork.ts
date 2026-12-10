import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds=['risk','tbm','education'],states=['submitted','returned','reviewed'],actions=['submit','resubmit','return','review'];
const invalid=():never=>{throw new TenantAccessError(400,'SAFETY_WORK_INPUT','현장, 업무 유형, 날짜 및 기록 내용을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'SAFETY_WORK_UNAVAILABLE','서버 자료 또는 접수 결과를 확인하지 못했습니다. 동일 요청을 다시 확인하세요.');};
const key=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='2000-01-01'&&v<='2100-12-31'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const note=(v:unknown,max:number):string=>typeof v==='string'&&v.trim().length>=2&&v.length<=max?v.trim():invalid();
const stateFor=(a:string)=>a==='return'?'returned':a==='review'?'reviewed':'submitted';
function fail(e:any):never{
 if(e?.code==='42501')throw new TenantAccessError(403,'SAFETY_WORK_FORBIDDEN','배정된 현장과 업무권한을 확인하세요.');
 if(e?.code==='55000')throw new TenantAccessError(503,'SAFETY_WORK_PAUSED','통합관제가 일시 제한되었습니다. 현장별 업무함은 계속 이용하세요.');
 if(['23505','40001'].includes(e?.code))throw new TenantAccessError(409,'SAFETY_WORK_CONFLICT','기록이 변경되었거나 동일 요청의 내용이 다릅니다. 서버 기록을 확인하세요.');
 if(['22023','22007','22008','23514'].includes(e?.code))return invalid();
 return unavailable();
}
export default async function tenantSafetyWork(req:any,res:any){
 if(!['PSI_ENTERPRISE_SAFETY_WORK_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED','PSI_ENTERPRISE_EQUIPMENT_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'SAFETY_WORK_NOT_READY',message:'위험성평가·TBM·교육 서버 업무기록은 아직 운영 승인되지 않았습니다.'});
 const overview=req.query?.resource==='safety-work-overview';
 if(!(overview?['GET']:['GET','POST']).includes(req.method)){res.setHeader('Allow',overview?'GET':'GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>!(overview?['resource']:['resource','site',...(req.method==='GET'?['id']:[])]).includes(k)))return invalid();
  if(overview&&req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
  const c=await authenticateTenantUser(req);
  if(overview){
   const {data,error}=await c.client.rpc('psi_enterprise_safety_work_overview',{});
   if(error)fail(error);
   if(!data||!stamp(data.asOf)||!count(data.restrictedSites)||!Array.isArray(data.rows)||data.rows.length>600)return unavailable();
   const seen=new Set<string>(),groups=new Map<string,number>();
   const rows=data.rows.map((r:any)=>{
    if(!r||typeof r.tenant_id!=='string'||!uuid.test(r.tenant_id)||typeof r.site_id!=='string'||!uuid.test(r.site_id)||!['hq','executive'].includes(r.work_role)||typeof r.tenant_name!=='string'||typeof r.site_name!=='string'||!kinds.includes(r.category)||!['submitted','returned','reviewed'].every(k=>count(r[k])))return unavailable();
    const scope=r.tenant_id+':'+r.site_id,tag=scope+':'+r.category;
    if(seen.has(tag))return unavailable();seen.add(tag);groups.set(scope,(groups.get(scope)||0)+1);
    return {tenant_id:r.tenant_id,site_id:r.site_id,work_role:r.work_role,tenant_name:r.tenant_name,site_name:r.site_name,category:r.category,submitted:r.submitted,returned:r.returned,reviewed:r.reviewed};
   });
   if([...groups.values()].some(n=>n!==3))return unavailable();
   return res.status(200).json({ok:true,result:{asOf:data.asOf,restrictedSites:data.restrictedSites,rows}});
  }
  const tenant=key(req.headers?.['x-psi-tenant-id']),site=key(req.query?.site);
  if(req.method==='GET'){
   const id=req.query?.id===undefined?null:key(req.query.id);
   const {data,error}=await c.client.rpc('psi_enterprise_safety_work_read',{p_tenant:tenant,p_site:site,p_id:id});
   if(error)fail(error);
   if(!data||!['field','hq'].includes(data.role))return unavailable();
   const rows=id?data.history:data.records;
   if(!Array.isArray(rows)||rows.length>100)return unavailable();
   const records=rows.map((r:any)=>{
    if(!r||!count(r.revision)||r.revision<1||!states.includes(r.state))return unavailable();
    if(id){
     if(!actions.includes(r.action)||stateFor(r.action)!==r.state||!stamp(r.received_at)||typeof r.note!=='string'||r.note.length>4000)return unavailable();
     return {revision:r.revision,state:r.state,action:r.action,note:r.note,received_at:r.received_at};
    }
    if(typeof r.id!=='string'||!uuid.test(r.id)||!kinds.includes(r.category)||!day(r.work_date)||typeof r.title!=='string'||r.title.length>160||!stamp(r.created_at))return unavailable();
    return {id:r.id,category:r.category,work_date:r.work_date,title:r.title,state:r.state,revision:r.revision,created_at:r.created_at};
   });
   if(new Set(records.map((r:any)=>id?r.revision:r.id)).size!==records.length)return unavailable();
   return res.status(200).json({ok:true,result:{role:data.role,[id?'history':'records']:records}});
  }
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!raw||Buffer.byteLength(raw)>20000)return invalid();
  let b:any;try{b=JSON.parse(raw)}catch{return invalid();}
  if(!b||typeof b!=='object'||Array.isArray(b)||!actions.includes(b.action)||!count(b.expected)||b.expected>=2147483647)return invalid();
  const submit=b.action==='submit';
  if(Object.keys(b).some(k=>!['id','requestId','expected','action','note',...(submit?['category','workDate','title']:[])].includes(k)))return invalid();
  if(submit&&(b.expected!==0||!kinds.includes(b.category)||!day(b.workDate)))return invalid();
  const id=key(b.id),requestId=key(b.requestId);
  const {data,error}=await c.client.rpc('psi_enterprise_safety_work_write',{p_tenant:tenant,p_site:site,p_id:id,p_request:requestId,p_expected:b.expected,p_action:b.action,p_category:submit?b.category:null,p_date:submit?b.workDate:null,p_title:submit?note(b.title,160):null,p_note:note(b.note,4000)});
  if(error)fail(error);
  if(data?.id!==id||data?.requestId!==requestId||data?.revision!==b.expected+1||data?.state!==stateFor(b.action)||!stamp(data.receivedAt))return unavailable();
  return res.status(200).json({ok:true,result:{id,requestId,revision:data.revision,state:data.state,receivedAt:data.receivedAt}});
 }catch(e){return sendTenantError(res,e);}
}

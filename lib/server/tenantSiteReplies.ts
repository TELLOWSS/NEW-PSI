import {requireTenantContext,sendTenantError,TenantAccessError} from './tenantAuth.js';

const bad=():never=>{throw new TenantAccessError(400,'REPLY_INPUT','현장과 제출 내용을 확인하세요.');};
const uuid=(value:unknown)=>typeof value==='string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value)?value:bad();

export default async function tenantSiteReplies(req:any,res:any) {
 if(process.env.PSI_ROLE_HANDOFF_ENABLED!=='true'||process.env.PSI_SITE_REPLIES_ENABLED!=='true'){
   return res.status(503).json({ok:false,code:'REPLIES_NOT_READY',message:'현장 회신함이 아직 열리지 않았습니다. 기존 증빙 업무함을 이용하세요.'});
 }
 if(!['GET','POST'].includes(req.method)){
   res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});
 }
 try {
   const ctx=await requireTenantContext(req);
   if(Object.keys(req.query||{}).some(k=>k!=='resource'))bad();
   const args:Record<string,unknown>={p_tenant:ctx.tenantId,p_action:'list'};
   if(req.method==='POST'){
     const b=req.body;
     if(!b||typeof b!=='object'||Array.isArray(b)||!['issue','remind','request_exclusion','exclude','reinstate'].includes(b.action))bad();
     const keys=['action','site','id','note','version'];
     if(b.action==='issue'){
       keys.push('source','due','sites');
       if(typeof b.due!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.due)||!Array.isArray(b.sites)||!b.sites.length||b.sites.length>48)bad();
       Object.assign(args,{p_source:uuid(b.source),p_due:b.due,p_sites:b.sites.map(uuid)});
     }
     if(Object.keys(b).some(k=>!keys.includes(k))||!Number.isInteger(b.version)||b.version<0||b.version>=2147483647||
        typeof b.note!=='string'||b.note.trim().length<2||b.note.length>150)bad();
     Object.assign(args,{p_id:uuid(b.id),p_site:uuid(b.site),p_action:b.action,p_note:b.note.trim(),p_expected:b.version});
   }
   const {data,error}=await ctx.client.rpc('psi_site_replies',args);
   if(error||!data){
     if(error?.code==='42501')throw new TenantAccessError(403,'REPLY_FORBIDDEN','현장 배정과 계정 권한을 확인하세요.');
     if(['22023','22007','22008'].includes(error?.code))bad();
     if(['23505','23514','40001'].includes(error?.code))throw new TenantAccessError(409,'REPLY_CONFLICT','이미 요청했거나 상태가 바뀌었습니다. 최신 목록을 확인하세요.');
     throw new TenantAccessError(503,'REPLY_UNAVAILABLE','회신 상태를 확인할 수 없습니다. 잠시 후 다시 조회하세요.');
   }
   return res.status(200).json({ok:true,result:data});
 }catch(error){return sendTenantError(res,error);}
}

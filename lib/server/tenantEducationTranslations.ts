import {createHash} from 'node:crypto';
import {authenticateTenantUser,requireTenantContext,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,hash=/^[0-9a-f]{64}$/;
const languages=['vi','zh','th','km','uz','id','mn','ru','my','kk','bn'];
const invalid=():never=>{throw new TenantAccessError(400,'TRANSLATION_INPUT','번역 대상과 원문 해시, 입력 내용을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'TRANSLATION_UNAVAILABLE','승인된 번역 자료를 확인할 수 없습니다.');};
const id=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const digest=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex');
const str=(v:unknown,min:number,max:number):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
const stamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function fail(e:any):never{if(e?.code==='42501')throw new TenantAccessError(403,'TRANSLATION_FORBIDDEN','배정 대상 또는 독립 검수 권한을 확인하세요.');if(['40001','23505','23514'].includes(e?.code))throw new TenantAccessError(409,'TRANSLATION_CONFLICT','원문 또는 번역 승인 상태가 변경되었습니다. 다시 확인하세요.');if(e?.code==='22023')return invalid();return unavailable();}
export default async function tenantEducationTranslations(req:any,res:any){
 if(!['PSI_ENTERPRISE_TRANSLATIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'TRANSLATION_NOT_READY',message:'승인 번역 자료는 아직 운영 승인되지 않았습니다.'});
 const worker=req.query?.resource==='worker-translation';
 if(!(worker?['GET']:['GET','POST']).includes(req.method)){res.setHeader('Allow',worker?'GET':'GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>!(worker?['resource','releaseId','workerId','language']:['resource','site','releaseId']).includes(k)))return invalid();
  const release=id(req.query?.releaseId);
  if(worker){
   if(req.headers?.['x-psi-tenant-id']!==undefined||!languages.includes(req.query?.language))return invalid();
   const c=await authenticateTenantUser(req),language=req.query.language;
   const {data,error}=await c.client.rpc('psi_enterprise_translation_worker',{p_release:release,p_worker:id(req.query.workerId),p_language:language});if(error)fail(error);
   if(data?.state==='unavailable')return res.status(200).json({ok:true,result:{state:'unavailable'}});
   if(data?.state!=='approved'||data.language!==language||typeof data.id!=='string'||!uuid.test(data.id)||typeof data.sourceHash!=='string'||!hash.test(data.sourceHash)||!str(data.body,2,12000)||data.bodyHash!==digest(data.body))return unavailable();
   return res.status(200).json({ok:true,result:{state:'approved',id:data.id,language,sourceHash:data.sourceHash,bodyHash:data.bodyHash,body:data.body}});
  }
  const c=await requireTenantContext(req,['owner','admin']),site=id(req.query?.site);
  const params:any={p_tenant:c.tenantId,p_site:site,p_release:release,p_action:'list'};
  let b:any;
  if(req.method==='POST'){
   const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(!raw||Buffer.byteLength(raw)>52000)return invalid();try{b=JSON.parse(raw)}catch{return invalid();}
   if(!b||typeof b!=='object'||Array.isArray(b)||!['submit','approve','reject','revoke'].includes(b.action)||typeof b.sourceHash!=='string'||!hash.test(b.sourceHash))return invalid();
   if(Object.keys(b).some(k=>!['action','id','sourceHash',...(b.action==='submit'?['language','body']:['reason'])].includes(k)))return invalid();
   Object.assign(params,{p_action:b.action,p_id:id(b.id),p_source_hash:b.sourceHash});
   if(b.action==='submit'){if(!languages.includes(b.language)||!str(b.body,2,12000))return invalid();Object.assign(params,{p_language:b.language,p_body:b.body.trim()});}
   else{if(!str(b.reason,10,1000))return invalid();params.p_reason=b.reason.trim();}
  }
  const {data,error}=await c.client.rpc('psi_enterprise_translation_admin',params);if(error)fail(error);
  if(req.method==='POST'){
   if(data?.id!==params.p_id||data?.state!==(b.action==='submit'?'submitted':b.action)||typeof data.bodyHash!=='string'||!hash.test(data.bodyHash)||(b.action==='submit'&&data.bodyHash!==digest(params.p_body)))return unavailable();
   return res.status(200).json({ok:true,result:{id:data.id,state:data.state,bodyHash:data.bodyHash}});
  }
  if(!data||data.releaseId!==release||!str(data.sourceTextKo,1,30000)||data.sourceHash!==digest(data.sourceTextKo)||!Number.isSafeInteger(data.draftRevision)||data.draftRevision<1||!stamp(data.expiresAt)||typeof data.revoked!=='boolean'||!Array.isArray(data.rows)||data.rows.length>100)return unavailable();
  const rows=data.rows.map((r:any)=>{if(!r||typeof r.id!=='string'||!uuid.test(r.id)||!languages.includes(r.language)||!str(r.body,2,12000)||r.body_hash!==digest(r.body)||!stamp(r.submitted_at)||typeof r.own_submission!=='boolean'||!['pending','approve','reject','revoke'].includes(r.state))return unavailable();return {id:r.id,language:r.language,body:r.body,body_hash:r.body_hash,submitted_at:r.submitted_at,own_submission:r.own_submission,state:r.state};});
  return res.status(200).json({ok:true,result:{releaseId:release,sourceTextKo:data.sourceTextKo,sourceHash:data.sourceHash,draftRevision:data.draftRevision,expiresAt:data.expiresAt,revoked:data.revoked,rows}});
 }catch(e){return sendTenantError(res,e);}
}

import { createHash, randomBytes } from 'node:crypto';
import { authenticateTenantUser, requireTenantContext, sendTenantError, TenantAccessError } from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid=():never=>{throw new TenantAccessError(400,'INVITE_INPUT','초대 정보를 확인해 주세요.');};
const id=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const hash=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex');
function body(req:any,keys:string[]):Record<string,unknown>{
 const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
 if(!raw||Buffer.byteLength(raw)>4096)return invalid();
 let b;try{b=JSON.parse(raw)}catch{return invalid()}
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k)))return invalid();
 return b;
}
function failure(error:any):never{
 if(error?.code==='42501')throw new TenantAccessError(403,'INVITE_FORBIDDEN','초대 권한, 이메일 인증 또는 초대 유효기간을 확인해 주세요.');
 if(error?.code==='23505')throw new TenantAccessError(409,'INVITE_CONFLICT','이미 유효하거나 수락된 초대가 있습니다. 기존 초대를 확인하세요.');
 if(error?.code==='22023')return invalid();
 throw new TenantAccessError(503,'INVITE_UNAVAILABLE','초대 처리 결과를 확인할 수 없습니다.');
}
export default async function tenantAccountInvites(req:any,res:any){
 if(process.env.PSI_ENTERPRISE_INVITES_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SITE_ADMIN_ENABLED!=='true')
  return res.status(503).json({ok:false,code:'INVITE_NOT_READY',message:'계정 초대 기능은 아직 운영 승인되지 않았습니다.'});
 try{
  if(Object.keys(req.query||{}).some(k=>k!=='resource'))return invalid();
  if(req.query?.resource==='account-invite-accept'){
   if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   const c=await authenticateTenantUser(req);
   const b=body(req,['token']);
   if(typeof b.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(b.token))return invalid();
   const {data,error}=await c.client.rpc('psi_enterprise_invite_accept',{p_hash:hash(b.token)});
   if(error)failure(error);
   if(data?.state!=='verified_pending_scope')failure(null);
   return res.status(200).json({ok:true,result:{state:'verified_pending_scope'}});
  }
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
  const c=await requireTenantContext(req,['owner','admin']);
  const p={p_tenant:c.tenantId,p_action:'list',p_site:null as string|null,p_email:null as string|null,p_role:null as string|null,p_hash:null as string|null,p_reason:null as string|null,p_invite:null as string|null};
  let token:string|undefined;
  if(req.method==='POST'){
   const b=body(req,['action','siteId','email','workRole','reason','inviteId']);
   if(b.action==='issue'){
    if(b.inviteId!==undefined||typeof b.email!=='string'||b.email.length>320||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim())||typeof b.workRole!=='string'||!['field','hq','executive'].includes(b.workRole)||typeof b.reason!=='string'||b.reason.trim().length<2||b.reason.length>500)return invalid();
    if(b.workRole==='hq'&&c.role!=='owner')throw new TenantAccessError(403,'INVITE_FORBIDDEN','본사 관리자 초대는 기업 책임자만 요청할 수 있습니다.');
    token=randomBytes(32).toString('base64url');
    Object.assign(p,{p_action:'issue',p_site:id(b.siteId),p_email:b.email.trim().toLowerCase(),p_role:b.workRole,p_reason:b.reason.trim(),p_hash:hash(token)});
   }else if(b.action==='revoke'){
    if(Object.keys(b).some(k=>!['action','inviteId'].includes(k)))return invalid();
    p.p_action='revoke';p.p_invite=id(b.inviteId);
   }else return invalid();
  }
  const {data,error}=await c.client.rpc('psi_enterprise_invite_admin',p);
  if(error)failure(error);
  if(p.p_action==='list'){
   if(!Array.isArray(data?.invites)||data.invites.length>200)failure(null);
   return res.status(200).json({ok:true,result:{invites:data.invites}});
  }
  if(!data||typeof data.id!=='string'||!uuid.test(data.id)||data.state!==(p.p_action==='issue'?'issued':'revoked'))failure(null);
  return res.status(200).json({ok:true,result:{id:data.id,state:data.state,...(token?{token,expiresAt:data.expiresAt}:{})}});
 }catch(error){return sendTenantError(res,error)}
}

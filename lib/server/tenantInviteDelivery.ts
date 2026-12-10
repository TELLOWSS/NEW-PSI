import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {requireTenantContext,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid=():never=>{throw new TenantAccessError(400,'DELIVERY_INPUT','초대 대상을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'DELIVERY_UNCONFIRMED','발급 결과를 확인할 수 없습니다. 초대 목록과 인증 관리자에게 확인하고 임의 재발급하지 마세요.');};
function fail(e:any):never{
 if(e?.code==='42501')throw new TenantAccessError(403,'DELIVERY_FORBIDDEN','승인된 초대 발급자 및 현장을 확인하세요.');
 if(e?.code==='23505')throw new TenantAccessError(409,'DELIVERY_CONFLICT','신규 인증 발급을 진행할 수 없습니다. 기존 계정 로그인 또는 이전 발급 이력을 확인하세요.');
 if(e?.code==='23514')throw new TenantAccessError(429,'DELIVERY_LIMIT','일일 인증 발급 한도에 도달했습니다.');
 return unavailable();
}
function service(){
 const url=process.env.VITE_SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
 const secret=process.env.PSI_ENTERPRISE_AUTH_SERVICE_KEY;
 const origin=process.env.PSI_ENTERPRISE_SETUP_ORIGIN;
 if(!url||!secret||!origin)return unavailable();
 let parsed:URL;try{parsed=new URL(origin)}catch{return unavailable();}
 if(parsed.protocol!=='https:'||parsed.origin!==origin||parsed.username||parsed.password||parsed.hostname==='localhost')return unavailable();
 if(!secret.startsWith('sb_secret_')){try{if(JSON.parse(Buffer.from(secret.split('.')[1],'base64url').toString()).role!=='service_role')return unavailable();}catch{return unavailable()}}
 return {client:createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}),redirectTo:parsed.origin+'/saas/access?workspace=setup'};
}
export default async function tenantInviteDelivery(req:any,res:any){
 if(!['PSI_ENTERPRISE_AUTH_INVITES_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'DELIVERY_NOT_READY',message:'신규 인증계정 발급은 아직 운영 승인되지 않았습니다.'});
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>k!=='resource'))return invalid();
  const c=await requireTenantContext(req,['owner','admin']);
  if(req.method==='GET'){
   const {data,error}=await c.client.rpc('psi_enterprise_invite_delivery_list',{p_tenant:c.tenantId});
   if(error)fail(error);
   if(!Array.isArray(data?.deliveries)||data.deliveries.length>200)return unavailable();
   const deliveries=data.deliveries.map((d:any)=>{
    if(!d||typeof d.invite_id!=='string'||!uuid.test(d.invite_id)||!['claimed','provider_accepted','unconfirmed'].includes(d.state)||!Number.isFinite(Date.parse(d.claimed_at)))return unavailable();
    return {invite_id:d.invite_id,state:d.state,claimed_at:d.claimed_at};
   });
   return res.status(200).json({ok:true,result:{deliveries}});
  }
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!raw||Buffer.byteLength(raw)>1024)return invalid();
  let b:any;try{b=JSON.parse(raw)}catch{return invalid();}
  if(!b||Object.keys(b).length!==1||typeof b.inviteId!=='string'||!uuid.test(b.inviteId))return invalid();
  const {client,redirectTo}=service(),inviteId=b.inviteId.toLowerCase(),attempt=randomUUID();
  const params={p_tenant:c.tenantId,p_invite:inviteId,p_actor:c.userId,p_attempt:attempt};
  const claim=await client.rpc('psi_enterprise_invite_delivery_claim',params);
  if(claim.error)fail(claim.error);
  if(claim.data?.inviteId!==inviteId||claim.data?.attemptId!==attempt||typeof claim.data?.email!=='string'||claim.data.email.length>320||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claim.data.email))return unavailable();
  let state='unconfirmed';
  try{
   const result=await client.auth.admin.inviteUserByEmail(claim.data.email,{redirectTo});
   if(!result.error&&result.data.user?.email?.toLowerCase()===claim.data.email.toLowerCase())state='provider_accepted';
  }catch{/* Ambiguous external outcome. Never automatically retry. */}
  const finish=await client.rpc('psi_enterprise_invite_delivery_finish',{...params,p_state:state});
  if(finish.error||finish.data?.inviteId!==inviteId||finish.data?.state!==state||state!=='provider_accepted')return unavailable();
  return res.status(200).json({ok:true,result:{inviteId,state:'provider_accepted'}});
 }catch(e){return sendTenantError(res,e)}
}

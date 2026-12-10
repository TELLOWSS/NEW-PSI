import {parseWorkspaceAssignments} from '../../utils/scopedWorkspaceNavigation.js';
import {authenticateTenantUser,requireTenantContext,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid=():never=>{throw new TenantAccessError(400,'SCOPE_INPUT','현장 배정 요청을 확인해 주세요.');};
export default async function tenantScopedAccounts(req:any,res:any){
 if(process.env.PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_INVITES_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SITE_ADMIN_ENABLED!=='true')
  return res.status(503).json({ok:false,code:'SCOPE_NOT_READY',message:'현장 전용 계정 기능은 아직 운영 승인되지 않았습니다.'});
 try{
  if(Object.keys(req.query||{}).some(k=>k!=='resource'))return invalid();
  const directory=req.query?.resource==='scoped-directory';
  if(directory?req.method!=='GET':!['GET','POST'].includes(req.method)){
   res.setHeader('Allow',directory?'GET':'GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});
  }
  let data:any,error:any,action='list',inviteId:string|null=null;
  if(directory){
   if(req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
   const c=await authenticateTenantUser(req);
   ({data,error}=await c.client.rpc('psi_enterprise_scope_directory',{}));
  }else{
   const c=await requireTenantContext(req,['owner','admin']);
   let reason:string|null=null;
   if(req.method==='POST'){
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
    if(!raw||Buffer.byteLength(raw)>2048)return invalid();
    let b:any;try{b=JSON.parse(raw)}catch{return invalid()}
    if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['action','inviteId','reason'].includes(k))||!['activate','revoke'].includes(b.action)||typeof b.inviteId!=='string'||!uuid.test(b.inviteId)||typeof b.reason!=='string'||b.reason.trim().length<2||b.reason.length>500)return invalid();
    action=b.action;inviteId=b.inviteId.toLowerCase();reason=b.reason.trim();
   }
   ({data,error}=await c.client.rpc('psi_enterprise_scope_admin',{p_tenant:c.tenantId,p_action:action,p_invite:inviteId,p_reason:reason}));
  }
  if(error){
   if(error.code==='42501')throw new TenantAccessError(403,'SCOPE_FORBIDDEN','현장 또는 계정 권한을 확인해 주세요.');
   if(['23505','40001'].includes(error.code))throw new TenantAccessError(409,'SCOPE_CONFLICT','이미 처리된 배정입니다. 목록을 다시 확인해 주세요.');
   if(error.code==='22023')return invalid();
   throw new TenantAccessError(503,'SCOPE_UNAVAILABLE','현장 소속을 확인할 수 없습니다.');
  }
  const rows=directory?data?.assignments:data?.accounts;
  if(directory||action==='list'){
   if(!Array.isArray(rows)||rows.length>200)throw new TenantAccessError(503,'SCOPE_UNAVAILABLE','현장 소속 목록을 확인할 수 없습니다.');
   if(directory){let assignments;try{assignments=parseWorkspaceAssignments(rows);}catch{throw new TenantAccessError(503,'SCOPE_UNAVAILABLE','현장 소속 목록을 확인할 수 없습니다.');}return res.status(200).json({ok:true,result:{assignments}});}
   return res.status(200).json({ok:true,result:{accounts:rows}});
  }
  if(data?.id!==inviteId||data?.state!==(action==='activate'?'active':'revoked'))throw new TenantAccessError(503,'SCOPE_UNAVAILABLE','처리 결과를 확인할 수 없습니다.');
  return res.status(200).json({ok:true,result:{id:data.id,state:data.state}});
 }catch(error){return sendTenantError(res,error)}
}

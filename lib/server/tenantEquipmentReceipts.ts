import { createHash } from 'node:crypto';
import {largeEquipmentEnabled} from './tenantEquipmentStorage.js';
import { authenticateTenantUser, sendTenantError, TenantAccessError } from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest=/^[0-9a-f]{64}$/;
const invalid=():never=>{throw new TenantAccessError(400,'EQUIPMENT_INPUT','현장, 장비, 점검내용 및 원본 사진을 확인해 주세요.');};
const key=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const text=(v:unknown,max:number):string=>typeof v==='string'&&v.trim().length>=2&&v.length<=max?v.trim():invalid();
const revision=(v:unknown):number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<2147483647?v:invalid();
const hash=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
function fail(error:any):never{
 if(error?.code==='42501')throw new TenantAccessError(403,'EQUIPMENT_FORBIDDEN','배정 현장 또는 역할의 접근권한을 확인해 주세요.');
 if(['23505','23514','40001'].includes(error?.code))throw new TenantAccessError(409,'EQUIPMENT_CONFLICT','이미 처리되었거나 기록 상태가 변경되었습니다. 서버 기록을 다시 확인하세요.');
 if(error?.code==='22023')return invalid();
 throw new TenantAccessError(503,'EQUIPMENT_UNAVAILABLE','서버 접수를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.');
}
export default async function tenantEquipmentReceipts(req:any,res:any){
 if(process.env.PSI_ENTERPRISE_EQUIPMENT_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_INVITES_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SITE_ADMIN_ENABLED!=='true')
  return res.status(503).json({ok:false,code:'EQUIPMENT_NOT_READY',message:'장비점검 서버 연동은 아직 운영 승인되지 않았습니다.'});
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  const c=await authenticateTenantUser(req);
  const tenant=key(req.headers?.['x-psi-tenant-id']),site=key(req.query?.site);
  if(Object.keys(req.query||{}).some(k=>!['resource','site',...(req.method==='GET'?['id','revision']:[])].includes(k)))return invalid();
  if(req.method==='GET'){
   const id=req.query?.id===undefined?null:key(req.query.id);
   const rev=req.query?.revision===undefined?null:typeof req.query.revision==='string'&&/^\d{1,10}$/.test(req.query.revision)?revision(Number(req.query.revision)):invalid();
   if(rev!==null&&(!id||rev===0))return invalid();
   if(rev!==null&&largeEquipmentEnabled()){
    const descriptor=await c.client.rpc('psi_enterprise_equipment_storage_descriptor',{p_tenant:tenant,p_site:site,p_id:id,p_revision:rev});
    if(descriptor.error)fail(descriptor.error);
    const d=descriptor.data;
    if(d!==null&&d!==undefined){
     if(!['field','hq'].includes(d.role)||d.bucket!=='psi-enterprise-equipment-originals'||typeof d.path!=='string'||!d.path.startsWith(tenant+'/'+site+'/')||!/^([0-9a-f-]{36}\/){4}original$/.test(d.path)||!['image/jpeg','image/png'].includes(d.media)||!digest.test(d.sha256)||!Number.isInteger(d.bytes)||d.bytes<=2097152||d.bytes>20971520)fail(null);
     return res.status(200).json({ok:true,result:{role:d.role,media:d.media,sha256:d.sha256,bucket:d.bucket,path:d.path,bytes:d.bytes}});
    }
   }
   const {data,error}=await c.client.rpc('psi_enterprise_equipment_read',{p_tenant:tenant,p_site:site,p_id:id,p_revision:rev});
   if(error)fail(error);
   if(!data||!['field','hq','executive'].includes(data.role))fail(null);
   if(data.role==='executive'){
    if(id||rev!==null||!data.summary||!['submitted','returned','reviewed'].every(k=>Number.isSafeInteger(data.summary[k])&&data.summary[k]>=0))fail(null);
    return res.status(200).json({ok:true,result:{role:data.role,summary:{submitted:data.summary.submitted,returned:data.summary.returned,reviewed:data.summary.reviewed}}});
   }
   if(rev!==null){
    if(typeof data.base64!=='string'||data.base64.length>2796204||!['image/jpeg','image/png'].includes(data.media)||!digest.test(data.sha256)||hash(Buffer.from(data.base64,'base64'))!==data.sha256)fail(null);
    return res.status(200).json({ok:true,result:{role:data.role,media:data.media,base64:data.base64,sha256:data.sha256}});
   }
   const rows=id?data.history:data.items;
   if(!Array.isArray(rows)||rows.length>100)throw new TenantAccessError(503,'EQUIPMENT_LIST_LIMIT','조회 범위를 초과했습니다. 전체 이력은 삭제되지 않았습니다. 운영 관리자에게 문의하세요.');
   return res.status(200).json({ok:true,result:id?{role:data.role,history:rows}:{role:data.role,items:rows}});
  }
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!raw||Buffer.byteLength(raw)>2_810_000)throw new TenantAccessError(413,'EQUIPMENT_SIZE','시험판은 원본 사진 2MiB 이하만 지원합니다.');
  let b:any;try{b=JSON.parse(raw)}catch{return invalid()}
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['id','requestId','expected','action','equipment','note','media','base64'].includes(k))||!['submit','resubmit','return','review'].includes(b.action))return invalid();
  const id=key(b.id),requestId=key(b.requestId),expected=revision(b.expected),note=text(b.note,1500);
  const withFile=['submit','resubmit'].includes(b.action);
  if(b.action==='submit'&&expected!==0||b.action!=='submit'&&expected===0||b.action!=='submit'&&b.equipment!==undefined||!withFile&&(b.media!==undefined||b.base64!==undefined))return invalid();
  let fileHash:string|null=null;
  if(withFile){
   if(typeof b.base64!=='string'||b.base64.length>2796204||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64)||!['image/jpeg','image/png'].includes(b.media))return invalid();
   const bytes=Buffer.from(b.base64,'base64');
   if(bytes.length<8||bytes.length>2097152||bytes.toString('base64')!==b.base64)return invalid();
   fileHash=hash(bytes);
  }
  const {data,error}=await c.client.rpc('psi_enterprise_equipment_write',{p_tenant:tenant,p_site:site,p_id:id,p_request:requestId,p_expected:expected,p_action:b.action,p_equipment:b.action==='submit'?text(b.equipment,160):null,p_note:note,p_media:withFile?b.media:null,p_base64:withFile?b.base64:null});
  if(error)fail(error);
  const state=b.action==='review'?'reviewed':b.action==='return'?'returned':'submitted';
  if(!data||data.id!==id||data.requestId!==requestId||data.revision!==expected+1||data.state!==state||data.sha256!==fileHash||typeof data.receivedAt!=='string'||!Number.isFinite(Date.parse(data.receivedAt)))fail(null);
  return res.status(200).json({ok:true,result:{id,requestId,revision:data.revision,state,receivedAt:data.receivedAt,sha256:data.sha256}});
 }catch(error){return sendTenantError(res,error)}
}

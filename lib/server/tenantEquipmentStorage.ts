import {createClient} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
const bucket='psi-enterprise-equipment-originals';
const max=20971520,min=2097153;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/;
const invalid=():never=>{throw new TenantAccessError(400,'STORAGE_INPUT','원본 사진 정보 및 점검 내용을 확인하세요.');};
const key=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const text=(v:unknown,n:number):string=>typeof v==='string'&&v.trim().length>=2&&v.length<=n?v.trim():invalid();
const unavailable=():never=>{throw new TenantAccessError(503,'STORAGE_UNCONFIRMED','원본 서버 접수를 확인하지 못했습니다. 원본과 동일 요청을 보존하세요.');};
function fail(e:any):never{
 if(e?.code==='42501')throw new TenantAccessError(403,'STORAGE_FORBIDDEN','배정 현장 및 원본 접근권한을 확인하세요.');
 if(['23505','23514','40001'].includes(e?.code))throw new TenantAccessError(409,'STORAGE_CONFLICT','예약 또는 기록 상태가 변경되었습니다. 원본을 보존하고 관리자에게 확인하세요.');
 if(e?.code==='22023')return invalid();return unavailable();
}
export function verifyLargeOriginal(bytes:Buffer,media:string,expectedBytes:number,expectedHash:string):boolean{
 if(bytes.length!==expectedBytes||bytes.length<min||bytes.length>max||!sha.test(expectedHash))return false;
 const valid=media==='image/jpeg'?bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))&&bytes.subarray(-2).equals(Buffer.from('ffd9','hex')):media==='image/png'?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')):false;
 return valid&&createHash('sha256').update(bytes).digest('hex')===expectedHash;
}
export function largeEquipmentEnabled(){return ['PSI_ENTERPRISE_EQUIPMENT_STORAGE_ENABLED','PSI_ENTERPRISE_EQUIPMENT_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true');}
function verifierClient(){
 const url=process.env.VITE_SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
 const secret=process.env.PSI_ENTERPRISE_STORAGE_SERVICE_KEY;
 if(!url||!secret||(!secret.startsWith('sb_secret_')&&!(secret.split('.').length===3&&(()=>{try{return JSON.parse(Buffer.from(secret.split('.')[1],'base64url').toString()).role==='service_role';}catch{return false}})())))return unavailable();
 return createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
export default async function tenantEquipmentStorage(req:any,res:any){
 if(!largeEquipmentEnabled())return res.status(503).json({ok:false,code:'STORAGE_NOT_READY',message:'대용량 원본 저장은 아직 운영 승인되지 않았습니다.'});
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  const c=await authenticateTenantUser(req);
  const tenant=key(req.headers?.['x-psi-tenant-id']),site=key(req.query?.site),actor=key(c.userId);
  if(Object.keys(req.query||{}).some(k=>!['resource','site'].includes(k)))return invalid();
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!raw||Buffer.byteLength(raw)>12000)return invalid();
  let b:any;try{b=JSON.parse(raw)}catch{return invalid()}
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['operation','id','requestId','expected','action','equipment','note','media','bytes','sha256'].includes(k))||!['reserve','finalize'].includes(b.operation)||!['submit','resubmit'].includes(b.action)||!['image/jpeg','image/png'].includes(b.media)||!Number.isInteger(b.bytes)||b.bytes<min||b.bytes>max||typeof b.sha256!=='string'||!sha.test(b.sha256)||!Number.isInteger(b.expected)||b.expected<0||b.expected>=2147483647||(b.action==='submit'?b.expected!==0:b.expected===0||b.equipment!==undefined))return invalid();
  const id=key(b.id),requestId=key(b.requestId),note=text(b.note,1500),equipment=b.action==='submit'?text(b.equipment,160):null;
  // Ensure trusted verifier configured before permitting new uploads.
  const verifier=verifierClient();
  const params={p_tenant:tenant,p_site:site,p_id:id,p_request:requestId,p_expected:b.expected,p_action:b.action,p_media:b.media,p_bytes:b.bytes,p_sha256:b.sha256};
  const reservation=await c.client.rpc('psi_enterprise_equipment_reserve_upload',params);
  if(reservation.error)fail(reservation.error);
  const path=tenant+'/'+site+'/'+actor+'/'+requestId+'/original';
  if(reservation.data?.bucket!==bucket||reservation.data?.path!==path||reservation.data?.requestId!==requestId||reservation.data?.state!=='reserved_not_received'||!Number.isFinite(Date.parse(reservation.data?.expiresAt)))return unavailable();
  if(b.operation==='reserve')return res.status(200).json({ok:true,result:{bucket,path,requestId,state:'reserved_not_received',expiresAt:reservation.data.expiresAt}});
  // Only the exact authenticated reservation is downloaded; caller supplies no path or URL.
  const object=await verifier.storage.from(bucket).download(path);
  if(object.error||!object.data||object.data.size!==b.bytes||object.data.size>max)return unavailable();
  const bytes=Buffer.from(await object.data.arrayBuffer());
  if(!verifyLargeOriginal(bytes,b.media,b.bytes,b.sha256))throw new TenantAccessError(409,'STORAGE_ORIGINAL_MISMATCH','서버 원본 크기·형식·해시가 일치하지 않습니다. 기존 파일과 요청을 보존하세요.');
  const result=await verifier.rpc('psi_enterprise_equipment_storage_finalize',{...params,p_actor:actor,p_equipment:equipment,p_note:note});
  if(result.error)fail(result.error);
  const r=result.data;
  if(!r||r.id!==id||r.requestId!==requestId||r.revision!==b.expected+1||r.state!=='submitted'||r.sha256!==b.sha256||!Number.isFinite(Date.parse(r.receivedAt)))return unavailable();
  return res.status(200).json({ok:true,result:{id,requestId,revision:r.revision,state:r.state,receivedAt:r.receivedAt,sha256:r.sha256}});
 }catch(e){return sendTenantError(res,e)}
}

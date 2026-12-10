import {createHash} from 'node:crypto';
import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,digest=/^[0-9a-f]{64}$/;
const invalid=():never=>{throw new TenantAccessError(400,'RISK_EVIDENCE_INPUT','조치 원본 사진과 대상 기록을 확인하세요. JPEG/PNG 각각 1MiB 이하만 지원합니다.');};
const unavailable=():never=>{throw new TenantAccessError(503,'RISK_EVIDENCE_UNAVAILABLE','원본 또는 서버 접수 확인 실패. 동일 요청을 재확인하세요.');};
const id=(v:unknown):string=>typeof v==='string'&&uuid.test(v)?v.toLowerCase():invalid();
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<1000000;
const media=(v:unknown)=>v==='image/png'||v==='image/jpeg';
const phase=(v:unknown)=>v==='before'||v==='after';
const stamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function original(m:unknown,v:unknown){
 if(!media(m)||typeof v!=='string'||v.length>1398104||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))return invalid();
 const b=Buffer.from(v,'base64');
 if(b.length<8||b.length>1048576||b.toString('base64')!==v)return invalid();
 if(m==='image/png'&&(b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.subarray(-12).toString('hex')!=='0000000049454e44ae426082'))return invalid();
 if(m==='image/jpeg'&&(b.subarray(0,3).toString('hex')!=='ffd8ff'||b.subarray(-2).toString('hex')!=='ffd9'))return invalid();
 return {hash:hash(b),bytes:b.length};
}
function fail(e:any):never{if(e?.code==='42501')throw new TenantAccessError(403,'RISK_EVIDENCE_FORBIDDEN','배정 현장 및 조치 권한을 확인하세요.');if(['23505','40001','23514'].includes(e?.code))throw new TenantAccessError(409,'RISK_EVIDENCE_CONFLICT','조치 기록 또는 원본이 변경되었습니다. 접수번호를 확인하세요.');if(['22023','22021'].includes(e?.code))return invalid();return unavailable();}
export default async function tenantRiskEvidence(req:any,res:any){
 if(!['PSI_ENTERPRISE_RISK_EVIDENCE_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ACTIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'RISK_EVIDENCE_NOT_READY',message:'조치 원본 증빙 기능은 아직 운영 승인되지 않았습니다.'});
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(Object.keys(req.query||{}).some(k=>!['resource','site','releaseId','responseId',...(req.method==='GET'?['revision','phase']:[])].includes(k)))return invalid();
  const c=await authenticateTenantUser(req),tenant=id(req.headers?.['x-psi-tenant-id']),site=id(req.query?.site),release=id(req.query?.releaseId),response=id(req.query?.responseId);
  const params={p_tenant:tenant,p_site:site,p_release:release,p_response:response};
  if(req.method==='GET'){
   const revision=req.query?.revision===undefined?null:typeof req.query.revision==='string'&&/^\d{1,7}$/.test(req.query.revision)?Number(req.query.revision):invalid(),p=req.query?.phase??null;
   if(revision===null?p!==null:!Number.isInteger(revision)||revision<1||revision>1000000||!phase(p))return invalid();
   const {data,error}=await c.client.rpc('psi_enterprise_risk_evidence_read',{...params,p_revision:revision,p_phase:p});if(error)fail(error);
   if(!data||!['field','hq'].includes(data.role))return unavailable();
   const descriptor=(r:any)=>{if(!r||!Number.isInteger(r.revision)||r.revision<1||r.revision>1000000||!phase(r.phase)||!media(r.media)||typeof r.sha256!=='string'||!digest.test(r.sha256)||!Number.isInteger(r.bytes)||r.bytes<8||r.bytes>1048576)return unavailable();return {revision:r.revision,phase:r.phase,media:r.media,sha256:r.sha256,bytes:r.bytes};};
   if(revision!==null){const d=descriptor(data);let v;try{v=original(data.media,data.base64);}catch{return unavailable();}if(d.revision!==revision||d.phase!==p||d.sha256!==v.hash||d.bytes!==v.bytes)return unavailable();return res.status(200).json({ok:true,result:{role:data.role,...d,base64:data.base64}});}
   if(!Array.isArray(data.rows)||data.rows.length>200)return unavailable();
   const rows=data.rows.map(descriptor),groups=new Map<number,Set<string>>();
   for(const r of rows){const phases=groups.get(r.revision)||new Set<string>();if(phases.has(r.phase))return unavailable();phases.add(r.phase);groups.set(r.revision,phases);}
   if([...groups.values()].some(v=>v.size!==2))return unavailable();
   return res.status(200).json({ok:true,result:{role:data.role,rows}});
  }
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(!raw||Buffer.byteLength(raw)>2820000)return invalid();
  let b:any;try{b=JSON.parse(raw)}catch{return invalid();}
  if(!b||typeof b!=='object'||Array.isArray(b)||!['report','confirm','return','reopen'].includes(b.action)||!rev(b.expected)||typeof b.note!=='string'||b.note.trim().length<10||b.note.length>2000)return invalid();
  const allowed=['requestId','expected','action','note',...(b.action==='report'?['beforeMedia','beforeBase64','afterMedia','afterBase64']:b.action==='confirm'?['beforeHash','afterHash']:[])];
  if(Object.keys(b).some(k=>!allowed.includes(k)))return invalid();
  const request=id(b.requestId);let beforeHash:string|null=null,afterHash:string|null=null;
  if(b.action==='report'){beforeHash=original(b.beforeMedia,b.beforeBase64).hash;afterHash=original(b.afterMedia,b.afterBase64).hash;if(beforeHash===afterHash)return invalid();}
  if(b.action==='confirm'){
   if((b.beforeHash==null)!==(b.afterHash==null)||b.beforeHash!=null&&(typeof b.beforeHash!=='string'||typeof b.afterHash!=='string'||!digest.test(b.beforeHash)||!digest.test(b.afterHash)))return invalid();
   beforeHash=b.beforeHash??null;afterHash=b.afterHash??null;
  }
  const {data,error}=await c.client.rpc('psi_enterprise_risk_evidence_write',{...params,p_request:request,p_expected:b.expected,p_action:b.action,p_note:b.note.trim(),p_before_media:b.beforeMedia??null,p_before_base64:b.beforeBase64??null,p_after_media:b.afterMedia??null,p_after_base64:b.afterBase64??null,p_before_hash:b.action==='confirm'?beforeHash:null,p_after_hash:b.action==='confirm'?afterHash:null});if(error)fail(error);
  const state=b.action==='report'?'reported':b.action==='confirm'?'confirmed':'returned';
  if(data?.responseId!==response||data?.requestId!==request||data?.revision!==b.expected+1||data?.state!==state||data?.beforeHash!==beforeHash||data?.afterHash!==afterHash||!stamp(data.receivedAt))return unavailable();
  return res.status(200).json({ok:true,result:{responseId:response,requestId:request,revision:data.revision,state,receivedAt:data.receivedAt,beforeHash,afterHash}});
 }catch(e){return sendTenantError(res,e);}
}

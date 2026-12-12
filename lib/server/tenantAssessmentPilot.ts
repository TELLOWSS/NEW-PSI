// Preview-only, opt-in HTTP adapter. No service-role fallback or live approval.
import {authenticateTenantUser,sendTenantError,TenantAccessError} from './tenantAuth.js';
import {parseAssessmentPending,parseAssessmentPin,prepareAssessmentWrite,parseAssessmentAck,parseAssessmentReceipt} from '../../utils/workerAssessmentOutbox.js';
import {parseAssessmentMaterial} from '../../utils/workerAssessmentMaterial.js';
import {parseAssessmentAccess} from '../../utils/workerAssessmentAccess.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha=/^[a-f0-9]{64}$/;
const id=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const exact=(v:any,k:string[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const invalid=():never=>{throw new TenantAccessError(400,'ASSESSMENT_INPUT','평가 요청을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'ASSESSMENT_UNAVAILABLE','평가 또는 접수 결과를 확인할 수 없습니다.');};
export const assessmentPrerequisites=[
 'PSI_ENTERPRISE_QUIZ_ENABLED','PSI_ENTERPRISE_TRANSLATIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED',
 'PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_LINKS_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED'
] as const;
const ready=()=>process.env.VERCEL_ENV==='preview'&&process.env.PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_HTTP_ENABLED==='true'&&assessmentPrerequisites.every(k=>process.env[k]==='true');
export default async function tenantAssessmentPilot(req:any,res:any){
 res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Authorization, X-PSI-Tenant-ID');
 if(!ready())return res.status(503).json({ok:false,code:'ASSESSMENT_NOT_READY'});
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  if(!exact(req.query,['resource'])||req.query.resource!=='scenario-assessment-pilot'||req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!raw||Buffer.byteLength(raw)>24000)return invalid();
  let b:any;try{b=JSON.parse(raw);}catch{return invalid();}
  if(b?.action==='discover'){
   if(!exact(b,['action','accessId'])||!id(b.accessId))return invalid();
   const {client}=await authenticateTenantUser(req);
   const {data,error}=await client.rpc('psi_enterprise_scenario_assessment_discover',{p_access:b.accessId});
   if(error){
    if(error.code==='42501')throw new TenantAccessError(403,'ASSESSMENT_FORBIDDEN','평가 권한을 확인하세요.');
    return unavailable();
   }
   if(exact(data,['state','assessmentEnabled'])&&data.state==='unavailable'&&data.assessmentEnabled===false)return res.status(200).json({ok:true,result:data});
   const result=parseAssessmentAccess(data,b.accessId);
   if(!result)return unavailable();
   return res.status(200).json({ok:true,result:{...result,canWrite:result.canWrite&&process.env.PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_WRITES_ENABLED==='true'}});
  }
  if(!b||!id(b.grantId)||!['proof','material','write','receipt'].includes(b.action))return invalid();
  if(b.action!=='receipt'&&process.env.PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_WRITES_ENABLED!=='true')return res.status(503).json({ok:false,code:'ASSESSMENT_WRITES_NOT_READY'});
  const proof=b.action==='proof'||b.action==='material';
  if(proof&&!exact(b,['action','grantId']))return invalid();
  let pending:ReturnType<typeof parseAssessmentPending>=null;
  if(!proof){
   if(!exact(b,['action','grantId','requestId','pin','decisions']))return invalid();
   pending=parseAssessmentPending({grantId:b.grantId,requestId:b.requestId,pin:b.pin,decisions:b.decisions},b.pin?.candidateId);
   if(!pending)return invalid();
  }
  const {client}=await authenticateTenantUser(req);
  const {data,error}=await client.rpc('psi_enterprise_scenario_assessment_pilot',{p_grant:b.grantId,p_action:b.action,p_request:pending?.requestId??null,p_pin:pending?.pin??null,p_decisions:pending?.decisions??null});
  if(error){
   if(error.code==='42501')throw new TenantAccessError(403,'ASSESSMENT_FORBIDDEN','평가 권한을 확인하세요.');
   if(error.code==='22023')return invalid();
   if(['40001','23505','23514'].includes(error.code))throw new TenantAccessError(409,'ASSESSMENT_CONFLICT','평가 상태를 다시 확인하세요.');
   return unavailable();
  }
  const now=Date.now();let result:unknown;
  if((proof||b.action==='write')&&exact(data,['state','assessmentEnabled'])&&data.state==='unavailable'&&data.assessmentEnabled===false)result={state:'unavailable',assessmentEnabled:false};
  else if(b.action==='material'){
   const parsed=parseAssessmentMaterial(data,b.grantId,data?.pin?.candidateId,data?.pin?.language,now);
   if(!parsed)return unavailable();result=parsed;
  }else if(proof){
   const pin=parseAssessmentPin(data?.pin,data?.pin?.candidateId);
   if(!pin||data.grantId!==b.grantId||!Array.isArray(data.opportunities)||data.opportunities.length<1||data.opportunities.length>20)return unavailable();
   // Use the shared strict shape/time/opportunity validator with synthetic
   // declines only. This validates metadata; it never submits these values.
   const probe={grantId:b.grantId,requestId:b.grantId,pin,decisions:data.opportunities.map((o:any)=>({code:o?.code,state:'declined'}))};
   if(!prepareAssessmentWrite(probe,data,pin.candidateId,now))return unavailable();
   result={state:'design_only',assessmentEnabled:false,grantId:b.grantId,pin,opportunities:data.opportunities.map((o:any)=>({code:o.code,choiceCount:o.choiceCount})),checkedAt:data.checkedAt,startsAt:data.startsAt,endsAt:data.endsAt};
  }else if(b.action==='write'){
   const ack=parseAssessmentAck(data,pending!,now);if(!ack)return unavailable();result=ack;
  }else{
   const receipt=parseAssessmentReceipt(data,pending!,undefined,now);
   if(receipt)result=receipt;
   else{
    const fields=['state','requestId','grantId','recordedAt','checkedAt','verification','assessmentEnabled'];
    if(!(exact(data,fields)||exact(data,[...fields,'responseHash']))||data.state!=='not_confirmed'||data.requestId!==pending!.requestId||data.grantId!==pending!.grantId||data.recordedAt!==null||data.verification!=='self_exact_historical'||data.assessmentEnabled!==false||typeof data.checkedAt!=='string'||!Number.isFinite(Date.parse(data.checkedAt))||Date.parse(data.checkedAt)<=now-60000||Date.parse(data.checkedAt)>now+5000||('responseHash' in data&&(typeof data.responseHash!=='string'||!sha.test(data.responseHash))))return unavailable();
    result={state:'not_confirmed',requestId:data.requestId,grantId:data.grantId,recordedAt:null,checkedAt:data.checkedAt,verification:'self_exact_historical',assessmentEnabled:false,...('responseHash' in data?{responseHash:data.responseHash}:{})};
   }
  }
  return res.status(200).json({ok:true,result});
 }catch(e){return sendTenantError(res,e);}
}

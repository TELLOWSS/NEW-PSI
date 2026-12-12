import {parseDeploymentLineage} from '../../utils/scenarioDeploymentLineage.js';
import {validScenarioLocalization} from '../../utils/safetyScenarioLocalization.js';
import {parseLocalizationLineage} from '../../utils/scenarioLocalizationLineage.js';
import {validScenarioRubric,scenarioDimension} from '../../utils/safetyScenarioRubric.js';
import {createHash} from 'node:crypto';
import {authenticateTenantUser,requireTenantContext,sendTenantError,TenantAccessError} from './tenantAuth.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,sha=/^[0-9a-f]{64}$/;
const languages=['ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn'];
const states=['pending','approve','reject','revoke'];
const invalid=():never=>{throw new TenantAccessError(400,'QUIZ_INPUT','평가 대상과 문항, 응답 내용을 확인하세요.');};
const unavailable=():never=>{throw new TenantAccessError(503,'QUIZ_UNAVAILABLE','평가 자료 또는 접수 결과를 확인할 수 없습니다.');};
const isObject=(v:any)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v:any,allowed:string[])=>isObject(v)&&Object.keys(v).every(k=>allowed.includes(k));
const isId=(v:any):v is string=>typeof v==='string'&&uuid.test(v);
const id=(v:any)=>isId(v)?v.toLowerCase():invalid();
const isHash=(v:any):v is string=>typeof v==='string'&&sha.test(v);
const hash=(v:any)=>isHash(v)?v:invalid();
const digest=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex');
const str=(v:any,min:number,max:number):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
const stamp=(v:any)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const int=(v:any,min:number,max:number)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const lang=(v:any)=>typeof v==='string'&&languages.includes(v);
const foreign=(v:any)=>lang(v)&&v!=='ko';
const validLocalization=(language:any,localizationId:any)=>lang(language)&&(language==='ko'?localizationId===null:isId(localizationId));
function questions(value:any,canonical:boolean,fail:()=>never){
 if(!Array.isArray(value)||value.length<1||value.length>20)return fail();
 const prompts=new Set<string>();
 return value.map((q:any)=>{
  if(!keys(q,canonical?['prompt','choices','correctIndex','sourceReference']:['prompt','choices'])||!str(q.prompt,5,500)||!Array.isArray(q.choices)||q.choices.length<2||q.choices.length>4||!q.choices.every((x:any)=>str(x,1,300)))return fail();
  if(prompts.has(q.prompt.trim())||new Set(q.choices.map((x:string)=>x.trim())).size!==q.choices.length)return fail();
  prompts.add(q.prompt.trim());
  const base={prompt:q.prompt,choices:[...q.choices]};
  if(canonical){if(!int(q.correctIndex,0,q.choices.length-1)||!str(q.sourceReference,5,500))return fail();return {...base,correctIndex:q.correctIndex,sourceReference:q.sourceReference};}
  return base;
 });
}
function body(req:any){
 const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
 if(!raw||Buffer.byteLength(raw)>53000)return invalid();
 let b:any;try{b=JSON.parse(raw)}catch{return invalid();}
 if(!isObject(b))return invalid();return b;
}
function rpcError(e:any):never{
 if(e?.code==='42501')throw new TenantAccessError(403,'QUIZ_FORBIDDEN','배정 대상 또는 독립 검수 권한을 확인하세요.');
 if(['40001','23505','23514'].includes(e?.code))throw new TenantAccessError(409,'QUIZ_CONFLICT','문항 또는 승인 상태가 변경되었습니다. 다시 확인하세요.');
 if(e?.code==='22023')return invalid();return unavailable();
}
function reviewState(v:any){return states.includes(v);}
const localizationHoldReasons=['language_revoked','safety_revoked','canonical_withdrawn','canonical_held','translation_withdrawn','language_not_current','canonical_not_current','translation_not_current','release_not_current'];
function validLocalizationHold(reason:any,heldAt:any,state:any){return reason===null?heldAt===null:localizationHoldReasons.includes(reason)&&stamp(heldAt)&&['approve','revoke'].includes(state);}
function rowMeta(r:any){
 if(!isObject(r)||!isId(r.id)||!stamp(r.created_at)||typeof r.own_submission!=='boolean'||!reviewState(r.state))return unavailable();
 return {id:r.id,created_at:r.created_at,own_submission:r.own_submission,state:r.state};
}
// The immutable snapshot is an exact server-issued payload, minus checkedAt.
function deploymentSnapshot(v:any,site:string,releaseId:string,fail:()=>never){
 const fields=['siteId','releaseId','scenarioId','dimension','sourceHash','rubricHash','startsAt','endsAt','state','assessmentEnabled','targetCount','cohortHash','languages'];
 if(!keys(v,fields)||v.siteId!==site||v.releaseId!==releaseId||!isId(v.scenarioId)||!scenarioDimension(v.dimension)||!isHash(v.sourceHash)||!isHash(v.rubricHash)||!stamp(v.startsAt)||!stamp(v.endsAt)||Date.parse(v.endsAt)<=Date.parse(v.startsAt)||Date.parse(v.endsAt)-Date.parse(v.startsAt)>7*86400000||v.state!=='candidate_only'||v.assessmentEnabled!==false||!int(v.targetCount,1,10000)||!isHash(v.cohortHash)||!Array.isArray(v.languages)||v.languages.length<1||v.languages.length>12)return fail();
 const seen=new Set<string>();const pins=v.languages.map((p:any)=>{
  if(!keys(p,['language','localizationId','localizedHash','translationId','translationHash'])||!lang(p.language)||seen.has(p.language)||(p.language==='ko'?[p.localizationId,p.localizedHash,p.translationId,p.translationHash].some(x=>x!==null):!isId(p.localizationId)||!isHash(p.localizedHash)||!isId(p.translationId)||!isHash(p.translationHash)))return fail();
  seen.add(p.language);return {language:p.language,localizationId:p.localizationId,localizedHash:p.localizedHash,translationId:p.translationId,translationHash:p.translationHash};
 });
 if(!seen.has('ko'))return fail();
 return {siteId:site,releaseId,scenarioId:v.scenarioId,dimension:v.dimension,sourceHash:v.sourceHash,rubricHash:v.rubricHash,startsAt:v.startsAt,endsAt:v.endsAt,state:'candidate_only',assessmentEnabled:false,targetCount:v.targetCount,cohortHash:v.cohortHash,languages:pins};
}
function workerResult(data:any,language:string,submitted?:{quizId:string;requestId:string;localizationId:string|null}){
 if(data?.state==='unavailable'&&!submitted)return {state:'unavailable'};
 if(data?.state==='open'&&!submitted){
  if(!isId(data.quizId)||data.language!==language||!validLocalization(language,data.localizationId)||!isHash(data.sourceHash))return unavailable();
  return {state:'open',quizId:data.quizId,language,localizationId:data.localizationId,sourceHash:data.sourceHash,questions:questions(data.questions,false,unavailable)};
 }
 if(data?.state!=='received'||!isId(data.quizId)||!isId(data.requestId)||!stamp(data.receivedAt)||!validLocalization(data.language,data.localizationId))return unavailable();
 if(submitted&&(data.quizId!==submitted.quizId||data.requestId!==submitted.requestId||data.language!==language||data.localizationId!==submitted.localizationId))return unavailable();
 return {state:'received',quizId:data.quizId,requestId:data.requestId,receivedAt:data.receivedAt,language:data.language,localizationId:data.localizationId};
}
export default async function tenantEducationQuiz(req:any,res:any){
 if(!['PSI_ENTERPRISE_QUIZ_ENABLED','PSI_ENTERPRISE_TRANSLATIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'QUIZ_NOT_READY',message:'교육이해도 평가는 아직 운영 승인되지 않았습니다.'});
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
 try{
  const q=req.query||{},resource=q.resource,worker=resource==='worker-quiz',localized=resource==='quiz-localizations';
  if(resource==='scenario-worker-language-selection'){
   res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Authorization, X-PSI-Tenant-ID');
   if(!['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_LINKS_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'SCENARIO_WORKER_LANGUAGE_NOT_READY'});
   // Both operations use POST: exact receipt identifiers stay out of the query string.
   if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource'])||req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
   const b=body(req);
   if(!keys(b,['action','accessId','requestId','language'])||!['select','receipt'].includes(b.action)||!lang(b.language))return invalid();
   const access=id(b.accessId),requestId=id(b.requestId),language=b.language;
   const c=await authenticateTenantUser(req);
   const {data,error}=await c.client.rpc(b.action==='select'?'psi_enterprise_scenario_worker_language_select':'psi_enterprise_scenario_worker_language_receipt',{p_access:access,p_request:requestId,p_language:language});
   if(error)rpcError(error);
   if(data?.assessmentEnabled!==false)return unavailable();
   if(b.action==='select'&&data.state==='unavailable')return res.status(200).json({ok:true,result:{state:'unavailable',assessmentEnabled:false}});
   if(data.accessId!==access||data.requestId!==requestId||data.language!==language)return unavailable();
   const now=Date.now();
   const validTime=(v:any)=>stamp(v)&&Date.parse(v)<=now+5000;
   if(b.action==='select'){
    if(data.state!=='recorded'||!validTime(data.recordedAt))return unavailable();
    return res.status(200).json({ok:true,result:{state:'recorded',accessId:access,requestId,language,recordedAt:data.recordedAt,assessmentEnabled:false}});
   }
   if(data.verification!=='self_exact_historical'||!validTime(data.checkedAt)||!(data.state==='not_confirmed'?data.recordedAt===null:data.state==='received'&&validTime(data.recordedAt)&&Date.parse(data.recordedAt)<=Date.parse(data.checkedAt)))return unavailable();
   return res.status(200).json({ok:true,result:{state:data.state,accessId:access,requestId,language,recordedAt:data.recordedAt,checkedAt:data.checkedAt,verification:'self_exact_historical',assessmentEnabled:false}});
  }
  if(resource==='scenario-worker-link-admin'||resource==='scenario-worker-link'){
   if(!['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_LINKS_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'SCENARIO_WORKER_LINK_NOT_READY'});
   res.setHeader('Cache-Control','no-store');
   if(resource==='scenario-worker-link-admin'){
    if(req.method==='GET'){
     if(!keys(q,['resource','site','releaseId','candidateId','after'])||req.body!==undefined&&req.body!==null&&req.body!=='')return invalid();
     const site=id(q.site),release=id(q.releaseId),candidate=id(q.candidateId),after=q.after===undefined?null:id(q.after);
     const c=await requireTenantContext(req,['owner']);
     const {data,error}=await c.client.rpc('psi_enterprise_scenario_worker_link_admin',{p_tenant:c.tenantId,p_site:site,p_release:release,p_candidate:candidate,p_worker:null,p_id:after,p_op:'list',p_expires:null});
     if(error)rpcError(error);
     if(data?.siteId!==site||data.releaseId!==release||data.candidateId!==candidate||data.assessmentEnabled!==false||!stamp(data.checkedAt)||!stamp(data.startsAt)||typeof data.canIssue!=='boolean'||data.canIssue&&Date.parse(data.checkedAt)>=Date.parse(data.startsAt)||!Array.isArray(data.rows)||data.rows.length>100)return unavailable();
     let previous=after;const rows=data.rows.map((r:any)=>{if(!isId(r?.workerId)||previous!==null&&r.workerId<=previous||!str(r.name,1,200)||!str(r.workerCode,1,200))return unavailable();previous=r.workerId;const l=r.link;if(l!==null&&(!isId(l?.id)||!stamp(l.issuedAt)||!stamp(l.expiresAt)||Date.parse(l.issuedAt)>Date.parse(data.checkedAt)||Date.parse(l.expiresAt)<=Date.parse(data.checkedAt)||Date.parse(l.expiresAt)>Date.parse(data.startsAt)||Date.parse(l.expiresAt)-Date.parse(l.issuedAt)>86400000))return unavailable();return {workerId:r.workerId,name:r.name,workerCode:r.workerCode,link:l===null?null:{id:l.id,issuedAt:l.issuedAt,expiresAt:l.expiresAt}};});
     if(data.nextAfter!==null&&(rows.length!==100||data.nextAfter!==previous))return unavailable();
     return res.status(200).json({ok:true,result:{siteId:site,releaseId:release,candidateId:candidate,checkedAt:data.checkedAt,startsAt:data.startsAt,canIssue:data.canIssue,rows,nextAfter:data.nextAfter,assessmentEnabled:false}});
    }
    if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
    if(!keys(q,['resource','site','releaseId','candidateId']))return invalid();
    const b=body(req),site=id(q.site),release=id(q.releaseId),candidate=id(q.candidateId);
    const issuing=b.action==='issue'||b.action==='receipt-issue';
    if(!['issue','revoke','receipt-issue','receipt-revoke'].includes(b.action)||!keys(b,issuing?['action','id','workerId','expiresAt']:['action','id','workerId']))return invalid();
    const access=id(b.id),workerId=id(b.workerId),expires=issuing?b.expiresAt:null;
    if(issuing&&(!stamp(expires)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(expires)))return invalid();
    const c=await requireTenantContext(req,['owner']);
    const {data,error}=await c.client.rpc('psi_enterprise_scenario_worker_link_admin',{p_tenant:c.tenantId,p_site:site,p_release:release,p_candidate:candidate,p_worker:workerId,p_id:access,p_op:b.action,p_expires:expires});
    if(error)rpcError(error);
    if(b.action.startsWith('receipt-')){
     const action=b.action.slice(8);if(data?.id!==access||data.assessmentEnabled!==false||data.action!==action||data.verification!=='self_exact'||!stamp(data.checkedAt)||!(data.state==='not_confirmed'?data.receivedAt===null:data.state==='received'&&stamp(data.receivedAt)&&Date.parse(data.receivedAt)<=Date.parse(data.checkedAt)))return unavailable();
     return res.status(200).json({ok:true,result:{id:access,action,state:data.state,verification:'self_exact',receivedAt:data.receivedAt,checkedAt:data.checkedAt,assessmentEnabled:false}});
    }
    if(data?.id!==access||data.assessmentEnabled!==false||data.state!==(b.action==='issue'?'issued':'revoked'))return unavailable();
    if(b.action==='revoke'){if(!stamp(data.revokedAt))return unavailable();return res.status(200).json({ok:true,result:{id:access,state:'revoked',revokedAt:data.revokedAt,assessmentEnabled:false}});}
    if(!stamp(data.issuedAt)||!stamp(data.expiresAt)||Date.parse(data.expiresAt)!==Date.parse(expires)||Date.parse(data.expiresAt)<=Date.parse(data.issuedAt)||Date.parse(data.expiresAt)-Date.parse(data.issuedAt)>86400000)return unavailable();
    return res.status(200).json({ok:true,result:{id:access,state:'issued',issuedAt:data.issuedAt,expiresAt:data.expiresAt,assessmentEnabled:false}});
   }
   if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','accessId','language'])||req.headers?.['x-psi-tenant-id']!==undefined||(q.language!==undefined&&!lang(q.language))||req.body!==undefined&&req.body!==null&&req.body!=='')return invalid();
   const access=id(q.accessId),language=q.language===undefined?null:q.language,c=await authenticateTenantUser(req);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_worker_link_read',{p_id:access,p_language:language});
   if(error)rpcError(error);
   if(data?.assessmentEnabled!==false)return unavailable();
   if(data.state==='unavailable')return res.status(200).json({ok:true,result:{state:'unavailable',assessmentEnabled:false}});
   if(data.state!=='selection_only'||data.accessId!==access||!isId(data.workerId)||!isId(data.releaseId)||!isId(data.candidateId)||!scenarioDimension(data.dimension)||!Array.isArray(data.languages)||data.languages.length<1||data.languages.length>12||!data.languages.every(lang)||new Set(data.languages).size!==data.languages.length||!data.languages.includes('ko')||data.selectedLanguage!==language||(language!==null&&!data.languages.includes(language))||!stamp(data.checkedAt)||!stamp(data.startsAt)||!stamp(data.endsAt)||!stamp(data.expiresAt)||Date.parse(data.checkedAt)>=Date.parse(data.expiresAt)||Date.parse(data.expiresAt)>Date.parse(data.startsAt)||Date.parse(data.startsAt)>=Date.parse(data.endsAt)||Date.parse(data.endsAt)-Date.parse(data.startsAt)>7*86400000)return unavailable();
   return res.status(200).json({ok:true,result:{state:'selection_only',assessmentEnabled:false,accessId:access,workerId:data.workerId,releaseId:data.releaseId,candidateId:data.candidateId,dimension:data.dimension,languages:[...data.languages],selectedLanguage:language,checkedAt:data.checkedAt,startsAt:data.startsAt,endsAt:data.endsAt,expiresAt:data.expiresAt,...(process.env.PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED==='true'?{languageSelectionEnabled:true}:{})}});
  }
  if(resource==='scenario-worker-access-candidate'){
   if(!['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'SCENARIO_WORKER_ACCESS_NOT_READY'});
   if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','releaseId','workerId','candidateId','language'])||req.headers?.['x-psi-tenant-id']!==undefined||(q.language!==undefined&&!lang(q.language))||req.body!==undefined&&req.body!==null&&req.body!=='')return invalid();
   const release=id(q.releaseId),workerId=id(q.workerId),candidateId=id(q.candidateId),language=q.language===undefined?null:q.language;
   const c=await authenticateTenantUser(req);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_worker_access_candidate',{p_release:release,p_worker:workerId,p_candidate:candidateId,p_language:language});
   if(error)rpcError(error);
   if(data?.assessmentEnabled!==false)return unavailable();
   if(data.state==='unavailable')return res.status(200).json({ok:true,result:{state:'unavailable',assessmentEnabled:false}});
   if(data.state!=='selection_only'||data.releaseId!==release||data.candidateId!==candidateId||!scenarioDimension(data.dimension)||!Array.isArray(data.languages)||data.languages.length<1||data.languages.length>12||!data.languages.every(lang)||new Set(data.languages).size!==data.languages.length||!data.languages.includes('ko')||data.selectedLanguage!==language||(language!==null&&!data.languages.includes(language))||!stamp(data.checkedAt)||!stamp(data.startsAt)||!stamp(data.endsAt)||Date.parse(data.checkedAt)>=Date.parse(data.startsAt)||Date.parse(data.startsAt)>=Date.parse(data.endsAt)||Date.parse(data.endsAt)-Date.parse(data.startsAt)>7*86400000)return unavailable();
   return res.status(200).json({ok:true,result:{state:'selection_only',assessmentEnabled:false,releaseId:release,candidateId,dimension:data.dimension,languages:[...data.languages],selectedLanguage:language,checkedAt:data.checkedAt,startsAt:data.startsAt,endsAt:data.endsAt}});
  }
  if(resource==='scenario-deployment-review'){
   if(!['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'SCENARIO_DEPLOYMENT_REVIEW_NOT_READY'});
   const read=req.method==='GET',lineage=read&&q.view==='lineage',list=read&&q.id===undefined&&!lineage;
   if(!keys(q,lineage?['resource','site','releaseId','id','view']:read&&!list?['resource','site','releaseId','id']:['resource','site','releaseId']))return invalid();
   if(lineage&&process.env.PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_LINEAGE_ENABLED!=='true')return res.status(503).json({ok:false,code:'SCENARIO_DEPLOYMENT_LINEAGE_NOT_READY'});
   const site=id(q.site),release=id(q.releaseId),b=read?{}:body(req),op=read?(lineage?'lineage':list?'list':'read'):b.action;
   if(!read&&op==='hold-recheck'){
    if(process.env.PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_HOLDS_ENABLED!=='true')return res.status(503).json({ok:false,code:'SCENARIO_DEPLOYMENT_HOLDS_NOT_READY'});
    if(!keys(b,['action']))return invalid();
    const c=await requireTenantContext(req,['owner']);
    const {data,error}=await c.client.rpc('psi_enterprise_scenario_deployment_review',{p_tenant:c.tenantId,p_site:site,p_release:release,p_id:null,p_op:'hold-recheck',p_snapshot:null,p_hash:null,p_reason:null});
    if(error)rpcError(error);
    if(data?.siteId!==site||data.releaseId!==release||data.state!=='held'||data.assessmentEnabled!==false||!int(data.heldCount,0,200))return unavailable();
    return res.status(200).json({ok:true,result:{siteId:site,releaseId:release,state:'held',heldCount:data.heldCount,assessmentEnabled:false}});
   }
   if(!read&&!['submit','approve','revoke','receipt-submit','receipt-approve','receipt-revoke'].includes(op))return invalid();
   const receipt=!read&&op.startsWith('receipt-'),action=receipt?op.slice(8):op,submit=action==='submit';
   const candidateId=list?null:id(read?q.id:b.id);
   if(!read&&!keys(b,submit?['action','id','snapshot']:['action','id','snapshotHash','reasonCode']))return invalid();
   const snapshot=submit?deploymentSnapshot(b.snapshot,site,release,invalid):null;
   const snapshotHash=!read&&!submit?hash(b.snapshotHash):null;
   const reasonCode=!read&&!submit?(action==='approve'?'deployment_evidence_verified':'candidate_withdrawn'):null;
   if(reasonCode!==null&&b.reasonCode!==reasonCode)return invalid();
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_deployment_review',{p_tenant:c.tenantId,p_site:site,p_release:release,p_id:candidateId,p_op:op,p_snapshot:snapshot,p_hash:snapshotHash,p_reason:reasonCode});
   if(error)rpcError(error);
   if(data?.assessmentEnabled!==false)return unavailable();
   const stateOk=(x:any)=>['pending','approve','revoke'].includes(x);
   if(list){
    if(data.siteId!==site||data.releaseId!==release||data.verification!=='historical_only'||!Array.isArray(data.rows)||data.rows.length>200)return unavailable();
    const seen=new Set<string>();const rows=data.rows.map((v:any)=>{
     if(!isId(v?.id)||seen.has(v.id)||!isId(v.scenarioId)||!scenarioDimension(v.dimension)||!isHash(v.snapshotHash)||!stamp(v.createdAt)||!stamp(v.startsAt)||!stamp(v.endsAt)||Date.parse(v.createdAt)>=Date.parse(v.startsAt)||Date.parse(v.startsAt)>=Date.parse(v.endsAt)||!int(v.targetCount,1,10000)||typeof v.ownSubmission!=='boolean'||!stateOk(v.state))return unavailable();
     seen.add(v.id);return {id:v.id,scenarioId:v.scenarioId,dimension:v.dimension,snapshotHash:v.snapshotHash,createdAt:v.createdAt,startsAt:v.startsAt,endsAt:v.endsAt,targetCount:v.targetCount,ownSubmission:v.ownSubmission,state:v.state};
    });
    return res.status(200).json({ok:true,result:{siteId:site,releaseId:release,assessmentEnabled:false,verification:'historical_only',rows}});
   }
   if(data.id!==candidateId)return unavailable();
   if(lineage){const projected=parseDeploymentLineage(data,{siteId:site,releaseId:release,id:candidateId!});if(!projected)return unavailable();return res.status(200).json({ok:true,result:projected});}
   if(read){
    if(!stateOk(data.state)||!isHash(data.snapshotHash)||typeof data.ownSubmission!=='boolean'||!stamp(data.createdAt)||!stamp(data.checkedAt)||Date.parse(data.checkedAt)<Date.parse(data.createdAt)||!(data.state==='pending'?data.decidedAt===null:stamp(data.decidedAt)&&Date.parse(data.decidedAt)>=Date.parse(data.createdAt)&&Date.parse(data.decidedAt)<=Date.parse(data.checkedAt))||!['withdrawn','window_ended','window_started','recheck_required','review_ready'].includes(data.eligibility))return unavailable();
    const saved=deploymentSnapshot(data.snapshot,site,release,unavailable),checked=Date.parse(data.checkedAt),starts=Date.parse(saved.startsAt),ends=Date.parse(saved.endsAt);
    if(Date.parse(data.createdAt)>=starts||(data.state==='revoke'?data.eligibility!=='withdrawn':checked>=ends?data.eligibility!=='window_ended':checked>=starts?data.eligibility!=='window_started':!['recheck_required','review_ready'].includes(data.eligibility)))return unavailable();
    if(!(data.previousCandidateId===null||(isId(data.previousCandidateId)&&data.previousCandidateId!==candidateId)))return unavailable();
    const holdReasons=['canonical_withdrawn','canonical_held','localization_withdrawn','localization_held','snapshot_recheck_failed','worker_account_changed','education_release_revoked'];
    if(!(data.holdReason===null?data.heldAt===null:holdReasons.includes(data.holdReason)&&stamp(data.heldAt)&&data.state!=='pending'&&Date.parse(data.heldAt)>=Date.parse(data.createdAt)&&Date.parse(data.heldAt)<=checked&&data.eligibility!=='review_ready'&&(data.state==='revoke'?Date.parse(data.heldAt)<=Date.parse(data.decidedAt):Date.parse(data.heldAt)>=Date.parse(data.decidedAt))))return unavailable();
    return res.status(200).json({ok:true,result:{id:candidateId,snapshot:saved,snapshotHash:data.snapshotHash,state:data.state,ownSubmission:data.ownSubmission,createdAt:data.createdAt,decidedAt:data.decidedAt,eligibility:data.eligibility,checkedAt:data.checkedAt,holdReason:data.holdReason,heldAt:data.heldAt,previousCandidateId:data.previousCandidateId,assessmentEnabled:false}});
   }
   if(receipt){
    if(data.action!==action||data.verification!=='self_exact'||!stamp(data.checkedAt)||!['received','not_confirmed'].includes(data.state)||(data.state==='received'?(!isHash(data.snapshotHash)||(!submit&&data.snapshotHash!==snapshotHash)||!stamp(data.receivedAt)||Date.parse(data.receivedAt)>Date.parse(data.checkedAt)):data.snapshotHash!==null||data.receivedAt!==null))return unavailable();
    return res.status(200).json({ok:true,result:{id:candidateId,action,verification:'self_exact',state:data.state,snapshotHash:data.snapshotHash,receivedAt:data.receivedAt,checkedAt:data.checkedAt,assessmentEnabled:false}});
   }
   if(data.state!==(submit?'submitted':action)||!isHash(data.snapshotHash)||(!submit&&data.snapshotHash!==snapshotHash)||!stamp(data.receivedAt))return unavailable();
   return res.status(200).json({ok:true,result:{id:candidateId,state:data.state,snapshotHash:data.snapshotHash,receivedAt:data.receivedAt,assessmentEnabled:false}});
  }
  if(resource==='scenario-deployment-candidate'){
   if(!['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED'].every(k=>process.env[k]==='true'))return res.status(503).json({ok:false,code:'SCENARIO_DEPLOYMENT_CANDIDATE_NOT_READY'});
   if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','site','releaseId','scenarioId','dimension','sourceHash','rubricHash'])||!scenarioDimension(q.dimension))return invalid();
   const site=id(q.site),release=id(q.releaseId),scenarioId=id(q.scenarioId),sourceHash=hash(q.sourceHash),rubricHash=hash(q.rubricHash),b=body(req);
   const iso=(v:any)=>stamp(v)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v);
   if(!keys(b,['startsAt','endsAt','languages'])||!iso(b.startsAt)||!iso(b.endsAt)||Date.parse(b.endsAt)<=Date.parse(b.startsAt)||Date.parse(b.endsAt)-Date.parse(b.startsAt)>7*86400000||!Array.isArray(b.languages)||b.languages.length<1||b.languages.length>12||!b.languages.every(lang)||!b.languages.includes('ko')||new Set(b.languages).size!==b.languages.length)return invalid();
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_deployment_candidate',{p_tenant:c.tenantId,p_site:site,p_release:release,p_scenario:scenarioId,p_dimension:q.dimension,p_source:sourceHash,p_rubric_hash:rubricHash,p_starts:b.startsAt,p_ends:b.endsAt,p_languages:b.languages});
   if(error)rpcError(error);
   if(data?.siteId!==site||data.releaseId!==release||data.scenarioId!==scenarioId||data.dimension!==q.dimension||data.sourceHash!==sourceHash||data.rubricHash!==rubricHash||!stamp(data.startsAt)||!stamp(data.endsAt)||Date.parse(data.startsAt)!==Date.parse(b.startsAt)||Date.parse(data.endsAt)!==Date.parse(b.endsAt)||!stamp(data.checkedAt)||Date.parse(data.checkedAt)>Date.parse(data.startsAt)||data.state!=='candidate_only'||data.assessmentEnabled!==false||!int(data.targetCount,1,10000)||!isHash(data.cohortHash)||!Array.isArray(data.languages)||data.languages.length!==b.languages.length)return unavailable();
   const seen=new Set<string>();const pins=data.languages.map((v:any,i:number)=>{
    if(v?.language!==b.languages[i]||seen.has(v.language)||(v.language==='ko'?[v.localizationId,v.localizedHash,v.translationId,v.translationHash].some(x=>x!==null):!isId(v.localizationId)||!isHash(v.localizedHash)||!isId(v.translationId)||!isHash(v.translationHash)))return unavailable();
    seen.add(v.language);return {language:v.language,localizationId:v.localizationId,localizedHash:v.localizedHash,translationId:v.translationId,translationHash:v.translationHash};
   });
   return res.status(200).json({ok:true,result:{siteId:site,releaseId:release,scenarioId,dimension:q.dimension,sourceHash,rubricHash,startsAt:data.startsAt,endsAt:data.endsAt,checkedAt:data.checkedAt,state:'candidate_only',assessmentEnabled:false,targetCount:data.targetCount,cohortHash:data.cohortHash,languages:pins}});
  }
  if(resource==='scenario-localizations'){
   if(process.env.PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED!=='true')return res.status(503).json({ok:false,code:'SCENARIO_LOCALIZATION_NOT_READY',message:'다국어 평가자료는 운영 승인 전입니다.'});
   const read=req.method==='GET',lineage=read&&q.view==='lineage',list=read&&q.id===undefined&&!lineage;
   if(!keys(q,lineage?['resource','site','releaseId','scenarioId','dimension','sourceHash','rubricHash','id','view']:read&&!list?['resource','site','releaseId','scenarioId','dimension','sourceHash','rubricHash','id']:['resource','site','releaseId','scenarioId','dimension','sourceHash','rubricHash'])||!scenarioDimension(q.dimension))return invalid();
   if(lineage&&process.env.PSI_ENTERPRISE_SCENARIO_LOCALIZATION_LINEAGE_ENABLED!=='true')return res.status(503).json({ok:false,code:'LOCALIZATION_LINEAGE_NOT_READY'});
   const site=id(q.site),release=id(q.releaseId),scenarioId=id(q.scenarioId),sourceHash=hash(q.sourceHash),rubricHash=hash(q.rubricHash);
   const b=read?{}:body(req),op=read?(lineage?'lineage':list?'list':'read'):b.action,submit=op==='submit';
   const reference=(v:any)=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{4,79}$/.test(v);
   if(!read&&['receipt-submit','receipt-approve','receipt-reject','receipt-revoke'].includes(op)){
    const action=op.slice(8),isSubmit=action==='submit',locId=id(b.id),translationHash=hash(b.translationHash);
    if(!keys(b,isSubmit?['action','id','translationHash','language','translationId','localized']:action==='revoke'?['action','id','translationHash','localizedHash','reasonCode']:['action','id','translationHash','localizedHash','reasonCode','languageEvidenceReference']))return invalid();
    if(isSubmit?(!foreign(b.language)||!isId(b.translationId)||!validScenarioLocalization(b.localized)):(!isHash(b.localizedHash)||!((action==='approve'&&b.reasonCode==='equivalence_verified')||(action==='reject'&&b.reasonCode==='equivalence_insufficient')||(action==='revoke'&&b.reasonCode==='version_withdrawn'))||(action!=='revoke'&&!reference(b.languageEvidenceReference))))return invalid();
    const c=await requireTenantContext(req,['owner','admin']);
    const {data,error}=await c.client.rpc('psi_enterprise_scenario_localization_self_receipt',{p_tenant:c.tenantId,p_site:site,p_release:release,p_scenario:scenarioId,p_dimension:q.dimension,p_source:sourceHash,p_rubric_hash:rubricHash,p_id:locId,p_action:action,p_translation_hash:translationHash,p_localized_hash:isSubmit?null:b.localizedHash,p_language:isSubmit?b.language:null,p_translation:isSubmit?id(b.translationId):null,p_localized:isSubmit?b.localized:null,p_reason_code:isSubmit?null:b.reasonCode,p_language_ref:!isSubmit&&action!=='revoke'?b.languageEvidenceReference:null});
    if(error)rpcError(error);
    if(data?.id!==locId||data.action!==action||data.verification!=='self_exact'||!stamp(data.checkedAt)||!['received','not_confirmed'].includes(data.state)||(data.state==='received'?(!stamp(data.receivedAt)||Date.parse(data.receivedAt)>Date.parse(data.checkedAt)):data.receivedAt!==null))return unavailable();
    return res.status(200).json({ok:true,result:{id:locId,action,verification:'self_exact',state:data.state,receivedAt:data.receivedAt,checkedAt:data.checkedAt}});
   }
   if(!read&&(!['submit','approve','reject','revoke'].includes(op)||!keys(b,submit?['action','id','language','translationId','localized']:op==='revoke'?['action','id','reasonCode']:['action','id','reasonCode','languageEvidenceReference'])))return invalid();
   const locId=list?null:id(read?q.id:b.id);
   if(submit&&(!foreign(b.language)||!isId(b.translationId)||!validScenarioLocalization(b.localized)))return invalid();
   if(!read&&!submit&&(!((op==='approve'&&b.reasonCode==='equivalence_verified')||(op==='reject'&&b.reasonCode==='equivalence_insufficient')||(op==='revoke'&&b.reasonCode==='version_withdrawn'))||(op!=='revoke'&&!reference(b.languageEvidenceReference))))return invalid();
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_localization_admin',{p_tenant:c.tenantId,p_site:site,p_release:release,p_scenario:scenarioId,p_dimension:q.dimension,p_source:sourceHash,p_rubric_hash:rubricHash,p_op:op,p_id:locId,p_language:submit?b.language:null,p_translation:submit?id(b.translationId):null,p_localized:submit?b.localized:null,p_reason_code:!read&&!submit?b.reasonCode:null,p_language_ref:!read&&!submit&&op!=='revoke'?b.languageEvidenceReference:null});
   if(error)rpcError(error);
   if(lineage){const result=parseLocalizationLineage(data,{site,releaseId:release,scenarioId,localizationId:locId!,dimension:q.dimension});if(!result)return unavailable();return res.status(200).json({ok:true,result});}
   if(list){
    if(data?.scenarioId!==scenarioId||data.rubricHash!==rubricHash||typeof data.canonicalCurrent!=='boolean'||data.assessmentEnabled!==false||!Array.isArray(data.rows)||data.rows.length>200)return unavailable();
    const seen=new Set<string>();const rows=data.rows.map((r:any)=>{const m=rowMeta(r);if(seen.has(m.id)||!foreign(r.language)||!isId(r.translation_id)||!isHash(r.translation_hash)||!isHash(r.localized_hash)||!validLocalizationHold(r.hold_reason,r.held_at,r.state))return unavailable();seen.add(m.id);return {...m,language:r.language,translation_id:r.translation_id,translation_hash:r.translation_hash,localized_hash:r.localized_hash,hold_reason:r.hold_reason,held_at:r.held_at};});
    return res.status(200).json({ok:true,result:{scenarioId,rubricHash,canonicalCurrent:data.canonicalCurrent,assessmentEnabled:false,rows}});
   }
   if(read){
    if(data?.id!==locId||data.scenarioId!==scenarioId||data.sourceHash!==sourceHash||data.rubricHash!==rubricHash||!foreign(data.language)||!isId(data.translationId)||!isHash(data.translationHash)||!isHash(data.localizedHash)||!validScenarioLocalization(data.localized)||!reviewState(data.state)||typeof data.ownSubmission!=='boolean'||typeof data.reviewEligible!=='boolean'||(data.reviewEligible&&(data.state!=='approve'||data.holdReason!==null))||!validLocalizationHold(data.holdReason,data.heldAt,data.state)||data.assessmentEnabled!==false)return unavailable();
    const validReason=data.state==='pending'?data.reasonCode===null&&data.languageEvidenceReference===null:data.state==='revoke'?data.reasonCode==='version_withdrawn'&&data.languageEvidenceReference===null:reference(data.languageEvidenceReference)&&data.reasonCode===(data.state==='approve'?'equivalence_verified':'equivalence_insufficient');
    if(!validReason)return unavailable();
    return res.status(200).json({ok:true,result:{id:locId,scenarioId,sourceHash,rubricHash,language:data.language,translationId:data.translationId,translationHash:data.translationHash,localizedHash:data.localizedHash,localized:data.localized,state:data.state,ownSubmission:data.ownSubmission,reviewEligible:data.reviewEligible,holdReason:data.holdReason,heldAt:data.heldAt,assessmentEnabled:false,languageEvidenceReference:data.languageEvidenceReference,reasonCode:data.reasonCode}});
   }
   if(data?.id!==locId||data.state!==(submit?'submitted':op)||!isHash(data.localizedHash))return unavailable();
   return res.status(200).json({ok:true,result:{id:locId,state:data.state,localizedHash:data.localizedHash}});
  }
  if(resource==='scenario-language-qualifications'){
   if(process.env.PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED!=='true')return res.status(503).json({ok:false,code:'LANGUAGE_QUALIFICATION_NOT_READY',message:'언어 검수 자격 관리는 운영 승인 전입니다.'});
   if(!keys(q,['resource','site']))return invalid();
   const site=id(q.site),read=req.method==='GET',b=read?{}:body(req),op=read?'list':b.action,submit=op==='submit';
   if(op==='hold-localization-recheck'){
    if(process.env.PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_LOCALIZATION_HOLDS_ENABLED!=='true')return res.status(503).json({ok:false,code:'LOCALIZATION_HOLDS_NOT_READY'});
    if(!keys(b,['action']))return invalid();
    const c=await requireTenantContext(req,['owner']);
    const {data,error}=await c.client.rpc('psi_enterprise_scenario_localization_hold_recheck',{p_tenant:c.tenantId,p_site:site});
    if(error)rpcError(error);
    if(data?.siteId!==site||data.state!=='held'||!int(data.heldCount,0,1000000))return unavailable();
    return res.status(200).json({ok:true,result:{siteId:site,state:'held',heldCount:data.heldCount}});
   }
   const reference=(v:any)=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{4,79}$/.test(v),types=['language_credential','documented_language_competency'];
   if(!read&&(!['submit','approve','reject','revoke'].includes(op)||!keys(b,submit?['action','id','qualificationId','language','evidenceReference','evidenceType','expiresAt']:['action','id','reasonCode'])))return invalid();
   const languageQualificationId=read?null:id(b.id),qualificationId=submit?id(b.qualificationId):null;
   if(submit&&(!foreign(b.language)||!reference(b.evidenceReference)||!types.includes(b.evidenceType)||!stamp(b.expiresAt)))return invalid();
   if(!read&&!submit&&!((op==='approve'&&b.reasonCode==='evidence_verified')||(op==='reject'&&b.reasonCode==='evidence_insufficient')||(op==='revoke'&&['qualification_withdrawn','scope_changed'].includes(b.reasonCode))))return invalid();
   const c=await requireTenantContext(req,op==='approve'||op==='reject'?['owner']:['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_language_admin',{p_tenant:c.tenantId,p_site:site,p_op:op,p_id:languageQualificationId,p_qualification:qualificationId,p_language:submit?b.language:null,p_ref:submit?b.evidenceReference:null,p_type:submit?b.evidenceType:null,p_expiry:submit?b.expiresAt:null,p_reason:!read&&!submit?b.reasonCode:null});
   if(error)rpcError(error);
   if(read){
    if(data?.siteId!==site||data.definitionVersion!=='scenario-language-v1-pilot'||typeof data.canDecide!=='boolean'||!Array.isArray(data.rows)||data.rows.length>1000)return unavailable();
    const seen=new Set<string>();const rows=data.rows.map((r:any)=>{if(!isId(r?.id)||seen.has(r.id)||!isId(r.qualification_id)||!isId(r.reviewer_id)||!scenarioDimension(r.dimension)||!foreign(r.language)||!reference(r.evidence_ref)||!types.includes(r.evidence_type)||!stamp(r.expires_at)||!stamp(r.created_at)||typeof r.own_submission!=='boolean'||(!data.canDecide&&!r.own_submission)||!reviewState(r.state)||typeof r.current!=='boolean'||(r.current&&r.state!=='approve'))return unavailable();seen.add(r.id);return {id:r.id,qualification_id:r.qualification_id,reviewer_id:r.reviewer_id,dimension:r.dimension,language:r.language,evidence_ref:r.evidence_ref,evidence_type:r.evidence_type,expires_at:r.expires_at,created_at:r.created_at,own_submission:r.own_submission,state:r.state,current:r.current};});
    return res.status(200).json({ok:true,result:{siteId:site,definitionVersion:data.definitionVersion,canDecide:data.canDecide,rows}});
   }
   if(data?.id!==languageQualificationId||data.state!==(submit?'submitted':op))return unavailable();
   return res.status(200).json({ok:true,result:{id:languageQualificationId,state:data.state}});
  }
  if(resource==='scenario-reviewer-qualifications'){
   if(process.env.PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED!=='true')return res.status(503).json({ok:false,code:'REVIEWER_NOT_READY',message:'검수자 자격 관리는 운영 승인 전입니다.'});
   if(!keys(q,['resource','site']))return invalid();
   const site=id(q.site),read=req.method==='GET',b=read?{}:body(req),op=read?'list':b.action,submit=op==='submit';
   if(op==='hold-recheck'){
    if(!keys(b,['action']))return invalid();
    const c=await requireTenantContext(req,['owner']);
    const {data,error}=await c.client.rpc('psi_enterprise_safety_scenario_reviewer_admin',{p_tenant:c.tenantId,p_site:site,p_op:op,p_id:null,p_dimension:null,p_evidence_ref:null,p_evidence_type:null,p_expires_at:null,p_reason_code:null});
    if(error)rpcError(error);
    if(data?.siteId!==site||data.state!=='held'||!int(data.heldCount,0,1000000))return unavailable();
    return res.status(200).json({ok:true,result:{siteId:site,state:'held',heldCount:data.heldCount}});
   }
   const reference=(v:any)=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{4,79}$/.test(v);
   const types=['professional_credential','documented_competency'];
   if(!read&&['receipt-submit','receipt-approve','receipt-reject','receipt-revoke','delegate-receipt'].includes(op)){
    if(process.env.PSI_ENTERPRISE_SCENARIO_QUALIFICATION_RECEIPT_ENABLED!=='true')return res.status(503).json({ok:false,code:'QUALIFICATION_RECEIPT_NOT_READY',message:'검수 자격 접수 감사는 운영 승인 전입니다.'});
    const delegated=op==='delegate-receipt',action=delegated?b.event:op.slice(8),isSubmit=action==='submit';
    if(delegated){
     if(!keys(b,['action','id','event','auditId','purpose'])||!['submit','approve','reject','revoke'].includes(action)||!['ack_lost','access_revoked','qualification_changed'].includes(b.purpose))return invalid();
    }else if(!keys(b,isSubmit?['action','id','dimension','evidenceReference','evidenceType','expiresAt']:['action','id','reasonCode']))return invalid();
    if(!delegated&&(isSubmit?(!scenarioDimension(b.dimension)||!reference(b.evidenceReference)||!types.includes(b.evidenceType)||!stamp(b.expiresAt)):!((action==='approve'&&b.reasonCode==='evidence_verified')||(action==='reject'&&b.reasonCode==='evidence_insufficient')||(action==='revoke'&&['qualification_withdrawn','scope_changed'].includes(b.reasonCode)))))return invalid();
    const qualificationId=id(b.id),auditId=delegated?id(b.auditId):null,mode=delegated?'metadata_only':'self_exact';
    const c=await requireTenantContext(req,delegated?['owner']:['owner','admin']);
    const {data,error}=await c.client.rpc('psi_enterprise_safety_scenario_qualification_receipt',{p_tenant:c.tenantId,p_site:site,p_id:qualificationId,p_action:action,p_mode:mode,p_audit:auditId,p_purpose:delegated?b.purpose:'self_recovery',p_dimension:!delegated&&isSubmit?b.dimension:null,p_evidence_ref:!delegated&&isSubmit?b.evidenceReference:null,p_evidence_type:!delegated&&isSubmit?b.evidenceType:null,p_expires_at:!delegated&&isSubmit?b.expiresAt:null,p_reason_code:!delegated&&!isSubmit?b.reasonCode:null});
    if(error)rpcError(error);
    if(!isId(data?.auditId)||(delegated&&data.auditId!==auditId)||data.qualificationId!==qualificationId||data.action!==action||data.verification!==mode||!stamp(data.checkedAt)||!['received','not_confirmed'].includes(data.state)||(data.state==='received'?(!stamp(data.receivedAt)||Date.parse(data.receivedAt)>Date.parse(data.checkedAt)):data.receivedAt!==null))return unavailable();
    return res.status(200).json({ok:true,result:{auditId:data.auditId,qualificationId,action,verification:mode,state:data.state,receivedAt:data.receivedAt,checkedAt:data.checkedAt}});
   }
   if(!read&&(!['submit','approve','reject','revoke'].includes(op)||!keys(b,submit?['action','id','dimension','evidenceReference','evidenceType','expiresAt']:['action','id','reasonCode'])))return invalid();
   const qualificationId=read?null:id(b.id);
   if(submit&&(!scenarioDimension(b.dimension)||!reference(b.evidenceReference)||!types.includes(b.evidenceType)||!stamp(b.expiresAt)))return invalid();
   if(!read&&!submit&&!((op==='approve'&&b.reasonCode==='evidence_verified')||(op==='reject'&&b.reasonCode==='evidence_insufficient')||(op==='revoke'&&['qualification_withdrawn','scope_changed'].includes(b.reasonCode))))return invalid();
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_safety_scenario_reviewer_admin',{p_tenant:c.tenantId,p_site:site,p_op:op,p_id:qualificationId,p_dimension:submit?b.dimension:null,p_evidence_ref:submit?b.evidenceReference:null,p_evidence_type:submit?b.evidenceType:null,p_expires_at:submit?b.expiresAt:null,p_reason_code:!read&&!submit?b.reasonCode:null});
   if(error)rpcError(error);
   if(read){
    if(data?.siteId!==site||data.definitionVersion!=='scenario-reviewer-v1-pilot'||typeof data.canDecide!=='boolean'||!Array.isArray(data.rows)||data.rows.length>500)return unavailable();
    const seen=new Set<string>();const rows=data.rows.map((r:any)=>{if(!isId(r?.id)||seen.has(r.id)||!isId(r.reviewer_id)||!scenarioDimension(r.dimension)||!reference(r.evidence_ref)||!types.includes(r.evidence_type)||!stamp(r.expires_at)||!stamp(r.created_at)||typeof r.own_submission!=='boolean'||(!data.canDecide&&!r.own_submission)||!['pending','approve','reject','revoke','expired'].includes(r.state))return unavailable();seen.add(r.id);return {id:r.id,reviewer_id:r.reviewer_id,dimension:r.dimension,evidence_ref:r.evidence_ref,evidence_type:r.evidence_type,expires_at:r.expires_at,created_at:r.created_at,own_submission:r.own_submission,state:r.state};});
    return res.status(200).json({ok:true,result:{siteId:site,definitionVersion:data.definitionVersion,canDecide:data.canDecide,rows}});
   }
   if(data?.id!==qualificationId||data.state!==(submit?'submitted':op))return unavailable();
   return res.status(200).json({ok:true,result:{id:qualificationId,state:data.state}});
  }
  if(resource==='scenario-localization-receipt-check'){
   if(process.env.PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_LOCALIZATION_RECEIPT_CHECK_ENABLED!=='true')return res.status(503).json({ok:false,code:'SCENARIO_LOCALIZATION_RECEIPT_NOT_READY',message:'다국어 평가자료 접수 감사는 운영 승인 전입니다.'});
   if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','site','releaseId']))return invalid();
   const b=body(req);
   if(!keys(b,['auditId','scenarioId','localizationId','dimension','action','sourceHash','rubricHash','translationHash','localizedHash','purpose'])||!scenarioDimension(b.dimension)||!['submit','approve','reject','revoke'].includes(b.action)||!['ack_lost','access_revoked','release_expired','version_withdrawn','qualification_changed'].includes(b.purpose))return invalid();
   const site=id(q.site),release=id(q.releaseId),auditId=id(b.auditId),scenarioId=id(b.scenarioId),localizationId=id(b.localizationId),sourceHash=hash(b.sourceHash),rubricHash=hash(b.rubricHash),translationHash=hash(b.translationHash),localizedHash=hash(b.localizedHash);
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_scenario_localization_receipt_check',{p_tenant:c.tenantId,p_site:site,p_release:release,p_audit:auditId,p_scenario:scenarioId,p_localization:localizationId,p_dimension:b.dimension,p_action:b.action,p_source:sourceHash,p_rubric_hash:rubricHash,p_translation_hash:translationHash,p_localized_hash:localizedHash,p_purpose:b.purpose});
   if(error)rpcError(error);
   if(data?.auditId!==auditId||data.scenarioId!==scenarioId||data.localizationId!==localizationId||data.action!==b.action||data.verification!=='metadata_only'||!stamp(data.checkedAt)||!['received','not_confirmed'].includes(data.state)||(data.state==='received'?(!stamp(data.receivedAt)||Date.parse(data.receivedAt)>Date.parse(data.checkedAt)):data.receivedAt!==null))return unavailable();
   return res.status(200).json({ok:true,result:{auditId,scenarioId,localizationId,action:b.action,verification:'metadata_only',state:data.state,receivedAt:data.receivedAt,checkedAt:data.checkedAt}});
  }
  if(resource==='scenario-receipt-check'){
   if(process.env.PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED!=='true'||process.env.PSI_ENTERPRISE_SCENARIO_RECEIPT_CHECK_ENABLED!=='true')return res.status(503).json({ok:false,code:'SCENARIO_RECEIPT_NOT_READY',message:'시나리오 접수 감사 확인은 운영 승인 전입니다.'});
   if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','site','releaseId']))return invalid();
   const b=body(req);
   if(!keys(b,['auditId','scenarioId','dimension','action','rubricHash','purpose'])||!scenarioDimension(b.dimension)||!['submit','approve','reject','revoke'].includes(b.action)||!['ack_lost','access_revoked','release_expired','version_withdrawn'].includes(b.purpose))return invalid();
   const site=id(q.site),release=id(q.releaseId),auditId=id(b.auditId),scenarioId=id(b.scenarioId),rubricHash=hash(b.rubricHash);
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_safety_scenario_receipt_check',{p_tenant:c.tenantId,p_site:site,p_release:release,p_audit:auditId,p_scenario:scenarioId,p_dimension:b.dimension,p_action:b.action,p_hash:rubricHash,p_purpose:b.purpose});
   if(error)rpcError(error);
   if(data?.auditId!==auditId||data.scenarioId!==scenarioId||data.action!==b.action||data.verification!=='metadata_only'||!stamp(data.checkedAt)||!['received','not_confirmed'].includes(data.state)||(data.state==='received'?!stamp(data.receivedAt):data.receivedAt!==null))return unavailable();
   return res.status(200).json({ok:true,result:{auditId,scenarioId,action:b.action,verification:'metadata_only',state:data.state,receivedAt:data.receivedAt,checkedAt:data.checkedAt}});
  }
  if(resource==='safety-scenarios'){
   if(process.env.PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED!=='true')return res.status(503).json({ok:false,code:'SCENARIO_NOT_READY',message:'안전 시나리오는 운영 승인 전입니다.'});
   const read=req.method==='GET',list=read&&q.id===undefined;
   if(!keys(q,list||!read?['resource','site','releaseId']:['resource','site','releaseId','id','dimension','sourceHash']))return invalid();
   const site=id(q.site),release=id(q.releaseId),b=read?{}:body(req);
   const op=read?(list?'list':'read'):b.action;
   const receipt=!read&&['receipt-submit','receipt-approve','receipt-reject','receipt-revoke'].includes(op),submit=op==='submit'||op==='receipt-submit';
   if(!read&&(!['submit','approve','reject','revoke','receipt-submit','receipt-approve','receipt-reject','receipt-revoke'].includes(op)||!keys(b,submit?['action','id','dimension','sourceHash','rubric']:['action','id','dimension','sourceHash','reason','reviewReference'])))return invalid();
   const v=read?q:b,scenarioId=list?null:id(v.id),dimension=list?null:v.dimension,source=list?null:hash(v.sourceHash);
   if(!list&&!scenarioDimension(dimension))return invalid();
   if(submit&&!validScenarioRubric(dimension,b.rubric))return invalid();
   if(!read&&!submit&&(!str(b.reason,10,1000)||!str(b.reviewReference,5,300)))return invalid();
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_safety_scenario_admin',{p_tenant:c.tenantId,p_site:site,p_release:release,p_op:op,p_id:scenarioId,p_dimension:dimension,p_source:source,p_rubric:submit?b.rubric:null,p_reason:!read&&!submit?b.reason.trim():null,p_review_ref:!read&&!submit?b.reviewReference.trim():null});
   if(error)rpcError(error);
   if(list){
    if(data?.siteId!==site||data.releaseId!==release||data.definitionVersion!=='safety-scenario-v1-pilot'||data.assessmentEnabled!==false||!isHash(data.sourceHash)||typeof data.sourceTextKo!=='string'||digest(data.sourceTextKo)!==data.sourceHash||!stamp(data.expiresAt)||typeof data.revoked!=='boolean'||!Array.isArray(data.rows)||data.rows.length>100)return unavailable();
    const seen=new Set<string>();const rows=data.rows.map((r:any)=>{if(!isId(r?.id)||seen.has(r.id)||!scenarioDimension(r.dimension)||!isHash(r.rubric_hash)||!stamp(r.created_at)||typeof r.own_submission!=='boolean'||!reviewState(r.state)||!int(r.opportunity_count,1,20)||typeof r.can_review!=='boolean'||(r.can_review&&(r.state!=='pending'||r.own_submission))||!(r.state==='approve'?['current','recheck_required']:['not_applicable']).includes(r.review_status))return unavailable();seen.add(r.id);return {id:r.id,dimension:r.dimension,rubric_hash:r.rubric_hash,created_at:r.created_at,own_submission:r.own_submission,state:r.state,opportunity_count:r.opportunity_count,review_status:r.review_status,can_review:r.can_review};});
    return res.status(200).json({ok:true,result:{siteId:site,releaseId:release,definitionVersion:data.definitionVersion,sourceHash:data.sourceHash,sourceTextKo:data.sourceTextKo,expiresAt:data.expiresAt,revoked:data.revoked,assessmentEnabled:false,rows}});
   }
   if(receipt){
    const action=op.slice(8);
    if(data?.id!==scenarioId||data.action!==action||!['received','not_confirmed'].includes(data.state))return unavailable();
    if(data.state==='not_confirmed')return res.status(200).json({ok:true,result:{id:scenarioId,action,state:'not_confirmed'}});
    if(!isHash(data.rubricHash)||!stamp(data.receivedAt))return unavailable();
    return res.status(200).json({ok:true,result:{id:scenarioId,action,state:'received',rubricHash:data.rubricHash,receivedAt:data.receivedAt}});
   }
   if(data?.id!==scenarioId||!isHash(data.rubricHash))return unavailable();
   if(read){
    if(data.dimension!==dimension||data.sourceHash!==source||data.definitionVersion!=='safety-scenario-v1-pilot'||data.assessmentEnabled!==false||!reviewState(data.state)||typeof data.ownSubmission!=='boolean'||!validScenarioRubric(dimension,data.rubric)||data.opportunityCount!==data.rubric.opportunities.length||typeof data.canReview!=='boolean'||(data.canReview&&(data.state!=='pending'||data.ownSubmission))||!(data.state==='approve'?['current','recheck_required']:['not_applicable']).includes(data.reviewStatus)||(data.state==='pending'?(data.reviewReference!==null||data.reviewReason!==null):(!str(data.reviewReference,5,300)||!str(data.reviewReason,10,1000))))return unavailable();
    return res.status(200).json({ok:true,result:{id:scenarioId,dimension,definitionVersion:data.definitionVersion,sourceHash:source,rubricHash:data.rubricHash,rubric:data.rubric,state:data.state,ownSubmission:data.ownSubmission,reviewReference:data.reviewReference,reviewReason:data.reviewReason,opportunityCount:data.opportunityCount,assessmentEnabled:false,reviewStatus:data.reviewStatus,canReview:data.canReview}});
   }
   if(data.state!==(op==='submit'?'submitted':op))return unavailable();
   return res.status(200).json({ok:true,result:{id:scenarioId,state:data.state,rubricHash:data.rubricHash}});
  }
  if(resource==='quiz-review-overview'){
   if(process.env.PSI_ENTERPRISE_QUIZ_REVIEW_OVERVIEW_ENABLED!=='true')return res.status(503).json({ok:false,code:'QUIZ_OVERVIEW_NOT_READY',message:'교육이해도 경영진 현황은 운영 승인 전입니다.'});
   if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','audience'])||!['hq','executive'].includes(q.audience)||req.headers?.['x-psi-tenant-id']!==undefined)return invalid();
   const c=await authenticateTenantUser(req);
   const {data,error}=await c.client.rpc('psi_enterprise_quiz_review_overview',{p_audience:q.audience});
   if(error)rpcError(error);
   if(data?.audience!==q.audience||data.definitionVersion!=='quiz-review-v1-pilot'||!stamp(data.asOf)||!Array.isArray(data.rows)||data.rows.length>200)return unavailable();
   const seen=new Set<string>();
   const rows=data.rows.map((r:any)=>{
    if(!isId(r?.tenant_id)||!isId(r?.site_id)||!str(r.tenant_name,1,200)||!str(r.site_name,1,200)||!['review_candidate','no_candidate'].includes(r.review_state))return unavailable();
    const k=r.tenant_id+':'+r.site_id;if(seen.has(k))return unavailable();seen.add(k);
    return {tenant_id:r.tenant_id,site_id:r.site_id,tenant_name:r.tenant_name,site_name:r.site_name,review_state:r.review_state};
   });
   return res.status(200).json({ok:true,result:{audience:q.audience,definitionVersion:'quiz-review-v1-pilot',asOf:data.asOf,rows}});
  }
  if(resource==='quiz-comprehension'){
   if(process.env.PSI_ENTERPRISE_QUIZ_COMPREHENSION_ENABLED!=='true')return res.status(503).json({ok:false,code:'QUIZ_METRIC_NOT_READY',message:'교육이해도 지표는 운영 승인 전입니다.'});
   if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','releaseId','site']))return invalid();
   const release=id(q.releaseId),site=id(q.site);
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_quiz_comprehension_summary',{p_tenant:c.tenantId,p_site:site,p_release:release});
   if(error)rpcError(error);
   if(data?.releaseId!==release||data.siteId!==site||data.definitionVersion!=='comprehension-v1-pilot'||!stamp(data.asOf)||!stamp(data.closedAt)||!['open','revoked','source_changed','no_valid_version','evidence_invalid','suppressed','available'].includes(data.state))return unavailable();
   const base={releaseId:release,siteId:site,definitionVersion:data.definitionVersion,asOf:data.asOf,closedAt:data.closedAt,state:data.state};
   if(data.state!=='available')return res.status(200).json({ok:true,result:base});
   const {targetCount,responseCount,missingCount,correctCount,questionCount,comprehensionPercent,coveragePercent}=data;
   if(Date.parse(data.closedAt)>Date.parse(data.asOf)||!isId(data.quizId)||!isHash(data.sourceHash)||!int(targetCount,10,100000)||!int(responseCount,10,targetCount)||missingCount!==targetCount-responseCount||(missingCount!==0&&missingCount<5)||!int(questionCount,responseCount,responseCount*20)||questionCount%responseCount!==0||!int(correctCount,5,questionCount-5)||comprehensionPercent!==Math.round(1000*correctCount/questionCount)/10||coveragePercent!==Math.round(1000*responseCount/targetCount)/10)return unavailable();
   return res.status(200).json({ok:true,result:{...base,quizId:data.quizId,sourceHash:data.sourceHash,targetCount,responseCount,missingCount,correctCount,questionCount,comprehensionPercent,coveragePercent}});
  }
  if(resource==='quiz-receipt-check'){
   if(process.env.PSI_ENTERPRISE_QUIZ_RECEIPT_CHECK_ENABLED!=='true')return res.status(503).json({ok:false,code:'QUIZ_RECEIPT_NOT_READY',message:'본사 접수 확인 기능은 운영 승인 전입니다.'});
   if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});}
   if(!keys(q,['resource','releaseId','site']))return invalid();
   const b=body(req),purpose=b.purpose;
   if(!keys(b,['auditId','requestId','purpose'])||!['ack_lost','release_expired','access_revoked','version_withdrawn'].includes(purpose))return invalid();
   const auditId=id(b.auditId),requestId=id(b.requestId),release=id(q.releaseId),site=id(q.site);
   const c=await requireTenantContext(req,['owner','admin']);
   const {data,error}=await c.client.rpc('psi_enterprise_quiz_receipt_check',{p_tenant:c.tenantId,p_site:site,p_release:release,p_id:auditId,p_request:requestId,p_purpose:purpose});
   if(error)rpcError(error);
   if(data?.auditId!==auditId||data.requestId!==requestId||!stamp(data.checkedAt)||!['received','not_found'].includes(data.state)||(data.state==='received'?!stamp(data.receivedAt):data.receivedAt!==null))return unavailable();
   return res.status(200).json({ok:true,result:{auditId,requestId,state:data.state,receivedAt:data.receivedAt,checkedAt:data.checkedAt}});
  }
  if(!worker&&!localized&&resource!=='education-quizzes')return invalid();
  const release=id(q.releaseId),post=req.method==='POST';
  if(worker){
   if(!keys(q,['resource','releaseId','workerId','language'])||req.headers?.['x-psi-tenant-id']!==undefined||!lang(q.language))return invalid();
   const workerId=id(q.workerId),language=q.language;
   const params:any={p_release:release,p_worker:workerId,p_language:language};
   let submitted:undefined|{quizId:string;requestId:string;localizationId:string|null};
   if(post){
    const b=body(req);
    if(!keys(b,['quizId','requestId','localizationId','answers'])||!validLocalization(language,b.localizationId)||!Array.isArray(b.answers)||b.answers.length<1||b.answers.length>20||!b.answers.every((x:any)=>int(x,0,3)))return invalid();
    submitted={quizId:id(b.quizId),requestId:id(b.requestId),localizationId:b.localizationId===null?null:id(b.localizationId)};
    Object.assign(params,{p_quiz:submitted.quizId,p_request:submitted.requestId,p_localization:submitted.localizationId,p_answers:b.answers});
   }
   const c=await authenticateTenantUser(req);
   const {data,error}=await c.client.rpc('psi_enterprise_quiz_worker',params);if(error)rpcError(error);
   return res.status(200).json({ok:true,result:workerResult(data,language,submitted)});
  }
  if(!keys(q,localized?['resource','releaseId','site','quizId','sourceHash','id']:['resource','releaseId','site','id','sourceHash']))return invalid();
  const site=id(q.site),quiz=localized?id(q.quizId):null;
  if(post&&(q.id!==undefined||(!localized&&q.sourceHash!==undefined)))return invalid();
  if(!post&&!localized&&q.id===undefined&&q.sourceHash!==undefined)return invalid();
  const source=localized?hash(q.sourceHash):(!post&&q.id!==undefined?hash(q.sourceHash):null);
  const c=await requireTenantContext(req,['owner','admin']);
  const params:any={p_tenant:c.tenantId,p_site:site,p_release:release,p_op:'list',p_id:null,p_source:source};
  if(localized)params.p_quiz=quiz;
  if(!post&&q.id!==undefined){params.p_op='read';params.p_id=id(q.id);}
  if(post){
   const b=body(req),action=b.action;
   if(!['submit','approve','reject','revoke'].includes(action))return invalid();
   const allowed=['action','id',...(!localized?['sourceHash']:[]),...(action==='submit'?(localized?['language','translationId','questions']:['questions']):['reason'])];
   if(!keys(b,allowed))return invalid();
   Object.assign(params,{p_op:action,p_id:id(b.id),p_source:localized?source:hash(b.sourceHash)});
   if(action==='submit'){
    params.p_questions=questions(b.questions,!localized,invalid);
    if(localized){if(!foreign(b.language))return invalid();params.p_language=b.language;params.p_translation=id(b.translationId);}
   }else{if(!str(b.reason,10,1000))return invalid();params.p_reason=b.reason.trim();}
  }
  const {data,error}=await c.client.rpc(localized?'psi_enterprise_quiz_localization_admin':'psi_enterprise_quiz_admin',params);if(error)rpcError(error);
  if(post){
   if(data?.id!==params.p_id||data.state!==(params.p_op==='submit'?'submitted':params.p_op))return unavailable();
   return res.status(200).json({ok:true,result:{id:data.id,state:data.state}});
  }
  if(params.p_op==='read'){
   if(data?.id!==params.p_id||!reviewState(data.state)||typeof data.ownSubmission!=='boolean'||!(data.reviewReason===null||str(data.reviewReason,10,1000)))return unavailable();
   const common={id:data.id,state:data.state,ownSubmission:data.ownSubmission,reviewReason:data.reviewReason};
   if(localized){
    if(!foreign(data.language)||!isId(data.translationId)||!isHash(data.translationHash))return unavailable();
    const translated=questions(data.questions,false,unavailable),canonical=questions(data.canonicalQuestions,true,unavailable);
    if(translated.length!==canonical.length||translated.some((x:any,i:number)=>x.choices.length!==canonical[i].choices.length))return unavailable();
    return res.status(200).json({ok:true,result:{...common,language:data.language,translationId:data.translationId,translationHash:data.translationHash,questions:translated,canonicalQuestions:canonical}});
   }
   if(data.sourceHash!==source)return unavailable();
   return res.status(200).json({ok:true,result:{...common,sourceHash:source,questions:questions(data.questions,true,unavailable)}});
  }
  if(!Array.isArray(data?.rows)||data.rows.length>(localized?200:100))return unavailable();
  const ids=new Set<string>();
  const rows=data.rows.map((r:any)=>{
   const meta=rowMeta(r);if(ids.has(meta.id))return unavailable();ids.add(meta.id);
   if(localized){if(!foreign(r.language)||!isId(r.translation_id)||!isHash(r.translation_hash))return unavailable();return {...meta,language:r.language,translation_id:r.translation_id,translation_hash:r.translation_hash};}
   if(!int(r.question_count,1,20))return unavailable();return {...meta,question_count:r.question_count};
  });
  if(localized){if(data.quizId!==quiz||data.sourceHash!==source)return unavailable();return res.status(200).json({ok:true,result:{quizId:quiz,sourceHash:source,rows}});}
  if(data.releaseId!==release||!str(data.sourceTextKo,1,30000)||data.sourceHash!==digest(data.sourceTextKo)||!stamp(data.expiresAt)||typeof data.revoked!=='boolean')return unavailable();
  return res.status(200).json({ok:true,result:{releaseId:release,sourceHash:data.sourceHash,sourceTextKo:data.sourceTextKo,expiresAt:data.expiresAt,revoked:data.revoked,rows}});
 }catch(e){return sendTenantError(res,e);}
}

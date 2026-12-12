// Real React components in isolated Chromium; mocked authorization and API, no real accounts.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const qrDecoderPath=process.env.PSI_QR_DECODER_PATH;
const decodeQr=qrDecoderPath?createRequire(import.meta.url)(qrDecoderPath):null;
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from 'playwright';
const dir=await mkdtemp(join(process.cwd(),'.psi-quiz-qa-'));
const id=n=>'e9930000-0000-4000-8000-'+String(n).padStart(12,'0');
const userId=id(1),site=id(2),releaseId=id(3),workerId=id(4),translationId=id(5);
const source='합성 교육자료: 작업 전 위험요인을 확인한다.';
const sourceHash=createHash('sha256').update(source).digest('hex');
const translation='Synthetic approved Vietnamese education';
const bodyHash=createHash('sha256').update(translation).digest('hex');
const expiresAt='2099-01-01T00:00:00.000Z',stamp='2026-12-10T12:00:00.000Z';
let server,browser,canonical,localized,receipt,savedBody,withdrawn=false,attempts=0,adminBody,adminAttempts=0;
const requests=[];let auditBody,auditAttempts=0,metricState='available',overviewState='review_candidate',scenarioRow,scenarioAttempts=0,scenarioBody,scenarioReceiptChecks=0,scenarioAuditBody,scenarioAuditAttempts=0,qualification,qualificationBody,qualificationAttempts=0,qualificationReceiptAttempts=0,qualificationAuditBody,qualificationAuditAttempts=0,languageQualification,languageBody,languageAttempts=0,scenarioLoc,scenarioLocBody,scenarioLocAttempts=0,locCanonicalBlocked=false,locTranslationChanged=false,locReceiptChecks=0,locReviewAttempts=0,locReviewBody,locAuditBody,locAuditAttempts=0,locAuditDenied=false,locHoldReason=null,locSweepAttempts=0,lineageAttempts=0,deploymentAttempts=0,deploymentMode='mismatch',savedDeployment,reviewState='pending',reviewMutationCount=0,reviewReceiptCount=0,reviewEligibility='review_ready',reviewHeldAt=null,deploymentSweepAttempts=0,deploymentSweepMode='valid',deploymentLineageAttempts=0,workerCandidateMode='valid',workerCandidateCalls=0,qrCalls=0,qrRevoked=false,adminQrRecord=null,adminQrIssue=null,adminQrRevoke=null,adminQrReceiptMode='valid',adminQrListMode='valid',adminQrMutations=0,adminQrShortExpiry=null;
let workerLanguageEnabled=false,workerLanguageSaved=null,workerLanguageWrites=0,workerLanguageChecks=0,workerLanguageReceiptMode='missing',workerLanguageAckMode='lost',workerLanguageRecords=new Map(),workerLanguageHeld=null;
try{
 await writeFile(join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>');
 await writeFile(join(dir,'main.tsx'),`
 import React from 'react';import {createRoot} from 'react-dom/client';import '../styles.css';
 import LanguageQualification from '../components/ScenarioLanguageQualificationPanel';import ReviewerQualification from '../components/ScenarioReviewerQualificationPanel';import ScenarioAudit from '../components/ScenarioReceiptCheckPanel';import LocAudit from '../components/ScenarioLocalizationReceiptCheckPanel';import Scenario from '../components/SafetyScenarioAdminPanel';import Deployment from '../components/ScenarioDeploymentCandidatePanel';import Overview from '../components/QuizReviewOverview';import Metric from '../components/QuizComprehensionPanel';import Audit from '../components/QuizReceiptCheckPanel';import Admin from '../components/EducationQuizAdminPanel';import Worker from '../components/WorkerQuizPanel';
 import WorkerCandidate from '../components/WorkerScenarioCandidatePanel';
 import WorkerEducation from '../pages/WorkerTenantEducation';
 import {TenantWorkspaceRequestError} from '../utils/tenantWorkspaceRequest';
 const role=new URLSearchParams(location.search).get('role')||'author';
 const request=async(o:any)=>{const r=await fetch('/qa-quiz',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role,...o}),signal:o.signal});const d=await r.json();if(!r.ok)throw new TenantWorkspaceRequestError(d.message||'Synthetic failure',r.status,d.code||'SYNTH');return d;};
 createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('accessId')?<WorkerEducation/>:<main className="mx-auto max-w-3xl p-2">{role.startsWith('language-')?<LanguageQualification userId={role==='language-self'?"${id(8)}":"${userId}"} tenantId="${id(9)}" registerExitGuard={()=>()=>{}} sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role.startsWith('qualification-')?<ReviewerQualification userId={role==='qualification-self'?"${id(8)}":"${userId}"} tenantId="${id(9)}" registerExitGuard={()=>()=>{}} sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role==='localization-audit'?<LocAudit registerExitGuard={()=>()=>{}} sites={[{id:"${site}",name:'Synthetic site',active:true},{id:"${id(97)}",name:'Inactive synthetic site',active:false}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role==='scenario-audit'?<ScenarioAudit registerExitGuard={()=>()=>{}} sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role.startsWith('scenario-deployment')?<Deployment canReconcile={role==='scenario-deployment-author'} userId={role==='scenario-deployment-author'?"${userId}":role==='scenario-deployment-reviewer'?"${id(8)}":undefined} tenantId={role==='scenario-deployment'?undefined:"${id(9)}"} sites={[{id:"${site}",name:'Synthetic site',active:true},{id:"${id(97)}",name:'Inactive synthetic site',active:false}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role.startsWith('scenario-')?<Scenario userId={role==='scenario-author'?"${userId}":"${id(8)}"} tenantId="${id(9)}" registerExitGuard={()=>()=>{}} sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role==='overview'?<Overview audience="executive" sites={[{tenant_id:"${id(9)}",site_id:"${site}"}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role==='metric'?<Metric sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role==='audit'?<Audit sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>:role.startsWith('worker-candidate')?<WorkerCandidate userId={role==='worker-candidate-other'?"${id(8)}":"${userId}"} link={{releaseId:"${releaseId}",workerId:"${workerId}"}} candidateId="${id(98)}" language="ko" request={request}/>:role==='worker'?<Worker userId="${userId}" link={{releaseId:"${releaseId}",workerId:"${workerId}"}} language="vi" sourceText={${JSON.stringify(source)}} request={request} registerExitGuard={()=>()=>{}}/>:<Admin userId={role==='author'?"${userId}":"${id(8)}"} tenantId="${id(9)}" registerExitGuard={()=>()=>{}} sites={[{id:"${site}",name:'Synthetic site',active:true}]} request={request} onAccessLost={()=>{throw Error('unexpected access loss')}}/>}</main>);
 `);
 server=await createServer({configFile:false,define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://psi-synthetic.invalid'),'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('synthetic-test-only')},plugins:[react(),{name:'psi-qr-synthetic-auth',enforce:'pre',resolveId(source,importer){if(source==='@supabase/supabase-js'&&importer?.endsWith('/pages/WorkerTenantEducation.tsx'))return '\0psi-qr-synthetic-auth';},load(moduleId){if(moduleId==='\0psi-qr-synthetic-auth')return `export function createClient(){let session=null;return {auth:{async signInWithPassword({email,password}){if(password!=='synthetic-only')return {error:new Error('wrong password')};session={user:{id:email==='own@example.test'?'${userId}':'${id(8)}'},access_token:email==='own@example.test'?'synthetic-own':'synthetic-other'};return {data:{session},error:null}},async getUser(){return {data:{user:session?.user||null},error:session?null:new Error('no session')}},async getSession(){return {data:{session}}},async signOut(){session=null;return {error:null}},stopAutoRefresh(){}}}}`;}}],server:{host:'127.0.0.1',port:0,strictPort:true}});await server.listen();
 const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+'/'+basename(dir)+'/index.html';const qrNow=Date.now(),qrWindow={startsAt:new Date(qrNow+3600000).toISOString(),endsAt:new Date(qrNow+7200000).toISOString(),expiresAt:new Date(qrNow+1800000).toISOString()};
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:850}}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
  if(url.pathname==='/api/saas/access'){
   const q=url.searchParams,auth=route.request().headers().authorization;
   if(q.get('resource')==='scenario-worker-language-selection'){
    assert.equal(route.request().method(),'POST');assert.deepEqual([...q.keys()],['resource']);assert.equal(route.request().headers()['x-psi-tenant-id'],undefined);
    assert.equal(auth,'Bearer synthetic-own');const b=route.request().postDataJSON();assert.deepEqual(Object.keys(b).sort(),['accessId','action','language','requestId']);assert.equal(b.accessId,id(97));assert.ok(['ko','vi'].includes(b.language));assert.match(b.requestId,/^[0-9a-f-]{36}$/);
    if(b.action==='select'){
     assert.equal(qrRevoked,false);assert.equal(workerLanguageEnabled,true);workerLanguageWrites++;
     const existing=workerLanguageRecords.get(b.requestId);
     if(existing){assert.equal(existing.language,b.language);assert.equal(existing.accessId,b.accessId);}
     workerLanguageSaved=existing||{accessId:b.accessId,requestId:b.requestId,language:b.language,recordedAt:new Date().toISOString(),assessmentEnabled:false};workerLanguageRecords.set(b.requestId,workerLanguageSaved);
     if(workerLanguageAckMode==='held'){
      const held=workerLanguageHeld;assert.ok(held);const original=workerLanguageSaved;held.arrive(original);
      await held.gate;
      try{await route.fulfill({json:{ok:true,result:{...original,state:'recorded'}}});}catch{/* Client may already have aborted the request. */}
      finally{held.finish();}
      return;
     }
     if(workerLanguageAckMode==='lost')return route.fulfill({status:503,json:{ok:false,code:'SYNTH_ACK_LOST'}});
     return route.fulfill({json:{ok:true,result:{...workerLanguageSaved,state:'recorded',...(workerLanguageAckMode==='mismatch'?{requestId:id(999)}:{})}}});
    }
    assert.equal(b.action,'receipt');workerLanguageChecks++;const original=workerLanguageRecords.get(b.requestId);assert.ok(original);assert.equal(b.language,original.language);
    const received=workerLanguageReceiptMode!=='missing';return route.fulfill({json:{ok:true,result:{...original,state:received?'received':'not_confirmed',recordedAt:received?(workerLanguageReceiptMode==='mismatch'?new Date(Date.parse(original.recordedAt)-1000).toISOString():original.recordedAt):null,checkedAt:new Date().toISOString(),verification:'self_exact_historical'}}});
   }
   qrCalls++;
   assert.equal(route.request().method(),'GET');assert.equal(q.get('resource'),'scenario-worker-link');assert.equal(q.get('accessId'),id(97));assert.ok([...q.keys()].every(k=>['resource','accessId','language'].includes(k)));assert.equal(route.request().headers()['x-psi-tenant-id'],undefined);
   if(auth!=='Bearer synthetic-own')return route.fulfill({status:403,json:{ok:false,code:'QUIZ_FORBIDDEN',message:'Synthetic other account denied'}});
   if(qrRevoked)return route.fulfill({json:{ok:true,result:{state:'unavailable',assessmentEnabled:false}}});
   const now=Date.now();return route.fulfill({json:{ok:true,result:{state:'selection_only',assessmentEnabled:false,accessId:id(97),workerId,releaseId,candidateId:id(98),dimension:'hazard-awareness',languages:['ko','vi'],selectedLanguage:q.get('language'),checkedAt:new Date(now).toISOString(),startsAt:qrWindow.startsAt,endsAt:qrWindow.endsAt,expiresAt:qrWindow.expiresAt,...(workerLanguageEnabled?{languageSelectionEnabled:true}:{}),questions:['PRIVATE-QR-QUESTION']}}});
  }
  if(url.pathname!=='/qa-quiz')return route.continue();
  const o=route.request().postDataJSON();requests.push(o);
  const ok=result=>route.fulfill({json:{ok:true,result}});
  const fail=(status,code)=>route.fulfill({status,json:{ok:false,code,message:'Synthetic server receipt unconfirmed'}});
  const q=o.query||{},b=o.body,post=o.method==='POST',own=o.role==='author';
  if(o.resource==='quiz-review-overview'){
   assert.equal(o.role,'overview');assert.equal(o.method,'GET');assert.deepEqual(q,{audience:'executive'});
   const row={tenant_id:id(9),site_id:overviewState==='foreign'?id(99):site,tenant_name:'Synthetic enterprise',site_name:'Synthetic site',review_state:overviewState==='foreign'?'review_candidate':overviewState,correctCount:1,workerId,releaseId};
   return ok({audience:'executive',definitionVersion:'quiz-review-v1-pilot',asOf:stamp,rows:[row]});
  }
  if(o.resource==='scenario-language-qualifications'){
   assert.equal(q.site,site);assert.deepEqual(Object.keys(q),['site']);const self=o.role==='language-self'||o.role==='scenario-reviewer';
   if(!post)return ok({siteId:site,definitionVersion:'scenario-language-v1-pilot',canDecide:!self,rows:languageQualification?[{...languageQualification,own_submission:self}]:[]});
   if(b.action==='hold-localization-recheck'){assert.equal(self,false);assert.deepEqual(b,{action:'hold-localization-recheck'});locSweepAttempts++;return ok({siteId:site,state:'held',heldCount:locHoldReason?1:0});}
   if(b.action==='submit'){
    assert.ok(self);assert.equal(b.qualificationId,qualification.id);assert.equal(b.language,'vi');assert.equal(b.evidenceReference,'SYNTH-LANG-REF');languageAttempts++;
    if(!languageBody){languageBody=structuredClone(b);languageQualification={id:b.id,qualification_id:qualification.id,reviewer_id:id(8),dimension:'hazard-awareness',language:b.language,evidence_ref:b.evidenceReference,evidence_type:b.evidenceType,expires_at:b.expiresAt,created_at:stamp,state:'pending',current:false};return fail(503,'SYNTH_LANGUAGE_ACK_LOST');}
    assert.deepEqual(b,languageBody);return ok({id:b.id,state:'submitted'});
   }
   assert.equal(self,false);assert.equal(b.id,languageQualification.id);assert.equal(b.reasonCode,b.action==='approve'?'evidence_verified':'qualification_withdrawn');languageQualification.state=b.action;languageQualification.current=b.action==='approve';if(b.action==='revoke'&&scenarioLoc?.state==='approve')locHoldReason='language_revoked';return ok({id:b.id,state:b.action});
  }
  if(o.resource==='scenario-reviewer-qualifications'){
   assert.equal(q.site,site);assert.deepEqual(Object.keys(q),['site']);
   const own=o.role==='qualification-self'||o.role==='language-self';
   if(post&&b.action==='receipt-submit'){assert.equal(own,true);assert.deepEqual({...b,action:'submit'},qualificationBody);qualificationReceiptAttempts++;return ok({auditId:id(95),qualificationId:b.id,action:'submit',verification:'self_exact',state:qualificationReceiptAttempts===1?'not_confirmed':'received',receivedAt:qualificationReceiptAttempts===1?null:stamp,checkedAt:stamp});}
   if(post&&b.action==='delegate-receipt'){assert.equal(own,false);assert.equal(b.id,qualification.id);assert.equal(b.event,'approve');assert.equal(b.purpose,'access_revoked');qualificationAuditAttempts++;if(!qualificationAuditBody){qualificationAuditBody=structuredClone(b);return fail(503,'SYNTH_QUAL_AUDIT_LOST');}assert.deepEqual(b,qualificationAuditBody);return ok({auditId:b.auditId,qualificationId:b.id,action:b.event,verification:'metadata_only',state:'received',receivedAt:stamp,checkedAt:stamp});}
   if(post&&b.action==='hold-recheck'){assert.equal(own,false);assert.deepEqual(b,{action:'hold-recheck'});return ok({siteId:site,state:'held',heldCount:qualification?.state==='revoke'?1:0});}
   if(!post)return ok({siteId:site,definitionVersion:'scenario-reviewer-v1-pilot',canDecide:!own,rows:qualification?[{...qualification,own_submission:own}]:[]});
   if(b.action==='submit'){
    assert.ok(own);assert.equal(b.evidenceReference,'SYNTH-QUAL-A');assert.equal(b.dimension,'hazard-awareness');
    qualificationAttempts++;
    if(!qualificationBody){qualificationBody=structuredClone(b);qualification={id:b.id,reviewer_id:id(8),dimension:b.dimension,evidence_ref:b.evidenceReference,evidence_type:b.evidenceType,expires_at:b.expiresAt,created_at:stamp,state:'pending'};return fail(503,'SYNTH_QUAL_ACK_LOST');}
    assert.deepEqual(b,qualificationBody);return ok({id:b.id,state:'submitted'});
   }
   assert.equal(own,false);assert.equal(b.id,qualification.id);
   assert.equal(b.reasonCode,b.action==='approve'?'evidence_verified':'qualification_withdrawn');
   qualification.state=b.action;return ok({id:b.id,state:b.action});
  }
  assert.equal(q.releaseId,releaseId);
  if(o.resource==='scenario-worker-access-candidate'){
   assert.ok(o.role.startsWith('worker-candidate'));assert.equal(o.method,'GET');assert.equal(q.releaseId,releaseId);assert.equal(q.workerId,workerId);assert.equal(q.candidateId,id(98));assert.equal(o.body,undefined);workerCandidateCalls++;
   if(workerCandidateMode==='denied')return fail(403,'SYNTH_WORKER_CANDIDATE_DENIED');
   if(workerCandidateMode==='unavailable')return ok({state:'unavailable',assessmentEnabled:false});
   const now=Date.now();return ok({state:'selection_only',assessmentEnabled:false,releaseId,candidateId:workerCandidateMode==='mismatch'?id(97):id(98),dimension:'hazard-awareness',languages:workerCandidateMode==='all'?['ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn']:['ko','vi'],selectedLanguage:q.language??null,checkedAt:new Date(now).toISOString(),startsAt:new Date(now+3600000).toISOString(),endsAt:new Date(now+7200000).toISOString(),questions:['PRIVATE-CANDIDATE-QUESTION'],workerId,actorId:userId});
  }
  if(o.resource==='worker-quiz'){
   assert.equal(o.role,'worker');assert.equal(q.workerId,workerId);assert.equal(q.language,'vi');
   if(!post)return ok(withdrawn||localized?.state!=='approve'?{state:'unavailable'}:receipt||{state:'open',quizId:canonical.id,language:'vi',localizationId:localized.id,sourceHash,questions:localized.questions});
   assert.deepEqual(Object.keys(b).sort(),['answers','localizationId','quizId','requestId']);assert.equal(b.quizId,canonical.id);assert.equal(b.localizationId,localized.id);
   attempts++;if(!savedBody){assert.equal(withdrawn,false);savedBody=structuredClone(b);receipt={state:'received',quizId:b.quizId,localizationId:b.localizationId,language:'vi',requestId:b.requestId,receivedAt:stamp};return fail(503,'SYNTH_ACK_LOST');}
   assert.deepEqual(b,savedBody);if(attempts===2)return ok({...receipt,requestId:id(99)});return ok(receipt);
  }
  assert.equal(q.site,site);assert.notEqual(o.role,'worker');
  if(o.resource==='scenario-localization-receipt-check'){
   assert.equal(o.role,'localization-audit');assert.equal(post,true);
   assert.deepEqual(q,{site,releaseId});assert.deepEqual(Object.keys(b).sort(),['action','auditId','dimension','localizationId','localizedHash','purpose','rubricHash','scenarioId','sourceHash','translationHash']);
   assert.equal(b.scenarioId,scenarioRow.id);assert.equal(b.localizationId,scenarioLoc.id);assert.equal(b.dimension,'hazard-awareness');assert.equal(b.action,'approve');assert.equal(b.sourceHash,sourceHash);assert.equal(b.rubricHash,'b'.repeat(64));assert.equal(b.translationHash,bodyHash);assert.equal(b.localizedHash,'c'.repeat(64));assert.equal(b.purpose,'access_revoked');assert.equal(languageQualification.current,false);
   locAuditAttempts++;
   if(locAuditDenied)return fail(403,'SYNTH_LOC_AUDIT_DENIED');
   if(!locAuditBody){locAuditBody=structuredClone(b);return fail(503,'SYNTH_LOC_AUDIT_ACK_LOST');}
   assert.deepEqual(b,locAuditBody);
   const receipt={auditId:b.auditId,scenarioId:b.scenarioId,localizationId:b.localizationId,action:b.action,verification:'metadata_only',state:'received',receivedAt:stamp,checkedAt:stamp,localized:'PRIVATE-MOCK-ORIGINAL',actorId:userId};
   return ok(locAuditAttempts===2?{...receipt,localizationId:id(99)}:receipt);
  }
  if(o.resource==='scenario-receipt-check'){
   assert.equal(o.role,'scenario-audit');assert.equal(post,true);assert.deepEqual(Object.keys(b).sort(),['action','auditId','dimension','purpose','rubricHash','scenarioId']);
   assert.equal(b.scenarioId,scenarioRow.id);assert.equal(b.rubricHash,'b'.repeat(64));assert.equal(b.purpose,'access_revoked');assert.equal(b.action,'approve');
   scenarioAuditAttempts++;if(!scenarioAuditBody){scenarioAuditBody=structuredClone(b);return fail(503,'SYNTH_AUDIT_ACK_LOST');}
   assert.deepEqual(b,scenarioAuditBody);
   return ok({auditId:b.auditId,scenarioId:b.scenarioId,action:b.action,verification:'metadata_only',state:'received',receivedAt:stamp,checkedAt:stamp});
  }
  if(o.resource==='scenario-localizations'){
   const self=o.role==='scenario-author',rubricHash='b'.repeat(64),localizedHash='c'.repeat(64);
   assert.equal(q.scenarioId,scenarioRow.id);assert.equal(q.rubricHash,rubricHash);assert.equal(q.sourceHash,sourceHash);assert.equal(q.dimension,'hazard-awareness');
   if(!post&&q.view==='lineage'){
    assert.equal(q.id,scenarioLoc.id);lineageAttempts++;
    const priorScenario=id(94),priorLoc=id(93),at=(offset)=>new Date(Date.parse(stamp)+offset).toISOString();
    const old={scenarioId:priorScenario,localizationId:priorLoc,createdAt:at(-5000),approvedAt:at(-4000),withdrawnAt:at(-3000),holdReason:'language_revoked',heldAt:at(-3500),previousScenarioId:null,previousLocalizationId:null,localized:'PRIVATE-HISTORICAL-LINEAGE',actorId:userId};
    const next={scenarioId:scenarioRow.id,localizationId:scenarioLoc.id,createdAt:at(-2000),approvedAt:at(-1000),withdrawnAt:null,holdReason:locHoldReason,heldAt:locHoldReason?stamp:null,previousScenarioId:priorScenario,previousLocalizationId:lineageAttempts===1?id(99):priorLoc};
    return ok({siteId:site,releaseId,scenarioId:scenarioRow.id,localizationId:scenarioLoc.id,dimension:'hazard-awareness',language:'vi',verification:'metadata_only',rows:[old,next]});
   }
   if(!post&&!q.id)return ok({scenarioId:scenarioRow.id,rubricHash,canonicalCurrent:!locCanonicalBlocked&&scenarioRow.state==='approve'&&qualification.state==='approve',assessmentEnabled:false,rows:scenarioLoc?[{id:scenarioLoc.id,language:'vi',translation_id:translationId,translation_hash:bodyHash,localized_hash:localizedHash,created_at:stamp,own_submission:self,state:scenarioLoc.state,hold_reason:locHoldReason,held_at:locHoldReason?stamp:null}]:[]});
   if(!post){assert.equal(q.id,scenarioLoc.id);return ok({...scenarioLoc,scenarioId:scenarioRow.id,sourceHash,rubricHash,translationId,translationHash:bodyHash,localizedHash,ownSubmission:self,reviewEligible:scenarioLoc.state==='approve'&&languageQualification.current&&!locHoldReason,holdReason:locHoldReason,heldAt:locHoldReason?stamp:null,assessmentEnabled:false});}
   if(b.action==='receipt-submit'){
    assert.equal(self,true);assert.deepEqual(b,{...scenarioLocBody,action:'receipt-submit',translationHash:bodyHash});locReceiptChecks++;
    const baseReceipt={id:b.id,action:'submit',verification:'self_exact',checkedAt:stamp};
    if(locReceiptChecks===1)return ok({...baseReceipt,state:'not_confirmed',receivedAt:null});
    if(locReceiptChecks===2)return ok({...baseReceipt,id:id(99),state:'received',receivedAt:stamp});
    return ok({...baseReceipt,state:'received',receivedAt:stamp});
   }
   if(b.action==='receipt-approve'){
    assert.equal(self,false);assert.equal(languageQualification.current,false);
    assert.deepEqual(b,{...locReviewBody,action:'receipt-approve',translationHash:bodyHash,localizedHash});
    return ok({id:b.id,action:'approve',verification:'self_exact',state:'received',receivedAt:stamp,checkedAt:stamp});
   }
   if(b.action==='submit'){
    assert.equal(self,true);assert.equal(b.translationId,translationId);assert.equal(b.language,'vi');assert.equal(b.localized.opportunities[0].code,'FALL_01');assert.equal('correctIndex' in b.localized.opportunities[0],false);scenarioLocAttempts++;
    if(!scenarioLocBody){scenarioLocBody=structuredClone(b);scenarioLoc={id:b.id,language:b.language,localized:b.localized,state:'pending'};return fail(503,'SYNTH_SCENARIO_LOC_ACK_LOST');}
    assert.deepEqual(b,scenarioLocBody);return ok({id:b.id,state:'submitted',localizedHash});
   }
   assert.equal(self,false);assert.equal(b.action,'approve');assert.equal(b.languageEvidenceReference,'SYNTH-LANG-REF');assert.equal(b.id,scenarioLoc.id);locReviewAttempts++;locReviewBody=structuredClone(b);scenarioLoc.state='approve';return fail(503,'SYNTH_LOC_REVIEW_ACK_LOST');
  }
  if(o.resource==='scenario-deployment-candidate'){
   assert.ok(o.role.startsWith('scenario-deployment'));assert.equal(post,true);
   assert.deepEqual(q,{site,releaseId,scenarioId:scenarioRow.id,dimension:'hazard-awareness',sourceHash,rubricHash:'b'.repeat(64)});
   assert.deepEqual(Object.keys(b).sort(),['endsAt','languages','startsAt']);assert.deepEqual(b.languages,['ko','vi']);assert.equal(Date.parse(b.endsAt)-Date.parse(b.startsAt),3600000);
   deploymentAttempts++;
   if(deploymentMode==='denied')return fail(403,'SYNTH_DEPLOYMENT_DENIED');
   if(deploymentMode==='held')return fail(409,'SYNTH_DEPLOYMENT_HELD');
   const ko={language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null};
   const vi={language:'vi',localizationId:scenarioLoc.id,localizedHash:'c'.repeat(64),translationId,translationHash:bodyHash,localized:'PRIVATE-CANDIDATE-ORIGINAL',correctIndex:0};
   return ok({siteId:deploymentMode==='mismatch'?id(99):site,releaseId,scenarioId:scenarioRow.id,dimension:q.dimension,sourceHash,rubricHash:q.rubricHash,startsAt:b.startsAt,endsAt:b.endsAt,checkedAt:new Date(Date.now()-(deploymentMode==='stale'?61000:0)).toISOString(),state:'candidate_only',assessmentEnabled:false,targetCount:17,cohortHash:'d'.repeat(64),languages:[ko,vi],workerId,userId});
  }
  if(o.resource==='scenario-worker-link-admin'){
   assert.equal(o.role,'scenario-deployment-author');assert.equal(q.site,site);assert.equal(q.releaseId,releaseId);assert.equal(q.candidateId,savedDeployment.id);
   if(!post){
    if(adminQrListMode==='denied')return fail(403,'SYNTH_QR_OWNER_DENIED');
    const valid=reviewState==='approve'&&reviewEligibility==='review_ready'&&adminQrListMode!=='ineligible';
    const now=Date.now(),expired=adminQrListMode==='expired-in-transit';
    const checkedAt=new Date(now-(expired?5000:0)).toISOString();
    const linkIssuedAt=expired?new Date(now-10000).toISOString():adminQrRecord?.issuedAt;
    const linkExpiresAt=expired?new Date(now-1).toISOString():adminQrListMode==='short-expiry'?adminQrShortExpiry:adminQrRecord?.expiresAt;
    return ok({siteId:site,releaseId,candidateId:adminQrListMode==='mismatch'?id(99):savedDeployment.id,checkedAt,startsAt:savedDeployment.snapshot.startsAt,canIssue:valid,rows:[{workerId,name:'Synthetic QR worker',workerCode:'QR-001',link:adminQrRecord&&!adminQrRecord.revokedAt?{id:adminQrRecord.id,issuedAt:linkIssuedAt,expiresAt:linkExpiresAt}:null,email:'PRIVATE-QR-EMAIL',userId}],nextAfter:null,assessmentEnabled:false});
   }
   assert.equal(b.workerId,workerId);
   if(b.action==='receipt-issue'||b.action==='receipt-revoke'){
    const action=b.action.slice(8),expected=action==='issue'?adminQrIssue:adminQrRevoke;assert.deepEqual({...b,action},expected);
    const received=adminQrReceiptMode==='valid';return ok({id:b.id,action,state:received?'received':'not_confirmed',receivedAt:received?(action==='issue'?adminQrRecord.issuedAt:adminQrRecord.revokedAt):null,checkedAt:new Date().toISOString(),verification:'self_exact',assessmentEnabled:false});
   }
   if(b.action==='issue'){assert.deepEqual(Object.keys(b).sort(),['action','expiresAt','id','workerId']);assert.ok(Date.parse(b.expiresAt)>Date.now());assert.ok(Date.parse(b.expiresAt)<=Date.parse(savedDeployment.snapshot.startsAt));assert.ok(Date.parse(b.expiresAt)<=Date.now()+3600000);adminQrMutations++;assert.equal(adminQrRecord,null);adminQrIssue=structuredClone(b);adminQrRecord={id:b.id,issuedAt:new Date().toISOString(),expiresAt:b.expiresAt};return fail(503,'SYNTH_QR_ISSUE_ACK_LOST');}
   assert.equal(b.action,'revoke');assert.equal(b.id,adminQrRecord.id);assert.deepEqual(Object.keys(b).sort(),['action','id','workerId']);adminQrMutations++;adminQrRevoke=structuredClone(b);adminQrRecord.revokedAt=new Date().toISOString();return fail(503,'SYNTH_QR_REVOKE_ACK_LOST');
  }
  if(o.resource==='scenario-deployment-review'){
   assert.equal(q.site,site);assert.equal(q.releaseId,releaseId);const own=o.role==='scenario-deployment-author',snapshotHash='e'.repeat(64);
   if(!post){
    if(!q.id)return ok({siteId:site,releaseId,assessmentEnabled:false,verification:'historical_only',rows:savedDeployment?[{id:savedDeployment.id,scenarioId:scenarioRow.id,dimension:'hazard-awareness',snapshotHash,createdAt:savedDeployment.createdAt,startsAt:savedDeployment.snapshot.startsAt,endsAt:savedDeployment.snapshot.endsAt,targetCount:17,ownSubmission:own,state:reviewState}]:[]});
    assert.equal(q.id,savedDeployment.id);if(q.view==='lineage'){deploymentLineageAttempts++;const oldId=id(96),created=new Date(Date.parse(savedDeployment.createdAt)-60000).toISOString(),approved=new Date(Date.parse(savedDeployment.createdAt)-50000).toISOString(),withdrawn=new Date(Date.parse(savedDeployment.createdAt)-30000).toISOString();const root={id:oldId,scenarioId:scenarioRow.id,previousCandidateId:null,createdAt:created,approvedAt:approved,withdrawnAt:withdrawn,holdReason:null,heldAt:null,state:'revoke',actorId:userId,snapshot:'PRIVATE-LINEAGE'};const selected={id:q.id,scenarioId:scenarioRow.id,previousCandidateId:deploymentLineageAttempts===1?null:oldId,createdAt:savedDeployment.createdAt,approvedAt:savedDeployment.createdAt,withdrawnAt:null,holdReason:reviewHeldAt?'snapshot_recheck_failed':null,heldAt:reviewHeldAt,state:'approve'};return ok({siteId:site,releaseId,id:q.id,dimension:'hazard-awareness',assessmentEnabled:false,verification:'metadata_only',rows:[root,selected]});}return ok({id:q.id,snapshot:savedDeployment.snapshot,snapshotHash,state:reviewState,ownSubmission:own,createdAt:savedDeployment.createdAt,decidedAt:reviewState==='pending'?null:reviewState==='revoke'&&reviewHeldAt?reviewHeldAt:savedDeployment.createdAt,eligibility:reviewState==='revoke'?'withdrawn':reviewEligibility,checkedAt:new Date().toISOString(),holdReason:reviewHeldAt?'snapshot_recheck_failed':null,heldAt:reviewHeldAt,previousCandidateId:null,assessmentEnabled:false,actorId:userId});
   }
   if(b.action==='hold-recheck'){assert.equal(own,true);assert.deepEqual(b,{action:'hold-recheck'});deploymentSweepAttempts++;if(deploymentSweepMode==='denied')return fail(403,'SYNTH_SWEEP_DENIED');if(deploymentSweepMode==='mismatch')return ok({siteId:id(99),releaseId,state:'held',heldCount:1,assessmentEnabled:false});reviewHeldAt=reviewHeldAt||new Date().toISOString();reviewEligibility='recheck_required';return ok({siteId:site,releaseId,state:'held',heldCount:1,assessmentEnabled:false});}
   if(b.action==='submit'){assert.equal(own,true);assert.equal(b.snapshot.assessmentEnabled,false);assert.equal(b.snapshot.targetCount,17);assert.equal(b.snapshot.languages[1].localizationId,scenarioLoc.id);assert.ok(!('checkedAt' in b.snapshot));assert.ok(!JSON.stringify(b).includes('PRIVATE-CANDIDATE-ORIGINAL'));savedDeployment={id:b.id,snapshot:b.snapshot,createdAt:new Date().toISOString()};reviewMutationCount++;return fail(503,'SYNTH_DEPLOYMENT_ACK_LOST');}
   assert.equal(b.id,savedDeployment.id);
   if(b.action==='receipt-submit'){assert.equal(own,true);assert.deepEqual(b.snapshot,savedDeployment.snapshot);reviewReceiptCount++;return ok({id:b.id,action:'submit',state:reviewReceiptCount===1?'not_confirmed':'received',verification:'self_exact',snapshotHash:reviewReceiptCount===1?null:snapshotHash,receivedAt:reviewReceiptCount===1?null:savedDeployment.createdAt,checkedAt:new Date().toISOString(),assessmentEnabled:false});}
   assert.equal(own,false);assert.equal(b.snapshotHash,snapshotHash);assert.equal(b.reasonCode,b.action==='approve'?'deployment_evidence_verified':'candidate_withdrawn');reviewMutationCount++;reviewState=b.action;return ok({id:b.id,state:b.action,snapshotHash,receivedAt:new Date().toISOString(),assessmentEnabled:false});
  }
  if(o.resource==='safety-scenarios'){
   const ownScenario=o.role==='scenario-author',rubricHash='b'.repeat(64),definitionVersion='safety-scenario-v1-pilot';
   assert.ok(o.role.startsWith('scenario-'));
   if(!post&&!q.id)return ok({siteId:site,releaseId,definitionVersion,sourceHash,sourceTextKo:source,expiresAt,revoked:false,assessmentEnabled:false,rows:scenarioRow?[{id:scenarioRow.id,dimension:scenarioRow.dimension,rubric_hash:rubricHash,created_at:stamp,own_submission:ownScenario,state:scenarioRow.state,opportunity_count:1,review_status:scenarioRow.state==='approve'?(qualification?.state==='approve'?'current':'recheck_required'):'not_applicable',can_review:scenarioRow.state==='pending'&&!ownScenario&&qualification?.state==='approve'}]:[]});
   if(!post)return ok({...scenarioRow,definitionVersion,sourceHash,rubricHash,ownSubmission:ownScenario,opportunityCount:1,assessmentEnabled:false,reviewStatus:scenarioRow.state==='approve'?(qualification?.state==='approve'?'current':'recheck_required'):'not_applicable',canReview:scenarioRow.state==='pending'&&!ownScenario&&qualification?.state==='approve'});
   if(b.action==='receipt-submit'){
    scenarioReceiptChecks++;assert.ok(ownScenario);assert.deepEqual({...b,action:'submit'},scenarioBody);
    return ok(scenarioReceiptChecks===1?{id:b.id,action:'submit',state:'not_confirmed'}:{id:b.id,action:'submit',state:'received',rubricHash,receivedAt:stamp});
   }
   if(b.action==='submit'){
    assert.ok(ownScenario);scenarioAttempts++;
    if(!scenarioBody){scenarioBody=structuredClone(b);scenarioRow={id:b.id,dimension:b.dimension,rubric:b.rubric,state:'pending',reviewReason:null,reviewReference:null};return fail(503,'SYNTH_SCENARIO_ACK_LOST');}
    assert.deepEqual(b,scenarioBody);return ok({id:b.id,state:'submitted',rubricHash});
   }
   assert.equal(ownScenario,false);assert.equal(b.action,'approve');scenarioRow={...scenarioRow,state:'approve',reviewReason:b.reason,reviewReference:b.reviewReference};return ok({id:b.id,state:'approve',rubricHash});
  }
  if(o.resource==='quiz-comprehension'){
   assert.equal(o.role,'metric');assert.equal(o.method,'GET');assert.deepEqual(Object.keys(q).sort(),['releaseId','site']);
   if(metricState==='denied')return fail(403,'QUIZ_FORBIDDEN');
   const base={releaseId,siteId:site,definitionVersion:'comprehension-v1-pilot',asOf:stamp,closedAt:'2026-12-09T12:00:00Z'};
   return ok({...base,state:metricState==='malformed'?'available':metricState,quizId:canonical.id,sourceHash,targetCount:15,responseCount:10,missingCount:5,correctCount:12,questionCount:20,comprehensionPercent:metricState==='malformed'?99:60,coveragePercent:66.7,workerId,answers:[0]});
  }
  if(o.resource==='quiz-receipt-check'){
   assert.equal(o.role,'audit');assert.equal(post,true);assert.deepEqual(Object.keys(b).sort(),['auditId','purpose','requestId']);auditAttempts++;
   if(b.requestId===id(99))return fail(403,'QUIZ_FORBIDDEN');
   if(b.requestId===id(98))return ok({auditId:b.auditId,requestId:b.requestId,state:'not_found',receivedAt:null,checkedAt:stamp});
   assert.equal(b.requestId,receipt.requestId);assert.equal(b.purpose,'access_revoked');
   if(!auditBody){auditBody=structuredClone(b);return fail(503,'SYNTH_AUDIT_ACK_LOST');}
   assert.deepEqual(b,auditBody);return ok({auditId:b.auditId,requestId:b.requestId,state:'received',receivedAt:stamp,checkedAt:stamp});
  }
  if(o.resource==='education-translations')return ok({sourceHash,rows:[{id:translationId,language:'vi',state:'approve',body:translation,body_hash:locTranslationChanged?'d'.repeat(64):bodyHash}]});
  if(o.resource==='education-quizzes'){
   if(post){if(b.action==='submit'){assert.equal(own,true);assert.equal(b.sourceHash,sourceHash);adminAttempts++;if(!adminBody){adminBody=structuredClone(b);canonical={id:b.id,state:'pending',questions:b.questions};return fail(503,'SYNTH_ADMIN_ACK_LOST');}assert.deepEqual(b,adminBody);return ok({id:b.id,state:'submitted'});}
    assert.equal(own,false);assert.equal(b.action,'approve');assert.equal(b.id,canonical.id);canonical.state='approve';return ok({id:b.id,state:'approve'});}
   if(q.id)return ok({...canonical,ownSubmission:own,reviewReason:null,sourceHash});
   return ok({releaseId,sourceHash,sourceTextKo:source,expiresAt,revoked:false,rows:canonical?[{id:canonical.id,state:canonical.state,own_submission:own,question_count:canonical.questions.length}]:[]});
  }
  if(o.resource==='quiz-localizations'){
   assert.equal(q.quizId,canonical.id);assert.equal(q.sourceHash,sourceHash);
   if(post){if(b.action==='submit'){assert.equal(own,true);assert.equal(b.translationId,translationId);assert.equal(b.language,'vi');assert.equal(b.questions[0].choices.length,canonical.questions[0].choices.length);assert.equal('correctIndex' in b.questions[0],false);localized={id:b.id,state:'pending',language:b.language,translationId,translationHash:bodyHash,questions:b.questions};return ok({id:b.id,state:'submitted'});}
    assert.equal(own,false);assert.equal(b.action,'approve');assert.equal(b.id,localized.id);localized.state='approve';return ok({id:b.id,state:'approve'});}
   if(q.id)return ok({...localized,ownSubmission:own,reviewReason:null,canonicalQuestions:canonical.questions});
   return ok({quizId:canonical.id,sourceHash,rows:localized?[{id:localized.id,state:localized.state,own_submission:own,language:'vi',translation_id:translationId}]:[]});
  }
  return fail(404,'UNKNOWN_RESOURCE');
 });
 page.on('dialog',d=>d.accept());
 const button=name=>page.getByRole('button',{name,exact:true});
 const admin=async role=>{await page.goto(base+'?role='+role);await page.getByText('교육이해도 평가 · 문항 및 다국어 검수',{exact:true}).click();await page.getByLabel('현장',{exact:true}).selectOption(site);await page.getByLabel('교육 배포 UUID').fill(releaseId);await button('원문 및 평가 목록 조회').click();await page.getByText('고정 한국어 원문',{exact:true}).waitFor();};
 const openCanonical=async()=>{await page.getByRole('button',{name:new RegExp(canonical.id)}).click();await page.getByRole('heading',{name:/기준 문항 상세/}).waitFor();};
 const unlockAdmin=async()=>{await page.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-admin-passphrase');await page.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-admin-passphrase');};
 const review=async()=>{await unlockAdmin();await page.getByLabel('검수·반려·회수 근거 (10자 이상)').fill('독립 합성 문항과 원문 검수 완료');await button('독립 검수 승인').click();await page.getByText('서버 기록 확인 · 최신 목록을 다시 조회하세요.',{exact:true}).waitFor();};
 await admin('author');await page.getByLabel('질문',{exact:true}).fill('작업 전 확인해야 할 사항은 무엇인가?');
 await page.getByText('미제출 초안 암호화 보관',{exact:true}).click();
 await page.getByLabel('초안 복구 암호',{exact:true}).fill('synthetic-draft-passphrase');
 await page.getByLabel('초안 복구 암호 확인',{exact:true}).fill('synthetic-draft-passphrase');
 await button('미제출 초안 저장').click();await page.getByText('미제출 초안 기기 암호화 저장 완료 · 서버 미제출',{exact:true}).waitFor();assert.equal(adminAttempts,0);
 await admin('reviewer');await page.getByText('미제출 초안 암호화 보관',{exact:true}).click();await page.getByText('보관된 초안 없음',{exact:true}).waitFor();
 await admin('author');await page.getByText('미제출 초안 암호화 보관',{exact:true}).click();await page.getByText('보관된 초안 1건 · 서버 미제출',{exact:true}).waitFor();
 await page.getByLabel('초안 복구 암호',{exact:true}).fill('synthetic-wrong-passphrase');await button('초안 복원').click();await page.getByRole('alert').filter({hasText:'복구 암호가 다르거나'}).waitFor();
 await page.getByLabel('초안 복구 암호',{exact:true}).fill('synthetic-draft-passphrase');await button('초안 복원').click();await page.getByText('초안 복원 완료 · 아직 서버 미제출',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('질문',{exact:true}).inputValue(),'작업 전 확인해야 할 사항은 무엇인가?');assert.equal(adminAttempts,0);await page.getByLabel('선택지 1',{exact:true}).fill('위험요인 확인');await page.getByLabel('선택지 2',{exact:true}).fill('확인 없이 작업');await page.getByLabel('교육 원문 근거').fill('작업 전 위험요인 확인');await unlockAdmin();await button('독립 검수 요청').click();await page.getByText('서버 처리 결과 미확인',{exact:true}).waitFor();await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(adminAttempts,1);await page.getByText('보관된 초안 없음',{exact:true}).waitFor();
 await admin('author');await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-admin-passphrase');await button('보관된 동일 요청 전송 / Retry saved request').click();await page.getByText('서버 기록 확인 · 최신 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(adminAttempts,2);assert.equal(canonical.state,'pending');
 await admin('author');await openCanonical();assert.equal(await button('독립 검수 승인').count(),0);
 await admin('reviewer');await openCanonical();await review();assert.equal(canonical.state,'approve');
 await admin('author');await openCanonical();await button('다국어 문항 관리').click();await page.getByLabel('승인 교육 번역본').selectOption(translationId);await page.getByLabel('질문',{exact:true}).fill('Cần kiểm tra gì trước khi làm việc?');await page.getByLabel('선택지 1',{exact:true}).fill('Kiểm tra nguy cơ');await page.getByLabel('선택지 2',{exact:true}).fill('Làm việc ngay');await unlockAdmin();await button('독립 검수 요청').click();await page.getByText('서버 기록 확인 · 최신 목록을 다시 조회하세요.',{exact:true}).waitFor();
 await admin('reviewer');await openCanonical();await button('다국어 문항 관리').click();await page.getByRole('button',{name:new RegExp(localized.id)}).click();await page.getByText(/번역 문항 · vi · 검수 대기/).waitFor();await review();assert.equal(localized.state,'approve');
 await page.setViewportSize({width:320,height:800});await page.goto(base+'?role=worker');await page.getByText('Cần kiểm tra gì trước khi làm việc?',{exact:false}).waitFor();
 assert.equal(await page.getByText('위험요인 확인',{exact:true}).count(),0);assert.equal(await page.getByText('정답',{exact:true}).count(),0);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'quiz overflow '+width);}
 await page.getByRole('radio').first().check();await page.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-quiz-recovery');await page.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-quiz-recovery');
 await button('Lưu và gửi').click();await page.getByRole('alert').waitFor();await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();assert.equal(attempts,1);
 withdrawn=true;await page.reload();await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();assert.equal(await page.getByRole('radio').count(),0);
 const retry=async()=>{await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-quiz-recovery');await button('보관된 동일 요청 전송 / Retry saved request').click();};
 await context.setOffline(true);await retry();await page.getByRole('alert').filter({hasText:'기기 암호화 보관·서버 미접수'}).waitFor();assert.equal(attempts,1);await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();
 await context.setOffline(false);
 await retry();await page.getByRole('alert').filter({hasText:'Receipt unconfirmed'}).waitFor();await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();assert.equal(attempts,2);
 await retry();await page.getByText('Máy chủ đã nhận',{exact:true}).waitFor();await page.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();assert.equal(attempts,3);
 await page.goto(base+'?role=worker-candidate');const wcCheck=page.getByTestId('worker-candidate-check'),wcOptions=page.getByTestId('worker-candidate-options'),wcSelected=page.getByTestId('worker-candidate-selected');
 assert.equal(workerCandidateCalls,0);assert.equal(await wcOptions.count(),0);
 await wcCheck.click();await wcOptions.waitFor();assert.equal(await wcOptions.getByRole('button').count(),2);assert.equal(await wcOptions.locator('[aria-pressed=true]').count(),0);
 assert.equal(await page.getByTestId('worker-candidate-language-zh').count(),0);
 await page.getByTestId('worker-candidate-language-vi').click();await wcSelected.waitFor();assert.ok((await wcSelected.innerText()).includes('Tiếng Việt'));assert.equal(await page.getByText('PRIVATE-CANDIDATE-QUESTION').count(),0);
 await context.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await wcOptions.waitFor({state:'detached'});await context.setOffline(false);assert.equal(await wcSelected.count(),0);
 workerCandidateMode='mismatch';await wcCheck.click();await page.getByRole('alert').filter({hasText:'언어를 다시 확인하세요.'}).waitFor();assert.equal(await wcOptions.count(),0);
 workerCandidateMode='all';await wcCheck.click();await wcOptions.waitFor();assert.equal(await wcOptions.getByRole('button').count(),12);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'worker candidate overflow '+width);}
 await page.getByTestId('worker-candidate-language-bn').click();await wcSelected.waitFor();assert.ok((await wcSelected.innerText()).includes('বাংলা'));
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));});await wcOptions.waitFor({state:'detached'});assert.equal(await wcSelected.count(),0);
 await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
 await wcCheck.click();await wcOptions.waitFor();assert.equal(await wcSelected.count(),0);
 await page.goto(base+'?role=worker-candidate-other');assert.equal(await wcOptions.count(),0);assert.equal(await wcSelected.count(),0);
 workerCandidateMode='unavailable';await wcCheck.click();await page.getByRole('alert').filter({hasText:'언어를 다시 확인하세요.'}).waitFor();assert.equal(await wcOptions.count(),0);
 workerCandidateMode='denied';await wcCheck.click();await page.getByRole('alert').filter({hasText:'교육을 열 수 없습니다.'}).waitFor();assert.ok(await wcCheck.isDisabled());assert.equal(await wcOptions.count(),0);
 // Actual WorkerTenantEducation page, synthetic authentication adapter and API only.
 const qrUrl=base+'?accessId='+id(97);
 await page.goto(qrUrl+'&workerId='+workerId);assert.equal(await page.locator('input[type=email]').count(),0);assert.equal(qrCalls,0);
 await page.goto(qrUrl);await page.locator('input[type=email]').fill('other@example.test');await page.locator('input[type=password]').fill('synthetic-only');await page.locator('form button').click();await wcCheck.waitFor();assert.equal(qrCalls,0);
 await wcCheck.click();await page.getByRole('alert').filter({hasText:'교육을 열 수 없습니다.'}).waitFor();assert.equal(await wcOptions.count(),0);
 await page.goto(qrUrl);await page.locator('input[type=email]').fill('own@example.test');await page.locator('input[type=password]').fill('synthetic-only');await page.locator('form button').click();await wcCheck.waitFor();await wcCheck.click();await wcOptions.waitFor();assert.equal(await wcOptions.getByRole('button').count(),2);
 await page.getByTestId('worker-candidate-language-vi').click();await wcSelected.waitFor();assert.ok((await wcSelected.innerText()).includes('Tiếng Việt'));assert.equal(await page.getByText('PRIVATE-QR-QUESTION').count(),0);assert.equal(await page.locator('article').count(),0);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'QR education page overflow '+width);}
 qrRevoked=true;await page.getByTestId('worker-candidate-language-ko').click();await page.getByRole('alert').filter({hasText:'언어를 다시 확인하세요.'}).waitFor();assert.equal(await wcOptions.count(),0);assert.equal(await wcSelected.count(),0);assert.equal(qrCalls,4);
 // Worker save remains absent in default-off and legacy preview. Enable only in this synthetic fixture.
 assert.equal(await page.getByTestId('worker-language-save-panel').count(),0);
 workerLanguageEnabled=true;qrRevoked=false;
 const loginQr=async(email='own@example.test',url=qrUrl)=>{await page.goto(url);await page.locator('input[type=email]').fill(email);await page.locator('input[type=password]').fill('synthetic-only');await page.locator('form button').click();await wcCheck.waitFor();};
 const savePanel=page.getByTestId('worker-language-save-panel'),saveLanguage=page.getByTestId('worker-language-save'),pendingText=page.getByText('미접수 기록 1건 · 원본 보존',{exact:true}),receiptButton=page.getByTestId('worker-language-receipt'),passInput=page.getByTestId('worker-language-pass'),confirmInput=page.getByTestId('worker-language-confirm');
 const recoveryPass='synthetic-language-passphrase';
 await loginQr();await wcCheck.click();await wcOptions.waitFor();assert.equal(await saveLanguage.count(),0);
 await page.getByTestId('worker-candidate-language-vi').click();await saveLanguage.waitFor();assert.ok(await saveLanguage.isDisabled());
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'worker language save overflow '+width);}
 await passInput.fill(recoveryPass);await confirmInput.fill(recoveryPass);await saveLanguage.click();await pendingText.waitFor();await page.getByTestId('worker-language-status').filter({hasText:'접수 미확인'}).waitFor();assert.equal(workerLanguageWrites,1);assert.equal(workerLanguageChecks,0);
 // Reload, other user and revoked QR must not expose or replay the saved request.
 await loginQr('other@example.test');assert.equal(await savePanel.count(),0);await wcCheck.click();await page.getByRole('alert').filter({hasText:'교육을 열 수 없습니다.'}).waitFor();assert.equal(await receiptButton.count(),0);
 qrRevoked=true;await loginQr();await pendingText.waitFor();await wcCheck.click();await page.getByRole('alert').filter({hasText:'언어를 다시 확인하세요.'}).waitFor();
 assert.equal(await saveLanguage.count(),0);assert.equal(await page.getByTestId('worker-language-retry').count(),0);
 await passInput.fill(recoveryPass);await receiptButton.click();await page.getByTestId('worker-language-status').filter({hasText:'접수 미확인'}).waitFor();await pendingText.waitFor();assert.equal(workerLanguageChecks,1);
 workerLanguageReceiptMode='received';await passInput.fill(recoveryPass);await receiptButton.click();await page.getByTestId('worker-language-status').filter({hasText:'서버 접수 확인 완료'}).waitFor();await pendingText.waitFor({state:'detached'});assert.equal(workerLanguageChecks,2);assert.equal(workerLanguageWrites,1);
 console.info('PASS worker QR language save lost ACK, same-user encrypted recovery after revoke, other account isolated');
 // Fresh QR proof, successful ACK and independent receipt. Same-language duplicate is blocked.
 qrRevoked=false;workerLanguageAckMode='ok';workerLanguageReceiptMode='received';
 await loginQr();await wcCheck.click();await wcOptions.waitFor();await page.getByTestId('worker-candidate-language-vi').click();await saveLanguage.waitFor();
 const beforeNormal=workerLanguageWrites;await passInput.fill(recoveryPass);await confirmInput.fill(recoveryPass);await saveLanguage.click();
 await page.getByTestId('worker-language-status').filter({hasText:'서버 접수 확인 완료'}).waitFor();await pendingText.waitFor({state:'detached'});assert.equal(workerLanguageWrites,beforeNormal+1);
 await passInput.fill(recoveryPass);await confirmInput.fill(recoveryPass);assert.ok(await saveLanguage.isDisabled());
 // Twelve real localized UI views; verify narrow screen with translated controls.
 for(const lang of ['ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn']){
  await page.getByLabel('Language',{exact:true}).selectOption(lang);
  for(const width of [320,390]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'localized worker language overflow '+lang+' '+width);}
  assert.equal(await savePanel.getAttribute('lang'),lang);assert.ok((await saveLanguage.innerText()).trim().length>0);
 }
 await page.getByLabel('Language',{exact:true}).selectOption('ko');
 await page.setViewportSize({width:390,height:850});
 // Hidden/offline removes transient password/proof, not the same-session confirmed guard.
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
 await wcOptions.waitFor({state:'detached'});await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
 await wcCheck.click();await wcOptions.waitFor();await page.getByTestId('worker-candidate-language-vi').click();await saveLanguage.waitFor();
 assert.equal(await passInput.inputValue(),'');await passInput.fill(recoveryPass);await confirmInput.fill(recoveryPass);assert.ok(await saveLanguage.isDisabled());
 // Change explicitly to Korean; simulated mismatched ACK must keep the original request.
 await page.getByTestId('worker-candidate-language-ko').click();await saveLanguage.waitFor();workerLanguageAckMode='mismatch';
 await passInput.fill(recoveryPass);await confirmInput.fill(recoveryPass);await saveLanguage.click();await pendingText.waitFor();await page.getByTestId('worker-language-status').filter({hasText:'접수 미확인'}).waitFor();
 const retryId=workerLanguageSaved.requestId,beforeRetry=workerLanguageWrites;
 workerLanguageAckMode='ok';workerLanguageReceiptMode='mismatch';await passInput.fill(recoveryPass);await page.getByTestId('worker-language-retry').click();
 await page.getByTestId('worker-language-status').filter({hasText:'접수 미확인'}).waitFor();await pendingText.waitFor();assert.equal(workerLanguageSaved.requestId,retryId);assert.equal(workerLanguageWrites,beforeRetry+1);
 // Capability removed after current selection: preflight must not POST, pending record remains.
 workerLanguageEnabled=false;await passInput.fill(recoveryPass);await page.getByTestId('worker-language-retry').click();
 await wcOptions.waitFor({state:'detached'});await pendingText.waitFor();assert.equal(workerLanguageWrites,beforeRetry+1);assert.equal(await page.getByTestId('worker-language-retry').count(),0);
 workerLanguageEnabled=true;workerLanguageReceiptMode='received';await passInput.fill(recoveryPass);await receiptButton.click();
 await page.getByTestId('worker-language-status').filter({hasText:'서버 접수 확인 완료'}).waitFor();await pendingText.waitFor({state:'detached'});
 console.info('PASS worker language normal save, explicit same-request retry, mismatched receipt retention, capability withdrawal, 12-language mobile widths and hidden-state guard');
 // Hold an actual POST response after synthetic persistence, then interrupt the UI.
 // The independent historical receipt is the only way to clear that exact encrypted slot.
 for(const interruption of ['offline','hidden','timeout']){
  await loginQr();await wcCheck.click();await wcOptions.waitFor();await page.getByTestId('worker-candidate-language-vi').click();await saveLanguage.waitFor();
  workerLanguageAckMode='held';workerLanguageReceiptMode='received';
  let arrive,release,finish;
  const arrived=new Promise(resolve=>{arrive=resolve;}),gate=new Promise(resolve=>{release=resolve;}),finished=new Promise(resolve=>{finish=resolve;});
  workerLanguageHeld={arrive,gate,finish};
  const writesBefore=workerLanguageWrites,checksBefore=workerLanguageChecks;
  try{
   await passInput.fill(recoveryPass);await confirmInput.fill(recoveryPass);await saveLanguage.click();
   await pendingText.waitFor();
   const original=await Promise.race([arrived,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Held POST did not arrive')),10000);timer.unref();})]);
   assert.equal(workerLanguageWrites,writesBefore+1);
   if(interruption==='offline'){
    await context.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
    await wcOptions.waitFor({state:'detached'});await context.setOffline(false);
   }else if(interruption==='hidden'){
    await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
    await wcOptions.waitFor({state:'detached'});
    await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
   }else{
    await page.getByTestId('worker-language-status').filter({hasText:'접수 미확인'}).waitFor({timeout:30000});
   }
   release();await finished;
   await pendingText.waitFor();assert.equal(workerLanguageChecks,checksBefore);assert.equal(workerLanguageWrites,writesBefore+1);
   assert.equal(await passInput.inputValue(),'');
   assert.equal(await page.getByText('서버 접수 확인 완료',{exact:false}).count(),0);
   // No automatic send on reconnect or visibility restore.
   await passInput.fill(recoveryPass);await receiptButton.click();
   await page.getByTestId('worker-language-status').filter({hasText:'서버 접수 확인 완료'}).waitFor();await pendingText.waitFor({state:'detached'});
   assert.equal(workerLanguageChecks,checksBefore+1);assert.equal(workerLanguageWrites,writesBefore+1);assert.equal(workerLanguageSaved.requestId,original.requestId);
   console.info('PASS worker language in-flight '+interruption+' preserves exact pending slot; no automatic retry');
  }finally{
   release();workerLanguageHeld=null;workerLanguageAckMode='ok';await context.setOffline(false);
  }
 }
 // Full UI E2E: two tabs with the same synthetic account and QR, both already prepared.
 // Explicitly simulate simultaneous foreground visibility (background tabs are deliberately
 // invalidated by the application). Hold the winning POST until the losing UI settles.
 const competingTab=await context.newPage();
 competingTab.on('dialog',d=>d.accept());competingTab.on('pageerror',e=>errors.push(e.message));
 let unlockRace=()=>{};
 try{
  await loginQr();
  await competingTab.goto(qrUrl);await competingTab.locator('input[type=email]').fill('own@example.test');await competingTab.locator('input[type=password]').fill('synthetic-only');await competingTab.locator('form button').click();
  const both=[page,competingTab];
  for(const tab of both){
   await tab.evaluate(()=>Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'}));
   await tab.getByTestId('worker-candidate-check').click();await tab.getByTestId('worker-candidate-options').waitFor();
   await tab.getByTestId('worker-candidate-language-vi').click();await tab.getByTestId('worker-language-save').waitFor();
   await tab.getByTestId('worker-language-pass').fill(recoveryPass);await tab.getByTestId('worker-language-confirm').fill(recoveryPass);
   assert.equal(await tab.getByTestId('worker-language-save').isEnabled(),true);
  }
  let arrive,finish;
  const arrived=new Promise(resolve=>{arrive=resolve;}),gate=new Promise(resolve=>{unlockRace=resolve;}),finished=new Promise(resolve=>{finish=resolve;});
  workerLanguageHeld={arrive,gate,finish};workerLanguageAckMode='held';workerLanguageReceiptMode='received';
  const writesBefore=workerLanguageWrites,checksBefore=workerLanguageChecks;
  await Promise.all(both.map(tab=>tab.getByTestId('worker-language-save').click()));
  const original=await Promise.race([arrived,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Winning UI POST did not arrive')),10000);t.unref();})]);
  const pending=tab=>tab.getByText('미접수 기록 1건 · 원본 보존',{exact:true});
  await Promise.all(both.map(tab=>pending(tab).waitFor()));
  const uncertain=tab=>tab.getByTestId('worker-language-status').filter({hasText:'접수 미확인'});
  await Promise.any(both.map(tab=>uncertain(tab).waitFor({timeout:10000})));
  const flags=await Promise.all(both.map(tab=>uncertain(tab).isVisible()));
  assert.equal(flags.filter(Boolean).length,1);
  const loser=both[flags[0]?0:1],winner=both[flags[0]?1:0];
  assert.equal(workerLanguageWrites,writesBefore+1);assert.equal(workerLanguageChecks,checksBefore);
  for(const tab of both){
   const payload=await tab.evaluate(async({userId,accessId,recoveryPass})=>{
    const m=await import('/utils/enterpriseSafetyOutbox.ts'),key=await m.safetyScopeKey({kind:'worker-language-selection',role:'worker',userId,accessId});
    const row=await m.readSafetyOutbox(key);return m.openSafetyRequest(key,row,recoveryPass);
   },{userId,accessId:id(97),recoveryPass});
   assert.deepEqual(payload,{accessId:id(97),requestId:original.requestId,language:'vi'});
  }
  assert.equal(await loser.getByTestId('worker-language-pass').inputValue(),'');
  unlockRace();await finished;
  await winner.getByTestId('worker-language-status').filter({hasText:'서버 접수 확인 완료'}).waitFor();
  await pending(winner).waitFor({state:'detached'});
  await loser.getByTestId('worker-language-refresh').click();await pending(loser).waitFor({state:'detached'});
  assert.equal(workerLanguageWrites,writesBefore+1);assert.equal(workerLanguageChecks,checksBefore+1);
  assert.equal(await loser.getByText('서버 접수 확인 완료',{exact:false}).count(),0);
  console.info('PASS worker language full two-tab UI race: one POST, exact shared encrypted winner, loser no false receipt, explicit refresh');
 }finally{
  unlockRace();workerLanguageHeld=null;workerLanguageAckMode='ok';
  await competingTab.close();
  await page.evaluate(()=>{delete document.visibilityState;});
 }
 // Same-origin, separate Chromium tabs exercise actual IndexedDB unique-key CAS.
 // Use isolated synthetic locator keys, never a real worker record or credential.
 const otherTab=await context.newPage();
 try{
  await otherTab.goto(base+'?role=worker-candidate-other');
  const scope={kind:'worker-language-selection',role:'worker',userId,accessId:id(992)},otherScope={...scope,accessId:id(993)};
  const stage=async(tab,req)=>tab.evaluate(async({scope,req,recoveryPass})=>{
   const m=await import('/utils/enterpriseSafetyOutbox.ts'),key=await m.safetyScopeKey(scope);
   const e=await m.sealSafetyRequest(key,{accessId:scope.accessId,requestId:req,language:'vi'},recoveryPass);
   try{await m.addSafetyOutbox(e);return {ok:true,slotId:e.slotId,req};}catch{return {ok:false,slotId:e.slotId,req};}
  },{scope,req,recoveryPass});
  const contenders=await Promise.all([stage(page,id(994)),stage(otherTab,id(995))]);
  assert.equal(contenders.filter(x=>x.ok).length,1);
  const winner=contenders.find(x=>x.ok),loser=contenders.find(x=>!x.ok);
  const inspect=async(tab)=>tab.evaluate(async({scope,otherScope,recoveryPass})=>{
   const m=await import('/utils/enterpriseSafetyOutbox.ts'),key=await m.safetyScopeKey(scope),otherKey=await m.safetyScopeKey(otherScope),row=await m.readSafetyOutbox(key);
   const p=await m.openSafetyRequest(key,row,recoveryPass);let crossDenied=false;
   try{await m.openSafetyRequest(otherKey,row,recoveryPass);}catch{crossDenied=true;}
   return {payload:p,slotId:row.slotId,otherEmpty:(await m.readSafetyOutbox(otherKey))===null,crossDenied};
  },{scope,otherScope,recoveryPass});
  for(const tab of [page,otherTab]){const saved=await inspect(tab);assert.equal(saved.payload.requestId,winner.req);assert.equal(saved.slotId,winner.slotId);assert.equal(saved.otherEmpty,true);assert.equal(saved.crossDenied,true);}
  const stale=await otherTab.evaluate(async({scope,slot})=>{const m=await import('/utils/enterpriseSafetyOutbox.ts');try{await m.acknowledgeSafetyOutbox(await m.safetyScopeKey(scope),slot);return false;}catch{return true;}},{scope,slot:loser.slotId});
  assert.equal(stale,true);assert.equal((await inspect(page)).payload.requestId,winner.req);
  await page.evaluate(async({scope,slot})=>{const m=await import('/utils/enterpriseSafetyOutbox.ts');await m.acknowledgeSafetyOutbox(await m.safetyScopeKey(scope),slot);},{scope,slot:winner.slotId});
  const empty=await otherTab.evaluate(async scope=>{const m=await import('/utils/enterpriseSafetyOutbox.ts');return (await m.readSafetyOutbox(await m.safetyScopeKey(scope)))===null;},scope);assert.equal(empty,true);
  console.info('PASS worker language cross-tab IndexedDB CAS, cross-QR isolation, stale slot cannot delete winner');
 }finally{await otherTab.close();}
 workerLanguageEnabled=false;
 await page.goto(base+'?role=audit');await page.getByText('본사 접수 사실 확인 · 감사기록',{exact:true}).click();
 await page.getByLabel('접수 확인 현장',{exact:true}).selectOption(site);await page.getByLabel('교육 배포 UUID').fill(releaseId);await page.getByLabel('기존 응답 요청 UUID').fill(receipt.requestId);await page.getByLabel('접수 확인 사유').selectOption('access_revoked');
 await button('접수 사실 확인 및 감사 기록').click();await page.getByText('조회 결과 미확인 · 동일 감사번호로 재시도하세요.',{exact:true}).waitFor();
 await button('동일 감사 요청 재확인').click();await page.getByText('서버 원본 접수 확인',{exact:true}).waitFor();assert.equal(auditAttempts,2);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'audit overflow '+width);}
 await page.getByLabel('기존 응답 요청 UUID').fill(id(98));await button('접수 사실 확인 및 감사 기록').click();await page.getByText('확인 시점의 서버 접수 기록 없음',{exact:true}).waitFor();
 await page.getByLabel('기존 응답 요청 UUID').fill(id(99));await button('접수 사실 확인 및 감사 기록').click();await page.getByRole('alert').waitFor();assert.equal(await page.getByText('서버 원본 접수 확인',{exact:true}).count(),0);assert.equal(await page.getByLabel('기존 응답 요청 UUID').inputValue(),'');
 await page.goto(base+'?role=metric');await page.getByText('교육이해도 · 본사 증거 기반 집계',{exact:true}).click();
 const selectMetric=async()=>{await page.getByLabel('교육이해도 현장',{exact:true}).selectOption(site);await page.getByLabel('교육이해도 배포 UUID',{exact:true}).fill(releaseId);};
 await selectMetric();await button('교육이해도 조회').click();await page.getByTestId('quiz-metric-result').waitFor();
 assert.equal(await page.getByTestId('quiz-comprehension-percent').innerText(),'60.0%');assert.equal(await page.getByTestId('quiz-coverage-percent').innerText(),'66.7%');
 assert.equal(await page.getByText('5명',{exact:true}).count(),1);assert.equal(await page.getByText(workerId,{exact:false}).count(),0);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'metric overflow '+width);}
 for(const state of ['open','revoked','source_changed','no_valid_version','evidence_invalid','suppressed']){
  metricState=state;await button('교육이해도 조회').click();await page.getByText('N/A · 산정 불가',{exact:true}).waitFor();assert.equal(await page.getByTestId('quiz-comprehension-percent').count(),0);assert.equal(await page.getByTestId('quiz-coverage-percent').count(),0);
 }
 metricState='malformed';await button('교육이해도 조회').click();await page.getByRole('alert').waitFor();assert.equal(await page.getByTestId('quiz-metric-result').count(),0);
 metricState='available';await button('교육이해도 조회').click();await page.getByTestId('quiz-metric-result').waitFor();
 await page.getByLabel('교육이해도 배포 UUID',{exact:true}).fill('');assert.equal(await page.getByTestId('quiz-metric-result').count(),0);await selectMetric();
 await button('교육이해도 조회').click();await page.getByTestId('quiz-metric-result').waitFor();await context.setOffline(true);await page.getByTestId('quiz-metric-result').waitFor({state:'detached'});await context.setOffline(false);
 metricState='denied';await button('교육이해도 조회').click();await page.getByRole('alert').waitFor();assert.equal(await page.getByTestId('quiz-metric-result').count(),0);assert.equal(await page.getByLabel('교육이해도 배포 UUID',{exact:true}).inputValue(),'');
 await page.goto(base+'?role=overview');await page.getByText('교육이해도 · 다현장 검토 현황',{exact:true}).click();
 await button('교육평가 검토 현황 조회').click();await page.getByTestId('quiz-review-overview').waitFor();await page.getByText('종료된 승인 평가 검토 대상 있음',{exact:true}).waitFor();
 assert.equal(await page.getByText(workerId,{exact:false}).count(),0);assert.equal(await page.getByText(releaseId,{exact:false}).count(),0);assert.equal(await page.getByText('교육이해도 수치: N/A · 별도 공개 승인 필요',{exact:true}).count(),1);
 const readiness=page.getByTestId('psi-measurement-readiness');
 await readiness.waitFor();assert.equal(await readiness.locator('details').count(),6);
 assert.equal(await readiness.getByText('N/A',{exact:true}).count(),6);
 await readiness.getByTestId('psi-evidence-hazard-awareness').locator('summary').click();
 await readiness.getByText('분모 기준: 확정 중요 위험요인 수',{exact:true}).waitFor();
 await readiness.getByTestId('psi-evidence-hazard-awareness').locator('summary').click();
 await readiness.getByText('승인 평가 검토 대상 있음',{exact:true}).waitFor();

 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overview overflow '+width);}
 overviewState='no_candidate';await button('교육평가 검토 현황 조회').click();await page.getByTestId('quiz-review-overview').getByText('현재 확인된 검토 대상 없음',{exact:true}).waitFor();await readiness.getByText('현재 확인된 검토 대상 없음',{exact:true}).waitFor();
 overviewState='foreign';await button('교육평가 검토 현황 조회').click();await page.getByRole('alert').waitFor();assert.equal(await page.getByTestId('quiz-review-overview').count(),0);
 overviewState='review_candidate';await button('교육평가 검토 현황 조회').click();await page.getByTestId('quiz-review-overview').waitFor();await context.setOffline(true);await page.getByTestId('quiz-review-overview').waitFor({state:'detached'});await readiness.getByText('서버 검토 상태 미확인',{exact:true}).waitFor();await context.setOffline(false);
 const scenarioOpen=async role=>{await page.goto(base+'?role='+role);await page.getByText('위험인지도 · 작업중지 평가 기준 관리',{exact:true}).click();await page.getByLabel('시나리오 현장',{exact:true}).selectOption(site);await page.getByLabel('시나리오 배포 UUID',{exact:true}).fill(releaseId);await button('평가 기준 목록 조회').click();await page.getByText('교육 원문 및 승인 기준',{exact:true}).waitFor();};
 await scenarioOpen('scenario-author');
 await page.getByLabel('작업·공종',{exact:true}).fill('합성 형틀작업');
 await page.getByText('미제출 시나리오 초안 암호화 보관',{exact:true}).click();
 await page.getByLabel('시나리오 초안 복구 암호',{exact:true}).fill('synthetic-scenario-draft-pass');
 await page.getByLabel('시나리오 초안 복구 암호 확인',{exact:true}).fill('synthetic-scenario-draft-pass');
 await button('미제출 시나리오 초안 저장').click();await page.getByText('시나리오 초안 암호화 저장 완료 · 서버 미제출',{exact:true}).waitFor();assert.equal(scenarioAttempts,0);
 await scenarioOpen('scenario-reviewer');await page.getByText('미제출 시나리오 초안 암호화 보관',{exact:true}).click();await page.getByText('보관된 시나리오 초안 없음',{exact:true}).waitFor();
 await scenarioOpen('scenario-author');await page.getByText('미제출 시나리오 초안 암호화 보관',{exact:true}).click();await page.getByText('보관된 시나리오 초안 1건 · 서버 미제출',{exact:true}).waitFor();
 await page.getByLabel('시나리오 초안 복구 암호',{exact:true}).fill('synthetic-wrong-draft-pass');await button('시나리오 초안 복원').click();await page.getByRole('alert').filter({hasText:'복구 암호가 다르거나'}).waitFor();
 await page.getByLabel('시나리오 초안 복구 암호',{exact:true}).fill('synthetic-scenario-draft-pass');await button('시나리오 초안 복원').click();await page.getByText('시나리오 초안 복원 완료 · 서버 미제출',{exact:true}).waitFor();assert.equal(await page.getByLabel('작업·공종',{exact:true}).inputValue(),'합성 형틀작업');assert.equal(scenarioAttempts,0);
 for(const [label,value] of [['작업·공종','합성 형틀작업'],['작업구간','합성 지상층'],['기준문서 참조','SYNTH-RISK-REV1'],['평가 상황','합성 위험 상황'],['기회 코드 1','FALL_01'],['판단 기준 1','합성 중요 위험 확인'],['시나리오 질문 1','중요 위험요인은 무엇인가?'],['시나리오 1 선택지 1','추락 위험'],['시나리오 1 선택지 2','위험 없음']])await page.getByLabel(label,{exact:true}).fill(value);
 await page.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-scenario-passphrase');await page.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-scenario-passphrase');
 assert.ok(await button('시나리오 독립 검수 요청').isDisabled());await page.getByLabel('시나리오 정답 1',{exact:true}).selectOption('0');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'scenario overflow '+width);}
 await button('시나리오 독립 검수 요청').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(scenarioAttempts,1);
 await scenarioOpen('scenario-author');await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-scenario-passphrase');await button('과거 동일 요청 접수 사실 확인').click();await page.getByRole('alert').filter({hasText:'동일 접수 기록 미확인'}).waitFor();await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-scenario-passphrase');await button('과거 동일 요청 접수 사실 확인').click();await page.getByText('과거 서버 접수 확인 완료 · 현재 승인 상태는 목록에서 재확인하세요.',{exact:true}).waitFor();assert.equal(scenarioAttempts,1);assert.equal(scenarioReceiptChecks,2);
 const qualOpen=async role=>{await page.goto(base+'?role='+role);await page.getByText('시나리오 독립 검수자 자격 관리',{exact:true}).click();await page.getByLabel('검수자 자격 현장',{exact:true}).selectOption(site);};
 const qualPass=async()=>{await page.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await page.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-qualification-pass');};
 await qualOpen('qualification-self');
 await page.getByLabel('검수 자격 증빙 참조',{exact:true}).fill('SYNTH-QUAL-A');
 await page.getByLabel('검수 자격 종료일',{exact:true}).fill(new Date(Date.now()+30*86400000).toISOString().slice(0,10));
 await qualPass();await button('본인 검수 자격 등록 요청').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(qualificationAttempts,1);
 await qualOpen('qualification-approver');await page.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();
 await qualOpen('qualification-self');await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();
 await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await button('과거 동일 자격 요청 접수 확인').click();await page.getByText('동일 과거 자격 요청 미확인 · 암호화 요청 보존',{exact:true}).waitFor();
 await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await button('과거 동일 자격 요청 접수 확인').click();
 await page.getByText('과거 동일 자격 요청 확인 완료 · 현재 자격은 목록에서 재확인하세요.',{exact:true}).waitFor();assert.equal(qualificationAttempts,1);assert.equal(qualificationReceiptAttempts,2);
 await button('검수자 자격 목록 조회').click();await page.getByText('위험인지도 · 검수 대기 · 본인',{exact:true}).waitFor();assert.equal(await button('자격 승인').count(),0);assert.equal(await button('현재 자격 미충족 자료 재검토 기록').count(),0);
 await qualOpen('qualification-approver');await button('검수자 자격 목록 조회').click();await button('자격 승인').waitFor();
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'qualification overflow '+width);}
 await qualPass();await button('자격 승인').click();await page.getByText('서버 처리 확인 완료 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(qualification.state,'approve');
 const languageOpen=async role=>{await page.goto(base+'?role='+role);await page.getByText('다국어 시나리오 검수 자격 관리',{exact:true}).click();await page.getByLabel('언어 자격 현장',{exact:true}).selectOption(site);};
 await languageOpen('language-self');await button('언어 자격 목록 조회').click();
 await page.getByLabel('언어 상위 안전 자격',{exact:true}).selectOption(qualification.id);await page.getByLabel('언어 자격 증빙 참조',{exact:true}).fill('SYNTH-LANG-REF');
 await page.getByLabel('언어 자격 종료일',{exact:true}).fill(new Date(Date.now()+15*86400000).toISOString().slice(0,10));await qualPass();
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'language qualification overflow '+width);}
 await button('본인 언어 자격 등록 요청').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(languageAttempts,1);
 await languageOpen('language-owner');await page.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();
 await languageOpen('language-self');await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();
 await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await button('보관된 동일 요청 전송 / Retry saved request').click();await page.getByText('언어 자격 서버 처리 확인 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(languageAttempts,2);
 await button('언어 자격 목록 조회').click();await page.getByText('베트남어 · 위험인지도 · 검수 대기 · 본인',{exact:true}).waitFor();assert.equal(await button('언어 자격 승인').count(),0);
 await languageOpen('language-owner');await button('언어 자격 목록 조회').click();await button('언어 자격 승인').waitFor();await qualPass();await button('언어 자격 승인').click();await page.getByText('언어 자격 서버 처리 확인 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(languageQualification.current,true);

 await scenarioOpen('scenario-reviewer');await page.getByRole('button',{name:new RegExp(scenarioRow.id)}).click();await page.getByText('기존 검수 근거:',{exact:false}).count();
 await page.getByLabel('검수 근거·자격 확인 문서 참조',{exact:true}).fill('SYNTH-EXPERT-REF');await page.getByLabel('검수 사유',{exact:true}).fill('Independent synthetic review');await page.getByRole('checkbox').check();
 await page.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-review-passphrase');await page.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-review-passphrase');
 await button('승인').click();await page.getByText('서버 원본 확인 완료 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(scenarioRow.state,'approve');
 const locOpen=async role=>{await scenarioOpen(role);await page.getByRole('button',{name:new RegExp(scenarioRow.id)}).click();await button('다국어 평가자료 관리 열기').click();};
 await locOpen('scenario-author');await button('다국어 평가자료 목록 조회').click();
 await page.getByLabel('시나리오 승인 교육 번역',{exact:true}).selectOption(translationId);
 await page.getByLabel('번역 작업·공종',{exact:true}).fill('Cong viec mau');
 const draftOpen=async()=>await page.getByText('미제출 번역 초안 암호화 보관',{exact:true}).click();
 const draftPass=async(pass='synthetic-translation-draft-pass')=>await page.getByLabel('번역 초안 복구 암호',{exact:true}).fill(pass);
 await draftOpen();await draftPass();await page.getByLabel('번역 초안 복구 암호 확인',{exact:true}).fill('synthetic-translation-draft-pass');
 await button('미제출 번역 초안 저장').click();await page.getByText('번역 초안 기기 암호화 저장 완료 · 서버 미제출',{exact:true}).waitFor();assert.equal(scenarioLocAttempts,0);
 await locOpen('scenario-reviewer');await draftOpen();await page.getByText('보관된 번역 초안 없음',{exact:true}).waitFor();
 await locOpen('scenario-author');await draftOpen();await page.getByText('보관된 번역 초안 1건 · 서버 미제출',{exact:true}).waitFor();
 await draftPass('wrong-synthetic-draft-pass');await button('번역 초안 복원').click();await page.getByRole('alert').filter({hasText:'복구 암호가 다르거나 암호화 기록이 손상되었습니다'}).waitFor();
 locCanonicalBlocked=true;await draftPass();await button('번역 초안 복원').click();await page.getByRole('alert').filter({hasText:'한국어 기준 또는 승인 교육 번역 변경'}).waitFor();assert.equal(scenarioLocAttempts,0);await page.getByText('보관된 번역 초안 1건 · 서버 미제출',{exact:true}).waitFor();locCanonicalBlocked=false;
 locTranslationChanged=true;await draftPass();await button('번역 초안 복원').click();await page.getByRole('alert').filter({hasText:'한국어 기준 또는 승인 교육 번역 변경'}).waitFor();await page.getByText('보관된 번역 초안 1건 · 서버 미제출',{exact:true}).waitFor();locTranslationChanged=false;
 await draftPass();await button('번역 초안 복원').click();await page.getByText('번역 초안 복원 완료 · 아직 서버 미제출',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('번역 작업·공종',{exact:true}).inputValue(),'Cong viec mau');assert.equal(scenarioLocAttempts,0);
 await draftPass();await button('보관 번역 초안 삭제').click();await page.getByText('보관 번역 초안 삭제 완료',{exact:true}).waitFor();
 for(const [label,value] of [['번역 작업·공종','Cong viec mau'],['번역 작업구간','Khu vuc mau'],['번역 평가 상황','Tinh huong mau'],['번역 문항 1','Nguy co la gi?'],['번역 문항 1 선택지 1','Nga cao'],['번역 문항 1 선택지 2','Khong nguy co']])await page.getByLabel(label,{exact:true}).fill(value);
 await draftPass();await page.getByLabel('번역 초안 복구 암호 확인',{exact:true}).fill('synthetic-translation-draft-pass');await button('미제출 번역 초안 저장').click();await page.getByText('번역 초안 기기 암호화 저장 완료 · 서버 미제출',{exact:true}).waitFor();
 await qualPass();for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'scenario localization overflow '+width);}
 await button('다국어 독립 검수 요청').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(scenarioLocAttempts,1);await page.getByText('보관된 번역 초안 없음',{exact:true}).waitFor();
 await locOpen('scenario-reviewer');await page.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();
 await locOpen('scenario-author');await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');locCanonicalBlocked=true;locTranslationChanged=true;
 await button('과거 동일 요청 접수 확인').click();await page.getByText('과거 동일 요청 접수 미확인 · 암호화 요청 보존 · 재전송하지 않았습니다.',{exact:true}).waitFor();
 await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await button('과거 동일 요청 접수 확인').click();await page.getByRole('alert').filter({hasText:'과거 접수 응답 불일치'}).waitFor();
 await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await button('과거 동일 요청 접수 확인').click();await page.getByText('과거 동일 요청 서버 접수 확인 · 현재 승인 또는 사용 가능 상태를 의미하지 않습니다. 목록을 다시 조회하세요.',{exact:true}).waitFor();
 await page.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();assert.equal(scenarioLocAttempts,1);assert.equal(locReceiptChecks,3);locCanonicalBlocked=false;locTranslationChanged=false;
 await locOpen('scenario-reviewer');await button('다국어 평가자료 목록 조회').click();await page.getByRole('button',{name:new RegExp(scenarioLoc.id)}).click();await page.getByLabel('다국어 검수 자격',{exact:true}).selectOption(languageQualification.id);await page.getByLabel('다국어 독립 검수 확인',{exact:true}).check();await qualPass();await button('다국어 승인').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(scenarioLoc.state,'approve');assert.equal(locReviewAttempts,1);
 const openDeployment=async()=>{await page.goto(base+'?role=scenario-deployment');await page.getByText('다국어 평가 배포 사전점검',{exact:true}).click();};
 const loadDeployment=async()=>{await page.getByLabel('평가 배포 현장',{exact:true}).selectOption(site);await page.getByLabel('평가 배포 교육 UUID',{exact:true}).fill(releaseId);await button('배포 후보 승인 기준 조회').click();await page.getByLabel('평가 배포 승인 기준',{exact:true}).selectOption(scenarioRow.id);};
 const deploymentTestNow=Date.now();const kst=(offset)=>new Date(deploymentTestNow+9*3600000+offset).toISOString().slice(0,16);
 const setDeploymentWindow=async()=>{await page.getByLabel('평가 배포 시작 KST',{exact:true}).fill(kst(3600000));await page.getByLabel('평가 배포 종료 KST',{exact:true}).fill(kst(7200000));if(!(await page.getByLabel('평가 배포 언어 베트남어',{exact:true}).isChecked()))await page.getByLabel('평가 배포 언어 베트남어',{exact:true}).check();};
 const candidate=page.getByTestId('scenario-deployment-candidate-result');
 await openDeployment();assert.equal(await page.getByRole('option',{name:'Inactive synthetic site'}).count(),0);await loadDeployment();assert.equal(await button('평가 배포 사전점검 실행').isDisabled(),true);await setDeploymentWindow();
 await button('평가 배포 사전점검 실행').click();await page.getByRole('alert').filter({hasText:'배포 후보 범위·기간·버전 확인 불일치'}).waitFor();assert.equal(await candidate.count(),0);
 deploymentMode='stale';await button('평가 배포 사전점검 실행').click();await page.getByRole('alert').filter({hasText:'배포 후보 범위·기간·버전 확인 불일치'}).waitFor();assert.equal(await candidate.count(),0);
 deploymentMode='valid';await button('평가 배포 사전점검 실행').click();await candidate.getByText('사전점검 통과 · 실제 배포 미실시',{exact:true}).waitFor();await candidate.getByText('17명',{exact:true}).waitFor();await candidate.getByText('베트남어 · 검증된 버전',{exact:true}).click();await candidate.getByText('평가 번역 UUID: '+scenarioLoc.id,{exact:true}).waitFor();
 assert.equal(await page.getByText('PRIVATE-CANDIDATE-ORIGINAL',{exact:false}).count(),0);assert.equal(await candidate.getByText(workerId,{exact:false}).count(),0);assert.equal(await candidate.getByText(userId,{exact:false}).count(),0);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'deployment candidate overflow '+width);}
 await page.getByLabel('평가 배포 언어 베트남어',{exact:true}).uncheck();assert.equal(await candidate.count(),0);await page.getByLabel('평가 배포 언어 베트남어',{exact:true}).check();
 await button('평가 배포 사전점검 실행').click();await candidate.waitFor();await context.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await candidate.waitFor({state:'detached'});await context.setOffline(false);
 await loadDeployment();await setDeploymentWindow();deploymentMode='held';await button('평가 배포 사전점검 실행').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(await candidate.count(),0);
 deploymentMode='denied';await button('평가 배포 사전점검 실행').click();await page.getByRole('alert').filter({hasText:'접근권한을 다시 확인하세요.'}).waitFor();assert.equal(await page.getByLabel('평가 배포 현장',{exact:true}).inputValue(),'');assert.equal(await candidate.count(),0);assert.equal(deploymentAttempts,6);
 const openReview=async(role)=>{await page.goto(base+'?role='+role);await page.getByText('다국어 평가 배포 사전점검',{exact:true}).click();await page.getByLabel('평가 배포 현장',{exact:true}).selectOption(site);await page.getByLabel('평가 배포 교육 UUID',{exact:true}).fill(releaseId);await page.getByRole('region',{name:'영속 평가 배포 후보 관리'}).waitFor();};
 const reviewPanel=page.getByRole('region',{name:'영속 평가 배포 후보 관리'}),reviewDetail=page.getByTestId('scenario-deployment-review-detail');
 const reviewPass=async()=>{await reviewPanel.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-deployment-passphrase');await reviewPanel.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-deployment-passphrase');};
 const restoreReviewPass=async()=>await reviewPanel.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-deployment-passphrase');
 const readReview=async()=>{await button('영속 배포 후보 목록 조회').click();await reviewPanel.getByRole('button',{name:new RegExp('^위험인지도.*'+savedDeployment.id+'$')}).click();await reviewDetail.waitFor();};
 deploymentMode='valid';await openReview('scenario-deployment-author');await button('배포 후보 승인 기준 조회').click();await page.getByLabel('평가 배포 승인 기준',{exact:true}).selectOption(scenarioRow.id);await setDeploymentWindow();await button('평가 배포 사전점검 실행').click();await candidate.waitFor();await reviewPass();await button('검증된 배포 후보 저장 요청').click();await reviewPanel.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();await reviewPanel.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();assert.equal(await button('승인 후보 영속 재점검 기록').isDisabled(),true);
 await openReview('scenario-deployment-reviewer');await reviewPanel.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();assert.equal(await button('승인 후보 영속 재점검 기록').count(),0);
 await openReview('scenario-deployment-author');await reviewPanel.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await restoreReviewPass();await button('배포 후보 과거 동일 요청 접수 확인').click();await reviewPanel.getByText('과거 동일 요청 미확인 · 암호화 기록 보존',{exact:true}).waitFor();await restoreReviewPass();await button('배포 후보 과거 동일 요청 접수 확인').click();await reviewPanel.getByText('서버 접수 및 원본 확인 완료 · 현재 상태는 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(reviewMutationCount,1);assert.equal(reviewReceiptCount,2);
 await readReview();assert.equal(await button('배포 후보 독립 승인').count(),0);await reviewDetail.getByText('본인 작성 후보 · 자기 승인 불가',{exact:true}).waitFor();
 await openReview('scenario-deployment-reviewer');await readReview();await reviewDetail.getByText('현재 검토 적격',{exact:true}).waitFor();await reviewDetail.getByText('저장 원본 및 언어 버전',{exact:true}).click();
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'deployment review overflow '+width);}
 await reviewPass();await button('배포 후보 독립 승인').click();await reviewPanel.getByText('서버 접수 및 원본 확인 완료 · 현재 상태는 목록을 다시 조회하세요.',{exact:true}).waitFor();await openReview('scenario-deployment-author');await readReview();await reviewDetail.getByText('현재 검토 적격',{exact:true}).waitFor();
 // Owner QR panel: lost issue ACK, same-scope encrypted recovery, fresh QR, offline/withdrawal.
 const qrSummary=page.getByText('개인별 QR 발급 · 기업 책임자',{exact:true}),qrPanel=page.getByRole('region',{name:'개인별 QR 발급 관리'}),qrImage=page.getByTestId('worker-access-qr');
 await qrSummary.click();await qrPanel.waitFor();
 const qb=name=>qrPanel.getByRole('button',{name,exact:true});
 const qrOpenTargets=async()=>{await qrPanel.getByLabel('QR 배포 후보',{exact:true}).selectOption(savedDeployment.id);await qb('QR 대상 목록 조회').click();await qrPanel.getByText('Synthetic QR worker',{exact:true}).waitFor();};
 const qrPass=async()=>{await qrPanel.getByLabel('새 복구 암호 / New recovery passphrase',{exact:true}).fill('synthetic-qr-passphrase');await qrPanel.getByLabel('복구 암호 확인 / Confirm passphrase',{exact:true}).fill('synthetic-qr-passphrase');};
 const qrRestore=async()=>{await qrPanel.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qr-passphrase');await qb('QR 과거 동일 요청 접수 확인').click();};
 await qrOpenTargets();assert.equal(await qrPanel.getByText('PRIVATE-QR-EMAIL').count(),0);await qrPass();await qb('개인 QR 발급 요청').click();await qrPanel.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();assert.equal(await qrImage.count(),0);
 await qrSummary.click();await qrPanel.waitFor({state:'detached'});await qrSummary.click();await qrPanel.waitFor();await qrPanel.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();
 adminQrReceiptMode='missing';await qrRestore();await qrPanel.getByText('과거 동일 요청 미확인 · 암호화 기록 보존',{exact:true}).waitFor();assert.equal(await qrImage.count(),0);
 adminQrReceiptMode='valid';await qrRestore();await qrPanel.getByText('서버 접수 확인 완료 · QR 대상 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(adminQrMutations,1);assert.equal(await qrImage.count(),0);
 await qrOpenTargets();await qb('QR 재검증 및 표시').click();await qrImage.waitFor();assert.equal(await qrImage.locator('svg').count(),1);
 // Independent test-only decoder: rasterize the actual rendered SVG, not its input.
 if(decodeQr){
  const raster=await qrImage.locator('svg').evaluate(async svg=>{
   const box=svg.viewBox.baseVal;
   if(!Number.isInteger(box.width)||box.width!==box.height||box.width<29||box.width>185)throw Error('unexpected QR viewBox');
   const size=box.width*5;
   const clone=svg.cloneNode(true);
   clone.setAttribute('width',String(size));clone.setAttribute('height',String(size));
   const blob=new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'});
   const url=URL.createObjectURL(blob);
   try{
    const img=new Image();img.src=url;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('QR raster context unavailable');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);ctx.drawImage(img,0,0,size,size);
    return {size,pixels:Array.from(ctx.getImageData(0,0,size,size).data)};
   }finally{URL.revokeObjectURL(url);}
  });
  const decoded=decodeQr(Uint8ClampedArray.from(raster.pixels),raster.size,raster.size,{inversionAttempts:'dontInvert'});
  assert.ok(decoded,'Independent decoder could not read rendered QR SVG');
  const expected=origin+'/saas/education?accessId='+adminQrRecord.id;
  assert.equal(decoded.data,expected,'QR decoded URL must match the issued locator exactly');
  const target=new URL(decoded.data);
  assert.equal(target.origin,origin);assert.equal(target.pathname,'/saas/education');
  assert.deepEqual([...target.searchParams.entries()],[['accessId',adminQrRecord.id]]);
  assert.equal(target.hash,'');assert.equal(target.username,'');assert.equal(target.password,'');
  console.log('PASS independent rendered QR decode: exact same-origin locator, no additional query or credentials');
 }else console.log('SKIP independent QR decode: local test-only decoder not configured');

 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'admin QR overflow '+width);}
 assert.equal(await qrImage.getByRole('img',{name:'개인 교육 접근 QR 코드 · 본인 로그인 필요',exact:true}).count(),1);
 assert.equal(await qrImage.getByText('선택한 근로자에게만 보여주세요. 스캔이 어려우면 QR 링크 복사를 이용하세요.',{exact:true}).count(),1);
 await qb('QR 닫기').click();await qrImage.waitFor({state:'detached'});
 await qb('QR 재검증 및 표시').click();await qrImage.waitFor();
 await context.grantPermissions(['clipboard-read','clipboard-write'],{origin});
 await qb('QR 링크 복사').click();await qrPanel.getByText('링크 복사 완료 · 전달 대상자를 다시 확인하세요.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),origin+'/saas/education?accessId='+adminQrRecord.id);
 await qb('QR 재검증 및 표시').click();await qrImage.waitFor();await context.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await qrImage.waitFor({state:'detached'});await context.setOffline(false);
 // Parent clears candidate rows on offline; reopen verified candidate and QR area.
 await readReview();await qrSummary.click();await qrPanel.waitFor();await qrOpenTargets();
 adminQrListMode='ineligible';await qb('QR 재검증 및 표시').click();await qrPanel.getByRole('alert').filter({hasText:'QR 현재 유효성 미확인'}).waitFor();assert.equal(await qrImage.count(),0);
 // Reject a response for another candidate; no QR or stale target data remains.
 adminQrListMode='valid';await qrOpenTargets();adminQrListMode='mismatch';await qb('QR 재검증 및 표시').click();
 await qrPanel.getByRole('alert').filter({hasText:'QR 대상 목록 범위 또는 유효기간 불일치'}).waitFor();
 assert.equal(await qrImage.count(),0);assert.equal(await qrPanel.getByText('Synthetic QR worker',{exact:true}).count(),0);
 // Reject a QR valid at the server snapshot but already expired on receipt.
 adminQrListMode='expired-in-transit';await qb('QR 대상 목록 조회').click();
 await qrPanel.getByRole('alert').filter({hasText:'QR 대상 목록 범위 또는 유효기간 불일치'}).waitFor();assert.equal(await qrImage.count(),0);
 // Short-lived synthetic locator: visible before the deadline and removed without another action.
 adminQrShortExpiry=new Date(Date.now()+6000).toISOString();adminQrListMode='short-expiry';
 await qrOpenTargets();await qb('QR 재검증 및 표시').click();await qrImage.waitFor();
 await qrImage.waitFor({state:'detached',timeout:9000});assert.equal(await qb('QR 링크 복사').count(),0);
 // Hidden tab clears both the parent candidate and QR. Returning cannot restore it.
 adminQrListMode='valid';await qrOpenTargets();await qb('QR 재검증 및 표시').click();await qrImage.waitFor();
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
 await qrPanel.waitFor({state:'detached'});assert.equal(await qrImage.count(),0);
 await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await qrImage.count(),0);await readReview();await qrSummary.click();await qrPanel.waitFor();
 // Owner permission lost on recheck: no QR, issuance or copy control; another role cannot mount the owner panel.
 await qrOpenTargets();await qb('QR 재검증 및 표시').click();await qrImage.waitFor();
 adminQrListMode='denied';await qb('QR 링크 복사').click();
 await qrPanel.getByRole('alert').filter({hasText:'QR 관리 권한 재확인 필요'}).waitFor();
 assert.equal(await qrImage.count(),0);assert.equal(await qb('개인 QR 발급 요청').count(),0);assert.equal(await qb('QR 대상 목록 조회').count(),0);
 await openReview('scenario-deployment-reviewer');await readReview();assert.equal(await qrSummary.count(),0);assert.equal(await qrImage.count(),0);
 adminQrListMode='valid';await openReview('scenario-deployment-author');await readReview();await qrSummary.click();await qrPanel.waitFor();
 await qrOpenTargets();await qrPass();await qb('QR 회수 요청').click();await qrPanel.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();await qrRestore();await qrPanel.getByText('서버 접수 확인 완료 · QR 대상 목록을 다시 조회하세요.',{exact:true}).waitFor();await qrOpenTargets();assert.equal(await qb('QR 재검증 및 표시').count(),0);assert.equal(adminQrMutations,2);
 await qrSummary.click();await qrPanel.waitFor({state:'detached'});
 deploymentSweepMode='mismatch';await button('승인 후보 영속 재점검 기록').click();await reviewPanel.getByRole('alert').filter({hasText:'재점검 접수 미확인'}).waitFor();assert.equal(await reviewDetail.count(),0);deploymentSweepMode='valid';await button('승인 후보 영속 재점검 기록').click();await reviewPanel.getByText('서버 재점검 확인 · 미회수 보류 1건 · 목록을 다시 조회하세요.',{exact:true}).waitFor();const firstHold=reviewHeldAt;await button('승인 후보 영속 재점검 기록').click();await reviewPanel.getByText('서버 재점검 확인 · 미회수 보류 1건 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(firstHold,reviewHeldAt);assert.equal(deploymentSweepAttempts,3);await openReview('scenario-deployment-reviewer');await readReview();await reviewDetail.getByText('승인 이력',{exact:true}).waitFor();await reviewDetail.getByText('재검토 필요',{exact:true}).waitFor();await reviewDetail.getByText('영속 재검토 보류',{exact:true}).waitFor();const lineage=page.getByTestId('scenario-deployment-lineage');const lineageButton=page.getByRole('button',{name:'배포 후보 계보 조회 '+savedDeployment.id,exact:true});await lineageButton.click();await reviewPanel.getByRole('alert').filter({hasText:'배포 후보 계보 범위 또는 연결 검증 실패'}).waitFor();assert.equal(await lineage.count(),0);await lineageButton.click();await lineage.getByText('버전 1 · 회수 이력',{exact:true}).waitFor();await lineage.getByText('버전 2 · 승인 이력 · 선택 후보',{exact:true}).waitFor();assert.equal(await reviewDetail.count(),0);assert.equal(await lineage.getByText('PRIVATE-LINEAGE',{exact:false}).count(),0);assert.equal(await lineage.getByText(userId,{exact:false}).count(),0);for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'deployment lineage overflow '+width);}await button('배포 후보 계보 닫기').click();assert.equal(await lineage.count(),0);assert.equal(deploymentLineageAttempts,2);await readReview();await reviewPass();await button('배포 후보 회수').click();await reviewPanel.getByText('서버 접수 및 원본 확인 완료 · 현재 상태는 목록을 다시 조회하세요.',{exact:true}).waitFor();await readReview();await reviewDetail.getByText('회수 완료',{exact:true}).waitFor();assert.equal(await button('배포 후보 회수').count(),0);assert.equal(reviewMutationCount,3);await openReview('scenario-deployment-author');await readReview();deploymentSweepMode='denied';await button('승인 후보 영속 재점검 기록').click();await reviewPanel.getByText('배포 후보 접근권한 재확인 필요 · 암호화 기록 보존',{exact:true}).waitFor();assert.equal(await reviewDetail.count(),0);assert.equal(await button('승인 후보 영속 재점검 기록').count(),0);assert.equal(deploymentSweepAttempts,4);
 await languageOpen('language-owner');
 await button('언어 자격 목록 조회').click();await button('언어 자격 회수').waitFor();await qualPass();await button('언어 자격 회수').click();await page.getByText('언어 자격 서버 처리 확인 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(languageQualification.current,false);
 await button('언어 자격 목록 조회').click();await button('다국어 평가자료 재검토 기록').click();await page.getByText('다국어 재검토 보류 확인 · 현재 미회수 자료 1건',{exact:true}).waitFor();assert.equal(locSweepAttempts,1);await languageOpen('language-self');await button('언어 자격 목록 조회').click();await page.getByText('본인 자격 조회·등록만 가능',{exact:false}).waitFor();assert.equal(await button('다국어 평가자료 재검토 기록').count(),0);
 await locOpen('scenario-reviewer');await page.getByText('1 / 1건 · 서버 접수 미확인',{exact:true}).waitFor();
 await page.getByLabel('보관할 때 사용한 복구 암호 / Recovery passphrase',{exact:true}).fill('synthetic-qualification-pass');await button('과거 동일 요청 접수 확인').click();await page.getByText('과거 동일 요청 서버 접수 확인 · 현재 승인 또는 사용 가능 상태를 의미하지 않습니다. 목록을 다시 조회하세요.',{exact:true}).waitFor();
 await page.getByText('0 / 1건 · 대기 없음',{exact:true}).waitFor();assert.equal(locReviewAttempts,1);
 await button('다국어 평가자료 목록 조회').click();await page.getByRole('button',{name:new RegExp(scenarioLoc.id)}).click();await page.getByText('베트남어 · 승인 · 현재 검토 적격성 미확인',{exact:true}).waitFor();await page.getByText('재검토 보류 · 사용 후보 제외',{exact:true}).waitFor();await page.getByText('언어 자격 회수',{exact:true}).waitFor();assert.equal(await button('다국어 승인').count(),0);await button('버전 계보 조회').click();await page.getByRole('alert').filter({hasText:'버전 계보 범위 또는 순서 미확인'}).waitFor();assert.equal(await page.getByRole('region',{name:'다국어 평가자료 버전 계보'}).count(),0);await button('버전 계보 조회').click();const chainRegion=page.getByRole('region',{name:'다국어 평가자료 버전 계보'});await chainRegion.getByText('버전 1 · 회수 완료',{exact:true}).waitFor();await chainRegion.getByText('버전 2 · 보류 기록 있음',{exact:true}).waitFor();assert.equal(await page.getByText('PRIVATE-HISTORICAL-LINEAGE',{exact:false}).count(),0);assert.equal(await chainRegion.getByText(userId,{exact:false}).count(),0);assert.equal(await page.getByText('한국어 기준 정답',{exact:false}).count(),0);for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'lineage overflow '+width);}await button('버전 계보 닫기').click();assert.equal(await chainRegion.count(),0);assert.equal(lineageAttempts,2);for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'localization hold overflow '+width);}
 const openLocAudit=async()=>{await page.goto(base+'?role=localization-audit');await page.getByText('다국어 평가자료 접수 감사 · 지정 관리자',{exact:true}).click();};
 const fillLocAudit=async()=>{await page.getByLabel('다국어 감사 현장',{exact:true}).selectOption(site);await page.getByLabel('다국어 감사 배포 UUID',{exact:true}).fill(releaseId);await page.getByLabel('다국어 감사 시나리오 UUID',{exact:true}).fill(scenarioRow.id);await page.getByLabel('다국어 감사 번역 UUID',{exact:true}).fill(scenarioLoc.id);await page.getByLabel('한국어 교육 원본 해시',{exact:true}).fill(sourceHash);await page.getByLabel('평가 기준 원본 해시',{exact:true}).fill('b'.repeat(64));await page.getByLabel('승인 교육 번역 해시',{exact:true}).fill(bodyHash);await page.getByLabel('다국어 평가 원본 해시',{exact:true}).fill('c'.repeat(64));await page.getByLabel('다국어 감사 행위',{exact:true}).selectOption('approve');};
 await openLocAudit();assert.ok(await button('다국어 접수 감사 확인').isDisabled());assert.equal(await page.getByRole('option',{name:'Inactive synthetic site',exact:true}).count(),0);
 await fillLocAudit();for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'localization audit overflow '+width);}
 await button('다국어 접수 감사 확인').click();await page.getByRole('alert').filter({hasText:'감사 결과 미확인 · 동일 감사번호로 재확인'}).waitFor();
 assert.ok(await page.getByLabel('다국어 감사 번역 UUID',{exact:true}).isDisabled());await page.getByText('미확인 다국어 감사번호: '+locAuditBody.auditId,{exact:true}).waitFor();
 await button('동일 다국어 감사 재확인').click();await page.getByRole('alert').filter({hasText:'감사 결과 불일치'}).waitFor();await button('동일 다국어 감사 재확인').click();await page.getByText('다국어 과거 행위 확인 · 메타데이터 한정',{exact:true}).waitFor();assert.equal(locAuditAttempts,3);
 assert.equal(await page.getByText('PRIVATE-MOCK-ORIGINAL',{exact:false}).count(),0);assert.equal(await page.getByText(userId,{exact:false}).count(),0);
 await openLocAudit();await fillLocAudit();await page.getByLabel('기존 다국어 감사번호 (선택)',{exact:true}).fill(locAuditBody.auditId);await button('다국어 접수 감사 확인').click();await page.getByText('다국어 과거 행위 확인 · 메타데이터 한정',{exact:true}).waitFor();assert.equal(locAuditAttempts,4);
 await button('새 다국어 감사 시작').click();await fillLocAudit();locAuditDenied=true;await button('다국어 접수 감사 확인').click();await page.getByRole('alert').filter({hasText:'감사 권한을 확인할 수 없습니다'}).waitFor();assert.equal(await page.getByLabel('다국어 감사 번역 UUID',{exact:true}).inputValue(),'');assert.equal(await page.getByLabel('다국어 평가 원본 해시',{exact:true}).inputValue(),'');assert.ok(await button('다국어 접수 감사 확인').isDisabled());assert.equal(await page.getByRole('status').count(),0);
 assert.equal(scenarioLocAttempts,1);assert.equal(locReviewAttempts,1);
 await page.goto(base+'?role=scenario-audit');await page.getByText('시나리오 접수 감사 · 지정 관리자 확인',{exact:true}).click();
 await page.getByLabel('시나리오 감사 현장',{exact:true}).selectOption(site);
 await page.getByLabel('시나리오 감사 배포 UUID',{exact:true}).fill(releaseId);
 await page.getByLabel('감사 시나리오 UUID',{exact:true}).fill(scenarioRow.id);
 await page.getByLabel('감사 시나리오 원본 해시',{exact:true}).fill('b'.repeat(64));
 await page.getByLabel('시나리오 감사 행위',{exact:true}).selectOption('approve');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'scenario receipt overflow '+width);}
 await button('시나리오 접수 감사 확인').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();assert.equal(scenarioAuditAttempts,1);
 await button('동일 시나리오 감사 재확인').click();await page.getByText('과거 서버 행위 기록 확인 · 메타데이터 한정',{exact:true}).waitFor();assert.equal(scenarioAuditAttempts,2);assert.equal(scenarioRow.state,'approve');
 assert.equal(await page.getByText('Independent synthetic review',{exact:true}).count(),0);
 await page.getByLabel('감사 시나리오 UUID',{exact:true}).fill('');assert.equal(await page.getByRole('status').count(),0);
 await qualOpen('qualification-approver');await button('검수자 자격 목록 조회').click();await qualPass();await button('자격 회수').click();await page.getByText('서버 처리 확인 완료 · 목록을 다시 조회하세요.',{exact:true}).waitFor();assert.equal(qualification.state,'revoke');assert.equal(scenarioRow.state,'approve');
 await button('검수자 자격 목록 조회').click();await button('현재 자격 미충족 자료 재검토 기록').click();await page.getByText('재검토 보류 기록 확인 · 현재 미회수 자료 1건',{exact:true}).waitFor();
 await button('검수자 자격 목록 조회').click();await page.getByText('검수 자격 접수 감사 · 기업 소유자 확인',{exact:true}).click();
 await page.getByLabel('자격 감사 UUID',{exact:true}).fill(qualification.id);
 await button('자격 접수 감사 확인').click();await page.getByRole('alert').filter({hasText:'Synthetic server receipt unconfirmed'}).waitFor();
 await button('동일 자격 감사 재확인').click();await page.getByText('과거 행위 메타데이터 · 기록 확인',{exact:true}).waitFor();assert.equal(qualificationAuditAttempts,2);assert.equal(qualification.state,'revoke');
 await scenarioOpen('scenario-reviewer');await page.getByRole('button',{name:new RegExp(scenarioRow.id)}).click();await page.getByText('검수 자격 변경·만료 또는 권한 상실로 재검토 필요',{exact:false}).waitFor();
 assert.deepEqual(errors,[]);console.log('PASS synthetic quiz admin canonical/localized review, worker approved language, mobile layout, lost and mismatched ACK retention, exact receipt recovery after withdrawal');
 await context.close();
}finally{await browser?.close();await server?.close();await rm(dir,{recursive:true,force:true});}

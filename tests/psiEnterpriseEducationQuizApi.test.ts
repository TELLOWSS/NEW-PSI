import {createHash} from 'node:crypto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantEducationQuiz';
const m=vi.hoisted(()=>({principal:vi.fn(),context:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal,requireTenantContext:m.context}));
const id=(n:number)=>'e9910000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),releaseId=id(3),workerId=id(4),quizId=id(5),requestId=id(6),localizationId=id(7),translationId=id(8);
const source='합성 교육 원문',sourceHash=createHash('sha256').update(source).digest('hex'),receivedAt='2026-12-10T12:00:00.000Z';
const prompt={prompt:'안전 작업 전 확인할 사항은?',choices:['작업 전 위험요인 확인','확인 생략']};
const canonical={...prompt,correctIndex:0,sourceReference:'합성 교육 시험 근거'};
const admin={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'education-quizzes',site,releaseId},body:{action:'submit',id:quizId,sourceHash,questions:[canonical]}};
const worker={method:'GET',headers:{},query:{resource:'worker-quiz',releaseId,workerId,language:'vi'}};
const open={state:'open',quizId,language:'vi',localizationId,sourceHash,questions:[prompt]};
const receipt={state:'received',quizId,requestId,receivedAt,language:'vi',localizationId};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_QUIZ_ENABLED','PSI_ENTERPRISE_TRANSLATIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});m.context.mockResolvedValue({tenantId:tenant,client:{rpc:m.rpc}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('enterprise comprehension API',()=>{
 it('defaults off and rejects forged identity, scores and invalid question structure',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_QUIZ_ENABLED','false');const off=res();await handler(admin,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const b of [{...admin.body,tenantId:tenant},{...admin.body,approved:true},{...admin.body,questions:[{...canonical,correctIndex:2}]},{...admin.body,questions:[{...canonical,choices:['같음','같음']}]},{...admin.body,questions:[canonical,canonical]}]){const r=res();await handler({...admin,body:b},r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('uses server-derived tenant and checks exact review receipt',async()=>{
  enable();const ack={id:quizId,state:'submitted'};
  m.rpc.mockResolvedValueOnce({data:{...ack,actorId:id(9)}}).mockResolvedValueOnce({data:{...ack,id:id(9)}}).mockResolvedValueOnce({error:{code:'42501'}});
  const r=res();await handler(admin,r);expect(r.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_quiz_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_source:sourceHash,p_questions:[canonical]}));
  const bad=res();await handler(admin,bad);expect(bad.status).toHaveBeenCalledWith(503);
  const denied=res();await handler({...admin,body:{action:'approve',id:quizId,sourceHash,reason:'Independent synthetic review'}},denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
 it('lists canonical versions only after verifying the source digest and metadata',async()=>{
  enable();const get={...admin,method:'GET',body:undefined};
  const data={releaseId,sourceHash,sourceTextKo:source,expiresAt:receivedAt,revoked:false,rows:[{id:quizId,state:'pending',created_at:receivedAt,own_submission:true,question_count:1,author_id:id(9)}]};
  m.rpc.mockResolvedValueOnce({data}).mockResolvedValueOnce({data:{...data,sourceTextKo:'altered'}});
  const ok=res();await handler(get,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{...data,rows:[{id:quizId,state:'pending',created_at:receivedAt,own_submission:true,question_count:1}]}});
  const bad=res();await handler(get,bad);expect(bad.status).toHaveBeenCalledWith(503);
 });
 it('does not permit answer keys in translated submissions or worker projections',async()=>{
  enable();const translated={...admin,query:{resource:'quiz-localizations',site,releaseId,quizId,sourceHash},body:{action:'submit',id:localizationId,language:'vi',translationId,questions:[canonical]}};
  const bad=res();await handler(translated,bad);expect(bad.status).toHaveBeenCalledWith(400);
  m.rpc.mockResolvedValueOnce({data:{...open,questions:[canonical]}}).mockResolvedValueOnce({data:{...open,correct_count:1}});
  const leaked=res();await handler(worker,leaked);expect(leaked.status).toHaveBeenCalledWith(503);
  const ok=res();await handler(worker,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:open});
  const overridden=res();await handler({...worker,headers:{'x-psi-tenant-id':tenant}},overridden);expect(overridden.status).toHaveBeenCalledWith(400);
 });
 it('requires exact submission version, language and request receipt; never returns individual score',async()=>{
  enable();const submit={...worker,method:'POST',body:{quizId,requestId,localizationId,answers:[0]}};
  const malformed=res();await handler({...submit,body:{...submit.body,correct_count:1}},malformed);expect(malformed.status).toHaveBeenCalledWith(400);
  m.rpc.mockResolvedValueOnce({data:{...receipt,correct_count:1}}).mockResolvedValueOnce({data:{...receipt,requestId:id(9)}}).mockResolvedValueOnce({data:{...receipt,localizationId:id(9)}}).mockResolvedValueOnce({error:{code:'40001'}});
  const ok=res();await handler(submit,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:receipt});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_quiz_worker',{p_release:releaseId,p_worker:workerId,p_language:'vi',p_quiz:quizId,p_request:requestId,p_localization:localizationId,p_answers:[0]});
  for(const status of [503,503,409]){const r=res();await handler(submit,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('keeps receipt reconciliation separately disabled and validates audited minimal lookup',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_QUIZ_RECEIPT_CHECK_ENABLED','false');
  const auditId=id(10),check={...admin,query:{resource:'quiz-receipt-check',site,releaseId},body:{auditId,requestId,purpose:'access_revoked'}};
  const off=res();await handler(check,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_QUIZ_RECEIPT_CHECK_ENABLED','true');
  const get=res();await handler({...check,method:'GET'},get);expect(get.status).toHaveBeenCalledWith(405);
  for(const b of [{...check.body,workerId},{...check.body,answers:[0]},{...check.body,purpose:'arbitrary reason'}]){const bad=res();await handler({...check,body:b},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const found={auditId,requestId,state:'received',receivedAt,checkedAt:receivedAt};
  m.rpc.mockResolvedValueOnce({data:{...found,workerId,answers:[0],correct_count:1}}).mockResolvedValueOnce({data:{...found,auditId:id(11)}}).mockResolvedValueOnce({data:{...found,state:'not_found',receivedAt:null}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(check,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:found});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_quiz_receipt_check',{p_tenant:tenant,p_site:site,p_release:releaseId,p_id:auditId,p_request:requestId,p_purpose:'access_revoked'});
  const mismatch=res();await handler(check,mismatch);expect(mismatch.status).toHaveBeenCalledWith(503);
  const none=res();await handler(check,none);expect(none.json).toHaveBeenCalledWith({ok:true,result:{...found,state:'not_found',receivedAt:null}});
  const denied=res();await handler(check,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });

 it('suppresses nonpublishable cohort counts and checks aggregate arithmetic and scope',async()=>{
  enable();const req={...admin,method:'GET',query:{resource:'quiz-comprehension',site,releaseId},body:undefined};
  const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_QUIZ_COMPREHENSION_ENABLED','true');
  const post=res();await handler({...req,method:'POST'},post);expect(post.status).toHaveBeenCalledWith(405);
  const filter=res();await handler({...req,query:{...req.query,language:'vi'}},filter);expect(filter.status).toHaveBeenCalledWith(400);
  expect(m.rpc).not.toHaveBeenCalled();
  const base={releaseId,siteId:site,definitionVersion:'comprehension-v1-pilot',asOf:receivedAt,closedAt:'2026-12-09T12:00:00Z'};
  const available={...base,state:'available',quizId,sourceHash,targetCount:15,responseCount:10,missingCount:5,correctCount:12,questionCount:20,comprehensionPercent:60,coveragePercent:66.7};
  m.rpc.mockResolvedValueOnce({data:{...base,state:'suppressed',correctCount:2,workerId}}).mockResolvedValueOnce({data:{...available,answers:[0],workerId}}).mockResolvedValueOnce({data:{...available,comprehensionPercent:61}}).mockResolvedValueOnce({data:{...available,targetCount:11,missingCount:1,coveragePercent:90.9}}).mockResolvedValueOnce({data:{...available,siteId:id(9)}}).mockResolvedValueOnce({error:{code:'42501'}});
  const small=res();await handler(req,small);expect(small.json).toHaveBeenCalledWith({ok:true,result:{...base,state:'suppressed'}});
  const good=res();await handler(req,good);expect(good.json).toHaveBeenCalledWith({ok:true,result:available});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_quiz_comprehension_summary',{p_tenant:tenant,p_site:site,p_release:releaseId});
  for(const status of [503,503,503,403]){const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('limits executive review status to authenticated assigned-site metadata',async()=>{
  enable();const req={method:'GET',headers:{},query:{resource:'quiz-review-overview',audience:'executive'}};
  const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_QUIZ_REVIEW_OVERVIEW_ENABLED','true');
  for(const bad of [{...req,query:{...req.query,audience:'field'}},{...req,query:{...req.query,site}},{...req,headers:{'x-psi-tenant-id':tenant}}]){const r=res();await handler(bad,r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const row={tenant_id:tenant,site_id:site,tenant_name:'Synthetic enterprise',site_name:'Synthetic site',review_state:'review_candidate'};
  const result={audience:'executive',definitionVersion:'quiz-review-v1-pilot',asOf:receivedAt,rows:[row]};
  m.rpc.mockResolvedValueOnce({data:{...result,rows:[{...row,correctCount:1,workerId,releaseId}]}}).mockResolvedValueOnce({data:{...result,rows:[row,row]}}).mockResolvedValueOnce({data:{...result,audience:'hq'}}).mockResolvedValueOnce({error:{code:'42501'}});
  const good=res();await handler(req,good);expect(good.json).toHaveBeenCalledWith({ok:true,result});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_quiz_review_overview',{p_audience:'executive'});
  for(const status of [503,503,403]){const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('enforces scenario opt-in, scope, rubric shape and independent-review evidence contract',async()=>{
  enable();const dimension='hazard-awareness',rubric={task:'합성 작업',zone:'합성 구간',sourceRef:'SYNTH-REF',scenario:'합성 상황',opportunities:[{code:'FALL_01',criterion:'합성 위험 확인 기준',prompt:'중요 위험요인은 무엇인가?',choices:['추락 위험','위험 없음'],correctIndex:0,expectedAction:'identify_critical_hazard'}]};
  const query={resource:'safety-scenarios',site,releaseId},req={...admin,query,body:{action:'submit',id:quizId,dimension,sourceHash,rubric}};
  vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');
  for(const bad of [{...req.body,score:100},{...req.body,rubric:{...rubric,opportunities:[{...rubric.opportunities[0],correctIndex:-1}]}},{...req.body,dimension:'stop-work-sensitivity'},{action:'approve',id:quizId,dimension,sourceHash,reason:'Independent synthetic review'}]){const r=res();await handler({...req,body:bad},r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const rubricHash='b'.repeat(64),ack={id:quizId,state:'submitted',rubricHash},row={id:quizId,dimension,rubric_hash:rubricHash,created_at:receivedAt,own_submission:true,state:'pending',opportunity_count:1,review_status:'not_applicable',can_review:false};
  const list={siteId:site,releaseId,definitionVersion:'safety-scenario-v1-pilot',sourceHash,sourceTextKo:source,expiresAt:receivedAt,revoked:false,assessmentEnabled:false,rows:[row]};
  const detail={id:quizId,dimension,definitionVersion:'safety-scenario-v1-pilot',sourceHash,rubricHash,rubric,state:'pending',ownSubmission:true,reviewReference:null,reviewReason:null,opportunityCount:1,assessmentEnabled:false,reviewStatus:'not_applicable',canReview:false};
  m.rpc.mockResolvedValueOnce({data:{...ack,actorId:workerId}}).mockResolvedValueOnce({data:{...list,rows:[{...row,rubric,workerId}]}}).mockResolvedValueOnce({data:{...detail,workerId}}).mockResolvedValueOnce({data:{...detail,assessmentEnabled:true}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_id:quizId,p_rubric:rubric}));
  const get={...req,method:'GET',body:undefined};const l=res();await handler(get,l);expect(l.json).toHaveBeenCalledWith({ok:true,result:list});
  const detailReq={...get,query:{...query,id:quizId,dimension,sourceHash}};const d=res();await handler(detailReq,d);expect(d.json).toHaveBeenCalledWith({ok:true,result:detail});
  const malformed=res();await handler(detailReq,malformed);expect(malformed.status).toHaveBeenCalledWith(503);
  const denied=res();await handler(detailReq,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });

 it('reconciles historical scenario receipt without exposing unrelated metadata',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');
  const action='approve',req={...admin,query:{resource:'safety-scenarios',site,releaseId},body:{action:'receipt-approve',id:quizId,dimension:'hazard-awareness',sourceHash,reason:'Independent synthetic review',reviewReference:'SYNTH-REF'}};
  const good={id:quizId,action,state:'received',rubricHash:'a'.repeat(64),receivedAt};
  m.rpc.mockResolvedValueOnce({data:{...good,actorId:workerId}}).mockResolvedValueOnce({data:{id:quizId,action,state:'not_confirmed',rubricHash:'a'.repeat(64)}}).mockResolvedValueOnce({data:{...good,action:'reject'}}).mockResolvedValueOnce({error:{code:'42501'}});
  const r=res();await handler(req,r);expect(r.json).toHaveBeenCalledWith({ok:true,result:good});expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_admin',expect.objectContaining({p_op:'receipt-approve',p_id:quizId,p_reason:req.body.reason,p_review_ref:req.body.reviewReference}));
  const missing=res();await handler(req,missing);expect(missing.json).toHaveBeenCalledWith({ok:true,result:{id:quizId,action,state:'not_confirmed'}});
  for(const status of [503,403]){const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(status);}
 });

 it('requires explicit delegated receipt approval and only returns metadata verification',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_RECEIPT_CHECK_ENABLED','false');
  const auditId=id(90),rubricHash='a'.repeat(64),query={resource:'scenario-receipt-check',site,releaseId};
  const req={...admin,query,body:{auditId,scenarioId:quizId,dimension:'hazard-awareness',action:'approve',rubricHash,purpose:'access_revoked'}};
  const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_RECEIPT_CHECK_ENABLED','true');
  const method=res();await handler({...req,method:'GET'},method);expect(method.status).toHaveBeenCalledWith(405);
  for(const bad of [{...req.body,workerId},{...req.body,reason:'private reason'},{...req.body,rubricHash:'bad'},{...req.body,purpose:'self_recovery'},{...req.body,dimension:'education-comprehension'}]){const r=res();await handler({...req,body:bad},r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const result={auditId,scenarioId:quizId,action:'approve',state:'received',verification:'metadata_only',receivedAt,checkedAt:receivedAt};
  const missing={...result,state:'not_confirmed',receivedAt:null};
  m.rpc.mockResolvedValueOnce({data:{...result,rubric:{secret:'not exposed'},actorId:workerId,reason:'private'}}).mockResolvedValueOnce({data:missing}).mockResolvedValueOnce({data:{...result,verification:'exact_request'}}).mockResolvedValueOnce({data:{...result,scenarioId:id(99)}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_receipt_check',{p_tenant:tenant,p_site:site,p_release:releaseId,p_audit:auditId,p_scenario:quizId,p_dimension:'hazard-awareness',p_action:'approve',p_hash:rubricHash,p_purpose:'access_revoked'});
  const n=res();await handler(req,n);expect(n.json).toHaveBeenCalledWith({ok:true,result:missing});
  for(const status of [503,503,403]){const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('gates reviewer qualification registration and returns only designated scope metadata',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','false');
  const qid=id(96),query={resource:'scenario-reviewer-qualifications',site},expiresAt='2099-01-01T00:00:00Z';
  const req={...admin,query,body:{action:'submit',id:qid,dimension:'hazard-awareness',evidenceReference:'SYNTH-REF',evidenceType:'professional_credential',expiresAt}};
  const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','true');
  for(const bad of [{...req.body,reviewerId:workerId},{...req.body,evidenceReference:'private reference'},{...req.body,evidenceType:'arbitrary'},{...req.body,dimension:'education-comprehension'},{action:'approve',id:qid,reasonCode:'qualification_withdrawn'}]){const r=res();await handler({...req,body:bad},r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const ack={id:qid,state:'submitted'},row={id:qid,reviewer_id:workerId,dimension:'hazard-awareness',evidence_ref:'SYNTH-REF',evidence_type:'professional_credential',expires_at:expiresAt,created_at:receivedAt,own_submission:true,state:'pending'},list={siteId:site,definitionVersion:'scenario-reviewer-v1-pilot',canDecide:true,rows:[row]};
  m.rpc.mockResolvedValueOnce({data:ack}).mockResolvedValueOnce({data:{...list,rows:[{...row,certificate:'private evidence'}]}}).mockResolvedValueOnce({data:{...list,rows:[row,row]}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_reviewer_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_id:qid,p_evidence_ref:'SYNTH-REF'}));
  const get={...req,method:'GET',body:undefined};const l=res();await handler(get,l);expect(l.json).toHaveBeenCalledWith({ok:true,result:list});
  for(const status of [503,403]){const r=res();await handler(get,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('records current invalid scenario approvals through an owner-only reconciliation and minimal DTO',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','true');
  const req={...admin,query:{resource:'scenario-reviewer-qualifications',site},body:{action:'hold-recheck'}};
  const forged=res();await handler({...req,body:{action:'hold-recheck',qualificationId:id(99)}},forged);expect(forged.status).toHaveBeenCalledWith(400);
  const result={siteId:site,state:'held',heldCount:2};
  m.rpc.mockResolvedValueOnce({data:{...result,reviewerId:workerId}}).mockResolvedValueOnce({data:{...result,siteId:id(99)}}).mockResolvedValueOnce({data:{...result,heldCount:-1}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_reviewer_admin',{p_tenant:tenant,p_site:site,p_op:'hold-recheck',p_id:null,p_dimension:null,p_evidence_ref:null,p_evidence_type:null,p_expires_at:null,p_reason_code:null});
  for(const status of [503,503,403]){const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('separates exact qualification recovery from delegated metadata and strips private evidence',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','true');
  const qualificationId=id(96),auditId=id(97),query={resource:'scenario-reviewer-qualifications',site};
  const req={...admin,query,body:{action:'receipt-approve',id:qualificationId,reasonCode:'evidence_verified'}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_QUALIFICATION_RECEIPT_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_QUALIFICATION_RECEIPT_ENABLED','true');
  const delegated={...req,body:{action:'delegate-receipt',id:qualificationId,event:'approve',auditId,purpose:'access_revoked'}};
  for(const bad of [{...req.body,actorId:workerId},{...req.body,reasonCode:'scope_changed'},{...delegated.body,evidenceReference:'SYNTH-REF'},{...delegated.body,purpose:'self_recovery'}]){const r=res();await handler({...req,body:bad},r);expect(r.status).toHaveBeenCalledWith(400);}
  const exact={auditId,qualificationId,action:'approve',verification:'self_exact',state:'received',receivedAt,checkedAt:receivedAt},meta={...exact,verification:'metadata_only'};
  m.rpc.mockResolvedValueOnce({data:{...exact,evidenceReference:'SYNTH-REF',actorId:workerId}}).mockResolvedValueOnce({data:{...meta,reviewerId:workerId}}).mockResolvedValueOnce({data:exact}).mockResolvedValueOnce({data:{...meta,qualificationId:id(99)}}).mockResolvedValueOnce({error:{code:'42501'}});
  const self=res();await handler(req,self);expect(self.json).toHaveBeenCalledWith({ok:true,result:exact});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_qualification_receipt',expect.objectContaining({p_tenant:tenant,p_site:site,p_id:qualificationId,p_mode:'self_exact',p_audit:null,p_reason_code:'evidence_verified'}));
  const owner=res();await handler(delegated,owner);expect(owner.json).toHaveBeenCalledWith({ok:true,result:meta});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_scenario_qualification_receipt',expect.objectContaining({p_mode:'metadata_only',p_audit:auditId,p_purpose:'access_revoked',p_reason_code:null}));
  for(const status of [503,503,403]){const r=res();await handler(delegated,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('requires approved feature gates and exact language qualification metadata',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','true');
  const languageId=id(96),qualificationId=id(97),query={resource:'scenario-language-qualifications',site},expiresAt='2099-01-01T00:00:00Z';
  const req={...admin,query,body:{action:'submit',id:languageId,qualificationId,language:'vi',evidenceReference:'SYNTH-LANG-REF',evidenceType:'language_credential',expiresAt}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','true');
  for(const bad of [{...req.body,language:'ko'},{...req.body,qualificationId:'bad'},{...req.body,reviewerId:workerId},{...req.body,evidenceReference:'private evidence'},{...req.body,evidenceType:'arbitrary'},{action:'approve',id:languageId,reasonCode:'scope_changed'}]){const r=res();await handler({...req,body:bad},r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const ack={id:languageId,state:'submitted'},row={id:languageId,qualification_id:qualificationId,reviewer_id:workerId,dimension:'hazard-awareness',language:'vi',evidence_ref:'SYNTH-LANG-REF',evidence_type:'language_credential',expires_at:expiresAt,created_at:receivedAt,own_submission:true,state:'pending',current:false},list={siteId:site,definitionVersion:'scenario-language-v1-pilot',canDecide:false,rows:[row]};
  m.rpc.mockResolvedValueOnce({data:ack}).mockResolvedValueOnce({data:{...list,rows:[{...row,certificate:'private evidence'}]}}).mockResolvedValueOnce({data:{...list,rows:[{...row,own_submission:false}]}}).mockResolvedValueOnce({data:{...list,rows:[{...row,current:true}]}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_language_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_id:languageId,p_qualification:qualificationId,p_language:'vi',p_ref:'SYNTH-LANG-REF'}));
  const get={...req,method:'GET',body:undefined};const l=res();await handler(get,l);expect(l.json).toHaveBeenCalledWith({ok:true,result:list});
  for(const status of [503,503,403]){const r=res();await handler(get,r);expect(r.status).toHaveBeenCalledWith(status);}
 });

 it('gates scenario localization and projects only exact source-bound review metadata',async()=>{
  enable();vi.stubEnv('PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','true');
  const locId=id(96),rubricHash='a'.repeat(64),localizedHash='b'.repeat(64),translationHash='c'.repeat(64),dimension='hazard-awareness';
  const localized={task:'Cong viec',zone:'Khu vuc',scenario:'Tinh huong',opportunities:[{code:'FALL_01',prompt:'Nguy co la gi?',choices:[{index:0,text:'Nga cao'},{index:1,text:'Khong nguy co'}]}]};
  const query={resource:'scenario-localizations',site,releaseId,scenarioId:quizId,dimension,sourceHash,rubricHash};
  const req={...admin,query,body:{action:'submit',id:locId,language:'vi',translationId,localized}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','true');
  for(const bad of [{...req.body,language:'ko'},{...req.body,localized:{...localized,correctIndex:0}},{...req.body,localized:{...localized,opportunities:[{...localized.opportunities[0],choices:[{index:1,text:'Nga cao'},{index:0,text:'Khong nguy co'}]}]}},{action:'approve',id:locId,reasonCode:'equivalence_verified'}]){const r=res();await handler({...req,body:bad},r);expect(r.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const ack={id:locId,state:'submitted',localizedHash},row={id:locId,language:'vi',translation_id:translationId,translation_hash:translationHash,localized_hash:localizedHash,created_at:receivedAt,own_submission:true,state:'pending',hold_reason:null,held_at:null},list={scenarioId:quizId,rubricHash,canonicalCurrent:true,assessmentEnabled:false,rows:[row]};
  const detail={id:locId,scenarioId:quizId,sourceHash,rubricHash,language:'vi',translationId,translationHash,localizedHash,localized,state:'pending',ownSubmission:true,reviewEligible:false,holdReason:null,heldAt:null,assessmentEnabled:false,languageEvidenceReference:null,reasonCode:null};
  m.rpc.mockResolvedValueOnce({data:ack}).mockResolvedValueOnce({data:{...list,rows:[{...row,localized,actorId:workerId}]}}).mockResolvedValueOnce({data:{...detail,actorId:workerId}}).mockResolvedValueOnce({data:{...detail,assessmentEnabled:true}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_localization_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_scenario:quizId,p_rubric_hash:rubricHash,p_id:locId,p_localized:localized}));
  const get={...req,method:'GET',body:undefined};const l=res();await handler(get,l);expect(l.json).toHaveBeenCalledWith({ok:true,result:list});
  const read={...get,query:{...query,id:locId}};const d=res();await handler(read,d);expect(d.json).toHaveBeenCalledWith({ok:true,result:detail});
  for(const status of [503,403]){const r=res();await handler(read,r);expect(r.status).toHaveBeenCalledWith(status);}
  const held={...detail,state:'approve',holdReason:'language_revoked',heldAt:receivedAt,languageEvidenceReference:'SYNTH-LANG-REF',reasonCode:'equivalence_verified'};
  m.rpc.mockResolvedValueOnce({data:{...held,actorId:workerId}}).mockResolvedValueOnce({data:{...held,reviewEligible:true}}).mockResolvedValueOnce({data:{...held,holdReason:'private'}}).mockResolvedValueOnce({data:{...list,rows:[{...row,hold_reason:'language_revoked',held_at:receivedAt}]}});
  const h=res();await handler(read,h);expect(h.json).toHaveBeenCalledWith({ok:true,result:held});
  for(const req of [read,read,get]){const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(503);}
 });
 it('gates owner localization reconciliation and returns only scoped held count',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED'])vi.stubEnv(k,'true');
  const req={...admin,query:{resource:'scenario-language-qualifications',site},body:{action:'hold-localization-recheck'}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATION_HOLDS_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATION_HOLDS_ENABLED','true');const bad=res();await handler({...req,body:{...req.body,actorId:workerId}},bad);expect(bad.status).toHaveBeenCalledWith(400);
  expect(m.rpc).not.toHaveBeenCalled();
  const ack={siteId:site,state:'held',heldCount:1};
  m.rpc.mockResolvedValueOnce({data:{...ack,actorId:workerId}}).mockResolvedValueOnce({data:{...ack,siteId:id(99)}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_localization_hold_recheck',{p_tenant:tenant,p_site:site});
  for(const status of [503,403]){const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(status);}
 });
});


describe('scenario localization historical self receipt',()=>{
 it('validates scope, exact action and minimal historical receipt DTO; never echoes localized content',async()=>{
  enable();
  for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED'])vi.stubEnv(k,'true');
  const req={...admin,query:{resource:'scenario-localizations',site,releaseId,scenarioId:quizId,dimension:'hazard-awareness',sourceHash,rubricHash:sourceHash},body:{action:'receipt-approve',id:localizationId,translationHash:sourceHash,localizedHash:sourceHash,reasonCode:'equivalence_verified',languageEvidenceReference:'SYNTH-LANGUAGE-REF'}};
  const result={id:localizationId,action:'approve',verification:'self_exact',state:'received',receivedAt,checkedAt:receivedAt};
  for(const body of [{...req.body,actorId:workerId},{...req.body,translationHash:'bad'},{...req.body,reasonCode:'version_withdrawn'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  m.rpc.mockResolvedValueOnce({data:{...result,localized:'private',actorId:workerId}}).mockResolvedValueOnce({data:{...result,action:'reject'}}).mockResolvedValueOnce({data:{...result,state:'not_confirmed',receivedAt:null}}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_localization_self_receipt',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_scenario:quizId,p_id:localizationId,p_action:'approve',p_localized_hash:sourceHash,p_language_ref:'SYNTH-LANGUAGE-REF'}));
  const mismatch=res();await handler(req,mismatch);expect(mismatch.status).toHaveBeenCalledWith(503);
  const unknown=res();await handler(req,unknown);expect(unknown.json).toHaveBeenCalledWith({ok:true,result:{...result,state:'not_confirmed',receivedAt:null}});
  const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
});


describe('delegated scenario localization receipt audit',()=>{
 it('defaults off, checks exact scope and returns only historical metadata',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED'])vi.stubEnv(k,'true');
  const auditId=id(91),req={...admin,query:{resource:'scenario-localization-receipt-check',site,releaseId},body:{auditId,scenarioId:quizId,localizationId,dimension:'hazard-awareness',action:'approve',sourceHash,rubricHash:sourceHash,translationHash:sourceHash,localizedHash:sourceHash,purpose:'access_revoked'}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATION_RECEIPT_CHECK_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATION_RECEIPT_CHECK_ENABLED','true');const get=res();await handler({...req,method:'GET'},get);expect(get.status).toHaveBeenCalledWith(405);
  for(const body of [{...req.body,actorId:workerId},{...req.body,localized:'private'},{...req.body,localizedHash:'bad'},{...req.body,purpose:'arbitrary'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const receipt={auditId,scenarioId:quizId,localizationId,action:'approve',verification:'metadata_only',state:'received',receivedAt,checkedAt:receivedAt};
  m.rpc.mockResolvedValueOnce({data:{...receipt,actorId:workerId,localized:'private'}}).mockResolvedValueOnce({data:{...receipt,localizationId:id(92)}}).mockResolvedValueOnce({data:{...receipt,state:'not_confirmed',receivedAt:null}}).mockResolvedValueOnce({error:{code:'42501'}}).mockResolvedValueOnce({error:{code:'23505'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:receipt});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_localization_receipt_check',{p_tenant:tenant,p_site:site,p_release:releaseId,p_audit:auditId,p_scenario:quizId,p_localization:localizationId,p_dimension:'hazard-awareness',p_action:'approve',p_source:sourceHash,p_rubric_hash:sourceHash,p_translation_hash:sourceHash,p_localized_hash:sourceHash,p_purpose:'access_revoked'});
  const mismatch=res();await handler(req,mismatch);expect(mismatch.status).toHaveBeenCalledWith(503);
  const unknown=res();await handler(req,unknown);expect(unknown.json).toHaveBeenCalledWith({ok:true,result:{...receipt,state:'not_confirmed',receivedAt:null}});
  for(const status of [403,409]){const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(status);}
 });
});


describe('scenario localization version lineage',()=>{
 it('defaults off, binds selected historical version and strips raw content and identity',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED'])vi.stubEnv(k,'true');
  const dimension='hazard-awareness',priorScenario=id(70),priorLoc=id(71),rubricHash='a'.repeat(64),at=(m:number)=>'2026-12-10T12:'+String(m).padStart(2,'0')+':00.000Z';
  const req={...admin,method:'GET',body:undefined,query:{resource:'scenario-localizations',site,releaseId,scenarioId:quizId,dimension,sourceHash,rubricHash,id:localizationId,view:'lineage'}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATION_LINEAGE_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_LOCALIZATION_LINEAGE_ENABLED','true');
  for(const query of [{...req.query,id:undefined},{...req.query,tenantId:tenant},{...req.query,view:'arbitrary'}]){const bad=res();await handler({...req,query},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const root={scenarioId:priorScenario,localizationId:priorLoc,createdAt:at(0),approvedAt:at(1),withdrawnAt:at(3),holdReason:'language_revoked',heldAt:at(2),previousScenarioId:null,previousLocalizationId:null};
  const next={scenarioId:quizId,localizationId,createdAt:at(4),approvedAt:at(5),withdrawnAt:null,holdReason:null,heldAt:null,previousScenarioId:priorScenario,previousLocalizationId:priorLoc};
  const result={siteId:site,releaseId,scenarioId:quizId,localizationId,dimension,language:'vi',verification:'metadata_only',rows:[root,next]};
  m.rpc.mockResolvedValueOnce({data:{...result,actorId:workerId,rows:[{...root,localized:'private',actorId:workerId},next]}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_localization_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_scenario:quizId,p_id:localizationId,p_op:'lineage',p_localized:null}));
  for(const data of [{...result,siteId:id(99)},{...result,rows:[next]},{...result,rows:[root,{...next,previousLocalizationId:id(99)}]},{...result,rows:[{...root,withdrawnAt:null},next]},{...result,rows:[root,{...next,createdAt:at(2)}]},{...result,rows:[root,root,next]},{...result,rows:[root]},{...result,rows:Array.from({length:201},()=>root)}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  m.rpc.mockResolvedValueOnce({error:{code:'42501'}});const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
});


describe('scenario deployment candidate preflight',()=>{
 it('defaults off, binds scoped material and projects no answers or worker identities',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED'])vi.stubEnv(k,'true');
  const startsAt='2026-12-11T04:00:00.000Z',endsAt='2026-12-11T05:00:00.000Z',dimension='hazard-awareness',rubricHash='a'.repeat(64),cohortHash='b'.repeat(64);
  const req={...admin,query:{resource:'scenario-deployment-candidate',site,releaseId,scenarioId:quizId,dimension,sourceHash,rubricHash},body:{startsAt,endsAt,languages:['ko','vi']}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','true');
  const get=res();await handler({...req,method:'GET'},get);expect(get.status).toHaveBeenCalledWith(405);
  for(const body of [{...req.body,workerIds:[workerId]},{...req.body,assessmentEnabled:true},{...req.body,languages:['ko','ko']},{...req.body,languages:['vi']},{...req.body,languages:['ko','xx']},{...req.body,endsAt:startsAt},{...req.body,startsAt:'invalid'},{...req.body,endsAt:'2026-12-20T05:00:00.000Z'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const ko={language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null},viPin={language:'vi',localizationId,localizedHash:sourceHash,translationId,translationHash:sourceHash};
  const result={siteId:site,releaseId,scenarioId:quizId,dimension,sourceHash,rubricHash,startsAt,endsAt,checkedAt:'2026-12-11T03:00:00.000Z',state:'candidate_only',assessmentEnabled:false,targetCount:1,cohortHash,languages:[ko,viPin]};
  m.rpc.mockResolvedValueOnce({data:{...result,workerIds:[workerId],languages:[ko,{...viPin,localized:'PRIVATE',correctIndex:0}]}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_deployment_candidate',{p_tenant:tenant,p_site:site,p_release:releaseId,p_scenario:quizId,p_dimension:dimension,p_source:sourceHash,p_rubric_hash:rubricHash,p_starts:startsAt,p_ends:endsAt,p_languages:['ko','vi']});
  for(const data of [{...result,assessmentEnabled:true},{...result,siteId:id(99)},{...result,targetCount:0},{...result,cohortHash:'bad'},{...result,checkedAt:endsAt},{...result,languages:[ko]},{...result,languages:[viPin,ko]},{...result,languages:[{...ko,translationId},viPin]},{...result,languages:[ko,{...viPin,localizedHash:'bad'}]}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  for(const [code,status] of [['42501',403],['40001',409]] as const){m.rpc.mockResolvedValueOnce({error:{code}});const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(status);}
 });
});


describe('immutable scenario deployment review API',()=>{
 it('separates historical approval, current eligibility and exact receipt checks',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED'])vi.stubEnv(k,'true');
  const snapshotHash='a'.repeat(64),candidateId=id(95),dimension='hazard-awareness',createdAt='2026-12-11T01:00:00+00:00',checkedAt='2026-12-11T02:00:00+00:00',startsAt='2026-12-11T03:00:00+00:00',endsAt='2026-12-11T04:00:00+00:00';
  const snapshot={siteId:site,releaseId,scenarioId:quizId,dimension,sourceHash,rubricHash:sourceHash,startsAt,endsAt,state:'candidate_only',assessmentEnabled:false,targetCount:1,cohortHash:'b'.repeat(64),languages:[{language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null},{language:'vi',localizationId,localizedHash:sourceHash,translationId,translationHash:sourceHash}]};
  const req={...admin,query:{resource:'scenario-deployment-review',site,releaseId},body:{action:'submit',id:candidateId,snapshot}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','true');
  for(const body of [{...req.body,action:'activate'},{...req.body,snapshot:{...snapshot,assessmentEnabled:true}},{...req.body,snapshot:{...snapshot,workerIds:[workerId]}},{...req.body,snapshot:{...snapshot,checkedAt}},{...req.body,snapshot:{...snapshot,siteId:id(99)}},{...req.body,snapshot:{...snapshot,languages:[snapshot.languages[1]]}},{...req.body,snapshot:{...snapshot,languages:[snapshot.languages[0],{...snapshot.languages[1],correctIndex:0}]}}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const ack={id:candidateId,state:'submitted',snapshotHash,receivedAt:createdAt,assessmentEnabled:false};
  m.rpc.mockResolvedValueOnce({data:{...ack,actorId:workerId}});
  const submitted=res();await handler(req,submitted);expect(submitted.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_deployment_review',{p_tenant:tenant,p_site:site,p_release:releaseId,p_id:candidateId,p_op:'submit',p_snapshot:snapshot,p_hash:null,p_reason:null});
  const list={siteId:site,releaseId,assessmentEnabled:false,verification:'historical_only',rows:[{id:candidateId,scenarioId:quizId,dimension,snapshotHash,createdAt,startsAt,endsAt,targetCount:1,ownSubmission:false,state:'approve'}]};
  const listReq={...req,method:'GET',body:undefined};
  m.rpc.mockResolvedValueOnce({data:{...list,rows:[{...list.rows[0],actorId:workerId,snapshot}]}});
  const listed=res();await handler(listReq,listed);expect(listed.json).toHaveBeenCalledWith({ok:true,result:list});
  for(const data of [{...list,siteId:id(99)},{...list,rows:[list.rows[0],list.rows[0]]},{...list,rows:Array.from({length:201},()=>list.rows[0])}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(listReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  const detailReq={...listReq,query:{...req.query,id:candidateId}};
  const detail={id:candidateId,snapshot,snapshotHash,state:'approve',ownSubmission:false,createdAt,decidedAt:createdAt,eligibility:'recheck_required',checkedAt,holdReason:null,heldAt:null,previousCandidateId:null,assessmentEnabled:false};
  m.rpc.mockResolvedValueOnce({data:{...detail,actorId:workerId}});const read=res();await handler(detailReq,read);expect(read.json).toHaveBeenCalledWith({ok:true,result:detail});
  for(const data of [{...detail,eligibility:'withdrawn'},{...detail,state:'revoke',eligibility:'review_ready'},{...detail,checkedAt:endsAt,eligibility:'review_ready'},{...detail,snapshot:{...snapshot,assessmentEnabled:true}},{...detail,snapshot:{...snapshot,workerIds:[workerId]}},{...detail,decidedAt:null}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(detailReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  const lineageReq={...detailReq,query:{...detailReq.query,view:'lineage'}};
  const oldId=id(96),root={id:oldId,scenarioId:quizId,previousCandidateId:null,createdAt:'2026-12-10T23:00:00.000001+00:00',approvedAt:'2026-12-10T23:00:00.000002+00:00',withdrawnAt:'2026-12-10T23:00:00.000004+00:00',holdReason:'snapshot_recheck_failed',heldAt:'2026-12-10T23:00:00.000003+00:00',state:'revoke'},next={id:candidateId,scenarioId:quizId,previousCandidateId:oldId,createdAt,approvedAt:createdAt,withdrawnAt:null,holdReason:null,heldAt:null,state:'approve'};
  const lineage={siteId:site,releaseId,id:candidateId,dimension,assessmentEnabled:false,verification:'metadata_only',rows:[root,next]};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_LINEAGE_ENABLED','false');const lineageOff=res();await handler(lineageReq,lineageOff);expect(lineageOff.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_LINEAGE_ENABLED','true');
  const unknownView=res();await handler({...lineageReq,query:{...lineageReq.query,view:'unknown'}},unknownView);expect(unknownView.status).toHaveBeenCalledWith(400);
  m.rpc.mockResolvedValueOnce({data:{...lineage,rows:[{...root,actorId:workerId,snapshot},next]}});const lineageRead=res();await handler(lineageReq,lineageRead);expect(lineageRead.json).toHaveBeenCalledWith({ok:true,result:lineage});
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_deployment_review',{p_tenant:tenant,p_site:site,p_release:releaseId,p_id:candidateId,p_op:'lineage',p_snapshot:null,p_hash:null,p_reason:null});
  for(const data of [{...lineage,siteId:id(99)},{...lineage,rows:[root]},{...lineage,rows:[root,{...next,previousCandidateId:null}]},{...lineage,rows:[{...root,heldAt:'2026-12-10T23:00:00.000001+00:00'},next]},{...lineage,rows:[root,root,next]},{...lineage,rows:[{...root,withdrawnAt:null,state:'approve'},next]},{...lineage,rows:Array.from({length:201},()=>root)}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(lineageReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  const replacementDetail={...detail,previousCandidateId:id(96)};m.rpc.mockResolvedValueOnce({data:replacementDetail});const replacementRead=res();await handler(detailReq,replacementRead);expect(replacementRead.json).toHaveBeenCalledWith({ok:true,result:replacementDetail});
  for(const data of [{...detail,previousCandidateId:candidateId},{...detail,previousCandidateId:'invalid'}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(detailReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  const held={...detail,holdReason:'localization_held',heldAt:createdAt};
  m.rpc.mockResolvedValueOnce({data:{...held,actorId:workerId,evidenceId:id(99)}});const heldRead=res();await handler(detailReq,heldRead);expect(heldRead.json).toHaveBeenCalledWith({ok:true,result:held});
  for(const holdReason of ['worker_account_changed','education_release_revoked']){
   const causal={...held,holdReason};
   m.rpc.mockResolvedValueOnce({data:{...causal,evidenceId:workerId,evidenceRevision:2,evidenceAt:createdAt,actorId:workerId}});
   const causalRead=res();await handler(detailReq,causalRead);expect(causalRead.json).toHaveBeenCalledWith({ok:true,result:causal});
   const causalLineage={...lineage,rows:[{...root,holdReason},next]};
   m.rpc.mockResolvedValueOnce({data:{...causalLineage,rows:[{...causalLineage.rows[0],evidenceId:workerId,evidenceRevision:2,actorId:workerId},next]}});
   const causeHistory=res();await handler(lineageReq,causeHistory);expect(causeHistory.json).toHaveBeenCalledWith({ok:true,result:causalLineage});
  }
  for(const data of [{...held,eligibility:'review_ready'},{...held,heldAt:null},{...held,holdReason:'unknown'},{...held,state:'pending',decidedAt:null},{...held,heldAt:endsAt}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(detailReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  const sweepReq={...req,body:{action:'hold-recheck'}};
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_HOLDS_ENABLED','false');const sweepOff=res();await handler(sweepReq,sweepOff);expect(sweepOff.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_HOLDS_ENABLED','true');
  const forgedSweep=res();await handler({...sweepReq,body:{action:'hold-recheck',candidateId}},forgedSweep);expect(forgedSweep.status).toHaveBeenCalledWith(400);
  const sweepResult={siteId:site,releaseId,state:'held',assessmentEnabled:false,heldCount:1};
  m.rpc.mockResolvedValueOnce({data:{...sweepResult,actorId:workerId}});const sweep=res();await handler(sweepReq,sweep);expect(sweep.json).toHaveBeenCalledWith({ok:true,result:sweepResult});
  expect(m.context).toHaveBeenLastCalledWith(sweepReq,['owner']);
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_deployment_review',{p_tenant:tenant,p_site:site,p_release:releaseId,p_id:null,p_op:'hold-recheck',p_snapshot:null,p_hash:null,p_reason:null});
  for(const data of [{...sweepResult,releaseId:id(99)},{...sweepResult,heldCount:201},{...sweepResult,assessmentEnabled:true}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(sweepReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  m.rpc.mockResolvedValueOnce({error:{code:'42501'}});const sweepDenied=res();await handler(sweepReq,sweepDenied);expect(sweepDenied.status).toHaveBeenCalledWith(403);
  const approveReq={...req,body:{action:'approve',id:candidateId,snapshotHash,reasonCode:'deployment_evidence_verified'}};
  m.rpc.mockResolvedValueOnce({data:{...ack,state:'approve'}});const approved=res();await handler(approveReq,approved);expect(approved.json).toHaveBeenCalledWith({ok:true,result:{...ack,state:'approve'}});
  const checkReq={...approveReq,body:{...approveReq.body,action:'receipt-approve'}};
  const confirmed={id:candidateId,action:'approve',verification:'self_exact',state:'received',snapshotHash,receivedAt:createdAt,checkedAt,assessmentEnabled:false};
  m.rpc.mockResolvedValueOnce({data:{...confirmed,actorId:workerId}});const checked=res();await handler(checkReq,checked);expect(checked.json).toHaveBeenCalledWith({ok:true,result:confirmed});
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_deployment_review',expect.objectContaining({p_op:'receipt-approve',p_hash:snapshotHash,p_reason:'deployment_evidence_verified'}));
  m.rpc.mockResolvedValueOnce({data:{...confirmed,state:'not_confirmed',receivedAt:null,snapshotHash:null}});const missing=res();await handler(checkReq,missing);expect(missing.json).toHaveBeenCalledWith({ok:true,result:{...confirmed,state:'not_confirmed',receivedAt:null,snapshotHash:null}});
  for(const data of [{...confirmed,snapshotHash:'0'.repeat(64)},{...confirmed,action:'revoke'},{...confirmed,receivedAt:endsAt},{...confirmed,state:'not_confirmed'}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(checkReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  m.rpc.mockResolvedValueOnce({error:{code:'42501'}});const denied=res();await handler(approveReq,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
});


describe('worker-selected scenario language preview',()=>{
 it('defaults off, verifies self-authenticated exact scope, and cannot activate or submit',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED'])vi.stubEnv(k,'true');
  const candidateId=id(98),query={resource:'scenario-worker-access-candidate',releaseId,workerId,candidateId};
  const req={method:'GET',headers:{},query};
  const disabled=res();await handler(req,disabled);expect(disabled.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED','true');
  const post=res();await handler({...req,method:'POST',body:{action:'activate'}},post);expect(post.status).toHaveBeenCalledWith(405);
  for(const badReq of [{...req,headers:{'x-psi-tenant-id':tenant}},{...req,query:{...query,language:'unknown'}},{...req,query:{...query,tenantId:tenant}},{...req,query:{...query,nationality:'Vietnam'}},{...req,query:{...query,candidateId:'invalid'}},{...req,body:{answers:[0]}}]){const bad=res();await handler(badReq,bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
  const data={state:'selection_only',assessmentEnabled:false,releaseId,candidateId,dimension:'hazard-awareness',languages:['ko','vi'],selectedLanguage:null,checkedAt:'2026-12-11T01:00:00+00:00',startsAt:'2026-12-11T02:00:00+00:00',endsAt:'2026-12-11T03:00:00+00:00'};
  m.rpc.mockResolvedValueOnce({data:{...data,questions:[canonical],workerId,sourceHash,cohortHash:sourceHash,actorId:tenant}});
  const options=res();await handler(req,options);expect(options.json).toHaveBeenCalledWith({ok:true,result:data});
  expect(m.principal).toHaveBeenCalledWith(req);expect(m.context).not.toHaveBeenCalled();
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_access_candidate',{p_release:releaseId,p_worker:workerId,p_candidate:candidateId,p_language:null});
  const selectReq={...req,query:{...query,language:'vi'}};
  m.rpc.mockResolvedValueOnce({data:{...data,selectedLanguage:'vi',correctIndex:0}});
  const selected=res();await handler(selectReq,selected);expect(selected.json).toHaveBeenCalledWith({ok:true,result:{...data,selectedLanguage:'vi'}});
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_access_candidate',{p_release:releaseId,p_worker:workerId,p_candidate:candidateId,p_language:'vi'});
  for(const forged of [{...data,assessmentEnabled:true},{...data,releaseId:id(99)},{...data,candidateId:id(99)},{...data,selectedLanguage:'ko'},{...data,languages:['ko','ko']},{...data,languages:['vi']},{...data,languages:['ko','invalid']},{...data,checkedAt:data.startsAt},{...data,endsAt:data.startsAt},{...data,state:'open'}]){m.rpc.mockResolvedValueOnce({data:forged});const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  m.rpc.mockResolvedValueOnce({data:{state:'unavailable',assessmentEnabled:false,actorId:tenant}});const unavailableResult=res();await handler(selectReq,unavailableResult);expect(unavailableResult.json).toHaveBeenCalledWith({ok:true,result:{state:'unavailable',assessmentEnabled:false}});
  m.rpc.mockResolvedValueOnce({error:{code:'42501'}});const forbidden=res();await handler(req,forbidden);expect(forbidden.status).toHaveBeenCalledWith(403);
 });
});


describe('individual worker preview locator',()=>{
 it('gates owner issuance and self-only resolution; never accepts activation or returns credentials',async()=>{
  enable();for(const k of ['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED'])vi.stubEnv(k,'true');
  const accessId=id(97),candidateId=id(98),issuedAt='2026-12-11T03:00:00.000Z',expiresAt='2026-12-11T03:30:00.000Z';
  const issue={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'scenario-worker-link-admin',site,releaseId,candidateId},body:{action:'issue',id:accessId,workerId,expiresAt}};
  const read={method:'GET',headers:{},query:{resource:'scenario-worker-link',accessId}};
  const off=res();await handler(issue,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_WORKER_LINKS_ENABLED','true');
  for(const req of [{...issue,body:{...issue.body,action:'activate'}},{...issue,body:{...issue.body,userId:id(99)}},{...issue,body:{...issue.body,expiresAt:'tomorrow'}},{...read,headers:{'x-psi-tenant-id':tenant}},{...read,query:{...read.query,workerId}},{...read,query:{...read.query,language:'invalid'}}]){const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(400);}
  const wrongMethod=res();await handler({...read,method:'POST'},wrongMethod);expect(wrongMethod.status).toHaveBeenCalledWith(405);
  expect(m.rpc).not.toHaveBeenCalled();
  const issued={id:accessId,state:'issued',issuedAt,expiresAt,assessmentEnabled:false};
  m.rpc.mockResolvedValueOnce({data:{...issued,userId:id(99),token:'PRIVATE'}});
  const ack=res();await handler(issue,ack);expect(ack.json).toHaveBeenCalledWith({ok:true,result:issued});
  expect(m.context).toHaveBeenLastCalledWith(issue,['owner']);
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_link_admin',{p_tenant:tenant,p_site:site,p_release:releaseId,p_candidate:candidateId,p_worker:workerId,p_id:accessId,p_op:'issue',p_expires:expiresAt});
  const listReq={...issue,method:'GET',body:undefined};
  const page={siteId:site,releaseId,candidateId,checkedAt:issuedAt,startsAt:'2026-12-11T04:00:00.000Z',canIssue:true,rows:[{workerId,name:'Synthetic worker',workerCode:'SYNTH-01',link:{id:accessId,issuedAt,expiresAt}}],nextAfter:null,assessmentEnabled:false};
  m.rpc.mockResolvedValueOnce({data:{...page,rows:[{...page.rows[0],email:'PRIVATE',userId:id(99)}]}});
  const list=res();await handler(listReq,list);expect(list.json).toHaveBeenCalledWith({ok:true,result:page});expect(m.context).toHaveBeenLastCalledWith(listReq,['owner']);
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_link_admin',{p_tenant:tenant,p_site:site,p_release:releaseId,p_candidate:candidateId,p_worker:null,p_id:null,p_op:'list',p_expires:null});
  for(const data of [{...page,siteId:id(99)},{...page,rows:[page.rows[0],page.rows[0]]},{...page,nextAfter:workerId},{...page,rows:[{...page.rows[0],link:{...page.rows[0].link,expiresAt:issuedAt}}]}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(listReq,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  const issueReceipt={id:accessId,action:'issue',state:'received',receivedAt:issuedAt,checkedAt:expiresAt,verification:'self_exact',assessmentEnabled:false};
  const receiptReq={...issue,body:{...issue.body,action:'receipt-issue'}};
  m.rpc.mockResolvedValueOnce({data:{...issueReceipt,workerId,userId:id(99)}});
  const historic=res();await handler(receiptReq,historic);expect(historic.json).toHaveBeenCalledWith({ok:true,result:issueReceipt});
  m.rpc.mockResolvedValueOnce({data:{...issueReceipt,action:'revoke'}});const wrongReceipt=res();await handler(receiptReq,wrongReceipt);expect(wrongReceipt.status).toHaveBeenCalledWith(503);
  m.rpc.mockResolvedValueOnce({data:{...issueReceipt,state:'not_confirmed',receivedAt:null}});const missing=res();await handler(receiptReq,missing);expect(missing.json).toHaveBeenCalledWith({ok:true,result:{...issueReceipt,state:'not_confirmed',receivedAt:null}});
  const result={state:'selection_only',assessmentEnabled:false,accessId,workerId,releaseId,candidateId,dimension:'hazard-awareness',languages:['ko','vi'],selectedLanguage:null,checkedAt:issuedAt,startsAt:'2026-12-11T04:00:00.000Z',endsAt:'2026-12-11T05:00:00.000Z',expiresAt};
  m.rpc.mockResolvedValueOnce({data:{...result,userId:id(99),questions:[canonical],snapshotHash:sourceHash}});
  const own=res();await handler(read,own);expect(own.json).toHaveBeenCalledWith({ok:true,result});expect(own.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
  expect(m.principal).toHaveBeenLastCalledWith(read);expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_link_read',{p_id:accessId,p_language:null});
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED','true');
  m.rpc.mockResolvedValueOnce({data:result});const capability=res();await handler(read,capability);expect(capability.json).toHaveBeenCalledWith({ok:true,result:{...result,languageSelectionEnabled:true}});
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED','false');
  m.rpc.mockResolvedValueOnce({data:{...result,languageSelectionEnabled:true}});const noCapability=res();await handler(read,noCapability);expect(noCapability.json).toHaveBeenCalledWith({ok:true,result});
  const selected={...read,query:{...read.query,language:'vi'}};
  m.rpc.mockResolvedValueOnce({data:{...result,selectedLanguage:'vi'}});const chosen=res();await handler(selected,chosen);expect(chosen.json).toHaveBeenCalledWith({ok:true,result:{...result,selectedLanguage:'vi'}});
  for(const data of [{...result,accessId:id(99)},{...result,assessmentEnabled:true},{...result,workerId:'invalid'},{...result,selectedLanguage:'ko'},{...result,expiresAt:result.checkedAt},{...result,expiresAt:result.endsAt},{...result,languages:['ko','ko']}]){m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(read,bad);expect(bad.status).toHaveBeenCalledWith(503);}
  m.rpc.mockResolvedValueOnce({error:{code:'42501'}});const denied=res();await handler(read,denied);expect(denied.status).toHaveBeenCalledWith(403);
  m.rpc.mockResolvedValueOnce({data:{state:'unavailable',assessmentEnabled:false,userId:id(99)}});const closed=res();await handler(read,closed);expect(closed.json).toHaveBeenCalledWith({ok:true,result:{state:'unavailable',assessmentEnabled:false}});
  const revoked={id:accessId,state:'revoked',revokedAt:issuedAt,assessmentEnabled:false};
  m.rpc.mockResolvedValueOnce({data:revoked});const withdrawn=res();await handler({...issue,body:{action:'revoke',id:accessId,workerId}},withdrawn);expect(withdrawn.json).toHaveBeenCalledWith({ok:true,result:revoked});
 });
});


describe('worker language selection and historical receipt API',()=>{
 const flag='PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED';
 const dependencies=['PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED','PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED','PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED','PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_DEPLOYMENT_REVIEW_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_ACCESS_CANDIDATE_ENABLED','PSI_ENTERPRISE_SCENARIO_WORKER_LINKS_ENABLED'];
 const accessId=id(97),language='vi',recordedAt='2026-12-11T03:00:00.000Z',checkedAt='2026-12-11T03:30:00.000Z';
 const select={method:'POST',headers:{},query:{resource:'scenario-worker-language-selection'},body:{action:'select',accessId,requestId,language}};
 const receiptReq={...select,body:{...select.body,action:'receipt'}};
 const ack={state:'recorded',accessId,requestId,language,recordedAt,assessmentEnabled:false};
 const historical={...ack,state:'received',checkedAt,verification:'self_exact_historical'};
 const setup=()=>{enable();for(const k of dependencies)vi.stubEnv(k,'true');vi.stubEnv(flag,'true');};
 it('fails closed by default and under any missing prerequisite; rejects scope injection and implicit writes',async()=>{
  setup();vi.stubEnv(flag,'false');const off=res();await handler(select,off);expect(off.status).toHaveBeenCalledWith(503);
  vi.stubEnv(flag,'true');
  for(const k of dependencies){vi.stubEnv(k,'false');const bad=res();await handler(select,bad);expect(bad.status).toHaveBeenCalledWith(503);vi.stubEnv(k,'true');}
  for(const req of [{...select,method:'GET'},{...receiptReq,method:'GET'}]){const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(405);expect(bad.setHeader).toHaveBeenCalledWith('Allow','POST');}
  for(const req of [{...select,query:{...select.query,accessId}},{...select,headers:{'x-psi-tenant-id':tenant}},{...select,body:{...select.body,workerId}},{...select,body:{...select.body,releaseId}},{...select,body:{...select.body,recordedAt}},{...select,body:{...select.body,score:100}},{...select,body:{...select.body,action:'activate'}},{...select,body:{...select.body,language:'xx'}},{...select,body:{...select.body,requestId:null}},{...select,body:{...select.body,accessId:[accessId]}},{...select,body:{...select.body,language:undefined}},{...select,body:'{malformed'}]){
   const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(400);
  }
  expect(m.rpc).not.toHaveBeenCalled();expect(m.principal).not.toHaveBeenCalled();expect(m.context).not.toHaveBeenCalled();
 });
 it('authenticates self only and projects exact minimal selection or historical receipt',async()=>{
  setup();
  m.rpc.mockResolvedValueOnce({data:{...ack,tenantId:tenant,userId:id(99),token:'PRIVATE',questions:[canonical],score:100}});
  const saved=res();await handler(select,saved);expect(saved.json).toHaveBeenCalledWith({ok:true,result:ack});expect(saved.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
  expect(m.principal).toHaveBeenLastCalledWith(select);expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_language_select',{p_access:accessId,p_request:requestId,p_language:language});
  m.rpc.mockResolvedValueOnce({data:{...historical,workerId,sourceHash}});
  const old=res();await handler(receiptReq,old);expect(old.json).toHaveBeenCalledWith({ok:true,result:historical});
  expect(m.rpc).toHaveBeenLastCalledWith('psi_enterprise_scenario_worker_language_receipt',{p_access:accessId,p_request:requestId,p_language:language});
  m.rpc.mockResolvedValueOnce({data:{...historical,state:'not_confirmed',recordedAt:null}});const missing=res();await handler(receiptReq,missing);expect(missing.json).toHaveBeenCalledWith({ok:true,result:{...historical,state:'not_confirmed',recordedAt:null}});
  m.rpc.mockResolvedValueOnce({data:{state:'unavailable',assessmentEnabled:false,workerId}});const closed=res();await handler(select,closed);expect(closed.json).toHaveBeenCalledWith({ok:true,result:{state:'unavailable',assessmentEnabled:false}});
  expect(m.context).not.toHaveBeenCalled();
 });
 it('rejects mismatched acknowledgments and maps database errors without leaking personal details',async()=>{
  setup();
  for(const data of [{...ack,accessId:id(99)},{...ack,requestId:id(99)},{...ack,language:'ko'},{...ack,assessmentEnabled:true},{...ack,recordedAt:'invalid'},{...ack,recordedAt:'2099-01-01T00:00:00Z'},historical]){
   m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(select,bad);expect(bad.status).toHaveBeenCalledWith(503);
  }
  for(const data of [{...historical,verification:'current_access'},{...historical,recordedAt:checkedAt,checkedAt:recordedAt},{...historical,state:'not_confirmed'},{...historical,state:'received',recordedAt:null},{...historical,requestId:id(99)},{...historical,assessmentEnabled:true},{...historical,checkedAt:'2099-01-01T00:00:00Z'}]){
   m.rpc.mockResolvedValueOnce({data});const bad=res();await handler(receiptReq,bad);expect(bad.status).toHaveBeenCalledWith(503);
  }
  for(const [code,status] of [['42501',403],['40001',409],['22023',400],['55000',503],['42883',503]] as const){
   m.rpc.mockResolvedValueOnce({error:{code,message:'PRIVATE SQL details'}});const bad=res();await handler(select,bad);expect(bad.status).toHaveBeenCalledWith(status);expect(JSON.stringify(bad.json.mock.calls)).not.toContain('PRIVATE SQL details');
  }
 });
});

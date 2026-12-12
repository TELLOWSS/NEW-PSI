import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({auth:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:mocks.auth}));
import handler,{assessmentPrerequisites} from '../lib/server/tenantAssessmentPilot';
import {TenantAccessError} from '../lib/server/tenantAuth';
const id=(n:number)=>'e9830000-0000-4000-8000-'+String(n).padStart(12,'0');
const pin={candidateId:id(1),languageReceiptId:id(2),snapshotHash:'a'.repeat(64),sourceHash:'b'.repeat(64),rubricHash:'c'.repeat(64),language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null};
const p={action:'write',grantId:id(3),requestId:id(4),pin,decisions:[{code:'HAZARD_1',state:'declined'}]};
const at=(n:number)=>new Date(Date.now()+n).toISOString();
const ack=()=>({state:'recorded',grantId:p.grantId,requestId:p.requestId,responseHash:'d'.repeat(64),recordedAt:at(-1000),assessmentEnabled:false});
const receipt=()=>({...ack(),state:'received',checkedAt:at(0),verification:'self_exact_historical'});
const proof=()=>({state:'design_only',assessmentEnabled:false,grantId:p.grantId,pin,opportunities:[{code:'HAZARD_1',choiceCount:2}],checkedAt:at(-1000),startsAt:at(-10000),endsAt:at(300000)});
const req=(body:any=p)=>({method:'POST',body,query:{resource:'scenario-assessment-pilot'},headers:{authorization:'Bearer test'}});
const res=()=>({code:0,body:null as any,setHeader:vi.fn(),status(code:number){this.code=code;return this;},json(v:any){this.body=v;return this;}});
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_HTTP_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_WRITES_ENABLED','true');for(const k of assessmentPrerequisites)vi.stubEnv(k,'true');mocks.auth.mockResolvedValue({userId:id(9),client:{rpc:mocks.rpc}});});
afterEach(()=>vi.unstubAllEnvs());
describe('assessment HTTP pilot boundary',()=>{
 it('fails closed in production, without flag, and with any missing prerequisite',async()=>{
  for(const [k,v] of [['VERCEL_ENV','production'],['PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_HTTP_ENABLED','false'],...assessmentPrerequisites.map(k=>[k,'false'])]){
   const old=process.env[k];vi.stubEnv(k,v);const r=res();await handler(req(),r);expect(r.code).toBe(503);vi.stubEnv(k,old);
  }
  expect(mocks.auth).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('write/proof shutdown retains independently permitted receipt',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_WRITES_ENABLED','false');
  for(const b of [p,{action:'proof',grantId:p.grantId}]){const r=res();await handler(req(b),r);expect(r.code).toBe(503);}
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValue({data:receipt(),error:null});const r=res();await handler(req({...p,action:'receipt'}),r);expect(r.code).toBe(200);expect(r.body.result.state).toBe('received');
 });
 it('rejects methods, query/tenant scope, surplus fields and malformed requests before auth',async()=>{
  for(const q of [{...req(),method:'GET'},{...req(),query:{resource:'scenario-assessment-pilot',grantId:p.grantId}},{...req(),headers:{'x-psi-tenant-id':id(8)}},req({...p,userId:id(9)}),req({...p,decisions:[{code:'HAZARD_1',state:'unanswered'}]}),req({...p,action:'proof'}),req('x'.repeat(24001))]){const r=res();await handler(q,r);expect([400,405]).toContain(r.code);}
  expect(mocks.auth).not.toHaveBeenCalled();
 });
 it('uses verified personal client, exact RPC arguments and no-store response',async()=>{
  const data=ack();mocks.rpc.mockResolvedValue({data,error:null});const r=res();await handler(req(),r);
  expect(r.code).toBe(200);expect(r.body.result).toEqual(data);expect(r.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
  expect(mocks.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_assessment_pilot',{p_grant:p.grantId,p_action:'write',p_request:p.requestId,p_pin:pin,p_decisions:p.decisions});
 });
 it('accepts only safe exact proof and exact positive/negative receipt shapes',async()=>{
  for(const [body,data] of [[{action:'proof',grantId:p.grantId},proof()],[{...p,action:'receipt'},receipt()],[{...p,action:'receipt'},{state:'not_confirmed',grantId:p.grantId,requestId:p.requestId,recordedAt:null,checkedAt:at(0),verification:'self_exact_historical',assessmentEnabled:false}]]){
   mocks.rpc.mockResolvedValue({data,error:null});const r=res();await handler(req(body),r);expect(r.code).toBe(200);expect(r.body.result).toEqual(data);
  }
  for(const [body,data] of [[{action:'proof',grantId:p.grantId},{...proof(),opportunities:[{code:'HAZARD_1',choiceCount:2,correctIndex:0}]}],[p,{...ack(),score:100}],[{...p,action:'receipt'},{...receipt(),requestId:id(8)}],[{...p,action:'receipt'},{...receipt(),checkedAt:at(-61000)}]]){
   mocks.rpc.mockResolvedValue({data,error:null});const r=res();await handler(req(body),r);expect(r.code).toBe(503);expect(JSON.stringify(r.body)).not.toContain('correctIndex');
  }
 });
 it('returns only exact approved material and refuses answer keys or write shutdown',async()=>{
  const body={action:'material',grantId:p.grantId},data={...proof(),material:{task:'형틀 작업',zone:'슬래브',scenario:'합성 시험 상황',opportunities:[{code:'HAZARD_1',prompt:'어떤 위험이 있습니까?',choices:['첫 번째','두 번째']}]}};
  mocks.rpc.mockResolvedValue({data,error:null});const r=res();await handler(req(body),r);expect(r.code).toBe(200);expect(r.body.result).toEqual(data);
  expect(mocks.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_assessment_pilot',{p_grant:p.grantId,p_action:'material',p_request:null,p_pin:null,p_decisions:null});
  mocks.rpc.mockResolvedValue({data:{...data,material:{...data.material,opportunities:[{...data.material.opportunities[0],correctIndex:0}]}},error:null});
  const bad=res();await handler(req(body),bad);expect(bad.code).toBe(503);expect(JSON.stringify(bad.body)).not.toContain('correctIndex');
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_WRITES_ENABLED','false');const stopped=res();await handler(req(body),stopped);expect(stopped.code).toBe(503);
 });
 it('discovers only exact self locator metadata and retains receipt-only after HTTP write shutdown',async()=>{
  const accessId=id(8),body={action:'discover',accessId},data={state:'available',assessmentEnabled:false,accessId,grantId:p.grantId,candidateId:pin.candidateId,language:'ko',checkedAt:at(0),receiptUntil:at(60000),canWrite:true};
  mocks.rpc.mockResolvedValue({data,error:null});const r=res();await handler(req(body),r);expect(r.code).toBe(200);expect(r.body.result).toEqual(data);
  expect(mocks.rpc).toHaveBeenCalledWith('psi_enterprise_scenario_assessment_discover',{p_access:accessId});
  vi.stubEnv('PSI_ENTERPRISE_SCENARIO_ASSESSMENT_PILOT_WRITES_ENABLED','false');const stopped=res();await handler(req(body),stopped);expect(stopped.body.result.canWrite).toBe(false);
  for(const bad of [{...body,userId:id(9)},{...body,grantId:p.grantId},{...body,accessId:'invalid'}]){const r=res();await handler(req(bad),r);expect(r.code).toBe(400);}
  for(const bad of [{...data,accessId:id(9)},{...data,workerId:id(9)},{...data,receiptUntil:at(-1000)}]){mocks.rpc.mockResolvedValue({data:bad,error:null});const r=res();await handler(req(body),r);expect(r.code).toBe(503);}
 });
 it('sanitizes authentication, authorization, conflict and database errors',async()=>{
  mocks.auth.mockRejectedValueOnce(new TenantAccessError(401,'SESSION_INVALID','Login'));const r=res();await handler(req(),r);expect(r.code).toBe(401);expect(mocks.rpc).not.toHaveBeenCalled();
  for(const [code,status] of [['42501',403],['22023',400],['40001',409],['PGRST202',503]] as const){
   mocks.rpc.mockResolvedValue({data:null,error:{code,message:'secret raw data'}});const r=res();await handler(req(),r);expect(r.code).toBe(status);expect(JSON.stringify(r.body)).not.toContain('secret');
  }
 });
});

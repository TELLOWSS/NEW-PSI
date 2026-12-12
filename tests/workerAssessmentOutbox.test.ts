import {describe,expect,it} from 'vitest';
import {parseAssessmentPending,prepareAssessmentWrite,assessmentBody,parseAssessmentAck,parseAssessmentReceipt,type AssessmentPending,type AssessmentProof} from '../utils/workerAssessmentOutbox';
import {safetyScopeKey,sealSafetyRequest,openSafetyRequest,type SafetyOutboxScope} from '../utils/enterpriseSafetyOutbox';
const id=(n:number)=>'e9820000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.parse('2026-12-12T00:00:00Z'),at=(n:number)=>new Date(now+n).toISOString();
const pin={candidateId:id(2),languageReceiptId:id(3),snapshotHash:'a'.repeat(64),sourceHash:'b'.repeat(64),rubricHash:'c'.repeat(64),language:'vi',localizationId:id(4),localizedHash:'d'.repeat(64),translationId:id(5),translationHash:'e'.repeat(64)};
const p:AssessmentPending={grantId:id(6),requestId:id(7),pin,decisions:[{code:'HAZARD_2',state:'declined'},{code:'HAZARD_1',state:'selected',index:1}]};
const proof:AssessmentProof={state:'design_only',assessmentEnabled:false,grantId:p.grantId,pin,opportunities:[{code:'HAZARD_1',choiceCount:2},{code:'HAZARD_2',choiceCount:3}],checkedAt:at(-1000),startsAt:at(-10000),endsAt:at(10000)};
const ack={state:'recorded',grantId:p.grantId,requestId:p.requestId,responseHash:'f'.repeat(64),recordedAt:at(-500),assessmentEnabled:false} as const;
const receipt={...ack,state:'received',checkedAt:at(0),verification:'self_exact_historical'} as const;
describe('private worker assessment outbox contract',()=>{
 it('normalizes complete explicit decisions to approved order, no score or identity in body',()=>{
  const q=prepareAssessmentWrite(p,proof,pin.candidateId,now)!;
  expect(q.decisions).toEqual([...p.decisions].reverse());
  expect(assessmentBody(q,'receipt')).toEqual({action:'receipt',...q});
  expect(assessmentBody(q,'write')).toEqual({action:'write',...q});
  for(const bad of [{...p,workerId:id(99)},{...p,pin:{...pin,language:'ko'}},{...p,pin:{...pin,extra:true}},{...p,decisions:[p.decisions[0],p.decisions[0]]},{...p,decisions:[{code:'HAZARD_1',state:'unanswered'}]},{...p,decisions:[{code:'HAZARD_1',state:'declined',index:1}]}])expect(parseAssessmentPending(bad,pin.candidateId)).toBeNull();
  for(const bad of [{...p,decisions:[p.decisions[0]]},{...p,decisions:[p.decisions[0],{code:'HAZARD_1',state:'selected',index:2}]},{...p,grantId:id(9)},{...p,pin:{...pin,rubricHash:'0'.repeat(64)}}])expect(prepareAssessmentWrite(bad,proof,pin.candidateId,now)).toBeNull();
 });
 it('refuses stale or wrong proof for write but retains exact pending for historical receipt',()=>{
  for(const bad of [{...proof,checkedAt:at(-60000)},{...proof,checkedAt:at(6000)},{...proof,endsAt:at(0)},{...proof,startsAt:at(1)},{...proof,assessmentEnabled:true},{...proof,opportunities:[{...proof.opportunities[0],correctIndex:1},proof.opportunities[1]]}])expect(prepareAssessmentWrite(p,bad,pin.candidateId,now)).toBeNull();
  expect(prepareAssessmentWrite(p,proof,pin.candidateId,now+10000)).toBeNull();
  expect(parseAssessmentPending(p,pin.candidateId)).toEqual(p);
  expect(assessmentBody(p,'receipt')).toEqual({action:'receipt',...p});
 });
 it('requires exact fresh positive receipt, matching write ACK if present',()=>{
  expect(parseAssessmentAck(ack,p,now)).toEqual(ack);expect(parseAssessmentReceipt(receipt,p,ack,now)).toEqual(receipt);
  expect(parseAssessmentReceipt(receipt,p,undefined,now)).toEqual(receipt);
  for(const bad of [ack,{...receipt,state:'not_confirmed',recordedAt:null},{...receipt,grantId:id(8)},{...receipt,requestId:id(8)},{...receipt,checkedAt:at(-60000)},{...receipt,checkedAt:at(5001)},{...receipt,recordedAt:at(1)},{...receipt,verification:'current_access'},{...receipt,score:100},{...receipt,responseHash:'0'.repeat(64)},{...receipt,recordedAt:at(-499)}])expect(parseAssessmentReceipt(bad,p,ack,now)).toBeNull();
 });
 it('domain separates candidate and user, authenticates encrypted exact decisions',async()=>{
  const scope:SafetyOutboxScope={kind:'worker-assessment-response',role:'worker',userId:id(1),candidateId:pin.candidateId};
  const k=await safetyScopeKey(scope),other=await safetyScopeKey({...scope,userId:id(8)});
  expect(k).not.toBe(other);expect(k).not.toBe(await safetyScopeKey({...scope,candidateId:id(8)}));
  expect(k).not.toBe(await safetyScopeKey({kind:'worker-language-selection',role:'worker',userId:id(1),accessId:pin.candidateId}));
  for(const bad of [{...scope,accessId:id(2)},{...scope,releaseId:id(2)},{...scope,role:'hq' as const},{...scope,candidateId:undefined}])await expect(safetyScopeKey(bad)).rejects.toThrow();
  const e=await sealSafetyRequest(k,p,'synthetic-recovery-password');
  expect(JSON.stringify(e)).not.toContain(p.requestId);expect(JSON.stringify(e)).not.toContain('HAZARD_1');
  expect(await openSafetyRequest(k,e,'synthetic-recovery-password')).toEqual(p);
  await expect(openSafetyRequest(other,e,'synthetic-recovery-password')).rejects.toThrow();
 },15000);
});

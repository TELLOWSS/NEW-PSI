import {describe,it,expect} from 'vitest';
import {workerCandidateLink,parseWorkerCandidate,workerCandidateCopy,workerAccessLink,workerAccessUrl,parseWorkerLinkCandidate} from '../utils/workerScenarioCandidate';
import {workerUiLanguages} from '../utils/workerEducationUi';
const release='e9930000-0000-4000-8000-000000000003',candidate='e9930000-0000-4000-8000-000000000004',now=Date.parse('2026-12-11T03:00:00Z');
const d={state:'selection_only',assessmentEnabled:false,releaseId:release,candidateId:candidate,dimension:'hazard-awareness',languages:['ko','vi'],selectedLanguage:null,checkedAt:new Date(now).toISOString(),startsAt:new Date(now+3600000).toISOString(),endsAt:new Date(now+7200000).toISOString()};
describe('worker scenario candidate UI',()=>{
 it('accepts one explicit candidate locator without inferring language',()=>{
  expect(workerCandidateLink('?candidateId='+candidate)).toBe(candidate);
  expect(workerCandidateLink('?candidateId='+candidate+'&candidateId='+candidate)).toBeNull();
  expect(workerCandidateLink('?language=vi')).toBeNull();
  expect(workerCandidateLink('?candidateId=invalid')).toBeNull();
 });
 it('validates scope, freshness and exact explicit selection and projects only metadata',()=>{
  expect(parseWorkerCandidate({...d,workerId:'PRIVATE',questions:[1]},release,candidate,null,now)).toEqual(d);
  expect(parseWorkerCandidate({...d,selectedLanguage:'vi'},release,candidate,'vi',now)?.selectedLanguage).toBe('vi');
  for(const bad of [{...d,assessmentEnabled:true},{...d,selectedLanguage:'ko'},{...d,languages:['ko','ko']},{...d,languages:['vi']},{...d,candidateId:release},{...d,checkedAt:new Date(now-60000).toISOString()},{...d,checkedAt:new Date(now+6000).toISOString()},{...d,startsAt:d.checkedAt},{...d,state:'open'}])expect(parseWorkerCandidate(bad,release,candidate,null,now)).toBeNull();
  expect(parseWorkerCandidate(d,release,candidate,'vi',now)).toBeNull();
  expect(parseWorkerCandidate(d,release,candidate,null,now+60000)).toBeNull();
 });
 it('has copy and native language labels for all twelve supported languages',()=>{
  expect(workerUiLanguages).toHaveLength(12);
  for(const l of workerUiLanguages){expect(l.label).toBeTruthy();expect(Object.values(workerCandidateCopy(l.code)).every(Boolean)).toBe(true);}
  expect(new Set(workerUiLanguages.map(l=>workerCandidateCopy(l.code).title)).size).toBe(12);
 });
});

describe('QR-only locator',()=>{
 const accessId='e9930000-0000-4000-8000-000000000097',workerId='e9930000-0000-4000-8000-000000000006';
 const link={...d,accessId,workerId,expiresAt:new Date(now+1800000).toISOString()};
 it('encodes only the opaque locator at the same origin',()=>{
  expect(workerAccessUrl('https://psi.example.test',accessId)).toBe('https://psi.example.test/saas/education?accessId='+accessId);
  expect(workerAccessUrl('https://psi.example.test/path',accessId)).toBeNull();
  expect(workerAccessUrl('javascript:alert(1)',accessId)).toBeNull();
  expect(workerAccessLink('?accessId='+accessId)).toBe(accessId);
  for(const extra of ['&accessId='+accessId,'&workerId='+workerId,'&releaseId='+release,'&candidateId='+candidate,'&language=vi','&token=secret'])expect(workerAccessLink('?accessId='+accessId+extra)).toBeNull();
 });
 it('rejects expiry and scope changes even after initial successful selection',()=>{
  const p=parseWorkerLinkCandidate({...link,questions:['PRIVATE']},accessId,null,now);expect(p).toEqual(link);
  expect(parseWorkerLinkCandidate({...link,selectedLanguage:'vi'},accessId,'vi',now,p)).toMatchObject({selectedLanguage:'vi'});
  for(const v of [{...link,workerId:release},{...link,candidateId:release},{...link,releaseId:candidate},{...link,expiresAt:new Date(now+1200000).toISOString()},{...link,languages:['ko']}])expect(parseWorkerLinkCandidate(v,accessId,null,now,p)).toBeNull();
  expect(parseWorkerLinkCandidate({...link,expiresAt:link.checkedAt},accessId,null,now)).toBeNull();
  expect(parseWorkerLinkCandidate({...link,expiresAt:link.endsAt},accessId,null,now)).toBeNull();
  expect(parseWorkerLinkCandidate(link,release,null,now)).toBeNull();
 });
});

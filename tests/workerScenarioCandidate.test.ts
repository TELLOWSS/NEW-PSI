import {describe,it,expect} from 'vitest';
import {workerCandidateLink,parseWorkerCandidate,workerCandidateCopy} from '../utils/workerScenarioCandidate';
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

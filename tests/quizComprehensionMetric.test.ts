import {describe,it,expect} from 'vitest';
import {parseQuizMetric,metricReasons} from '../utils/quizComprehensionMetric';
const id=(n:number)=>'e9950000-0000-4000-8000-'+String(n).padStart(12,'0');
const site=id(1),release=id(2),base={siteId:site,releaseId:release,definitionVersion:'comprehension-v1-pilot',asOf:'2026-12-10T12:00:00Z',closedAt:'2026-12-09T12:00:00Z'};
const valid={...base,state:'available',quizId:id(3),sourceHash:'a'.repeat(64),targetCount:15,responseCount:10,missingCount:5,correctCount:12,questionCount:20,comprehensionPercent:60,coveragePercent:66.7};
describe('HQ aggregate-only comprehension projection',()=>{
 it('separates comprehension, coverage and missingness and strips private fields',()=>{
  expect(parseQuizMetric({...valid,answers:[0],workerId:id(4),score:100},site,release)).toEqual(valid);
 });
 it('does not disclose counts or score in any N/A state',()=>{
  for(const state of Object.keys(metricReasons))expect(parseQuizMetric({...valid,state},site,release)).toEqual({...base,state});
 });
 it('rejects mismatched scope, dates, arithmetic, unsafe small cohort and unexpected state',()=>{
  for(const bad of [{...valid,siteId:id(4)},{...valid,releaseId:id(4)},{...valid,definitionVersion:'unknown'},{...valid,closedAt:'2027-01-01T12:00:00Z'},{...valid,asOf:'invalid'},{...valid,comprehensionPercent:61},{...valid,coveragePercent:66},{...valid,targetCount:11,missingCount:1,coveragePercent:90.9},{...valid,correctCount:4,comprehensionPercent:20},{...valid,targetCount:201,missingCount:191,coveragePercent:5},{...valid,state:'constructor'}])expect(()=>parseQuizMetric(bad,site,release)).toThrow();
 });
});

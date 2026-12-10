import {describe,it,expect} from 'vitest';
import {measurementReadiness,PSI_EVIDENCE_GATES} from '../utils/psiMeasurementReadiness';
describe('PSI six evidence gates',()=>{
 it('always returns all six distinct indicators without inferred score',()=>{
  expect(new Set(PSI_EVIDENCE_GATES.map(g=>g.id)).size).toBe(6);
  for(const state of [null,'review_candidate','no_candidate'] as const){
   const rows=measurementReadiness(state);
   expect(rows).toHaveLength(6);
   expect(rows.every(r=>r.score===null&&r.evidence&&r.denominator&&r.warning)).toBe(true);
   expect(rows.filter(r=>r.status==='evidence_required')).toHaveLength(5);
  }
 });
 it('never treats a review candidate as a valid score or personal evidence',()=>{
  const candidate=measurementReadiness('review_candidate'),none=measurementReadiness('no_candidate'),unknown=measurementReadiness(null);
  expect(candidate[1].display).toBe('승인 평가 검토 대상 있음');
  expect(none[1].display).toBe('현재 확인된 검토 대상 없음');
  expect(unknown[1].display).toBe('서버 검토 상태 미확인');
  expect(candidate.filter((_,i)=>i!==1)).toEqual(unknown.filter((_,i)=>i!==1));
 });
});

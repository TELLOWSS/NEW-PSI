import {describe,it,expect} from 'vitest';
import {CONSTRUCTION_VISUAL_POLICY,constructionVisualInstructions} from './psiConstructionVisualPolicy';
describe('construction visual policy',()=>{
 it('has unique method IDs',()=>expect(new Set(CONSTRUCTION_VISUAL_POLICY.map(x=>x.id)).size).toBe(CONSTRUCTION_VISUAL_POLICY.length));
 it.each([['갱폼 인상','gang-form'],['유로폼 설치','euro-form'],['알폼 해체','al-form'],['시스템동바리','system-shoring'],['시스템비계','system-scaffold'],['파이프서포트','pipe-support'],['강관비계','tube-scaffold'],['철근 배근','rebar'],['펌프카','pump'],['호퍼 타설','hopper'],['타워크레인','tower-crane'],['이동식크레인','mobile-crane'],['외부 견출','rope-work']])('matches %s', (input,id)=>{
 const matches=CONSTRUCTION_VISUAL_POLICY.filter(p=>p.terms.test(input));
 expect(matches.map(p=>p.id)).toEqual([id]);
 expect(constructionVisualInstructions(input)).toContain(matches[0].description);
 });
 it('retains both methods when explicitly mentioned',()=>{const text=constructionVisualInstructions('갱폼 인상 및 타워크레인');for(const id of ['gang-form','tower-crane'])expect(text).toContain(CONSTRUCTION_VISUAL_POLICY.find(p=>p.id===id)!.description);});
});

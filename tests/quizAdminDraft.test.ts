import {describe,it,expect} from 'vitest';
import {validQuizDraft,draftMatchesContext,draftFingerprint,type QuizDraft} from '../utils/quizAdminDraft';
const id=(n:number)=>'e9940000-0000-4000-8000-'+String(n).padStart(12,'0');
const draft:QuizDraft={requestId:id(1),site:id(2),releaseId:id(3),sourceHash:'a'.repeat(64),mode:'canonical',quizId:null,language:'ko',translationId:null,translationHash:null,savedAt:'2026-12-10T18:55:00Z',questions:[{prompt:'',choices:['',''],correctIndex:0,sourceReference:''}]};
describe('quiz authoring draft checkpoint',()=>{
 it('accepts incomplete bounded canonical draft but rejects unsafe shape',()=>{
  expect(validQuizDraft(draft)).toBe(true);
  for(const v of [{...draft,score:0},{...draft,sourceHash:'bad'},{...draft,questions:[{...draft.questions[0],correctIndex:2}]},{...draft,questions:[{...draft.questions[0],prompt:'x'.repeat(501)}]}])expect(validQuizDraft(v)).toBe(false);
 });
 it('requires exact source/site/release and localized canonical/translation version',()=>{
  expect(draftMatchesContext(draft,draft)).toBe(true);
  expect(draftMatchesContext(draft,{...draft,sourceHash:'b'.repeat(64)})).toBe(false);
  expect(draftMatchesContext(draft,{...draft,site:id(9)})).toBe(false);
  expect(draftMatchesContext(draft,{...draft,releaseId:id(9)})).toBe(false);
  const localized:QuizDraft={...draft,mode:'localized',quizId:id(4),language:'vi',translationId:id(5),translationHash:'c'.repeat(64),questions:[{prompt:'',choices:['','']}]};
  expect(validQuizDraft(localized)).toBe(true);expect(draftMatchesContext(localized,localized)).toBe(true);
  expect(draftMatchesContext(localized,{...localized,translationHash:'d'.repeat(64)})).toBe(false);
  expect(draftMatchesContext(localized,{...localized,quizId:id(9)})).toBe(false);
  expect(validQuizDraft({...localized,questions:[{prompt:'',choices:['',''],correctIndex:0}]})).toBe(false);
  expect(draftFingerprint(draft,draft.questions)).not.toBe(draftFingerprint(draft,[{...draft.questions[0],prompt:'edited'}]));
 });
});

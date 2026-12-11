import {describe,it,expect} from 'vitest';
import {validScenarioDraft,draftMatchesScope,scenarioDraftFingerprint} from '../utils/safetyScenarioDraft';
import {validScenarioRubric} from '../utils/safetyScenarioRubric';
const id=(n:number)=>'e9970000-0000-4000-8000-'+String(n).padStart(12,'0');
const d={requestId:id(1),site:id(2),releaseId:id(3),sourceHash:'a'.repeat(64),dimension:'hazard-awareness' as const,savedAt:'2026-12-11T05:00:00Z',rubric:{task:'형틀',zone:'',sourceRef:'',scenario:'',opportunities:[{code:'',criterion:'',prompt:'',choices:['',''],correctIndex:-1,expectedAction:'identify_critical_hazard' as const}]}};
describe('scenario draft checkpoint',()=>{
 it('accepts incomplete draft but never treats it as a valid submission',()=>{expect(validScenarioDraft(d)).toBe(true);expect(validScenarioRubric(d.dimension,d.rubric)).toBe(false);});
 it('rejects unknown fields, wrong dimension, malformed correct answer and excess bounds',()=>{
  for(const x of [{...d,score:100},{...d,sourceHash:'x'},{...d,dimension:'stop-work-sensitivity'},{...d,rubric:{...d.rubric,task:'x'.repeat(301)}},{...d,rubric:{...d.rubric,opportunities:[{...d.rubric.opportunities[0],correctIndex:2}]}},{...d,rubric:{...d.rubric,workerId:id(8)}}])expect(validScenarioDraft(x)).toBe(false);
 });
 it('requires exact source and scope, fingerprint changes on edits',()=>{
  expect(draftMatchesScope(d,d)).toBe(true);for(const x of [{...d,site:id(8)},{...d,releaseId:id(8)},{...d,sourceHash:'b'.repeat(64)}])expect(draftMatchesScope(d,x)).toBe(false);
  expect(scenarioDraftFingerprint(d,d.rubric)).not.toBe(scenarioDraftFingerprint(d,{...d.rubric,zone:'변경'}));
 });
});

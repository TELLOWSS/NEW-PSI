import {describe,expect,it} from 'vitest';
import {quizLanguages,workerQuizUi,quizVersionKey,validQuizPayload,exactQuizReceipt} from '../utils/workerQuizUi';
import {workerUiLanguages} from '../utils/workerEducationUi';
const id=(n:number)=>'e9920000-0000-4000-8000-'+String(n).padStart(12,'0');
const open={state:'open',quizId:id(1),language:'vi',localizationId:id(2),sourceHash:'a'.repeat(64),questions:[{prompt:'Synthetic question',choices:['One','Two']}]};
const p={quizId:id(1),language:'vi',localizationId:id(2),requestId:id(3),answers:[0]};
const ack={state:'received',quizId:id(1),language:'vi',localizationId:id(2),requestId:id(3),receivedAt:'2026-12-10T12:00:00Z'};
describe('worker quiz client contracts',()=>{
 it('provides UI copy for all existing languages',()=>{expect(quizLanguages).toEqual(workerUiLanguages.map(l=>l.code));for(const l of quizLanguages)expect(Object.values(workerQuizUi(l)).every(x=>x.length>0)).toBe(true);});
 it('binds draft to exact version, source, language and questions',()=>{
  const key=quizVersionKey(open);expect(key).not.toBe('');
  expect(quizVersionKey({...open,localizationId:id(4)})).not.toBe(key);
  expect(quizVersionKey({...open,sourceHash:'b'.repeat(64)})).not.toBe(key);
  expect(quizVersionKey({...open,questions:[{...open.questions[0],choices:['Two','One']}]})).not.toBe(key);
  expect(quizVersionKey({...open,questions:[{...open.questions[0],correctIndex:0}]})).toBe('');
  expect(quizVersionKey({...open,language:'ko'})).toBe('');
 });
 it('only accepts exact encrypted request and receipt, never scores',()=>{
  expect(validQuizPayload(p)).toBe(true);expect(exactQuizReceipt(ack,p)).toBe(true);
  for(const x of [{...p,answers:[-1]},{...p,language:'ko'},{...p,answers:[]},{...p,correctCount:1}])expect(validQuizPayload(x)).toBe(false);
  for(const x of [{...ack,requestId:id(9)},{...ack,localizationId:id(9)},{...ack,language:'ko'},{...ack,receivedAt:'invalid'},{...ack,score:1}])expect(exactQuizReceipt(x,p)).toBe(false);
 });
});

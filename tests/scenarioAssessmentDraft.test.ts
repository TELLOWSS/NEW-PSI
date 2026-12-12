import {describe,expect,it} from 'vitest';
import {buildAssessmentDesign,validateAssessmentDraft} from '../lib/server/scenarioAssessmentDraft';
import type {ScenarioRubric,ScenarioDimension} from '../utils/safetyScenarioRubric';
import {scenarioLanguages} from '../utils/safetyScenarioLocalization';
const id=(n:number)=>'e9500000-0000-4000-8000-'+String(n).padStart(12,'0');
const pin=(language='ko')=>({candidateId:id(1),languageReceiptId:id(2),snapshotHash:'a'.repeat(64),sourceHash:'b'.repeat(64),rubricHash:'c'.repeat(64),language,localizationId:language==='ko'?null:id(3),localizedHash:language==='ko'?null:'d'.repeat(64),translationId:language==='ko'?null:id(4),translationHash:language==='ko'?null:'e'.repeat(64)});
const rubric=(dimension:ScenarioDimension='hazard-awareness'):ScenarioRubric=>({task:'합성 작업',zone:'합성 구역',sourceRef:'PRIVATE_SOURCE_REF',scenario:'검증용 상황',opportunities:[
 {code:'OP_01',criterion:'PRIVATE_CRITERION_ONE',prompt:'합성 판단 기회 첫째',choices:['선택 가','선택 나'],correctIndex:1,expectedAction:dimension==='hazard-awareness'?'identify_critical_hazard':'stop_and_report'},
 {code:'OP_02',criterion:'PRIVATE_CRITERION_TWO',prompt:'합성 판단 기회 둘째',choices:['선택 다','선택 라','선택 마'],correctIndex:0,expectedAction:dimension==='hazard-awareness'?'identify_critical_hazard':'stop_and_report'}
]});
const localization=(r:ScenarioRubric)=>({task:'Synthetic task',zone:'Synthetic zone',scenario:'Synthetic scenario',opportunities:r.opportunities.map((o,i)=>({code:o.code,prompt:'Synthetic prompt '+i,choices:o.choices.map((_,index)=>({index,text:'Synthetic choice '+index}))}))});
const draft=(p=pin(),decisions:unknown[]=[])=>( {pin:p,requestId:id(5),decisions});
const selected={code:'OP_01',state:'selected',index:0},declined={code:'OP_02',state:'declined'};
describe('isolated worker assessment design contract',()=>{
 it.each(['hazard-awareness','stop-work-sensitivity'] as const)('projects %s without answer key, source references, identifiers or scores',d=>{
  const result=buildAssessmentDesign(d,rubric(d),pin());
  expect(result).toMatchObject({state:'design_only',assessmentEnabled:false,dimension:d,language:'ko'});
  expect(result?.opportunities[0]).toEqual({code:'OP_01',prompt:'합성 판단 기회 첫째',choices:[{index:0,text:'선택 가'},{index:1,text:'선택 나'}]});
  for(const secret of ['correctIndex','criterion','expectedAction','sourceRef','PRIVATE_','snapshotHash','languageReceiptId','score','userId'])expect(JSON.stringify(result)).not.toContain(secret);
 });
 it.each(scenarioLanguages)('uses only explicit %s localized material without fallback',lang=>{
  const r=rubric(),p=pin(lang),l=localization(r);
  expect(buildAssessmentDesign('hazard-awareness',r,p,l)).toMatchObject({language:lang,task:l.task,opportunities:l.opportunities,assessmentEnabled:false});
  expect(buildAssessmentDesign('hazard-awareness',r,p)).toBeNull();
  expect(buildAssessmentDesign('hazard-awareness',r,p,{...l,opportunities:[{...l.opportunities[0],correctIndex:0},l.opportunities[1]]})).toBeNull();
  expect(buildAssessmentDesign('hazard-awareness',r,p,{...l,opportunities:[...l.opportunities].reverse()})).toBeNull();
 });
 it('separates missing, declined and selected without assigning score or completion of education',()=>{
  const validate=(x:any)=>validateAssessmentDraft('hazard-awareness',rubric(),pin(),undefined,x);
  expect(validate(draft())).toMatchObject({missingCodes:['OP_01','OP_02'],declinedCodes:[],readyForReview:false,assessmentEnabled:false});
  expect(validate(draft(pin(),[declined]))).toMatchObject({missingCodes:['OP_01'],declinedCodes:['OP_02'],readyForReview:false});
  const result=validate(draft(pin(),[declined,selected]));
  expect(result).toMatchObject({draft:{decisions:[selected,declined]},missingCodes:[],declinedCodes:['OP_02'],readyForReview:true,assessmentEnabled:false});
  expect(JSON.stringify(result)).not.toContain('score');
 });
 it('rejects cross-version, cross-language and receipt substitution',()=>{
  const r=rubric(),p=pin('vi'),l=localization(r);
  for(const [k,v] of Object.entries({candidateId:id(10),languageReceiptId:id(11),snapshotHash:'f'.repeat(64),sourceHash:'f'.repeat(64),rubricHash:'f'.repeat(64),language:'zh',localizationId:id(12),localizedHash:'f'.repeat(64),translationId:id(13),translationHash:'f'.repeat(64)})){
   expect(validateAssessmentDraft('hazard-awareness',r,p,l,draft({...p,[k]:v},[selected]))).toBeNull();
  }
  expect(buildAssessmentDesign('hazard-awareness',r,{...pin(),localizationId:id(3)})).toBeNull();
  expect(buildAssessmentDesign('hazard-awareness',r,pin(),l)).toBeNull();
 });
 it('rejects duplicate, invalid, unknown, extra and implied answers',()=>{
  for(const decisions of [[selected,selected],[{...selected,index:-1}],[{...selected,index:2}],[{...selected,index:0.5}],[{...selected,index:'0'}],[{...selected,code:'OTHER'}],[{...selected,score:1}],[{...declined,index:0}],[{code:'OP_01',state:'skipped'}],[null]]){
   expect(validateAssessmentDraft('hazard-awareness',rubric(),pin(),undefined,draft(pin(),decisions))).toBeNull();
  }
  for(const extra of [{userId:id(8)},{tenantId:id(9)},{assessmentEnabled:true},{score:100}])expect(validateAssessmentDraft('hazard-awareness',rubric(),pin(),undefined,{...draft(),...extra})).toBeNull();
 });
 it('requires valid canonical dimension and shape; no enablement or mutation',()=>{
  const r=rubric(),p=pin(),x=draft(p,[selected]);
  const before=JSON.stringify({r,p,x});
  expect(buildAssessmentDesign('stop-work-sensitivity',r,p)).toBeNull();
  expect(buildAssessmentDesign('hazard-awareness',{...r,extra:true},p)).toBeNull();
  expect(buildAssessmentDesign('hazard-awareness',r,{...p,language:'xx'})).toBeNull();
  expect(validateAssessmentDraft('hazard-awareness',r,p,undefined,x)).not.toBeNull();
  expect(JSON.stringify({r,p,x})).toBe(before);
 });
});

import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi} from 'vitest';
import {parseAssessmentMaterial,parseAssessmentDraft,prepareAssessmentDraft,type AssessmentMaterialPacket} from '../utils/workerAssessmentMaterial';
import WorkerAssessmentQuestions from '../components/WorkerAssessmentQuestions';
const id=(n:number)=>'e9840000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.parse('2026-12-12T00:00:00Z'),at=(n:number)=>new Date(now+n).toISOString();
const pin={candidateId:id(1),languageReceiptId:id(2),snapshotHash:'a'.repeat(64),sourceHash:'b'.repeat(64),rubricHash:'c'.repeat(64),language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null};
const packet:AssessmentMaterialPacket={state:'design_only',assessmentEnabled:false,grantId:id(3),pin,checkedAt:at(-1000),startsAt:at(-10000),endsAt:at(300000),opportunities:[{code:'FALL_01',choiceCount:2},{code:'FALL_02',choiceCount:2}],material:{task:'형틀 작업',zone:'슬래브',scenario:'합성 시험 상황',opportunities:[{code:'FALL_01',prompt:'위험요소는 무엇입니까?',choices:['첫 번째 선택','두 번째 선택']},{code:'FALL_02',prompt:'어떻게 조치합니까?',choices:['세 번째 선택','네 번째 선택']}]}};
const copy={heading:'위험 인식 응답',progress:'문항',decline:'판단하지 않겠습니다',previous:'이전',next:'다음',answered:'응답',unavailable:'자료를 다시 확인하세요'};
describe('worker assessment safe material and compact question UI',()=>{
 it('validates exact grant/candidate/language, ordered question metadata and time',()=>{
  expect(parseAssessmentMaterial(packet,packet.grantId,pin.candidateId,'ko',now)).toEqual(packet);
  expect(parseAssessmentMaterial(packet,packet.grantId,pin.candidateId,'vi',now)).toBeNull();
  expect(parseAssessmentMaterial(packet,id(9),pin.candidateId,'ko',now)).toBeNull();
  for(const bad of [{...packet,checkedAt:at(-60000)},{...packet,material:{...packet.material,sourceRef:'private'}},{...packet,material:{...packet.material,opportunities:[{...packet.material.opportunities[0],correctIndex:0},packet.material.opportunities[1]]}},{...packet,material:{...packet.material,opportunities:[...packet.material.opportunities].reverse()}},{...packet,material:{...packet.material,opportunities:[{...packet.material.opportunities[0],choices:['one']},packet.material.opportunities[1]]}}])expect(parseAssessmentMaterial(bad,packet.grantId,pin.candidateId,'ko',now)).toBeNull();
 });
 it('separates unanswered from explicit decline and refuses incomplete submission',()=>{
  const d={code:'FALL_01',state:'declined'} as const;
  expect(parseAssessmentDraft(packet,[])).toEqual([]);
  expect(parseAssessmentDraft(packet,[d])).toEqual([d]);
  expect(prepareAssessmentDraft(packet,[d],id(4),now)).toBeNull();
  expect(prepareAssessmentDraft(packet,[{code:'FALL_02',state:'selected',index:1},d],id(4),now)?.decisions).toEqual([d,{code:'FALL_02',state:'selected',index:1}]);
  expect(parseAssessmentDraft(packet,[d,d])).toBeNull();
  expect(parseAssessmentDraft(packet,[{code:'FALL_02',state:'selected',index:2}])).toBeNull();
 });
 it('renders one question, no implicit answer or network action, invalid packet unavailable',()=>{
  const onStep=vi.fn(),onDecision=vi.fn(),props={packet,grantId:packet.grantId,candidateId:pin.candidateId,language:'ko',decisions:[],step:0,onStep,onDecision,copy,now};
  const html=renderToStaticMarkup(React.createElement(WorkerAssessmentQuestions,props));
  expect(html).toContain(packet.material.opportunities[0].prompt);expect(html).not.toContain(packet.material.opportunities[1].prompt);
  expect(html.match(/aria-pressed="false"/g)).toHaveLength(3);expect(html).not.toContain('type="submit"');
  expect(onStep).not.toHaveBeenCalled();expect(onDecision).not.toHaveBeenCalled();
  const unavailable=renderToStaticMarkup(React.createElement(WorkerAssessmentQuestions,{...props,now:now+300000}));
  expect(unavailable).toContain(copy.unavailable);expect(unavailable).not.toContain(packet.material.opportunities[0].prompt);
 });
});

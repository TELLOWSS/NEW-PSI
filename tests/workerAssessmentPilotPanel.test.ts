import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi} from 'vitest';
import Panel from '../components/WorkerAssessmentPilotPanel';
import {workerAssessmentCopy} from '../utils/workerAssessmentCopy';
import {workerUiLanguages} from '../utils/workerEducationUi';
const id=(n:number)=>'e9850000-0000-4000-8000-'+String(n).padStart(12,'0');
describe('isolated worker assessment panel entry',()=>{
 it('has full draft UI chrome for all twelve languages, no implicit request or score',()=>{
  const request=vi.fn();
  for(const {code} of workerUiLanguages){
   const copy=workerAssessmentCopy(code)!;expect(copy).toBeTruthy();expect(Object.values(copy).every(x=>typeof x==='string'&&x.trim().length>0)).toBe(true);
   const html=renderToStaticMarkup(React.createElement(Panel,{userId:id(1),candidateId:id(2),grantId:id(3),language:code,sessionEpoch:1,isCurrent:()=>true,request}));
   expect(html).toContain('lang="'+code+'"');expect(html).not.toContain(copy.success);
  }
  expect(request).not.toHaveBeenCalled();expect(workerAssessmentCopy('unknown')).toBeNull();
 });
 it('denies malformed scope, unsupported language and inactive identity before rendering',()=>{
  const props={userId:id(1),candidateId:id(2),grantId:id(3),language:'ko',sessionEpoch:1,isCurrent:()=>true,request:vi.fn()};
  for(const bad of [{...props,userId:'bad'},{...props,grantId:'bad'},{...props,language:'en'},{...props,isCurrent:()=>false}])expect(renderToStaticMarkup(React.createElement(Panel,bad))).toBe('');
  expect(props.request).not.toHaveBeenCalled();
 });
});

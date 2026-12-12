import {describe,it,expect,vi} from 'vitest';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {assessmentAccessLink,parseAssessmentAccess} from '../utils/workerAssessmentAccess';
import Entry from '../components/WorkerAssessmentAccessPanel';
const id=(n:number)=>'e9860000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.parse('2026-12-12T00:00:00Z'),at=(n:number)=>new Date(now+n).toISOString();
const accessId=id(1),data={state:'available',assessmentEnabled:false,accessId,grantId:id(2),candidateId:id(3),language:'vi',checkedAt:at(0),receiptUntil:at(60000),canWrite:false};
describe('assessment access locator and self discovery',()=>{
 it('accepts exactly one opaque locator without mixed legacy parameters or identity',()=>{
  expect(assessmentAccessLink('?assessmentAccessId='+accessId)).toBe(accessId);
  for(const q of ['', '?assessmentAccessId=bad','?assessmentAccessId='+accessId+'&accessId='+id(2),'?assessmentAccessId='+accessId+'&assessmentAccessId='+accessId,'?assessmentAccessId='+accessId+'&workerId='+id(3)])expect(assessmentAccessLink(q)).toBeNull();
 });
 it('validates strict receipt-only packet, times and identity with no sensitive surplus fields',()=>{
  expect(parseAssessmentAccess(data,accessId,now)).toEqual(data);
  for(const bad of [{...data,accessId:id(9)},{...data,checkedAt:at(-60000)},{...data,receiptUntil:at(0)},{...data,language:'en'},{...data,workerId:id(9)},{...data,canWrite:'false'},{...data,assessmentEnabled:true}])expect(parseAssessmentAccess(bad,accessId,now)).toBeNull();
 });
 it('does not fetch or mount assessment until explicit approved discovery',()=>{
  const request=vi.fn(),props={accessId,userId:id(4),language:'ko',sessionEpoch:1,isCurrent:()=>true,request};
  const html=renderToStaticMarkup(React.createElement(Entry,props));expect(html).toContain('assessment-access-panel');expect(html).not.toContain('assessment-pilot-panel');expect(request).not.toHaveBeenCalled();
  expect(renderToStaticMarkup(React.createElement(Entry,{...props,isCurrent:()=>false}))).toBe('');
 });
});

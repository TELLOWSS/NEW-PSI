import {describe,expect,it} from 'vitest';
import {parseWorkerLanguagePending,prepareWorkerLanguagePending,workerLanguageBody,parseWorkerLanguageAck,parseWorkerLanguageReceipt} from '../utils/workerLanguageSelection';
import {parseWorkerLinkCandidate} from '../utils/workerScenarioCandidate';
const id=(n:number)=>'e9810000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.parse('2026-12-11T05:00:00.000Z'),at=(n:number)=>new Date(now+n).toISOString();
const accessId=id(1),requestId=id(2),p={accessId,requestId,language:'vi'};
const preview={state:'selection_only',assessmentEnabled:false,accessId,workerId:id(3),releaseId:id(4),candidateId:id(5),dimension:'hazard-awareness',languages:['ko','vi'],selectedLanguage:'vi',checkedAt:at(-1000),startsAt:at(3600000),endsAt:at(7200000),expiresAt:at(300000),languageSelectionEnabled:true};
describe('worker language selection client protocol',()=>{
 it('requires fresh self QR preview and explicit server capability for new requests',()=>{
  const c=parseWorkerLinkCandidate(preview,accessId,'vi',now)!;
  expect(prepareWorkerLanguagePending(c,accessId,requestId,now)).toEqual(p);
  expect(prepareWorkerLanguagePending({...c,languageSelectionEnabled:undefined},accessId,requestId,now)).toBeNull();
  expect(prepareWorkerLanguagePending({...c,selectedLanguage:null},accessId,requestId,now)).toBeNull();
  expect(prepareWorkerLanguagePending(c,id(9),requestId,now)).toBeNull();
  expect(prepareWorkerLanguagePending(c,accessId,requestId,now+300000)).toBeNull();
  expect(prepareWorkerLanguagePending(c,accessId,requestId,now+60000)).toBeNull();
  expect(parseWorkerLinkCandidate({...preview,languageSelectionEnabled:false},accessId,'vi',now)).toBeNull();
  const {languageSelectionEnabled,...legacy}=preview;
  expect(parseWorkerLinkCandidate(legacy,accessId,'vi',now)).not.toHaveProperty('languageSelectionEnabled');
 });
 it('rejects forged or surplus restored payload and preserves exact request for receipt',()=>{
  for(const v of [{...p,accessId:id(9)},{...p,requestId:'wrong'},{...p,language:'xx'},{...p,workerId:id(9)},null])expect(parseWorkerLanguagePending(v,accessId)).toBeNull();
  expect(parseWorkerLanguagePending(p,accessId)).toEqual(p);
  expect(workerLanguageBody(p,'select')).toEqual({action:'select',...p});
  expect(workerLanguageBody(p,'receipt')).toEqual({action:'receipt',...p});
 });
 it('never treats mismatched, stale, future or overbroad response as receipt',()=>{
  const a={state:'recorded',...p,recordedAt:at(-1000),assessmentEnabled:false};
  const h={...a,state:'received',checkedAt:at(0),verification:'self_exact_historical'};
  expect(parseWorkerLanguageAck(a,p,now)).toEqual(a);
  expect(parseWorkerLanguageAck({state:'unavailable',assessmentEnabled:false},p,now)).toEqual({state:'unavailable',assessmentEnabled:false});
  for(const d of [{...a,accessId:id(9)},{...a,requestId:id(9)},{...a,language:'ko'},{...a,assessmentEnabled:true},{...a,recordedAt:at(5001)},{...a,score:100},h])expect(parseWorkerLanguageAck(d,p,now)).toBeNull();
  expect(parseWorkerLanguageReceipt(h,p,now)).toEqual(h);
  const missing={...h,state:'not_confirmed',recordedAt:null};expect(parseWorkerLanguageReceipt(missing,p,now)).toEqual(missing);
  for(const d of [{...h,checkedAt:at(-60000)},{...h,checkedAt:at(5001)},{...h,recordedAt:at(1)},{...h,verification:'current_access'},{...h,state:'not_confirmed'},{...h,requestId:id(9)},{...h,assessmentEnabled:true},{...h,workerId:id(9)}])expect(parseWorkerLanguageReceipt(d,p,now)).toBeNull();
 });
});

import {describe,expect,it} from 'vitest';
import {workerEducationUi,workerUiLanguages} from '../utils/workerEducationUi';
describe('worker education interface localization',()=>{
 it('offers twelve complete interface languages and Korean fallback',()=>{
  expect(workerUiLanguages.map(x=>x.code)).toEqual(['ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn']);
  for(const {code} of workerUiLanguages){const ui=workerEducationUi(code);expect(Object.keys(ui)).toHaveLength(14);expect(Object.values(ui).every(v=>typeof v==='string'&&v.trim().length>0)).toBe(true);}
  expect(workerEducationUi('unrecognized')).toEqual(workerEducationUi('ko'));
 });
 it('keeps approved source and reading-only status explicit',()=>{
  expect(workerEducationUi('ko').source).toBe('승인된 한국어 원문');
  expect(workerEducationUi('ko').readOnly).toContain('이수나 서명이 기록되지는 않습니다');
  expect(workerEducationUi('vi').readOnly).toContain('không ghi nhận');
  expect(workerEducationUi('zh').source).toContain('韩语原文');
 });
});
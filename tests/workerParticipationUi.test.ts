import {describe,expect,it} from 'vitest';
import {participationLanguages,workerParticipationUi} from '../utils/workerParticipationUi';
import {workerUiLanguages} from '../utils/workerEducationUi';
describe('worker participation interface wording',()=>{
 it('matches all twelve existing education languages',()=>{
  expect(participationLanguages).toEqual(workerUiLanguages.map(x=>x.code));
  for(const lang of participationLanguages){const ui=workerParticipationUi(lang);expect(Object.keys(ui)).toHaveLength(12);expect(Object.values(ui).every(x=>typeof x==='string'&&x.trim().length>0)).toBe(true);}
  expect(workerParticipationUi('unknown')).toEqual(workerParticipationUi('ko'));
 });
 it('keeps all three risk labels distinct in every language',()=>{
  for(const lang of participationLanguages){const ui=workerParticipationUi(lang);expect(new Set([ui.high,ui.medium,ui.low]).size).toBe(3);}
 });
});
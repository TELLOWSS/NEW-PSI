import {describe,it,expect} from 'vitest';
import {blankScenarioLocalization,validScenarioLocalization,scenarioLanguage} from '../utils/safetyScenarioLocalization';
import type {ScenarioRubric} from '../utils/safetyScenarioRubric';
const canonical:ScenarioRubric={task:'합성 형틀',zone:'합성 구간',sourceRef:'SYNTH-RISK',scenario:'합성 작업상황',opportunities:[{code:'FALL_01',criterion:'합성 기준',prompt:'중요 위험요인은 무엇인가?',choices:['추락 위험','위험 없음'],correctIndex:0,expectedAction:'identify_critical_hazard'}]};
const loc={task:'Cong viec',zone:'Khu vuc',scenario:'Tinh huong',opportunities:[{code:'FALL_01',prompt:'Nguy co la gi?',choices:[{index:0,text:'Nga cao'},{index:1,text:'Khong nguy co'}]}]};
describe('localized scenario contract',()=>{
 it('preserves canonical opportunity positions without answer fields',()=>{expect(validScenarioLocalization(loc,canonical)).toBe(true);expect(blankScenarioLocalization(canonical)).toEqual({task:'',zone:'',scenario:'',opportunities:[{code:'FALL_01',prompt:'',choices:[{index:0,text:''},{index:1,text:''}]}]});expect(validScenarioLocalization(blankScenarioLocalization(canonical),canonical)).toBe(false);});
 it('rejects extra answer fields and structural drift',()=>{for(const x of [{...loc,correctIndex:0},{...loc,opportunities:[{...loc.opportunities[0],correctIndex:0}]},{...loc,opportunities:[{...loc.opportunities[0],code:'WRONG'}]},{...loc,opportunities:[{...loc.opportunities[0],choices:[{index:1,text:'Nga cao'},{index:0,text:'Khong nguy co'}]}]},{...loc,opportunities:[{...loc.opportunities[0],choices:[{index:0,text:'Same'},{index:1,text:'Same'}]}]}])expect(validScenarioLocalization(x,canonical)).toBe(false);});
 it('accepts only the eleven non-Korean supported languages',()=>{expect(scenarioLanguage('vi')).toBe(true);expect(scenarioLanguage('bn')).toBe(true);expect(scenarioLanguage('ko')).toBe(false);expect(scenarioLanguage('unknown')).toBe(false);});
});

import {describe,it,expect} from 'vitest';
import {parseKstInput,parseDeploymentList,parseDeploymentCandidate,type DeploymentScope,type DeploymentInput} from '../utils/scenarioDeploymentCandidate';
const id=(n:number)=>'e9900000-0000-4000-8000-'+String(n).padStart(12,'0'),site=id(1),releaseId=id(2),scenarioId=id(3),sourceHash='a'.repeat(64),rubricHash='b'.repeat(64);
const scope:DeploymentScope={site,releaseId,scenarioId,sourceHash,rubricHash,dimension:'hazard-awareness'};
const b:DeploymentInput={startsAt:'2026-12-12T00:00:00.000Z',endsAt:'2026-12-12T01:00:00.000Z',languages:['ko','vi']};
const ko={language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null},vi={language:'vi',localizationId:id(4),localizedHash:'c'.repeat(64),translationId:id(5),translationHash:'d'.repeat(64)};
const candidate={siteId:site,releaseId,scenarioId,sourceHash,rubricHash,dimension:scope.dimension,startsAt:b.startsAt,endsAt:b.endsAt,checkedAt:'2026-12-11T23:00:00Z',state:'candidate_only',assessmentEnabled:false,targetCount:1,cohortHash:'e'.repeat(64),languages:[ko,vi]};
describe('deployment preflight UI boundaries',()=>{
 it('converts explicit Korea time and rejects invalid local dates',()=>{
  expect(parseKstInput('2026-12-12T09:00')).toBe(b.startsAt);
  expect(parseKstInput('2026-12-12T00:00')).toBe('2026-12-11T15:00:00.000Z');
  for(const x of ['','2026-02-30T09:00','2026-12-12T24:00','2026-12-12T09:00Z','2026-12-12T09:00:00','2026-13-12T09:00'])expect(parseKstInput(x)).toBeNull();
 });
 it('projects only approved current canonical metadata and denies invalid list',()=>{
  const row={id:scenarioId,dimension:scope.dimension,rubric_hash:rubricHash,state:'approve',review_status:'current',rubric:'PRIVATE'};
  const d={siteId:site,releaseId,sourceHash,sourceTextKo:'PRIVATE',definitionVersion:'safety-scenario-v1-pilot',assessmentEnabled:false,revoked:false,expiresAt:b.endsAt,rows:[row,{...row,id:id(7),review_status:'recheck_required'},{...row,id:id(8),state:'revoke',review_status:'not_applicable'}]};
  const now=Date.parse(b.startsAt);
  expect(parseDeploymentList(d,site,releaseId,now)).toEqual({sourceHash,expiresAt:b.endsAt,rows:[{id:scenarioId,dimension:scope.dimension,rubricHash}]});
  for(const bad of [{...d,revoked:true},{...d,siteId:id(9)},{...d,assessmentEnabled:true},{...d,expiresAt:b.startsAt},{...d,rows:[row,row]},{...d,rows:[{...row,state:'pending'}]}])expect(parseDeploymentList(bad,site,releaseId,now)).toBeNull();
 });
 it('keeps only exact pins and metadata, rejects activation and mismatched scope',()=>{
  expect(parseDeploymentCandidate({...candidate,workerId:id(9),answers:[1],languages:[ko,{...vi,correctIndex:1}]},scope,b)).toEqual({...scope,...b,checkedAt:candidate.checkedAt,targetCount:1,cohortHash:candidate.cohortHash,pins:[ko,vi]});
  for(const bad of [{...candidate,assessmentEnabled:true},{...candidate,siteId:id(9)},{...candidate,startsAt:b.endsAt},{...candidate,checkedAt:b.startsAt},{...candidate,cohortHash:'wrong'},{...candidate,targetCount:0},{...candidate,languages:[vi,ko]},{...candidate,languages:[ko]},{...candidate,languages:[ko,{...vi,localizedHash:'bad'}]},{...candidate,languages:[{...ko,translationId:id(9)},vi]}])expect(parseDeploymentCandidate(bad,scope,b)).toBeNull();
 });
});

import {describe,it,expect} from 'vitest';
import {parseReviewSnapshot,parseReviewList,parseReviewDetail,validReviewPending,reviewBody} from '../utils/scenarioDeploymentReview';
const id=(n:number)=>'e9930000-0000-4000-8000-'+String(n).padStart(12,'0'),site=id(1),releaseId=id(2),candidateId=id(3),scenarioId=id(4),h='a'.repeat(64),createdAt='2026-12-11T02:00:00+00:00',checkedAt='2026-12-11T03:00:00+00:00',startsAt='2026-12-11T04:00:00+00:00',endsAt='2026-12-11T05:00:00+00:00';
const snapshot={siteId:site,releaseId,scenarioId,dimension:'hazard-awareness',sourceHash:h,rubricHash:h,startsAt,endsAt,state:'candidate_only',assessmentEnabled:false,targetCount:3,cohortHash:h,languages:[{language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null}]};
const detail={id:candidateId,snapshot,snapshotHash:h,state:'approve',ownSubmission:false,createdAt,decidedAt:createdAt,checkedAt,eligibility:'review_ready',holdReason:null,heldAt:null,previousCandidateId:null,assessmentEnabled:false};
describe('deployment review boundaries',()=>{
 it('preserves exact server timestamp strings and rejects modified snapshots',()=>{
  expect(parseReviewSnapshot(snapshot,site,releaseId)).toEqual(snapshot);
  for(const v of [{...snapshot,workerId:id(8)},{...snapshot,assessmentEnabled:true},{...snapshot,siteId:id(8)},{...snapshot,languages:[{...snapshot.languages[0],answers:[1]}]}])expect(parseReviewSnapshot(v,site,releaseId)).toBeNull();
 });
 it('separates historical state and current eligibility',()=>{
  expect(parseReviewDetail(detail,site,releaseId,candidateId)?.eligibility).toBe('review_ready');
  expect(parseReviewDetail({...detail,previousCandidateId:id(9)},site,releaseId,candidateId)?.previousCandidateId).toBe(id(9));
  expect(parseReviewDetail({...detail,previousCandidateId:candidateId},site,releaseId,candidateId)).toBeNull();
  expect(parseReviewDetail({...detail,eligibility:'recheck_required'},site,releaseId,candidateId)?.state).toBe('approve');
  expect(parseReviewDetail({...detail,eligibility:'recheck_required',holdReason:'localization_held',heldAt:createdAt},site,releaseId,candidateId)?.holdReason).toBe('localization_held');
  for(const holdReason of ['worker_account_changed','education_release_revoked']){
   const result=parseReviewDetail({...detail,eligibility:'recheck_required',holdReason,heldAt:createdAt,evidenceId:id(9),evidenceRevision:2},site,releaseId,candidateId);
   expect(result?.holdReason).toBe(holdReason);expect(result).not.toHaveProperty('evidenceId');expect(result).not.toHaveProperty('evidenceRevision');
  }
  for(const v of [{...detail,holdReason:'localization_held',heldAt:createdAt},{...detail,eligibility:'recheck_required',holdReason:'bad',heldAt:createdAt},{...detail,heldAt:createdAt},{...detail,eligibility:'withdrawn'},{...detail,checkedAt:endsAt},{...detail,state:'revoke'},{...detail,snapshotHash:'wrong'}])expect(parseReviewDetail(v,site,releaseId,candidateId)).toBeNull();
  const r={id:candidateId,scenarioId,dimension:snapshot.dimension,snapshotHash:h,createdAt,startsAt,endsAt,targetCount:3,ownSubmission:false,state:'approve'};
  const list={siteId:site,releaseId,assessmentEnabled:false,verification:'historical_only',rows:[r]};
  expect(parseReviewList({...list,rows:[{...r,workerId:id(9)}]},site,releaseId)).toEqual([r]);
  expect(parseReviewList({...list,rows:[r,r]},site,releaseId)).toBeNull();
 });
 it('matches exact stored scope and separates receipt from mutation',()=>{
  const p={requestId:id(5),site,releaseId,id:candidateId,action:'submit',snapshot};
  expect(validReviewPending(p,site,releaseId)).toBe(true);
  if(validReviewPending(p,site,releaseId))expect(reviewBody(p,true)).toEqual({id:candidateId,action:'receipt-submit',snapshot});
  expect(validReviewPending({...p,site:id(8)},site,releaseId)).toBe(false);
  expect(validReviewPending({...p,action:'activate'},site,releaseId)).toBe(false);
  expect(validReviewPending({...p,actorId:id(9)},site,releaseId)).toBe(false);
  const a={requestId:id(5),site,releaseId,id:candidateId,action:'approve',snapshotHash:h,reasonCode:'deployment_evidence_verified'};
  expect(validReviewPending(a,site,releaseId)).toBe(true);
  if(validReviewPending(a,site,releaseId))expect(reviewBody(a,true)).toEqual({id:candidateId,action:'receipt-approve',snapshotHash:h,reasonCode:a.reasonCode});
  expect(validReviewPending({...a,reasonCode:'candidate_withdrawn'},site,releaseId)).toBe(false);
 });
});

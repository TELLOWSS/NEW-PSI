import {describe,it,expect} from 'vitest';
import {parseLinkPage,validLinkPending,linkBody,validLinkAck,linkReceipt} from '../utils/scenarioWorkerLinkAdmin';
const id=(n:number)=>'e9940000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={site:id(1),releaseId:id(2),candidateId:id(3)},now=Date.parse('2026-12-11T04:00:00Z'),iso=(x:number)=>new Date(now+x).toISOString();
const link={id:id(6),issuedAt:iso(-1000),expiresAt:iso(1800000)},row={workerId:id(4),name:'Synthetic worker',workerCode:'SYNTH',link};
const page={siteId:scope.site,releaseId:scope.releaseId,candidateId:scope.candidateId,checkedAt:iso(0),startsAt:iso(3600000),canIssue:true,rows:[row],nextAfter:null,assessmentEnabled:false};
describe('owner QR admin',()=>{
 it('projects exact scope, bounded ordered page and current link metadata',()=>{
  expect(parseLinkPage({...page,rows:[{...row,email:'PRIVATE'}]},scope,null,now)).toEqual(page);
  for(const bad of [{...page,siteId:id(9)},{...page,candidateId:id(9)},{...page,checkedAt:iso(-60000)},{...page,checkedAt:iso(6000)},{...page,assessmentEnabled:true},{...page,rows:[row,row]},{...page,nextAfter:row.workerId},{...page,rows:[{...row,link:{...link,expiresAt:page.checkedAt}}]},{...page,rows:[{...row,link:{...link,expiresAt:iso(7200000)}}]}])expect(parseLinkPage(bad,scope,null,now)).toBeNull();
  expect(parseLinkPage(page,scope,row.workerId,now)).toBeNull();
  const full=Array.from({length:100},(_,i)=>({...row,workerId:id(100+i),link:null}));expect(parseLinkPage({...page,rows:full,nextAfter:id(199)},scope,null,now)?.nextAfter).toBe(id(199));
  expect(parseLinkPage({...page,rows:[...full,row]},scope,null,now)).toBeNull();
 });
 it('rejects a link that expires between server check and browser receipt',()=>{
  const response={...page,checkedAt:iso(-500),rows:[{...row,link:{...link,expiresAt:iso(-1)}}]};
  expect(parseLinkPage(response,scope,null,now)).toBeNull();
  expect(parseLinkPage({...response,rows:[{...row,link:{...link,expiresAt:iso(0)}}]},scope,null,now)).toBeNull();
  expect(parseLinkPage({...response,rows:[{...row,link:{...link,expiresAt:iso(1)}}]},scope,null,now)?.rows[0].link?.expiresAt).toBe(iso(1));
  expect(parseLinkPage({...response,rows:[{...row,link:null}]},scope,null,now)?.rows[0].link).toBeNull();
 });
 it('validates exact encrypted mutation and receipt, never returns a credential',()=>{
  const p={...scope,requestId:id(5),workerId:row.workerId,id:link.id,action:'issue' as const,expiresAt:link.expiresAt};
  expect(validLinkPending(p,scope.site,scope.releaseId)).toBe(true);
  expect(validLinkPending({...p,workerName:'PRIVATE'},scope.site,scope.releaseId)).toBe(false);
  expect(validLinkPending(p,id(9),scope.releaseId)).toBe(false);
  expect(linkBody(p)).toEqual({action:'issue',id:link.id,workerId:row.workerId,expiresAt:link.expiresAt});
  expect(linkBody(p,true)).toEqual({...linkBody(p),action:'receipt-issue'});
  expect(validLinkAck({...link,state:'issued',assessmentEnabled:false},p)).toBe(true);
  expect(validLinkAck({...link,expiresAt:iso(1234),state:'issued',assessmentEnabled:false},p)).toBe(false);
  const proof={id:p.id,action:'issue',state:'received',verification:'self_exact',assessmentEnabled:false,checkedAt:iso(0),receivedAt:iso(-1000)};
  expect(linkReceipt(proof,p)).toBe('received');expect(linkReceipt({...proof,action:'revoke'},p)).toBeNull();
  expect(linkReceipt({...proof,state:'not_confirmed',receivedAt:null},p)).toBe('not_confirmed');
  expect(linkReceipt({...proof,receivedAt:iso(1000)},p)).toBeNull();
 });
});

// Native PostgreSQL test-only adapter. Never accepts a URL or production credentials.
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {expect} from 'vitest';
export const nativeMode=process.env.PSI_NATIVE_PG_TEST==='1';
type Session={query:<T=any>(sql:string,args?:unknown[])=>Promise<{rows:T[]}>;exec:(sql:string)=>Promise<any[]>;close:()=>Promise<void>};
export async function nativeSession():Promise<Session>{
 if(!nativeMode||process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||!process.env.PSI_NATIVE_PG_MODULE)throw Error('Native test requires isolated GitHub Actions service');
 const pg=createRequire(import.meta.url)(process.env.PSI_NATIVE_PG_MODULE);
 pg.types.setTypeParser(20,(v:string)=>Number(v)); // Synthetic counts only.
 pg.types.setTypeParser(1184,(v:string)=>v);pg.types.setTypeParser(1114,(v:string)=>v);
 const client=new pg.Client({host:'127.0.0.1',port:55439,user:'psi_concurrency_test',password:'psi_synthetic_only',database:'psi_concurrency_test',connectionTimeoutMillis:5000,statement_timeout:12000,application_name:'psi_synthetic_concurrency'});
 await client.connect();
 try{const {rows}=await client.query("select current_database() db,current_user actor,current_setting('server_version_num')::int version");
 if(rows[0]?.db!=='psi_concurrency_test'||rows[0]?.actor!=='psi_concurrency_test'||rows[0]?.version<160000)throw Error('Unexpected native test database');
 return {query:(sql,args)=>client.query(sql,args),exec:async sql=>{const r=await client.query(sql);return Array.isArray(r)?r:[r];},close:()=>client.end()};
 }catch(e){await client.end();throw e;}
}
const who=async(s:Session,user:string)=>{await s.exec('reset role;set role authenticated');await s.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);};
const pid=async(s:Session)=>(await s.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
type Args={tenant:string;other:string;site:string;release:string;worker:string;user:string;owner:string;reviewer:string;candidateId:string;snapshotHash:string;scenarioId:string;sourceHash:string;rubricHash:string;startsAt:string;endsAt:string};
const outcome=<T>(p:Promise<T>)=>p.then(value=>({ok:true as const,value}),error=>({ok:false as const,error}));
async function waitBlocked(m:Session,waiting:number,blocker:number){
 for(let n=0;n<100;n++){const r=await m.query<{blocked:boolean}>('select $1::int=any(pg_blocking_pids($2::int)) blocked',[blocker,waiting]);if(r.rows[0].blocked)return;await delay(50);}
 throw Error('Expected actual PostgreSQL blocking relation was not observed');
}
// C6B3 private lifecycle, executed inside the existing native matrix's isolated DB.
// The commands have no authenticated EXECUTE grant, so the harness alone uses a
// privileged session with explicit auth.uid claims, never a public API route.
async function verifyNativeAssessmentLifecycle(primary:Session,mutation:Session,monitor:Session,a:Args,change:()=>Promise<unknown>,mode:string){
 const id=(n:number)=>'e9950000-0000-4000-8000-'+String(n).padStart(12,'0');
 const locator=id(1),receipt=id(2),request=id(3),approval=id(4),withdrawal=id(5),nextReceipt=id(6),nextRequest=id(7),thirdReceipt=id(8),nextApproval=id(9),nextWithdrawal=id(10);
 const claim=async(s:Session,actor:string)=>{await s.exec('reset role');await s.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);};
 const cmd=async(s:Session,op:string,req=request,langReceipt:string|null=null,previous:string|null=null,event:string|null=null,reason:string|null=null)=>(await s.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) j',[a.tenant,a.site,a.release,a.candidateId,a.worker,req,op,langReceipt,previous,event,reason])).rows[0].j;
 const select=async(s:Session,req:string,lang:string)=>(await s.query<any>('select public.psi_enterprise_scenario_worker_language_select($1,$2,$3) j',[locator,req,lang])).rows[0].j;
 const link=async(op:string)=>(await mutation.query<any>('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[a.tenant,a.site,a.release,a.candidateId,a.worker,locator,op,op==='issue'?new Date(Date.now()+600000).toISOString():null])).rows[0].j;
 const count=async(req:string)=>(await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=$1',[req])).rows[0].n;
 const access=async(req=request)=>(await primary.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle_at($1,$2) j',[req,a.startsAt])).rows[0].j;
 const ap=await pid(primary),mp=await pid(mutation);
 await who(mutation,a.owner);expect(await link('issue')).toMatchObject({state:'issued'});
 await who(primary,a.user);expect(await select(primary,receipt,'ko')).toMatchObject({state:'recorded'});
 await claim(primary,a.reviewer);expect(await cmd(primary,'submit',request,receipt)).toMatchObject({state:'submitted'});
 await claim(primary,a.owner);
 const approve=()=>cmd(primary,'approve',request,null,null,approval,'independent_access_reviewed');
 // Account/release mutation first, rollback: approval really waits and is not durable.
 await mutation.exec('begin');await change();await primary.exec('begin');
 const blockedApproval=outcome(approve());await waitBlocked(monitor,ap,mp);await mutation.exec('rollback');
 expect(await blockedApproval).toMatchObject({ok:true,value:{state:'approve',assessmentEnabled:false}});
 expect(await count(request)).toBe(0);await primary.exec('rollback');expect(await count(request)).toBe(0);
 // Approval first, commit: mutation waits, approval persists; mutation rolled back.
 await primary.exec('begin');expect(await approve()).toMatchObject({state:'approve'});
 await mutation.exec('begin');const waitingChange=outcome(change());await waitBlocked(monitor,mp,ap);await primary.exec('commit');
 expect(await waitingChange).toMatchObject({ok:true});await mutation.exec('rollback');expect(await count(request)).toBe(1);
 await claim(primary,a.user);expect(await access()).toMatchObject({state:'design_only',language:'ko',assessmentEnabled:false});
 // Language first and committed: concurrent withdrawal waits, then persists independently.
 await who(mutation,a.user);await mutation.exec('begin');expect(await select(mutation,nextReceipt,'vi')).toMatchObject({state:'recorded'});
 await claim(primary,a.owner);await primary.exec('begin');
 const waitingWithdrawal=outcome(cmd(primary,'revoke',request,null,null,withdrawal,'language_changed'));
 await waitBlocked(monitor,ap,mp);await mutation.exec('commit');
 expect(await waitingWithdrawal).toMatchObject({ok:true,value:{state:'revoke',revision:2}});await primary.exec('commit');expect(await count(request)).toBe(2);
 await claim(primary,a.reviewer);expect(await cmd(primary,'submit',nextRequest,nextReceipt,request)).toMatchObject({state:'submitted'});
 // A newer language wins before approval, so blocked approval cannot create an event.
 await mutation.exec('begin');expect(await select(mutation,thirdReceipt,'ko')).toMatchObject({state:'recorded'});
 await claim(primary,a.owner);await primary.exec('begin');
 const stale=outcome(cmd(primary,'approve',nextRequest,null,null,nextApproval,'independent_access_reviewed'));
 await waitBlocked(monitor,ap,mp);await mutation.exec('commit');
 expect(await stale).toMatchObject({ok:false,error:{code:'40001'}});await primary.exec('rollback');expect(await count(nextRequest)).toBe(0);
 // Withdrawal-first commit on pending candidate blocks a competing approval, even with
 // exact owner credentials. This verifies terminal status independently of stale language.
 await claim(mutation,a.owner);await mutation.exec('begin');
 expect(await cmd(mutation,'revoke',nextRequest,null,null,nextWithdrawal,'language_changed')).toMatchObject({state:'revoke',revision:1});
 await primary.exec('begin');const terminal=outcome(cmd(primary,'approve',nextRequest,null,null,nextApproval,'independent_access_reviewed'));
 await waitBlocked(monitor,ap,mp);await mutation.exec('commit');
 expect(await terminal).toMatchObject({ok:false,error:{code:'40001'}});await primary.exec('rollback');expect(await count(nextRequest)).toBe(1);
 await claim(primary,a.user);expect(await access()).toEqual({state:'unavailable',assessmentEnabled:false});expect(await access(nextRequest)).toEqual({state:'unavailable',assessmentEnabled:false});
 // Retain historical rows; retire this locator before the original QR race fixture runs.
 await who(mutation,a.owner);expect(await link('revoke')).toMatchObject({state:'revoked'});
 await who(primary,a.user);
 console.info('PASS native assessment lifecycle race:',mode,'approval/mutation rollback and commit, language-first withdrawal, stale approval zero events, terminal withdrawal');
}

export async function verifyNativeDeploymentRace(primary:Session,a:Args){
 const mode=process.env.PSI_NATIVE_MUTATION,order=process.env.PSI_NATIVE_ORDER;
 if(!['account','release'].includes(mode||'')||!['approval_first','mutation_first','selection_mutation_first'].includes(order||''))throw Error('Unknown synthetic race scenario');
 const mutation=await nativeSession();let monitor:Session|undefined;
 try{
  monitor=await nativeSession();const ap=await pid(primary),mp=await pid(mutation);expect(ap).not.toBe(mp);
  const review=async(s:Session,op:string,id:string|null=a.candidateId,hash:string|null=null,reason:string|null=null)=>(await s.query<any>('select public.psi_enterprise_scenario_deployment_review($1,$2,$3,$4,$5,$6,$7,$8) j',[a.tenant,a.site,a.release,id,op,null,hash,reason])).rows[0].j;
  const approve=()=>review(primary,'approve',a.candidateId,a.snapshotHash,'deployment_evidence_verified');
  const workerPreview=async(language:string|null='vi')=>(await primary.query<any>('select public.psi_enterprise_scenario_worker_access_candidate($1,$2,$3,$4) j',[a.release,a.worker,a.candidateId,language])).rows[0].j;
  const preflight=()=>primary.query('select public.psi_enterprise_scenario_deployment_candidate($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[a.tenant,a.site,a.release,a.scenarioId,'hazard-awareness',a.sourceHash,a.rubricHash,a.startsAt,a.endsAt,['ko','vi']]);
  const change=()=>mode==='account'?mutation.query('select public.psi_suspend_worker_account($1,$2,1)',[a.tenant,a.worker]):mutation.query('select public.psi_revoke_tenant_education($1,$2,1)',[a.tenant,a.release]);
  const count=async()=>(await monitor!.query<{n:number}>("select count(*) n from psi_enterprise_private.safety_scenario_deployment_events where tenant_id=$1 and release_id=$2 and candidate_id=$3 and action='approve'",[a.tenant,a.release,a.candidateId])).rows[0].n;
  await who(primary,a.reviewer);await who(mutation,a.owner);
  // A real preflight holds the same row/advisory locks as approval. A competing mutation times out without durable writes.
  await primary.exec('begin');await preflight();
  expect((await monitor.query<{ok:boolean}>('select pg_try_advisory_xact_lock(hashtextextended($1::text,0)) ok',[a.tenant])).rows[0].ok).toBe(false);
  expect((await monitor.query<{ok:boolean}>('select pg_try_advisory_xact_lock(hashtextextended($1::text,0)) ok',[a.other])).rows[0].ok).toBe(true);
  await mutation.exec("set lock_timeout='300ms'");
  await expect(change()).rejects.toMatchObject({code:'55P03'});
  if(mode==='account')await expect(mutation.query("select public.psi_link_worker_account($1,$2,'participation@example.test',1)",[a.tenant,a.worker])).rejects.toMatchObject({code:'55P03'});
  await mutation.exec("set lock_timeout='8s'");await primary.exec('rollback');
  // Mutation first, rollback: approval must really wait, then succeed without a committed revision.
  await mutation.exec('begin');await change();await primary.exec('begin');
  const rollbackApproval=outcome(approve());await waitBlocked(monitor,ap,mp);await mutation.exec('rollback');
  const afterRollback=await rollbackApproval;expect(afterRollback).toMatchObject({ok:true,value:{state:'approve',assessmentEnabled:false}});
  await primary.exec('rollback');expect(await count()).toBe(0);
  expect(await review(primary,'read')).toMatchObject({state:'pending',eligibility:'review_ready',holdReason:null});
  if(order==='approval_first'||order==='selection_mutation_first'){
   await primary.exec('begin');const ack=await approve();expect(ack).toMatchObject({state:'approve',assessmentEnabled:false});
   await mutation.exec('begin');const pending=outcome(change());await waitBlocked(monitor,mp,ap);await primary.exec('commit');
   expect(await pending).toMatchObject({ok:true});await mutation.exec('rollback');
   // Committed approval, rolled-back mutation: the actual worker can preview only metadata.
   await who(primary,a.user);
   expect(await workerPreview(null)).toMatchObject({state:'selection_only',selectedLanguage:null,languages:['ko','vi'],assessmentEnabled:false});
   // Mutation-first, rollback: worker read must wait on the real mutable authorization rows.
   await mutation.exec('begin');await change();await primary.exec('begin');
   const waitingPreview=outcome(workerPreview());await waitBlocked(monitor,ap,mp);await mutation.exec('rollback');
   expect(await waitingPreview).toMatchObject({ok:true,value:{state:'selection_only',selectedLanguage:'vi',assessmentEnabled:false}});await primary.exec('rollback');
   await verifyNativeAssessmentLifecycle(primary,mutation,monitor,a,change,mode||'');
   // QR read/revoke uses the same tenant lock and rechecks the locator after waiting.
   const locator='e9940000-0000-4000-8000-000000000001',expiration=new Date(Date.now()+600000).toISOString();
   const nextLocator='e9940000-0000-4000-8000-000000000002';
   const selectionRequest='e9940000-0000-4000-8000-000000000101',rollbackRequest='e9940000-0000-4000-8000-000000000102',deniedRequest='e9940000-0000-4000-8000-000000000103',accountRequest='e9940000-0000-4000-8000-000000000104',afterChangeRequest='e9940000-0000-4000-8000-000000000105';
   const linkCommand=async(op:string,id=locator)=>(await mutation.query<any>('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[a.tenant,a.site,a.release,a.candidateId,a.worker,id,op,op==='issue'?expiration:null])).rows[0].j;
   const selectLanguage=async(req:string,id=locator)=>(await primary.query<any>('select public.psi_enterprise_scenario_worker_language_select($1,$2,$3) j',[id,req,'vi'])).rows[0].j;
   const receipt=async(req:string,id=locator)=>(await primary.query<any>('select public.psi_enterprise_scenario_worker_language_receipt($1,$2,$3) j',[id,req,'vi'])).rows[0].j;
   const selectionCount=async(req:string)=>(await monitor!.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=$1',[req])).rows[0].n;
   const linkPreview=async()=>(await primary.query<any>('select public.psi_enterprise_scenario_worker_link_read($1,$2) j',[locator,'vi'])).rows[0].j;
   expect(await linkCommand('issue')).toMatchObject({id:locator,state:'issued',assessmentEnabled:false});
   expect(await linkPreview()).toMatchObject({accessId:locator,selectedLanguage:'vi',assessmentEnabled:false});
   await mutation.exec('begin');await linkCommand('revoke');await primary.exec('begin');
   const afterRevocationRollback=outcome(linkPreview());await waitBlocked(monitor,ap,mp);await mutation.exec('rollback');
   expect(await afterRevocationRollback).toMatchObject({ok:true,value:{state:'selection_only',accessId:locator}});await primary.exec('rollback');
   // Revocation-first rollback: actual selection waits, then succeeds only in its own transaction.
   await mutation.exec('begin');await linkCommand('revoke');await primary.exec('begin');
   const waitingSelection=outcome(selectLanguage(rollbackRequest));await waitBlocked(monitor,ap,mp);await mutation.exec('rollback');
   expect(await waitingSelection).toMatchObject({ok:true,value:{state:'recorded',assessmentEnabled:false}});await primary.exec('rollback');
   expect(await selectionCount(rollbackRequest)).toBe(0);
   // Selection-first commit: revocation must wait for the persisted receipt.
   await primary.exec('begin');await linkPreview();
   const saved=await selectLanguage(selectionRequest);expect(saved).toMatchObject({state:'recorded',requestId:selectionRequest,accessId:locator,language:'vi',assessmentEnabled:false});
   expect(await selectLanguage(selectionRequest)).toEqual(saved);
   expect(await selectionCount(selectionRequest)).toBe(0);
   await mutation.exec('begin');
   const waitingRevoke=outcome(linkCommand('revoke'));await waitBlocked(monitor,mp,ap);await primary.exec('commit');
   expect(await waitingRevoke).toMatchObject({ok:true,value:{state:'revoked',id:locator}});await mutation.exec('commit');
   expect(await linkPreview()).toEqual({state:'unavailable',assessmentEnabled:false});
   expect(await selectionCount(selectionRequest)).toBe(1);
   expect(await receipt(selectionRequest)).toMatchObject({state:'received',recordedAt:saved.recordedAt,assessmentEnabled:false});
   expect(await selectLanguage(deniedRequest)).toEqual({state:'unavailable',assessmentEnabled:false});
   expect(await selectionCount(deniedRequest)).toBe(0);
   // Fresh locator, actual revoke-first commit; blocked selection must not create a record.
   expect(await linkCommand('issue',nextLocator)).toMatchObject({id:nextLocator,state:'issued'});
   await mutation.exec('begin');await linkCommand('revoke',nextLocator);await primary.exec('begin');
   const deniedSelection=outcome(selectLanguage(deniedRequest,nextLocator));await waitBlocked(monitor,ap,mp);await mutation.exec('commit');
   expect(await deniedSelection).toMatchObject({ok:true,value:{state:'unavailable',assessmentEnabled:false}});await primary.exec('rollback');
   expect(await selectionCount(deniedRequest)).toBe(0);
   console.info('Native worker language selection vs QR revoke verified:',mode,'selection-first commit, revoke-first rollback and commit, exact historical receipt');
   // Fresh third locator for account/release mutation races.
   const accountLocator='e9940000-0000-4000-8000-000000000003';
   expect(await linkCommand('issue',accountLocator)).toMatchObject({state:'issued'});
   await mutation.exec('begin');await change();await primary.exec('begin');
   const afterAccountRollback=outcome(selectLanguage(rollbackRequest,accountLocator));await waitBlocked(monitor,ap,mp);await mutation.exec('rollback');
   expect(await afterAccountRollback).toMatchObject({ok:true,value:{state:'recorded'}});await primary.exec('rollback');expect(await selectionCount(rollbackRequest)).toBe(0);
   if(order==='selection_mutation_first'){
    // Persist one historical receipt, then commit a competing mutation before the next selection.
    expect(await selectLanguage(accountRequest,accountLocator)).toMatchObject({state:'recorded',requestId:accountRequest});
    // A fresh, valid pending lifecycle request exists before the mutation wins.
    // A third session attempts approval while the original worker attempts selection.
    const approvalSession=await nativeSession();
    const req='e9950000-0000-4000-8000-000000000011',previous='e9950000-0000-4000-8000-000000000007',event='e9950000-0000-4000-8000-000000000012';
    const claim=async(actor:string)=>{await approvalSession.exec('reset role');await approvalSession.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);};
    const cmd=async(op:string,lang:string|null,prev:string|null,evt:string|null,reason:string|null)=>(await approvalSession.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) j',[a.tenant,a.site,a.release,a.candidateId,a.worker,req,op,lang,prev,evt,reason])).rows[0].j;
    try{
     await claim(a.reviewer);expect(await cmd('submit',accountRequest,previous,null,null)).toMatchObject({state:'submitted'});
     await claim(a.owner);
     const approvalPid=await pid(approvalSession);
     await mutation.exec('begin');await change();await primary.exec('begin');await approvalSession.exec('begin');
     const blockedSelection=outcome(selectLanguage(afterChangeRequest,accountLocator));
     const blockedApproval=outcome(cmd('approve',null,null,event,'independent_access_reviewed'));
     await waitBlocked(monitor,ap,mp);
     // The tenant lock wait queue can report either the holder or an earlier waiter.
     for(let n=0;n<100;n++){
      const r=await monitor.query<{blocked:boolean}>('select cardinality(pg_blocking_pids($1::int))>0 blocked',[approvalPid]);
      if(r.rows[0].blocked)break;
      if(n===99)throw Error('Expected approval to wait on tenant lock');
      await delay(50);
     }
     await mutation.exec('commit');
     expect(await blockedSelection).toMatchObject({ok:false,error:{code:'42501'}});
     await primary.exec('rollback');
     expect(await blockedApproval).toMatchObject({ok:false,error:{code:'40001'}});
     await approvalSession.exec('rollback');
     expect((await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=$1',[req])).rows[0].n).toBe(0);
     expect((await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_requests where id=$1',[req])).rows[0].n).toBe(1);
     expect(await selectionCount(afterChangeRequest)).toBe(0);
     console.info('PASS native assessment mutation-first commit:',mode,'pending approval rejected, no decision event, request preserved');
    }finally{
     await Promise.allSettled([primary.exec('rollback'),mutation.exec('rollback'),approvalSession.exec('rollback')]);
     await approvalSession.close();
    }
    console.info('Native worker language mutation-first commit verified:',mode,'actual blocked selection rejected, no new receipt');
   }else{
    // Selection-first: account/release mutation blocks until the record commits.
    await primary.exec('begin');expect(await workerPreview()).toMatchObject({state:'selection_only',selectedLanguage:'vi',assessmentEnabled:false});
    expect(await selectLanguage(accountRequest,accountLocator)).toMatchObject({state:'recorded',requestId:accountRequest});
    await mutation.exec('begin');const waitingChange=outcome(change());await waitBlocked(monitor,mp,ap);await primary.exec('commit');
    expect(await waitingChange).toMatchObject({ok:true});await mutation.exec('commit');
   }
   await expect(workerPreview()).rejects.toMatchObject({code:'42501'});
   await expect(selectLanguage(afterChangeRequest,accountLocator)).rejects.toMatchObject({code:'42501'});
   expect(await selectionCount(accountRequest)).toBe(1);expect(await selectionCount(afterChangeRequest)).toBe(0);
   if(mode==='account')await expect(receipt(accountRequest,accountLocator)).rejects.toMatchObject({code:'42501'});
   else expect(await receipt(accountRequest,accountLocator)).toMatchObject({state:'received',assessmentEnabled:false});
   console.info('Native worker language selection vs account/release change verified:',mode,'rollback, committed prior selection retained, further selection denied');
   await who(primary,a.reviewer);
   expect(await count()).toBe(1);
   expect(await review(primary,'read')).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:null,assessmentEnabled:false});
   if(mode==='account')await mutation.query("select public.psi_link_worker_account($1,$2,'participation@example.test',2)",[a.tenant,a.worker]);
   await who(primary,a.owner);expect(await review(primary,'hold-recheck',null)).toMatchObject({state:'held',heldCount:1,assessmentEnabled:false});
   const held=await review(primary,'read');expect(held).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:mode==='account'?'worker_account_changed':'education_release_revoked',assessmentEnabled:false});
   await review(primary,'hold-recheck',null);expect((await review(primary,'read')).heldAt).toBe(held.heldAt);
   await who(primary,a.reviewer);expect(await review(primary,'receipt-approve',a.candidateId,a.snapshotHash,'deployment_evidence_verified')).toMatchObject({state:'received',receivedAt:ack.receivedAt});
  }else{
   await mutation.exec('begin');await change();await primary.exec('begin');
   const pending=outcome(approve());await waitBlocked(monitor,ap,mp);await mutation.exec('commit');
   const rejected=await pending;expect(rejected).toMatchObject({ok:false,error:{code:mode==='release'?'40001':'40001'}});
   await primary.exec('rollback');expect(await count()).toBe(0);
   await who(primary,a.user);await expect(workerPreview()).rejects.toMatchObject({code:'42501'});await who(primary,a.reviewer);
   expect(await review(primary,'read')).toMatchObject({state:'pending',eligibility:'recheck_required',holdReason:null,assessmentEnabled:false});
   await who(primary,a.owner);expect(await review(primary,'hold-recheck',null)).toMatchObject({state:'held',heldCount:0,assessmentEnabled:false});
  }
  console.info('Native PostgreSQL race verified:',mode,order,'actual blockers, lock timeout, rollback, tenant advisory isolation, no activation');
 }finally{
  // Release any blocker before closing; server statement_timeout bounds cleanup even on failure.
  await Promise.allSettled([primary.exec('rollback;reset role'),mutation.exec('rollback;reset role')]);
  await Promise.allSettled([mutation.close(),...(monitor?[monitor.close()]:[])]);
 }
}

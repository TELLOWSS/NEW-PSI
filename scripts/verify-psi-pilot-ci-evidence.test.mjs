import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluatePilotEvidence} from './verify-psi-pilot-ci-evidence.mjs';
const sha='a'.repeat(40),branch='feat/psi-worker-language-receipt-pilot';
const paths=['verify.yml','psi-company-wide.yml','enterprise-workspace-mobile.yml','enterprise-safety-outbox.yml','psi-native-deployment-concurrency.yml','psi-recovery-verification.yml'];
function fixture(){
 const runs=paths.map((p,i)=>({id:i+1,path:'.github/workflows/'+p,head_sha:sha,head_branch:branch,event:'pull_request',run_attempt:1,status:'completed',conclusion:'success'}));
 const jobs={},logs={};
 for(const r of runs){
  const names=r.id===5?['account','release'].flatMap(m=>['approval_first','mutation_first','selection_mutation_first'].map(o=>'native-deployment-race ('+m+', '+o+')')).concat('native-isolated-restore','native-assessment-real-clock',['account','release','qr','canonical','localization'].map(m=>'native-assessment-response-mutation ('+m+')'),['account','release','qr','canonical','localization'].map(m=>'native-assessment-response-first ('+m+')')):['synthetic-job'];
  jobs[r.id]=names.map((name,i)=>({name,id:r.id*100+i,run_id:r.id,run_attempt:1,head_sha:sha,status:'completed',conclusion:'success'}));
 }
 logs[506]=[
 'PASS native pg_dump/pg_restore into distinct database; V19 counts and digests match (39 tables; 2 receipts; 2 binary originals)',
 'PASS restored risk evidence before/after binary bytes and digests identical',
 'PASS restored historical RPC, forced RLS, private helper ACL and other-account denial',
 'PASS restored deletion and chronology tamper rejected; source and dump unchanged',
 'PASS native V20 restore: 41 tables, two assessment requests and three decision events match',
 'PASS restored V20 historical lineage, forced RLS and direct API denial',
 'PASS V20 missing approval and ancestor chronology tamper rejected; source and dump unchanged',
 'PASS native V21 restore: 42 tables and one immutable assessment response match',
 'PASS restored V21 historical response receipt, forced RLS and private helper ACL',
 'PASS V21 digest tamper, coordinated response and digest change, and missing original rejected; source and dump unchanged',
 'PASS native V21 response race: actual blocked rollback and exact replay, one committed original, conflicting UUID rejected',
 'PASS native V21 mutation rollback: account and release commands block response, rollback leaves no original',
 'PASS restored V21 other-account historical response receipt denied',
 'PASS native V22 strict ancestor runtime: missing ancestor witness blocks access, write and receipt; rollback retains original and V21 contract',
 'PASS native V22 restore: 43 tables and seven authority witnesses match',
 'PASS restored V22 whole-lineage authority evidence, forced RLS and private ACL',
 'PASS V22 witness digest tamper, missing ancestor witness and coordinated role change rejected; source and dump unchanged'
 ].join('\n');
 for(const job of jobs[5].filter(j=>/approval_first|selection_mutation_first/.test(j.name))){
  const mode=job.name.includes('(account,')?'account':'release';
  logs[job.id]='PASS native assessment lifecycle race: '+mode+' approval/mutation rollback and commit, language-first withdrawal, stale approval zero events, terminal withdrawal';
  if(job.name.includes('selection_mutation_first'))logs[job.id]+='\nPASS native assessment mutation-first commit: '+mode+' pending approval rejected, no decision event, request preserved';
 }
 logs[507]='PASS native real-clock assessment window: pre-start preview only, in-window design-only, expired denial, historical language receipt retained';
 logs[507]+='\nPASS native private assessment response: exact version, complete explicit states, idempotent replay, conflict and private historical receipt';
 logs[507]+='\nPASS native assessment expiry lock crossing: actual blocked access and write rejected; immutable response and historical receipt preserved';
 for(const job of jobs[5].filter(j=>j.name.startsWith('native-assessment-response-mutation'))){
  const mutation=job.name.slice('native-assessment-response-mutation ('.length,-1);
  logs[job.id]='PASS native assessment response mutation-first commit: '+mutation+'; blocked write denied, zero originals, no false receipt; rollback control passed';
 }
 for(const job of jobs[5].filter(j=>j.name.startsWith('native-assessment-response-first'))){
  const mutation=job.name.slice('native-assessment-response-first ('.length,-1);
  logs[job.id]='PASS native assessment response-first commit: '+mutation+'; original unchanged, replay denied, historical receipt policy verified; rollback control passed';
 }
 logs[507]+='\nPASS native authority witness: exact submit/approve/requester/revoke coverage, later role change preserved, tamper and missing witness denied, private ACL';
 logs[507]+='\nPASS native V22 runtime authority: missing or altered witness blocks approval, access, write and historical receipt; rollback restores exact original';
 logs[400]='PASS assessment outbox: offline encrypted save and reload, one candidate slot across grants, exact receipt only cleanup, scope isolation';
 logs[507]+='\nPASS native assessment transport: strict self proof, minimal opportunity metadata, exact write and historical receipt, pre-start/expiry and private ACL';
 logs[400]+='\nPASS assessment transfer: real two-tab Web Locks, lost ACK receipt-first recovery, stale proof and interruption preserve slot, no automatic retry';
 logs[507]+='\nPASS native assessment HTTP pilot: empty permit denies, authenticated self only, write shutdown retains receipt, expired permit and private table ACL';
 logs[507]+='\nPASS native assessment material: pinned exact language, ordered display-only questions and choices, no answer keys: ko';
 for(const job of jobs[5].filter(j=>j.name==='native-assessment-response-mutation (localization)'||j.name==='native-assessment-response-first (localization)'))logs[job.id]+='\nPASS native assessment material: pinned exact language, ordered display-only questions and choices, no answer keys: vi';
 logs[300]=['PASS worker language full two-tab UI race: one POST, exact shared encrypted winner, loser no false receipt, explicit refresh',...['offline','hidden','timeout'].map(x=>'PASS worker language in-flight '+x+' preserves exact pending slot; no automatic retry')].join('\n');
 logs[300]+='\nPASS assessment full panel: explicit material load, one-question draft, offline encrypted save, reload receipt-first retry, receipt-only and scope invalidation, 12 languages and responsive viewport';
 logs[507]+='\nPASS native assessment discovery: opaque QR exact self, empty and expired permit deny, current proof vs receipt-only, minimal metadata';logs[300]+='\nPASS assessment access entry: explicit discovery before panel, receipt-only no material or write, account switch invalidation';
 return {runs,jobs,logs};
}
const evaluate=f=>evaluatePilotEvidence(sha,f.runs,f.jobs,f.logs);
test('all exact runs, native jobs and actual markers pass synthetic gate only',()=>{
 const r=evaluate(fixture());assert.equal(r.status,'synthetic_technical_gate_pass');assert.equal(r.productionApproved,false);assert.equal(r.workflows.length,6);
});
for(const [name,modify] of [
 ['pending',f=>{f.runs[4].status='pending';f.runs[4].conclusion=null;}],
 ['cancelled',f=>{f.runs[1].conclusion='cancelled';}],
 ['wrong commit',f=>{f.runs[4].head_sha='b'.repeat(40);}],
 ['wrong branch',f=>{f.runs[4].head_branch='main';}],
 ['newer failed rerun',f=>{f.runs.push({...f.runs[4],id:99,conclusion:'failure'});}],
 ['stale job attempt',f=>{f.jobs[5][0].run_attempt=2;}],
 ['wrong job commit',f=>{f.jobs[5][0].head_sha='b'.repeat(40);}],
 ['missing native matrix',f=>{f.jobs[5].pop();}],
 ['restore job failed',f=>{f.jobs[5][6].conclusion='failure';}],
 ['missing restore marker',f=>{f.logs[506]='PASS native pg_dump only';}],
 ['missing V21 restore marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('native V21 restore:')).join('\n');}],
 ['missing V21 response race marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('V21 response race:')).join('\n');}],
 ['missing V21 mutation rollback marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('V21 mutation rollback:')).join('\n');}],
 ['missing V21 other-account marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('V21 other-account')).join('\n');}],
 ['missing V22 restore marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('native V22 restore:')).join('\n');}],
 ['missing V22 lineage marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('restored V22 whole-lineage')).join('\n');}],
 ['missing V22 negative marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('V22 witness digest tamper')).join('\n');}],
 ['missing V20 marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('V20')).join('\n');}],
 ['missing lifecycle race marker',f=>{delete f.logs[500];}],
 ['missing response account mutation marker',f=>{delete f.logs[508];}],
 ['missing response release mutation marker',f=>{delete f.logs[509];}],
 ['missing response QR mutation marker',f=>{delete f.logs[510];}],
 ['missing response canonical mutation marker',f=>{delete f.logs[511];}],
 ['missing response localization mutation marker',f=>{delete f.logs[512];}],
 ...['account','release','qr','canonical','localization'].map((m,i)=>['missing response-first '+m+' marker',f=>{delete f.logs[513+i];}]),
 ['missing authority witness marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('native authority witness:')).join('\n');}],
 ['missing V22 strict runtime marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('native V22 runtime authority:')).join('\n');}],
 ['missing V22 strict ancestor marker',f=>{f.logs[506]=f.logs[506].split('\n').filter(x=>!x.includes('native V22 strict ancestor runtime:')).join('\n');}],
 ['missing Korean material marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('native assessment material:')).join('\n');}],
 ['missing Vietnamese material marker',f=>{const j=f.jobs[5].find(j=>j.name==='native-assessment-response-first (localization)');f.logs[j.id]=f.logs[j.id].split('\n').filter(x=>!x.includes('native assessment material:')).join('\n');}],
 ['missing assessment HTTP pilot marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('native assessment HTTP pilot:')).join('\n');}],
 ['missing assessment transport marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('native assessment transport:')).join('\n');}],
 ['missing assessment transfer marker',f=>{f.logs[400]=f.logs[400].split('\n').filter(x=>!x.includes('assessment transfer:')).join('\n');}],
 ['missing assessment outbox marker',f=>{delete f.logs[400];}],
 ['missing real-clock marker',f=>{delete f.logs[507];}],
 ['missing response original marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('private assessment response')).join('\n');}],
 ['missing expiry crossing marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('expiry lock crossing')).join('\n');}],
 ['missing committed mutation marker',f=>{f.logs[502]=f.logs[502].split('\n')[0];}],
 ['missing assessment discovery marker',f=>{f.logs[507]=f.logs[507].split('\n').filter(x=>!x.includes('PASS native assessment discovery:')).join('\n');}],
 ['missing assessment access entry marker',f=>{f.logs[300]=f.logs[300].split('\n').filter(x=>!x.includes('PASS assessment access entry:')).join('\n');}],
 ['missing assessment full panel marker',f=>{f.logs[300]=f.logs[300].split('\n').filter(x=>!x.includes('PASS assessment full panel:')).join('\n');}],
 ['missing mobile marker',f=>{f.logs[300]='PASS worker language full two-tab UI race: one POST, exact shared encrypted winner, loser no false receipt, explicit refresh';}],
 ['duplicate job id',f=>{f.jobs[5][1].id=f.jobs[5][0].id;}],
]){
 test('blocks '+name,()=>{const f=fixture();modify(f);assert.equal(evaluate(f).status,'blocked');});
}
test('reject abbreviated SHA',()=>assert.throws(()=>evaluatePilotEvidence('abc',[],{},{})));

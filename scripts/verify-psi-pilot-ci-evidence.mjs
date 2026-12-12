// Read-only GitHub Actions evidence gate for draft PR #274. No deployment or DB access.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const repo='TELLOWSS/NEW-PSI',pr=274,expectedBranch='feat/psi-worker-language-receipt-pilot';
const paths={
 release:'.github/workflows/verify.yml',
 company:'.github/workflows/psi-company-wide.yml',
 mobile:'.github/workflows/enterprise-workspace-mobile.yml',
 outbox:'.github/workflows/enterprise-safety-outbox.yml',
 native:'.github/workflows/psi-native-deployment-concurrency.yml',
 recovery:'.github/workflows/psi-recovery-verification.yml'
};
const responseMutations=['account','release','qr','canonical','localization'];
const nativeNames=['account','release'].flatMap(m=>['approval_first','mutation_first','selection_mutation_first'].map(o=>'native-deployment-race ('+m+', '+o+')')).concat('native-isolated-restore','native-assessment-real-clock',responseMutations.map(m=>'native-assessment-response-mutation ('+m+')'),responseMutations.map(m=>'native-assessment-response-first ('+m+')'));
const restoreMarkers=[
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
];
const mobileMarkers=[
 'PASS worker language full two-tab UI race: one POST, exact shared encrypted winner, loser no false receipt, explicit refresh',
 ...['offline','hidden','timeout'].map(x=>'PASS worker language in-flight '+x+' preserves exact pending slot; no automatic retry')
];
const validSha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const good=x=>x?.status==='completed'&&x?.conclusion==='success';
function latest(runs,sha,path){
 return runs.filter(r=>r.head_sha===sha&&r.head_branch===expectedBranch&&r.event==='pull_request'&&r.path===path).sort((a,b)=>b.id-a.id||b.run_attempt-a.run_attempt)[0];
}
// Pure evaluator. Inputs must come from GitHub's read-only API; no raw logs are emitted.
export function evaluatePilotEvidence(sha,runs,jobsByRun,logsByJob){
 if(!validSha(sha))throw Error('Exact 40-character candidate SHA required');
 const blockers=[],workflows=[];
 for(const [name,path] of Object.entries(paths)){
  const r=latest(runs,sha,path);
  if(!r){blockers.push(name+': missing exact candidate run');continue;}
  const row={name,path,runId:r.id,attempt:r.run_attempt,status:r.status,conclusion:r.conclusion,jobs:[]};
  workflows.push(row);
  if(!good(r)){blockers.push(name+': '+r.status+'/'+(r.conclusion||'unconfirmed'));continue;}
  const jobs=jobsByRun[r.id]||[];
  row.jobs=jobs.map(j=>({name:j.name,id:j.id,status:j.status,conclusion:j.conclusion}));
  if(!jobs.length||jobs.some(j=>!good(j)||j.head_sha!==sha||j.run_id!==r.id||j.run_attempt!==r.run_attempt)||new Set(jobs.map(j=>j.id)).size!==jobs.length){
   blockers.push(name+': missing, stale, or unsuccessful jobs');continue;
  }
  if(name==='native'){
   if(jobs.length!==nativeNames.length||nativeNames.some(n=>jobs.filter(j=>j.name===n).length!==1)){blockers.push('native: six deployment matrix jobs, restore, real-clock and ten response authority-order jobs required');continue;}
   const clock=jobs.find(j=>j.name==='native-assessment-real-clock');
   if(!(logsByJob[clock.id]||'').includes('PASS native real-clock assessment window: pre-start preview only, in-window design-only, expired denial, historical language receipt retained'))blockers.push('native: missing real-clock assessment marker');
   if(!(logsByJob[clock.id]||'').includes('PASS native private assessment response: exact version, complete explicit states, idempotent replay, conflict and private historical receipt'))blockers.push('native: missing response original marker');
   if(!(logsByJob[clock.id]||'').includes('PASS native assessment expiry lock crossing: actual blocked access and write rejected; immutable response and historical receipt preserved'))blockers.push('native: missing expiry lock crossing marker');
   for(const mutation of responseMutations){
    const job=jobs.find(j=>j.name==='native-assessment-response-mutation ('+mutation+')');
    if(!(logsByJob[job.id]||'').includes('PASS native assessment response mutation-first commit: '+mutation+'; blocked write denied, zero originals, no false receipt; rollback control passed'))blockers.push('native response mutation: missing marker '+mutation);
   }
   for(const mutation of responseMutations){
    const job=jobs.find(j=>j.name==='native-assessment-response-first ('+mutation+')');
    if(!(logsByJob[job.id]||'').includes('PASS native assessment response-first commit: '+mutation+'; original unchanged, replay denied, historical receipt policy verified; rollback control passed'))blockers.push('native response first: missing marker '+mutation);
   }
   if(!(logsByJob[clock.id]||'').includes('PASS native authority witness: exact submit/approve/requester/revoke coverage, later role change preserved, tamper and missing witness denied, private ACL'))blockers.push('native: missing authority witness marker');
   if(!(logsByJob[clock.id]||'').includes('PASS native V22 runtime authority: missing or altered witness blocks approval, access, write and historical receipt; rollback restores exact original'))blockers.push('native: missing V22 strict runtime marker');
   if(!(logsByJob[clock.id]||'').includes('PASS native assessment transport: strict self proof, minimal opportunity metadata, exact write and historical receipt, pre-start/expiry and private ACL'))blockers.push('native: missing assessment transport marker');
   if(!(logsByJob[clock.id]||'').includes('PASS native assessment HTTP pilot: empty permit denies, authenticated self only, write shutdown retains receipt, expired permit and private table ACL'))blockers.push('native: missing assessment HTTP pilot marker');
   if(!(logsByJob[clock.id]||'').includes('PASS native assessment material: pinned exact language, ordered display-only questions and choices, no answer keys: ko'))blockers.push('native: missing Korean assessment material marker');
   for(const name of ['native-assessment-response-mutation (localization)','native-assessment-response-first (localization)']){
    const job=jobs.find(j=>j.name===name);
    if(!(logsByJob[job.id]||'').includes('PASS native assessment material: pinned exact language, ordered display-only questions and choices, no answer keys: vi'))blockers.push('native: missing Vietnamese assessment material marker '+name);
   }
   if(!(logsByJob[clock.id]||'').includes('PASS native assessment discovery: opaque QR exact self, empty and expired permit deny, current proof vs receipt-only, minimal metadata'))blockers.push('native: missing assessment discovery marker');
   const restore=jobs.find(j=>j.name==='native-isolated-restore');
   const log=logsByJob[restore.id]||'';
   for(const marker of restoreMarkers)if(!log.includes(marker))blockers.push('native restore: missing marker '+marker);
   for(const job of jobs.filter(j=>/approval_first|selection_mutation_first/.test(j.name))){
    const mode=job.name.includes('(account,')?'account':'release';
    if(!(logsByJob[job.id]||'').includes('PASS native assessment lifecycle race: '+mode+' approval/mutation rollback and commit, language-first withdrawal, stale approval zero events, terminal withdrawal'))blockers.push('native lifecycle: missing marker '+job.name);
    if(job.name.includes('selection_mutation_first')&&!(logsByJob[job.id]||'').includes('PASS native assessment mutation-first commit: '+mode+' pending approval rejected, no decision event, request preserved'))blockers.push('native lifecycle: missing committed mutation marker '+job.name);
   }
  }
  if(name==='outbox'&&!jobs.some(j=>(logsByJob[j.id]||'').includes('PASS assessment outbox: offline encrypted save and reload, one candidate slot across grants, exact receipt only cleanup, scope isolation')))blockers.push('outbox: missing assessment encrypted browser marker');
  if(name==='outbox'&&!jobs.some(j=>(logsByJob[j.id]||'').includes('PASS assessment transfer: real two-tab Web Locks, lost ACK receipt-first recovery, stale proof and interruption preserve slot, no automatic retry')))blockers.push('outbox: missing assessment transfer browser marker');
  if(name==='mobile'&&!jobs.some(j=>(logsByJob[j.id]||'').includes('PASS assessment full panel: explicit material load, one-question draft, offline encrypted save, reload receipt-first retry, receipt-only and scope invalidation, 12 languages and responsive viewport')))blockers.push('mobile: missing assessment full panel marker');
  if(name==='mobile'&&!jobs.some(j=>(logsByJob[j.id]||'').includes('PASS assessment access entry: explicit discovery before panel, receipt-only no material or write, account switch invalidation')))blockers.push('mobile: missing assessment access entry marker');
  if(name==='mobile'){
   const logs=jobs.map(j=>logsByJob[j.id]||'');
   if(!logs.some(log=>mobileMarkers.every(marker=>log.includes(marker))))blockers.push('mobile: missing complete two-tab/interruption evidence');
  }
 }
 return {candidateSha:sha,pr,workflows,blockers,status:blockers.length?'blocked':'synthetic_technical_gate_pass',productionApproved:false,scope:'synthetic CI only; actual Supabase, Storage, devices, language review and authorized approval remain separate'};
}
const gh=path=>execFileSync('gh',['api',path],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
function json(path){return JSON.parse(gh(path));}
function list(path,key){const x=json(path);if(!Array.isArray(x[key])||x.total_count!==x[key].length)throw Error('Incomplete GitHub API result: '+key);return x[key];}
function checkPr(sha){
 const p=json('repos/'+repo+'/pulls/'+pr);
 if(p.head?.sha!==sha||p.head?.ref!==expectedBranch||p.head?.repo?.full_name!==repo||p.state!=='open'||p.merged||!p.draft)throw Error('PR candidate changed or no longer a draft');
}
export function collectPilotEvidence(sha){
 if(!validSha(sha))throw Error('Usage: node scripts/verify-psi-pilot-ci-evidence.mjs <exact PR head SHA>');
 checkPr(sha);
 const base='repos/'+repo+'/actions';
 const runs=list(base+'/runs?head_sha='+sha+'&per_page=100','workflow_runs'),jobs={},logs={};
 for(const [name,path] of Object.entries(paths)){
  const r=latest(runs,sha,path);if(!good(r))continue;
  const j=list(base+'/runs/'+r.id+'/attempts/'+r.run_attempt+'/jobs?per_page=100','jobs');jobs[r.id]=j;
  for(const item of j.filter(x=>good(x)&&(name==='mobile'||name==='outbox'||(name==='native'&&(['native-isolated-restore','native-assessment-real-clock'].includes(x.name)||/approval_first|selection_mutation_first|native-assessment-response-mutation|native-assessment-response-first/.test(x.name))))))logs[item.id]=gh(base+'/jobs/'+item.id+'/logs');
 }
 // Reject changed PR head, newer rerun or attempt while collecting evidence.
 checkPr(sha);
 const recheck=list(base+'/runs?head_sha='+sha+'&per_page=100','workflow_runs');
 for(const path of Object.values(paths)){
  const a=latest(runs,sha,path),b=latest(recheck,sha,path);
  if(a?.id!==b?.id||a?.run_attempt!==b?.run_attempt||a?.status!==b?.status||a?.conclusion!==b?.conclusion)throw Error('Workflow evidence changed during collection; run again');
 }
 return evaluatePilotEvidence(sha,runs,jobs,logs);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const report=collectPilotEvidence(process.argv[2]);console.log(JSON.stringify(report,null,2));if(report.status==='blocked')process.exitCode=1;}
 catch(e){console.error('BLOCKED: '+(e instanceof Error?e.message:'Evidence collection failed'));process.exitCode=1;}
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,mkdir,rm,symlink,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {verifyPackage,compareRestoredPackages,validateInventory,validateSafetyInventory,compareSafetyInventories} from './verify-psi-recovery-package.mjs';
const id=n=>'ee100000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),actor=id(3),check=id(4),request=id(5);
const hash=b=>createHash('sha256').update(b).digest('hex');
const original=Buffer.alloc(2097153,7),objectPath=[tenant,site,actor,request,'original'].join('/');
const capturedAt='2026-12-10T10:00:00.000Z';
const inventory={version:1,tenantId:tenant,capturedAt,checks:[{siteId:site,checkId:check,state:'submitted',revision:1,recordHash:'a'.repeat(64)}],events:[{siteId:site,checkId:check,requestId:request,revision:1,action:'submit',state:'submitted',media:'image/png',sha256:hash(original),bytes:original.length,storagePath:objectPath,recordHash:'b'.repeat(64)}]};
async function fixture(t,data=inventory){
 const root=await mkdtemp(join(tmpdir(),'psi-recovery-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const dump=Buffer.from('synthetic database backup bytes only'),inv=Buffer.from(JSON.stringify(data));
 const manifest={version:1,tenantId:tenant,capturedAt:data.capturedAt,database:{path:'database.dump',bytes:dump.length,sha256:hash(dump)},inventory:{path:'inventory.json',bytes:inv.length,sha256:hash(inv)}};
 const bytes=Buffer.from(JSON.stringify(manifest));await writeFile(join(root,'database.dump'),dump);await writeFile(join(root,'inventory.json'),inv);await writeFile(join(root,'manifest.json'),bytes);
 const object=join(root,'objects',objectPath);await mkdir(dirname(object),{recursive:true});await writeFile(object,original);
 return {root,digest:hash(bytes),object};
}
test('verifies byte identity and compares source/restored inventories without claiming database recovery',async t=>{
 const a=await fixture(t),b=await fixture(t,{...inventory,capturedAt:'2026-12-10T10:10:00.000Z'});
 const ok=await verifyPackage(a.root,a.digest);assert.equal(ok.status,'package_bytes_verified');assert.equal(ok.storageOriginals,1);assert.equal(ok.databaseRestoreVerified,false);
 const compared=await compareRestoredPackages(a.root,a.digest,b.root,b.digest);assert.equal(compared.status,'package_and_equipment_inventory_match');assert.equal(compared.databaseRestoreVerified,false);
 await assert.rejects(verifyPackage(a.root,'0'.repeat(64)),/digest mismatch/);
});
test('rejects missing, modified and symlinked originals and modified dump',async t=>{
 const a=await fixture(t);await writeFile(a.object,Buffer.alloc(original.length,8));await assert.rejects(verifyPackage(a.root,a.digest),/digest mismatch/);
 await rm(a.object);await assert.rejects(verifyPackage(a.root,a.digest));
 await symlink(join(a.root,'database.dump'),a.object);await assert.rejects(verifyPackage(a.root,a.digest),/Symlink/);
 await rm(a.object);await writeFile(a.object,original);await writeFile(join(a.root,'database.dump'),'wrong');await assert.rejects(verifyPackage(a.root,a.digest),/size mismatch/);
});
test('rejects missing revisions, other-tenant object paths, duplicate events and changed records',async t=>{
 assert.throws(()=>validateInventory({...inventory,events:[]},tenant),/Revision history/);
 assert.throws(()=>validateInventory({...inventory,events:[{...inventory.events[0],storagePath:'../secret'}]},tenant),/storage path/);
 assert.throws(()=>validateInventory({...inventory,events:[inventory.events[0],inventory.events[0]]},tenant),/duplicate/);
 const a=await fixture(t),b=await fixture(t,{...inventory,checks:[{...inventory.checks[0],recordHash:'c'.repeat(64)}]});
 await assert.rejects(compareRestoredPackages(a.root,a.digest,b.root,b.digest),/inventory does not match/);
});

const safetyNames=["education_quiz_events","education_quiz_receipt_audits","education_quiz_localization_events","education_quiz_localizations","education_quiz_responses","education_quiz_sets",'safety_work_records','safety_work_events','participation_releases','participation_targets','participation_responses','participation_action_events','participation_action_originals','education_translation_candidates','education_translation_events','education_releases','training_drafts','worker_accounts','workers','safety_scenario_sets','safety_scenario_events','safety_scenario_receipt_audits','safety_scenario_reviewer_qualifications','safety_scenario_reviewer_events','safety_scenario_recheck_holds','safety_scenario_qualification_audits','safety_scenario_localizations','safety_scenario_localization_events','safety_scenario_language_qualifications','safety_scenario_language_events','safety_scenario_localization_receipt_audits','safety_scenario_localization_recheck_holds','safety_scenario_deployment_candidates','safety_scenario_deployment_events','safety_scenario_deployment_recheck_holds','worker_account_events','education_release_events','safety_scenario_worker_links','safety_scenario_worker_language_receipts'];
const safety={version:19,tenantId:tenant,capturedAt,tables:safetyNames.map((name,i)=>({name,count:i,digest:hash(name)}))};
async function safetyFixture(t,data=safety){
 const root=await mkdtemp(join(tmpdir(),'psi-safety-recovery-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const bytes=Buffer.from(JSON.stringify(data));await writeFile(join(root,'safety-inventory.json'),bytes);return {root,digest:hash(bytes)};
}
test('compares all supplemental safety tables independent of ordering and capture time',async t=>{
 const a=await safetyFixture(t),b=await safetyFixture(t,{...safety,capturedAt:'2026-12-10T11:10:00.000Z',tables:[...safety.tables].reverse()});
 const ok=await compareSafetyInventories(a.root,a.digest,b.root,b.digest);assert.equal(ok.status,'supplemental_safety_inventory_match');assert.equal(ok.databaseRestoreVerified,false);assert.equal(ok.tables.length,39);
 await assert.rejects(compareSafetyInventories(a.root,'0'.repeat(64),b.root,b.digest),/digest mismatch/);
});
test('rejects incomplete, duplicated, foreign or altered safety inventories',async t=>{
 assert.throws(()=>validateSafetyInventory({...safety,tables:safety.tables.slice(1)}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:1}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:2}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:3}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:4}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:5}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:6}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:7}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:8}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:9}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:10}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:11}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:12}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:13}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:14}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:15}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:16}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:18}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,version:17}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,tables:safety.tables.filter(t=>t.name!=='safety_scenario_worker_language_receipts')}),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...safety,tables:[safety.tables[0],...safety.tables.slice(0,-1)]}),/Invalid/);
 const a=await safetyFixture(t),b=await safetyFixture(t,{...safety,tables:safety.tables.map(x=>x.name==='participation_action_originals'?{...x,digest:'a'.repeat(64)}:x)});
 await assert.rejects(compareSafetyInventories(a.root,a.digest,b.root,b.digest),/inventory mismatch/);
 const foreign=await safetyFixture(t,{...safety,tenantId:id(99)});await assert.rejects(compareSafetyInventories(a.root,a.digest,foreign.root,foreign.digest),/inventory mismatch/);
});

const v20={...safety,version:20,tables:[...safety.tables,{name:'safety_scenario_assessment_requests',count:2,digest:hash('requests')},{name:'safety_scenario_assessment_decisions',count:3,digest:hash('decisions')}]};
test('explicit V20 preserves all 41 table identities without accepting a V19 downgrade',async t=>{
 const a=await safetyFixture(t,v20),b=await safetyFixture(t,{...v20,tables:[...v20.tables].reverse(),capturedAt:'2026-12-10T11:10:00.000Z'});
 const ok=await compareSafetyInventories(a.root,a.digest,b.root,b.digest,20);
 assert.equal(ok.tables.length,41);assert.equal(ok.databaseRestoreVerified,false);
 assert.equal(ok.tables.find(x=>x.name==='safety_scenario_assessment_decisions').count,3);
 await assert.rejects(compareSafetyInventories(a.root,a.digest,b.root,b.digest),/Invalid/);
 const old=await safetyFixture(t,safety);
 await assert.rejects(compareSafetyInventories(a.root,a.digest,old.root,old.digest,20),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...v20,tables:v20.tables.slice(0,-1)},20),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...v20,tables:[...v20.tables.slice(0,-1),v20.tables[0]]},20),/Invalid/);
 assert.throws(()=>validateSafetyInventory(v20,21),/Invalid/);
 assert.throws(()=>validateSafetyInventory(v20,23),/Unsupported/);
});
test('V20 refuses altered or missing lifecycle events even with a freshly pinned restored file',async t=>{
 const a=await safetyFixture(t,v20);
 for(const changed of [{count:2},{digest:hash('altered decision')}]){
  const b=await safetyFixture(t,{...v20,tables:v20.tables.map(x=>x.name==='safety_scenario_assessment_decisions'?{...x,...changed}:x)});
  await assert.rejects(compareSafetyInventories(a.root,a.digest,b.root,b.digest,20),/inventory mismatch/);
 }
});

test('V20 exporter retains byte-identical V19 evidence gates and table expressions',async()=>{
 const v19sql=await readFile(new URL('./export-psi-safety-recovery-inventory.sql',import.meta.url),'utf8');
 const v20sql=await readFile(new URL('./export-psi-safety-recovery-inventory-v20.sql',import.meta.url),'utf8');
 const guard='-- V20 adds the two immutable lifecycle tables';
 const scope='with scope as (select current_setting';
 const added=" union all\n select 'safety_scenario_assessment_requests'";
 const tail=")\nselect jsonb_build_object('version',20,";
 const i=v20sql.indexOf(guard),j=v20sql.indexOf(scope,i),k=v20sql.indexOf(added,j),l=v20sql.indexOf(tail,k);
 assert.ok(i>=0&&j>i&&k>j&&l>k);
 const normalized=(v20sql.slice(0,i)+v20sql.slice(j,k)+v20sql.slice(l)).replace("jsonb_build_object('version',20,","jsonb_build_object('version',19,").replace('export-psi-safety-recovery-inventory-v20.sql','export-psi-safety-recovery-inventory.sql');
 assert.equal(normalized,v19sql);
});

const v21={...v20,version:21,tables:[...v20.tables,{name:'safety_scenario_assessment_responses',count:1,digest:hash('original response')}]};
test('V21 compares all 42 tables and refuses version downgrade or missing originals',async t=>{
 const a=await safetyFixture(t,v21),b=await safetyFixture(t,{...v21,tables:[...v21.tables].reverse()});
 const ok=await compareSafetyInventories(a.root,a.digest,b.root,b.digest,21);
 assert.equal(ok.tables.length,42);assert.equal(ok.databaseRestoreVerified,false);
 assert.equal(ok.tables.find(x=>x.name==='safety_scenario_assessment_responses').count,1);
 await assert.rejects(compareSafetyInventories(a.root,a.digest,b.root,b.digest,20),/Invalid/);
 const old=await safetyFixture(t,v20);
 await assert.rejects(compareSafetyInventories(a.root,a.digest,old.root,old.digest,21),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...v21,tables:v21.tables.slice(0,-1)},21),/Invalid/);
 for(const patch of [{count:0},{digest:hash('coordinated altered response and digest')}]) {
  const changed=await safetyFixture(t,{...v21,tables:v21.tables.map(x=>x.name==='safety_scenario_assessment_responses'?{...x,...patch}:x)});
  await assert.rejects(compareSafetyInventories(a.root,a.digest,changed.root,changed.digest,21),/inventory mismatch/);
 }
});
test('V21 exporter preserves all V20 gates and table expressions byte-for-byte',async()=>{
 const v20sql=await readFile(new URL('./export-psi-safety-recovery-inventory-v20.sql',import.meta.url),'utf8');
 const v21sql=await readFile(new URL('./export-psi-safety-recovery-inventory-v21.sql',import.meta.url),'utf8');
 const i=v21sql.indexOf('-- V21 includes the immutable'),j=v21sql.indexOf('with scope as (select current_setting',i);
 const k=v21sql.indexOf(" union all\n select 'safety_scenario_assessment_responses'",j),l=v21sql.indexOf(")\nselect jsonb_build_object('version',21,",k);
 assert.ok(i>=0&&j>i&&k>j&&l>k);
 const normalized=(v21sql.slice(0,i)+v21sql.slice(j,k)+v21sql.slice(l)).replace("jsonb_build_object('version',21,","jsonb_build_object('version',20,").replace('export-psi-safety-recovery-inventory-v21.sql','export-psi-safety-recovery-inventory-v20.sql');
 assert.equal(normalized,v20sql);
});

const v22={...v21,version:22,tables:[...v21.tables,{name:'safety_scenario_assessment_authority_witnesses',count:7,digest:hash('authority witnesses')}]};
test('V22 strictly compares all 43 table identities including authority witnesses',async t=>{
 const a=await safetyFixture(t,v22),b=await safetyFixture(t,{...v22,tables:[...v22.tables].reverse()});
 const ok=await compareSafetyInventories(a.root,a.digest,b.root,b.digest,22);
 assert.equal(ok.tables.length,43);assert.equal(ok.databaseRestoreVerified,false);
 assert.equal(ok.tables.find(x=>x.name==='safety_scenario_assessment_authority_witnesses').count,7);
 const old=await safetyFixture(t,v21);
 await assert.rejects(compareSafetyInventories(a.root,a.digest,old.root,old.digest,22),/Invalid/);
 await assert.rejects(compareSafetyInventories(a.root,a.digest,b.root,b.digest,21),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...v22,tables:v22.tables.slice(0,-1)},22),/Invalid/);
 assert.throws(()=>validateSafetyInventory({...v22,tables:[...v22.tables.slice(0,-1),v22.tables[0]]},22),/Invalid/);
 for(const patch of [{count:6},{digest:hash('changed role and valid new digest')}]) {
  const changed=await safetyFixture(t,{...v22,tables:v22.tables.map(x=>x.name==='safety_scenario_assessment_authority_witnesses'?{...x,...patch}:x)});
  await assert.rejects(compareSafetyInventories(a.root,a.digest,changed.root,changed.digest,22),/inventory mismatch/);
 }
});
test('V22 exporter preserves all V21 gates and expressions byte-for-byte',async()=>{
 const v21sql=await readFile(new URL('./export-psi-safety-recovery-inventory-v21.sql',import.meta.url),'utf8');
 const v22sql=await readFile(new URL('./export-psi-safety-recovery-inventory-v22.sql',import.meta.url),'utf8');
 const i=v22sql.indexOf('-- V22 includes'),j=v22sql.indexOf('with scope as (select current_setting',i);
 const k=v22sql.indexOf(" union all\n select 'safety_scenario_assessment_authority_witnesses'",j),l=v22sql.indexOf(")\nselect jsonb_build_object('version',22,",k);
 assert.ok(i>=0&&j>i&&k>j&&l>k);
 const normalized=(v22sql.slice(0,i)+v22sql.slice(j,k)+v22sql.slice(l)).replace("jsonb_build_object('version',22,","jsonb_build_object('version',21,").replace('export-psi-safety-recovery-inventory-v22.sql','export-psi-safety-recovery-inventory-v21.sql');
 assert.equal(normalized,v21sql);
});

test('V22 opt-in runtime preserves legacy proof bodies except stricter lineage and exact event replay evidence',async()=>{
 const read=name=>readFile(new URL('../supabase/proposals/'+name,import.meta.url),'utf8');
 const [life,resp,strict]=await Promise.all([read('psi_enterprise_scenario_assessment_lifecycle_design.sql'),read('psi_enterprise_scenario_assessment_response_design.sql'),read('psi_enterprise_scenario_authority_runtime_design.sql')]);
 const extract=(s,name)=>{
  const pattern='function psi_enterprise_private.'+name+'(';
  const i=s.indexOf(pattern),j=s.indexOf('\nrevoke all on '+pattern,i);
  assert.ok(i>=0&&j>i);return s.slice(i,s.indexOf(';',j)+1);
 };
 for(const [source,name] of [[life,'scenario_assessment_lifecycle'],[life,'scenario_assessment_lifecycle_at'],[resp,'scenario_assessment_response_integrity']]){
  const original=extract(source,name);
  const normalized=extract(strict,name).replaceAll('scenario_assessment_lineage_authority_integrity(','scenario_assessment_lineage_integrity(').split('\n').filter(l=>!l.includes("raise exception 'Authority evidence unavailable'")).join('\n');
  assert.equal(normalized,original);
 }
 assert.ok(strict.includes('V22 authority witness prerequisites required'));
 assert.ok(!strict.includes('grant execute'));
});

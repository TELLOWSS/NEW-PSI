#!/usr/bin/env bash
# Synthetic CI-only PostgreSQL 16 dump/restore. Never accepts a database URL.
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${PSI_NATIVE_RESTORE_FIXTURE:-}" == 1 ]] || { echo 'Synthetic GitHub Actions restore only'; exit 1; }
[[ "${PSI_SYNTHETIC_PG_CONTAINER:-}" =~ ^[a-f0-9]{64}$ ]] || { echo 'Expected exact CI service container ID'; exit 1; }
[[ "$(docker inspect --format '{{.Config.Image}}' "$PSI_SYNTHETIC_PG_CONTAINER")" == postgres:16 ]] || { echo 'Unexpected CI service image'; exit 1; }
root="$(mktemp -d "${RUNNER_TEMP:?}/psi-native-restore.XXXXXX")"
trap 'rm -rf -- "$root"' EXIT
mkdir "$root/source" "$root/restored" "$root/negative" "$root/source-v20" "$root/restored-v20" "$root/negative-v20" "$root/source-v21" "$root/restored-v21" "$root/negative-v21" "$root/source-v22" "$root/restored-v22" "$root/negative-v22"
source_db=psi_concurrency_test
restore_db=psi_isolated_restore_test
tenant=e9400000-0000-4000-8000-000000000001
pg() { docker exec -i -e PGPASSWORD=psi_synthetic_only "$PSI_SYNTHETIC_PG_CONTAINER" "$@"; }
sql() { pg psql -X -qAt -v ON_ERROR_STOP=1 -U psi_concurrency_test -d "$1" "${@:2}"; }
export_inventory() { sql "$1" -v tenant_id="$tenant" < scripts/export-psi-safety-recovery-inventory.sql > "$2"; }
export_v20() { sql "$1" -v tenant_id="$tenant" < scripts/export-psi-safety-recovery-inventory-v20.sql > "$2"; }
export_v21() { sql "$1" -v tenant_id="$tenant" < scripts/export-psi-safety-recovery-inventory-v21.sql > "$2"; }
export_v22() { sql "$1" -v tenant_id="$tenant" < scripts/export-psi-safety-recovery-inventory-v22.sql > "$2"; }
hash_file() { sha256sum "$1" | cut -d' ' -f1; }
compare() {
 node scripts/verify-psi-recovery-package.mjs compare-safety "$1" "$2" "$3" "$4"
}
[[ "$(sql "$source_db" -c "select current_database()||':'||current_user||':'||current_setting('server_version_num')::int/10000")" == "psi_concurrency_test:psi_concurrency_test:16" ]]
[[ "$(sql "$source_db" -c "select count(*) from pg_database where datname='$restore_db'")" == 0 ]]
[[ "$(sql "$source_db" -c "select count(*) from psi_enterprise_private.safety_scenario_worker_language_receipts where tenant_id='$tenant'")" == 2 ]]
[[ "$(sql "$source_db" -c "select count(*) from psi_enterprise_private.participation_action_originals where tenant_id='$tenant'")" == 2 ]]
export_inventory "$source_db" "$root/source/safety-inventory.json"
source_hash="$(hash_file "$root/source/safety-inventory.json")"
export_v20 "$source_db" "$root/source-v20/safety-inventory.json"
source_v20_hash="$(hash_file "$root/source-v20/safety-inventory.json")"
export_v21 "$source_db" "$root/source-v21/safety-inventory.json"
source_v21_hash="$(hash_file "$root/source-v21/safety-inventory.json")"
export_v22 "$source_db" "$root/source-v22/safety-inventory.json"
source_v22_hash="$(hash_file "$root/source-v22/safety-inventory.json")"
# The seeded source is quiescent, with no writers. Capture the reference BEFORE dump.
pg pg_dump -U psi_concurrency_test -d "$source_db" --format=custom --no-password > "$root/database.dump"
[[ -s "$root/database.dump" ]]
dump_hash="$(hash_file "$root/database.dump")"
pg createdb -U psi_concurrency_test --template=template0 "$restore_db"
[[ "$(sql "$restore_db" -c "select (to_regnamespace('auth') is null and to_regclass('public.psi_tenants') is null)::int")" == 1 ]]
[[ "$(hash_file "$root/database.dump")" == "$dump_hash" ]]
pg pg_restore -U psi_concurrency_test -d "$restore_db" --exit-on-error --single-transaction --no-password < "$root/database.dump"
export_inventory "$restore_db" "$root/restored/safety-inventory.json"
restored_hash="$(hash_file "$root/restored/safety-inventory.json")"
compare "$root/source" "$source_hash" "$root/restored" "$restored_hash" > "$root/comparison.json"
node --input-type=module - "$root/comparison.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(r.status,'supplemental_safety_inventory_match');
assert.equal(r.tables.length,39);
assert.equal(r.tables.find(t=>t.name==='safety_scenario_worker_language_receipts').count,2);
assert.equal(r.tables.find(t=>t.name==='safety_scenario_worker_links').count,1);
assert.equal(r.tables.find(t=>t.name==='participation_action_originals').count,2);
assert.equal(r.databaseRestoreVerified,false); // Offline verifier deliberately never claims physical restore.
console.info('PASS native pg_dump/pg_restore into distinct database; V19 counts and digests match (39 tables; 2 receipts; 2 binary originals)');
JS
# Validate actual binary bytes independently on the two databases, not only row counts.
for db in "$source_db" "$restore_db"; do
 sql "$db" -c "select phase,octet_length(original),sha256,encode(sha256(original),'hex'),encode(original,'hex') from psi_enterprise_private.participation_action_originals where tenant_id='$tenant' order by phase" > "$root/$db-originals.txt"
done
cmp "$root/$source_db-originals.txt" "$root/$restore_db-originals.txt"
[[ "$(wc -l < "$root/$restore_db-originals.txt")" == 2 ]]
echo 'PASS restored risk evidence before/after binary bytes and digests identical'
# Compare private-table ACL and RLS flags and exact historical RPC results on both databases.
for db in "$source_db" "$restore_db"; do
 sql "$db" <<'SQL' > "$root/$db-proof.txt"
select relrowsecurity,relforcerowsecurity,has_table_privilege('authenticated',oid,'SELECT'),has_table_privilege('anon',oid,'SELECT') from pg_class where oid='psi_enterprise_private.safety_scenario_worker_language_receipts'::regclass;
select has_function_privilege('authenticated','psi_enterprise_private.scenario_worker_language_receipt_integrity(uuid)','EXECUTE');
select set_config('request.jwt.claim.sub',(select user_id::text from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id='e9400000-0000-4000-8000-000000000971'),false) \gset
set role authenticated;
select (public.psi_enterprise_scenario_worker_language_receipt('e9400000-0000-4000-8000-000000000961','e9400000-0000-4000-8000-000000000971','vi')-'checkedAt')::text;
select (public.psi_enterprise_scenario_worker_language_receipt('e9400000-0000-4000-8000-000000000961','e9400000-0000-4000-8000-000000000972','ko')-'checkedAt')::text;
reset role;
SQL
done
cmp "$root/$source_db-proof.txt" "$root/$restore_db-proof.txt"
grep -Fx 't|t|f|f' "$root/$restore_db-proof.txt" >/dev/null
grep -Fx 'f' "$root/$restore_db-proof.txt" >/dev/null
[[ "$(grep -c '"state": "received"' "$root/$restore_db-proof.txt")" == 2 ]]
# A different authenticated synthetic user must not confirm the worker's receipt.
for db in "$source_db" "$restore_db"; do
 if sql "$db" -v VERBOSITY=verbose <<'SQL' > "$root/$db-other.log" 2>&1
select set_config('request.jwt.claim.sub','e9400000-0000-4000-8000-000000000006',false) \gset
set role authenticated;
select public.psi_enterprise_scenario_worker_language_receipt('e9400000-0000-4000-8000-000000000961','e9400000-0000-4000-8000-000000000971','vi');
SQL
 then echo 'ERROR: another account received historical receipt'; exit 1
 fi
 grep -F '42501' "$root/$db-other.log" >/dev/null
done
echo 'PASS restored historical RPC, forced RLS, private helper ACL and other-account denial'
# The V20 source was independently captured before the same actual dump/restore.
export_v20 "$restore_db" "$root/restored-v20/safety-inventory.json"
restored_v20_hash="$(hash_file "$root/restored-v20/safety-inventory.json")"
node scripts/verify-psi-recovery-package.mjs compare-safety-v20 "$root/source-v20" "$source_v20_hash" "$root/restored-v20" "$restored_v20_hash" > "$root/comparison-v20.json"
node --input-type=module - "$root/comparison-v20.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(r.status,'supplemental_safety_inventory_match');
assert.equal(r.tables.length,41);
assert.equal(r.tables.find(t=>t.name==='safety_scenario_assessment_requests').count,2);
assert.equal(r.tables.find(t=>t.name==='safety_scenario_assessment_decisions').count,3);
assert.equal(r.databaseRestoreVerified,false);
console.info('PASS native V20 restore: 41 tables, two assessment requests and three decision events match');
JS
for db in "$source_db" "$restore_db"; do
 sql "$db" <<'SQL' > "$root/$db-v20-proof.txt"
select psi_enterprise_private.scenario_assessment_lineage_integrity('e9400000-0000-4000-8000-000000000982',128);
select count(*) from psi_enterprise_private.safety_scenario_assessment_access_design;
select relname,relrowsecurity,relforcerowsecurity,has_table_privilege('authenticated',oid,'SELECT'),has_table_privilege('anon',oid,'SELECT'),has_table_privilege('service_role',oid,'SELECT') from pg_class where oid in ('psi_enterprise_private.safety_scenario_assessment_requests'::regclass,'psi_enterprise_private.safety_scenario_assessment_decisions'::regclass) order by relname;
select has_function_privilege('authenticated','psi_enterprise_private.scenario_assessment_lineage_integrity(uuid,int)','EXECUTE');
SQL
done
cmp "$root/$source_db-v20-proof.txt" "$root/$restore_db-v20-proof.txt"
grep -Fx 't' "$root/$restore_db-v20-proof.txt" >/dev/null
grep -Fx '0' "$root/$restore_db-v20-proof.txt" >/dev/null
grep -Fx 'safety_scenario_assessment_requests|t|t|f|f|f' "$root/$restore_db-v20-proof.txt" >/dev/null
grep -Fx 'safety_scenario_assessment_decisions|t|t|f|f|f' "$root/$restore_db-v20-proof.txt" >/dev/null
grep -Fx 'f' "$root/$restore_db-v20-proof.txt" >/dev/null
echo 'PASS restored V20 historical lineage, forced RLS and direct API denial'
# V21: independently pinned source predates the same physical dump.
export_v21 "$restore_db" "$root/restored-v21/safety-inventory.json"
restored_v21_hash="$(hash_file "$root/restored-v21/safety-inventory.json")"
node scripts/verify-psi-recovery-package.mjs compare-safety-v21 "$root/source-v21" "$source_v21_hash" "$root/restored-v21" "$restored_v21_hash" > "$root/comparison-v21.json"
node --input-type=module - "$root/comparison-v21.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(r.tables.length,42);assert.equal(r.databaseRestoreVerified,false);
assert.equal(r.tables.find(t=>t.name==='safety_scenario_assessment_responses').count,1);
console.info('PASS native V21 restore: 42 tables and one immutable assessment response match');
JS
for db in "$source_db" "$restore_db"; do
 sql "$db" <<'SQL' > "$root/$db-v21-proof.txt"
select psi_enterprise_private.scenario_assessment_response_integrity('e9400000-0000-4000-8000-000000000991');
select relrowsecurity,relforcerowsecurity,has_table_privilege('authenticated',oid,'SELECT'),has_table_privilege('anon',oid,'SELECT'),has_table_privilege('service_role',oid,'SELECT') from pg_class where oid='psi_enterprise_private.safety_scenario_assessment_responses'::regclass;
select has_function_privilege('authenticated','psi_enterprise_private.scenario_assessment_response_receipt_exact(uuid,uuid,jsonb,jsonb)','EXECUTE');
select set_config('request.jwt.claim.sub',(select user_id::text from psi_enterprise_private.safety_scenario_assessment_responses where request_id='e9400000-0000-4000-8000-000000000991'),false) \gset
select (psi_enterprise_private.scenario_assessment_response_receipt_exact(grant_id,request_id,pin,decisions)-'checkedAt')::text from psi_enterprise_private.safety_scenario_assessment_responses where request_id='e9400000-0000-4000-8000-000000000991';
SQL
done
cmp "$root/$source_db-v21-proof.txt" "$root/$restore_db-v21-proof.txt"
grep -Fx 't' "$root/$restore_db-v21-proof.txt" >/dev/null
grep -Fx 't|t|f|f|f' "$root/$restore_db-v21-proof.txt" >/dev/null
grep -Fx 'f' "$root/$restore_db-v21-proof.txt" >/dev/null
grep -F '"state": "received"' "$root/$restore_db-v21-proof.txt" >/dev/null
echo 'PASS restored V21 historical response receipt, forced RLS and private helper ACL'
# The restored private receipt helper must deny a different account even when
# invoked by the privileged synthetic harness with a forged identity claim.
for db in "$source_db" "$restore_db"; do
 if sql "$db" -v VERBOSITY=verbose <<'SQL' > "$root/$db-v21-other.log" 2>&1
select set_config('request.jwt.claim.sub','e9400000-0000-4000-8000-000000000006',false) \gset
select psi_enterprise_private.scenario_assessment_response_receipt_exact(grant_id,request_id,pin,decisions) from psi_enterprise_private.safety_scenario_assessment_responses where request_id='e9400000-0000-4000-8000-000000000991';
SQL
 then echo 'ERROR: another account received historical response receipt'; exit 1
 fi
 grep -F '42501' "$root/$db-v21-other.log" >/dev/null
done
echo 'PASS restored V21 other-account historical response receipt denied'
# V22 positive proof and negative cases run before the existing V21 corruption.
export_v22 "$restore_db" "$root/restored-v22/safety-inventory.json"
node scripts/verify-psi-recovery-package.mjs compare-safety-v22 "$root/source-v22" "$source_v22_hash" "$root/restored-v22" "$(hash_file "$root/restored-v22/safety-inventory.json")" > "$root/comparison-v22.json"
node --input-type=module - "$root/comparison-v22.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(r.tables.length,43);assert.equal(r.databaseRestoreVerified,false);
assert.equal(r.tables.find(t=>t.name==='safety_scenario_assessment_authority_witnesses').count,7);
console.info('PASS native V22 restore: 43 tables and seven authority witnesses match');
JS
for db in "$source_db" "$restore_db"; do
 sql "$db" <<'SQL' > "$root/$db-v22-proof.txt"
select psi_enterprise_private.scenario_assessment_lineage_authority_integrity('e9400000-0000-4000-8000-000000000982',128);
select relrowsecurity,relforcerowsecurity,has_table_privilege('authenticated',oid,'SELECT'),has_table_privilege('anon',oid,'SELECT'),has_table_privilege('service_role',oid,'SELECT') from pg_class where oid='psi_enterprise_private.safety_scenario_assessment_authority_witnesses'::regclass;
select has_function_privilege('authenticated','psi_enterprise_private.scenario_assessment_lineage_authority_integrity(uuid,int)','EXECUTE'),has_function_privilege('service_role','psi_enterprise_private.scenario_authority_witness_capture(uuid,text,uuid,text,uuid,timestamptz)','EXECUTE');
select operation_kind,subject_kind,manager_role,count(*) from psi_enterprise_private.safety_scenario_assessment_authority_witnesses group by 1,2,3 order by 1,2,3;
SQL
done
cmp "$root/$source_db-v22-proof.txt" "$root/$restore_db-v22-proof.txt"
grep -Fx 't' "$root/$restore_db-v22-proof.txt" >/dev/null
grep -Fx 't|t|f|f|f' "$root/$restore_db-v22-proof.txt" >/dev/null
grep -Fx 'f|f' "$root/$restore_db-v22-proof.txt" >/dev/null
echo 'PASS restored V22 whole-lineage authority evidence, forced RLS and private ACL'
# Local corruption is invalid even with intact lifecycle rows.
sql "$restore_db" -c "update psi_enterprise_private.safety_scenario_assessment_authority_witnesses set digest=repeat('0',64) where request_id='e9400000-0000-4000-8000-000000000981' and operation_kind='submit'" >/dev/null
if export_v22 "$restore_db" "$root/negative-v22/tampered.json" 2>"$root/v22-tamper.log"; then
 echo 'ERROR: invalid authority digest accepted'; exit 1
fi
grep -F 'Assessment authority witness integrity mismatch' "$root/v22-tamper.log" >/dev/null
# A valid alternate role with matching digest may be internally consistent.
# Independently pinned source must still reject it.
sql "$restore_db" <<'SQL' >/dev/null
update psi_enterprise_private.safety_scenario_assessment_authority_witnesses set manager_role='owner' where request_id='e9400000-0000-4000-8000-000000000981' and operation_kind='submit';
update psi_enterprise_private.safety_scenario_assessment_authority_witnesses w set digest=psi_enterprise_private.scenario_authority_witness_digest(w) where request_id='e9400000-0000-4000-8000-000000000981' and operation_kind='submit';
SQL
export_v22 "$restore_db" "$root/negative-v22/safety-inventory.json"
if node scripts/verify-psi-recovery-package.mjs compare-safety-v22 "$root/source-v22" "$source_v22_hash" "$root/negative-v22" "$(hash_file "$root/negative-v22/safety-inventory.json")" > "$root/v22-coordinated.log" 2>&1; then
 echo 'ERROR: coordinated authority role and digest change accepted'; exit 1
fi
grep -F 'Restored supplemental safety inventory mismatch' "$root/v22-coordinated.log" >/dev/null
sql "$restore_db" -c "delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id='e9400000-0000-4000-8000-000000000981' and operation_kind='submit'" >/dev/null
if export_v22 "$restore_db" "$root/negative-v22/missing.json" 2>"$root/v22-missing.log"; then
 echo 'ERROR: missing ancestor witness accepted'; exit 1
fi
grep -F 'Assessment authority witness integrity mismatch' "$root/v22-missing.log" >/dev/null
export_v22 "$source_db" "$root/source-v22/recheck.json"
node --input-type=module - "$root/source-v22/safety-inventory.json" "$root/source-v22/recheck.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [a,b]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
assert.equal(a.tenantId,b.tenantId);assert.deepEqual(a.tables,b.tables);
JS
[[ "$(hash_file "$root/database.dump")" == "$dump_hash" ]]
echo 'PASS V22 witness digest tamper, missing ancestor witness and coordinated role change rejected; source and dump unchanged'
# Clear the additional FK dependents only in the disposable damaged restore.
sql "$restore_db" -c "delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses" >/dev/null
# Digest alone: local history gate must reject. Changed valid answer plus matching
# digest may be locally consistent; independent source comparison must reject.
sql "$restore_db" -c "update psi_enterprise_private.safety_scenario_assessment_responses set response_hash=repeat('0',64)" >/dev/null
if export_v21 "$restore_db" "$root/negative-v21/tampered.json" 2>"$root/v21-tamper.log"; then
 echo 'ERROR: invalid response digest accepted'; exit 1
fi
grep -F 'Assessment response historical integrity mismatch' "$root/v21-tamper.log" >/dev/null
sql "$restore_db" <<'SQL' >/dev/null
update psi_enterprise_private.safety_scenario_assessment_responses set decisions=jsonb_set(decisions,'{0}',jsonb_build_object('code',decisions->0->>'code','state','declined'));
update psi_enterprise_private.safety_scenario_assessment_responses set response_hash=encode(sha256(convert_to(jsonb_build_object('pin',pin,'requestId',request_id,'decisions',decisions)::text,'UTF8')),'hex');
SQL
export_v21 "$restore_db" "$root/negative-v21/safety-inventory.json"
if node scripts/verify-psi-recovery-package.mjs compare-safety-v21 "$root/source-v21" "$source_v21_hash" "$root/negative-v21" "$(hash_file "$root/negative-v21/safety-inventory.json")" > "$root/v21-coordinated.log" 2>&1; then
 echo 'ERROR: coordinated response and digest change accepted'; exit 1
fi
grep -F 'Restored supplemental safety inventory mismatch' "$root/v21-coordinated.log" >/dev/null
# Remove only synthetic restored response, clearing FK before the prior V20 negatives.
sql "$restore_db" -c "delete from psi_enterprise_private.safety_scenario_assessment_responses" >/dev/null
export_v21 "$restore_db" "$root/negative-v21/safety-inventory.json"
if node scripts/verify-psi-recovery-package.mjs compare-safety-v21 "$root/source-v21" "$source_v21_hash" "$root/negative-v21" "$(hash_file "$root/negative-v21/safety-inventory.json")" > "$root/v21-missing.log" 2>&1; then
 echo 'ERROR: missing response accepted'; exit 1
fi
grep -F 'Restored supplemental safety inventory mismatch' "$root/v21-missing.log" >/dev/null
export_v21 "$source_db" "$root/source-v21/recheck.json"
node --input-type=module - "$root/source-v21/safety-inventory.json" "$root/source-v21/recheck.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [a,b]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
assert.equal(a.tenantId,b.tenantId);assert.deepEqual(a.tables,b.tables);
JS
[[ "$(hash_file "$root/database.dump")" == "$dump_hash" ]]
echo 'PASS V21 digest tamper, coordinated response and digest change, and missing original rejected; source and dump unchanged'
# A missing latest approval may look like a legitimate pending request. The independently
# pinned source inventory, not the lineage validator alone, must reject that loss.
sql "$restore_db" -c "delete from psi_enterprise_private.safety_scenario_assessment_decisions where event_id='e9400000-0000-4000-8000-000000000985'" >/dev/null
export_v20 "$restore_db" "$root/negative-v20/safety-inventory.json"
if node scripts/verify-psi-recovery-package.mjs compare-safety-v20 "$root/source-v20" "$source_v20_hash" "$root/negative-v20" "$(hash_file "$root/negative-v20/safety-inventory.json")" > "$root/v20-missing.log" 2>&1; then
 echo 'ERROR: missing restored approval accepted'; exit 1
fi
grep -F 'Restored supplemental safety inventory mismatch' "$root/v20-missing.log" >/dev/null
sql "$restore_db" -c "update psi_enterprise_private.safety_scenario_assessment_decisions set occurred_at=clock_timestamp()+interval '1 day' where event_id='e9400000-0000-4000-8000-000000000984'" >/dev/null
if export_v20 "$restore_db" "$root/negative-v20/tampered.json" 2>"$root/v20-tamper.log"; then
 echo 'ERROR: tampered ancestor withdrawal accepted'; exit 1
fi
grep -F 'Assessment lifecycle lineage mismatch' "$root/v20-tamper.log" >/dev/null
export_v20 "$source_db" "$root/source-v20/recheck.json"
node --input-type=module - "$root/source-v20/safety-inventory.json" "$root/source-v20/recheck.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [a,b]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
assert.equal(a.tenantId,b.tenantId);assert.deepEqual(a.tables,b.tables);
JS
[[ "$(hash_file "$root/database.dump")" == "$dump_hash" ]]
echo 'PASS V20 missing approval and ancestor chronology tamper rejected; source and dump unchanged'
# Remove the synthetic lifecycle dependents ONLY from the already-damaged restored copy
# before the pre-existing V19 receipt deletion test (FK restrict otherwise applies).
sql "$restore_db" -c "delete from psi_enterprise_private.safety_scenario_assessment_decisions; delete from psi_enterprise_private.safety_scenario_assessment_requests where id='e9400000-0000-4000-8000-000000000982'; delete from psi_enterprise_private.safety_scenario_assessment_requests where id='e9400000-0000-4000-8000-000000000981'" >/dev/null
# Destroy only a synthetic restored row: inventory still exports but comparison must reject.
sql "$restore_db" -c "delete from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id='e9400000-0000-4000-8000-000000000972'" >/dev/null
export_inventory "$restore_db" "$root/negative/safety-inventory.json"
negative_hash="$(hash_file "$root/negative/safety-inventory.json")"
if compare "$root/source" "$source_hash" "$root/negative" "$negative_hash" > "$root/negative.log" 2>&1; then
 echo 'ERROR: missing restored row accepted'; exit 1
fi
grep -F 'Restored supplemental safety inventory mismatch' "$root/negative.log" >/dev/null
# Backdate remaining receipt to QR expiry: exporter itself must reject.
sql "$restore_db" -c "update psi_enterprise_private.safety_scenario_worker_language_receipts r set recorded_at=l.expires_at from psi_enterprise_private.safety_scenario_worker_links l where r.access_id=l.id and r.request_id='e9400000-0000-4000-8000-000000000971'" >/dev/null
if export_inventory "$restore_db" "$root/negative/tampered.json" 2>"$root/tamper.log"; then
 echo 'ERROR: tampered restored receipt accepted'; exit 1
fi
grep -F 'Worker language receipt evidence mismatch' "$root/tamper.log" >/dev/null
# The original remains independently unchanged, apart from capture timestamp.
export_inventory "$source_db" "$root/source/recheck.json"
node --input-type=module - "$root/source/safety-inventory.json" "$root/source/recheck.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [a,b]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
assert.equal(a.tenantId,b.tenantId);assert.deepEqual(a.tables,b.tables);
JS
[[ "$(hash_file "$root/database.dump")" == "$dump_hash" ]]
echo 'PASS restored deletion and chronology tamper rejected; source and dump unchanged'
# Only after every positive and negative assertion passes, publish non-sensitive synthetic evidence.
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
 node --input-type=module - "$root/comparison-v20.json" "$GITHUB_STEP_SUMMARY" <<'JS'
import {readFileSync,appendFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
appendFileSync(process.argv[3],[
 '## Synthetic V20 lifecycle restore — PASS',
 '- 41-table fingerprint: '+r.fingerprint,
 '- Source and restored inventory SHA-256: '+r.sourceInventorySha256+' / '+r.restoredInventorySha256,
 '- Two requests, three events; lineage/ACL verified; missing approval and ancestor tamper rejected.',
 ''
].join('\n')+'\n');
JS
 node --input-type=module - "$root/comparison.json" "$GITHUB_STEP_SUMMARY" "$dump_hash" <<'JS'
import {readFileSync,appendFileSync} from 'node:fs';
const [file,summary,dump]=process.argv.slice(2);
const r=JSON.parse(readFileSync(file,'utf8'));
const rows=r.tables.reduce((sum,t)=>sum+t.count,0),nonempty=r.tables.filter(t=>t.count>0).length;
appendFileSync(summary,[
 '## Synthetic PostgreSQL 16 independent restore — PASS',
 '',
 '- Workflow commit: '+process.env.GITHUB_SHA,
 '- Archive SHA-256: '+dump,
 '- V19 comparison fingerprint: '+r.fingerprint,
 '- Source and restored inventory SHA-256: '+r.sourceInventorySha256+' / '+r.restoredInventorySha256,
 '- Compared tables: 39; nonempty: '+nonempty+'; total rows: '+rows,
 '- Two exact historical receipts and two binary risk originals preserved.',
 '- Forced RLS, private helper ACL and other-account denial preserved.',
 '- Restored deletion and chronology tamper rejected; original and dump unchanged.',
 '- Scope: separate database on the same isolated CI service; no production or Supabase Storage restore.',
 ''
].join('\n'));
JS
fi


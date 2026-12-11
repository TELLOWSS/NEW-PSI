#!/usr/bin/env bash
# Synthetic CI-only PostgreSQL 16 dump/restore. Never accepts a database URL.
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${PSI_NATIVE_RESTORE_FIXTURE:-}" == 1 ]] || { echo 'Synthetic GitHub Actions restore only'; exit 1; }
[[ "${PSI_SYNTHETIC_PG_CONTAINER:-}" =~ ^[a-f0-9]{64}$ ]] || { echo 'Expected exact CI service container ID'; exit 1; }
[[ "$(docker inspect --format '{{.Config.Image}}' "$PSI_SYNTHETIC_PG_CONTAINER")" == postgres:16 ]] || { echo 'Unexpected CI service image'; exit 1; }
root="$(mktemp -d "${RUNNER_TEMP:?}/psi-native-restore.XXXXXX")"
trap 'rm -rf -- "$root"' EXIT
mkdir "$root/source" "$root/restored" "$root/negative"
source_db=psi_concurrency_test
restore_db=psi_isolated_restore_test
tenant=e9400000-0000-4000-8000-000000000001
pg() { docker exec -i -e PGPASSWORD=psi_synthetic_only "$PSI_SYNTHETIC_PG_CONTAINER" "$@"; }
sql() { pg psql -X -qAt -v ON_ERROR_STOP=1 -U psi_concurrency_test -d "$1" "${@:2}"; }
export_inventory() { sql "$1" -v tenant_id="$tenant" < scripts/export-psi-safety-recovery-inventory.sql > "$2"; }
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


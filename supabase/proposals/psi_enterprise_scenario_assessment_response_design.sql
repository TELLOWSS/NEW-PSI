-- PHASE 05-7C6C1: private, isolated response original and receipt design.
-- No API grants, route, UI, production migration, scoring or assessment activation.
-- Requires the C6B2 lifecycle design. Apply only to the disposable synthetic fixture.
create table psi_enterprise_private.safety_scenario_assessment_responses(
 request_id uuid primary key,
 grant_id uuid not null references psi_enterprise_private.safety_scenario_assessment_requests(id) on delete restrict,
 language_receipt_id uuid not null references psi_enterprise_private.safety_scenario_worker_language_receipts(request_id) on delete restrict,
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,candidate_id uuid not null,worker_id uuid not null,
 user_id uuid not null references auth.users(id),account_revision int not null,
 pin jsonb not null check(jsonb_typeof(pin)='object'),
 decisions jsonb not null check(jsonb_typeof(decisions)='array' and jsonb_array_length(decisions) between 1 and 20),
 response_hash text not null check(response_hash~'^[a-f0-9]{64}$'),
 recorded_at timestamptz not null check(isfinite(recorded_at)),
 unique(tenant_id,release_id,candidate_id,worker_id),
 foreign key(tenant_id,site_id,release_id,candidate_id,worker_id,grant_id) references psi_enterprise_private.safety_scenario_assessment_requests(tenant_id,site_id,release_id,candidate_id,worker_id,id) on delete restrict
);
alter table psi_enterprise_private.safety_scenario_assessment_responses enable row level security;
alter table psi_enterprise_private.safety_scenario_assessment_responses force row level security;
revoke all on psi_enterprise_private.safety_scenario_assessment_responses from public,anon,authenticated,service_role;

-- Server-derived, exact material version; never trust a client-supplied scope.
create function psi_enterprise_private.scenario_assessment_response_pin(r psi_enterprise_private.safety_scenario_worker_language_receipts) returns jsonb
language sql immutable security invoker set search_path='' as $fn$
 select jsonb_build_object('candidateId',r.candidate_id,'languageReceiptId',r.request_id,'snapshotHash',r.snapshot_hash,'sourceHash',r.source_hash,'rubricHash',r.rubric_hash)||r.material_pin
$fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_pin(psi_enterprise_private.safety_scenario_worker_language_receipts) from public,anon,authenticated,service_role;

-- Complete explicit decisions only. Declined is a valid explicit state, not an
-- incorrect answer; omitted is a draft and must not become a confirmed original.
-- Normalize order to approved opportunities, without inspecting correctness.
create function psi_enterprise_private.scenario_assessment_response_decisions(p_dimension text,p_rubric jsonb,p_decisions jsonb) returns jsonb
language plpgsql immutable security invoker set search_path='' as $fn$
declare item jsonb; op jsonb; result jsonb:='[]'::jsonb; seen text[]:=array[]::text[];
begin
 if not psi_enterprise_private.validate_safety_scenario(p_dimension,p_rubric) or jsonb_typeof(p_decisions) is distinct from 'array' or octet_length(p_decisions::text)>20000 then return null;end if;
 if jsonb_array_length(p_decisions)<>jsonb_array_length(p_rubric->'opportunities') then return null;end if;
 for item in select value from jsonb_array_elements(p_decisions) loop
  if jsonb_typeof(item) is distinct from 'object' then return null;end if;
  if jsonb_typeof(item->'code') is distinct from 'string' or item->>'code'=any(seen) then return null;end if;
  select value into op from jsonb_array_elements(p_rubric->'opportunities') where value->>'code'=item->>'code';
  if not found then return null;end if;
  seen:=array_append(seen,item->>'code');
  if item->>'state'='selected' then
   if (select count(*) from jsonb_object_keys(item))<>3 or not(item ?& array['code','state','index']) or jsonb_typeof(item->'index') is distinct from 'number' or item->>'index' !~ '^[0-3]$' then return null;end if;
   if (item->>'index')::int>=jsonb_array_length(op->'choices') then return null;end if;
  elsif item->>'state'='declined' then
   if (select count(*) from jsonb_object_keys(item))<>2 or not(item ?& array['code','state']) then return null;end if;
  else return null;end if;
 end loop;
 for op in select value from jsonb_array_elements(p_rubric->'opportunities') loop
  select value into item from jsonb_array_elements(p_decisions) where value->>'code'=op->>'code';
  if not found then return null;end if;
  result:=result||jsonb_build_array(item);
 end loop;
 return result;
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_decisions(text,jsonb,jsonb) from public,anon,authenticated,service_role;

-- Integrity of the immutable original as of its recorded time; later normal
-- withdrawal does not erase history. Current identity is separately verified.
create function psi_enterprise_private.scenario_assessment_response_integrity(p_request uuid) returns boolean
language sql security invoker set search_path='' set timezone='UTC' as $fn$
 select exists(
  select 1 from psi_enterprise_private.safety_scenario_assessment_responses x
  join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=x.grant_id and q.language_receipt_id=x.language_receipt_id and q.tenant_id=x.tenant_id and q.site_id=x.site_id and q.release_id=x.release_id and q.candidate_id=x.candidate_id and q.worker_id=x.worker_id
  join psi_enterprise_private.safety_scenario_worker_language_receipts r on r.request_id=x.language_receipt_id and r.tenant_id=x.tenant_id and r.site_id=x.site_id and r.release_id=x.release_id and r.candidate_id=x.candidate_id and r.worker_id=x.worker_id and r.user_id=x.user_id and r.account_revision=x.account_revision and r.snapshot_hash=q.snapshot_hash
  join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=x.tenant_id and c.site_id=x.site_id and c.release_id=x.release_id and c.id=x.candidate_id and c.snapshot_hash=q.snapshot_hash
  join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=c.tenant_id and s.release_id=c.release_id and s.id=c.scenario_id and s.rubric_hash=r.rubric_hash
  join psi_enterprise_private.safety_scenario_assessment_decisions e on e.request_id=q.id and e.revision=1 and e.action='approve' and e.actor_id<>q.requested_by and e.actor_id<>r.user_id
  where x.request_id=p_request and x.recorded_at>=q.starts_at and x.recorded_at<q.ends_at and x.recorded_at<=clock_timestamp()
   and e.occurred_at>=q.requested_at and e.occurred_at<q.starts_at
   and not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions z where z.request_id=q.id and z.action='revoke' and z.occurred_at<=x.recorded_at)
   and psi_enterprise_private.scenario_assessment_lineage_integrity(q.id,128)
   and psi_enterprise_private.scenario_assessment_history_at(r.request_id,x.recorded_at)
   and x.pin=psi_enterprise_private.scenario_assessment_response_pin(r)
   and x.decisions=psi_enterprise_private.scenario_assessment_response_decisions(c.dimension,s.rubric,x.decisions)
   and x.response_hash=encode(pg_catalog.sha256(convert_to(jsonb_build_object('pin',x.pin,'requestId',x.request_id,'decisions',x.decisions)::text,'UTF8')),'hex')
 )
$fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_integrity(uuid) from public,anon,authenticated,service_role;

-- Private real-clock synthetic command. The caller cannot supply an identity or time.
-- A single confirmed original per deployment candidate and worker is a pilot policy
-- proposal; no reassessment or overwrite is implemented.
create function psi_enterprise_private.scenario_assessment_response_write(p_grant uuid,p_request uuid,p_pin jsonb,p_decisions jsonb) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 x psi_enterprise_private.safety_scenario_assessment_responses%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 s psi_enterprise_private.safety_scenario_sets%rowtype;
 proof jsonb; pin jsonb; normalized jsonb; digest text; checked timestamptz;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_grant is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_request is null or jsonb_typeof(p_pin) is distinct from 'object' or octet_length(p_pin::text)>4000 then raise exception 'Invalid response' using errcode='22023';end if;
 -- The current proof acquires the tenant lock, rechecks the entire chain and
 -- closes the window if validation takes until expiry. Keep its locks through insert.
 proof:=psi_enterprise_private.scenario_assessment_lifecycle_design(p_grant);
 if proof->>'state' is distinct from 'design_only' then return unavailable;end if;
 select * into q from psi_enterprise_private.safety_scenario_assessment_requests where id=p_grant;
 select * into r from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=q.language_receipt_id and user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select * into c from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=q.tenant_id and release_id=q.release_id and id=q.candidate_id;
 select * into s from psi_enterprise_private.safety_scenario_sets where tenant_id=c.tenant_id and release_id=c.release_id and id=c.scenario_id and rubric_hash=r.rubric_hash;
 pin:=psi_enterprise_private.scenario_assessment_response_pin(r);
 if p_pin is distinct from pin then raise exception 'Material version conflict' using errcode='40001';end if;
 normalized:=psi_enterprise_private.scenario_assessment_response_decisions(c.dimension,s.rubric,p_decisions);
 if normalized is null then raise exception 'Incomplete or invalid decisions' using errcode='22023';end if;
 digest:=encode(pg_catalog.sha256(convert_to(jsonb_build_object('pin',pin,'requestId',p_request,'decisions',normalized)::text,'UTF8')),'hex');
 select * into x from psi_enterprise_private.safety_scenario_assessment_responses where request_id=p_request;
 checked:=clock_timestamp();
 if checked<q.starts_at or checked>=q.ends_at then return unavailable;end if;
 if found then
  if x.grant_id<>q.id or x.user_id<>actor or x.pin is distinct from pin or x.decisions is distinct from normalized or x.response_hash<>digest or not psi_enterprise_private.scenario_assessment_response_integrity(x.request_id) then raise exception 'Response request conflict' using errcode='40001';end if;
 else
  if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_responses z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.candidate_id=q.candidate_id and z.worker_id=q.worker_id) then raise exception 'Original already recorded' using errcode='40001';end if;
  checked:=clock_timestamp();
  if checked<q.starts_at or checked>=q.ends_at then return unavailable;end if;
  insert into psi_enterprise_private.safety_scenario_assessment_responses(request_id,grant_id,language_receipt_id,tenant_id,site_id,release_id,candidate_id,worker_id,user_id,account_revision,pin,decisions,response_hash,recorded_at)
  values(p_request,q.id,r.request_id,q.tenant_id,q.site_id,q.release_id,q.candidate_id,q.worker_id,actor,r.account_revision,pin,normalized,digest,checked) returning * into x;
 end if;
 -- A late replay is not a new ACK. A late insert raises so the statement
 -- rolls back rather than leaving an original behind while claiming unavailable.
 if clock_timestamp()>=q.ends_at then
  raise exception 'Response window ended' using errcode='40001';
 end if;
 return jsonb_build_object('state','recorded','requestId',x.request_id,'grantId',x.grant_id,'responseHash',x.response_hash,'recordedAt',x.recorded_at,'assessmentEnabled',false);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_write(uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;

-- Historical confirmation takes the exact original digest, not merely a UUID.
-- Uses the existing current-identity language receipt check, not current eligibility.
create function psi_enterprise_private.scenario_assessment_response_receipt(p_grant uuid,p_request uuid,p_hash text) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 x psi_enterprise_private.safety_scenario_assessment_responses%rowtype;
 proof jsonb; received timestamptz;
begin
 if actor is null or p_grant is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_request is null or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid response receipt' using errcode='22023';end if;
 select g.* into q from psi_enterprise_private.safety_scenario_assessment_requests g join psi_enterprise_private.safety_scenario_worker_language_receipts y on y.request_id=g.language_receipt_id and y.user_id=actor where g.id=p_grant;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(q.tenant_id::text,0));
 select * into r from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=q.language_receipt_id and user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 proof:=psi_enterprise_private.scenario_worker_language_receipt(r.access_id,r.request_id,r.language);
 if proof->>'state'='received' then
  select * into x from psi_enterprise_private.safety_scenario_assessment_responses where request_id=p_request and grant_id=q.id and user_id=actor and language_receipt_id=r.request_id and response_hash=p_hash;
  if found and psi_enterprise_private.scenario_assessment_response_integrity(x.request_id) then received:=x.recorded_at;end if;
 end if;
 return jsonb_build_object('state',case when received is null then 'not_confirmed' else 'received' end,'requestId',p_request,'grantId',p_grant,'responseHash',p_hash,'recordedAt',received,'checkedAt',clock_timestamp(),'verification','self_exact_historical','assessmentEnabled',false);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_receipt(uuid,uuid,text) from public,anon,authenticated,service_role;


-- Lost ACK: the worker may know only their original request, pin and decisions,
-- not the server's JSONB digest. Reconstruct that digest on the server and then
-- use the same exact historical receipt gate. Never create a new response.
create function psi_enterprise_private.scenario_assessment_response_receipt_exact(p_grant uuid,p_request uuid,p_pin jsonb,p_decisions jsonb) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 s psi_enterprise_private.safety_scenario_sets%rowtype;
 pin jsonb; normalized jsonb; digest text; proof jsonb;
begin
 if actor is null or p_grant is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_request is null or jsonb_typeof(p_pin) is distinct from 'object' or octet_length(p_pin::text)>4000 then raise exception 'Invalid response receipt' using errcode='22023';end if;
 select g.* into q from psi_enterprise_private.safety_scenario_assessment_requests g join psi_enterprise_private.safety_scenario_worker_language_receipts x on x.request_id=g.language_receipt_id and x.user_id=actor where g.id=p_grant;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(q.tenant_id::text,0));
 select * into r from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=q.language_receipt_id and user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 proof:=psi_enterprise_private.scenario_worker_language_receipt(r.access_id,r.request_id,r.language);
 if proof->>'state' is distinct from 'received' then
  return jsonb_build_object('state','not_confirmed','requestId',p_request,'grantId',p_grant,'recordedAt',null,'checkedAt',clock_timestamp(),'verification','self_exact_historical','assessmentEnabled',false);
 end if;
 select * into c from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=q.tenant_id and release_id=q.release_id and id=q.candidate_id;
 select * into s from psi_enterprise_private.safety_scenario_sets where tenant_id=c.tenant_id and release_id=c.release_id and id=c.scenario_id and rubric_hash=r.rubric_hash;
 pin:=psi_enterprise_private.scenario_assessment_response_pin(r);
 normalized:=psi_enterprise_private.scenario_assessment_response_decisions(c.dimension,s.rubric,p_decisions);
 if p_pin is distinct from pin or normalized is null then
  return jsonb_build_object('state','not_confirmed','requestId',p_request,'grantId',p_grant,'recordedAt',null,'checkedAt',clock_timestamp(),'verification','self_exact_historical','assessmentEnabled',false);
 end if;
 digest:=encode(pg_catalog.sha256(convert_to(jsonb_build_object('pin',pin,'requestId',p_request,'decisions',normalized)::text,'UTF8')),'hex');
 return psi_enterprise_private.scenario_assessment_response_receipt(p_grant,p_request,digest);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_receipt_exact(uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;

-- PHASE 05-7C5D1 isolated proposal. DO NOT apply to production.
-- Requires psi_enterprise_education_quiz_pilot.sql; apply inside an explicit transaction.
-- No API or UI activation. Recovery inventory V19 is a separate mandatory release gate.
create table psi_enterprise_private.safety_scenario_worker_language_receipts(
 request_id uuid primary key,
 access_id uuid not null references psi_enterprise_private.safety_scenario_worker_links(id) on delete restrict,
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,candidate_id uuid not null,
 worker_id uuid not null,user_id uuid not null references auth.users(id),
 account_revision int not null,
 snapshot_hash text not null check(snapshot_hash ~ '^[a-f0-9]{64}$'),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 rubric_hash text not null check(rubric_hash ~ '^[a-f0-9]{64}$'),
 language text not null check(language in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn')),
 material_pin jsonb not null check(jsonb_typeof(material_pin)='object' and material_pin->>'language' is not distinct from language),
 recorded_at timestamptz not null check(isfinite(recorded_at)),
 foreign key(tenant_id,release_id,candidate_id) references psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict
);
alter table psi_enterprise_private.safety_scenario_worker_language_receipts enable row level security;
alter table psi_enterprise_private.safety_scenario_worker_language_receipts force row level security;
revoke all on psi_enterprise_private.safety_scenario_worker_language_receipts from public,anon,authenticated,service_role;
create index scenario_worker_language_receipt_scope on psi_enterprise_private.safety_scenario_worker_language_receipts(tenant_id,release_id,candidate_id,worker_id,recorded_at,request_id);

-- The only mutation is an explicit authenticated selection. No assessment answer or score.
-- Same request is replayable only while currently eligible. No historical read RPC in this proposal.
create function psi_enterprise_private.scenario_worker_language_select(p_access uuid,p_request uuid,p_language text) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); l psi_enterprise_private.safety_scenario_worker_links%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 proof jsonb; pin jsonb; checked timestamptz;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_access is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_request is null or p_language is null or p_language not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then raise exception 'Invalid selection' using errcode='22023';end if;
 -- Existing proof verifies self, tenant lock, all account revisions, approval and all pinned materials.
 proof:=psi_enterprise_private.scenario_worker_link_read(p_access,p_language);
 if proof->>'state' is distinct from 'selection_only' or proof->'assessmentEnabled' is distinct from 'false'::jsonb or proof->>'selectedLanguage' is distinct from p_language then return unavailable;end if;
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=p_access and x.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if l.revoked_at is not null or proof->>'accessId' is distinct from l.id::text or proof->>'workerId' is distinct from l.worker_id::text or proof->>'releaseId' is distinct from l.release_id::text or proof->>'candidateId' is distinct from l.candidate_id::text then return unavailable;end if;
 select x.* into c from psi_enterprise_private.safety_scenario_deployment_candidates x
 where x.tenant_id=l.tenant_id and x.site_id=l.site_id and x.release_id=l.release_id and x.id=l.candidate_id and x.snapshot_hash=l.snapshot_hash;
 if not found then return unavailable;end if;
 select v into strict pin from jsonb_array_elements(c.snapshot->'languages') v where v->>'language'=p_language;
 checked:=clock_timestamp();
 if checked>=l.expires_at or checked>=(proof->>'startsAt')::timestamptz or checked<l.issued_at then return unavailable;end if;
 -- Existing tenant lock serializes same-tenant mutations. Unique request id also blocks cross-tenant collisions.
 insert into psi_enterprise_private.safety_scenario_worker_language_receipts(request_id,access_id,tenant_id,site_id,release_id,candidate_id,worker_id,user_id,account_revision,snapshot_hash,source_hash,rubric_hash,language,material_pin,recorded_at)
 values(p_request,l.id,l.tenant_id,l.site_id,l.release_id,l.candidate_id,l.worker_id,actor,l.account_revision,l.snapshot_hash,c.snapshot->>'sourceHash',c.snapshot->>'rubricHash',p_language,pin,checked)
 on conflict(request_id) do nothing;
 select x.* into r from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.request_id=p_request;
 if not found or r.user_id is distinct from actor or r.access_id is distinct from l.id or r.tenant_id is distinct from l.tenant_id or r.site_id is distinct from l.site_id or r.release_id is distinct from l.release_id or r.candidate_id is distinct from l.candidate_id or r.worker_id is distinct from l.worker_id or r.account_revision is distinct from l.account_revision or r.snapshot_hash is distinct from l.snapshot_hash or r.source_hash is distinct from c.snapshot->>'sourceHash' or r.rubric_hash is distinct from c.snapshot->>'rubricHash' or r.language is distinct from p_language or r.material_pin is distinct from pin or r.recorded_at<l.issued_at or r.recorded_at>=l.expires_at or r.recorded_at>checked then
  raise exception 'Selection request conflict' using errcode='40001';
 end if;
 return jsonb_build_object('requestId',r.request_id,'accessId',r.access_id,'language',r.language,'recordedAt',r.recorded_at,'state','recorded','assessmentEnabled',false);
end $fn$;
revoke all on function psi_enterprise_private.scenario_worker_language_select(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_worker_language_select(uuid,uuid,text) to authenticated;
create function public.psi_enterprise_scenario_worker_language_select(p_access uuid,p_request uuid,p_language text) returns jsonb
language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_worker_language_select(p_access,p_request,p_language) $fn$;
revoke all on function public.psi_enterprise_scenario_worker_language_select(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_worker_language_select(uuid,uuid,text) to authenticated;

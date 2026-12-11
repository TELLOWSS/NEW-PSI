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
-- Same request is replayable only while currently eligible. Historical confirmation is a separate read-only RPC.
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


-- Historical integrity only: no current access or assessment permission is implied.
-- Internal invoker helper. Not granted to API roles; called by the checked receipt RPC
-- and a privileged, isolated recovery operator. Missing/inconsistent evidence fails closed.
create function psi_enterprise_private.scenario_worker_language_receipt_integrity(p_request uuid) returns boolean
language sql stable security invoker set search_path='' as $fn$
 select exists(
  select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts r
  join psi_enterprise_private.safety_scenario_worker_links l on l.id=r.access_id
   and l.tenant_id=r.tenant_id and l.site_id=r.site_id and l.release_id=r.release_id and l.candidate_id=r.candidate_id
   and l.worker_id=r.worker_id and l.user_id=r.user_id and l.account_revision=r.account_revision and l.snapshot_hash=r.snapshot_hash
  join psi_enterprise_private.participation_targets t on t.tenant_id=r.tenant_id and t.site_id=r.site_id and t.release_id=r.release_id
   and t.worker_id=r.worker_id and t.user_id=r.user_id and t.account_revision=r.account_revision
  join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=r.tenant_id and c.site_id=r.site_id
   and c.release_id=r.release_id and c.id=r.candidate_id and c.snapshot_hash=r.snapshot_hash
  join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=c.tenant_id and ap.release_id=c.release_id
   and ap.candidate_id=c.id and ap.revision=1 and ap.action='approve' and ap.actor_id<>c.author_id
  where r.request_id=p_request
   and c.snapshot_hash=encode(pg_catalog.sha256(convert_to(c.snapshot::text,'UTF8')),'hex')
   and c.snapshot->>'sourceHash'=r.source_hash and c.snapshot->>'rubricHash'=r.rubric_hash
   and c.snapshot->>'siteId'=r.site_id::text and c.snapshot->>'releaseId'=r.release_id::text
   and c.snapshot->>'scenarioId'=c.scenario_id::text and c.snapshot->>'dimension'=c.dimension
   and c.snapshot->>'state'='candidate_only' and c.snapshot->'assessmentEnabled'='false'::jsonb
   and (select count(*) from jsonb_array_elements(c.snapshot->'languages') p where p->>'language'=r.language)=1
   and exists(select 1 from jsonb_array_elements(c.snapshot->'languages') p where p=r.material_pin and p->>'language'=r.language)
   and ap.occurred_at<=l.issued_at and l.issued_at<=r.recorded_at and r.recorded_at<l.expires_at
   and r.recorded_at<(c.snapshot->>'startsAt')::timestamptz
   and (l.revoked_at is null or r.recorded_at<l.revoked_at)
   and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events rv
    where rv.tenant_id=c.tenant_id and rv.release_id=c.release_id and rv.candidate_id=c.id and rv.action='revoke' and rv.occurred_at<=r.recorded_at)
   and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h
    where h.tenant_id=c.tenant_id and h.release_id=c.release_id and h.candidate_id=c.id and h.held_at<=r.recorded_at)
   and not exists(select 1 from public.psi_tenant_worker_account_events e where e.tenant_id=r.tenant_id
    and e.worker_id=r.worker_id and e.revision>r.account_revision and e.occurred_at<=r.recorded_at)
   and not exists(select 1 from public.psi_tenant_education_release_events e where e.tenant_id=r.tenant_id
    and e.release_id=r.release_id and e.action='revoked' and e.occurred_at<=r.recorded_at)
 )
$fn$;
revoke all on function psi_enterprise_private.scenario_worker_language_receipt_integrity(uuid) from public,anon,authenticated,service_role;

-- Read-only exact historical confirmation. A revoked/expired locator can identify a
-- prior receipt, but never authorizes new selection or access to assessment material.
-- A currently suspended/relinked account (even the former user) cannot use this RPC.
create function psi_enterprise_private.scenario_worker_language_receipt(p_access uuid,p_request uuid,p_language text) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); l psi_enterprise_private.safety_scenario_worker_links%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 checked timestamptz; received timestamptz;
begin
 if actor is null or p_access is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_request is null or p_language is null or p_language not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then raise exception 'Invalid selection receipt' using errcode='22023';end if;
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=p_access and x.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(l.tenant_id::text,0));
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=p_access and x.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,l.tenant_id,l.site_id) then raise exception 'Paused' using errcode='55000';end if;
 -- Current verified identity/site only, not current education eligibility.
 perform 1 from psi_enterprise_private.participation_targets t
 join public.psi_tenant_worker_accounts a on a.tenant_id=t.tenant_id and a.worker_id=t.worker_id and a.user_id=t.user_id and a.revision=t.account_revision and a.active
 join public.psi_tenant_workers w on w.tenant_id=a.tenant_id and w.id=a.worker_id and w.active
 join public.psi_tenant_sites s on s.tenant_id=t.tenant_id and s.id=t.site_id and s.active
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) and lower(u.email)=a.email
 where t.tenant_id=l.tenant_id and t.site_id=l.site_id and t.release_id=l.release_id and t.worker_id=l.worker_id and t.user_id=actor and t.account_revision=l.account_revision for share of t,a,w,s,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 checked:=clock_timestamp();
 select x.* into r from psi_enterprise_private.safety_scenario_worker_language_receipts x
 where x.request_id=p_request and x.access_id=p_access and x.user_id=actor and x.language=p_language
 and x.tenant_id=l.tenant_id and x.site_id=l.site_id and x.release_id=l.release_id and x.candidate_id=l.candidate_id
 and x.worker_id=l.worker_id and x.account_revision=l.account_revision and x.snapshot_hash=l.snapshot_hash;
 if found and r.recorded_at<=checked and psi_enterprise_private.scenario_worker_language_receipt_integrity(r.request_id) then received:=r.recorded_at;end if;
 return jsonb_build_object('requestId',p_request,'accessId',p_access,'language',p_language,
 'state',case when received is null then 'not_confirmed' else 'received' end,'recordedAt',received,'checkedAt',checked,
 'verification','self_exact_historical','assessmentEnabled',false);
end $fn$;
revoke all on function psi_enterprise_private.scenario_worker_language_receipt(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_worker_language_receipt(uuid,uuid,text) to authenticated;
create function public.psi_enterprise_scenario_worker_language_receipt(p_access uuid,p_request uuid,p_language text) returns jsonb
language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_worker_language_receipt(p_access,p_request,p_language) $fn$;
revoke all on function public.psi_enterprise_scenario_worker_language_receipt(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_worker_language_receipt(uuid,uuid,text) to authenticated;

-- PHASE 05-7C6B private assessment access design. DO NOT deploy or expose.
-- Apply only in a disposable fixture transaction; requires language receipt proposal.
-- No issuance RPC, no public wrapper, no grants to API roles, no answers or scoring.
-- Approval records below are deliberately seeded only by the privileged synthetic fixture.
-- Production issuance, append-only withdrawal/audit and V20 recovery require a later gate.
create table psi_enterprise_private.safety_scenario_assessment_access_design(
 id uuid primary key,
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,candidate_id uuid not null,worker_id uuid not null,
 language_receipt_id uuid not null references psi_enterprise_private.safety_scenario_worker_language_receipts(request_id) on delete restrict,
 snapshot_hash text not null check(snapshot_hash ~ '^[a-f0-9]{64}$'),
 requested_by uuid not null references auth.users(id),approved_by uuid not null references auth.users(id),
 requested_at timestamptz not null,approved_at timestamptz not null,
 starts_at timestamptz not null,ends_at timestamptz not null,
 withdrawn_at timestamptz,withdrawn_by uuid references auth.users(id),
 check(requested_by<>approved_by and isfinite(requested_at) and isfinite(approved_at) and isfinite(starts_at) and isfinite(ends_at) and requested_at<=approved_at and approved_at<starts_at and starts_at<ends_at and ends_at-starts_at<=interval '7 days'),
 check((withdrawn_at is null)=(withdrawn_by is null) and (withdrawn_at is null or (isfinite(withdrawn_at) and withdrawn_at>=approved_at))),
 unique(tenant_id,release_id,candidate_id,worker_id),
 foreign key(tenant_id,release_id,candidate_id) references psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict
);
alter table psi_enterprise_private.safety_scenario_assessment_access_design enable row level security;
alter table psi_enterprise_private.safety_scenario_assessment_access_design force row level security;
revoke all on psi_enterprise_private.safety_scenario_assessment_access_design from public,anon,authenticated,service_role;

-- Derived from the existing worker preview proof, intentionally not modifying the old function.
-- Keep whole-cohort, material and qualification validation; only window and private visibility differ.
-- p_at is a privileged synthetic test clock, never exposed through an RPC.
create function psi_enterprise_private.scenario_assessment_candidate_at(p_release uuid,p_worker uuid,p_candidate uuid,p_language text,p_at timestamptz) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); own_target psi_enterprise_private.participation_targets%rowtype; c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype; r public.psi_tenant_education_releases%rowtype; sc psi_enterprise_private.safety_scenario_sets%rowtype; loc psi_enterprise_private.safety_scenario_localizations%rowtype; pin jsonb; lng text; langs text[]:=array[]::text[]; source_digest text; cohort_digest text; n int; starts_at timestamptz; ends_at timestamptz; checked timestamptz;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_release is null or p_worker is null or p_candidate is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_language is not null and p_language not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then raise exception 'Invalid language' using errcode='22023';end if;
 -- Existing worker read acquires the tenant lock and validates verified auth, exact target account revision, site and education.
 if coalesce(psi_enterprise_private.participation_worker(p_release,p_worker)->>'state','unavailable') not in ('open','received') then return unavailable;end if;
 select t.* into own_target from psi_enterprise_private.participation_targets t where t.release_id=p_release and t.worker_id=p_worker and t.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,own_target.tenant_id,own_target.site_id) then raise exception 'Paused' using errcode='55000';end if;
 select x.* into c from psi_enterprise_private.safety_scenario_deployment_candidates x
 join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.candidate_id=x.id and ap.revision=1 and ap.action='approve' and ap.actor_id<>x.author_id
 where x.tenant_id=own_target.tenant_id and x.site_id=own_target.site_id and x.release_id=p_release and x.id=p_candidate
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events rv where rv.tenant_id=x.tenant_id and rv.release_id=x.release_id and rv.candidate_id=x.id and rv.action='revoke')
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.candidate_id=x.id);
 if not found then return unavailable;end if;
 if c.snapshot_hash is distinct from encode(pg_catalog.sha256(convert_to(c.snapshot::text,'UTF8')),'hex') or c.snapshot->>'siteId' is distinct from c.site_id::text or c.snapshot->>'releaseId' is distinct from p_release::text or c.snapshot->>'scenarioId' is distinct from c.scenario_id::text or c.snapshot->>'dimension' is distinct from c.dimension or c.snapshot->>'state' is distinct from 'candidate_only' or c.snapshot->'assessmentEnabled' is distinct from 'false'::jsonb then return unavailable;end if;
 starts_at:=(c.snapshot->>'startsAt')::timestamptz;ends_at:=(c.snapshot->>'endsAt')::timestamptz;
 -- Internal design-only check of the separate assessment interval [start,end).
 if starts_at is null or ends_at is null or not isfinite(starts_at) or not isfinite(ends_at) or p_at is null or not isfinite(p_at) or p_at<starts_at or p_at>=ends_at or ends_at<=starts_at or ends_at-starts_at>interval '7 days' then return unavailable;end if;
 select x.* into r from public.psi_tenant_education_releases x join public.psi_tenant_training_drafts d on d.tenant_id=x.tenant_id and d.id=x.draft_id and d.revision=x.draft_revision and d.worker_ids=x.worker_ids
 join public.psi_tenant_memberships m on m.tenant_id=x.tenant_id and m.user_id=x.created_by and m.status='active' and m.role in ('owner','admin')
 where x.tenant_id=c.tenant_id and x.id=p_release and not x.revoked and x.expires_at>=ends_at for share of x,d,m;
 if not found then return unavailable;end if;
 source_digest:=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex');
 if c.snapshot->>'sourceHash' is distinct from source_digest then return unavailable;end if;
 -- Whole-cohort consistency is checked even for an individual preview; no target count or identity is returned.
 if cardinality(r.worker_ids) is null or cardinality(r.worker_ids) not between 1 and 10000 or cardinality(r.worker_ids)<>(select count(distinct w) from unnest(r.worker_ids) w)
 or c.snapshot->>'targetCount' is distinct from cardinality(r.worker_ids)::text or cardinality(r.worker_ids)<>(select count(*) from psi_enterprise_private.participation_targets t where t.tenant_id=c.tenant_id and t.release_id=p_release) then return unavailable;end if;
 perform 1 from psi_enterprise_private.participation_targets t
 join public.psi_tenant_worker_accounts a on a.tenant_id=t.tenant_id and a.worker_id=t.worker_id and a.user_id=t.user_id and a.revision=t.account_revision and a.active
 join public.psi_tenant_workers w on w.tenant_id=t.tenant_id and w.id=t.worker_id and w.active
 join auth.users u on u.id=t.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) and lower(u.email)=a.email
 where t.tenant_id=c.tenant_id and t.release_id=p_release and t.site_id=c.site_id and t.worker_id=any(r.worker_ids) and not psi_creator_private.command_target_blocked(t.user_id,c.tenant_id,c.site_id) for share of t,a,w,u;
 get diagnostics n=row_count;
 if n<>cardinality(r.worker_ids) then return unavailable;end if;
 select encode(pg_catalog.sha256(convert_to(jsonb_agg(jsonb_build_array(t.worker_id,t.user_id,t.account_revision) order by t.worker_id)::text,'UTF8')),'hex') into cohort_digest from psi_enterprise_private.participation_targets t where t.tenant_id=c.tenant_id and t.release_id=p_release;
 if c.snapshot->>'cohortHash' is distinct from cohort_digest then return unavailable;end if;
 select x.* into sc from psi_enterprise_private.safety_scenario_sets x
 join psi_enterprise_private.safety_scenario_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.scenario_id=x.id and ap.action='approve' and ap.actor_id<>x.author_id
 join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=ap.tenant_id and q.id=ap.qualification_id and q.expires_at>ends_at
 where x.tenant_id=c.tenant_id and x.site_id=c.site_id and x.release_id=p_release and x.id=c.scenario_id and x.dimension=c.dimension and x.source_hash=source_digest and x.rubric_hash=c.snapshot->>'rubricHash'
 and x.rubric_hash=encode(pg_catalog.sha256(convert_to(x.rubric::text,'UTF8')),'hex') and psi_enterprise_private.validate_safety_scenario(x.dimension,x.rubric)
 and psi_enterprise_private.scenario_qualification_current(x.tenant_id,x.site_id,x.dimension,ap.actor_id,ap.qualification_id)
 and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.id and z.action='revoke')
 and not exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.scenario_id=x.id);
 if not found then return unavailable;end if;
 if jsonb_typeof(c.snapshot->'languages') is distinct from 'array' or jsonb_array_length(c.snapshot->'languages') not between 1 and 12 then return unavailable;end if;
 for pin in select value from jsonb_array_elements(c.snapshot->'languages') loop
  lng:=pin->>'language';
  if lng is null or lng=any(langs) or lng not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then return unavailable;end if;
  if lng='ko' then
   if pin is distinct from jsonb_build_object('language','ko','localizationId',null,'localizedHash',null,'translationId',null,'translationHash',null) then return unavailable;end if;
  else
   select x.* into loc from psi_enterprise_private.safety_scenario_localizations x
   join psi_enterprise_private.safety_scenario_localization_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.scenario_id=x.scenario_id and ap.localization_id=x.id and ap.action='approve' and ap.actor_id<>x.author_id and ap.actor_id<>sc.author_id
   join psi_enterprise_private.safety_scenario_language_qualifications lq on lq.tenant_id=ap.tenant_id and lq.id=ap.language_qualification_id and lq.expires_at>ends_at
   join psi_enterprise_private.safety_scenario_reviewer_qualifications sq on sq.tenant_id=ap.tenant_id and sq.id=ap.qualification_id and sq.expires_at>ends_at
   join psi_enterprise_private.education_translation_candidates tr on tr.tenant_id=x.tenant_id and tr.release_id=x.release_id and tr.id=x.translation_id and tr.language=x.language and tr.source_hash=source_digest and tr.body_hash=x.translation_hash and tr.body_hash=encode(pg_catalog.sha256(convert_to(tr.body,'UTF8')),'hex')
   join psi_enterprise_private.education_translation_events ta on ta.tenant_id=tr.tenant_id and ta.release_id=tr.release_id and ta.candidate_id=tr.id and ta.action='approve' and ta.actor_id<>tr.author_id
   where x.tenant_id=c.tenant_id and x.release_id=p_release and x.scenario_id=sc.id and x.id::text=pin->>'localizationId' and x.language=lng and x.source_hash=source_digest and x.rubric_hash=sc.rubric_hash
   and x.localized_hash=encode(pg_catalog.sha256(convert_to(x.localized::text,'UTF8')),'hex') and psi_enterprise_private.validate_scenario_localization(sc.rubric,x.localized)
   and psi_enterprise_private.scenario_language_current(c.tenant_id,c.site_id,c.dimension,ap.actor_id,ap.qualification_id,lng,ap.language_qualification_id)
   and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke')
   and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.scenario_id=x.scenario_id and h.localization_id=x.id)
   and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=tr.tenant_id and z.release_id=tr.release_id and z.candidate_id=tr.id and z.action='revoke');
   if not found or pin is distinct from jsonb_build_object('language',lng,'localizationId',loc.id,'localizedHash',loc.localized_hash,'translationId',loc.translation_id,'translationHash',loc.translation_hash) then return unavailable;end if;
  end if;
  langs:=array_append(langs,lng);
 end loop;
 if not ('ko'=any(langs)) or (p_language is not null and not (p_language=any(langs))) then return unavailable;end if;
 checked:=p_at;
 if checked<starts_at or checked>=ends_at then return unavailable;end if;
 -- No default language, nationality inference, original material, answer keys, personal identifiers or write capability.
 return jsonb_build_object('state','design_only','assessmentEnabled',false,'releaseId',p_release,'candidateId',c.id,'dimension',c.dimension,'languages',to_jsonb(langs),'selectedLanguage',p_language,'checkedAt',checked,'startsAt',starts_at,'endsAt',ends_at);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_candidate_at(uuid,uuid,uuid,text,timestamptz) from public,anon,authenticated,service_role;

-- Shared current-evidence validation for both the prototype and event-derived grant.
-- The caller must hold the tenant lock and validate the persisted approval/lineage.
-- Private composite input is not an API credential.
create function psi_enterprise_private.scenario_assessment_current_evidence(a psi_enterprise_private.safety_scenario_assessment_access_design,p_at timestamptz) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 l psi_enterprise_private.safety_scenario_worker_links%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 actor uuid:=auth.uid(); proof jsonb; historical jsonb; n int;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null then raise exception 'Forbidden' using errcode='42501';end if;
 if a.id is null or a.requested_at is null or a.approved_at is null or a.starts_at is null or a.ends_at is null or a.requested_by is null or a.approved_by is null or a.requested_by=a.approved_by or a.requested_at>a.approved_at or a.approved_at>=a.starts_at or a.approved_at>clock_timestamp() or p_at is null or not isfinite(p_at) or p_at<a.starts_at or p_at>=a.ends_at then return unavailable;end if;
 select x.* into r from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.request_id=a.language_receipt_id and x.user_id=actor and x.tenant_id=a.tenant_id and x.site_id=a.site_id and x.release_id=a.release_id and x.candidate_id=a.candidate_id and x.worker_id=a.worker_id and x.snapshot_hash=a.snapshot_hash;
 if not found or r.recorded_at>a.requested_at or not psi_enterprise_private.scenario_worker_language_receipt_integrity(r.request_id) then return unavailable;end if;
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=r.access_id and x.user_id=actor;
 -- Expiry of the PREVIEW locator is expected; revocation is a conservative deny for this new design.
 if not found or l.revoked_at is not null then return unavailable;end if;
 select x.* into c from psi_enterprise_private.safety_scenario_deployment_candidates x where x.tenant_id=a.tenant_id and x.site_id=a.site_id and x.release_id=a.release_id and x.id=a.candidate_id and x.snapshot_hash=a.snapshot_hash;
 if not found or a.starts_at is distinct from (c.snapshot->>'startsAt')::timestamptz or a.ends_at is distinct from (c.snapshot->>'endsAt')::timestamptz then return unavailable;end if;
 -- A later language choice before start invalidates this access candidate; no implicit fallback.
 if exists(select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.tenant_id=r.tenant_id and x.release_id=r.release_id and x.candidate_id=r.candidate_id and x.worker_id=r.worker_id and x.user_id=r.user_id and x.account_revision=r.account_revision and x.request_id<>r.request_id and x.recorded_at>=r.recorded_at) then return unavailable;end if;
 -- Both actors must still be verified designated managers; the independent approver must be an owner.
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=a.tenant_id and g.active and m.status='active' and ((g.user_id=a.requested_by and m.role in ('owner','admin')) or (g.user_id=a.approved_by and m.role='owner')) and not psi_creator_private.command_target_blocked(g.user_id,a.tenant_id,a.site_id) for share of g,m,u;
 get diagnostics n=row_count;
 if n<>2 or a.requested_by=actor or a.approved_by=actor then return unavailable;end if;
 historical:=psi_enterprise_private.scenario_worker_language_receipt(r.access_id,r.request_id,r.language);
 if historical->>'state' is distinct from 'received' or (historical->>'recordedAt')::timestamptz is distinct from r.recorded_at then return unavailable;end if;
 proof:=psi_enterprise_private.scenario_assessment_candidate_at(r.release_id,r.worker_id,r.candidate_id,r.language,p_at);
 if proof->>'state' is distinct from 'design_only' or proof->>'selectedLanguage' is distinct from r.language then return unavailable;end if;
 -- No approved material, personal metadata, PIN, credential, or capability is returned.
 return jsonb_build_object('state','design_only','assessmentEnabled',false,'language',r.language,'dimension',c.dimension,'startsAt',a.starts_at,'endsAt',a.ends_at);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_current_evidence(psi_enterprise_private.safety_scenario_assessment_access_design,timestamptz) from public,anon,authenticated,service_role;

create function psi_enterprise_private.scenario_assessment_access_at(p_id uuid,p_at timestamptz) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare a psi_enterprise_private.safety_scenario_assessment_access_design%rowtype;
 actor uuid:=auth.uid();
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_at is null or not isfinite(p_at) then return unavailable;end if;
 select g.* into a from psi_enterprise_private.safety_scenario_assessment_access_design g join psi_enterprise_private.safety_scenario_worker_language_receipts x on x.request_id=g.language_receipt_id and x.user_id=actor where g.id=p_id;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a.tenant_id::text,0));
 select g.* into a from psi_enterprise_private.safety_scenario_assessment_access_design g where g.id=p_id for share;
 if not found or a.withdrawn_at is not null or p_at<a.starts_at or p_at>=a.ends_at or a.approved_at>clock_timestamp() then return unavailable;end if;
 return psi_enterprise_private.scenario_assessment_current_evidence(a,p_at);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_access_at(uuid,timestamptz) from public,anon,authenticated,service_role;
-- Real-clock internal entry; still private and disabled. Caller cannot set a clock.
create function psi_enterprise_private.scenario_assessment_access_design(p_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $fn$
declare before_check timestamptz:=clock_timestamp(); proof jsonb;
begin
 proof:=psi_enterprise_private.scenario_assessment_access_at(p_id,before_check);
 if proof->>'state'='design_only' and clock_timestamp()>=(proof->>'endsAt')::timestamptz then return jsonb_build_object('state','unavailable','assessmentEnabled',false);end if;
 return proof;
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_access_design(uuid) from public,anon,authenticated,service_role;

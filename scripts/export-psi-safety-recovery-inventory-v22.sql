-- Authorized database operator only. Export from a consistent, isolated source/restore snapshot.
-- psql -X -qAt -v ON_ERROR_STOP=1 -v tenant_id='tenant-uuid' -f scripts/export-psi-safety-recovery-inventory-v22.sql > safety-inventory.json
-- Hash-only supplemental inventory; sensitive metadata, never commit real outputs.
begin isolation level repeatable read read only;
set local timezone='UTC';
set local datestyle='ISO, YMD';
set local row_security=off;
select set_config('psi.recovery_tenant_id', :'tenant_id', true) \gset
do $fn$
declare t uuid:=current_setting('psi.recovery_tenant_id')::uuid; name text; n bigint;
begin
 if not exists(select 1 from public.psi_tenants where id=t) then raise exception 'Tenant not found';end if;
 foreach name in array array['psi_enterprise_private.safety_work_records','psi_enterprise_private.safety_work_events','psi_enterprise_private.participation_releases','psi_enterprise_private.participation_targets','psi_enterprise_private.participation_responses','psi_enterprise_private.participation_action_events','psi_enterprise_private.participation_action_originals','psi_enterprise_private.education_translation_candidates','psi_enterprise_private.education_translation_events','public.psi_tenant_education_releases','public.psi_tenant_training_drafts','public.psi_tenant_worker_accounts','public.psi_tenant_workers','psi_enterprise_private.education_quiz_sets','psi_enterprise_private.education_quiz_events','psi_enterprise_private.education_quiz_responses','psi_enterprise_private.education_quiz_localizations','psi_enterprise_private.education_quiz_localization_events','psi_enterprise_private.education_quiz_receipt_audits','psi_enterprise_private.safety_scenario_sets','psi_enterprise_private.safety_scenario_events','psi_enterprise_private.safety_scenario_receipt_audits','psi_enterprise_private.safety_scenario_reviewer_qualifications','psi_enterprise_private.safety_scenario_reviewer_events','psi_enterprise_private.safety_scenario_recheck_holds','psi_enterprise_private.safety_scenario_qualification_audits','psi_enterprise_private.safety_scenario_localizations','psi_enterprise_private.safety_scenario_localization_events','psi_enterprise_private.safety_scenario_language_qualifications','psi_enterprise_private.safety_scenario_language_events','psi_enterprise_private.safety_scenario_localization_receipt_audits','psi_enterprise_private.safety_scenario_localization_recheck_holds','psi_enterprise_private.safety_scenario_deployment_candidates','psi_enterprise_private.safety_scenario_deployment_events','psi_enterprise_private.safety_scenario_deployment_recheck_holds','public.psi_tenant_worker_account_events','public.psi_tenant_education_release_events','psi_enterprise_private.safety_scenario_worker_links','psi_enterprise_private.safety_scenario_worker_language_receipts'] loop
  execute format('select count(*) from %s where tenant_id=$1',name) into n using t;
  if n>100000 then raise exception 'Inventory exceeds pilot bound: %',name;end if;
 end loop;
 if exists(select 1 from psi_enterprise_private.participation_action_originals where tenant_id=t and (sha256 is distinct from encode(pg_catalog.sha256(original),'hex') or octet_length(original) not between 8 and 1048576)) then raise exception 'Risk original digest mismatch';end if;
 if exists(select 1 from psi_enterprise_private.education_translation_candidates c join public.psi_tenant_education_releases r on r.tenant_id=c.tenant_id and r.id=c.release_id where c.tenant_id=t and (c.body_hash is distinct from encode(pg_catalog.sha256(convert_to(c.body,'UTF8')),'hex') or c.source_hash is distinct from encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex'))) then raise exception 'Translation digest mismatch';end if;

 if exists(select 1 from psi_enterprise_private.education_quiz_sets q join public.psi_tenant_education_releases r on r.tenant_id=q.tenant_id and r.id=q.release_id where q.tenant_id=t and q.source_hash is distinct from encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex')) then raise exception 'Quiz source digest mismatch';end if;
 if exists(select 1 from psi_enterprise_private.education_quiz_localizations l join psi_enterprise_private.education_translation_candidates c on c.tenant_id=l.tenant_id and c.release_id=l.release_id and c.id=l.translation_id where l.tenant_id=t and (l.translation_hash is distinct from c.body_hash or l.language<>c.language)) then raise exception 'Quiz translation digest mismatch';end if;
 if exists(select 1 from psi_enterprise_private.education_quiz_responses r join psi_enterprise_private.education_quiz_sets q on q.tenant_id=r.tenant_id and q.release_id=r.release_id and q.id=r.quiz_id where r.tenant_id=t and (r.question_count<>jsonb_array_length(q.questions) or r.correct_count<>(select count(*) from jsonb_array_elements(q.questions) with ordinality as x(question,i) where question->'correctIndex'=r.answers->((i-1)::int)))) then raise exception 'Quiz score mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_sets q join public.psi_tenant_education_releases r on r.tenant_id=q.tenant_id and r.id=q.release_id where q.tenant_id=t and (q.source_hash is distinct from encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex') or q.rubric_hash is distinct from encode(pg_catalog.sha256(convert_to(q.rubric::text,'UTF8')),'hex') or not psi_enterprise_private.validate_safety_scenario(q.dimension,q.rubric))) then raise exception 'Scenario rubric digest mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_events e join psi_enterprise_private.safety_scenario_sets q on q.tenant_id=e.tenant_id and q.release_id=e.release_id and q.id=e.scenario_id where e.tenant_id=t and e.action in ('approve','reject') and e.actor_id=q.author_id) then raise exception 'Scenario independent review mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events e join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=e.tenant_id and q.id=e.qualification_id where e.tenant_id=t and e.action in ('approve','reject') and e.actor_id=q.reviewer_id) then raise exception 'Qualification independent review mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_events e join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=e.tenant_id and s.release_id=e.release_id and s.id=e.scenario_id left join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=e.tenant_id and q.id=e.qualification_id where e.tenant_id=t and e.action in ('approve','reject') and (q.id is null or q.site_id<>s.site_id or q.dimension<>s.dimension or q.reviewer_id<>e.actor_id or q.expires_at<=e.occurred_at or not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events a where a.tenant_id=q.tenant_id and a.qualification_id=q.id and a.action='approve' and a.actor_id<>q.reviewer_id and a.occurred_at<=e.occurred_at) or exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=q.tenant_id and z.qualification_id=q.id and z.action='revoke' and z.occurred_at<=e.occurred_at))) then raise exception 'Historical scenario reviewer qualification mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h join psi_enterprise_private.safety_scenario_events a on a.tenant_id=h.tenant_id and a.release_id=h.release_id and a.scenario_id=h.scenario_id and a.revision=h.approval_revision where h.tenant_id=t and (a.action<>'approve' or a.qualification_id is distinct from h.qualification_id or h.held_at<a.occurred_at or (h.reason_code='qualification_revoked' and not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=h.tenant_id and z.qualification_id=h.qualification_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at<=h.held_at)))) then raise exception 'Scenario recheck hold evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_qualification_audits a where a.tenant_id=t and a.outcome='received' and not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_qualifications q left join psi_enterprise_private.safety_scenario_reviewer_events e on e.tenant_id=q.tenant_id and e.qualification_id=q.id and e.action=a.action where q.tenant_id=a.tenant_id and q.site_id=a.site_id and q.id=a.qualification_id and (case when a.action='submit' then q.created_at=a.received_at and (a.mode='metadata_only' or q.reviewer_id=a.actor_id) else e.occurred_at=a.received_at and (a.mode='metadata_only' or e.actor_id=a.actor_id) end))) then raise exception 'Qualification receipt audit evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localizations l join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=l.tenant_id and s.release_id=l.release_id and s.id=l.scenario_id join psi_enterprise_private.education_translation_candidates tr on tr.tenant_id=l.tenant_id and tr.release_id=l.release_id and tr.id=l.translation_id where l.tenant_id=t and (l.source_hash<>s.source_hash or l.rubric_hash<>s.rubric_hash or tr.source_hash<>l.source_hash or tr.language<>l.language or tr.body_hash<>l.translation_hash or tr.body_hash<>encode(pg_catalog.sha256(convert_to(tr.body,'UTF8')),'hex') or l.localized_hash<>encode(pg_catalog.sha256(convert_to(l.localized::text,'UTF8')),'hex') or not psi_enterprise_private.validate_scenario_localization(s.rubric,l.localized) or not exists(select 1 from psi_enterprise_private.education_translation_events a where a.tenant_id=tr.tenant_id and a.release_id=tr.release_id and a.candidate_id=tr.id and a.action='approve' and a.actor_id<>tr.author_id and a.occurred_at<=l.created_at) or exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=tr.tenant_id and z.release_id=tr.release_id and z.candidate_id=tr.id and z.action='revoke' and z.occurred_at<=l.created_at) or not exists(select 1 from psi_enterprise_private.safety_scenario_events a where a.tenant_id=s.tenant_id and a.release_id=s.release_id and a.scenario_id=s.id and a.action='approve' and a.occurred_at<=l.created_at) or exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=s.tenant_id and z.release_id=s.release_id and z.scenario_id=s.id and z.action='revoke' and z.occurred_at<=l.created_at))) then raise exception 'Scenario localization source evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localizations l join psi_enterprise_private.safety_scenario_recheck_holds h on h.tenant_id=l.tenant_id and h.release_id=l.release_id and h.scenario_id=l.scenario_id where l.tenant_id=t and h.held_at<=l.created_at) then raise exception 'Scenario localization created against held canonical version';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localization_events e join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=e.tenant_id and l.release_id=e.release_id and l.scenario_id=e.scenario_id and l.id=e.localization_id where e.tenant_id=t and e.action='approve' and (
  exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h where h.tenant_id=l.tenant_id and h.release_id=l.release_id and h.scenario_id=l.scenario_id and h.held_at<=e.occurred_at)
  or exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=l.tenant_id and z.release_id=l.release_id and z.scenario_id=l.scenario_id and z.action='revoke' and z.occurred_at<=e.occurred_at)
  or exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=l.tenant_id and z.release_id=l.release_id and z.candidate_id=l.translation_id and z.action='revoke' and z.occurred_at<=e.occurred_at))) then raise exception 'Scenario localization approved against withdrawn or held evidence';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localization_events e join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=e.tenant_id and l.release_id=e.release_id and l.scenario_id=e.scenario_id and l.id=e.localization_id join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=l.tenant_id and s.release_id=l.release_id and s.id=l.scenario_id left join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=e.tenant_id and q.id=e.qualification_id where e.tenant_id=t and e.action in ('approve','reject') and (e.actor_id in (l.author_id,s.author_id) or q.id is null or q.site_id<>s.site_id or q.dimension<>s.dimension or q.reviewer_id<>e.actor_id or e.occurred_at<l.created_at or q.expires_at<=e.occurred_at or not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events a where a.tenant_id=q.tenant_id and a.qualification_id=q.id and a.action='approve' and a.actor_id<>q.reviewer_id and a.occurred_at<=e.occurred_at) or exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=q.tenant_id and z.qualification_id=q.id and z.action='revoke' and z.occurred_at<=e.occurred_at))) then raise exception 'Scenario localization reviewer evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_language_qualifications l join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=l.tenant_id and q.id=l.qualification_id where l.tenant_id=t and (l.expires_at>q.expires_at or not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events a where a.tenant_id=q.tenant_id and a.qualification_id=q.id and a.action='approve' and a.actor_id<>q.reviewer_id and a.occurred_at<=l.created_at) or exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=q.tenant_id and z.qualification_id=q.id and z.action='revoke' and z.occurred_at<=l.created_at))) then raise exception 'Language qualification parent evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_language_events e join psi_enterprise_private.safety_scenario_language_qualifications l on l.tenant_id=e.tenant_id and l.id=e.language_qualification_id join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=l.tenant_id and q.id=l.qualification_id where e.tenant_id=t and e.action in ('approve','reject') and (e.actor_id=q.reviewer_id or e.occurred_at<l.created_at or (e.action='approve' and (l.expires_at<=e.occurred_at or exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=q.tenant_id and z.qualification_id=q.id and z.action='revoke' and z.occurred_at<=e.occurred_at))))) then raise exception 'Language qualification independent decision mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localization_events e join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=e.tenant_id and l.release_id=e.release_id and l.scenario_id=e.scenario_id and l.id=e.localization_id left join psi_enterprise_private.safety_scenario_language_qualifications q on q.tenant_id=e.tenant_id and q.id=e.language_qualification_id where e.tenant_id=t and e.action in ('approve','reject') and (q.id is null or q.qualification_id<>e.qualification_id or q.language<>l.language or q.evidence_ref<>e.language_evidence_ref or q.expires_at<=e.occurred_at or not exists(select 1 from psi_enterprise_private.safety_scenario_language_events a where a.tenant_id=q.tenant_id and a.language_qualification_id=q.id and a.action='approve' and a.actor_id<>e.actor_id and a.occurred_at<=e.occurred_at) or exists(select 1 from psi_enterprise_private.safety_scenario_language_events z where z.tenant_id=q.tenant_id and z.language_qualification_id=q.id and z.action='revoke' and z.occurred_at<=e.occurred_at))) then raise exception 'Historical localization language qualification mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localization_receipt_audits a where a.tenant_id=t and a.outcome='received' and not exists(select 1 from psi_enterprise_private.safety_scenario_sets c join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=c.tenant_id and l.release_id=c.release_id and l.scenario_id=c.id left join psi_enterprise_private.safety_scenario_localization_events e on e.tenant_id=l.tenant_id and e.release_id=l.release_id and e.scenario_id=l.scenario_id and e.localization_id=l.id and e.action=a.action where c.tenant_id=a.tenant_id and c.site_id=a.site_id and c.release_id=a.release_id and c.id=a.scenario_id and c.dimension=a.dimension and c.source_hash=a.source_hash and c.rubric_hash=a.rubric_hash and l.id=a.localization_id and l.source_hash=a.source_hash and l.rubric_hash=a.rubric_hash and l.translation_hash=a.translation_hash and l.localized_hash=a.localized_hash and (case when a.action='submit' then l.created_at else e.occurred_at end)=a.received_at and a.received_at<=a.checked_at)) then raise exception 'Localization receipt audit evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_localization_recheck_holds h join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=h.tenant_id and a.release_id=h.release_id and a.scenario_id=h.scenario_id and a.localization_id=h.localization_id and a.revision=h.approval_revision join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=h.tenant_id and l.release_id=h.release_id and l.scenario_id=h.scenario_id and l.id=h.localization_id where h.tenant_id=t and (a.action<>'approve' or a.qualification_id is distinct from h.qualification_id or a.language_qualification_id is distinct from h.language_qualification_id or h.held_at<a.occurred_at
 or (h.reason_code='language_revoked' and not exists(select 1 from psi_enterprise_private.safety_scenario_language_events z where z.tenant_id=h.tenant_id and z.language_qualification_id=h.language_qualification_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at<=h.held_at))
 or (h.reason_code='safety_revoked' and not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=h.tenant_id and z.qualification_id=h.qualification_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at<=h.held_at))
 or (h.reason_code='canonical_withdrawn' and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=h.scenario_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at<=h.held_at))
 or (h.reason_code='canonical_held' and not exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=h.scenario_id and z.actor_id=h.actor_id and z.held_at<=h.held_at))
 or (h.reason_code='translation_withdrawn' and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.candidate_id=l.translation_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at<=h.held_at)))) then raise exception 'Localization recheck hold evidence mismatch';end if;
 -- Deployment snapshots preserve historical evidence, not current eligibility.
 if exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates c
 join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=c.tenant_id and s.release_id=c.release_id and s.id=c.scenario_id
 where c.tenant_id=t and (c.snapshot_hash is distinct from encode(pg_catalog.sha256(convert_to(c.snapshot::text,'UTF8')),'hex')
 or c.snapshot->>'siteId' is distinct from c.site_id::text or c.site_id<>s.site_id or c.snapshot->>'releaseId' is distinct from c.release_id::text or c.snapshot->>'scenarioId' is distinct from c.scenario_id::text or c.snapshot->>'dimension' is distinct from c.dimension or c.dimension<>s.dimension
 or c.snapshot->>'sourceHash' is distinct from s.source_hash or c.snapshot->>'rubricHash' is distinct from s.rubric_hash or c.snapshot->>'state' is distinct from 'candidate_only' or c.snapshot->'assessmentEnabled' is distinct from 'false'::jsonb
 or (c.snapshot->>'startsAt')::timestamptz<=c.created_at or (c.snapshot->>'endsAt')::timestamptz<=(c.snapshot->>'startsAt')::timestamptz
 or (c.snapshot->>'endsAt')::timestamptz-(c.snapshot->>'startsAt')::timestamptz>interval '7 days'
 or c.snapshot->>'targetCount' is distinct from (select count(*)::text from psi_enterprise_private.participation_targets x where x.tenant_id=c.tenant_id and x.release_id=c.release_id)
 or c.snapshot->>'cohortHash' is distinct from (select encode(pg_catalog.sha256(convert_to(jsonb_agg(jsonb_build_array(x.worker_id,x.user_id,x.account_revision) order by x.worker_id)::text,'UTF8')),'hex') from psi_enterprise_private.participation_targets x where x.tenant_id=c.tenant_id and x.release_id=c.release_id)
 or not exists(select 1 from psi_enterprise_private.safety_scenario_events a where a.tenant_id=c.tenant_id and a.release_id=c.release_id and a.scenario_id=c.scenario_id and a.action='approve' and a.occurred_at<=c.created_at)
 or jsonb_typeof(c.snapshot->'languages') is distinct from 'array'
 or jsonb_array_length(c.snapshot->'languages') not between 1 and 12
 or (select count(distinct v->>'language') from jsonb_array_elements(c.snapshot->'languages') v)<>jsonb_array_length(c.snapshot->'languages')
 or not exists(select 1 from jsonb_array_elements(c.snapshot->'languages') v where v->>'language'='ko')
 or exists(select 1 from jsonb_array_elements(c.snapshot->'languages') v where
  case when v->>'language'='ko' then v is distinct from jsonb_build_object('language','ko','localizationId',null,'localizedHash',null,'translationId',null,'translationHash',null)
  else not exists(select 1 from psi_enterprise_private.safety_scenario_localizations l join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=l.tenant_id and a.release_id=l.release_id and a.scenario_id=l.scenario_id and a.localization_id=l.id and a.action='approve'
  where l.tenant_id=c.tenant_id and l.release_id=c.release_id and l.scenario_id=c.scenario_id and a.occurred_at<=c.created_at and v=jsonb_build_object('language',l.language,'localizationId',l.id,'localizedHash',l.localized_hash,'translationId',l.translation_id,'translationHash',l.translation_hash)) end)
 )) then raise exception 'Deployment candidate evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events e join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=e.tenant_id and c.release_id=e.release_id and c.id=e.candidate_id where e.tenant_id=t and (e.occurred_at<c.created_at or (e.action='approve' and (e.actor_id=c.author_id or e.occurred_at>=(c.snapshot->>'startsAt')::timestamptz)) or (e.revision=2 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events a where a.tenant_id=e.tenant_id and a.release_id=e.release_id and a.candidate_id=e.candidate_id and a.revision=1 and a.action='approve' and a.occurred_at<=e.occurred_at)))) then raise exception 'Deployment decision evidence mismatch';end if;
 -- Every replacement must point to its immediate withdrawn predecessor in the same scope.
 if exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates c where c.tenant_id=t and (
 (c.previous_candidate_id is null and exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates p where p.tenant_id=c.tenant_id and p.site_id=c.site_id and p.release_id=c.release_id and p.dimension=c.dimension and p.id<>c.id and p.created_at<c.created_at))
 or (c.previous_candidate_id is not null and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates p join psi_enterprise_private.safety_scenario_deployment_events z on z.tenant_id=p.tenant_id and z.release_id=p.release_id and z.candidate_id=p.id and z.action='revoke' where p.tenant_id=c.tenant_id and p.site_id=c.site_id and p.release_id=c.release_id and p.dimension=c.dimension and p.id=c.previous_candidate_id and p.created_at<c.created_at and z.occurred_at between p.created_at and c.created_at
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates x where x.tenant_id=c.tenant_id and x.site_id=c.site_id and x.release_id=c.release_id and x.dimension=c.dimension and x.id<>c.id and x.created_at between p.created_at and c.created_at and x.id<>p.id)))
 )) then raise exception 'Deployment predecessor evidence mismatch';end if;
 -- Worker preview locator must pin the exact original target and independently approved snapshot.
 if exists(select 1 from psi_enterprise_private.safety_scenario_worker_links l
 where l.tenant_id=t and (not exists(select 1 from psi_enterprise_private.participation_targets x join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=x.tenant_id and c.release_id=x.release_id and c.id=l.candidate_id and c.site_id=x.site_id
 join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=c.tenant_id and ap.release_id=c.release_id and ap.candidate_id=c.id and ap.action='approve' and ap.actor_id<>c.author_id
 where x.tenant_id=l.tenant_id and x.site_id=l.site_id and x.release_id=l.release_id and x.worker_id=l.worker_id and x.user_id=l.user_id and x.account_revision=l.account_revision and c.snapshot_hash=l.snapshot_hash and ap.occurred_at<=l.issued_at and l.expires_at<=(c.snapshot->>'startsAt')::timestamptz
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events rv where rv.tenant_id=c.tenant_id and rv.release_id=c.release_id and rv.candidate_id=c.id and rv.action='revoke' and rv.occurred_at<=l.issued_at)
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h where h.tenant_id=c.tenant_id and h.release_id=c.release_id and h.candidate_id=c.id and h.held_at<=l.issued_at))
 or (l.revoked_at is null)<>(l.revoked_by is null) or l.revoked_at<l.issued_at or l.expires_at<=l.issued_at or l.expires_at>l.issued_at+interval '24 hours'))
 then raise exception 'Worker preview link evidence mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts r where r.tenant_id=t and (r.recorded_at>clock_timestamp() or not psi_enterprise_private.scenario_worker_language_receipt_integrity(r.request_id))) then raise exception 'Worker language receipt evidence mismatch';end if;
 -- First observed hold is immutable; source-triggered reasons must match their exact historical evidence.
 if exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h
 join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=h.tenant_id and c.release_id=h.release_id and c.id=h.candidate_id
 join psi_enterprise_private.safety_scenario_deployment_events a on a.tenant_id=h.tenant_id and a.release_id=h.release_id and a.candidate_id=h.candidate_id and a.revision=h.approval_revision
 where h.tenant_id=t and (a.action<>'approve' or h.held_at<a.occurred_at
 or exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.candidate_id=h.candidate_id and z.action='revoke' and z.occurred_at<h.held_at)
 or (h.reason_code in ('snapshot_recheck_failed','worker_account_changed','education_release_revoked') and h.held_at>=(c.snapshot->>'startsAt')::timestamptz)
 or (h.reason_code='worker_account_changed' and not exists(select 1 from psi_enterprise_private.participation_targets x join public.psi_tenant_worker_account_events ev on ev.tenant_id=x.tenant_id and ev.worker_id=x.worker_id and ev.revision>x.account_revision where x.tenant_id=h.tenant_id and x.site_id=c.site_id and x.release_id=h.release_id and x.worker_id=h.evidence_id and ev.revision=h.evidence_revision and ev.occurred_at=h.evidence_at and ev.occurred_at between a.occurred_at and h.held_at))
 or (h.reason_code='education_release_revoked' and not exists(select 1 from public.psi_tenant_education_release_events ev where ev.tenant_id=h.tenant_id and ev.release_id=h.release_id and h.evidence_id=h.release_id and ev.action='revoked' and ev.revision=h.evidence_revision and ev.revision=2 and ev.occurred_at=h.evidence_at and ev.occurred_at between a.occurred_at and h.held_at))
 or (h.reason_code in ('canonical_withdrawn','canonical_held') and h.evidence_id is distinct from c.scenario_id)
 or (h.reason_code in ('localization_withdrawn','localization_held') and not exists(select 1 from jsonb_array_elements(c.snapshot->'languages') v where v->>'localizationId'=h.evidence_id::text))
 or (h.reason_code='canonical_withdrawn' and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=c.scenario_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at between a.occurred_at and h.held_at))
 or (h.reason_code='canonical_held' and not exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=c.scenario_id and z.actor_id=h.actor_id and z.held_at between a.occurred_at and h.held_at))
 or (h.reason_code='localization_withdrawn' and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=c.scenario_id and z.localization_id=h.evidence_id and z.action='revoke' and z.actor_id=h.actor_id and z.occurred_at between a.occurred_at and h.held_at))
 or (h.reason_code='localization_held' and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_recheck_holds z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=c.scenario_id and z.localization_id=h.evidence_id and z.actor_id=h.actor_id and z.held_at between a.occurred_at and h.held_at))
 )) then raise exception 'Deployment hold evidence mismatch';end if;
 -- A replacement approval must follow the withdrawn tip in the same release/site/dimension/language.
 if exists(select 1
  from psi_enterprise_private.safety_scenario_localization_events a
  join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=a.tenant_id and l.release_id=a.release_id and l.scenario_id=a.scenario_id and l.id=a.localization_id
  join psi_enterprise_private.safety_scenario_sets c on c.tenant_id=l.tenant_id and c.release_id=l.release_id and c.id=l.scenario_id
  where a.tenant_id=t and a.action='approve' and (
   (a.previous_localization_id is not null and not exists(
    select 1 from psi_enterprise_private.safety_scenario_localizations p
    join psi_enterprise_private.safety_scenario_sets pc on pc.tenant_id=p.tenant_id and pc.release_id=p.release_id and pc.id=p.scenario_id
    join psi_enterprise_private.safety_scenario_localization_events pa on pa.tenant_id=p.tenant_id and pa.release_id=p.release_id and pa.scenario_id=p.scenario_id and pa.localization_id=p.id and pa.action='approve'
    join psi_enterprise_private.safety_scenario_localization_events z on z.tenant_id=p.tenant_id and z.release_id=p.release_id and z.scenario_id=p.scenario_id and z.localization_id=p.id and z.action='revoke' and z.revision=a.previous_revision
    where p.tenant_id=a.tenant_id and p.release_id=a.release_id and p.scenario_id=a.previous_scenario_id and p.id=a.previous_localization_id and pc.site_id=c.site_id and pc.dimension=c.dimension and p.language=l.language and pa.occurred_at<=z.occurred_at and z.occurred_at<=l.created_at and l.created_at<=a.occurred_at))
   or (a.previous_localization_id is null and exists(
    select 1 from psi_enterprise_private.safety_scenario_localizations p
    join psi_enterprise_private.safety_scenario_sets pc on pc.tenant_id=p.tenant_id and pc.release_id=p.release_id and pc.id=p.scenario_id
    join psi_enterprise_private.safety_scenario_localization_events pa on pa.tenant_id=p.tenant_id and pa.release_id=p.release_id and pa.scenario_id=p.scenario_id and pa.localization_id=p.id and pa.action='approve'
    where p.tenant_id=a.tenant_id and p.release_id=a.release_id and pc.site_id=c.site_id and pc.dimension=c.dimension and p.language=l.language and (p.scenario_id<>a.scenario_id or p.id<>a.localization_id) and pa.occurred_at<=a.occurred_at))
  )) then raise exception 'Localization predecessor evidence mismatch';end if;
end $fn$;
-- V20 adds the two immutable lifecycle tables, not the transient C6B prototype.
-- The same transaction as V19 protects the complete reference snapshot.
do $fn$
declare t uuid:=current_setting('psi.recovery_tenant_id')::uuid;
begin
 if to_regclass('psi_enterprise_private.safety_scenario_assessment_requests') is null or to_regclass('psi_enterprise_private.safety_scenario_assessment_decisions') is null then raise exception 'Assessment lifecycle schema required';end if;
 if (select count(*) from psi_enterprise_private.safety_scenario_assessment_requests where tenant_id=t)>100000 or (select count(*) from psi_enterprise_private.safety_scenario_assessment_decisions e join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=e.request_id where q.tenant_id=t)>100000 then raise exception 'Assessment inventory exceeds pilot bound';end if;
 -- Every group must have exactly one tip, even if an entire cycle has no tip.
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests q where q.tenant_id=t group by q.site_id,q.release_id,q.candidate_id,q.worker_id having count(*) filter(where not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests x where x.previous_id=q.id))<>1) then raise exception 'Assessment lifecycle lineage mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests q where q.tenant_id=t and not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests x where x.previous_id=q.id) and not psi_enterprise_private.scenario_assessment_lineage_integrity(q.id,128)) then raise exception 'Assessment lifecycle lineage mismatch';end if;
end $fn$;
-- V21 includes the immutable assessment response originals.
-- Local historical integrity alone cannot detect coordinated valid-content and digest tampering.
-- Compare a separately pinned source snapshot as well.
do $fn$
declare t uuid:=current_setting('psi.recovery_tenant_id')::uuid;
begin
 if to_regclass('psi_enterprise_private.safety_scenario_assessment_responses') is null then raise exception 'Assessment response schema required';end if;
 if (select count(*) from psi_enterprise_private.safety_scenario_assessment_responses where tenant_id=t)>100000 then raise exception 'Assessment response inventory exceeds pilot bound';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_responses r where r.tenant_id=t and psi_enterprise_private.scenario_assessment_response_integrity(r.request_id) is distinct from true) then raise exception 'Assessment response historical integrity mismatch';end if;
end $fn$;
-- V22 includes authority witnesses and verifies every request in each complete lineage.
do $fn$
declare t uuid:=current_setting('psi.recovery_tenant_id')::uuid;
begin
 if to_regclass('psi_enterprise_private.safety_scenario_assessment_authority_witnesses') is null then raise exception 'Assessment authority witness schema required';end if;
 if (select count(*) from psi_enterprise_private.safety_scenario_assessment_authority_witnesses w join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=w.request_id where w.tenant_id=t or q.tenant_id=t)>100000 then raise exception 'Assessment authority witness inventory exceeds pilot bound';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_authority_witnesses w join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=w.request_id where (w.tenant_id=t or q.tenant_id=t) and (w.tenant_id<>q.tenant_id or w.site_id<>q.site_id)) then raise exception 'Assessment authority witness scope mismatch';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests q where q.tenant_id=t and not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests x where x.previous_id=q.id) and psi_enterprise_private.scenario_assessment_lineage_authority_integrity(q.id,128) is distinct from true) then raise exception 'Assessment authority witness integrity mismatch';end if;
end $fn$;
with scope as (select current_setting('psi.recovery_tenant_id')::uuid t), inventory as (
 select 'safety_work_records' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_work_records r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_work_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_work_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'participation_releases' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.participation_releases r where r.tenant_id=(select t from scope)) x
 union all
 select 'participation_targets' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.participation_targets r where r.tenant_id=(select t from scope)) x
 union all
 select 'participation_responses' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.participation_responses r where r.tenant_id=(select t from scope)) x
 union all
 select 'participation_action_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.participation_action_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'participation_action_originals' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(((to_jsonb(r)-'original')||jsonb_build_object('bytes',octet_length(r.original)))::text,'UTF8')),'hex') h from psi_enterprise_private.participation_action_originals r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_translation_candidates' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_translation_candidates r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_translation_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_translation_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_releases' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from public.psi_tenant_education_releases r where r.tenant_id=(select t from scope)) x
 union all
 select 'training_drafts' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from public.psi_tenant_training_drafts r where r.tenant_id=(select t from scope)) x
 union all
 select 'worker_accounts' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from public.psi_tenant_worker_accounts r where r.tenant_id=(select t from scope)) x
 union all
 select 'workers' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from public.psi_tenant_workers r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_quiz_sets' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_quiz_sets r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_quiz_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_quiz_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_quiz_responses' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_quiz_responses r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_quiz_localizations' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_quiz_localizations r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_quiz_localization_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_quiz_localization_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_quiz_receipt_audits' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.education_quiz_receipt_audits r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_sets' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_sets r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_receipt_audits' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_receipt_audits r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_reviewer_qualifications' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_reviewer_qualifications r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_reviewer_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_reviewer_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_recheck_holds' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_recheck_holds r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_qualification_audits' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_qualification_audits r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_localizations' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_localizations r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_localization_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_localization_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_language_qualifications' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_language_qualifications r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_language_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_language_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_localization_receipt_audits' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_localization_receipt_audits r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_localization_recheck_holds' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_localization_recheck_holds r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_deployment_candidates' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_deployment_candidates r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_deployment_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_deployment_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_deployment_recheck_holds' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_deployment_recheck_holds r where r.tenant_id=(select t from scope)) x
 union all
 select 'worker_account_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from public.psi_tenant_worker_account_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'education_release_events' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from public.psi_tenant_education_release_events r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_worker_links' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_worker_links r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_worker_language_receipts' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_worker_language_receipts r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_assessment_requests' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_assessment_requests r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_assessment_decisions' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_assessment_decisions e join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=e.request_id where q.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_assessment_responses' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_assessment_responses r where r.tenant_id=(select t from scope)) x
 union all
 select 'safety_scenario_assessment_authority_witnesses' name,count(*) count,encode(pg_catalog.sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') digest
 from (select encode(pg_catalog.sha256(convert_to(to_jsonb(w)::text,'UTF8')),'hex') h from psi_enterprise_private.safety_scenario_assessment_authority_witnesses w join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=w.request_id where q.tenant_id=(select t from scope)) x
)
select jsonb_build_object('version',22,'tenantId',(select t from scope),'capturedAt',to_char(transaction_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'tables',(select jsonb_agg(to_jsonb(i) order by name) from inventory i));
commit;

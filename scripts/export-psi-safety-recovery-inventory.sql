-- Authorized database operator only. Export from a consistent, isolated source/restore snapshot.
-- psql -X -qAt -v ON_ERROR_STOP=1 -v tenant_id='tenant-uuid' -f scripts/export-psi-safety-recovery-inventory.sql > safety-inventory.json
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
 foreach name in array array['psi_enterprise_private.safety_work_records','psi_enterprise_private.safety_work_events','psi_enterprise_private.participation_releases','psi_enterprise_private.participation_targets','psi_enterprise_private.participation_responses','psi_enterprise_private.participation_action_events','psi_enterprise_private.participation_action_originals','psi_enterprise_private.education_translation_candidates','psi_enterprise_private.education_translation_events','public.psi_tenant_education_releases','public.psi_tenant_training_drafts','public.psi_tenant_worker_accounts','public.psi_tenant_workers','psi_enterprise_private.education_quiz_sets','psi_enterprise_private.education_quiz_events','psi_enterprise_private.education_quiz_responses','psi_enterprise_private.education_quiz_localizations','psi_enterprise_private.education_quiz_localization_events','psi_enterprise_private.education_quiz_receipt_audits','psi_enterprise_private.safety_scenario_sets','psi_enterprise_private.safety_scenario_events','psi_enterprise_private.safety_scenario_receipt_audits','psi_enterprise_private.safety_scenario_reviewer_qualifications','psi_enterprise_private.safety_scenario_reviewer_events','psi_enterprise_private.safety_scenario_recheck_holds','psi_enterprise_private.safety_scenario_qualification_audits','psi_enterprise_private.safety_scenario_localizations','psi_enterprise_private.safety_scenario_localization_events'] loop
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
)
select jsonb_build_object('version',9,'tenantId',(select t from scope),'capturedAt',to_char(transaction_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'tables',(select jsonb_agg(to_jsonb(i) order by name) from inventory i));
commit;

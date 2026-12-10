-- PHASE 05-7A. Independently approved translations bound to an immutable education release.
-- Apply after participation pilot, in isolated staging only.
begin;
create table psi_enterprise_private.education_translation_candidates(
 tenant_id uuid not null,release_id uuid not null,id uuid not null,
 language text not null check(language in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn')),
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 body text not null check(char_length(btrim(body)) between 2 and 12000),
 body_hash text not null check(body_hash ~ '^[0-9a-f]{64}$'),
 author_id uuid not null references auth.users(id),
 submitted_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,id),
 foreign key(tenant_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,release_id) on delete restrict
);
create table psi_enterprise_private.education_translation_events(
 tenant_id uuid not null,release_id uuid not null,candidate_id uuid not null,
 revision int not null check(revision in (1,2)),action text not null check(action in ('approve','reject','revoke')),
 actor_id uuid not null references auth.users(id),reason text not null check(char_length(btrim(reason)) between 10 and 1000),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,candidate_id,revision),
 foreign key(tenant_id,release_id,candidate_id) references psi_enterprise_private.education_translation_candidates(tenant_id,release_id,id) on delete restrict,
 check((revision=1 and action in ('approve','reject')) or (revision=2 and action='revoke'))
);
alter table psi_enterprise_private.education_translation_candidates enable row level security;
alter table psi_enterprise_private.education_translation_candidates force row level security;
alter table psi_enterprise_private.education_translation_events enable row level security;
alter table psi_enterprise_private.education_translation_events force row level security;
revoke all on psi_enterprise_private.education_translation_candidates,psi_enterprise_private.education_translation_events from public,anon,authenticated,service_role;
create function psi_enterprise_private.translation_admin(p_tenant uuid,p_site uuid,p_release uuid,p_action text,p_id uuid default null,p_language text default null,p_source_hash text default null,p_body text default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); r public.psi_tenant_education_releases%rowtype; c psi_enterprise_private.education_translation_candidates%rowtype; e psi_enterprise_private.education_translation_events%rowtype; digest text; bh text;
begin
 if actor is null or p_action is null or p_action not in ('list','submit','approve','reject','revoke') then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select x.* into r from public.psi_tenant_education_releases x join psi_enterprise_private.participation_releases b on b.tenant_id=x.tenant_id and b.release_id=x.id
 join public.psi_tenant_sites s on s.tenant_id=b.tenant_id and s.id=b.site_id and s.active
 where x.tenant_id=p_tenant and x.id=p_release and b.site_id=p_site for share of x,s;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 digest:=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex');
 if p_action='list' then
  if p_id is not null or p_language is not null or p_source_hash is not null or p_body is not null or p_reason is not null then raise exception 'Invalid' using errcode='22023';end if;
  return jsonb_build_object('sourceHash',digest,'sourceTextKo',r.source_text_ko,'releaseId',r.id,'draftRevision',r.draft_revision,'expiresAt',r.expires_at,'revoked',r.revoked,'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select t.id,t.language,t.body,t.body_hash,t.submitted_at,(t.author_id=actor) own_submission,coalesce(a.action,'pending') state
   from psi_enterprise_private.education_translation_candidates t left join lateral (select action from psi_enterprise_private.education_translation_events where tenant_id=t.tenant_id and release_id=t.release_id and candidate_id=t.id order by revision desc limit 1)a on true
   where t.tenant_id=p_tenant and t.release_id=p_release order by t.submitted_at desc,t.id limit 101)x),'[]'::jsonb));
 end if;
 if p_id is null or p_source_hash is distinct from digest then raise exception 'Source conflict' using errcode='40001';end if;
 if p_action in ('submit','approve') then
  if r.revoked or r.expires_at<=clock_timestamp() or not exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=r.created_by and status='active' and role in ('owner','admin')) then raise exception 'Forbidden' using errcode='42501';end if;
  perform 1 from public.psi_tenant_training_drafts where tenant_id=p_tenant and id=r.draft_id and revision=r.draft_revision and worker_ids=r.worker_ids for share;
  if not found then raise exception 'Source conflict' using errcode='40001';end if;
 end if;
 if p_action='submit' then
  if p_language is null or p_language not in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn') or p_body is null or char_length(btrim(p_body)) not between 2 and 12000 or p_reason is not null then raise exception 'Invalid' using errcode='22023';end if;
  bh:=encode(pg_catalog.sha256(convert_to(btrim(p_body),'UTF8')),'hex');
  select * into c from psi_enterprise_private.education_translation_candidates where tenant_id=p_tenant and release_id=p_release and id=p_id;
  if found then
   if c.author_id<>actor or c.language<>p_language or c.source_hash<>digest or c.body_hash<>bh or c.body<>btrim(p_body) then raise exception 'Conflict' using errcode='23505';end if;
  else
   if (select count(*) from psi_enterprise_private.education_translation_candidates where tenant_id=p_tenant and release_id=p_release)>=100 then raise exception 'Limit' using errcode='23514';end if;
   if exists(select 1 from psi_enterprise_private.education_translation_candidates t where t.tenant_id=p_tenant and t.release_id=p_release and t.language=p_language and not exists(select 1 from psi_enterprise_private.education_translation_events where tenant_id=t.tenant_id and release_id=t.release_id and candidate_id=t.id)) then raise exception 'Pending candidate' using errcode='23505';end if;
   insert into psi_enterprise_private.education_translation_candidates(tenant_id,release_id,id,language,source_hash,body,body_hash,author_id) values(p_tenant,p_release,p_id,p_language,digest,btrim(p_body),bh,actor);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted','bodyHash',bh);
 end if;
 if p_language is not null or p_body is not null or p_reason is null or char_length(btrim(p_reason)) not between 10 and 1000 then raise exception 'Invalid' using errcode='22023';end if;
 select * into c from psi_enterprise_private.education_translation_candidates where tenant_id=p_tenant and release_id=p_release and id=p_id;
 if not found or c.source_hash<>digest or (p_action in ('approve','reject') and c.author_id=actor) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into e from psi_enterprise_private.education_translation_events where tenant_id=p_tenant and release_id=p_release and candidate_id=p_id order by revision desc limit 1;
 if e.action=p_action and e.actor_id=actor and e.reason=btrim(p_reason) then return jsonb_build_object('id',p_id,'state',p_action,'bodyHash',c.body_hash);end if;
 if (p_action in ('approve','reject') and e.revision is not null) or (p_action='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_action='approve' and exists(select 1 from psi_enterprise_private.education_translation_candidates t join psi_enterprise_private.education_translation_events a on a.tenant_id=t.tenant_id and a.release_id=t.release_id and a.candidate_id=t.id and a.action='approve'
 where t.tenant_id=p_tenant and t.release_id=p_release and t.language=c.language and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=t.tenant_id and z.release_id=t.release_id and z.candidate_id=t.id and z.action='revoke')) then raise exception 'Revoke old approval first' using errcode='40001';end if;
 insert into psi_enterprise_private.education_translation_events(tenant_id,release_id,candidate_id,revision,action,actor_id,reason) values(p_tenant,p_release,p_id,case when p_action='revoke' then 2 else 1 end,p_action,actor,btrim(p_reason));
 return jsonb_build_object('id',p_id,'state',p_action,'bodyHash',c.body_hash);
end $fn$;
create function psi_enterprise_private.translation_worker(p_release uuid,p_worker uuid,p_language text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v jsonb; t uuid; h text; c psi_enterprise_private.education_translation_candidates%rowtype;
begin
 if auth.uid() is null or p_language is null or p_language not in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then raise exception 'Forbidden' using errcode='42501';end if;
 -- Reuse the exact bound-account, active site, education validity and revision checks.
 v:=psi_enterprise_private.participation_worker(p_release,p_worker);
 if v->>'state'='not_enabled' then return jsonb_build_object('state','unavailable');end if;
 select tenant_id,encode(pg_catalog.sha256(convert_to(source_text_ko,'UTF8')),'hex') into t,h from public.psi_tenant_education_releases where id=p_release;
 select x.* into c from psi_enterprise_private.education_translation_candidates x join psi_enterprise_private.education_translation_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.candidate_id=x.id and a.action='approve'
 where x.tenant_id=t and x.release_id=p_release and x.language=p_language and x.source_hash=h
 and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.candidate_id=x.id and z.action='revoke');
 if not found then return jsonb_build_object('state','unavailable');end if;
 return jsonb_build_object('state','approved','id',c.id,'language',c.language,'sourceHash',c.source_hash,'bodyHash',c.body_hash,'body',c.body);
end $fn$;
revoke all on function psi_enterprise_private.translation_admin(uuid,uuid,uuid,text,uuid,text,text,text,text),psi_enterprise_private.translation_worker(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.translation_admin(uuid,uuid,uuid,text,uuid,text,text,text,text),psi_enterprise_private.translation_worker(uuid,uuid,text) to authenticated;
create function public.psi_enterprise_translation_admin(p_tenant uuid,p_site uuid,p_release uuid,p_action text,p_id uuid default null,p_language text default null,p_source_hash text default null,p_body text default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.translation_admin(p_tenant,p_site,p_release,p_action,p_id,p_language,p_source_hash,p_body,p_reason) $fn$;
create function public.psi_enterprise_translation_worker(p_release uuid,p_worker uuid,p_language text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.translation_worker(p_release,p_worker,p_language) $fn$;
revoke all on function public.psi_enterprise_translation_admin(uuid,uuid,uuid,text,uuid,text,text,text,text),public.psi_enterprise_translation_worker(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_translation_admin(uuid,uuid,uuid,text,uuid,text,text,text,text),public.psi_enterprise_translation_worker(uuid,uuid,text) to authenticated;
commit;

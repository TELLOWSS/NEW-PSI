-- PHASE 05-5: account-bound five-stage worker participation, isolated candidate.
-- Depends on legacy education release + enterprise site admin + scoped accounts + creator command gate.
begin;
create table psi_enterprise_private.participation_releases(
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,
 bound_by uuid not null references auth.users(id),bound_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id),unique(tenant_id,site_id,release_id),
 foreign key(tenant_id,release_id) references public.psi_tenant_education_releases(tenant_id,id) on delete restrict,
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict
);
create table psi_enterprise_private.participation_targets(
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,worker_id uuid not null,
 user_id uuid not null references auth.users(id),account_revision int not null,
 primary key(tenant_id,release_id,worker_id),unique(tenant_id,release_id,user_id),
 foreign key(tenant_id,site_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,site_id,release_id) on delete restrict,
 foreign key(tenant_id,worker_id) references public.psi_tenant_worker_accounts(tenant_id,worker_id) on delete restrict
);
create table psi_enterprise_private.participation_responses(
 tenant_id uuid not null,release_id uuid not null,worker_id uuid not null,request_id uuid not null,
 actor_id uuid not null references auth.users(id),task text not null,hazard text not null,grade text not null check(grade in ('high','medium','low')),
 measure text not null,commitment text not null,received_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,worker_id),unique(tenant_id,release_id,request_id),
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict,
 check(char_length(btrim(task)) between 2 and 500 and char_length(btrim(hazard)) between 2 and 1000 and char_length(btrim(measure)) between 2 and 1000 and char_length(btrim(commitment)) between 2 and 1000)
);
do $fn$ declare t text;begin
 foreach t in array array['participation_releases','participation_targets','participation_responses'] loop
 execute format('alter table psi_enterprise_private.%I enable row level security',t);
 execute format('alter table psi_enterprise_private.%I force row level security',t);
 execute format('revoke all on psi_enterprise_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $fn$;
create function psi_enterprise_private.participation_bind(p_tenant uuid,p_site uuid,p_release uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare r public.psi_tenant_education_releases%rowtype; s public.psi_tenant_sites%rowtype; n int; old_site uuid;
begin
 if auth.uid() is null or p_tenant is null or p_site is null or p_release is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=auth.uid() and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select * into s from public.psi_tenant_sites where tenant_id=p_tenant and id=p_site and active for share;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select * into r from public.psi_tenant_education_releases where tenant_id=p_tenant and id=p_release and not revoked and expires_at>clock_timestamp() for share;
 if not found or r.site_name<>s.name or (select count(*) from public.psi_tenant_sites where tenant_id=p_tenant and active and name=r.site_name)<>1 then raise exception 'Release site mismatch' using errcode='42501';end if;
 perform 1 from public.psi_tenant_training_drafts where tenant_id=p_tenant and id=r.draft_id and revision=r.draft_revision and worker_ids=r.worker_ids for share;
 if not found then raise exception 'Release superseded' using errcode='42501';end if;
 if not exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=r.created_by and status='active' and role in ('owner','admin')) then raise exception 'Forbidden' using errcode='42501';end if;
 select site_id into old_site from psi_enterprise_private.participation_releases where tenant_id=p_tenant and release_id=p_release;
 if found then
  if old_site<>p_site then raise exception 'Conflict' using errcode='23505';end if;
  return jsonb_build_object('releaseId',p_release,'siteId',p_site,'state','bound','targetCount',(select count(*) from psi_enterprise_private.participation_targets where tenant_id=p_tenant and release_id=p_release));
 end if;
 insert into psi_enterprise_private.participation_releases(tenant_id,site_id,release_id,bound_by) values(p_tenant,p_site,p_release,auth.uid());
 insert into psi_enterprise_private.participation_targets(tenant_id,site_id,release_id,worker_id,user_id,account_revision)
 select p_tenant,p_site,p_release,a.worker_id,a.user_id,a.revision from public.psi_tenant_worker_accounts a
 join public.psi_tenant_workers w on w.tenant_id=a.tenant_id and w.id=a.worker_id and w.active
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) and lower(u.email)=a.email
 where a.tenant_id=p_tenant and a.worker_id=any(r.worker_ids) and a.active;
 get diagnostics n=row_count;
 if n<>cardinality(r.worker_ids) then raise exception 'Targets unavailable' using errcode='23514';end if;
 return jsonb_build_object('releaseId',p_release,'siteId',p_site,'state','bound','targetCount',n);
end $fn$;
create function psi_enterprise_private.participation_worker(p_release uuid,p_worker uuid,p_request uuid default null,p_task text default null,p_hazard text default null,p_grade text default null,p_measure text default null,p_commitment text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare t psi_enterprise_private.participation_targets%rowtype; e psi_enterprise_private.participation_responses%rowtype; tenant uuid; material jsonb;
begin
 if auth.uid() is null or p_release is null or p_worker is null then raise exception 'Forbidden' using errcode='42501';end if;
 -- Legacy education read independently checks expiry, revocation, publisher, draft and active verified account.
 material:=public.psi_read_worker_education(p_release,p_worker);
 select tenant_id into tenant from public.psi_tenant_education_releases where id=p_release;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(tenant::text,0));
 -- Lock mutable authorization rows and re-evaluate after lock; never trust the link alone.
 perform 1 from public.psi_tenant_education_releases r join public.psi_tenant_training_drafts d on d.tenant_id=r.tenant_id and d.id=r.draft_id
 join public.psi_tenant_memberships m on m.tenant_id=r.tenant_id and m.user_id=r.created_by
 where r.id=p_release for share of r,d,m;
 material:=public.psi_read_worker_education(p_release,p_worker);
 select x.* into t from psi_enterprise_private.participation_targets x
 join public.psi_tenant_worker_accounts a on a.tenant_id=x.tenant_id and a.worker_id=x.worker_id and a.user_id=x.user_id and a.revision=x.account_revision and a.active
 join public.psi_tenant_workers w on w.tenant_id=a.tenant_id and w.id=a.worker_id and w.active
 join public.psi_tenant_sites s on s.tenant_id=x.tenant_id and s.id=x.site_id and s.active
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) and lower(u.email)=a.email
 where x.tenant_id=tenant and x.release_id=p_release and x.worker_id=p_worker and x.user_id=auth.uid() for share of a,w,s,u;
 if not found then
  if p_request is null and not exists(select 1 from psi_enterprise_private.participation_releases where tenant_id=tenant and release_id=p_release) then return jsonb_build_object('state','not_enabled');end if;
  raise exception 'Forbidden' using errcode='42501';
 end if;
 material:=public.psi_read_worker_education(p_release,p_worker);
 if p_request is null then
  if p_task is not null or p_hazard is not null or p_grade is not null or p_measure is not null or p_commitment is not null then raise exception 'Invalid' using errcode='22023';end if;
  select * into e from psi_enterprise_private.participation_responses where tenant_id=tenant and release_id=p_release and worker_id=p_worker;
  if found then return jsonb_build_object('state','received','requestId',e.request_id,'receivedAt',e.received_at);end if;
  return jsonb_build_object('state','open');
 end if;
 if p_task is null or char_length(btrim(p_task)) not between 2 and 500 or p_hazard is null or char_length(btrim(p_hazard)) not between 2 and 1000 or p_grade is null or p_grade not in ('high','medium','low') or p_measure is null or char_length(btrim(p_measure)) not between 2 and 1000 or p_commitment is null or char_length(btrim(p_commitment)) not between 2 and 1000 then raise exception 'Invalid' using errcode='22023';end if;
 select * into e from psi_enterprise_private.participation_responses where tenant_id=tenant and release_id=p_release and worker_id=p_worker;
 if found then
  if e.actor_id<>auth.uid() or e.request_id<>p_request or e.task<>btrim(p_task) or e.hazard<>btrim(p_hazard) or e.grade<>p_grade or e.measure<>btrim(p_measure) or e.commitment<>btrim(p_commitment) then raise exception 'Conflict' using errcode='23505';end if;
 else
  insert into psi_enterprise_private.participation_responses(tenant_id,release_id,worker_id,request_id,actor_id,task,hazard,grade,measure,commitment) values(tenant,p_release,p_worker,p_request,auth.uid(),btrim(p_task),btrim(p_hazard),p_grade,btrim(p_measure),btrim(p_commitment)) returning * into e;
 end if;
 return jsonb_build_object('state','received','requestId',e.request_id,'receivedAt',e.received_at);
end $fn$;
create function psi_enterprise_private.participation_summary(p_tenant uuid,p_site uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare role text:=psi_enterprise_private.equipment_actor(p_tenant,p_site);
begin
 if role is null or role not in ('field','hq','executive') then raise exception 'Forbidden' using errcode='42501';end if;
 if role in ('hq','executive') and (jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(auth.uid(),p_tenant,p_site)) then raise exception 'Overview paused' using errcode='55000';end if;
 return jsonb_build_object('role',role,'asOf',statement_timestamp(),'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
  select b.release_id,r.title,r.expires_at,r.revoked,count(t.worker_id) target_count,count(e.worker_id) received_count,
  count(e.worker_id) filter(where e.grade='high') high_count
  from psi_enterprise_private.participation_releases b join public.psi_tenant_education_releases r on r.tenant_id=b.tenant_id and r.id=b.release_id
  join psi_enterprise_private.participation_targets t on t.tenant_id=b.tenant_id and t.release_id=b.release_id
  left join psi_enterprise_private.participation_responses e on e.tenant_id=t.tenant_id and e.release_id=t.release_id and e.worker_id=t.worker_id
  where b.tenant_id=p_tenant and b.site_id=p_site group by b.release_id,r.title,r.expires_at,r.revoked,b.bound_at order by b.bound_at desc,b.release_id limit 101
 )x),'[]'::jsonb));
end $fn$;
revoke all on function psi_enterprise_private.participation_bind(uuid,uuid,uuid),psi_enterprise_private.participation_worker(uuid,uuid,uuid,text,text,text,text,text),psi_enterprise_private.participation_summary(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.participation_bind(uuid,uuid,uuid),psi_enterprise_private.participation_worker(uuid,uuid,uuid,text,text,text,text,text),psi_enterprise_private.participation_summary(uuid,uuid) to authenticated;
create function public.psi_enterprise_participation_bind(p_tenant uuid,p_site uuid,p_release uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.participation_bind(p_tenant,p_site,p_release) $fn$;
create function public.psi_enterprise_participation_worker(p_release uuid,p_worker uuid,p_request uuid default null,p_task text default null,p_hazard text default null,p_grade text default null,p_measure text default null,p_commitment text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.participation_worker(p_release,p_worker,p_request,p_task,p_hazard,p_grade,p_measure,p_commitment) $fn$;
create function public.psi_enterprise_participation_summary(p_tenant uuid,p_site uuid) returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.participation_summary(p_tenant,p_site) $fn$;
revoke all on function public.psi_enterprise_participation_bind(uuid,uuid,uuid),public.psi_enterprise_participation_worker(uuid,uuid,uuid,text,text,text,text,text),public.psi_enterprise_participation_summary(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_participation_bind(uuid,uuid,uuid),public.psi_enterprise_participation_worker(uuid,uuid,uuid,text,text,text,text,text),public.psi_enterprise_participation_summary(uuid,uuid) to authenticated;
commit;

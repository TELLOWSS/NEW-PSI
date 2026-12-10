-- P0-2 pilot candidate. Requires tenant identity + role_handoff_site_identity + role_handoff.
-- NOT an automatic migration. No live data change, grants or accounts are seeded.
begin;
create schema if not exists psi_enterprise_private;
revoke all on schema psi_enterprise_private from public,anon;
grant usage on schema psi_enterprise_private to authenticated;

create table public.psi_enterprise_provisioners (
 tenant_id uuid not null, user_id uuid not null, active boolean not null default false,
 primary key(tenant_id,user_id),
 foreign key(tenant_id,user_id) references public.psi_tenant_memberships(tenant_id,user_id) on delete restrict
);
create table public.psi_enterprise_provisioning_events (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.psi_tenants(id) on delete restrict,
 site_id uuid not null, actor_id uuid not null references auth.users(id),
 target_id uuid references auth.users(id), action text not null check(action in ('create_site','assign','revoke')),
 work_role text check(work_role in ('field','hq','executive')),
 reason text not null check(char_length(btrim(reason)) between 2 and 500),
 recorded_at timestamptz not null default clock_timestamp(),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict
);
alter table public.psi_enterprise_provisioners enable row level security;
alter table public.psi_enterprise_provisioners force row level security;
alter table public.psi_enterprise_provisioning_events enable row level security;
alter table public.psi_enterprise_provisioning_events force row level security;
revoke all on public.psi_enterprise_provisioners,public.psi_enterprise_provisioning_events from public,anon,authenticated,service_role;
grant select,insert,update on public.psi_enterprise_provisioners to service_role;
grant select on public.psi_enterprise_provisioning_events to service_role;

-- Privileged work is confined to a non-exposed schema. Every call rechecks explicit grant and active company role.
create function psi_enterprise_private.site_admin(p_tenant uuid,p_action text,p_site uuid,p_name text,p_target uuid,p_role text,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target_role text; found_site uuid; existing_role text;
begin
 if actor is null or p_tenant is null or not exists(
  select 1 from public.psi_enterprise_provisioners g
  join public.psi_tenant_memberships m using(tenant_id,user_id)
  where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin')
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='list' then
  if p_site is not null or p_name is not null or p_target is not null or p_role is not null or p_reason is not null then raise exception 'Invalid' using errcode='22023'; end if;
  return jsonb_build_object(
   'sites',coalesce((select jsonb_agg(to_jsonb(s) order by s.name,s.id) from (select id,name,active from public.psi_tenant_sites where tenant_id=p_tenant order by name,id limit 501) s),'[]'::jsonb),
   'members',coalesce((select jsonb_agg(to_jsonb(m) order by m.user_id) from (select user_id,role from public.psi_tenant_memberships where tenant_id=p_tenant and status='active' and user_id<>actor order by user_id limit 501) m),'[]'::jsonb),
   'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.site_id,a.user_id) from (select x.site_id,x.user_id,x.work_role,(x.active and sm.status='active' and m.status='active' and s.active) as active
    from public.psi_role_handoff_assignments x join public.psi_tenant_site_memberships sm using(tenant_id,site_id,user_id)
    join public.psi_tenant_memberships m using(tenant_id,user_id) join public.psi_tenant_sites s on s.tenant_id=x.tenant_id and s.id=x.site_id
    where x.tenant_id=p_tenant order by x.site_id,x.user_id limit 2001) a),'[]'::jsonb));
 end if;
 if p_action is null or p_action not in ('create_site','assign','revoke') or p_reason is null or char_length(btrim(p_reason)) not between 2 and 500 then raise exception 'Invalid' using errcode='22023'; end if;
 -- Serialize this tenant's provisioning writes; never overwrite existing role assignments.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 if not exists(select 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
  where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin'))
 then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='create_site' then
  if p_site is not null or p_target is not null or p_role is not null or p_name is null or char_length(btrim(p_name)) not between 2 and 160 then raise exception 'Invalid' using errcode='22023'; end if;
  if exists(select 1 from public.psi_tenant_sites where tenant_id=p_tenant and lower(btrim(name))=lower(btrim(p_name))) then raise exception 'Duplicate' using errcode='23505'; end if;
  insert into public.psi_tenant_sites(tenant_id,name) values(p_tenant,btrim(p_name)) returning id into found_site;
 else
  if p_site is null or p_target is null or p_target=actor or p_name is not null then raise exception 'Invalid' using errcode='22023'; end if;
  select id into found_site from public.psi_tenant_sites where tenant_id=p_tenant and id=p_site and active for update;
  if found_site is null then raise exception 'Forbidden' using errcode='42501'; end if;
  select role into target_role from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=p_target and status='active' for update;
  if target_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
  select work_role into existing_role from public.psi_role_handoff_assignments where tenant_id=p_tenant and site_id=p_site and user_id=p_target for update;
  if p_action='assign' then
   if p_role is null or not ((p_role='field' and target_role='reviewer') or (p_role='executive' and target_role='viewer') or (p_role='hq' and target_role='admin')) then raise exception 'Forbidden' using errcode='42501'; end if;
   if existing_role is not null and existing_role<>p_role then raise exception 'Existing role differs' using errcode='40001'; end if;
   insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id,status) values(p_tenant,p_site,p_target,'active')
    on conflict(tenant_id,site_id,user_id) do update set status='active';
   insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role,active) values(p_tenant,p_site,p_target,p_role,true)
    on conflict(tenant_id,site_id,user_id) do update set active=true;
  else
   if p_role is not null or existing_role is null then raise exception 'Invalid' using errcode='22023'; end if;
   update public.psi_role_handoff_assignments set active=false where tenant_id=p_tenant and site_id=p_site and user_id=p_target;
   update public.psi_tenant_site_memberships set status='suspended' where tenant_id=p_tenant and site_id=p_site and user_id=p_target;
  end if;
 end if;
 insert into public.psi_enterprise_provisioning_events(tenant_id,site_id,actor_id,target_id,action,work_role,reason)
 values(p_tenant,found_site,actor,p_target,p_action,coalesce(p_role,existing_role),btrim(p_reason));
 return jsonb_build_object('siteId',found_site,'action',p_action);
end $$;
revoke all on function psi_enterprise_private.site_admin(uuid,text,uuid,text,uuid,text,text) from public,anon,service_role;
grant execute on function psi_enterprise_private.site_admin(uuid,text,uuid,text,uuid,text,text) to authenticated;
create function public.psi_enterprise_site_admin(p_tenant uuid,p_action text,p_site uuid,p_name text,p_target uuid,p_role text,p_reason text)
returns jsonb language sql security invoker set search_path='' as $$
 select psi_enterprise_private.site_admin(p_tenant,p_action,p_site,p_name,p_target,p_role,p_reason)
$$;
revoke all on function public.psi_enterprise_site_admin(uuid,text,uuid,text,uuid,text,text) from public,anon,service_role;
grant execute on function public.psi_enterprise_site_admin(uuid,text,uuid,text,uuid,text,text) to authenticated;
commit;

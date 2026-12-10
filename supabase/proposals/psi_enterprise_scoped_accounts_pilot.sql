-- P0-2 scoped account directory candidate. Requires site-admin and account-invite proposals.
-- Intentionally independent of broad legacy tenant memberships; no business-data grants.
begin;
create table psi_enterprise_private.scoped_accounts (
 invite_id uuid primary key references psi_enterprise_private.account_invites(id) on delete restrict,
 activated_by uuid not null references auth.users(id),
 activated_at timestamptz not null default clock_timestamp(),
 revoked_by uuid references auth.users(id), revoked_at timestamptz,
 check((revoked_by is null)=(revoked_at is null))
);
create table psi_enterprise_private.scoped_account_events (
 id uuid primary key default gen_random_uuid(),
 invite_id uuid not null references psi_enterprise_private.scoped_accounts(invite_id) on delete restrict,
 actor_id uuid not null references auth.users(id),
 action text not null check(action in ('activate','revoke')),
 reason text not null check(char_length(btrim(reason)) between 2 and 500),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table psi_enterprise_private.scoped_accounts enable row level security;
alter table psi_enterprise_private.scoped_accounts force row level security;
alter table psi_enterprise_private.scoped_account_events enable row level security;
alter table psi_enterprise_private.scoped_account_events force row level security;
revoke all on psi_enterprise_private.scoped_accounts,psi_enterprise_private.scoped_account_events from public,anon,authenticated,service_role;
grant select on psi_enterprise_private.scoped_accounts,psi_enterprise_private.scoped_account_events to service_role;

create function psi_enterprise_private.scope_admin(p_tenant uuid,p_action text,p_invite uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; inv psi_enterprise_private.account_invites%rowtype;
begin
 select m.role into actor_role from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m;
 if actor is null or actor_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='list' then
  if p_invite is not null or p_reason is not null then raise exception 'Invalid' using errcode='22023'; end if;
  return jsonb_build_object('accounts',coalesce((select jsonb_agg(to_jsonb(x) order by x.accepted_at desc,x.id) from
   (select i.id,i.site_id,i.email,i.work_role,i.accepted_at,
    case when i.revoked_at is not null or a.revoked_at is not null then 'revoked'
     when a.invite_id is not null and s.active and u.email_confirmed_at is not null and lower(btrim(u.email))=i.email
       and not exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=i.tenant_id and m.user_id=i.accepted_by)
       then 'active' when a.invite_id is not null then 'blocked' else 'pending' end as state
    from psi_enterprise_private.account_invites i join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
    join auth.users u on u.id=i.accepted_by left join psi_enterprise_private.scoped_accounts a on a.invite_id=i.id
    where i.tenant_id=p_tenant and i.accepted_at is not null order by i.accepted_at desc,i.id limit 201) x),'[]'::jsonb));
 end if;
 if p_action is null or p_action not in ('activate','revoke') or p_invite is null or p_reason is null or char_length(btrim(p_reason)) not between 2 and 500 then raise exception 'Invalid' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 select * into inv from psi_enterprise_private.account_invites where tenant_id=p_tenant and id=p_invite for update;
 if not found or inv.accepted_by is null or inv.accepted_by=actor or (inv.work_role='hq' and actor_role<>'owner') then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='activate' then
  if inv.revoked_at is not null or not exists(select 1 from public.psi_tenant_sites where tenant_id=p_tenant and id=inv.site_id and active)
    or not exists(select 1 from auth.users where id=inv.accepted_by and email_confirmed_at is not null and lower(btrim(email))=inv.email)
    or not exists(select 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
        where g.tenant_id=p_tenant and g.user_id=inv.issued_by and g.active and m.status='active' and (m.role='owner' or (m.role='admin' and inv.work_role<>'hq')))
    or exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=inv.accepted_by)
    or exists(select 1 from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
        where i.tenant_id=p_tenant and i.accepted_by=inv.accepted_by and a.revoked_at is null and i.revoked_at is null and (i.site_id=inv.site_id or i.work_role<>inv.work_role))
  then raise exception 'Forbidden' using errcode='42501'; end if;
  insert into psi_enterprise_private.scoped_accounts(invite_id,activated_by) values(inv.id,actor);
 else
  update psi_enterprise_private.scoped_accounts set revoked_by=actor,revoked_at=clock_timestamp() where invite_id=inv.id and revoked_at is null;
  if not found then raise exception 'Conflict' using errcode='40001'; end if;
 end if;
 insert into psi_enterprise_private.scoped_account_events(invite_id,actor_id,action,reason) values(inv.id,actor,p_action,btrim(p_reason));
 return jsonb_build_object('id',inv.id,'state',case when p_action='activate' then 'active' else 'revoked' end);
end $$;

-- The caller cannot supply a tenant/site/user filter. Identity comes only from auth.uid().
create function psi_enterprise_private.scope_directory() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Forbidden' using errcode='42501'; end if;
 return jsonb_build_object('assignments',coalesce((select jsonb_agg(to_jsonb(d) order by d.tenant_name,d.site_name,d.site_id) from
 (select i.tenant_id,t.name as tenant_name,i.site_id,s.name as site_name,i.work_role
  from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
  join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
  join public.psi_tenants t on t.id=i.tenant_id
  join auth.users u on u.id=i.accepted_by
  where i.accepted_by=actor and i.revoked_at is null and a.revoked_at is null and s.active
   and u.email_confirmed_at is not null and lower(btrim(u.email))=i.email
   and not exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=i.tenant_id and m.user_id=actor)
  order by t.name,s.name,i.site_id limit 201) d),'[]'::jsonb));
end $$;
revoke all on function psi_enterprise_private.scope_admin(uuid,text,uuid,text),psi_enterprise_private.scope_directory() from public,anon,service_role;
grant execute on function psi_enterprise_private.scope_admin(uuid,text,uuid,text),psi_enterprise_private.scope_directory() to authenticated;
create function public.psi_enterprise_scope_admin(p_tenant uuid,p_action text,p_invite uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$ select psi_enterprise_private.scope_admin(p_tenant,p_action,p_invite,p_reason) $$;
create function public.psi_enterprise_scope_directory() returns jsonb language sql stable security invoker set search_path='' as $$ select psi_enterprise_private.scope_directory() $$;
revoke all on function public.psi_enterprise_scope_admin(uuid,text,uuid,text),public.psi_enterprise_scope_directory() from public,anon,service_role;
grant execute on function public.psi_enterprise_scope_admin(uuid,text,uuid,text),public.psi_enterprise_scope_directory() to authenticated;
commit;

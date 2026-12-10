-- P0-2 onboarding candidate only. Apply to disposable test DB after site-admin proposal.
-- Existing broad tenant RLS must be isolated BEFORE granting memberships.
-- This proposal intentionally never inserts/updates tenant memberships or grants access.
begin;
create table psi_enterprise_private.account_invites (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null, site_id uuid not null,
 email text not null check(email=lower(btrim(email)) and char_length(email) between 5 and 320),
 work_role text not null check(work_role in ('field','hq','executive')),
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 issued_by uuid not null references auth.users(id),
 reason text not null check(char_length(btrim(reason)) between 2 and 500),
 issued_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default (clock_timestamp()+interval '24 hours'),
 accepted_by uuid references auth.users(id), accepted_at timestamptz,
 revoked_by uuid references auth.users(id), revoked_at timestamptz,
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict,
 check((accepted_by is null)=(accepted_at is null)),
 check((revoked_by is null)=(revoked_at is null)),
 check(expires_at>issued_at and expires_at<=issued_at+interval '25 hours')
);
alter table psi_enterprise_private.account_invites enable row level security;
alter table psi_enterprise_private.account_invites force row level security;
revoke all on psi_enterprise_private.account_invites from public,anon,authenticated,service_role;
grant select on psi_enterprise_private.account_invites to service_role;
create function psi_enterprise_private.invite_admin(p_tenant uuid,p_action text,p_site uuid,p_email text,p_role text,p_hash text,p_reason text,p_invite uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); invite_id uuid; expiry timestamptz; caller_role text; own_email text;
begin
 select m.role into caller_role from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin');
 if actor is null or caller_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='list' then
  if p_site is not null or p_email is not null or p_role is not null or p_hash is not null or p_reason is not null or p_invite is not null then raise exception 'Invalid' using errcode='22023'; end if;
  return jsonb_build_object('invites',coalesce((select jsonb_agg(to_jsonb(i) order by i.issued_at desc,i.id) from
   (select id,site_id,email,work_role,issued_at,expires_at,accepted_at,revoked_at from psi_enterprise_private.account_invites where tenant_id=p_tenant order by issued_at desc,id limit 201) i),'[]'::jsonb));
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 -- Lock active authority rows throughout the transaction.
 select m.role into caller_role from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m;
 if caller_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='issue' then
  if p_invite is not null or p_site is null or p_email is null or char_length(p_email)>320 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or p_role is null or p_role not in ('field','hq','executive') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_reason is null or char_length(btrim(p_reason)) not between 2 and 500 then raise exception 'Invalid' using errcode='22023'; end if;
  if p_role='hq' and caller_role<>'owner' then raise exception 'Forbidden' using errcode='42501'; end if;
  select lower(btrim(email)) into own_email from auth.users where id=actor;
  if own_email=lower(btrim(p_email)) then raise exception 'Forbidden' using errcode='42501'; end if;
  if not exists(select 1 from public.psi_tenant_sites where tenant_id=p_tenant and id=p_site and active) then raise exception 'Forbidden' using errcode='42501'; end if;
  if exists(select 1 from psi_enterprise_private.account_invites where tenant_id=p_tenant and site_id=p_site and email=lower(btrim(p_email)) and revoked_at is null and (accepted_at is not null or expires_at>clock_timestamp())) then raise exception 'Duplicate' using errcode='23505'; end if;
  insert into psi_enterprise_private.account_invites(tenant_id,site_id,email,work_role,token_hash,issued_by,reason)
  values(p_tenant,p_site,lower(btrim(p_email)),p_role,p_hash,actor,btrim(p_reason)) returning id,expires_at into invite_id,expiry;
  return jsonb_build_object('id',invite_id,'expiresAt',expiry,'state','issued');
 elsif p_action='revoke' then
  if p_invite is null or p_site is not null or p_email is not null or p_role is not null or p_hash is not null or p_reason is not null then raise exception 'Invalid' using errcode='22023'; end if;
  update psi_enterprise_private.account_invites set revoked_by=actor,revoked_at=clock_timestamp()
  where tenant_id=p_tenant and id=p_invite and revoked_at is null and (work_role<>'hq' or caller_role='owner')
  returning id into invite_id;
  if invite_id is null then raise exception 'Forbidden' using errcode='42501'; end if;
  return jsonb_build_object('id',invite_id,'state','revoked');
 else raise exception 'Invalid' using errcode='22023'; end if;
end $$;
create function psi_enterprise_private.invite_accept(p_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); verified_email text; inv psi_enterprise_private.account_invites%rowtype;
begin
 if actor is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Forbidden' using errcode='42501'; end if;
 select lower(btrim(email)) into verified_email from auth.users where id=actor and email_confirmed_at is not null;
 if verified_email is null then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into inv from psi_enterprise_private.account_invites where token_hash=p_hash and email=verified_email and revoked_at is null and expires_at>clock_timestamp() for update;
 if not found or inv.issued_by=actor or inv.accepted_at is not null then raise exception 'Forbidden' using errcode='42501'; end if;
 if not exists(select 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id) where g.tenant_id=inv.tenant_id and g.user_id=inv.issued_by and g.active and m.status='active' and (m.role='owner' or (m.role='admin' and inv.work_role<>'hq'))) or not exists(select 1 from public.psi_tenant_sites where tenant_id=inv.tenant_id and id=inv.site_id and active) then raise exception 'Forbidden' using errcode='42501'; end if;
 update psi_enterprise_private.account_invites set accepted_by=actor,accepted_at=clock_timestamp() where id=inv.id;
 -- Verified identity recorded only. NEVER activate broad tenant membership here.
 return jsonb_build_object('state','verified_pending_scope');
end $$;
revoke all on function psi_enterprise_private.invite_admin(uuid,text,uuid,text,text,text,text,uuid),psi_enterprise_private.invite_accept(text) from public,anon,service_role;
grant execute on function psi_enterprise_private.invite_admin(uuid,text,uuid,text,text,text,text,uuid),psi_enterprise_private.invite_accept(text) to authenticated;
create function public.psi_enterprise_invite_admin(p_tenant uuid,p_action text,p_site uuid,p_email text,p_role text,p_hash text,p_reason text,p_invite uuid) returns jsonb language sql security invoker set search_path='' as $$ select psi_enterprise_private.invite_admin(p_tenant,p_action,p_site,p_email,p_role,p_hash,p_reason,p_invite) $$;
create function public.psi_enterprise_invite_accept(p_hash text) returns jsonb language sql security invoker set search_path='' as $$ select psi_enterprise_private.invite_accept(p_hash) $$;
revoke all on function public.psi_enterprise_invite_admin(uuid,text,uuid,text,text,text,text,uuid),public.psi_enterprise_invite_accept(text) from public,anon,service_role;
grant execute on function public.psi_enterprise_invite_admin(uuid,text,uuid,text,text,text,text,uuid),public.psi_enterprise_invite_accept(text) to authenticated;
commit;

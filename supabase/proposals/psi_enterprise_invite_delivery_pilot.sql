-- P0-5-3: apply after account_invites pilot to an isolated staging database.
-- Authentication identity creation is separate from enterprise access activation.
begin;
create table psi_enterprise_private.invite_deliveries(
 invite_id uuid primary key references psi_enterprise_private.account_invites(id) on delete restrict,
 tenant_id uuid not null references public.psi_tenants(id) on delete restrict,
 actor_id uuid not null references auth.users(id) on delete restrict,
 attempt_id uuid not null unique,
 email_digest text not null unique check(email_digest ~ '^[0-9a-f]{64}
 state text not null check(state in ('claimed','provider_accepted','unconfirmed')),
 claimed_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 check((state='claimed')=(finished_at is null))
);
alter table psi_enterprise_private.invite_deliveries enable row level security;
alter table psi_enterprise_private.invite_deliveries force row level security;
revoke all on psi_enterprise_private.invite_deliveries from public,anon,authenticated,service_role;
-- Only a server that has independently verified the caller can invoke these two functions.
create function psi_enterprise_private.invite_delivery_claim(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare inv psi_enterprise_private.account_invites%rowtype; caller_role text; digest text;
begin
 if p_tenant is null or p_invite is null or p_actor is null or p_attempt is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 select m.role into caller_role from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=p_actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m;
 if caller_role is null then raise exception 'Forbidden' using errcode='42501';end if;
 select * into inv from psi_enterprise_private.account_invites where tenant_id=p_tenant and id=p_invite and issued_by=p_actor and accepted_at is null and revoked_at is null and expires_at>clock_timestamp() for update;
 if not found or (inv.work_role='hq' and caller_role<>'owner') or not exists(select 1 from public.psi_tenant_sites where tenant_id=p_tenant and id=inv.site_id and active) then raise exception 'Forbidden' using errcode='42501';end if;
 digest:=encode(pg_catalog.sha256(convert_to(inv.email,'UTF8')),'hex');
 -- Existing identities must use normal sign-in and enterprise invite acceptance, never admin password reset.
 if exists(select 1 from auth.users where lower(btrim(email))=inv.email) or exists(select 1 from psi_enterprise_private.invite_deliveries where invite_id=p_invite or email_digest=digest) then raise exception 'Delivery unavailable' using errcode='23505';end if;
 if (select count(*) from psi_enterprise_private.invite_deliveries where tenant_id=p_tenant and claimed_at>clock_timestamp()-interval '24 hours')>=20 then raise exception 'Delivery limit' using errcode='23514';end if;
 insert into psi_enterprise_private.invite_deliveries(invite_id,tenant_id,actor_id,attempt_id,email_digest,state) values(p_invite,p_tenant,p_actor,p_attempt,digest,'claimed');
 return jsonb_build_object('inviteId',p_invite,'attemptId',p_attempt,'email',inv.email);
end $fn$;
create function psi_enterprise_private.invite_delivery_finish(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid,p_state text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare d psi_enterprise_private.invite_deliveries%rowtype;
begin
 if p_state is null or p_state not in ('provider_accepted','unconfirmed') then raise exception 'Invalid' using errcode='22023';end if;
 select * into d from psi_enterprise_private.invite_deliveries where tenant_id=p_tenant and invite_id=p_invite and actor_id=p_actor and attempt_id=p_attempt for update;
 if not found or (d.state<>'claimed' and d.state<>p_state) then raise exception 'Forbidden' using errcode='42501';end if;
 if d.state='claimed' then update psi_enterprise_private.invite_deliveries set state=p_state,finished_at=clock_timestamp() where invite_id=p_invite;end if;
 return jsonb_build_object('inviteId',p_invite,'state',p_state);
end $fn$;
create function psi_enterprise_private.invite_delivery_list(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if auth.uid() is null or not exists(select 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id) where g.tenant_id=p_tenant and g.user_id=auth.uid() and g.active and m.status='active' and m.role in ('owner','admin')) then raise exception 'Forbidden' using errcode='42501';end if;
 return jsonb_build_object('deliveries',coalesce((select jsonb_agg(to_jsonb(x)) from (select invite_id,state,claimed_at,finished_at from psi_enterprise_private.invite_deliveries where tenant_id=p_tenant order by claimed_at desc limit 201)x),'[]'::jsonb));
end $fn$;
grant usage on schema psi_enterprise_private to service_role;
revoke all on function psi_enterprise_private.invite_delivery_claim(uuid,uuid,uuid,uuid),psi_enterprise_private.invite_delivery_finish(uuid,uuid,uuid,uuid,text),psi_enterprise_private.invite_delivery_list(uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.invite_delivery_claim(uuid,uuid,uuid,uuid),psi_enterprise_private.invite_delivery_finish(uuid,uuid,uuid,uuid,text) to service_role;
grant execute on function psi_enterprise_private.invite_delivery_list(uuid) to authenticated;
create function public.psi_enterprise_invite_delivery_claim(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.invite_delivery_claim(p_tenant,p_invite,p_actor,p_attempt) $fn$;
create function public.psi_enterprise_invite_delivery_finish(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid,p_state text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.invite_delivery_finish(p_tenant,p_invite,p_actor,p_attempt,p_state) $fn$;
create function public.psi_enterprise_invite_delivery_list(p_tenant uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.invite_delivery_list(p_tenant) $fn$;
revoke all on function public.psi_enterprise_invite_delivery_claim(uuid,uuid,uuid,uuid),public.psi_enterprise_invite_delivery_finish(uuid,uuid,uuid,uuid,text),public.psi_enterprise_invite_delivery_list(uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_invite_delivery_claim(uuid,uuid,uuid,uuid),public.psi_enterprise_invite_delivery_finish(uuid,uuid,uuid,uuid,text) to service_role;
grant execute on function public.psi_enterprise_invite_delivery_list(uuid) to authenticated;
commit;
),
 state text not null check(state in ('claimed','provider_accepted','unconfirmed')),
 claimed_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 check((state='claimed')=(finished_at is null))
);
alter table psi_enterprise_private.invite_deliveries enable row level security;
alter table psi_enterprise_private.invite_deliveries force row level security;
revoke all on psi_enterprise_private.invite_deliveries from public,anon,authenticated,service_role;
-- Only a server that has independently verified the caller can invoke these two functions.
create function psi_enterprise_private.invite_delivery_claim(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare inv psi_enterprise_private.account_invites%rowtype; caller_role text;
begin
 if p_tenant is null or p_invite is null or p_actor is null or p_attempt is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 select m.role into caller_role from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 where g.tenant_id=p_tenant and g.user_id=p_actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m;
 if caller_role is null then raise exception 'Forbidden' using errcode='42501';end if;
 select * into inv from psi_enterprise_private.account_invites where tenant_id=p_tenant and id=p_invite and issued_by=p_actor and accepted_at is null and revoked_at is null and expires_at>clock_timestamp() for update;
 if not found or (inv.work_role='hq' and caller_role<>'owner') or not exists(select 1 from public.psi_tenant_sites where tenant_id=p_tenant and id=inv.site_id and active) then raise exception 'Forbidden' using errcode='42501';end if;
 -- Existing identities must use normal sign-in and enterprise invite acceptance, never admin password reset.
 if exists(select 1 from auth.users where lower(btrim(email))=inv.email) or exists(select 1 from psi_enterprise_private.invite_deliveries where invite_id=p_invite) then raise exception 'Delivery unavailable' using errcode='23505';end if;
 if (select count(*) from psi_enterprise_private.invite_deliveries where tenant_id=p_tenant and claimed_at>clock_timestamp()-interval '24 hours')>=20 then raise exception 'Delivery limit' using errcode='23514';end if;
 insert into psi_enterprise_private.invite_deliveries(invite_id,tenant_id,actor_id,attempt_id,state) values(p_invite,p_tenant,p_actor,p_attempt,'claimed');
 return jsonb_build_object('inviteId',p_invite,'attemptId',p_attempt,'email',inv.email);
end $fn$;
create function psi_enterprise_private.invite_delivery_finish(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid,p_state text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare d psi_enterprise_private.invite_deliveries%rowtype;
begin
 if p_state is null or p_state not in ('provider_accepted','unconfirmed') then raise exception 'Invalid' using errcode='22023';end if;
 select * into d from psi_enterprise_private.invite_deliveries where tenant_id=p_tenant and invite_id=p_invite and actor_id=p_actor and attempt_id=p_attempt for update;
 if not found or (d.state<>'claimed' and d.state<>p_state) then raise exception 'Forbidden' using errcode='42501';end if;
 if d.state='claimed' then update psi_enterprise_private.invite_deliveries set state=p_state,finished_at=clock_timestamp() where invite_id=p_invite;end if;
 return jsonb_build_object('inviteId',p_invite,'state',p_state);
end $fn$;
create function psi_enterprise_private.invite_delivery_list(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if auth.uid() is null or not exists(select 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id) where g.tenant_id=p_tenant and g.user_id=auth.uid() and g.active and m.status='active' and m.role in ('owner','admin')) then raise exception 'Forbidden' using errcode='42501';end if;
 return jsonb_build_object('deliveries',coalesce((select jsonb_agg(to_jsonb(x)) from (select invite_id,state,claimed_at,finished_at from psi_enterprise_private.invite_deliveries where tenant_id=p_tenant order by claimed_at desc limit 201)x),'[]'::jsonb));
end $fn$;
grant usage on schema psi_enterprise_private to service_role;
revoke all on function psi_enterprise_private.invite_delivery_claim(uuid,uuid,uuid,uuid),psi_enterprise_private.invite_delivery_finish(uuid,uuid,uuid,uuid,text),psi_enterprise_private.invite_delivery_list(uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.invite_delivery_claim(uuid,uuid,uuid,uuid),psi_enterprise_private.invite_delivery_finish(uuid,uuid,uuid,uuid,text) to service_role;
grant execute on function psi_enterprise_private.invite_delivery_list(uuid) to authenticated;
create function public.psi_enterprise_invite_delivery_claim(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.invite_delivery_claim(p_tenant,p_invite,p_actor,p_attempt) $fn$;
create function public.psi_enterprise_invite_delivery_finish(p_tenant uuid,p_invite uuid,p_actor uuid,p_attempt uuid,p_state text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.invite_delivery_finish(p_tenant,p_invite,p_actor,p_attempt,p_state) $fn$;
create function public.psi_enterprise_invite_delivery_list(p_tenant uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.invite_delivery_list(p_tenant) $fn$;
revoke all on function public.psi_enterprise_invite_delivery_claim(uuid,uuid,uuid,uuid),public.psi_enterprise_invite_delivery_finish(uuid,uuid,uuid,uuid,text),public.psi_enterprise_invite_delivery_list(uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_invite_delivery_claim(uuid,uuid,uuid,uuid),public.psi_enterprise_invite_delivery_finish(uuid,uuid,uuid,uuid,text) to service_role;
grant execute on function public.psi_enterprise_invite_delivery_list(uuid) to authenticated;
commit;

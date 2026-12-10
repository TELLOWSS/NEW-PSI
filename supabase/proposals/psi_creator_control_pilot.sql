-- P0-4-1 isolated creator control pilot. No enrollment or live actions are seeded.
begin;
create schema psi_creator_private;
revoke all on schema psi_creator_private from public,anon,authenticated,service_role;
grant usage on schema psi_creator_private to authenticated;
create table psi_creator_private.config(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into psi_creator_private.config values(true,false);
create table psi_creator_private.operators(
 user_id uuid primary key references auth.users(id) on delete restrict,
 operator_role text not null check(operator_role in ('creator','approver')),
 active boolean not null default false
);
create table psi_creator_private.scopes(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references psi_creator_private.operators(user_id) on delete restrict,
 kind text not null check(kind in ('system','tenant')),tenant_id uuid references public.psi_tenants(id) on delete restrict,
 check((kind='system' and tenant_id is null) or (kind='tenant' and tenant_id is not null))
);
create unique index creator_scope_unique on psi_creator_private.scopes(user_id,kind,tenant_id) nulls not distinct;
create table psi_creator_private.requests(
 id uuid primary key,actor_id uuid not null references auth.users(id) on delete restrict,session_id uuid not null,
 incident text not null check(char_length(btrim(incident)) between 3 and 100),
 reason text not null check(char_length(btrim(reason)) between 10 and 1000),
 kind text not null check(kind in ('system','tenant')),tenant_id uuid references public.psi_tenants(id) on delete restrict,
 action text not null check(action in ('maintenance_enable','maintenance_disable','feature_pause','feature_resume','account_suspend','account_restore','tenant_diagnose','backup_verify','restore_request','rollback_request')),
 requested_at timestamptz not null default clock_timestamp(),
 approver_id uuid references auth.users(id) on delete restrict,approved_at timestamptz,expires_at timestamptz,
 revoked_by uuid references auth.users(id) on delete restrict,revoked_at timestamptz,
 check((kind='system' and tenant_id is null and action in ('maintenance_enable','maintenance_disable','feature_pause','feature_resume','rollback_request')) or (kind='tenant' and tenant_id is not null and action in ('account_suspend','account_restore','tenant_diagnose','backup_verify','restore_request'))),
 check((approver_id is null and approved_at is null and expires_at is null) or (approver_id is not null and approver_id<>actor_id and approved_at is not null and expires_at>approved_at and expires_at<=approved_at+interval '60 minutes')),
 check((revoked_by is null)=(revoked_at is null))
);
create table psi_creator_private.audit(
 id uuid primary key default gen_random_uuid(),request_id uuid not null references psi_creator_private.requests(id) on delete restrict,
 actor_id uuid not null references auth.users(id) on delete restrict,session_id uuid not null,
 event text not null check(event in ('requested','approved','revoked','diagnosed')),
 recorded_at timestamptz not null default clock_timestamp()
);
do $ddl$ declare t text;begin
 foreach t in array array['config','operators','scopes','requests','audit'] loop
 execute format('alter table psi_creator_private.%I enable row level security',t);
 execute format('alter table psi_creator_private.%I force row level security',t);
 execute format('revoke all on psi_creator_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $ddl$;
-- No application RPC can alter operator enrollment, audit rows or configuration.
create function psi_creator_private.session_active(p_user uuid,p_session uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>statement_timestamp()) and (u.banned_until is null or u.banned_until<=statement_timestamp()) and u.email_confirmed_at is not null)
$fn$;
create function psi_creator_private.scope_allowed(p_actor uuid,p_role text,p_kind text,p_tenant uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from psi_creator_private.operators o join psi_creator_private.scopes s on s.user_id=o.user_id where o.user_id=p_actor and o.active and o.operator_role=p_role and s.kind=p_kind and s.tenant_id is not distinct from p_tenant)
$fn$;
create function psi_creator_private.control(p_op text,p_id uuid default null,p_kind text default null,p_tenant uuid default null,p_action text default null,p_incident text default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid uuid; role text; r psi_creator_private.requests%rowtype; stamp timestamptz:=clock_timestamp(); result jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(73840192041);
 stamp:=clock_timestamp();
 if not exists(select 1 from psi_creator_private.config where singleton and enabled for share) then raise exception 'Disabled' using errcode='55000'; end if;
 if actor is null or claims->>'aal' is distinct from 'aal2' or coalesce(claims->>'session_id','') !~ '^[0-9a-fA-F-]{36}$' then raise exception 'MFA required' using errcode='42501'; end if;
 begin sid:=(claims->>'session_id')::uuid; exception when invalid_text_representation then raise exception 'Forbidden' using errcode='42501'; end;
 if not psi_creator_private.session_active(actor,sid) then raise exception 'Session inactive' using errcode='42501'; end if;
 if not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(claims->'amr')='array' then claims->'amr' else '[]'::jsonb end) a where a->>'method'='totp' and case when jsonb_typeof(a->'timestamp')='number' then (a->>'timestamp')::numeric between extract(epoch from stamp)-300 and extract(epoch from stamp) else false end) then raise exception 'Fresh TOTP required' using errcode='42501'; end if;
 -- Control-plane authorization and audit commit under the same transaction lock.
 select operator_role into role from psi_creator_private.operators where user_id=actor and active for share;
 if role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_op='list' then
  if p_id is not null or p_kind is not null or p_tenant is not null or p_action is not null or p_incident is not null or p_reason is not null then raise exception 'Invalid' using errcode='22023'; end if;
  return jsonb_build_object('role',role,'scopes',coalesce((select jsonb_agg(to_jsonb(s)) from (select kind,tenant_id from psi_creator_private.scopes where user_id=actor order by kind,tenant_id limit 201)s),'[]'::jsonb),'requests',coalesce((select jsonb_agg(to_jsonb(x) order by x.requested_at desc,x.id) from (select id,actor_id,kind,tenant_id,action,incident,reason,requested_at,approver_id,approved_at,expires_at,revoked_at,
    case when revoked_at is not null then 'revoked' when approved_at is null and requested_at<stamp-interval '15 minutes' then 'request_expired' when approved_at is null then 'pending' when expires_at<=stamp then 'expired' else 'approved' end as state
    from psi_creator_private.requests q where ((role='creator' and q.actor_id=actor) or role='approver') and psi_creator_private.scope_allowed(actor,role,q.kind,q.tenant_id) order by requested_at desc,id limit 101)x),'[]'::jsonb));
 end if;
 if p_id is null or p_op is null or p_op not in ('request','approve','revoke','diagnose') then raise exception 'Invalid' using errcode='22023'; end if;
 if p_op='request' then
  if role<>'creator' or not psi_creator_private.scope_allowed(actor,role,p_kind,p_tenant) then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_incident is null or p_reason is null or p_action is null then raise exception 'Invalid' using errcode='22023'; end if;
  select * into r from psi_creator_private.requests where id=p_id;
  if found then
   if r.actor_id<>actor or r.session_id<>sid or r.kind<>p_kind or r.tenant_id is distinct from p_tenant or r.action<>p_action or r.incident<>btrim(p_incident) or r.reason<>btrim(p_reason) then raise exception 'Conflict' using errcode='23505';end if;
   return jsonb_build_object('id',r.id,'state','request_recorded');
  end if;
  insert into psi_creator_private.requests(id,actor_id,session_id,incident,reason,kind,tenant_id,action) values(p_id,actor,sid,btrim(p_incident),btrim(p_reason),p_kind,p_tenant,p_action);
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'requested');
  return jsonb_build_object('id',p_id,'state','request_recorded');
 end if;
 if p_kind is not null or p_tenant is not null or p_action is not null or p_incident is not null or p_reason is not null then raise exception 'Invalid' using errcode='22023'; end if;
 select * into r from psi_creator_private.requests where id=p_id for update;
 if not found or not psi_creator_private.scope_allowed(actor,role,r.kind,r.tenant_id) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_op='approve' then
  if role<>'approver' or actor=r.actor_id or r.revoked_at is not null or r.approved_at is not null or r.requested_at<stamp-interval '15 minutes' or not psi_creator_private.scope_allowed(r.actor_id,'creator',r.kind,r.tenant_id) or not psi_creator_private.session_active(r.actor_id,r.session_id) then raise exception 'Forbidden' using errcode='42501'; end if;
  update psi_creator_private.requests set approver_id=actor,approved_at=stamp,expires_at=stamp+interval '60 minutes' where id=p_id;
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'approved');
  return jsonb_build_object('id',p_id,'state','approved_not_executed','expiresAt',stamp+interval '60 minutes');
 elsif p_op='revoke' then
  if (role='creator' and actor<>r.actor_id) or r.revoked_at is not null then raise exception 'Forbidden' using errcode='42501';end if;
  update psi_creator_private.requests set revoked_by=actor,revoked_at=stamp where id=p_id;
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'revoked');
  return jsonb_build_object('id',p_id,'state','revoked');
 else
  if role<>'creator' or r.actor_id<>actor or r.session_id<>sid or r.action<>'tenant_diagnose' or r.approved_at is null or r.revoked_at is not null or r.expires_at<=stamp or not psi_creator_private.scope_allowed(r.approver_id,'approver',r.kind,r.tenant_id) then raise exception 'Forbidden' using errcode='42501';end if;
  -- Read-only counts; no original images, names, secrets or business-record mutation.
  select jsonb_build_object('activeSites',(select count(*) from public.psi_tenant_sites where tenant_id=r.tenant_id and active),'equipmentChecks',(select count(*) from psi_enterprise_private.equipment_checks where tenant_id=r.tenant_id),'pendingReview',(select count(*) from psi_enterprise_private.equipment_checks where tenant_id=r.tenant_id and state='submitted')) into result;
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'diagnosed');
  return jsonb_build_object('id',p_id,'state','diagnosed','diagnostic',result);
 end if;
end $fn$;
revoke all on function psi_creator_private.session_active(uuid,uuid),psi_creator_private.scope_allowed(uuid,text,text,uuid),psi_creator_private.control(text,uuid,text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_creator_private.control(text,uuid,text,uuid,text,text,text) to authenticated;
create function public.psi_creator_control(p_op text,p_id uuid default null,p_kind text default null,p_tenant uuid default null,p_action text default null,p_incident text default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_creator_private.control(p_op,p_id,p_kind,p_tenant,p_action,p_incident,p_reason) $fn$;
revoke all on function public.psi_creator_control(text,uuid,text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_creator_control(text,uuid,text,uuid,text,text,text) to authenticated;
commit;

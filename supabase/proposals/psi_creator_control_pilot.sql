-- P0-4-1 isolated creator control pilot. No enrollment or live actions are seeded.
begin;
create schema psi_creator_private;
revoke all on schema psi_creator_private from public,anon,authenticated,service_role;
grant usage on schema psi_creator_private to authenticated;
create table psi_creator_private.config(singleton boolean primary key default true check(singleton),enabled boolean not null default false,command_gate_installed boolean not null default false,target_gate_installed boolean not null default false);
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
 target_kind text, target_id uuid, restore_of uuid references psi_creator_private.requests(id) on delete restrict,
 recovery_ref text, recovery_digest text, recovery_destination text,
 check((action in ('backup_verify','restore_request','rollback_request') and recovery_ref is not null and recovery_digest is not null and ((action='rollback_request' and recovery_ref ~ '^dpl_[A-Za-z0-9]{10,80}$' and recovery_digest ~ '^[0-9a-f]{40}$' and recovery_destination is not null and recovery_destination ~ '^prj_[A-Za-z0-9]{10,80}$') or (action='backup_verify' and recovery_ref ~ '^[A-Za-z0-9_.:-]{3,100}$' and recovery_digest ~ '^[0-9a-f]{64}$' and recovery_destination is null) or (action='restore_request' and recovery_ref ~ '^[A-Za-z0-9_.:-]{3,100}$' and recovery_digest ~ '^[0-9a-f]{64}$' and recovery_destination is not null and recovery_destination ~ '^[a-z0-9]{20}$'))) or (action not in ('backup_verify','restore_request','rollback_request') and recovery_ref is null and recovery_digest is null and recovery_destination is null)),
 check((action='account_suspend' and target_kind in ('tenant','site','account') and target_id is not null and restore_of is null) or (action='account_restore' and target_kind in ('tenant','site','account') and target_id is not null and restore_of is not null) or (action not in ('account_suspend','account_restore') and target_kind is null and target_id is null and restore_of is null)),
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
 event text not null check(event in ('requested','approved','revoked','diagnosed','control_executed')),
 recorded_at timestamptz not null default clock_timestamp()
);
-- Fixed noncritical feature: HQ/executive equipment-command overview only.
-- Never target evidence writes, downloads, field access, stop-work or emergency contact.
create table psi_creator_private.command_control (
 mode text primary key check(mode in ('maintenance','feature')),
 pause_request uuid references psi_creator_private.requests(id) on delete restrict
);
insert into psi_creator_private.command_control(mode) values('maintenance'),('feature');
create table psi_creator_private.control_executions (
 request_id uuid primary key references psi_creator_private.requests(id) on delete restrict,
 mode text not null check(mode in ('maintenance','feature','target')),
 operation text not null check(operation in ('pause','resume')),
 executed_at timestamptz not null,
 pause_until timestamptz,
 check((operation='pause' and pause_until>executed_at) or (operation='resume' and pause_until is null))
);
do $ddl$ declare t text;begin
 foreach t in array array['config','operators','scopes','requests','audit','command_control','control_executions'] loop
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
-- Effective pause expires automatically; revocation, disabled control plane or revoked operator scope removes it.
create function psi_creator_private.command_pauses() returns jsonb language sql stable security definer set search_path='' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object('mode',c.mode,'requestId',r.id,'until',r.expires_at) order by c.mode),'[]'::jsonb)
 from psi_creator_private.command_control c join psi_creator_private.requests r on r.id=c.pause_request
 where exists(select 1 from psi_creator_private.config where singleton and enabled and command_gate_installed)
 and r.revoked_at is null and r.approved_at is not null and r.expires_at>statement_timestamp()
 and psi_creator_private.scope_allowed(r.actor_id,'creator','system',null)
 and psi_creator_private.scope_allowed(r.approver_id,'approver','system',null)
$fn$;
revoke all on function psi_creator_private.command_pauses() from public,anon,authenticated,service_role;
-- Target policy applies only to optional command overview. Identity remains intact.
create function psi_creator_private.target_valid(p_tenant uuid,p_kind text,p_target uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select case p_kind
 when 'tenant' then p_target=p_tenant and exists(select 1 from public.psi_tenants where id=p_tenant)
 when 'site' then exists(select 1 from public.psi_tenant_sites where tenant_id=p_tenant and id=p_target and active)
 when 'account' then exists(select 1 from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id where i.tenant_id=p_tenant and i.accepted_by=p_target and i.work_role in ('hq','executive') and a.revoked_at is null and i.revoked_at is null and s.active)
 else false end
$fn$;
create function psi_creator_private.target_active(p_id uuid) returns boolean language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from psi_creator_private.requests r join psi_creator_private.control_executions e on e.request_id=r.id
 where r.id=p_id and r.action='account_suspend' and e.mode='target' and e.operation='pause'
 and r.revoked_at is null and r.expires_at>statement_timestamp()
 and exists(select 1 from psi_creator_private.config where singleton and enabled and target_gate_installed)
 and psi_creator_private.scope_allowed(r.actor_id,'creator','tenant',r.tenant_id) and psi_creator_private.scope_allowed(r.approver_id,'approver','tenant',r.tenant_id)
 and not exists(select 1 from psi_creator_private.requests q join psi_creator_private.control_executions x on x.request_id=q.id where q.restore_of=r.id and x.mode='target' and x.operation='resume'))
$fn$;
create function psi_creator_private.command_target_blocked(p_actor uuid,p_tenant uuid,p_site uuid) returns boolean language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from psi_creator_private.requests r where r.tenant_id=p_tenant and r.action='account_suspend'
 and ((r.target_kind='tenant' and r.target_id=p_tenant) or (r.target_kind='site' and r.target_id=p_site) or (r.target_kind='account' and r.target_id=p_actor))
 and psi_creator_private.target_active(r.id))
$fn$;
revoke all on function psi_creator_private.target_valid(uuid,text,uuid),psi_creator_private.target_active(uuid),psi_creator_private.command_target_blocked(uuid,uuid,uuid) from public,anon,authenticated,service_role;
create function psi_creator_private.control(p_op text,p_id uuid default null,p_kind text default null,p_tenant uuid default null,p_action text default null,p_incident text default null,p_reason text default null,p_target_kind text default null,p_target_id uuid default null,p_restore_of uuid default null,p_recovery_ref text default null,p_recovery_digest text default null,p_recovery_destination text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid uuid; role text; r psi_creator_private.requests%rowtype; stamp timestamptz:=clock_timestamp(); result jsonb; mode_key text; op_key text; prior psi_creator_private.control_executions%rowtype;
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
  if p_id is not null or p_kind is not null or p_tenant is not null or p_action is not null or p_incident is not null or p_reason is not null or p_target_kind is not null or p_target_id is not null or p_restore_of is not null or p_recovery_ref is not null or p_recovery_digest is not null or p_recovery_destination is not null then raise exception 'Invalid' using errcode='22023'; end if;
  return jsonb_build_object('role',role,'commandPauses',case when psi_creator_private.scope_allowed(actor,role,'system',null) then psi_creator_private.command_pauses() else '[]'::jsonb end,'scopes',coalesce((select jsonb_agg(to_jsonb(s)) from (select kind,tenant_id from psi_creator_private.scopes where user_id=actor order by kind,tenant_id limit 201)s),'[]'::jsonb),'requests',coalesce((select jsonb_agg(to_jsonb(x) order by x.requested_at desc,x.id) from (select id,actor_id,kind,tenant_id,action,incident,reason,target_kind,target_id,restore_of,recovery_ref,recovery_digest,recovery_destination,psi_creator_private.target_active(q.id) target_active,requested_at,approver_id,approved_at,expires_at,revoked_at,(select executed_at from psi_creator_private.control_executions e where e.request_id=q.id) executed_at,
    case when revoked_at is not null then 'revoked' when approved_at is null and requested_at<stamp-interval '15 minutes' then 'request_expired' when approved_at is null then 'pending' when expires_at<=stamp then 'expired' when exists(select 1 from psi_creator_private.control_executions e where e.request_id=q.id) then 'executed' else 'approved' end as state
    from psi_creator_private.requests q where ((role='creator' and q.actor_id=actor) or role='approver') and psi_creator_private.scope_allowed(actor,role,q.kind,q.tenant_id) order by requested_at desc,id limit 101)x),'[]'::jsonb));
 end if;
 if p_id is null or p_op is null or p_op not in ('request','approve','revoke','diagnose','execute','audit') then raise exception 'Invalid' using errcode='22023'; end if;
 if p_op='request' then
  if role<>'creator' or not psi_creator_private.scope_allowed(actor,role,p_kind,p_tenant) then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_incident is null or p_reason is null or p_action is null then raise exception 'Invalid' using errcode='22023'; end if;
  select * into r from psi_creator_private.requests where id=p_id;
  if found then
   if r.actor_id<>actor or r.session_id<>sid or r.kind<>p_kind or r.tenant_id is distinct from p_tenant or r.action<>p_action or r.incident<>btrim(p_incident) or r.reason<>btrim(p_reason) or r.target_kind is distinct from p_target_kind or r.target_id is distinct from p_target_id or r.restore_of is distinct from p_restore_of or r.recovery_ref is distinct from p_recovery_ref or r.recovery_digest is distinct from p_recovery_digest or r.recovery_destination is distinct from p_recovery_destination then raise exception 'Conflict' using errcode='23505';end if;
   return jsonb_build_object('id',r.id,'state','request_recorded');
  end if;
  if p_action in ('account_suspend','account_restore') then
   if p_kind<>'tenant' or p_target_kind is null or p_target_id is null or not coalesce(psi_creator_private.target_valid(p_tenant,p_target_kind,p_target_id),false) then raise exception 'Target not eligible' using errcode='42501'; end if;
   if p_action='account_suspend' and p_restore_of is not null then raise exception 'Invalid target' using errcode='22023'; end if;
   if p_action='account_restore' and not exists(select 1 from psi_creator_private.requests q where q.id=p_restore_of and q.tenant_id=p_tenant and q.target_kind=p_target_kind and q.target_id=p_target_id and psi_creator_private.target_active(q.id)) then raise exception 'Target restriction not active' using errcode='42501'; end if;
  elsif p_target_kind is not null or p_target_id is not null or p_restore_of is not null then raise exception 'Invalid target' using errcode='22023'; end if;
  insert into psi_creator_private.requests(id,actor_id,session_id,incident,reason,kind,tenant_id,action,target_kind,target_id,restore_of,recovery_ref,recovery_digest,recovery_destination) values(p_id,actor,sid,btrim(p_incident),btrim(p_reason),p_kind,p_tenant,p_action,p_target_kind,p_target_id,p_restore_of,p_recovery_ref,p_recovery_digest,p_recovery_destination);
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'requested');
  return jsonb_build_object('id',p_id,'state','request_recorded');
 end if;
 if p_kind is not null or p_tenant is not null or p_action is not null or p_incident is not null or p_reason is not null or p_target_kind is not null or p_target_id is not null or p_restore_of is not null or p_recovery_ref is not null or p_recovery_digest is not null or p_recovery_destination is not null then raise exception 'Invalid' using errcode='22023'; end if;
 select * into r from psi_creator_private.requests where id=p_id for update;
 if not found or not psi_creator_private.scope_allowed(actor,role,r.kind,r.tenant_id) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_op='audit' then
  if role='creator' and r.actor_id<>actor then raise exception 'Forbidden' using errcode='42501'; end if;
  return jsonb_build_object('id',p_id,'state','audit_read','events',coalesce((select jsonb_agg(to_jsonb(e) order by e.recorded_at desc,e.id) from (select id,actor_id,event,recorded_at from psi_creator_private.audit where request_id=p_id order by recorded_at desc,id limit 101)e),'[]'::jsonb));
 elsif p_op='approve' then
  if role<>'approver' or actor=r.actor_id or r.revoked_at is not null or r.approved_at is not null or r.requested_at<stamp-interval '15 minutes' or not psi_creator_private.scope_allowed(r.actor_id,'creator',r.kind,r.tenant_id) or not psi_creator_private.session_active(r.actor_id,r.session_id) then raise exception 'Forbidden' using errcode='42501'; end if;
  update psi_creator_private.requests set approver_id=actor,approved_at=stamp,expires_at=stamp+interval '60 minutes' where id=p_id;
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'approved');
  return jsonb_build_object('id',p_id,'state','approved_not_executed','expiresAt',stamp+interval '60 minutes');
 elsif p_op='revoke' then
  if (role='creator' and actor<>r.actor_id) or r.revoked_at is not null then raise exception 'Forbidden' using errcode='42501';end if;
  update psi_creator_private.requests set revoked_by=actor,revoked_at=stamp where id=p_id;
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'revoked');
  return jsonb_build_object('id',p_id,'state','revoked');
 elsif p_op='execute' then
  if r.action not in ('account_suspend','account_restore','maintenance_enable','maintenance_disable','feature_pause','feature_resume') then raise exception 'Execution not supported' using errcode='42501'; end if;
  if not exists(select 1 from psi_creator_private.config where singleton and enabled and command_gate_installed) then raise exception 'Command gate not installed' using errcode='55000'; end if;
  if r.action in ('account_suspend','account_restore') then
   if not exists(select 1 from psi_creator_private.config where singleton and target_gate_installed) or role<>'creator' or r.actor_id<>actor or r.session_id<>sid or r.kind<>'tenant' or r.approved_at is null or r.revoked_at is not null or r.expires_at<=stamp or not psi_creator_private.scope_allowed(r.approver_id,'approver','tenant',r.tenant_id) then raise exception 'Forbidden' using errcode='42501'; end if;
   select * into prior from psi_creator_private.control_executions where request_id=p_id;
   if not found then
    if not coalesce(psi_creator_private.target_valid(r.tenant_id,r.target_kind,r.target_id),false) then raise exception 'Target not eligible' using errcode='42501'; end if;
    op_key:=case when r.action='account_suspend' then 'pause' else 'resume' end;
    if op_key='pause' and exists(select 1 from psi_creator_private.requests q where q.tenant_id=r.tenant_id and q.target_kind=r.target_kind and q.target_id=r.target_id and psi_creator_private.target_active(q.id)) then raise exception 'Target already paused' using errcode='23505'; end if;
    if op_key='resume' and not psi_creator_private.target_active(r.restore_of) then raise exception 'Original restriction no longer active' using errcode='23505'; end if;
    insert into psi_creator_private.control_executions(request_id,mode,operation,executed_at,pause_until) values(p_id,'target',op_key,stamp,case when op_key='pause' then r.expires_at else null end) returning * into prior;
    insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'control_executed');
   end if;
   return jsonb_build_object('id',p_id,'state','control_recorded','mode','target','operation',prior.operation,'executedAt',prior.executed_at,'pauseUntil',prior.pause_until,'commandPauses',case when psi_creator_private.scope_allowed(actor,role,'system',null) then psi_creator_private.command_pauses() else '[]'::jsonb end);
  end if;
  if role<>'creator' or r.actor_id<>actor or r.session_id<>sid or r.kind<>'system' or r.action not in ('maintenance_enable','maintenance_disable','feature_pause','feature_resume') or r.approved_at is null or r.revoked_at is not null or r.expires_at<=stamp or not psi_creator_private.scope_allowed(r.approver_id,'approver','system',null) then raise exception 'Forbidden' using errcode='42501'; end if;
  mode_key:=case when r.action in ('maintenance_enable','maintenance_disable') then 'maintenance' else 'feature' end;
  op_key:=case when r.action in ('maintenance_enable','feature_pause') then 'pause' else 'resume' end;
  select * into prior from psi_creator_private.control_executions where request_id=p_id;
  if not found then
   -- One execution per independently approved request. A repeat cannot reapply an old pause.
   if op_key='pause' and exists(select 1 from jsonb_array_elements(psi_creator_private.command_pauses()) x where x->>'mode'=mode_key) then raise exception 'Mode already paused' using errcode='23505'; end if;
   update psi_creator_private.command_control set pause_request=case when op_key='pause' then p_id else null end where mode=mode_key;
   if not found then raise exception 'Control unavailable' using errcode='55000'; end if;
   insert into psi_creator_private.control_executions(request_id,mode,operation,executed_at,pause_until) values(p_id,mode_key,op_key,stamp,case when op_key='pause' then r.expires_at else null end) returning * into prior;
   insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'control_executed');
  end if;
  return jsonb_build_object('id',p_id,'state','control_recorded','mode',prior.mode,'operation',prior.operation,'executedAt',prior.executed_at,'pauseUntil',prior.pause_until,'commandPauses',psi_creator_private.command_pauses());
 else
  if role<>'creator' or r.actor_id<>actor or r.session_id<>sid or r.action<>'tenant_diagnose' or r.approved_at is null or r.revoked_at is not null or r.expires_at<=stamp or not psi_creator_private.scope_allowed(r.approver_id,'approver',r.kind,r.tenant_id) then raise exception 'Forbidden' using errcode='42501';end if;
  -- Read-only counts; no original images, names, secrets or business-record mutation.
  select jsonb_build_object('activeSites',(select count(*) from public.psi_tenant_sites where tenant_id=r.tenant_id and active),'equipmentChecks',(select count(*) from psi_enterprise_private.equipment_checks where tenant_id=r.tenant_id),'pendingReview',(select count(*) from psi_enterprise_private.equipment_checks where tenant_id=r.tenant_id and state='submitted')) into result;
  insert into psi_creator_private.audit(request_id,actor_id,session_id,event) values(p_id,actor,sid,'diagnosed');
  return jsonb_build_object('id',p_id,'state','diagnosed','diagnostic',result);
 end if;
end $fn$;
revoke all on function psi_creator_private.session_active(uuid,uuid),psi_creator_private.scope_allowed(uuid,text,text,uuid),psi_creator_private.control(text,uuid,text,uuid,text,text,text,text,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_creator_private.control(text,uuid,text,uuid,text,text,text,text,uuid,uuid,text,text,text) to authenticated;
create function public.psi_creator_control(p_op text,p_id uuid default null,p_kind text default null,p_tenant uuid default null,p_action text default null,p_incident text default null,p_reason text default null,p_target_kind text default null,p_target_id uuid default null,p_restore_of uuid default null,p_recovery_ref text default null,p_recovery_digest text default null,p_recovery_destination text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_creator_private.control(p_op,p_id,p_kind,p_tenant,p_action,p_incident,p_reason,p_target_kind,p_target_id,p_restore_of,p_recovery_ref,p_recovery_digest,p_recovery_destination) $fn$;
revoke all on function public.psi_creator_control(text,uuid,text,uuid,text,text,text,text,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_creator_control(text,uuid,text,uuid,text,text,text,text,uuid,uuid,text,text,text) to authenticated;
commit;

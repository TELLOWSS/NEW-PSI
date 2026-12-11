-- C6C2F isolated authority witness candidate. Not a migration, no public RPC.
-- Install only before the first lifecycle row. Never invent past authority or backfill.
do $guard$
begin
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests)
 or exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions) then
  raise exception 'Authority witness requires empty lifecycle pilot';
 end if;
end $guard$;
create table psi_enterprise_private.safety_scenario_assessment_authority_witnesses(
 request_id uuid not null references psi_enterprise_private.safety_scenario_assessment_requests(id) on delete restrict,
 operation_kind text not null check(operation_kind in ('submit','approve','revoke')),
 operation_id uuid not null,
 subject_kind text not null check(subject_kind in ('actor','requester')),
 tenant_id uuid not null,site_id uuid not null,
 actor_id uuid not null references auth.users(id) on delete restrict,
 manager_role text not null check(manager_role in ('owner','admin')),
 membership_created_at timestamptz not null,
 occurred_at timestamptz not null,
 -- All flags are checked under row locks at capture; no email or credential is copied.
 provisioner_active boolean not null check(provisioner_active),
 membership_active boolean not null check(membership_active),
 identity_verified boolean not null check(identity_verified),
 unblocked boolean not null check(unblocked),
 digest text not null check(digest~'^[a-f0-9]{64}$'),
 primary key(operation_kind,operation_id,subject_kind),
 check(isfinite(occurred_at) and isfinite(membership_created_at) and membership_created_at<=occurred_at),
 check(subject_kind='actor' or operation_kind='approve'),
 check(operation_kind='submit' or subject_kind='requester' or manager_role='owner')
);
alter table psi_enterprise_private.safety_scenario_assessment_authority_witnesses enable row level security;
alter table psi_enterprise_private.safety_scenario_assessment_authority_witnesses force row level security;
revoke all on psi_enterprise_private.safety_scenario_assessment_authority_witnesses from public,anon,authenticated,service_role;
create function psi_enterprise_private.scenario_authority_witness_digest(w psi_enterprise_private.safety_scenario_assessment_authority_witnesses) returns text
language sql stable security invoker set search_path='' set timezone='UTC' as $fn$
 select encode(pg_catalog.sha256(convert_to((to_jsonb(w)-'digest')::text,'UTF8')),'hex')
$fn$;
revoke all on function psi_enterprise_private.scenario_authority_witness_digest(psi_enterprise_private.safety_scenario_assessment_authority_witnesses) from public,anon,authenticated,service_role;
create function psi_enterprise_private.scenario_authority_witness_capture(p_request uuid,p_kind text,p_operation uuid,p_subject text,p_actor uuid,p_at timestamptz) returns void
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 w psi_enterprise_private.safety_scenario_assessment_authority_witnesses%rowtype;
begin
 select * into strict q from psi_enterprise_private.safety_scenario_assessment_requests where id=p_request;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(q.tenant_id::text,0));
 if p_at is null or p_at>clock_timestamp() or p_actor is null or auth.uid() is null
 or jsonb_array_length(psi_creator_private.command_pauses())>0
 or psi_creator_private.command_target_blocked(p_actor,q.tenant_id,q.site_id) then
  raise exception 'Authority witness unavailable' using errcode='42501';
 end if;
 select m.role,m.created_at into w.manager_role,w.membership_created_at
 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=q.tenant_id and g.user_id=p_actor and g.active and m.status='active' and m.role in ('owner','admin')
 and m.created_at<=p_at
 and (p_kind='submit' or p_subject='requester' or m.role='owner')
 for share of g,m,u;
 if not found then raise exception 'Authority witness unavailable' using errcode='42501';end if;
 w.request_id:=p_request;w.operation_kind:=p_kind;w.operation_id:=p_operation;w.subject_kind:=p_subject;
 w.tenant_id:=q.tenant_id;w.site_id:=q.site_id;w.actor_id:=p_actor;w.occurred_at:=p_at;
 w.provisioner_active:=true;w.membership_active:=true;w.identity_verified:=true;w.unblocked:=true;
 w.digest:=psi_enterprise_private.scenario_authority_witness_digest(w);
 insert into psi_enterprise_private.safety_scenario_assessment_authority_witnesses select (w).*;
end $fn$;
revoke all on function psi_enterprise_private.scenario_authority_witness_capture(uuid,text,uuid,text,uuid,timestamptz) from public,anon,authenticated,service_role;
create function psi_enterprise_private.scenario_authority_witness_on_insert() returns trigger
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
begin
 if tg_table_name='safety_scenario_assessment_requests' then
  if auth.uid() is distinct from new.requested_by then raise exception 'Authority witness actor mismatch' using errcode='42501';end if;
  perform psi_enterprise_private.scenario_authority_witness_capture(new.id,'submit',new.id,'actor',new.requested_by,new.requested_at);
 else
  if auth.uid() is distinct from new.actor_id then raise exception 'Authority witness actor mismatch' using errcode='42501';end if;
  select * into strict q from psi_enterprise_private.safety_scenario_assessment_requests where id=new.request_id;
  perform psi_enterprise_private.scenario_authority_witness_capture(q.id,new.action,new.event_id,'actor',new.actor_id,new.occurred_at);
  if new.action='approve' then
   perform psi_enterprise_private.scenario_authority_witness_capture(q.id,'approve',new.event_id,'requester',q.requested_by,new.occurred_at);
  end if;
 end if;
 return new;
end $fn$;
revoke all on function psi_enterprise_private.scenario_authority_witness_on_insert() from public,anon,authenticated,service_role;
create trigger scenario_request_authority_witness after insert on psi_enterprise_private.safety_scenario_assessment_requests
 for each row execute function psi_enterprise_private.scenario_authority_witness_on_insert();
create trigger scenario_decision_authority_witness after insert on psi_enterprise_private.safety_scenario_assessment_decisions
 for each row execute function psi_enterprise_private.scenario_authority_witness_on_insert();
-- Exact per-request operation coverage, scope, actor, time and content check.
-- This is a transaction-time attestation, NOT independent proof of historical
-- role transitions or a signature against a privileged owner rewriting evidence.
create function psi_enterprise_private.scenario_authority_witness_integrity(p_request uuid) returns boolean
language sql stable security invoker set search_path='' set timezone='UTC' as $fn$
 with q as(select * from psi_enterprise_private.safety_scenario_assessment_requests where id=p_request),
 expected as(
  select q.id request_id,'submit'::text operation_kind,q.id operation_id,'actor'::text subject_kind,q.tenant_id,q.site_id,q.requested_by actor_id,q.requested_at occurred_at from q
  union all
  select q.id,e.action,e.event_id,'actor',q.tenant_id,q.site_id,e.actor_id,e.occurred_at from q join psi_enterprise_private.safety_scenario_assessment_decisions e on e.request_id=q.id
  union all
  select q.id,e.action,e.event_id,'requester',q.tenant_id,q.site_id,q.requested_by,e.occurred_at from q join psi_enterprise_private.safety_scenario_assessment_decisions e on e.request_id=q.id and e.action='approve'
 ), actual as(select w.* from psi_enterprise_private.safety_scenario_assessment_authority_witnesses w where w.request_id=p_request)
 select exists(select 1 from q)
 and (select count(*) from expected)=(select count(*) from actual)
 and not exists(select 1 from expected e left join actual a using(request_id,operation_kind,operation_id,subject_kind,tenant_id,site_id,actor_id,occurred_at)
 where a.operation_id is null or not a.provisioner_active or not a.membership_active or not a.identity_verified or not a.unblocked
 or a.membership_created_at>a.occurred_at or a.manager_role not in ('owner','admin')
 or (e.operation_kind<>'submit' and e.subject_kind='actor' and a.manager_role<>'owner'))
 and not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_authority_witnesses w where w.request_id=p_request and w.digest is distinct from psi_enterprise_private.scenario_authority_witness_digest(w))
$fn$;
revoke all on function psi_enterprise_private.scenario_authority_witness_integrity(uuid) from public,anon,authenticated,service_role;

-- Strict V22 lineage gate; do not silently reinterpret the V20/V21 contract.
-- The existing structural validator establishes the entire bounded linear scope.
create function psi_enterprise_private.scenario_assessment_lineage_authority_integrity(p_tip uuid,p_limit int) returns boolean
language sql stable security invoker set search_path='' set timezone='UTC' as $fn$
 select psi_enterprise_private.scenario_assessment_lineage_integrity(p_tip,p_limit) is true
 and exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests where id=p_tip)
 and not exists(
  select 1 from psi_enterprise_private.safety_scenario_assessment_requests tip
  join psi_enterprise_private.safety_scenario_assessment_requests q using(tenant_id,site_id,release_id,candidate_id,worker_id)
  where tip.id=p_tip and psi_enterprise_private.scenario_authority_witness_integrity(q.id) is distinct from true
 )
$fn$;
revoke all on function psi_enterprise_private.scenario_assessment_lineage_authority_integrity(uuid,int) from public,anon,authenticated,service_role;

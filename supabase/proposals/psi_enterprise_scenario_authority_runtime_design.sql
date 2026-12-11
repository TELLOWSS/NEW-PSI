-- C6C2H: opt-in V22 strict runtime proposal. Not an automatic migration.
-- Install in a single transaction after authority witness and response proposals.
-- No public RPC, no activation. Preserve existing V21 definitions in their files.
-- Existing structural/current/time/identity checks are retained. A compromised
-- witness blocks new approval/successor/access/write/receipt; a NEW revocation
-- remains possible so managers can withdraw unsafe access.
do $guard$
begin
 if to_regclass('psi_enterprise_private.safety_scenario_assessment_authority_witnesses') is null
 or to_regprocedure('psi_enterprise_private.scenario_assessment_lineage_authority_integrity(uuid,integer)') is null then
  raise exception 'V22 authority witness prerequisites required';
 end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests q
  where not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests x where x.previous_id=q.id)
  and psi_enterprise_private.scenario_assessment_lineage_authority_integrity(q.id,128) is distinct from true)
 or exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests q
  where psi_enterprise_private.scenario_authority_witness_integrity(q.id) is distinct from true) then
  raise exception 'V22 existing authority evidence invalid';
 end if;
end $guard$;

create or replace function psi_enterprise_private.scenario_assessment_lifecycle(p_tenant uuid,p_site uuid,p_release uuid,p_candidate uuid,p_worker uuid,p_id uuid,p_op text,p_receipt uuid default null,p_previous uuid default null,p_event uuid default null,p_reason text default null) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 prev psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 e psi_enterprise_private.safety_scenario_assessment_decisions%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 authority boolean; rev int; now_at timestamptz;
begin
 if actor is null or p_id is null or p_candidate is null or p_worker is null or p_op is null or p_op not in ('submit','approve','revoke') then raise exception 'Forbidden or invalid' using errcode='42501';end if;
 perform psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,'list',null,null,null);
 select exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=p_tenant and m.user_id=actor and m.status='active' and m.role='owner') into authority;
 if p_op='submit' then
  if p_receipt is null or p_event is not null or p_reason is not null then raise exception 'Invalid submit' using errcode='22023';end if;
  select * into q from psi_enterprise_private.safety_scenario_assessment_requests where id=p_id;
  if found then
   if q.tenant_id<>p_tenant or q.site_id<>p_site or q.release_id<>p_release or q.candidate_id<>p_candidate or q.worker_id<>p_worker or q.requested_by<>actor or q.language_receipt_id<>p_receipt or q.previous_id is distinct from p_previous then raise exception 'Request conflict' using errcode='40001';end if;
   if psi_enterprise_private.scenario_authority_witness_integrity(q.id) is distinct from true then raise exception 'Authority evidence unavailable' using errcode='40001';end if;
   return jsonb_build_object('id',q.id,'state','submitted','recordedAt',q.requested_at,'assessmentEnabled',false);
  end if;
  if not psi_enterprise_private.scenario_assessment_request_evidence(p_receipt,p_tenant,p_site,p_release,p_candidate,p_worker) then raise exception 'Evidence unavailable' using errcode='40001';end if;
  select * into r from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=p_receipt;
  select * into c from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=p_tenant and release_id=p_release and id=p_candidate;
  if actor=r.user_id then raise exception 'Independent manager required' using errcode='42501';end if;
  if p_previous is not null then
   select * into prev from psi_enterprise_private.safety_scenario_assessment_requests where id=p_previous and tenant_id=p_tenant and site_id=p_site and release_id=p_release and candidate_id=p_candidate and worker_id=p_worker;
   if not found or not psi_enterprise_private.scenario_assessment_lineage_authority_integrity(prev.id,127) or not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions z where z.request_id=prev.id and z.action='revoke' and z.occurred_at between prev.requested_at and clock_timestamp())
    or not exists(select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.request_id=prev.language_receipt_id and x.recorded_at<r.recorded_at)
    or exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests x where x.previous_id=prev.id) then raise exception 'Invalid predecessor' using errcode='40001';end if;
  elsif exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests x where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.candidate_id=p_candidate and x.worker_id=p_worker) then raise exception 'Root already exists' using errcode='40001';end if;
  now_at:=clock_timestamp();
  if now_at>=(c.snapshot->>'startsAt')::timestamptz then raise exception 'Window started' using errcode='40001';end if;
  insert into psi_enterprise_private.safety_scenario_assessment_requests(id,tenant_id,site_id,release_id,candidate_id,worker_id,language_receipt_id,snapshot_hash,requested_by,requested_at,starts_at,ends_at,previous_id)
  values(p_id,p_tenant,p_site,p_release,p_candidate,p_worker,p_receipt,c.snapshot_hash,actor,now_at,(c.snapshot->>'startsAt')::timestamptz,(c.snapshot->>'endsAt')::timestamptz,p_previous) returning * into q;
  return jsonb_build_object('id',q.id,'state','submitted','recordedAt',q.requested_at,'assessmentEnabled',false);
 end if;
 if not authority then raise exception 'Owner required' using errcode='42501';end if;
 if p_event is null or p_receipt is not null or p_previous is not null or p_reason is null or (p_op='approve' and p_reason<>'independent_access_reviewed') or (p_op='revoke' and p_reason not in ('language_changed','access_withdrawn','evidence_changed')) then raise exception 'Invalid decision' using errcode='22023';end if;
 select * into q from psi_enterprise_private.safety_scenario_assessment_requests where id=p_id and tenant_id=p_tenant and site_id=p_site and release_id=p_release and candidate_id=p_candidate and worker_id=p_worker;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.request_id=q.language_receipt_id and x.user_id=actor) then raise exception 'Independent manager required' using errcode='42501';end if;
 select * into e from psi_enterprise_private.safety_scenario_assessment_decisions where event_id=p_event;
 if found then
  if e.request_id<>q.id or e.actor_id<>actor or e.action<>p_op or e.reason_code<>p_reason then raise exception 'Event conflict' using errcode='40001';end if;
  if psi_enterprise_private.scenario_authority_witness_integrity(q.id) is distinct from true then raise exception 'Authority evidence unavailable' using errcode='40001';end if;
  return jsonb_build_object('id',q.id,'eventId',e.event_id,'state',e.action,'revision',e.revision,'recordedAt',e.occurred_at,'assessmentEnabled',false);
 end if;
 select coalesce(max(revision),0) into rev from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=q.id;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=q.id and action='revoke') then raise exception 'Terminal request' using errcode='40001';end if;
 if p_op='approve' then
  if q.requested_by=actor then raise exception 'Independent approval required' using errcode='42501';end if;
  if rev<>0 or not psi_enterprise_private.scenario_assessment_lineage_authority_integrity(q.id,128) or not psi_enterprise_private.scenario_assessment_request_evidence(q.language_receipt_id,p_tenant,p_site,p_release,p_candidate,p_worker) then raise exception 'Evidence unavailable' using errcode='40001';end if;
  -- Requester remains authorized at decision time; worker cannot be the approver.
  perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
   join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
   where g.tenant_id=p_tenant and g.user_id=q.requested_by and g.active and m.status='active' and m.role in ('owner','admin') and not psi_creator_private.command_target_blocked(g.user_id,p_tenant,p_site) for share of g,m,u;
  if not found or exists(select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.request_id=q.language_receipt_id and x.user_id=actor) then raise exception 'Independent manager required' using errcode='42501';end if;
 end if;
 now_at:=clock_timestamp();
 if now_at<q.requested_at or (p_op='approve' and now_at>=q.starts_at) or exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions z where z.request_id=q.id and z.occurred_at>now_at) then raise exception 'Decision chronology' using errcode='40001';end if;
 insert into psi_enterprise_private.safety_scenario_assessment_decisions(event_id,request_id,revision,action,actor_id,reason_code,occurred_at)
 values(p_event,q.id,rev+1,p_op,actor,p_reason,now_at) returning * into e;
 return jsonb_build_object('id',q.id,'eventId',e.event_id,'state',e.action,'revision',e.revision,'recordedAt',e.occurred_at,'assessmentEnabled',false);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_lifecycle(uuid,uuid,uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create or replace function psi_enterprise_private.scenario_assessment_lifecycle_at(p_id uuid,p_at timestamptz) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare a psi_enterprise_private.safety_scenario_assessment_access_design%rowtype;
 q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 e psi_enterprise_private.safety_scenario_assessment_decisions%rowtype;
 actor uuid:=auth.uid();
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_at is null or not isfinite(p_at) then return unavailable;end if;
 select g.* into q from psi_enterprise_private.safety_scenario_assessment_requests g join psi_enterprise_private.safety_scenario_worker_language_receipts x on x.request_id=g.language_receipt_id and x.user_id=actor where g.id=p_id;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(q.tenant_id::text,0));
 select g.* into q from psi_enterprise_private.safety_scenario_assessment_requests g where g.id=p_id for share;
 if not found or p_at<q.starts_at or p_at>=q.ends_at or exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions z where z.request_id=q.id and z.action='revoke') or exists(select 1 from psi_enterprise_private.safety_scenario_assessment_requests z where z.previous_id=q.id) then return unavailable;end if;
 select * into e from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=q.id and revision=1 and action='approve' and actor_id<>q.requested_by and occurred_at>=q.requested_at and occurred_at<q.starts_at and occurred_at<=clock_timestamp();
 if not found then return unavailable;end if;
 if not psi_enterprise_private.scenario_assessment_lineage_authority_integrity(q.id,128) then return unavailable;end if;
 -- Use the existing C6B composite only as a transient local record; no mutable grant is inserted.
 a.id:=q.id;a.tenant_id:=q.tenant_id;a.site_id:=q.site_id;a.release_id:=q.release_id;a.candidate_id:=q.candidate_id;a.worker_id:=q.worker_id;
 a.language_receipt_id:=q.language_receipt_id;a.snapshot_hash:=q.snapshot_hash;a.requested_by:=q.requested_by;a.approved_by:=e.actor_id;
 a.requested_at:=q.requested_at;a.approved_at:=e.occurred_at;a.starts_at:=q.starts_at;a.ends_at:=q.ends_at;
 return psi_enterprise_private.scenario_assessment_current_evidence(a,p_at);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_lifecycle_at(uuid,timestamptz) from public,anon,authenticated,service_role;

create or replace function psi_enterprise_private.scenario_assessment_response_integrity(p_request uuid) returns boolean
language sql security invoker set search_path='' set timezone='UTC' as $fn$
 select exists(
  select 1 from psi_enterprise_private.safety_scenario_assessment_responses x
  join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=x.grant_id and q.language_receipt_id=x.language_receipt_id and q.tenant_id=x.tenant_id and q.site_id=x.site_id and q.release_id=x.release_id and q.candidate_id=x.candidate_id and q.worker_id=x.worker_id
  join psi_enterprise_private.safety_scenario_worker_language_receipts r on r.request_id=x.language_receipt_id and r.tenant_id=x.tenant_id and r.site_id=x.site_id and r.release_id=x.release_id and r.candidate_id=x.candidate_id and r.worker_id=x.worker_id and r.user_id=x.user_id and r.account_revision=x.account_revision and r.snapshot_hash=q.snapshot_hash
  join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=x.tenant_id and c.site_id=x.site_id and c.release_id=x.release_id and c.id=x.candidate_id and c.snapshot_hash=q.snapshot_hash
  join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=c.tenant_id and s.release_id=c.release_id and s.id=c.scenario_id and s.rubric_hash=r.rubric_hash
  join psi_enterprise_private.safety_scenario_assessment_decisions e on e.request_id=q.id and e.revision=1 and e.action='approve' and e.actor_id<>q.requested_by and e.actor_id<>r.user_id
  where x.request_id=p_request and x.recorded_at>=q.starts_at and x.recorded_at<q.ends_at and x.recorded_at<=clock_timestamp()
   and e.occurred_at>=q.requested_at and e.occurred_at<q.starts_at
   and not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions z where z.request_id=q.id and z.action='revoke' and z.occurred_at<=x.recorded_at)
   and psi_enterprise_private.scenario_assessment_lineage_authority_integrity(q.id,128)
   and psi_enterprise_private.scenario_assessment_history_at(r.request_id,x.recorded_at)
   and x.pin=psi_enterprise_private.scenario_assessment_response_pin(r)
   and x.decisions=psi_enterprise_private.scenario_assessment_response_decisions(c.dimension,s.rubric,x.decisions)
   and x.response_hash=encode(pg_catalog.sha256(convert_to(jsonb_build_object('pin',x.pin,'requestId',x.request_id,'decisions',x.decisions)::text,'UTF8')),'hex')
 )
$fn$;
revoke all on function psi_enterprise_private.scenario_assessment_response_integrity(uuid) from public,anon,authenticated,service_role;

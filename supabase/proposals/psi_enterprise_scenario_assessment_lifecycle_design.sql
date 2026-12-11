-- PHASE 05-7C6B2. Disposable SQL proposal; requires C6B access design.
-- No exposed RPC, no activation, no production migration. All rows are append-only
-- via these internal commands; privileged database owners are outside this boundary.
create table psi_enterprise_private.safety_scenario_assessment_requests(
 id uuid primary key,tenant_id uuid not null,site_id uuid not null,release_id uuid not null,candidate_id uuid not null,worker_id uuid not null,
 language_receipt_id uuid not null references psi_enterprise_private.safety_scenario_worker_language_receipts(request_id) on delete restrict,
 snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),
 requested_by uuid not null references auth.users(id),requested_at timestamptz not null,
 starts_at timestamptz not null,ends_at timestamptz not null,previous_id uuid,
 unique(tenant_id,site_id,release_id,candidate_id,worker_id,id),
 check(isfinite(requested_at) and isfinite(starts_at) and isfinite(ends_at) and requested_at<starts_at and starts_at<ends_at and ends_at-starts_at<=interval '7 days'),
 check(previous_id is null or previous_id<>id),
 foreign key(tenant_id,release_id,candidate_id) references psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict,
 foreign key(tenant_id,site_id,release_id,candidate_id,worker_id,previous_id) references psi_enterprise_private.safety_scenario_assessment_requests(tenant_id,site_id,release_id,candidate_id,worker_id,id) on delete restrict
);
create unique index scenario_assessment_request_root on psi_enterprise_private.safety_scenario_assessment_requests(tenant_id,site_id,release_id,candidate_id,worker_id) where previous_id is null;
create unique index scenario_assessment_request_successor on psi_enterprise_private.safety_scenario_assessment_requests(previous_id) where previous_id is not null;
create table psi_enterprise_private.safety_scenario_assessment_decisions(
 event_id uuid primary key,request_id uuid not null references psi_enterprise_private.safety_scenario_assessment_requests(id) on delete restrict,
 revision int not null,action text not null,actor_id uuid not null references auth.users(id),
 reason_code text not null,occurred_at timestamptz not null check(isfinite(occurred_at)),
 unique(request_id,revision),
 check((revision=1 and action='approve' and reason_code='independent_access_reviewed') or (revision in (1,2) and action='revoke' and reason_code in ('language_changed','access_withdrawn','evidence_changed')))
);
alter table psi_enterprise_private.safety_scenario_assessment_requests enable row level security;
alter table psi_enterprise_private.safety_scenario_assessment_requests force row level security;
alter table psi_enterprise_private.safety_scenario_assessment_decisions enable row level security;
alter table psi_enterprise_private.safety_scenario_assessment_decisions force row level security;
revoke all on psi_enterprise_private.safety_scenario_assessment_requests,psi_enterprise_private.safety_scenario_assessment_decisions from public,anon,authenticated,service_role;

-- Manager eligibility is checked under the same tenant lock as selection/deployment.
-- The existing pre-start deployment candidate proof recomputes the entire approved snapshot.
create function psi_enterprise_private.scenario_assessment_request_evidence(p_receipt uuid,p_tenant uuid,p_site uuid,p_release uuid,p_candidate uuid,p_worker uuid) returns boolean
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 langs text[]; proof jsonb;
begin
 select x.* into r from psi_enterprise_private.safety_scenario_worker_language_receipts x
 where x.request_id=p_receipt and x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.candidate_id=p_candidate and x.worker_id=p_worker;
 if not found or not psi_enterprise_private.scenario_worker_language_receipt_integrity(r.request_id) then return false;end if;
 if not exists(select 1 from psi_enterprise_private.safety_scenario_worker_links l where l.id=r.access_id and l.revoked_at is null) then return false;end if;
 if exists(select 1 from psi_enterprise_private.safety_scenario_worker_language_receipts x where x.tenant_id=r.tenant_id and x.release_id=r.release_id and x.candidate_id=r.candidate_id and x.worker_id=r.worker_id and x.request_id<>r.request_id and x.recorded_at>=r.recorded_at) then return false;end if;
 select x.* into c from psi_enterprise_private.safety_scenario_deployment_candidates x
 join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.candidate_id=x.id and ap.revision=1 and ap.action='approve' and ap.actor_id<>x.author_id
 where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.id=p_candidate and x.snapshot_hash=r.snapshot_hash
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.candidate_id=x.id and z.action='revoke')
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.candidate_id=x.id);
 if not found or clock_timestamp()>=(c.snapshot->>'startsAt')::timestamptz then return false;end if;
 select array_agg(v->>'language' order by i) into langs from jsonb_array_elements(c.snapshot->'languages') with ordinality as x(v,i);
 proof:=psi_enterprise_private.scenario_deployment_candidate(p_tenant,p_site,p_release,c.scenario_id,c.dimension,c.snapshot->>'sourceHash',c.snapshot->>'rubricHash',(c.snapshot->>'startsAt')::timestamptz,(c.snapshot->>'endsAt')::timestamptz,langs);
 return (proof-'checkedAt') is not distinct from c.snapshot;
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_request_evidence(uuid,uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- Explicit manager request and owner decision; all scope/identity/clock fields are server checked.
-- Replays confirm historical events, not current eligibility. Replacement requires a newer
-- language selection and a terminal predecessor, and may not fork the chain.
create function psi_enterprise_private.scenario_assessment_lifecycle(p_tenant uuid,p_site uuid,p_release uuid,p_candidate uuid,p_worker uuid,p_id uuid,p_op text,p_receipt uuid default null,p_previous uuid default null,p_event uuid default null,p_reason text default null) returns jsonb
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
   return jsonb_build_object('id',q.id,'state','submitted','recordedAt',q.requested_at,'assessmentEnabled',false);
  end if;
  if not psi_enterprise_private.scenario_assessment_request_evidence(p_receipt,p_tenant,p_site,p_release,p_candidate,p_worker) then raise exception 'Evidence unavailable' using errcode='40001';end if;
  select * into r from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=p_receipt;
  select * into c from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=p_tenant and release_id=p_release and id=p_candidate;
  if actor=r.user_id then raise exception 'Independent manager required' using errcode='42501';end if;
  if p_previous is not null then
   select * into prev from psi_enterprise_private.safety_scenario_assessment_requests where id=p_previous and tenant_id=p_tenant and site_id=p_site and release_id=p_release and candidate_id=p_candidate and worker_id=p_worker;
   if not found or not exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions z where z.request_id=prev.id and z.action='revoke' and z.occurred_at>=prev.requested_at)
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
 select * into e from psi_enterprise_private.safety_scenario_assessment_decisions where event_id=p_event;
 if found then
  if e.request_id<>q.id or e.actor_id<>actor or e.action<>p_op or e.reason_code<>p_reason then raise exception 'Event conflict' using errcode='40001';end if;
  return jsonb_build_object('id',q.id,'eventId',e.event_id,'state',e.action,'revision',e.revision,'recordedAt',e.occurred_at,'assessmentEnabled',false);
 end if;
 select coalesce(max(revision),0) into rev from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=q.id;
 if exists(select 1 from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=q.id and action='revoke') then raise exception 'Terminal request' using errcode='40001';end if;
 if p_op='approve' then
  if q.requested_by=actor then raise exception 'Independent approval required' using errcode='42501';end if;
  if rev<>0 or not psi_enterprise_private.scenario_assessment_request_evidence(q.language_receipt_id,p_tenant,p_site,p_release,p_candidate,p_worker) then raise exception 'Evidence unavailable' using errcode='40001';end if;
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

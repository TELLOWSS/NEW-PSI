-- C6C2K OPTIONAL isolated pilot RPC. Never run as an automatic migration.
-- Empty permit list by default. No real account approvals. Explicitly keep
-- psi_assessment_pilot_private OUT of PostgREST exposed schemas.
-- Direct authenticated RPC calls MUST meet the same database allowlist.
do $guard$
begin
 if to_regprocedure('psi_enterprise_private.scenario_assessment_transport(uuid,text,uuid,jsonb,jsonb)') is null
 or position('scenario_assessment_lineage_authority_integrity' in pg_get_functiondef('psi_enterprise_private.scenario_assessment_lifecycle_at(uuid,timestamptz)'::regprocedure))=0
 or position('scenario_assessment_lineage_authority_integrity' in pg_get_functiondef('psi_enterprise_private.scenario_assessment_response_integrity(uuid)'::regprocedure))=0 then
  raise exception 'Strict V22 transport required';
 end if;
end $guard$;
create schema psi_assessment_pilot_private;
revoke all on schema psi_assessment_pilot_private from public,anon,authenticated,service_role;
create table psi_assessment_pilot_private.permits(
 grant_id uuid primary key references psi_enterprise_private.safety_scenario_assessment_requests(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete restrict,
 write_enabled boolean not null default false,
 receipt_enabled boolean not null default false,
 write_until timestamptz not null check(isfinite(write_until)),
 receipt_until timestamptz not null check(isfinite(receipt_until) and receipt_until>=write_until)
);
alter table psi_assessment_pilot_private.permits enable row level security;
alter table psi_assessment_pilot_private.permits force row level security;
revoke all on psi_assessment_pilot_private.permits from public,anon,authenticated,service_role;
-- Private definer boundary, narrow typed arguments, no dynamic SQL.
create function psi_assessment_pilot_private.command(p_grant uuid,p_action text,p_request uuid,p_pin jsonb,p_decisions jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); tid uuid; p psi_assessment_pilot_private.permits%rowtype; checked timestamptz; result jsonb;
begin
 if actor is null or p_grant is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_action is null or p_action not in ('proof','material','write','receipt') then raise exception 'Invalid action' using errcode='22023';end if;
 -- Do not reveal whether another account's grant or permit exists.
 select q.tenant_id into tid from psi_enterprise_private.safety_scenario_assessment_requests q
 join psi_enterprise_private.safety_scenario_worker_language_receipts r on r.request_id=q.language_receipt_id and r.user_id=actor
 where q.id=p_grant;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(tid::text,0));
 select * into p from psi_assessment_pilot_private.permits where grant_id=p_grant and user_id=actor for share;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 checked:=clock_timestamp();
 if p_action='receipt' then
  if not p.receipt_enabled or checked>=p.receipt_until then raise exception 'Forbidden' using errcode='42501';end if;
 else
  if not p.write_enabled or not p.receipt_enabled or checked>=p.write_until or checked>=p.receipt_until then raise exception 'Forbidden' using errcode='42501';end if;
 end if;
 -- A permit is an extra restriction, never an alternative to existing strict
 -- worker identity, account revision, material, history, time and scope checks.
 result:=psi_enterprise_private.scenario_assessment_transport(p_grant,p_action,p_request,p_pin,p_decisions);
 -- A command crossing the independent permit cutoff must not leave an
 -- original behind while reporting failure. Raise to roll back the statement.
 checked:=clock_timestamp();
 if checked>=p.receipt_until or (p_action<>'receipt' and checked>=p.write_until) then raise exception 'Permit expired' using errcode='40001';end if;
 return result;
end $fn$;
revoke all on function psi_assessment_pilot_private.command(uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant usage on schema psi_assessment_pilot_private to authenticated;
grant execute on function psi_assessment_pilot_private.command(uuid,text,uuid,jsonb,jsonb) to authenticated;
create function public.psi_enterprise_scenario_assessment_pilot(p_grant uuid,p_action text,p_request uuid,p_pin jsonb,p_decisions jsonb) returns jsonb
language sql security invoker set search_path='' as $fn$
 select psi_assessment_pilot_private.command(p_grant,p_action,p_request,p_pin,p_decisions)
$fn$;
revoke all on function public.psi_enterprise_scenario_assessment_pilot(uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_assessment_pilot(uuid,text,uuid,jsonb,jsonb) to authenticated;

-- Discover at most one permitted candidate via an opaque existing QR locator.
-- Historical recovery intentionally does not require the QR to be unexpired:
-- its exact historical receipt still requires the current verified account/site.
-- A current write proof is a separate gate, not inferred from permit or receipt.
create function psi_assessment_pilot_private.discover(p_access uuid) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); tid uuid; chosen record; proof jsonb; history jsonb; checked timestamptz; writable boolean:=false;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_access is null then raise exception 'Forbidden' using errcode='42501';end if;
 select l.tenant_id into tid from psi_enterprise_private.safety_scenario_worker_links l where l.id=p_access and l.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(tid::text,0));
 select q.id grant_id,q.candidate_id,q.language_receipt_id,r.language,p.write_enabled,p.write_until,p.receipt_until
 into chosen
 from psi_assessment_pilot_private.permits p
 join psi_enterprise_private.safety_scenario_assessment_requests q on q.id=p.grant_id
 join psi_enterprise_private.safety_scenario_worker_language_receipts r on r.request_id=q.language_receipt_id
 where r.access_id=p_access and r.user_id=actor and p.user_id=actor and q.tenant_id=tid
 and r.tenant_id=q.tenant_id and r.site_id=q.site_id and r.release_id=q.release_id and r.candidate_id=q.candidate_id
 and r.worker_id=q.worker_id and r.snapshot_hash=q.snapshot_hash
 and p.receipt_enabled and p.receipt_until>clock_timestamp()
 order by q.requested_at desc,q.id desc limit 1 for share of p;
 if not found then return unavailable;end if;
 history:=psi_enterprise_private.scenario_worker_language_receipt(p_access,chosen.language_receipt_id,chosen.language);
 if history->>'state' is distinct from 'received' or psi_enterprise_private.scenario_assessment_lineage_authority_integrity(chosen.grant_id,128) is distinct from true then return unavailable;end if;
 if chosen.write_enabled and chosen.write_until>clock_timestamp() then
  begin
   proof:=psi_assessment_pilot_private.command(chosen.grant_id,'proof',null,null,null);
   writable:=proof->>'state'='design_only';
  exception when insufficient_privilege or serialization_failure then writable:=false;
  end;
 end if;
 checked:=clock_timestamp();
 if checked>=chosen.receipt_until then return unavailable;end if;
 return jsonb_build_object('state','available','assessmentEnabled',false,'accessId',p_access,'grantId',chosen.grant_id,'candidateId',chosen.candidate_id,'language',chosen.language,'checkedAt',checked,'receiptUntil',chosen.receipt_until,'canWrite',coalesce(writable,false) and checked<chosen.write_until);
end $fn$;
revoke all on function psi_assessment_pilot_private.discover(uuid) from public,anon,authenticated,service_role;
grant execute on function psi_assessment_pilot_private.discover(uuid) to authenticated;
create function public.psi_enterprise_scenario_assessment_discover(p_access uuid) returns jsonb
language sql security invoker set search_path='' as $fn$
 select psi_assessment_pilot_private.discover(p_access)
$fn$;
revoke all on function public.psi_enterprise_scenario_assessment_discover(uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_assessment_discover(uuid) to authenticated;

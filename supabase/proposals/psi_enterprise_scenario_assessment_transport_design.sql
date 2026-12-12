-- C6C2J isolated transport boundary, requires opt-in strict V22 runtime.
-- No public schema wrapper, API grant, activation, scoring or live migration.
-- Only authenticated self from auth.uid(), actual server clock and exact material.
do $guard$
begin
 if to_regprocedure('psi_enterprise_private.scenario_assessment_lineage_authority_integrity(uuid,integer)') is null
 or position('scenario_assessment_lineage_authority_integrity' in pg_get_functiondef('psi_enterprise_private.scenario_assessment_lifecycle_at(uuid,timestamptz)'::regprocedure))=0
 or position('scenario_assessment_lineage_authority_integrity' in pg_get_functiondef('psi_enterprise_private.scenario_assessment_response_integrity(uuid)'::regprocedure))=0 then
  raise exception 'Strict V22 runtime required';
 end if;
end $guard$;
create function psi_enterprise_private.scenario_assessment_transport(p_grant uuid,p_action text,p_request uuid default null,p_pin jsonb default null,p_decisions jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid();
 q psi_enterprise_private.safety_scenario_assessment_requests%rowtype;
 r psi_enterprise_private.safety_scenario_worker_language_receipts%rowtype;
 c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype;
 s psi_enterprise_private.safety_scenario_sets%rowtype;
 proof jsonb; opportunities jsonb; checked timestamptz;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_grant is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_action is null or p_action not in ('proof','write','receipt') then raise exception 'Invalid action' using errcode='22023';end if;
 if p_action='proof' then
  if p_request is not null or p_pin is not null or p_decisions is not null then raise exception 'Invalid proof request' using errcode='22023';end if;
  proof:=psi_enterprise_private.scenario_assessment_lifecycle_design(p_grant);
  if proof->>'state' is distinct from 'design_only' then return unavailable;end if;
  -- The preceding private proof holds the same tenant transaction lock.
  select * into q from psi_enterprise_private.safety_scenario_assessment_requests where id=p_grant;
  select * into r from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=q.language_receipt_id and user_id=actor;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  select * into c from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=q.tenant_id and release_id=q.release_id and id=q.candidate_id;
  if not found then return unavailable;end if;
  select * into s from psi_enterprise_private.safety_scenario_sets where tenant_id=c.tenant_id and release_id=c.release_id and id=c.scenario_id and rubric_hash=r.rubric_hash;
  if not found or psi_enterprise_private.validate_safety_scenario(c.dimension,s.rubric) is distinct from true then return unavailable;end if;
  select jsonb_agg(jsonb_build_object('code',v->>'code','choiceCount',jsonb_array_length(v->'choices')) order by i) into opportunities
   from jsonb_array_elements(s.rubric->'opportunities') with ordinality as x(v,i);
  checked:=clock_timestamp();
  if checked<q.starts_at or checked>=q.ends_at then return unavailable;end if;
  return jsonb_build_object('state','design_only','assessmentEnabled',false,'grantId',q.id,'pin',psi_enterprise_private.scenario_assessment_response_pin(r),'opportunities',opportunities,'checkedAt',checked,'startsAt',q.starts_at,'endsAt',q.ends_at);
 end if;
 if p_request is null or jsonb_typeof(p_pin) is distinct from 'object' or jsonb_typeof(p_decisions) is distinct from 'array'
 or octet_length(p_pin::text)>4000 or octet_length(p_decisions::text)>20000 then raise exception 'Invalid response request' using errcode='22023';end if;
 if p_action='write' then return psi_enterprise_private.scenario_assessment_response_write(p_grant,p_request,p_pin,p_decisions);end if;
 return psi_enterprise_private.scenario_assessment_response_receipt_exact(p_grant,p_request,p_pin,p_decisions);
end $fn$;
revoke all on function psi_enterprise_private.scenario_assessment_transport(uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;

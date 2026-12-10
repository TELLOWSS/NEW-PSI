-- P0-4-2: apply after command and creator proposals in disposable staging only.
-- Gate ONLY optional multisite equipment command dashboard and notice acknowledgement.
-- Receipt write/read, original storage, field resubmission, per-site HQ review and emergency contact are untouched.
begin;
alter function psi_enterprise_private.equipment_command_snapshot() rename to equipment_command_snapshot_core;
alter function psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) rename to equipment_notice_ack_core;
revoke all on function psi_enterprise_private.equipment_command_snapshot_core(),psi_enterprise_private.equipment_notice_ack_core(uuid,uuid,uuid) from public,anon,authenticated,service_role;
create function psi_enterprise_private.equipment_command_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if auth.uid() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 then raise exception 'Optional command overview paused' using errcode='55000'; end if;
 return psi_enterprise_private.equipment_command_snapshot_core();
end $fn$;
create function psi_enterprise_private.equipment_notice_ack(p_tenant uuid,p_site uuid,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
begin
 if auth.uid() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 -- Serialize notice mutations with control-plane changes. No receipt or field operations take this lock.
 perform pg_catalog.pg_advisory_xact_lock(73840192041);
 if jsonb_array_length(psi_creator_private.command_pauses())>0 then raise exception 'Optional command overview paused' using errcode='55000'; end if;
 if psi_creator_private.command_target_blocked(auth.uid(),p_tenant,p_site) then raise exception 'Target overview temporarily restricted' using errcode='55000'; end if;
 return psi_enterprise_private.equipment_notice_ack_core(p_tenant,p_site,p_request);
end $fn$;
revoke all on function psi_enterprise_private.equipment_command_snapshot(),psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function psi_enterprise_private.equipment_command_snapshot(),psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) to authenticated;
create or replace function public.psi_enterprise_equipment_command_snapshot() returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.equipment_command_snapshot() $fn$;
create or replace function public.psi_enterprise_equipment_notice_ack(p_tenant uuid,p_site uuid,p_request uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.equipment_notice_ack(p_tenant,p_site,p_request) $fn$;
create or replace function psi_enterprise_private.equipment_command_snapshot_core() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'Forbidden' using errcode='42501'; end if;
 with eligible_scopes as materialized (
  select distinct i.tenant_id,i.site_id,t.name tenant_name,s.name site_name,i.work_role
  from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
  join public.psi_tenants t on t.id=i.tenant_id join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
  where i.accepted_by=actor and i.work_role in ('hq','executive') and psi_enterprise_private.equipment_actor(i.tenant_id,i.site_id)=i.work_role
 ), scopes as materialized (
  select * from eligible_scopes e where not psi_creator_private.command_target_blocked(actor,e.tenant_id,e.site_id)
 ), notices as materialized (
  select e.tenant_id,e.site_id,e.check_id,e.request_id,e.revision,e.received_at
  from scopes s join psi_enterprise_private.equipment_check_events e on e.tenant_id=s.tenant_id and e.site_id=s.site_id
  where s.work_role='hq' and e.action in ('submit','resubmit') and not exists(
   select 1 from psi_enterprise_private.equipment_notice_reads r where r.tenant_id=e.tenant_id and r.site_id=e.site_id and r.request_id=e.request_id and r.reader_id=actor)
 ), totals as (
  select s.tenant_id,s.site_id,s.tenant_name,s.site_name,s.work_role,
   count(c.id) filter(where c.state='submitted') submitted,
   count(c.id) filter(where c.state='returned') returned,
   count(c.id) filter(where c.state='reviewed') reviewed,
   case when s.work_role='hq' then (select count(*) from notices n where n.tenant_id=s.tenant_id and n.site_id=s.site_id) else 0 end unread
  from scopes s left join psi_enterprise_private.equipment_checks c on c.tenant_id=s.tenant_id and c.site_id=s.site_id
  group by s.tenant_id,s.site_id,s.tenant_name,s.site_name,s.work_role
 )
 select jsonb_build_object('asOf',statement_timestamp(),
  'sites',coalesce((select jsonb_agg(to_jsonb(x) order by x.tenant_name,x.site_name,x.site_id) from (select * from totals order by tenant_name,site_name,site_id limit 201)x),'[]'::jsonb),
  'notices',coalesce((select jsonb_agg(to_jsonb(n) order by n.received_at,n.tenant_id,n.site_id,n.request_id) from (select * from notices order by received_at,tenant_id,site_id,request_id limit 50)n),'[]'::jsonb),
  'unreadTotal',(select count(*) from notices),'restrictedSites',(select count(*) from eligible_scopes)-(select count(*) from scopes)) into result;
 return result;
end $$;

update psi_creator_private.config set command_gate_installed=true,target_gate_installed=true where singleton;
commit;

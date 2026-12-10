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
 return psi_enterprise_private.equipment_notice_ack_core(p_tenant,p_site,p_request);
end $fn$;
revoke all on function psi_enterprise_private.equipment_command_snapshot(),psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function psi_enterprise_private.equipment_command_snapshot(),psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) to authenticated;
create or replace function public.psi_enterprise_equipment_command_snapshot() returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.equipment_command_snapshot() $fn$;
create or replace function public.psi_enterprise_equipment_notice_ack(p_tenant uuid,p_site uuid,p_request uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.equipment_notice_ack(p_tenant,p_site,p_request) $fn$;
update psi_creator_private.config set command_gate_installed=true where singleton;
commit;

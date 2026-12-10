-- Run only from an independently authorized DB operator on an isolated source snapshot or restored test DB.
-- psql -X -qAt -v ON_ERROR_STOP=1 -v tenant_id='tenant-uuid' -f scripts/export-psi-recovery-inventory.sql > inventory.json
-- Sensitive operational metadata: encrypt off-site; do not publish or commit outputs.
-- READ ONLY. No backup or restore executed by this script.
begin isolation level repeatable read read only;
set local timezone='UTC';
set local datestyle='ISO, YMD';
select set_config('psi.recovery_tenant_id', :'tenant_id', true) \gset
do $fn$
declare t uuid:=current_setting('psi.recovery_tenant_id')::uuid;
begin
 if not exists(select 1 from public.psi_tenants where id=t) then raise exception 'Tenant not found'; end if;
 if exists(select 1 from psi_enterprise_private.equipment_check_events e where e.tenant_id=t and e.original is not null and (e.sha256 is null or encode(pg_catalog.sha256(e.original),'hex') is distinct from e.sha256)) then raise exception 'Inline original hash mismatch'; end if;
 if exists(select 1 from psi_enterprise_private.equipment_check_events e where e.tenant_id=t and e.storage_path is not null and not exists(select 1 from storage.objects o where o.bucket_id='psi-enterprise-equipment-originals' and o.name=e.storage_path)) then raise exception 'Storage metadata missing'; end if;
 if (select count(*) from psi_enterprise_private.equipment_checks where tenant_id=t)>100000 or (select count(*) from psi_enterprise_private.equipment_check_events where tenant_id=t)>100000 then raise exception 'Inventory exceeds pilot bound'; end if;
end $fn$;
with scope as (select current_setting('psi.recovery_tenant_id')::uuid t)
select jsonb_build_object(
 'version',1,'tenantId',t,'capturedAt',to_char(transaction_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'checks',coalesce((select jsonb_agg(jsonb_build_object('siteId',c.site_id,'checkId',c.id,'state',c.state,'revision',c.revision,
 'recordHash',encode(pg_catalog.sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex')) order by c.site_id,c.id) from psi_enterprise_private.equipment_checks c where c.tenant_id=t),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_object('siteId',e.site_id,'checkId',e.check_id,'requestId',e.request_id,'revision',e.revision,'action',e.action,'state',e.state,'media',e.media,'sha256',e.sha256,'bytes',coalesce(octet_length(e.original),e.storage_bytes),'storagePath',e.storage_path,
 'recordHash',encode(pg_catalog.sha256(convert_to((to_jsonb(e)-'original')::text,'UTF8')),'hex')) order by e.site_id,e.check_id,e.revision) from psi_enterprise_private.equipment_check_events e where e.tenant_id=t),'[]'::jsonb)
) from scope;
commit;

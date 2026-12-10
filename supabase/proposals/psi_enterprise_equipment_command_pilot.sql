-- P0-3-5 candidate: only verified equipment events, no synthetic/legacy local records.
-- Requires scoped_accounts and equipment_receipts pilots. No production apply.
begin;
create table psi_enterprise_private.equipment_notice_reads (
 tenant_id uuid not null,site_id uuid not null,request_id uuid not null,
 reader_id uuid not null references auth.users(id),
 read_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,site_id,request_id,reader_id),
 foreign key(tenant_id,site_id,request_id) references psi_enterprise_private.equipment_check_events(tenant_id,site_id,request_id) on delete restrict
);
alter table psi_enterprise_private.equipment_notice_reads enable row level security;
alter table psi_enterprise_private.equipment_notice_reads force row level security;
revoke all on psi_enterprise_private.equipment_notice_reads from public,anon,authenticated,service_role;
grant select on psi_enterprise_private.equipment_notice_reads to service_role;
create index equipment_notice_reads_reader on psi_enterprise_private.equipment_notice_reads(reader_id,tenant_id,site_id,request_id);
create index equipment_events_notice on psi_enterprise_private.equipment_check_events(tenant_id,site_id,received_at desc,request_id) where action in ('submit','resubmit');

-- Identity and active scopes are resolved inside the DB, not supplied by the browser.
create function psi_enterprise_private.equipment_command_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'Forbidden' using errcode='42501'; end if;
 with scopes as materialized (
  select distinct i.tenant_id,i.site_id,t.name tenant_name,s.name site_name,i.work_role
  from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
  join public.psi_tenants t on t.id=i.tenant_id join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
  where i.accepted_by=actor and i.work_role in ('hq','executive') and psi_enterprise_private.equipment_actor(i.tenant_id,i.site_id)=i.work_role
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
  'unreadTotal',(select count(*) from notices)) into result;
 return result;
end $$;
create function psi_enterprise_private.equipment_notice_ack(p_tenant uuid,p_site uuid,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); seen timestamptz;
begin
 if actor is null or p_tenant is null or p_site is null or p_request is null then raise exception 'Forbidden' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 if psi_enterprise_private.equipment_actor(p_tenant,p_site) is distinct from 'hq' then raise exception 'Forbidden' using errcode='42501'; end if;
 if not exists(select 1 from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and request_id=p_request and action in ('submit','resubmit')) then raise exception 'Forbidden' using errcode='42501'; end if;
 insert into psi_enterprise_private.equipment_notice_reads(tenant_id,site_id,request_id,reader_id) values(p_tenant,p_site,p_request,actor) on conflict do nothing;
 select read_at into seen from psi_enterprise_private.equipment_notice_reads where tenant_id=p_tenant and site_id=p_site and request_id=p_request and reader_id=actor;
 return jsonb_build_object('tenantId',p_tenant,'siteId',p_site,'requestId',p_request,'readAt',seen);
end $$;
revoke all on function psi_enterprise_private.equipment_command_snapshot(),psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function psi_enterprise_private.equipment_command_snapshot(),psi_enterprise_private.equipment_notice_ack(uuid,uuid,uuid) to authenticated;
create function public.psi_enterprise_equipment_command_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$ select psi_enterprise_private.equipment_command_snapshot() $$;
create function public.psi_enterprise_equipment_notice_ack(p_tenant uuid,p_site uuid,p_request uuid) returns jsonb language sql security invoker set search_path='' as $$ select psi_enterprise_private.equipment_notice_ack(p_tenant,p_site,p_request) $$;
revoke all on function public.psi_enterprise_equipment_command_snapshot(),public.psi_enterprise_equipment_notice_ack(uuid,uuid,uuid) from public,anon,service_role;
grant execute on function public.psi_enterprise_equipment_command_snapshot(),public.psi_enterprise_equipment_notice_ack(uuid,uuid,uuid) to authenticated;
commit;

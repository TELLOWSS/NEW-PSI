-- P0-3-3 storage staging candidate: apply only in disposable project after prior proposals.
-- Create bucket through Storage admin API with public=false, fileSizeLimit=20971520,
-- allowedMimeTypes=['image/jpeg','image/png']; never enable before finalization and recovery tests.
begin;
do $$ begin
 if not exists(select 1 from storage.buckets where id='psi-enterprise-equipment-originals' and public=false and file_size_limit=20971520 and allowed_mime_types @> array['image/jpeg','image/png']::text[] and allowed_mime_types <@ array['image/jpeg','image/png']::text[]) then
  raise exception 'Private restricted equipment bucket is not configured';
 end if;
end $$;
create table psi_enterprise_private.equipment_upload_reservations (
 tenant_id uuid not null,site_id uuid not null,request_id uuid not null,check_id uuid not null,
 actor_id uuid not null references auth.users(id),
 expected_revision integer not null check(expected_revision>=0 and expected_revision<2147483647),
 action text not null check(action in ('submit','resubmit')),
 media text not null check(media in ('image/jpeg','image/png')),
 byte_count integer not null check(byte_count between 2097153 and 20971520),
 declared_sha256 text not null check(declared_sha256 ~ '^[0-9a-f]{64}$'),
 object_path text not null unique,
 issued_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default(clock_timestamp()+interval '24 hours'),
 primary key(tenant_id,site_id,request_id),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict,
 check((action='submit' and expected_revision=0) or (action='resubmit' and expected_revision>0)),
 check(object_path=tenant_id::text||'/'||site_id::text||'/'||actor_id::text||'/'||request_id::text||'/original')
);
alter table psi_enterprise_private.equipment_upload_reservations enable row level security;
alter table psi_enterprise_private.equipment_upload_reservations force row level security;
revoke all on psi_enterprise_private.equipment_upload_reservations from public,anon,authenticated,service_role;
grant select on psi_enterprise_private.equipment_upload_reservations to service_role;

create function psi_enterprise_private.equipment_reserve_upload(p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected integer,p_action text,p_media text,p_bytes integer,p_sha256 text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); rec psi_enterprise_private.equipment_upload_reservations%rowtype;
begin
 if actor is null or p_tenant is null or p_site is null or p_id is null or p_request is null or p_expected is null or p_expected<0 or p_expected>=2147483647 or p_action is null or p_action not in ('submit','resubmit') or p_media is null or p_media not in ('image/jpeg','image/png') or p_bytes is null or p_bytes not between 2097153 and 20971520 or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or (p_action='submit' and p_expected<>0) or (p_action='resubmit' and p_expected=0) then raise exception 'Invalid reservation' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 if psi_enterprise_private.equipment_actor(p_tenant,p_site) is distinct from 'field' then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into rec from psi_enterprise_private.equipment_upload_reservations where tenant_id=p_tenant and site_id=p_site and request_id=p_request;
 if found then
  if rec.actor_id<>actor or rec.check_id<>p_id or rec.expected_revision<>p_expected or rec.action<>p_action or rec.media<>p_media or rec.byte_count<>p_bytes or rec.declared_sha256<>p_sha256 then raise exception 'Reservation conflict' using errcode='23505'; end if;
  if rec.expires_at<=clock_timestamp() and not exists(select 1 from psi_enterprise_private.equipment_check_events e where e.tenant_id=p_tenant and e.site_id=p_site and e.request_id=p_request and e.actor_id=actor and e.sha256=p_sha256) then raise exception 'Reservation expired; preserve original for controlled recovery' using errcode='40001'; end if;
 else
  if exists(select 1 from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and request_id=p_request) then raise exception 'Receipt conflict' using errcode='23505'; end if;
  if p_action='resubmit' and not exists(select 1 from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id and revision=p_expected and state='returned' and created_by=actor) then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_action='submit' and exists(select 1 from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id) then raise exception 'Receipt conflict' using errcode='23505'; end if;
  if (select count(*) from psi_enterprise_private.equipment_upload_reservations where tenant_id=p_tenant and site_id=p_site and actor_id=actor and expires_at>clock_timestamp() and not exists(select 1 from psi_enterprise_private.equipment_check_events e where e.tenant_id=equipment_upload_reservations.tenant_id and e.site_id=equipment_upload_reservations.site_id and e.request_id=equipment_upload_reservations.request_id))>=20 then raise exception 'Reservation limit' using errcode='23514'; end if;
  insert into psi_enterprise_private.equipment_upload_reservations(tenant_id,site_id,request_id,check_id,actor_id,expected_revision,action,media,byte_count,declared_sha256,object_path)
  values(p_tenant,p_site,p_request,p_id,actor,p_expected,p_action,p_media,p_bytes,p_sha256,p_tenant::text||'/'||p_site::text||'/'||actor::text||'/'||p_request::text||'/original') returning * into rec;
 end if;
 return jsonb_build_object('requestId',rec.request_id,'bucket','psi-enterprise-equipment-originals','path',rec.object_path,'expiresAt',rec.expires_at,'state','reserved_not_received');
end $$;
create function psi_enterprise_private.equipment_upload_allowed(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from psi_enterprise_private.equipment_upload_reservations r
  where r.object_path=p_path and r.actor_id=auth.uid() and r.expires_at>statement_timestamp()
   and psi_enterprise_private.equipment_actor(r.tenant_id,r.site_id)='field')
$$;
revoke all on function psi_enterprise_private.equipment_reserve_upload(uuid,uuid,uuid,uuid,integer,text,text,integer,text),psi_enterprise_private.equipment_upload_allowed(text) from public,anon,service_role;
grant execute on function psi_enterprise_private.equipment_reserve_upload(uuid,uuid,uuid,uuid,integer,text,text,integer,text),psi_enterprise_private.equipment_upload_allowed(text) to authenticated;
create function public.psi_enterprise_equipment_reserve_upload(p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected integer,p_action text,p_media text,p_bytes integer,p_sha256 text) returns jsonb
language sql security invoker set search_path='' as $$ select psi_enterprise_private.equipment_reserve_upload(p_tenant,p_site,p_id,p_request,p_expected,p_action,p_media,p_bytes,p_sha256) $$;
revoke all on function public.psi_enterprise_equipment_reserve_upload(uuid,uuid,uuid,uuid,integer,text,text,integer,text) from public,anon,service_role;
grant execute on function public.psi_enterprise_equipment_reserve_upload(uuid,uuid,uuid,uuid,integer,text,text,integer,text) to authenticated;
-- A restrictive gate prevents unrelated existing permissive bucket policies from opening this bucket.
-- No client download, update, delete, or upsert. Verification/finalization is deliberately absent.
create policy psi_equipment_stage_insert_allow on storage.objects for insert to authenticated
with check(bucket_id='psi-enterprise-equipment-originals' and psi_enterprise_private.equipment_upload_allowed(name));
create policy psi_equipment_stage_insert_gate on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'psi-enterprise-equipment-originals' or psi_enterprise_private.equipment_upload_allowed(name));
create policy psi_equipment_stage_anon_insert_gate on storage.objects as restrictive for insert to anon
with check(bucket_id<>'psi-enterprise-equipment-originals');
create policy psi_equipment_stage_read_gate on storage.objects as restrictive for select to anon,authenticated
using(bucket_id<>'psi-enterprise-equipment-originals');
create policy psi_equipment_stage_update_gate on storage.objects as restrictive for update to anon,authenticated
using(bucket_id<>'psi-enterprise-equipment-originals') with check(bucket_id<>'psi-enterprise-equipment-originals');
create policy psi_equipment_stage_delete_gate on storage.objects as restrictive for delete to anon,authenticated
using(bucket_id<>'psi-enterprise-equipment-originals');
commit;

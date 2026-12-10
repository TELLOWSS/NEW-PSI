-- P0-3-4 candidate, after equipment_storage_staging. No live DB apply.
begin;
alter table psi_enterprise_private.equipment_check_events add column storage_path text, add column storage_bytes integer;
-- Replace the original inline-byte constraint without assuming its generated name.
do $$ declare c text; n integer; begin
 select count(*),min(conname) into n,c from pg_catalog.pg_constraint where conrelid='psi_enterprise_private.equipment_check_events'::regclass and contype='c' and pg_get_constraintdef(oid) like '%octet_length(original)%';
 if n<>1 then raise exception 'Unexpected original constraint'; end if;
 execute format('alter table psi_enterprise_private.equipment_check_events drop constraint %I',c);
end $$;
alter table psi_enterprise_private.equipment_check_events add constraint equipment_original_exactly_one check(
 (action in ('submit','resubmit') and media is not null and media in ('image/jpeg','image/png') and sha256 is not null and sha256 ~ '^[0-9a-f]{64}$' and
 ((original is not null and octet_length(original) between 8 and 2097152 and sha256=encode(pg_catalog.sha256(original),'hex') and storage_path is null and storage_bytes is null)
 or (original is null and storage_path is not null and storage_bytes is not null and storage_bytes between 2097153 and 20971520 and storage_path=tenant_id::text||'/'||site_id::text||'/'||actor_id::text||'/'||request_id::text||'/original')))
 or (action in ('return','review') and media is null and original is null and sha256 is null and storage_path is null and storage_bytes is null));
alter table psi_enterprise_private.equipment_check_events add constraint equipment_storage_path_unique unique(storage_path);
-- Service-side identity is explicit and verified by the API before the privileged call.
create function psi_enterprise_private.equipment_storage_finalize(p_actor uuid,p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected integer,p_action text,p_equipment text,p_note text,p_media text,p_bytes integer,p_sha256 text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r psi_enterprise_private.equipment_upload_reservations%rowtype; c psi_enterprise_private.equipment_checks%rowtype; ev psi_enterprise_private.equipment_check_events%rowtype;
begin
 if p_actor is null or p_tenant is null or p_site is null or p_id is null or p_request is null or p_expected is null or p_expected<0 or p_expected>=2147483647 or p_action is null or p_action not in ('submit','resubmit') or p_note is null or char_length(btrim(p_note)) not between 2 and 1500 or p_media is null or p_media not in ('image/jpeg','image/png') or p_bytes is null or p_bytes not between 2097153 and 20971520 or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or (p_action='submit' and (p_expected<>0 or p_equipment is null or char_length(btrim(p_equipment)) not between 2 and 160)) or (p_action='resubmit' and (p_expected=0 or p_equipment is not null)) then raise exception 'Invalid' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 if not exists(select 1 from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
 join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id join auth.users u on u.id=i.accepted_by
 where i.tenant_id=p_tenant and i.site_id=p_site and i.accepted_by=p_actor and i.work_role='field' and a.revoked_at is null and i.revoked_at is null and s.active and u.email_confirmed_at is not null and lower(btrim(u.email))=i.email and not exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=p_tenant and m.user_id=p_actor)) then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into r from psi_enterprise_private.equipment_upload_reservations where tenant_id=p_tenant and site_id=p_site and request_id=p_request for update;
 if not found or r.actor_id<>p_actor or r.check_id<>p_id or r.expected_revision<>p_expected or r.action<>p_action or r.media<>p_media or r.byte_count<>p_bytes or r.declared_sha256<>p_sha256 then raise exception 'Reservation mismatch' using errcode='42501'; end if;
 -- This is metadata existence, not byte verification. Only the trusted service may call this after hashing downloaded bytes.
 if not exists(select 1 from storage.objects where bucket_id='psi-enterprise-equipment-originals' and name=r.object_path) then raise exception 'Object missing' using errcode='40001'; end if;
 select * into ev from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and request_id=p_request;
 if found then
  if ev.actor_id<>p_actor or ev.check_id<>p_id or ev.action<>p_action or ev.revision<>p_expected+1 or ev.note<>btrim(p_note) or ev.storage_path is distinct from r.object_path or ev.storage_bytes is distinct from p_bytes or ev.media is distinct from p_media or ev.sha256 is distinct from p_sha256 or (p_action='submit' and not exists(select 1 from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id and equipment=btrim(p_equipment))) then raise exception 'Request conflict' using errcode='23505'; end if;
 else
  if r.expires_at<=clock_timestamp() then raise exception 'Reservation expired' using errcode='40001'; end if;
  if p_action='submit' then
   insert into psi_enterprise_private.equipment_checks(tenant_id,site_id,id,equipment,created_by,state,revision) values(p_tenant,p_site,p_id,btrim(p_equipment),p_actor,'submitted',1);
  else
   select * into c from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id for update;
   if not found or c.created_by<>p_actor then raise exception 'Forbidden' using errcode='42501'; end if;
   if c.revision<>p_expected or c.state<>'returned' then raise exception 'Revision conflict' using errcode='40001'; end if;
   update psi_enterprise_private.equipment_checks set state='submitted',revision=p_expected+1 where tenant_id=p_tenant and site_id=p_site and id=p_id;
  end if;
  insert into psi_enterprise_private.equipment_check_events(tenant_id,site_id,check_id,revision,request_id,actor_id,action,state,note,media,sha256,storage_path,storage_bytes)
  values(p_tenant,p_site,p_id,p_expected+1,p_request,p_actor,p_action,'submitted',btrim(p_note),p_media,p_sha256,r.object_path,p_bytes) returning * into ev;
 end if;
 return jsonb_build_object('id',ev.check_id,'requestId',ev.request_id,'revision',ev.revision,'state',ev.state,'receivedAt',ev.received_at,'sha256',ev.sha256);
end $$;
revoke all on function psi_enterprise_private.equipment_storage_finalize(uuid,uuid,uuid,uuid,uuid,integer,text,text,text,text,integer,text) from public,anon,authenticated,service_role;
grant usage on schema psi_enterprise_private to service_role;
grant execute on function psi_enterprise_private.equipment_storage_finalize(uuid,uuid,uuid,uuid,uuid,integer,text,text,text,text,integer,text) to service_role;
create function public.psi_enterprise_equipment_storage_finalize(p_actor uuid,p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected integer,p_action text,p_equipment text,p_note text,p_media text,p_bytes integer,p_sha256 text) returns jsonb language sql security invoker set search_path='' as $$ select psi_enterprise_private.equipment_storage_finalize(p_actor,p_tenant,p_site,p_id,p_request,p_expected,p_action,p_equipment,p_note,p_media,p_bytes,p_sha256) $$;
revoke all on function public.psi_enterprise_equipment_storage_finalize(uuid,uuid,uuid,uuid,uuid,integer,text,text,text,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_equipment_storage_finalize(uuid,uuid,uuid,uuid,uuid,integer,text,text,text,text,integer,text) to service_role;
-- Authenticated direct downloads are allowed only for finalized objects, same site field author or HQ.
create function psi_enterprise_private.equipment_committed_read_allowed(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from psi_enterprise_private.equipment_check_events e join psi_enterprise_private.equipment_checks c on c.tenant_id=e.tenant_id and c.site_id=e.site_id and c.id=e.check_id
 where e.storage_path=p_path and (psi_enterprise_private.equipment_actor(e.tenant_id,e.site_id)='hq' or (psi_enterprise_private.equipment_actor(e.tenant_id,e.site_id)='field' and c.created_by=auth.uid())))
$$;
revoke all on function psi_enterprise_private.equipment_committed_read_allowed(text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.equipment_committed_read_allowed(text) to authenticated;
drop policy psi_equipment_stage_read_gate on storage.objects;
create policy psi_equipment_committed_read_gate on storage.objects as restrictive for select to authenticated using(bucket_id<>'psi-enterprise-equipment-originals' or psi_enterprise_private.equipment_committed_read_allowed(name));
create policy psi_equipment_committed_read_allow on storage.objects for select to authenticated using(bucket_id='psi-enterprise-equipment-originals' and psi_enterprise_private.equipment_committed_read_allowed(name));
create policy psi_equipment_anon_read_gate on storage.objects as restrictive for select to anon using(bucket_id<>'psi-enterprise-equipment-originals');
-- Extend authorized original read with a descriptor, keeping small-file RPC behavior unchanged.
create function psi_enterprise_private.equipment_storage_descriptor(p_tenant uuid,p_site uuid,p_id uuid,p_revision integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor_role text:=psi_enterprise_private.equipment_actor(p_tenant,p_site); result jsonb;
begin
 if actor_role not in ('field','hq') or actor_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if not exists(select 1 from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id and (actor_role='hq' or created_by=auth.uid())) then raise exception 'Forbidden' using errcode='42501'; end if;
 select jsonb_build_object('role',actor_role,'media',media,'sha256',sha256,'bucket','psi-enterprise-equipment-originals','path',storage_path,'bytes',storage_bytes) into result from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and check_id=p_id and revision=p_revision and storage_path is not null;
 return result;
end $$;
revoke all on function psi_enterprise_private.equipment_storage_descriptor(uuid,uuid,uuid,integer) from public,anon,service_role;
grant execute on function psi_enterprise_private.equipment_storage_descriptor(uuid,uuid,uuid,integer) to authenticated;
create function public.psi_enterprise_equipment_storage_descriptor(p_tenant uuid,p_site uuid,p_id uuid,p_revision integer) returns jsonb language sql stable security invoker set search_path='' as $$ select psi_enterprise_private.equipment_storage_descriptor(p_tenant,p_site,p_id,p_revision) $$;
revoke all on function public.psi_enterprise_equipment_storage_descriptor(uuid,uuid,uuid,integer) from public,anon,service_role;
grant execute on function public.psi_enterprise_equipment_storage_descriptor(uuid,uuid,uuid,integer) to authenticated;
commit;

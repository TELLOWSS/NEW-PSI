-- P0-3 pilot only. Depends on scoped_accounts pilot. No live migration or grants seeded.
begin;
create table psi_enterprise_private.equipment_checks (
 tenant_id uuid not null, site_id uuid not null, id uuid not null,
 equipment text not null check(char_length(btrim(equipment)) between 2 and 160),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default clock_timestamp(),
 state text not null check(state in ('submitted','returned','reviewed')),
 revision integer not null check(revision>0),
 primary key(tenant_id,site_id,id),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict
);
create table psi_enterprise_private.equipment_check_events (
 tenant_id uuid not null, site_id uuid not null, check_id uuid not null, revision integer not null,
 request_id uuid not null, actor_id uuid not null references auth.users(id),
 action text not null check(action in ('submit','resubmit','return','review')),
 state text not null check(state in ('submitted','returned','reviewed')),
 note text not null check(char_length(btrim(note)) between 2 and 1500),
 media text, original bytea, sha256 text,
 received_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,site_id,check_id,revision),
 unique(tenant_id,site_id,request_id),
 foreign key(tenant_id,site_id,check_id) references psi_enterprise_private.equipment_checks(tenant_id,site_id,id) on delete restrict,
 check((action in ('submit','resubmit') and media in ('image/jpeg','image/png') and original is not null and octet_length(original) between 8 and 2097152 and sha256 is not null and sha256=encode(pg_catalog.sha256(original),'hex')) or
       (action in ('return','review') and media is null and original is null and sha256 is null))
);
alter table psi_enterprise_private.equipment_checks enable row level security;
alter table psi_enterprise_private.equipment_checks force row level security;
alter table psi_enterprise_private.equipment_check_events enable row level security;
alter table psi_enterprise_private.equipment_check_events force row level security;
revoke all on psi_enterprise_private.equipment_checks,psi_enterprise_private.equipment_check_events from public,anon,authenticated,service_role;
grant select on psi_enterprise_private.equipment_checks,psi_enterprise_private.equipment_check_events to service_role;

create function psi_enterprise_private.equipment_actor(p_tenant uuid,p_site uuid) returns text
language sql stable security definer set search_path='' as $$
 select i.work_role from psi_enterprise_private.scoped_accounts a
 join psi_enterprise_private.account_invites i on i.id=a.invite_id
 join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
 join auth.users u on u.id=i.accepted_by
 where i.tenant_id=p_tenant and i.site_id=p_site and i.accepted_by=auth.uid()
 and a.revoked_at is null and i.revoked_at is null and s.active
 and u.email_confirmed_at is not null and lower(btrim(u.email))=i.email
 and not exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=i.tenant_id and m.user_id=auth.uid())
$$;
revoke all on function psi_enterprise_private.equipment_actor(uuid,uuid) from public,anon,authenticated,service_role;

create function psi_enterprise_private.equipment_write(p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected int,p_action text,p_equipment text,p_note text,p_media text,p_base64 text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; c psi_enterprise_private.equipment_checks%rowtype; ev psi_enterprise_private.equipment_check_events%rowtype; bytes bytea; digest text; next_state text; next_revision int;
begin
 if actor is null or p_tenant is null or p_site is null or p_id is null or p_request is null or p_expected is null or p_expected<0 or p_expected>=2147483647 or p_action is null or p_action not in ('submit','resubmit','return','review') or p_note is null or char_length(btrim(p_note)) not between 2 and 1500 then raise exception 'Invalid' using errcode='22023'; end if;
 -- Serialize scope changes and evidence writes within the tenant.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 actor_role:=psi_enterprise_private.equipment_actor(p_tenant,p_site);
 if actor_role is null or (p_action in ('submit','resubmit') and actor_role<>'field') or (p_action in ('return','review') and actor_role<>'hq') then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action in ('submit','resubmit') then
  if p_media is null or p_media not in ('image/jpeg','image/png') or p_base64 is null or char_length(p_base64)>2796204 or p_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid file' using errcode='22023'; end if;
  begin bytes:=decode(p_base64,'base64'); exception when others then raise exception 'Invalid file' using errcode='22023'; end;
  if octet_length(bytes) not between 8 and 2097152 or replace(encode(bytes,'base64'),chr(10),'')<>p_base64
   or (p_media='image/jpeg' and (substring(bytes from 1 for 3)<>decode('ffd8ff','hex') or substring(bytes from octet_length(bytes)-1 for 2)<>decode('ffd9','hex')))
   or (p_media='image/png' and (octet_length(bytes)<20 or substring(bytes from 1 for 8)<>decode('89504e470d0a1a0a','hex') or substring(bytes from octet_length(bytes)-11 for 12)<>decode('0000000049454e44ae426082','hex'))) then raise exception 'Invalid file' using errcode='22023'; end if;
  digest:=encode(pg_catalog.sha256(bytes),'hex');
 elsif p_media is not null or p_base64 is not null then raise exception 'Invalid file' using errcode='22023'; end if;
 if p_action='submit' then
  if p_equipment is null or char_length(btrim(p_equipment)) not between 2 and 160 or p_expected<>0 then raise exception 'Invalid' using errcode='22023'; end if;
 elsif p_equipment is not null then raise exception 'Invalid' using errcode='22023'; end if;
 select * into ev from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and request_id=p_request;
 if found then
  if ev.actor_id<>actor or ev.check_id<>p_id or ev.action<>p_action or ev.revision<>p_expected+1 or ev.note<>btrim(p_note) or ev.media is distinct from p_media or ev.sha256 is distinct from digest or (p_action='submit' and not exists(select 1 from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id and equipment=btrim(p_equipment))) then raise exception 'Request conflict' using errcode='23505'; end if;
  return jsonb_build_object('id',ev.check_id,'requestId',ev.request_id,'revision',ev.revision,'state',ev.state,'receivedAt',ev.received_at,'sha256',ev.sha256);
 end if;
 if p_action='submit' then
  insert into psi_enterprise_private.equipment_checks(tenant_id,site_id,id,equipment,created_by,state,revision) values(p_tenant,p_site,p_id,btrim(p_equipment),actor,'submitted',1);
  next_state:='submitted'; next_revision:=1;
 else
  select * into c from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id for update;
  if not found then raise exception 'Forbidden' using errcode='42501'; end if;
  if c.revision<>p_expected then raise exception 'Revision conflict' using errcode='40001'; end if;
  if p_action='resubmit' and c.state='returned' and c.created_by=actor then next_state:='submitted';
  elsif p_action='return' and c.state='submitted' and c.created_by<>actor then next_state:='returned';
  elsif p_action='review' and c.state='submitted' and c.created_by<>actor then next_state:='reviewed';
  else raise exception 'Transition conflict' using errcode='23514'; end if;
  next_revision:=p_expected+1;
  update psi_enterprise_private.equipment_checks set state=next_state,revision=next_revision where tenant_id=p_tenant and site_id=p_site and id=p_id;
 end if;
 insert into psi_enterprise_private.equipment_check_events(tenant_id,site_id,check_id,revision,request_id,actor_id,action,state,note,media,original,sha256)
 values(p_tenant,p_site,p_id,next_revision,p_request,actor,p_action,next_state,btrim(p_note),p_media,bytes,digest) returning * into ev;
 return jsonb_build_object('id',ev.check_id,'requestId',ev.request_id,'revision',ev.revision,'state',ev.state,'receivedAt',ev.received_at,'sha256',ev.sha256);
end $$;

create function psi_enterprise_private.equipment_read(p_tenant uuid,p_site uuid,p_id uuid,p_revision int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor_role text:=psi_enterprise_private.equipment_actor(p_tenant,p_site); actor uuid:=auth.uid(); result jsonb;
begin
 if actor_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if actor_role='executive' then
  if p_id is not null or p_revision is not null then raise exception 'Forbidden' using errcode='42501'; end if;
  return jsonb_build_object('role','executive','summary',(select jsonb_build_object('submitted',count(*) filter(where state='submitted'),'returned',count(*) filter(where state='returned'),'reviewed',count(*) filter(where state='reviewed')) from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site));
 end if;
 if p_id is null then
  if p_revision is not null then raise exception 'Invalid' using errcode='22023'; end if;
  return jsonb_build_object('role',actor_role,'items',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id) from (select id,equipment,state,revision,created_at from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and (actor_role='hq' or created_by=actor) order by created_at desc,id limit 101) x),'[]'::jsonb));
 end if;
 if not exists(select 1 from psi_enterprise_private.equipment_checks where tenant_id=p_tenant and site_id=p_site and id=p_id and (actor_role='hq' or created_by=actor)) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_revision is not null then
  select jsonb_build_object('role',actor_role,'media',media,'sha256',sha256,'base64',replace(encode(original,'base64'),chr(10),'')) into result from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and check_id=p_id and revision=p_revision and original is not null;
  if result is null then raise exception 'Invalid revision' using errcode='22023'; end if;
  return result;
 end if;
 return jsonb_build_object('role',actor_role,'history',coalesce((select jsonb_agg(to_jsonb(x) order by x.revision desc) from (select revision,action,state,note,media,sha256,received_at from psi_enterprise_private.equipment_check_events where tenant_id=p_tenant and site_id=p_site and check_id=p_id order by revision desc limit 101) x),'[]'::jsonb));
end $$;
revoke all on function psi_enterprise_private.equipment_write(uuid,uuid,uuid,uuid,int,text,text,text,text,text),psi_enterprise_private.equipment_read(uuid,uuid,uuid,int) from public,anon,service_role;
grant execute on function psi_enterprise_private.equipment_write(uuid,uuid,uuid,uuid,int,text,text,text,text,text),psi_enterprise_private.equipment_read(uuid,uuid,uuid,int) to authenticated;
create function public.psi_enterprise_equipment_write(p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected int,p_action text,p_equipment text,p_note text,p_media text,p_base64 text) returns jsonb language sql security invoker set search_path='' as $$ select psi_enterprise_private.equipment_write(p_tenant,p_site,p_id,p_request,p_expected,p_action,p_equipment,p_note,p_media,p_base64) $$;
create function public.psi_enterprise_equipment_read(p_tenant uuid,p_site uuid,p_id uuid default null,p_revision int default null) returns jsonb language sql stable security invoker set search_path='' as $$ select psi_enterprise_private.equipment_read(p_tenant,p_site,p_id,p_revision) $$;
revoke all on function public.psi_enterprise_equipment_write(uuid,uuid,uuid,uuid,int,text,text,text,text,text),public.psi_enterprise_equipment_read(uuid,uuid,uuid,int) from public,anon,service_role;
grant execute on function public.psi_enterprise_equipment_write(uuid,uuid,uuid,uuid,int,text,text,text,text,text),public.psi_enterprise_equipment_read(uuid,uuid,uuid,int) to authenticated;
commit;

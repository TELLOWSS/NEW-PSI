-- PHASE 05-7B1: atomic risk-action original evidence; staging proposal.
-- Deploy together with the new API flag. Old write RPC is revoked to prevent bypass.
begin;
create table psi_enterprise_private.participation_action_originals(
 tenant_id uuid not null,release_id uuid not null,response_id uuid not null,revision int not null,
 phase text not null check(phase in ('before','after')),
 media text not null check(media in ('image/jpeg','image/png')),
 original bytea not null check(octet_length(original) between 8 and 1048576),
 sha256 text not null check(sha256=encode(pg_catalog.sha256(original),'hex')),
 primary key(tenant_id,release_id,response_id,revision,phase),
 foreign key(tenant_id,release_id,response_id,revision) references psi_enterprise_private.participation_action_events(tenant_id,release_id,response_id,revision) on delete restrict
);
alter table psi_enterprise_private.participation_action_originals enable row level security;
alter table psi_enterprise_private.participation_action_originals force row level security;
revoke all on psi_enterprise_private.participation_action_originals from public,anon,authenticated,service_role;
create function psi_enterprise_private.risk_original_bytes(p_media text,p_base64 text) returns bytea
language plpgsql immutable set search_path='' as $fn$
declare b bytea;
begin
 if p_media is null or p_media not in ('image/jpeg','image/png') or p_base64 is null or length(p_base64)>1398104 or p_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid original' using errcode='22023';end if;
 b:=decode(p_base64,'base64');
 if octet_length(b) not between 8 and 1048576 or replace(encode(b,'base64'),chr(10),'')<>p_base64 then raise exception 'Invalid original' using errcode='22023';end if;
 if p_media='image/png' and (substring(b from 1 for 8)<>decode('89504e470d0a1a0a','hex') or substring(b from octet_length(b)-11 for 12)<>decode('0000000049454e44ae426082','hex')) then raise exception 'Invalid PNG' using errcode='22023';end if;
 if p_media='image/jpeg' and (substring(b from 1 for 3)<>decode('ffd8ff','hex') or substring(b from octet_length(b)-1 for 2)<>decode('ffd9','hex')) then raise exception 'Invalid JPEG' using errcode='22023';end if;
 return b;
end $fn$;
revoke all on function psi_enterprise_private.risk_original_bytes(text,text) from public,anon,authenticated,service_role;
create function psi_enterprise_private.risk_evidence_write(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid,p_request uuid,p_expected int,p_action text,p_note text,p_before_media text default null,p_before_base64 text default null,p_after_media text default null,p_after_base64 text default null,p_before_hash text default null,p_after_hash text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); role text; b bytea; a bytea; bh text; ah text; ack jsonb; prior psi_enterprise_private.participation_action_events%rowtype; existing bool; pair_count int;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null or p_response is null or p_request is null or p_expected is null or p_expected<0 or p_expected>=1000000 or p_action is null or p_action not in ('report','confirm','return','reopen') then raise exception 'Invalid' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 role:=psi_enterprise_private.equipment_actor(p_tenant,p_site);
 if role is null or (p_action='report' and role<>'field') or (p_action<>'report' and role<>'hq') or not exists(select 1 from psi_enterprise_private.participation_releases x join psi_enterprise_private.participation_responses e on e.tenant_id=x.tenant_id and e.release_id=x.release_id where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and e.request_id=p_response) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_action='report' then
  if p_before_hash is not null or p_after_hash is not null then raise exception 'Invalid' using errcode='22023';end if;
  b:=psi_enterprise_private.risk_original_bytes(p_before_media,p_before_base64);a:=psi_enterprise_private.risk_original_bytes(p_after_media,p_after_base64);
  bh:=encode(pg_catalog.sha256(b),'hex');ah:=encode(pg_catalog.sha256(a),'hex');
  if bh=ah then raise exception 'Distinct originals required' using errcode='22023';end if;
 elsif p_before_media is not null or p_before_base64 is not null or p_after_media is not null or p_after_base64 is not null then raise exception 'Invalid' using errcode='22023';
 end if;
 select exists(select 1 from psi_enterprise_private.participation_action_events where tenant_id=p_tenant and release_id=p_release and request_id=p_request) into existing;
 if p_action='confirm' then
  select * into prior from psi_enterprise_private.participation_action_events where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_expected and action='report';
  if not found then raise exception 'Report not found' using errcode='40001';end if;
  select count(*) into pair_count from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_expected;
  select sha256 into bh from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_expected and phase='before';
  select sha256 into ah from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_expected and phase='after';
  if pair_count not in (0,2) or p_before_hash is distinct from bh or p_after_hash is distinct from ah then raise exception 'Original pair not acknowledged' using errcode='40001';end if;
 elsif p_action<>'report' and (p_before_hash is not null or p_after_hash is not null) then raise exception 'Invalid' using errcode='22023';end if;
 ack:=psi_enterprise_private.participation_action_write(p_tenant,p_site,p_release,p_response,p_request,p_expected,p_action,p_note);
 if p_action='report' then
  if existing then
   if not exists(select 1 from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_expected+1 and phase='before' and media=p_before_media and original=b and sha256=bh) or not exists(select 1 from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_expected+1 and phase='after' and media=p_after_media and original=a and sha256=ah) then raise exception 'Original conflict' using errcode='23505';end if;
  else
   insert into psi_enterprise_private.participation_action_originals values(p_tenant,p_release,p_response,p_expected+1,'before',p_before_media,b,bh),(p_tenant,p_release,p_response,p_expected+1,'after',p_after_media,a,ah);
  end if;
 end if;
 return ack||jsonb_build_object('beforeHash',bh,'afterHash',ah);
end $fn$;
create function psi_enterprise_private.risk_evidence_read(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid,p_revision int default null,p_phase text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare role text:=psi_enterprise_private.equipment_actor(p_tenant,p_site); e psi_enterprise_private.participation_action_originals%rowtype;
begin
 if auth.uid() is null or role is null or role not in ('field','hq') or not exists(select 1 from psi_enterprise_private.participation_releases x join psi_enterprise_private.participation_responses r on r.tenant_id=x.tenant_id and r.release_id=x.release_id where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and r.request_id=p_response) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_revision is null and p_phase is null then
  return jsonb_build_object('role',role,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.revision,x.phase) from (select revision,phase,media,sha256,octet_length(original) bytes from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response order by revision desc,phase limit 201)x),'[]'::jsonb));
 end if;
 if p_revision is null or p_revision<1 or p_phase is null or p_phase not in ('before','after') then raise exception 'Invalid' using errcode='22023';end if;
 select * into e from psi_enterprise_private.participation_action_originals where tenant_id=p_tenant and release_id=p_release and response_id=p_response and revision=p_revision and phase=p_phase;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 return jsonb_build_object('role',role,'revision',e.revision,'phase',e.phase,'media',e.media,'sha256',e.sha256,'bytes',octet_length(e.original),'base64',replace(encode(e.original,'base64'),chr(10),''));
end $fn$;
revoke all on function psi_enterprise_private.risk_evidence_write(uuid,uuid,uuid,uuid,uuid,int,text,text,text,text,text,text,text,text),psi_enterprise_private.risk_evidence_read(uuid,uuid,uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.risk_evidence_write(uuid,uuid,uuid,uuid,uuid,int,text,text,text,text,text,text,text,text),psi_enterprise_private.risk_evidence_read(uuid,uuid,uuid,uuid,int,text) to authenticated;
create function public.psi_enterprise_risk_evidence_write(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid,p_request uuid,p_expected int,p_action text,p_note text,p_before_media text default null,p_before_base64 text default null,p_after_media text default null,p_after_base64 text default null,p_before_hash text default null,p_after_hash text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.risk_evidence_write(p_tenant,p_site,p_release,p_response,p_request,p_expected,p_action,p_note,p_before_media,p_before_base64,p_after_media,p_after_base64,p_before_hash,p_after_hash) $fn$;
create function public.psi_enterprise_risk_evidence_read(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid,p_revision int default null,p_phase text default null) returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.risk_evidence_read(p_tenant,p_site,p_release,p_response,p_revision,p_phase) $fn$;
revoke all on function public.psi_enterprise_risk_evidence_write(uuid,uuid,uuid,uuid,uuid,int,text,text,text,text,text,text,text,text),public.psi_enterprise_risk_evidence_read(uuid,uuid,uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_risk_evidence_write(uuid,uuid,uuid,uuid,uuid,int,text,text,text,text,text,text,text,text),public.psi_enterprise_risk_evidence_read(uuid,uuid,uuid,uuid,int,text) to authenticated;
-- No direct legacy text-only report after this proposal is installed.
revoke execute on function public.psi_enterprise_participation_action_write(uuid,uuid,uuid,uuid,uuid,int,text,text),psi_enterprise_private.participation_action_write(uuid,uuid,uuid,uuid,uuid,int,text,text) from public,anon,authenticated,service_role;
commit;

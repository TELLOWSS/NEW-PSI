-- PHASE 05-6: follow-up of submitted worker risks. Apply only after participation pilot in staging.
-- No change to the worker's original answer; no automatic legal clearance or work authorization.
begin;
create table psi_enterprise_private.participation_action_events(
 tenant_id uuid not null,release_id uuid not null,response_id uuid not null,
 revision int not null check(revision between 1 and 1000000),
 request_id uuid not null,actor_id uuid not null references auth.users(id),
 action text not null check(action in ('report','confirm','return','reopen')),
 state text not null check(state in ('reported','confirmed','returned')),
 note text not null check(char_length(btrim(note)) between 10 and 2000),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,response_id,revision),unique(tenant_id,release_id,request_id),
 foreign key(tenant_id,release_id,response_id) references psi_enterprise_private.participation_responses(tenant_id,release_id,request_id) on delete restrict,
 check((action='report' and state='reported') or (action='confirm' and state='confirmed') or (action in ('return','reopen') and state='returned'))
);
alter table psi_enterprise_private.participation_action_events enable row level security;
alter table psi_enterprise_private.participation_action_events force row level security;
revoke all on psi_enterprise_private.participation_action_events from public,anon,authenticated,service_role;
create function psi_enterprise_private.participation_action_read(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare role text:=psi_enterprise_private.equipment_actor(p_tenant,p_site); items jsonb;
begin
 if auth.uid() is null or role is null or role not in ('field','hq') or not exists(select 1 from psi_enterprise_private.participation_releases where tenant_id=p_tenant and site_id=p_site and release_id=p_release) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_response is not null then
  if not exists(select 1 from psi_enterprise_private.participation_responses where tenant_id=p_tenant and release_id=p_release and request_id=p_response) then raise exception 'Forbidden' using errcode='42501';end if;
  return jsonb_build_object('role',role,'history',coalesce((select jsonb_agg(to_jsonb(e) order by e.revision) from (select revision,action,state,note,occurred_at from psi_enterprise_private.participation_action_events where tenant_id=p_tenant and release_id=p_release and response_id=p_response order by revision desc limit 101)e),'[]'::jsonb));
 end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by case x.grade when 'high' then 0 when 'medium' then 1 else 2 end,case x.state when 'confirmed' then 1 else 0 end,x.received_at,x.response_id),'[]'::jsonb) into items from (
 select e.request_id response_id,e.task,e.hazard,e.grade,e.measure,e.commitment,e.received_at,coalesce(a.state,'pending') state,coalesce(a.revision,0) revision
 from psi_enterprise_private.participation_responses e
 left join lateral (select state,revision from psi_enterprise_private.participation_action_events where tenant_id=e.tenant_id and release_id=e.release_id and response_id=e.request_id order by revision desc limit 1)a on true
 where e.tenant_id=p_tenant and e.release_id=p_release
 )x;
 return jsonb_build_object('role',role,'rows',items);
end $fn$;
create function psi_enterprise_private.participation_action_write(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid,p_request uuid,p_expected int,p_action text,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); role text; prev psi_enterprise_private.participation_action_events%rowtype; existing psi_enterprise_private.participation_action_events%rowtype; next_state text;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null or p_response is null or p_request is null or p_expected is null or p_expected<0 or p_expected>=1000000 or p_action is null or p_action not in ('report','confirm','return','reopen') or p_note is null or char_length(btrim(p_note)) not between 10 and 2000 then raise exception 'Invalid' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 role:=psi_enterprise_private.equipment_actor(p_tenant,p_site);
 if role is null or (p_action='report' and role<>'field') or (p_action<>'report' and role<>'hq') or not exists(select 1 from psi_enterprise_private.participation_releases b join psi_enterprise_private.participation_responses e on e.tenant_id=b.tenant_id and e.release_id=b.release_id where b.tenant_id=p_tenant and b.site_id=p_site and b.release_id=p_release and e.request_id=p_response) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into existing from psi_enterprise_private.participation_action_events where tenant_id=p_tenant and release_id=p_release and request_id=p_request;
 if found then
  if existing.actor_id<>actor or existing.response_id<>p_response or existing.revision<>p_expected+1 or existing.action<>p_action or existing.note<>btrim(p_note) then raise exception 'Conflict' using errcode='23505';end if;
  return jsonb_build_object('responseId',p_response,'requestId',p_request,'revision',existing.revision,'state',existing.state,'receivedAt',existing.occurred_at);
 end if;
 select * into prev from psi_enterprise_private.participation_action_events where tenant_id=p_tenant and release_id=p_release and response_id=p_response order by revision desc limit 1;
 if coalesce(prev.revision,0)<>p_expected then raise exception 'Revision conflict' using errcode='40001';end if;
 if (p_action='report' and coalesce(prev.state,'pending') not in ('pending','returned')) or (p_action in ('confirm','return') and prev.state is distinct from 'reported') or (p_action='reopen' and prev.state is distinct from 'confirmed') then raise exception 'Invalid transition' using errcode='40001';end if;
 if p_action in ('confirm','return') and prev.actor_id=actor then raise exception 'Independent review required' using errcode='42501';end if;
 next_state:=case p_action when 'report' then 'reported' when 'confirm' then 'confirmed' else 'returned' end;
 insert into psi_enterprise_private.participation_action_events(tenant_id,release_id,response_id,revision,request_id,actor_id,action,state,note) values(p_tenant,p_release,p_response,p_expected+1,p_request,actor,p_action,next_state,btrim(p_note)) returning * into existing;
 return jsonb_build_object('responseId',p_response,'requestId',p_request,'revision',existing.revision,'state',existing.state,'receivedAt',existing.occurred_at);
end $fn$;
create function psi_enterprise_private.participation_action_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 then raise exception 'Overview paused' using errcode='55000';end if;
 with eligible as materialized (
 select distinct i.tenant_id,i.site_id,i.work_role,t.name tenant_name,s.name site_name
 from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
 join public.psi_tenants t on t.id=i.tenant_id join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
 where i.accepted_by=actor and i.work_role in ('hq','executive') and psi_enterprise_private.equipment_actor(i.tenant_id,i.site_id)=i.work_role
 ), visible as materialized (select * from eligible v where not psi_creator_private.command_target_blocked(actor,v.tenant_id,v.site_id)),
 counts as (
 select v.tenant_id,v.site_id,v.work_role,v.tenant_name,v.site_name,
 count(e.request_id) response_count,count(e.request_id) filter(where e.grade='high') high_count,
 count(e.request_id) filter(where coalesce(a.state,'pending')='pending') pending_count,
 count(e.request_id) filter(where a.state='reported') reported_count,
 count(e.request_id) filter(where a.state='returned') returned_count,
 count(e.request_id) filter(where a.state='confirmed') confirmed_count,
 count(e.request_id) filter(where e.grade='high' and coalesce(a.state,'pending')<>'confirmed') high_unconfirmed
 from visible v left join psi_enterprise_private.participation_releases b on b.tenant_id=v.tenant_id and b.site_id=v.site_id
 left join psi_enterprise_private.participation_responses e on e.tenant_id=b.tenant_id and e.release_id=b.release_id
 left join lateral(select state from psi_enterprise_private.participation_action_events where tenant_id=e.tenant_id and release_id=e.release_id and response_id=e.request_id order by revision desc limit 1)a on true
 group by v.tenant_id,v.site_id,v.work_role,v.tenant_name,v.site_name)
 select jsonb_build_object('asOf',statement_timestamp(),'restrictedSites',(select count(*) from eligible)-(select count(*) from visible),'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from counts order by tenant_id,site_id limit 201)x),'[]'::jsonb)) into result;
 return result;
end $fn$;
revoke all on function psi_enterprise_private.participation_action_read(uuid,uuid,uuid,uuid),psi_enterprise_private.participation_action_write(uuid,uuid,uuid,uuid,uuid,int,text,text),psi_enterprise_private.participation_action_overview() from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.participation_action_read(uuid,uuid,uuid,uuid),psi_enterprise_private.participation_action_write(uuid,uuid,uuid,uuid,uuid,int,text,text),psi_enterprise_private.participation_action_overview() to authenticated;
create function public.psi_enterprise_participation_action_read(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid default null) returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.participation_action_read(p_tenant,p_site,p_release,p_response) $fn$;
create function public.psi_enterprise_participation_action_write(p_tenant uuid,p_site uuid,p_release uuid,p_response uuid,p_request uuid,p_expected int,p_action text,p_note text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.participation_action_write(p_tenant,p_site,p_release,p_response,p_request,p_expected,p_action,p_note) $fn$;
create function public.psi_enterprise_participation_action_overview() returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.participation_action_overview() $fn$;
revoke all on function public.psi_enterprise_participation_action_read(uuid,uuid,uuid,uuid),public.psi_enterprise_participation_action_write(uuid,uuid,uuid,uuid,uuid,int,text,text),public.psi_enterprise_participation_action_overview() from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_participation_action_read(uuid,uuid,uuid,uuid),public.psi_enterprise_participation_action_write(uuid,uuid,uuid,uuid,uuid,int,text,text),public.psi_enterprise_participation_action_overview() to authenticated;
commit;

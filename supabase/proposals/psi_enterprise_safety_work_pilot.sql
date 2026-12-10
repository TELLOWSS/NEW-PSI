-- PHASE 05-4: scoped safety activity records. Candidate only; apply after creator command gate.
-- No legacy import, attendance certification, signatures, or automatic statutory compliance claims.
begin;
create table psi_enterprise_private.safety_work_records(
 tenant_id uuid not null,site_id uuid not null,id uuid not null,
 category text not null check(category in ('risk','tbm','education')),
 work_date date not null check(work_date between date '2000-01-01' and date '2100-12-31'),
 title text not null check(char_length(btrim(title)) between 2 and 160),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default clock_timestamp(),
 state text not null check(state in ('submitted','returned','reviewed')),
 revision int not null check(revision>0),
 primary key(tenant_id,site_id,id),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict
);
create table psi_enterprise_private.safety_work_events(
 tenant_id uuid not null,site_id uuid not null,record_id uuid not null,revision int not null check(revision>0),
 request_id uuid not null,actor_id uuid not null references auth.users(id),
 action text not null check(action in ('submit','resubmit','return','review')),
 state text not null check(state in ('submitted','returned','reviewed')),
 note text not null check(char_length(btrim(note)) between 2 and 4000),
 received_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,site_id,record_id,revision),unique(tenant_id,site_id,request_id),
 foreign key(tenant_id,site_id,record_id) references psi_enterprise_private.safety_work_records(tenant_id,site_id,id) on delete restrict,
 check((action in ('submit','resubmit') and state='submitted') or (action='return' and state='returned') or (action='review' and state='reviewed'))
);
alter table psi_enterprise_private.safety_work_records enable row level security;
alter table psi_enterprise_private.safety_work_records force row level security;
alter table psi_enterprise_private.safety_work_events enable row level security;
alter table psi_enterprise_private.safety_work_events force row level security;
revoke all on psi_enterprise_private.safety_work_records,psi_enterprise_private.safety_work_events from public,anon,authenticated,service_role;
create index safety_work_site_date on psi_enterprise_private.safety_work_records(tenant_id,site_id,work_date desc,id);
create function psi_enterprise_private.safety_work_write(p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected int,p_action text,p_category text,p_date date,p_title text,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); role text; r psi_enterprise_private.safety_work_records%rowtype; e psi_enterprise_private.safety_work_events%rowtype; next_state text;
begin
 if actor is null or p_tenant is null or p_site is null or p_id is null or p_request is null or p_expected is null or p_expected<0 or p_expected>=2147483647 or p_action is null or p_action not in ('submit','resubmit','return','review') or p_note is null or char_length(btrim(p_note)) not between 2 and 4000 then raise exception 'Invalid' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 role:=psi_enterprise_private.equipment_actor(p_tenant,p_site);
 if role is null or (p_action in ('submit','resubmit') and role<>'field') or (p_action in ('return','review') and role<>'hq') then raise exception 'Forbidden' using errcode='42501';end if;
 if p_action='submit' then
  if p_expected<>0 or p_category is null or p_category not in ('risk','tbm','education') or p_date is null or p_date not between date '2000-01-01' and date '2100-12-31' or p_title is null or char_length(btrim(p_title)) not between 2 and 160 then raise exception 'Invalid' using errcode='22023';end if;
 elsif p_category is not null or p_date is not null or p_title is not null then raise exception 'Invalid' using errcode='22023';end if;
 select * into e from psi_enterprise_private.safety_work_events where tenant_id=p_tenant and site_id=p_site and request_id=p_request;
 if found then
  if e.actor_id<>actor or e.record_id<>p_id or e.action<>p_action or e.revision<>p_expected+1 or e.note<>btrim(p_note) or (p_action='submit' and not exists(select 1 from psi_enterprise_private.safety_work_records where tenant_id=p_tenant and site_id=p_site and id=p_id and category=p_category and work_date=p_date and title=btrim(p_title))) then raise exception 'Conflict' using errcode='23505';end if;
  return jsonb_build_object('id',e.record_id,'requestId',e.request_id,'revision',e.revision,'state',e.state,'receivedAt',e.received_at);
 end if;
 next_state:=case p_action when 'return' then 'returned' when 'review' then 'reviewed' else 'submitted' end;
 if p_action='submit' then
  insert into psi_enterprise_private.safety_work_records(tenant_id,site_id,id,category,work_date,title,created_by,state,revision) values(p_tenant,p_site,p_id,p_category,p_date,btrim(p_title),actor,next_state,1);
 else
  select * into r from psi_enterprise_private.safety_work_records where tenant_id=p_tenant and site_id=p_site and id=p_id for update;
  if not found or (role='field' and r.created_by<>actor) or (role='hq' and r.created_by=actor) then raise exception 'Forbidden' using errcode='42501';end if;
  if r.revision<>p_expected or (p_action='resubmit' and r.state<>'returned') or (p_action in ('return','review') and r.state<>'submitted') then raise exception 'Conflict' using errcode='40001';end if;
  update psi_enterprise_private.safety_work_records set state=next_state,revision=p_expected+1 where tenant_id=p_tenant and site_id=p_site and id=p_id;
 end if;
 insert into psi_enterprise_private.safety_work_events(tenant_id,site_id,record_id,revision,request_id,actor_id,action,state,note) values(p_tenant,p_site,p_id,p_expected+1,p_request,actor,p_action,next_state,btrim(p_note)) returning * into e;
 return jsonb_build_object('id',e.record_id,'requestId',e.request_id,'revision',e.revision,'state',e.state,'receivedAt',e.received_at);
end $fn$;
create function psi_enterprise_private.safety_work_read(p_tenant uuid,p_site uuid,p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare role text:=psi_enterprise_private.equipment_actor(p_tenant,p_site); actor uuid:=auth.uid();
begin
 if actor is null or role is null or role not in ('field','hq') then raise exception 'Forbidden' using errcode='42501';end if;
 if p_id is not null then
  if not exists(select 1 from psi_enterprise_private.safety_work_records where tenant_id=p_tenant and site_id=p_site and id=p_id and (role='hq' or created_by=actor)) then raise exception 'Forbidden' using errcode='42501';end if;
  return jsonb_build_object('role',role,'history',coalesce((select jsonb_agg(to_jsonb(x) order by x.revision) from (select revision,action,state,note,received_at from psi_enterprise_private.safety_work_events where tenant_id=p_tenant and site_id=p_site and record_id=p_id order by revision desc limit 101)x),'[]'::jsonb));
 end if;
 return jsonb_build_object('role',role,'records',coalesce((select jsonb_agg(to_jsonb(x) order by x.work_date desc,x.created_at desc,x.id) from (select id,category,work_date,title,state,revision,created_at from psi_enterprise_private.safety_work_records where tenant_id=p_tenant and site_id=p_site and (role='hq' or created_by=actor) order by work_date desc,created_at desc,id limit 101)x),'[]'::jsonb));
end $fn$;
create function psi_enterprise_private.safety_work_overview() returns jsonb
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
 ), visible as materialized (
  select * from eligible e where not psi_creator_private.command_target_blocked(actor,e.tenant_id,e.site_id)
 ), counts as (
  select v.tenant_id,v.site_id,v.work_role,v.tenant_name,v.site_name,k.category,
   count(r.id) filter(where r.state='submitted') submitted,count(r.id) filter(where r.state='returned') returned,count(r.id) filter(where r.state='reviewed') reviewed
  from visible v cross join (values('risk'),('tbm'),('education')) k(category)
  left join psi_enterprise_private.safety_work_records r on r.tenant_id=v.tenant_id and r.site_id=v.site_id and r.category=k.category
  group by v.tenant_id,v.site_id,v.work_role,v.tenant_name,v.site_name,k.category
 )
 select jsonb_build_object('asOf',statement_timestamp(),'restrictedSites',(select count(*) from eligible)-(select count(*) from visible),'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from counts order by tenant_id,site_id,category limit 601)x),'[]'::jsonb)) into result;
 return result;
end $fn$;
revoke all on function psi_enterprise_private.safety_work_write(uuid,uuid,uuid,uuid,int,text,text,date,text,text),psi_enterprise_private.safety_work_read(uuid,uuid,uuid),psi_enterprise_private.safety_work_overview() from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.safety_work_write(uuid,uuid,uuid,uuid,int,text,text,date,text,text),psi_enterprise_private.safety_work_read(uuid,uuid,uuid),psi_enterprise_private.safety_work_overview() to authenticated;
create function public.psi_enterprise_safety_work_write(p_tenant uuid,p_site uuid,p_id uuid,p_request uuid,p_expected int,p_action text,p_category text,p_date date,p_title text,p_note text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_work_write(p_tenant,p_site,p_id,p_request,p_expected,p_action,p_category,p_date,p_title,p_note) $fn$;
create function public.psi_enterprise_safety_work_read(p_tenant uuid,p_site uuid,p_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_work_read(p_tenant,p_site,p_id) $fn$;
create function public.psi_enterprise_safety_work_overview() returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_work_overview() $fn$;
revoke all on function public.psi_enterprise_safety_work_write(uuid,uuid,uuid,uuid,int,text,text,date,text,text),public.psi_enterprise_safety_work_read(uuid,uuid,uuid),public.psi_enterprise_safety_work_overview() from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_safety_work_write(uuid,uuid,uuid,uuid,int,text,text,date,text,text),public.psi_enterprise_safety_work_read(uuid,uuid,uuid),public.psi_enterprise_safety_work_overview() to authenticated;
commit;

-- Install after role_handoff_recheck_return.sql in an approved tenant environment.
-- No membership grants, file duplication or legacy data import.
begin;
set local lock_timeout='3s';
create schema psi_replies;
revoke all on schema psi_replies from public,anon,authenticated,service_role;
grant usage on schema psi_replies to authenticated;

create table psi_replies.campaigns(
 tenant_id uuid not null, id uuid not null, origin uuid not null, source_id uuid not null,
 source_revision int not null, prompt text not null check(char_length(btrim(prompt)) between 2 and 150),
 due_on date not null, author uuid not null references auth.users(id),
 issued_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id), unique(tenant_id,origin,source_id),
 foreign key(tenant_id,origin,source_id,source_revision)
 references public.psi_role_handoff_events(tenant_id,site_id,case_id,revision)
);
create table psi_replies.targets(
 tenant_id uuid not null, campaign uuid not null, site_id uuid not null,
 id uuid not null default gen_random_uuid(), version int not null default 0,
 disposition text not null default 'pending' check(disposition in ('pending','requested','excluded')),
 primary key(tenant_id,campaign,site_id),unique(tenant_id,site_id,id),
 foreign key(tenant_id,campaign) references psi_replies.campaigns,
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id)
);
create table psi_replies.events(
 tenant_id uuid not null,site_id uuid not null,id uuid not null,version int not null,
 action text not null,actor uuid not null references auth.users(id),note text not null,
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,site_id,id,version),
 foreign key(tenant_id,site_id,id) references psi_replies.targets(tenant_id,site_id,id)
);
alter table psi_replies.campaigns enable row level security;
alter table psi_replies.targets enable row level security;
alter table psi_replies.events enable row level security;
revoke all on all tables in schema psi_replies from public,anon,authenticated,service_role;

-- Serialize the first field upload against a request to exclude that target,
-- including writes through the original evidence inbox.
create function psi_replies.check_target() returns trigger
language plpgsql security definer set search_path='' as $$
declare target psi_replies.targets%rowtype; source psi_replies.campaigns%rowtype;
begin
 select * into target from psi_replies.targets where
 (tenant_id,site_id,id)=(new.tenant_id,new.site_id,new.id) for update;
 if found then
  select * into source from psi_replies.campaigns where tenant_id=new.tenant_id and id=target.campaign;
  if auth.uid() is null or auth.uid()=source.author or target.disposition<>'pending'
    or new.due_on<>source.due_on or new.title<>source.prompt or new.category<>'action'
    or public.psi_role_handoff_actor(new.tenant_id,new.site_id) is distinct from 'field'
    then raise exception 'Invalid target' using errcode='23514'; end if;
 end if;
 return new;
end $$;
revoke all on function psi_replies.check_target() from public,anon,authenticated,service_role;
create trigger psi_check_reply before insert on public.psi_role_handoff_cases
for each row execute function psi_replies.check_target();

-- Never return source notes or identity to another site. Executives see only
-- explicitly reported snapshots, with no case key or original, and no live status.
create function psi_replies.run(p_tenant uuid,p_action text,p_id uuid,p_site uuid,
 p_source uuid,p_expected integer,p_note text,p_due date,p_sites uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor_role text;
 task psi_replies.targets%rowtype;
 c psi_replies.campaigns%rowtype;
 h public.psi_role_handoff_cases%rowtype;
 target uuid;
 new_value text;
 result jsonb;
begin
 if auth.uid() is null or p_tenant is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action='list' then
  with assigned as materialized (
    select x.site_id,public.psi_role_handoff_actor(p_tenant,x.site_id) as kind
    from public.psi_role_handoff_assignments x where x.tenant_id=p_tenant and x.user_id=auth.uid() and x.active
  ), visible as (
    select g.id as campaign,g.issued_at,g.due_on,s.name,a.kind as role,t.site_id,
      case when a.kind='hq' and public.psi_role_handoff_actor(p_tenant,g.origin)='hq' then g.origin end as origin,
      case when a.kind='hq' and public.psi_role_handoff_actor(p_tenant,g.origin)='hq' then g.source_id end as source_id,
      case when a.kind<>'executive' then g.prompt end as prompt,
      case when a.kind<>'executive' then t.id end as id,
      case when a.kind<>'executive' then t.version end as version,
      case when a.kind='executive' then r.revision else coalesce(k.revision,0) end as revision,
      case when a.kind='executive' then r.state else coalesce(k.state,t.disposition) end as state,
      case when a.kind<>'executive' then k.priority end as priority,
      r.reported_at,
      case when a.kind<>'executive' then (
        select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'note',e.note,'at',e.recorded_at) order by e.version desc),'[]')
        from psi_replies.events e where (e.tenant_id,e.site_id,e.id)=(t.tenant_id,t.site_id,t.id)
      ) end as events
    from psi_replies.targets t join assigned a on a.site_id=t.site_id and a.kind is not null
    join psi_replies.campaigns g on (g.tenant_id,g.id)=(t.tenant_id,t.campaign)
    join public.psi_tenant_sites s on s.tenant_id=t.tenant_id and s.id=t.site_id
    left join public.psi_role_handoff_cases k on (k.tenant_id,k.site_id,k.id)=(t.tenant_id,t.site_id,t.id)
    left join lateral (select state,revision,reported_at from public.psi_role_handoff_reports rp
      where (rp.tenant_id,rp.site_id,rp.case_id)=(t.tenant_id,t.site_id,t.id) order by revision desc limit 1) r on true
    where t.tenant_id=p_tenant and (a.kind<>'executive' or r.revision is not null)
    order by g.issued_at desc,g.id,s.name,s.id limit 501
  ) select jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(v))),'[]'),'at',clock_timestamp()) into result from visible v;
  return result;
 end if;

 actor_role:=public.psi_role_handoff_actor(p_tenant,p_site);
 if actor_role is null or actor_role='executive' then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_id is null or p_expected is null or p_expected<0 or p_note is null or char_length(btrim(p_note)) not between 2 and 150
 then raise exception 'Invalid input' using errcode='22023'; end if;
 if p_action='issue' then
  if actor_role<>'hq' then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_sites is null or cardinality(p_sites) not between 1 and 48 or p_site=any(p_sites)
     or (select count(distinct i) from unnest(p_sites) i)<>cardinality(p_sites)
     or p_due is null or p_due<(now() at time zone 'Asia/Seoul')::date or p_due>date '2100-12-31'
    then raise exception 'Invalid scope' using errcode='22023'; end if;
  select * into h from public.psi_role_handoff_cases
    where (tenant_id,site_id,id)=(p_tenant,p_site,p_source) for update;
  if not found or h.revision<>p_expected or h.state not in ('confirmed','rechecked','recheck_pending')
    or h.created_by=auth.uid() then raise exception 'Review required' using errcode='23514'; end if;
  foreach target in array p_sites loop
   if public.psi_role_handoff_actor(p_tenant,target) is distinct from 'hq'
     then raise exception 'Forbidden' using errcode='42501'; end if;
  end loop;
  insert into psi_replies.campaigns(tenant_id,id,origin,source_id,source_revision,prompt,due_on,author)
   values(p_tenant,p_id,p_site,p_source,p_expected,btrim(p_note),p_due,auth.uid()) on conflict do nothing returning * into c;
  if not found then
   if not exists(select 1 from psi_replies.campaigns g where g.tenant_id=p_tenant and g.id=p_id
     and g.author=auth.uid() and g.origin=p_site and g.source_id=p_source and g.source_revision=p_expected
     and g.prompt=btrim(p_note) and g.due_on=p_due and
     (select array_agg(x.site_id order by x.site_id) from psi_replies.targets x where x.tenant_id=p_tenant and x.campaign=g.id)
     =array(select i from unnest(p_sites) i order by i))
     then raise exception 'Duplicate' using errcode='23505'; end if;
  else
   insert into psi_replies.targets(tenant_id,campaign,site_id) select p_tenant,p_id,i from unnest(p_sites) i;
  end if;
  return jsonb_build_object('id',p_id);
 end if;
 select * into task from psi_replies.targets where (tenant_id,site_id,id)=(p_tenant,p_site,p_id) for update;
 if not found or task.version<>p_expected or task.disposition='excluded'
    or exists(select 1 from public.psi_role_handoff_cases k where (k.tenant_id,k.site_id,k.id)=(p_tenant,p_site,p_id))
    then raise exception 'Stale task' using errcode='40001'; end if;
 new_value:=case
   when p_action='remind' and actor_role='hq' and task.disposition='pending' then 'pending'
   when p_action='request_exclusion' and actor_role='field' and task.disposition='pending' then 'requested'
   when p_action in ('exclude','reinstate') and actor_role='hq' and task.disposition='requested'
     and not exists(select 1 from psi_replies.events e where (e.tenant_id,e.site_id,e.id,e.version)=(p_tenant,p_site,p_id,p_expected) and e.actor=auth.uid())
    then case when p_action='exclude' then 'excluded' else 'pending' end
   end;
 if new_value is null then raise exception 'Invalid transition' using errcode='23514'; end if;
 update psi_replies.targets set disposition=new_value,version=version+1 where (tenant_id,site_id,id)=(p_tenant,p_site,p_id);
 insert into psi_replies.events(tenant_id,site_id,id,version,action,actor,note)
   values(p_tenant,p_site,p_id,p_expected+1,p_action,auth.uid(),btrim(p_note));
 return jsonb_build_object('id',p_id);
end $$;
revoke all on function psi_replies.run(uuid,text,uuid,uuid,uuid,int,text,date,uuid[]) from public,anon,authenticated,service_role;
grant execute on function psi_replies.run(uuid,text,uuid,uuid,uuid,int,text,date,uuid[]) to authenticated;

create function public.psi_site_replies(p_tenant uuid,p_action text,p_id uuid default null,p_site uuid default null,
 p_source uuid default null,p_expected integer default null,p_note text default null,p_due date default null,p_sites uuid[] default null)
returns jsonb language sql security invoker set search_path='' as $$
 select psi_replies.run(p_tenant,p_action,p_id,p_site,p_source,p_expected,p_note,p_due,p_sites)
$$;
revoke all on function public.psi_site_replies(uuid,text,uuid,uuid,uuid,int,text,date,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.psi_site_replies(uuid,text,uuid,uuid,uuid,int,text,date,uuid[]) to authenticated;
commit;

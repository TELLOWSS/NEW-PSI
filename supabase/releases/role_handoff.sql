-- Additive release. Requires tenant identity and role-handoff site identity.
-- No existing role is implicitly granted access. No legacy originals are migrated.
begin;
create table public.psi_role_handoff_assignments (
 tenant_id uuid not null, site_id uuid not null, user_id uuid not null,
 work_role text not null check(work_role in ('field','hq','executive')),
 active boolean not null default true,
 primary key(tenant_id,site_id,user_id),
 foreign key(tenant_id,site_id,user_id)
   references public.psi_tenant_site_memberships(tenant_id,site_id,user_id) on delete restrict
);
create table public.psi_role_handoff_cases (
 tenant_id uuid not null, site_id uuid not null, id uuid not null,
 category text not null check(category in ('risk','action','education','periodic')),
 priority text not null check(priority in ('normal','high')),
 title text not null check(char_length(btrim(title)) between 2 and 160),
 due_on date not null check(due_on between date '2000-01-01' and date '2100-12-31'),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default clock_timestamp(),
 state text not null check(state in ('submitted','returned','confirmed','recheck_pending','rechecked')),
 revision integer not null check(revision>0),
 primary key(tenant_id,site_id,id),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict
);
create table public.psi_role_handoff_events (
 tenant_id uuid not null,site_id uuid not null,case_id uuid not null,revision int not null,
 action text not null,state text not null,actor uuid not null references auth.users(id),note text not null,
 recorded_at timestamptz not null default clock_timestamp(),
 media text, original bytea,
 primary key(tenant_id,site_id,case_id,revision),
 foreign key(tenant_id,site_id,case_id) references public.psi_role_handoff_cases(tenant_id,site_id,id),
 check(char_length(btrim(note)) between 2 and 1500),
 check((media is null and original is null) or
   (media in ('image/jpeg','image/png','application/pdf') and octet_length(original) between 5 and 2097152))
);
create table public.psi_role_handoff_reports (
 tenant_id uuid not null,site_id uuid not null,case_id uuid not null,revision int not null,
 category text not null,priority text not null,state text not null,due_on date not null,
 reported_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,site_id,case_id,revision),
 foreign key(tenant_id,site_id,case_id,revision)
   references public.psi_role_handoff_events(tenant_id,site_id,case_id,revision)
);
create index psi_role_handoff_case_order on public.psi_role_handoff_cases(tenant_id,site_id,created_at desc,id desc);
alter table public.psi_role_handoff_assignments enable row level security;
alter table public.psi_role_handoff_cases enable row level security;
alter table public.psi_role_handoff_events enable row level security;
alter table public.psi_role_handoff_reports enable row level security;
revoke all on public.psi_role_handoff_assignments,public.psi_role_handoff_cases,
 public.psi_role_handoff_events,public.psi_role_handoff_reports from public,anon,authenticated,service_role;
-- Only a trusted provisioner can assign roles. No REST operation modifies them.
grant select,insert,update on public.psi_role_handoff_assignments to service_role;

create function public.psi_role_handoff_actor(p_tenant uuid,p_site uuid) returns text
language sql stable security definer set search_path='' as $$
 select x.work_role from public.psi_role_handoff_assignments x
 join public.psi_tenant_site_memberships s using(tenant_id,site_id,user_id)
 join public.psi_tenant_sites t on t.tenant_id=x.tenant_id and t.id=x.site_id
 join public.psi_tenant_memberships m on m.tenant_id=x.tenant_id and m.user_id=x.user_id
 where x.tenant_id=p_tenant and x.site_id=p_site and x.user_id=auth.uid()
  and x.active and t.active and s.status='active' and m.status='active'
$$;
revoke all on function public.psi_role_handoff_actor(uuid,uuid) from public,anon,authenticated,service_role;

create function public.psi_role_handoff_read(p_tenant uuid,p_site uuid default null,
 p_case uuid default null,p_revision integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor_role text;
begin
 if auth.uid() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_site is null then
   if p_case is not null or p_revision is not null then raise exception 'Invalid scope' using errcode='22023'; end if;
   return jsonb_build_object('sites',coalesce((select jsonb_agg(to_jsonb(s) order by s.name,s.id)
     from (select t.id,t.name,x.work_role as role from public.psi_role_handoff_assignments x
       join public.psi_tenant_sites t on t.tenant_id=x.tenant_id and t.id=x.site_id
       where x.tenant_id=p_tenant and x.user_id=auth.uid()
         and public.psi_role_handoff_actor(p_tenant,t.id) is not null order by t.name,t.id limit 100) s),'[]'::jsonb));
 end if;
 actor_role:=public.psi_role_handoff_actor(p_tenant,p_site);
 if actor_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if actor_role='executive' then
   if p_case is not null or p_revision is not null then raise exception 'Forbidden' using errcode='42501'; end if;
   return jsonb_build_object('role',actor_role,'reports',coalesce((select jsonb_agg(to_jsonb(v) order by v.reported_at desc)
    from (select category,priority,state,due_on,reported_at from (
     select distinct on (case_id) case_id,category,priority,state,due_on,reported_at
     from public.psi_role_handoff_reports where tenant_id=p_tenant and site_id=p_site
     order by case_id,revision desc
    ) latest order by reported_at desc limit 101) v),'[]'::jsonb));
 end if;
 if p_revision is not null then
   if p_case is null then raise exception 'Invalid scope' using errcode='22023'; end if;
   return (select jsonb_build_object('role',actor_role,'media',e.media,'base64',replace(encode(e.original,'base64'),chr(10),'')) from public.psi_role_handoff_events e
           where tenant_id=p_tenant and site_id=p_site and case_id=p_case and revision=p_revision and original is not null);
 end if;
 if p_case is not null then
   return jsonb_build_object('role',actor_role,'history',coalesce((select jsonb_agg(to_jsonb(v) order by v.revision desc)
      from (select revision,action,state,note,recorded_at,media from public.psi_role_handoff_events
        where tenant_id=p_tenant and site_id=p_site and case_id=p_case order by revision desc limit 100) v),'[]'::jsonb));
 end if;
 return jsonb_build_object('role',actor_role,'cases',coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at desc)
    from (select id,category,priority,title,due_on,state,revision,created_at
    from public.psi_role_handoff_cases where tenant_id=p_tenant and site_id=p_site order by created_at desc,id desc limit 101) v),'[]'::jsonb));
end $$;
revoke all on function public.psi_role_handoff_read(uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.psi_role_handoff_read(uuid,uuid,uuid,integer) to authenticated;

create function public.psi_role_handoff_write(p_tenant uuid,p_site uuid,p_case uuid,p_expected integer,
 p_action text,p_note text,p_category text default null,p_priority text default null,p_title text default null,
 p_due date default null,p_media text default null,p_original text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_role text; c public.psi_role_handoff_cases%rowtype; new_state text; bytes bytea;
begin
 actor_role:=public.psi_role_handoff_actor(p_tenant,p_site);
 if actor_role is null or actor_role='executive' then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_case is null or p_expected is null or p_expected<0 or p_expected>=2147483647
   or p_note is null or char_length(btrim(p_note)) not between 2 and 1500
   or p_action is null or p_action not in ('submit','return','resubmit','confirm','submit_recheck','confirm_recheck','report') then
   raise exception 'Invalid input' using errcode='22023';
 end if;
 if p_action in ('submit','resubmit','submit_recheck') then
  if actor_role<>'field' then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_original is null or char_length(p_original)>2796204 or p_media is null then
   raise exception 'File required' using errcode='22023'; end if;
  bytes:=decode(p_original,'base64');
  if octet_length(bytes) not between 5 and 2097152 or not (
    (p_media='image/jpeg' and substring(bytes from 1 for 3)=decode('ffd8ff','hex')) or
    (p_media='image/png' and substring(bytes from 1 for 8)=decode('89504e470d0a1a0a','hex')) or
    (p_media='application/pdf' and substring(bytes from 1 for 5)=decode('255044462d','hex'))
  ) then raise exception 'Invalid file' using errcode='22023'; end if;
 else
  if actor_role<>'hq' then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_media is not null or p_original is not null then raise exception 'Unexpected file' using errcode='22023'; end if;
 end if;

 if p_action='submit' then
   if p_expected<>0 then raise exception 'Invalid revision' using errcode='22023'; end if;
   insert into public.psi_role_handoff_cases values(p_tenant,p_site,p_case,p_category,p_priority,p_title,p_due,auth.uid(),clock_timestamp(),'submitted',1)
   on conflict do nothing returning * into c;
   if not found then
     -- Replay only if the same person retried the same request and payload.
     select k.* into c from public.psi_role_handoff_cases k join public.psi_role_handoff_events e
      on (e.tenant_id,e.site_id,e.case_id)=(k.tenant_id,k.site_id,k.id) and e.revision=1
      where k.tenant_id=p_tenant and k.site_id=p_site and k.id=p_case and k.created_by=auth.uid()
       and k.category=p_category and k.priority=p_priority and k.title=p_title and k.due_on=p_due
       and e.note=btrim(p_note) and e.media=p_media and e.original=bytes;
     if not found then raise exception 'Different request' using errcode='23505'; end if;
     return jsonb_build_object('id',c.id,'revision',c.revision,'state',c.state);
   end if;
 else
   if p_category is not null or p_priority is not null or p_title is not null or p_due is not null then
     raise exception 'Unexpected detail' using errcode='22023';
   end if;
   select * into c from public.psi_role_handoff_cases where tenant_id=p_tenant
    and site_id=p_site and id=p_case for update;
   if not found then raise exception 'Forbidden' using errcode='42501'; end if;
   if c.revision<>p_expected then raise exception 'Stale revision' using errcode='40001'; end if;
   if actor_role='hq' and (c.created_by=auth.uid() or exists(select 1 from public.psi_role_handoff_events e
     where (e.tenant_id,e.site_id,e.case_id)=(p_tenant,p_site,p_case) and e.actor=auth.uid() and e.original is not null)) then
     raise exception 'Independent review required' using errcode='42501';
   end if;
   new_state:=case
      when p_action='return' and c.state in ('submitted','recheck_pending') then 'returned'
      when p_action='resubmit' and c.state='returned' then 'submitted'
      when p_action='confirm' and c.state='submitted' then 'confirmed'
      when p_action='submit_recheck' and c.state='confirmed' then 'recheck_pending'
      when p_action='confirm_recheck' and c.state='recheck_pending' then 'rechecked'
      when p_action='report' then c.state
      else null end;
   if new_state is null then raise exception 'Invalid state' using errcode='23514'; end if;
   update public.psi_role_handoff_cases
     set state=new_state,revision=revision+1 where tenant_id=p_tenant and site_id=p_site and id=p_case
     returning * into c;
 end if;
 insert into public.psi_role_handoff_events(tenant_id,site_id,case_id,revision,action,state,actor,note,media,original)
  values(p_tenant,p_site,p_case,c.revision,p_action,c.state,auth.uid(),btrim(p_note),p_media,bytes);
 if p_action='report' then
   insert into public.psi_role_handoff_reports(tenant_id,site_id,case_id,revision,category,priority,state,due_on)
      values(p_tenant,p_site,p_case,c.revision,c.category,c.priority,c.state,c.due_on);
 end if;
 return jsonb_build_object('id',c.id,'revision',c.revision,'state',c.state);
end $$;
revoke all on function public.psi_role_handoff_write(uuid,uuid,uuid,integer,text,text,text,text,text,date,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_role_handoff_write(uuid,uuid,uuid,integer,text,text,text,text,text,date,text,text) to authenticated;
notify pgrst,'reload schema';
commit;

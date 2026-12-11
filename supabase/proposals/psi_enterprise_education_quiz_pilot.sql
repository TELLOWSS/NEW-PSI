-- PHASE 05-7C2A: independently approved multilingual comprehension pilot. Isolated staging, after translation pilot.
-- No aggregate scores, personnel ranking, or operational DB rollout.
begin;
create table psi_enterprise_private.education_quiz_sets(
 tenant_id uuid not null,release_id uuid not null,id uuid not null,
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 20),
 author_id uuid not null references auth.users(id),created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,id),
 foreign key(tenant_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,release_id) on delete restrict
);
create table psi_enterprise_private.education_quiz_events(
 tenant_id uuid not null,release_id uuid not null,quiz_id uuid not null,revision int not null,
 action text not null,actor_id uuid not null references auth.users(id),
 reason text not null check(char_length(btrim(reason)) between 10 and 1000),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,quiz_id,revision),
 foreign key(tenant_id,release_id,quiz_id) references psi_enterprise_private.education_quiz_sets(tenant_id,release_id,id) on delete restrict,
 check((revision=1 and action in ('approve','reject')) or (revision=2 and action='revoke'))
);
create table psi_enterprise_private.education_quiz_localizations(
 tenant_id uuid not null,release_id uuid not null,quiz_id uuid not null,id uuid not null,
 language text not null check(language in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn')),
 translation_id uuid not null,translation_hash text not null check(translation_hash ~ '^[0-9a-f]{64}$'),
 questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 20),
 author_id uuid not null references auth.users(id),created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,quiz_id,id),
 unique(tenant_id,release_id,quiz_id,id,language),
 foreign key(tenant_id,release_id,quiz_id) references psi_enterprise_private.education_quiz_sets(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,translation_id) references psi_enterprise_private.education_translation_candidates(tenant_id,release_id,id) on delete restrict
);
create table psi_enterprise_private.education_quiz_localization_events(
 tenant_id uuid not null,release_id uuid not null,quiz_id uuid not null,localization_id uuid not null,revision int not null,
 action text not null,actor_id uuid not null references auth.users(id),
 reason text not null check(char_length(btrim(reason)) between 10 and 1000),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,quiz_id,localization_id,revision),
 foreign key(tenant_id,release_id,quiz_id,localization_id) references psi_enterprise_private.education_quiz_localizations(tenant_id,release_id,quiz_id,id) on delete restrict,
 check((revision=1 and action in ('approve','reject')) or (revision=2 and action='revoke'))
);
create table psi_enterprise_private.education_quiz_responses(
 tenant_id uuid not null,release_id uuid not null,quiz_id uuid not null,worker_id uuid not null,
 actor_id uuid not null references auth.users(id),request_id uuid not null,answers jsonb not null,
 language text not null default 'ko',localization_id uuid,
 foreign key(tenant_id,release_id,quiz_id,localization_id,language) references psi_enterprise_private.education_quiz_localizations(tenant_id,release_id,quiz_id,id,language) on delete restrict,
 check((language='ko' and localization_id is null) or (language in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn') and localization_id is not null)),
 correct_count int not null,question_count int not null,received_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,quiz_id,worker_id),unique(tenant_id,release_id,request_id),
 foreign key(tenant_id,release_id,quiz_id) references psi_enterprise_private.education_quiz_sets(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict,
 check(question_count between 1 and 20 and correct_count between 0 and question_count),
 check(jsonb_typeof(answers)='array' and jsonb_array_length(answers)=question_count)
);
do $fn$ declare t text;begin
 foreach t in array array['education_quiz_sets','education_quiz_events','education_quiz_responses','education_quiz_localizations','education_quiz_localization_events'] loop
 execute format('alter table psi_enterprise_private.%I enable row level security',t);
 execute format('alter table psi_enterprise_private.%I force row level security',t);
 execute format('revoke all on psi_enterprise_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $fn$;
create function psi_enterprise_private.quiz_admin(p_tenant uuid,p_site uuid,p_release uuid,p_op text,p_id uuid,p_source text,p_questions jsonb default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); material jsonb; c psi_enterprise_private.education_quiz_sets%rowtype; e psi_enterprise_private.education_quiz_events%rowtype; q jsonb; v jsonb; n int;
begin
 if actor is null or p_op is null or p_op not in ('list','read','submit','approve','reject','revoke') then raise exception 'Invalid or forbidden' using errcode='42501';end if;
 -- Existing admin gate checks explicit provisioner, tenant, site, release and locks tenant.
 material:=psi_enterprise_private.translation_admin(p_tenant,p_site,p_release,'list');
 if p_op='list' then
  if p_id is not null or p_source is not null or p_questions is not null or p_reason is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('releaseId',p_release,'sourceHash',material->>'sourceHash','sourceTextKo',material->>'sourceTextKo','expiresAt',material->>'expiresAt','revoked',material->'revoked','rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select q.id,q.created_at,(q.author_id=actor) own_submission,coalesce(latest_event.action,'pending') state,jsonb_array_length(q.questions) question_count
   from psi_enterprise_private.education_quiz_sets q left join lateral(select action from psi_enterprise_private.education_quiz_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.id order by z.revision desc limit 1)latest_event on true
   where q.tenant_id=p_tenant and q.release_id=p_release order by q.created_at desc,q.id limit 101)x),'[]'::jsonb));
 end if;
 if p_id is null then raise exception 'Invalid id' using errcode='22023';end if;
 if p_source is distinct from material->>'sourceHash' then raise exception 'Source conflict' using errcode='40001';end if;
 if p_op in ('submit','approve') then
  perform 1 from public.psi_tenant_education_releases r join public.psi_tenant_training_drafts d on d.tenant_id=r.tenant_id and d.id=r.draft_id and d.revision=r.draft_revision and d.worker_ids=r.worker_ids
  join public.psi_tenant_memberships m on m.tenant_id=r.tenant_id and m.user_id=r.created_by and m.status='active' and m.role in ('owner','admin')
  where r.tenant_id=p_tenant and r.id=p_release and not r.revoked and r.expires_at>clock_timestamp() for share of r,d,m;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
 end if;
 select * into c from psi_enterprise_private.education_quiz_sets where tenant_id=p_tenant and release_id=p_release and id=p_id;
 if p_op='read' then
  if p_questions is not null or p_reason is not null or c.id is null or c.source_hash<>p_source then raise exception 'Invalid or forbidden' using errcode='42501';end if;
  select * into e from psi_enterprise_private.education_quiz_events where tenant_id=p_tenant and release_id=p_release and quiz_id=p_id order by revision desc limit 1;
  return jsonb_build_object('id',c.id,'state',coalesce(e.action,'pending'),'sourceHash',c.source_hash,'questions',c.questions,'ownSubmission',c.author_id=actor,'reviewReason',e.reason);
 end if;
 if p_op='submit' then
  if p_reason is not null or p_questions is null or jsonb_typeof(p_questions)<>'array' or octet_length(p_questions::text)>50000 then raise exception 'Invalid questions' using errcode='22023';end if;
  if jsonb_array_length(p_questions) not between 1 and 20 then raise exception 'Invalid question count' using errcode='22023';end if;
  for q in select value from jsonb_array_elements(p_questions) loop
   if jsonb_typeof(q)<>'object' then raise exception 'Invalid question' using errcode='22023';end if;
   if not (q ?& array['prompt','choices','correctIndex','sourceReference']) or (q-array['prompt','choices','correctIndex','sourceReference'])<>'{}'::jsonb
    or jsonb_typeof(q->'prompt') is distinct from 'string' or char_length(btrim(q->>'prompt')) not between 5 and 500
    or jsonb_typeof(q->'sourceReference') is distinct from 'string' or char_length(btrim(q->>'sourceReference')) not between 5 and 500
    or jsonb_typeof(q->'choices') is distinct from 'array' or jsonb_typeof(q->'correctIndex') is distinct from 'number'
    or (q->>'correctIndex') !~ '^[0-3]$' then raise exception 'Invalid question' using errcode='22023';end if;
   n:=jsonb_array_length(q->'choices');
   if n not between 2 and 4 or (q->>'correctIndex')::int>=n then raise exception 'Invalid choices' using errcode='22023';end if;
   for v in select value from jsonb_array_elements(q->'choices') loop
    if jsonb_typeof(v)<>'string' or char_length(btrim(v#>>'{}')) not between 1 and 300 then raise exception 'Invalid choice' using errcode='22023';end if;
   end loop;
   if (select count(distinct btrim(value#>>'{}')) from jsonb_array_elements(q->'choices'))<>n then raise exception 'Duplicate choices' using errcode='22023';end if;
  end loop;
  if (select count(distinct btrim(value->>'prompt')) from jsonb_array_elements(p_questions))<>jsonb_array_length(p_questions) then raise exception 'Duplicate prompts' using errcode='22023';end if;
  if c.id is not null then
   if c.author_id<>actor or c.source_hash<>p_source or c.questions<>p_questions then raise exception 'Conflict' using errcode='23505';end if;
  else
   if (select count(*) from psi_enterprise_private.education_quiz_sets where tenant_id=p_tenant and release_id=p_release)>=100 then raise exception 'Limit' using errcode='23514';end if;
   insert into psi_enterprise_private.education_quiz_sets(tenant_id,release_id,id,source_hash,questions,author_id) values(p_tenant,p_release,p_id,p_source,p_questions,actor);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted');
 end if;
 if p_questions is not null or p_reason is null or char_length(btrim(p_reason)) not between 10 and 1000 then raise exception 'Invalid reason' using errcode='22023';end if;
 if c.id is null or c.source_hash<>p_source or (p_op in ('approve','reject') and c.author_id=actor) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into e from psi_enterprise_private.education_quiz_events where tenant_id=p_tenant and release_id=p_release and quiz_id=p_id order by revision desc limit 1;
 if e.action=p_op and e.actor_id=actor and e.reason=btrim(p_reason) then return jsonb_build_object('id',p_id,'state',p_op);end if;
 if (p_op in ('approve','reject') and e.revision is not null) or (p_op='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_op='approve' and exists(select 1 from psi_enterprise_private.education_quiz_events a where a.tenant_id=p_tenant and a.release_id=p_release and a.action='approve'
 and not exists(select 1 from psi_enterprise_private.education_quiz_events z where z.tenant_id=a.tenant_id and z.release_id=a.release_id and z.quiz_id=a.quiz_id and z.action='revoke')) then raise exception 'Revoke old quiz first' using errcode='40001';end if;
 insert into psi_enterprise_private.education_quiz_events values(p_tenant,p_release,p_id,case when p_op='revoke' then 2 else 1 end,p_op,actor,btrim(p_reason),clock_timestamp());
 return jsonb_build_object('id',p_id,'state',p_op);
end $fn$;
-- A localization contains only prompts and choices, in the canonical ordinal order.
-- The reviewer must attest equivalent meaning and choice order, not merely language fluency.
create function psi_enterprise_private.quiz_localization_admin(p_tenant uuid,p_site uuid,p_release uuid,p_quiz uuid,p_source text,p_op text,p_id uuid,p_language text default null,p_translation uuid default null,p_questions jsonb default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); material jsonb;c psi_enterprise_private.education_quiz_sets%rowtype;l psi_enterprise_private.education_quiz_localizations%rowtype;e psi_enterprise_private.education_quiz_localization_events%rowtype;tr psi_enterprise_private.education_translation_candidates%rowtype;q jsonb;v jsonb;i int:=0;n int;
begin
 if actor is null or p_op is null or p_op not in ('list','read','submit','approve','reject','revoke') then raise exception 'Forbidden' using errcode='42501';end if;
 material:=psi_enterprise_private.quiz_admin(p_tenant,p_site,p_release,'read',p_quiz,p_source);
 select * into c from psi_enterprise_private.education_quiz_sets where tenant_id=p_tenant and release_id=p_release and id=p_quiz;
 if p_op='list' then
  if p_id is not null or p_language is not null or p_translation is not null or p_questions is not null or p_reason is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('quizId',p_quiz,'sourceHash',p_source,'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select q.id,q.language,q.translation_id,q.translation_hash,q.created_at,(q.author_id=actor) own_submission,coalesce(latest_event.action,'pending') state
   from psi_enterprise_private.education_quiz_localizations q left join lateral(select action from psi_enterprise_private.education_quiz_localization_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.quiz_id and z.localization_id=q.id order by z.revision desc limit 1)latest_event on true
   where q.tenant_id=p_tenant and q.release_id=p_release and q.quiz_id=p_quiz order by q.created_at desc,q.id limit 201)x),'[]'::jsonb));
 end if;
 if p_id is null then raise exception 'Invalid id' using errcode='22023';end if;
 select * into l from psi_enterprise_private.education_quiz_localizations where tenant_id=p_tenant and release_id=p_release and quiz_id=p_quiz and id=p_id;
 if p_op='read' then
  if l.id is null or p_language is not null or p_translation is not null or p_questions is not null or p_reason is not null then raise exception 'Forbidden' using errcode='42501';end if;
  select * into e from psi_enterprise_private.education_quiz_localization_events where tenant_id=p_tenant and release_id=p_release and quiz_id=p_quiz and localization_id=p_id order by revision desc limit 1;
  return jsonb_build_object('id',p_id,'state',coalesce(e.action,'pending'),'language',l.language,'translationId',l.translation_id,'translationHash',l.translation_hash,'questions',l.questions,'canonicalQuestions',c.questions,'ownSubmission',l.author_id=actor,'reviewReason',e.reason);
 end if;
 if p_op in ('submit','approve') then
  if material->>'state' is distinct from 'approve' then raise exception 'Canonical quiz unavailable' using errcode='40001';end if;
  perform 1 from public.psi_tenant_education_releases r join public.psi_tenant_training_drafts d on d.tenant_id=r.tenant_id and d.id=r.draft_id and d.revision=r.draft_revision and d.worker_ids=r.worker_ids
  join public.psi_tenant_memberships m on m.tenant_id=r.tenant_id and m.user_id=r.created_by and m.status='active' and m.role in ('owner','admin')
  where r.tenant_id=p_tenant and r.id=p_release and not r.revoked and r.expires_at>clock_timestamp() for share of r,d,m;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  select x.* into tr from psi_enterprise_private.education_translation_candidates x join psi_enterprise_private.education_translation_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.candidate_id=x.id and a.action='approve'
  where x.tenant_id=p_tenant and x.release_id=p_release and x.id=case when p_op='submit' then p_translation else l.translation_id end
  and x.language=case when p_op='submit' then p_language else l.language end and x.source_hash=p_source
  and x.body_hash=encode(pg_catalog.sha256(convert_to(x.body,'UTF8')),'hex')
  and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.candidate_id=x.id and z.action='revoke');
  if not found then raise exception 'Approved education translation required' using errcode='40001';end if;
 end if;
 if p_op='submit' then
  if p_reason is not null or p_questions is null or jsonb_typeof(p_questions)<>'array' or octet_length(p_questions::text)>50000 then raise exception 'Invalid questions' using errcode='22023';end if;
  if jsonb_array_length(p_questions)<>jsonb_array_length(c.questions) then raise exception 'Question count mismatch' using errcode='22023';end if;
  for q in select value from jsonb_array_elements(p_questions) loop
   if jsonb_typeof(q)<>'object' then raise exception 'Invalid question' using errcode='22023';end if;
   if not(q ?& array['prompt','choices']) or (q-array['prompt','choices'])<>'{}'::jsonb
    or jsonb_typeof(q->'prompt') is distinct from 'string' or char_length(btrim(q->>'prompt')) not between 5 and 500
    or jsonb_typeof(q->'choices') is distinct from 'array' then raise exception 'Invalid question' using errcode='22023';end if;
   n:=jsonb_array_length(q->'choices');
   if n<>jsonb_array_length(c.questions->i->'choices') then raise exception 'Choice count mismatch' using errcode='22023';end if;
   for v in select value from jsonb_array_elements(q->'choices') loop
    if jsonb_typeof(v)<>'string' or char_length(btrim(v#>>'{}')) not between 1 and 300 then raise exception 'Invalid choice' using errcode='22023';end if;
   end loop;
   if (select count(distinct btrim(value#>>'{}')) from jsonb_array_elements(q->'choices'))<>n then raise exception 'Duplicate choices' using errcode='22023';end if;
   i:=i+1;
  end loop;
  if (select count(distinct btrim(value->>'prompt')) from jsonb_array_elements(p_questions))<>jsonb_array_length(p_questions) then raise exception 'Duplicate prompts' using errcode='22023';end if;
  if l.id is not null then
   if l.author_id<>actor or l.language<>p_language or l.translation_id<>p_translation or l.translation_hash<>tr.body_hash or l.questions<>p_questions then raise exception 'Conflict' using errcode='23505';end if;
  else
   if (select count(*) from psi_enterprise_private.education_quiz_localizations where tenant_id=p_tenant and release_id=p_release and quiz_id=p_quiz)>=200 then raise exception 'Limit' using errcode='23514';end if;
   insert into psi_enterprise_private.education_quiz_localizations(tenant_id,release_id,quiz_id,id,language,translation_id,translation_hash,questions,author_id)
   values(p_tenant,p_release,p_quiz,p_id,p_language,p_translation,tr.body_hash,p_questions,actor);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted');
 end if;
 if p_language is not null or p_translation is not null or p_questions is not null or p_reason is null or char_length(btrim(p_reason)) not between 10 and 1000 then raise exception 'Invalid review' using errcode='22023';end if;
 if l.id is null or (p_op in ('approve','reject') and (l.author_id=actor or c.author_id=actor)) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_op='approve' and l.translation_hash<>tr.body_hash then raise exception 'Translation conflict' using errcode='40001';end if;
 select * into e from psi_enterprise_private.education_quiz_localization_events where tenant_id=p_tenant and release_id=p_release and quiz_id=p_quiz and localization_id=p_id order by revision desc limit 1;
 if e.action=p_op and e.actor_id=actor and e.reason=btrim(p_reason) then return jsonb_build_object('id',p_id,'state',p_op);end if;
 if (p_op in ('approve','reject') and e.revision is not null) or (p_op='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_op='approve' and exists(select 1 from psi_enterprise_private.education_quiz_localizations x join psi_enterprise_private.education_quiz_localization_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.quiz_id=x.quiz_id and a.localization_id=x.id and a.action='approve'
 where x.tenant_id=p_tenant and x.release_id=p_release and x.quiz_id=p_quiz and x.language=l.language and not exists(select 1 from psi_enterprise_private.education_quiz_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.quiz_id=x.quiz_id and z.localization_id=x.id and z.action='revoke')) then raise exception 'Revoke old localization first' using errcode='40001';end if;
 insert into psi_enterprise_private.education_quiz_localization_events(tenant_id,release_id,quiz_id,localization_id,revision,action,actor_id,reason) values(p_tenant,p_release,p_quiz,p_id,case when p_op='revoke' then 2 else 1 end,p_op,actor,btrim(p_reason));
 return jsonb_build_object('id',p_id,'state',p_op);
end $fn$;
create function psi_enterprise_private.quiz_worker(p_release uuid,p_worker uuid,p_language text,p_quiz uuid default null,p_request uuid default null,p_answers jsonb default null,p_localization uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v jsonb;t uuid;h text;c psi_enterprise_private.education_quiz_sets%rowtype;r psi_enterprise_private.education_quiz_responses%rowtype;q jsonb;a jsonb;i int:=0;correct int:=0;n int;l psi_enterprise_private.education_quiz_localizations%rowtype;tr jsonb;display_questions jsonb;
begin
 if auth.uid() is null or p_language is null or p_language not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then raise exception 'Forbidden' using errcode='42501';end if;
 -- Reuse immutable target identity, verified account, site, release and draft validity.
 v:=psi_enterprise_private.participation_worker(p_release,p_worker);
 if v->>'state'='not_enabled' then return jsonb_build_object('state','unavailable');end if;
 select tenant_id,encode(pg_catalog.sha256(convert_to(source_text_ko,'UTF8')),'hex') into t,h from public.psi_tenant_education_releases where id=p_release;
 -- Reconcile an already committed exact request even if its quiz/translation is no longer approved.
 -- The existing active education, worker identity, account revision and site gate above remains mandatory.
 -- Never create an answer against a withdrawn version; only return the immutable receipt.
 if p_request is not null then
  select x.* into r from psi_enterprise_private.education_quiz_responses x
  where x.tenant_id=t and x.release_id=p_release and x.worker_id=p_worker and x.request_id=p_request;
  if found then
   if r.actor_id is distinct from auth.uid() or r.quiz_id is distinct from p_quiz or r.language is distinct from p_language
    or r.localization_id is distinct from p_localization or r.answers is distinct from p_answers then raise exception 'Conflict' using errcode='23505';end if;
   return jsonb_build_object('state','received','quizId',r.quiz_id,'requestId',r.request_id,'receivedAt',r.received_at,'language',r.language,'localizationId',r.localization_id);
  end if;
 end if;
 select x.* into c from psi_enterprise_private.education_quiz_sets x join psi_enterprise_private.education_quiz_events e on e.tenant_id=x.tenant_id and e.release_id=x.release_id and e.quiz_id=x.id and e.action='approve'
 where x.tenant_id=t and x.release_id=p_release and x.source_hash=h and not exists(select 1 from psi_enterprise_private.education_quiz_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.quiz_id=x.id and z.action='revoke');
 if not found then
  if p_request is not null or p_answers is not null or p_quiz is not null or p_localization is not null then raise exception 'Quiz unavailable' using errcode='40001';end if;
  return jsonb_build_object('state','unavailable');
 end if;
 display_questions:=(select jsonb_agg(value-array['correctIndex','sourceReference'] order by ordinality) from jsonb_array_elements(c.questions) with ordinality);
 if p_language<>'ko' then
  tr:=psi_enterprise_private.translation_worker(p_release,p_worker,p_language);
  select x.* into l from psi_enterprise_private.education_quiz_localizations x join psi_enterprise_private.education_quiz_localization_events e on e.tenant_id=x.tenant_id and e.release_id=x.release_id and e.quiz_id=x.quiz_id and e.localization_id=x.id and e.action='approve'
  where x.tenant_id=t and x.release_id=p_release and x.quiz_id=c.id and x.language=p_language and tr->>'state'='approved' and x.translation_id::text=tr->>'id' and x.translation_hash=tr->>'bodyHash'
  and not exists(select 1 from psi_enterprise_private.education_quiz_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.quiz_id=x.quiz_id and z.localization_id=x.id and z.action='revoke');
  if not found then
   if p_request is not null or p_answers is not null or p_quiz is not null or p_localization is not null then raise exception 'Localization unavailable' using errcode='40001';end if;
   return jsonb_build_object('state','unavailable');
  end if;
  display_questions:=l.questions;
 end if;
 select * into r from psi_enterprise_private.education_quiz_responses where tenant_id=t and release_id=p_release and quiz_id=c.id and worker_id=p_worker;
 if p_request is null then
  if p_answers is not null or p_quiz is not null or p_localization is not null then raise exception 'Invalid' using errcode='22023';end if;
  if r.request_id is not null then return jsonb_build_object('state','received','quizId',c.id,'requestId',r.request_id,'receivedAt',r.received_at,'language',r.language,'localizationId',r.localization_id);end if;
  return jsonb_build_object('state','open','quizId',c.id,'language',p_language,'localizationId',l.id,'sourceHash',h,'questions',display_questions);
 end if;
 if p_quiz is distinct from c.id or p_localization is distinct from l.id then raise exception 'Quiz conflict' using errcode='40001';end if;
 if p_answers is null or jsonb_typeof(p_answers)<>'array' or octet_length(p_answers::text)>2000 then raise exception 'Invalid answers' using errcode='22023';end if;
 n:=jsonb_array_length(c.questions);
 if jsonb_array_length(p_answers)<>n then raise exception 'Incomplete answers' using errcode='22023';end if;
 for q in select value from jsonb_array_elements(c.questions) loop
  a:=p_answers->i;
  if jsonb_typeof(a) is distinct from 'number' or (a#>>'{}') !~ '^[0-3]$' then raise exception 'Invalid answer' using errcode='22023';end if;
  if (a#>>'{}')::int>=jsonb_array_length(q->'choices') then raise exception 'Invalid answer' using errcode='22023';end if;
  if a=q->'correctIndex' then correct:=correct+1;end if;
  i:=i+1;
 end loop;
 if r.request_id is not null then
  if r.actor_id<>auth.uid() or r.request_id<>p_request or r.answers<>p_answers or r.language<>p_language or r.localization_id is distinct from l.id then raise exception 'Conflict' using errcode='23505';end if;
 else
  insert into psi_enterprise_private.education_quiz_responses(tenant_id,release_id,quiz_id,worker_id,actor_id,request_id,answers,correct_count,question_count,language,localization_id)
  values(t,p_release,c.id,p_worker,auth.uid(),p_request,p_answers,correct,n,p_language,l.id) returning * into r;
 end if;
 return jsonb_build_object('state','received','quizId',c.id,'requestId',r.request_id,'receivedAt',r.received_at,'language',r.language,'localizationId',r.localization_id);
end $fn$;
-- Private functions and invoker wrappers mirror existing pilot boundary. No browser service key.
revoke all on function psi_enterprise_private.quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),psi_enterprise_private.quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),psi_enterprise_private.quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) to authenticated;
create function public.psi_enterprise_quiz_admin(p_tenant uuid,p_site uuid,p_release uuid,p_op text,p_id uuid,p_source text,p_questions jsonb default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_admin(p_tenant,p_site,p_release,p_op,p_id,p_source,p_questions,p_reason) $fn$;
create function public.psi_enterprise_quiz_worker(p_release uuid,p_worker uuid,p_language text,p_quiz uuid default null,p_request uuid default null,p_answers jsonb default null,p_localization uuid default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_worker(p_release,p_worker,p_language,p_quiz,p_request,p_answers,p_localization) $fn$;
revoke all on function public.psi_enterprise_quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),public.psi_enterprise_quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),public.psi_enterprise_quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) to authenticated;
revoke all on function psi_enterprise_private.quiz_localization_admin(uuid,uuid,uuid,uuid,text,text,uuid,text,uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.quiz_localization_admin(uuid,uuid,uuid,uuid,text,text,uuid,text,uuid,jsonb,text) to authenticated;
create function public.psi_enterprise_quiz_localization_admin(p_tenant uuid,p_site uuid,p_release uuid,p_quiz uuid,p_source text,p_op text,p_id uuid,p_language text default null,p_translation uuid default null,p_questions jsonb default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_localization_admin(p_tenant,p_site,p_release,p_quiz,p_source,p_op,p_id,p_language,p_translation,p_questions,p_reason) $fn$;
revoke all on function public.psi_enterprise_quiz_localization_admin(uuid,uuid,uuid,uuid,text,text,uuid,text,uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_quiz_localization_admin(uuid,uuid,uuid,uuid,text,text,uuid,text,uuid,jsonb,text) to authenticated;

-- PHASE 05-7C2B3C: receipt-only reconciliation by active designated company provisioners.
-- Never reactivates worker access, returns answers/scores or writes a response.
create table psi_enterprise_private.education_quiz_receipt_audits(
 tenant_id uuid not null,release_id uuid not null,site_id uuid not null,id uuid not null,
 actor_id uuid not null references auth.users(id),request_id uuid not null,
 purpose text not null check(purpose in ('ack_lost','release_expired','access_revoked','version_withdrawn')),
 outcome text not null check(outcome in ('received','not_found')),
 received_at timestamptz,checked_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),
 foreign key(tenant_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,release_id) on delete restrict,
 check((outcome='received' and received_at is not null) or (outcome='not_found' and received_at is null))
);
alter table psi_enterprise_private.education_quiz_receipt_audits enable row level security;
alter table psi_enterprise_private.education_quiz_receipt_audits force row level security;
revoke all on psi_enterprise_private.education_quiz_receipt_audits from public,anon,authenticated,service_role;
create function psi_enterprise_private.quiz_receipt_check(p_tenant uuid,p_site uuid,p_release uuid,p_id uuid,p_request uuid,p_purpose text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); a psi_enterprise_private.education_quiz_receipt_audits%rowtype; receipt_at timestamptz;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null or p_id is null or p_request is null or p_purpose is null or p_purpose not in ('ack_lost','release_expired','access_revoked','version_withdrawn') then raise exception 'Invalid or forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 -- Same designated corporate provisioner boundary as quiz administration, with active verified identity.
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from psi_enterprise_private.participation_releases b
 join public.psi_tenant_sites s on s.tenant_id=b.tenant_id and s.id=b.site_id and s.active
 where b.tenant_id=p_tenant and b.release_id=p_release and b.site_id=p_site for share of b,s;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select * into a from psi_enterprise_private.education_quiz_receipt_audits where tenant_id=p_tenant and id=p_id;
 if found then
  if a.actor_id<>actor or a.site_id<>p_site or a.release_id<>p_release or a.request_id<>p_request or a.purpose<>p_purpose then raise exception 'Conflict' using errcode='23505';end if;
 else
  -- Bound the pilot audit volume and retain every completed lookup, including negative results.
  if (select count(*) from psi_enterprise_private.education_quiz_receipt_audits where tenant_id=p_tenant)>=100000 then raise exception 'Audit limit' using errcode='23514';end if;
  select r.received_at into receipt_at from psi_enterprise_private.education_quiz_responses r where r.tenant_id=p_tenant and r.release_id=p_release and r.request_id=p_request;
  insert into psi_enterprise_private.education_quiz_receipt_audits(tenant_id,release_id,site_id,id,actor_id,request_id,purpose,outcome,received_at)
  values(p_tenant,p_release,p_site,p_id,actor,p_request,p_purpose,case when receipt_at is null then 'not_found' else 'received' end,receipt_at) returning * into a;
 end if;
 return jsonb_build_object('auditId',a.id,'requestId',a.request_id,'state',a.outcome,'receivedAt',a.received_at,'checkedAt',a.checked_at);
end $fn$;
revoke all on function psi_enterprise_private.quiz_receipt_check(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.quiz_receipt_check(uuid,uuid,uuid,uuid,uuid,text) to authenticated;
create function public.psi_enterprise_quiz_receipt_check(p_tenant uuid,p_site uuid,p_release uuid,p_id uuid,p_request uuid,p_purpose text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_receipt_check(p_tenant,p_site,p_release,p_id,p_request,p_purpose) $fn$;
revoke all on function public.psi_enterprise_quiz_receipt_check(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_quiz_receipt_check(uuid,uuid,uuid,uuid,uuid,text) to authenticated;

-- PHASE 05-7C3A: conservative closed-cohort comprehension candidate.
-- No live individual/group slices, arbitrary weighting, personnel rank or inferred attendance.
create function psi_enterprise_private.quiz_comprehension_summary(p_tenant uuid,p_site uuid,p_release uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); r public.psi_tenant_education_releases%rowtype; c psi_enterprise_private.education_quiz_sets%rowtype;
 n_targets bigint; n_responses bigint; n_correct bigint; n_questions bigint; n_invalid bigint; n_versions bigint; n_correct_people bigint; n_incorrect_people bigint;
 base jsonb; t_now timestamptz;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 select x.* into r from public.psi_tenant_education_releases x join psi_enterprise_private.participation_releases b on b.tenant_id=x.tenant_id and b.release_id=x.id
 join public.psi_tenant_sites s on s.tenant_id=b.tenant_id and s.id=b.site_id and s.active
 where x.tenant_id=p_tenant and x.id=p_release and b.site_id=p_site for share of x,s,b;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 t_now:=clock_timestamp();
 base:=jsonb_build_object('releaseId',p_release,'siteId',p_site,'definitionVersion','comprehension-v1-pilot','asOf',t_now,'closedAt',r.expires_at);
 if r.revoked then return base||jsonb_build_object('state','revoked');end if;
 if r.expires_at>t_now then return base||jsonb_build_object('state','open');end if;
 if not exists(select 1 from public.psi_tenant_training_drafts d where d.tenant_id=p_tenant and d.id=r.draft_id and d.revision=r.draft_revision and d.worker_ids=r.worker_ids)
 then return base||jsonb_build_object('state','source_changed');end if;
 -- One approved canonical version, unchanged source, approved before the deadline.
 select count(*) into n_versions from psi_enterprise_private.education_quiz_sets q
 join psi_enterprise_private.education_quiz_events e on e.tenant_id=q.tenant_id and e.release_id=q.release_id and e.quiz_id=q.id and e.action='approve' and e.actor_id<>q.author_id and e.occurred_at<=r.expires_at
 where q.tenant_id=p_tenant and q.release_id=p_release and q.source_hash=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex')
 and not exists(select 1 from psi_enterprise_private.education_quiz_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.id and z.action='revoke');
 if n_versions<>1 then return base||jsonb_build_object('state','no_valid_version');end if;
 select q.* into c from psi_enterprise_private.education_quiz_sets q
 join psi_enterprise_private.education_quiz_events e on e.tenant_id=q.tenant_id and e.release_id=q.release_id and e.quiz_id=q.id and e.action='approve' and e.actor_id<>q.author_id and e.occurred_at<=r.expires_at
 where q.tenant_id=p_tenant and q.release_id=p_release and q.source_hash=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex')
 and not exists(select 1 from psi_enterprise_private.education_quiz_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.id and z.action='revoke');
 select count(*) into n_targets from psi_enterprise_private.participation_targets t where t.tenant_id=p_tenant and t.release_id=p_release and t.site_id=p_site;
 if n_targets<>cardinality(r.worker_ids) or exists(select 1 from psi_enterprise_private.participation_targets t where t.tenant_id=p_tenant and t.release_id=p_release and (t.site_id<>p_site or not(t.worker_id=any(r.worker_ids)))) then return base||jsonb_build_object('state','evidence_invalid');end if;
 -- Closed immutable target cohort, one response per canonical version. Prior-version responses never counted.
 -- If any current-version response loses its translation approval, suppress the ENTIRE score (no subset differencing).
 select count(*),coalesce(sum(a.correct_count),0),coalesce(sum(a.question_count),0),count(*) filter(where a.correct_count>0),count(*) filter(where a.correct_count<a.question_count),count(*) filter(where
  a.actor_id is distinct from t.user_id or a.received_at>r.expires_at or a.received_at< c.created_at
  or not exists(select 1 from psi_enterprise_private.education_quiz_events e where e.tenant_id=a.tenant_id and e.release_id=a.release_id and e.quiz_id=a.quiz_id and e.action='approve' and e.occurred_at<=a.received_at)
  or a.question_count<>jsonb_array_length(c.questions)
  or a.correct_count<>(select count(*) from jsonb_array_elements(c.questions) with ordinality as x(question,i) where x.question->'correctIndex'=a.answers->((x.i-1)::int))
  or exists(select 1 from jsonb_array_elements(c.questions) with ordinality as x(question,i) where
     jsonb_typeof(a.answers->((x.i-1)::int)) is distinct from 'number' or coalesce((a.answers->((x.i-1)::int))::text,'') !~ '^[0-3]$'
     or case when coalesce((a.answers->((x.i-1)::int))::text,'') ~ '^[0-3]$' then ((a.answers->((x.i-1)::int))::text)::int>=jsonb_array_length(x.question->'choices') else true end)
  or (a.language<>'ko' and not exists(
   select 1 from psi_enterprise_private.education_quiz_localizations l
   join psi_enterprise_private.education_quiz_localization_events le on le.tenant_id=l.tenant_id and le.release_id=l.release_id and le.quiz_id=l.quiz_id and le.localization_id=l.id and le.action='approve' and le.actor_id<>l.author_id and le.actor_id<>c.author_id and le.occurred_at<=a.received_at
   join psi_enterprise_private.education_translation_candidates tr on tr.tenant_id=l.tenant_id and tr.release_id=l.release_id and tr.id=l.translation_id and tr.language=l.language and tr.body_hash=l.translation_hash and tr.source_hash=c.source_hash and tr.body_hash=encode(pg_catalog.sha256(convert_to(tr.body,'UTF8')),'hex')
   join psi_enterprise_private.education_translation_events te on te.tenant_id=tr.tenant_id and te.release_id=tr.release_id and te.candidate_id=tr.id and te.action='approve' and te.actor_id<>tr.author_id and te.occurred_at<=a.received_at
   where l.tenant_id=a.tenant_id and l.release_id=a.release_id and l.quiz_id=a.quiz_id and l.id=a.localization_id and l.language=a.language
   and not exists(select 1 from psi_enterprise_private.education_quiz_localization_events z where z.tenant_id=l.tenant_id and z.release_id=l.release_id and z.quiz_id=l.quiz_id and z.localization_id=l.id and z.action='revoke')
   and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=tr.tenant_id and z.release_id=tr.release_id and z.candidate_id=tr.id and z.action='revoke')
  )))
 into n_responses,n_correct,n_questions,n_correct_people,n_incorrect_people,n_invalid
 from psi_enterprise_private.education_quiz_responses a join psi_enterprise_private.participation_targets t on t.tenant_id=a.tenant_id and t.release_id=a.release_id and t.worker_id=a.worker_id
 where a.tenant_id=p_tenant and a.release_id=p_release and a.quiz_id=c.id and t.site_id=p_site;
 if n_invalid>0 then return base||jsonb_build_object('state','evidence_invalid');end if;
 -- Conservative pilot hold: another bound release in this tenant shares a worker or account.
 -- Includes expired/revoked and other-site releases; never exposes the overlapping identity/count.
 -- Does not erase previously viewed results or guarantee anonymization; operational policy approval required.
 if exists(
  select 1 from psi_enterprise_private.participation_targets a
  join psi_enterprise_private.participation_targets b on b.tenant_id=a.tenant_id and b.release_id<>a.release_id
    and (b.worker_id=a.worker_id or b.user_id=a.user_id)
  where a.tenant_id=p_tenant and a.release_id=p_release
 ) then return base||jsonb_build_object('state','suppressed');end if;
 -- Pilot policy: suppress all counts and score for small cohorts or extreme results.
 -- No group filters or live repeated score queries. Thresholds require privacy/measurement approval.
 if n_targets<10 or n_responses<10 or n_correct_people<5 or n_incorrect_people<5 or n_correct<5 or n_questions-n_correct<5 or (n_targets>n_responses and n_targets-n_responses<5)
 then return base||jsonb_build_object('state','suppressed');end if;
 return base||jsonb_build_object('state','available','quizId',c.id,'sourceHash',c.source_hash,
 'targetCount',n_targets,'responseCount',n_responses,'missingCount',n_targets-n_responses,
 'correctCount',n_correct,'questionCount',n_questions,
 'comprehensionPercent',round(100.0*n_correct/nullif(n_questions,0),1),
 'coveragePercent',round(100.0*n_responses/nullif(n_targets,0),1));
end $fn$;
revoke all on function psi_enterprise_private.quiz_comprehension_summary(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.quiz_comprehension_summary(uuid,uuid,uuid) to authenticated;
create function public.psi_enterprise_quiz_comprehension_summary(p_tenant uuid,p_site uuid,p_release uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_comprehension_summary(p_tenant,p_site,p_release) $fn$;
revoke all on function public.psi_enterprise_quiz_comprehension_summary(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_quiz_comprehension_summary(uuid,uuid,uuid) to authenticated;

-- PHASE 05-7C3C: executive/HQ operational review status, not a comprehension score.
-- Intentionally reads NO target/response rows. No cohort size, release identifiers or cross-site totals.
create function psi_enterprise_private.quiz_review_overview(p_audience text) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or p_audience is null or p_audience not in ('hq','executive') then raise exception 'Forbidden' using errcode='42501';end if;
 if not exists(select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())) then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 then raise exception 'Overview paused' using errcode='55000';end if;
 with eligible as materialized (
  select distinct i.tenant_id,i.site_id,t.name tenant_name,s.name site_name
  from psi_enterprise_private.scoped_accounts a join psi_enterprise_private.account_invites i on i.id=a.invite_id
  join public.psi_tenants t on t.id=i.tenant_id join public.psi_tenant_sites s on s.tenant_id=i.tenant_id and s.id=i.site_id
  where i.accepted_by=actor and i.work_role=p_audience and psi_enterprise_private.equipment_actor(i.tenant_id,i.site_id)=p_audience
 ), visible as materialized (
  select * from eligible v where not psi_creator_private.command_target_blocked(actor,v.tenant_id,v.site_id)
 ), statuses as (
  select v.tenant_id,v.site_id,v.tenant_name,v.site_name,
  case when exists (
   select 1 from psi_enterprise_private.participation_releases b
   join public.psi_tenant_education_releases r on r.tenant_id=b.tenant_id and r.id=b.release_id
   join public.psi_tenant_training_drafts d on d.tenant_id=r.tenant_id and d.id=r.draft_id and d.revision=r.draft_revision and d.worker_ids=r.worker_ids
   join psi_enterprise_private.education_quiz_sets q on q.tenant_id=r.tenant_id and q.release_id=r.id and q.source_hash=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex')
   join psi_enterprise_private.education_quiz_events e on e.tenant_id=q.tenant_id and e.release_id=q.release_id and e.quiz_id=q.id and e.action='approve' and e.actor_id<>q.author_id and e.occurred_at<=r.expires_at
   where b.tenant_id=v.tenant_id and b.site_id=v.site_id and not r.revoked and r.expires_at<=statement_timestamp()
   and not exists(select 1 from psi_enterprise_private.education_quiz_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.id and z.action='revoke')
  ) then 'review_candidate' else 'no_candidate' end review_state
  from visible v
 )
 select jsonb_build_object('audience',p_audience,'definitionVersion','quiz-review-v1-pilot','asOf',statement_timestamp(),
 'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.tenant_id,x.site_id) from (select * from statuses order by tenant_id,site_id limit 201)x),'[]'::jsonb)) into result;
 return result;
end $fn$;
revoke all on function psi_enterprise_private.quiz_review_overview(text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.quiz_review_overview(text) to authenticated;
create function public.psi_enterprise_quiz_review_overview(p_audience text) returns jsonb language sql stable security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_review_overview(p_audience) $fn$;
revoke all on function public.psi_enterprise_quiz_review_overview(text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_quiz_review_overview(text) to authenticated;

-- PHASE 05-7C3E: Korean scenario rubric authoring/review only; no worker assessment or score.
create table psi_enterprise_private.safety_scenario_sets(
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,id uuid not null,
 dimension text not null check(dimension in ('hazard-awareness','stop-work-sensitivity')),
 definition_version text not null default 'safety-scenario-v1-pilot' check(definition_version='safety-scenario-v1-pilot'),
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 rubric jsonb not null,rubric_hash text not null check(rubric_hash ~ '^[0-9a-f]{64}$'),
 author_id uuid not null references auth.users(id),created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,id),
 foreign key(tenant_id,site_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,site_id,release_id) on delete restrict
);
create table psi_enterprise_private.safety_scenario_events(
 tenant_id uuid not null,release_id uuid not null,scenario_id uuid not null,revision int not null,
 action text not null,actor_id uuid not null references auth.users(id),
 reason text not null check(char_length(btrim(reason)) between 10 and 1000),
 review_ref text not null check(char_length(btrim(review_ref)) between 5 and 300),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,scenario_id,revision),
 foreign key(tenant_id,release_id,scenario_id) references psi_enterprise_private.safety_scenario_sets(tenant_id,release_id,id) on delete restrict,
 check((revision=1 and action in ('approve','reject')) or (revision=2 and action='revoke'))
);
alter table psi_enterprise_private.safety_scenario_sets enable row level security;
alter table psi_enterprise_private.safety_scenario_sets force row level security;
alter table psi_enterprise_private.safety_scenario_events enable row level security;
alter table psi_enterprise_private.safety_scenario_events force row level security;
revoke all on psi_enterprise_private.safety_scenario_sets,psi_enterprise_private.safety_scenario_events from public,anon,authenticated,service_role;

-- One unique critical hazard OR one explicit stop-required decision per opportunity.
-- Review reference is an attestation/document reference, not verified expert accreditation.
create function psi_enterprise_private.validate_safety_scenario(p_dimension text,p_rubric jsonb) returns boolean
language plpgsql immutable set search_path='' as $fn$
declare v jsonb; k text; seen text[]:=array[]::text[]; prompts text[]:=array[]::text[]; opt jsonb; opts text[]; n int;
begin
 if p_dimension is null or p_dimension not in ('hazard-awareness','stop-work-sensitivity') or jsonb_typeof(p_rubric) is distinct from 'object' or octet_length(p_rubric::text)>50000 then return false;end if;
 if (select count(*) from jsonb_object_keys(p_rubric))<>5 or not(p_rubric ?& array['task','zone','sourceRef','scenario','opportunities']) then return false;end if;
 foreach k in array array['task','zone','sourceRef','scenario'] loop
  if jsonb_typeof(p_rubric->k) is distinct from 'string' or char_length(btrim(p_rubric->>k))<2 or char_length(p_rubric->>k)>(case when k='scenario' then 2000 else 300 end) then return false;end if;
 end loop;
 if jsonb_typeof(p_rubric->'opportunities') is distinct from 'array' then return false;end if;
 n:=jsonb_array_length(p_rubric->'opportunities');if n not between 1 and 20 then return false;end if;
 for v in select value from jsonb_array_elements(p_rubric->'opportunities') loop
  if jsonb_typeof(v) is distinct from 'object' then return false;end if;
  if (select count(*) from jsonb_object_keys(v))<>6 or not(v ?& array['code','criterion','prompt','choices','correctIndex','expectedAction']) then return false;end if;
  if jsonb_typeof(v->'code') is distinct from 'string' or (v->>'code') !~ '^[A-Z][A-Z0-9_-]{1,39}$' or v->>'code'=any(seen) then return false;end if;
  seen:=array_append(seen,v->>'code');
  foreach k in array array['criterion','prompt'] loop
   if jsonb_typeof(v->k) is distinct from 'string' or char_length(btrim(v->>k))<5 or char_length(v->>k)>500 then return false;end if;
  end loop;
  if btrim(v->>'prompt')=any(prompts) then return false;end if;prompts:=array_append(prompts,btrim(v->>'prompt'));
  if jsonb_typeof(v->'expectedAction') is distinct from 'string' or (v->>'expectedAction') is distinct from (case when p_dimension='hazard-awareness' then 'identify_critical_hazard' else 'stop_and_report' end) then return false;end if;
  if jsonb_typeof(v->'choices') is distinct from 'array' then return false;end if;
  if jsonb_array_length(v->'choices') not between 2 and 4 or jsonb_typeof(v->'correctIndex') is distinct from 'number' or v->>'correctIndex' !~ '^[0-3]$' then return false;end if;
  if (v->>'correctIndex')::int>=jsonb_array_length(v->'choices') then return false;end if;
  opts:=array[]::text[];
  for opt in select value from jsonb_array_elements(v->'choices') loop
   if jsonb_typeof(opt) is distinct from 'string' or char_length(btrim(opt#>>'{}')) not between 1 and 300 or btrim(opt#>>'{}')=any(opts) then return false;end if;
   opts:=array_append(opts,btrim(opt#>>'{}'));
  end loop;
 end loop;
 return true;
end $fn$;
revoke all on function psi_enterprise_private.validate_safety_scenario(text,jsonb) from public,anon,authenticated,service_role;
alter table psi_enterprise_private.safety_scenario_sets add constraint safety_scenario_rubric_shape check(psi_enterprise_private.validate_safety_scenario(dimension,rubric));
alter table psi_enterprise_private.safety_scenario_sets add constraint safety_scenario_rubric_digest check(rubric_hash=encode(pg_catalog.sha256(convert_to(rubric::text,'UTF8')),'hex'));

-- PHASE 05-7C3F3: minimal historical receipt-check audits. No rubric, answer, reason text or target identity.
create table psi_enterprise_private.safety_scenario_receipt_audits(
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,id uuid not null,
 actor_id uuid not null references auth.users(id),scenario_id uuid not null,
 dimension text not null check(dimension in ('hazard-awareness','stop-work-sensitivity')),
 action text not null check(action in ('submit','approve','reject','revoke')),
 mode text not null check(mode in ('self_exact','delegated_metadata')),
 purpose text not null check(purpose in ('self_recovery','ack_lost','access_revoked','release_expired','version_withdrawn')),
 rubric_hash text check(rubric_hash ~ '^[0-9a-f]{64}$'),
 outcome text not null check(outcome in ('received','not_confirmed')),
 received_at timestamptz,checked_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),
 foreign key(tenant_id,site_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,site_id,release_id) on delete restrict,
 check((outcome='received' and received_at is not null) or (outcome='not_confirmed' and received_at is null)),
 check((mode='self_exact' and purpose='self_recovery') or (mode='delegated_metadata' and purpose<>'self_recovery' and rubric_hash is not null))
);
alter table psi_enterprise_private.safety_scenario_receipt_audits enable row level security;
alter table psi_enterprise_private.safety_scenario_receipt_audits force row level security;
revoke all on psi_enterprise_private.safety_scenario_receipt_audits from public,anon,authenticated,service_role;

-- PHASE 05-7C3F3B: scoped, independently approved reviewer qualification evidence.
-- Evidence reference is an internal opaque reference, not a certificate image or identity number.
create table psi_enterprise_private.safety_scenario_reviewer_qualifications(
 tenant_id uuid not null,site_id uuid not null,id uuid not null,
 reviewer_id uuid not null references auth.users(id),
 dimension text not null check(dimension in ('hazard-awareness','stop-work-sensitivity')),
 evidence_ref text not null check(evidence_ref ~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$'),
 evidence_type text not null check(evidence_type in ('professional_credential','documented_competency')),
 expires_at timestamptz not null,created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict,
 check(expires_at>created_at and expires_at<=created_at+interval '366 days')
);
create table psi_enterprise_private.safety_scenario_reviewer_events(
 tenant_id uuid not null,qualification_id uuid not null,revision integer not null,
 actor_id uuid not null references auth.users(id),action text not null,
 reason_code text not null check(reason_code in ('evidence_verified','evidence_insufficient','qualification_withdrawn','scope_changed')),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,qualification_id,revision),
 foreign key(tenant_id,qualification_id) references psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,id) on delete restrict,
 check((revision=1 and ((action='approve' and reason_code='evidence_verified') or (action='reject' and reason_code='evidence_insufficient'))) or (revision=2 and action='revoke' and reason_code in ('qualification_withdrawn','scope_changed')))
);
alter table psi_enterprise_private.safety_scenario_reviewer_qualifications enable row level security;
alter table psi_enterprise_private.safety_scenario_reviewer_qualifications force row level security;
alter table psi_enterprise_private.safety_scenario_reviewer_events enable row level security;
alter table psi_enterprise_private.safety_scenario_reviewer_events force row level security;
revoke all on psi_enterprise_private.safety_scenario_reviewer_qualifications,psi_enterprise_private.safety_scenario_reviewer_events from public,anon,authenticated,service_role;
alter table psi_enterprise_private.safety_scenario_events add column qualification_id uuid;
alter table psi_enterprise_private.safety_scenario_events add foreign key(tenant_id,qualification_id) references psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,id) on delete restrict;
alter table psi_enterprise_private.safety_scenario_events add check((action in ('approve','reject') and qualification_id is not null) or (action='revoke' and qualification_id is null));

-- PHASE 05-7C3F3C2: durable hold on an immutable approved scenario version.
create table psi_enterprise_private.safety_scenario_recheck_holds(
 tenant_id uuid not null,release_id uuid not null,scenario_id uuid not null,
 approval_revision integer not null default 1 check(approval_revision=1),
 qualification_id uuid not null,actor_id uuid not null references auth.users(id),
 reason_code text not null check(reason_code in ('qualification_revoked','qualification_not_current')),
 held_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,scenario_id),
 foreign key(tenant_id,release_id,scenario_id,approval_revision) references psi_enterprise_private.safety_scenario_events(tenant_id,release_id,scenario_id,revision) on delete restrict,
 foreign key(tenant_id,qualification_id) references psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,id) on delete restrict
);
alter table psi_enterprise_private.safety_scenario_recheck_holds enable row level security;
alter table psi_enterprise_private.safety_scenario_recheck_holds force row level security;
revoke all on psi_enterprise_private.safety_scenario_recheck_holds from public,anon,authenticated,service_role;

create function psi_enterprise_private.safety_scenario_reviewer_admin(p_tenant uuid,p_site uuid,p_op text,p_id uuid,p_dimension text,p_evidence_ref text,p_evidence_type text,p_expires_at timestamptz,p_reason_code text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); q psi_enterprise_private.safety_scenario_reviewer_qualifications%rowtype; e psi_enterprise_private.safety_scenario_reviewer_events%rowtype; authority boolean;
begin
 if actor is null or p_tenant is null or p_site is null or p_op is null or p_op not in ('list','submit','approve','reject','revoke','hold-recheck') or (p_op not in ('list','hold-recheck') and p_id is null) then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from public.psi_tenant_sites s where s.tenant_id=p_tenant and s.id=p_site and s.active for share;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=actor and status='active' and role='owner') into authority;
 if p_op in ('approve','reject','hold-recheck') and not authority then raise exception 'Owner qualification decision required' using errcode='42501';end if;
 if p_op='hold-recheck' then
  if p_id is not null or p_dimension is not null or p_evidence_ref is not null or p_evidence_type is not null or p_expires_at is not null or p_reason_code is not null then raise exception 'Invalid recheck' using errcode='22023';end if;
  insert into psi_enterprise_private.safety_scenario_recheck_holds(tenant_id,release_id,scenario_id,qualification_id,actor_id,reason_code)
  select s.tenant_id,s.release_id,s.id,a.qualification_id,actor,'qualification_not_current'
  from psi_enterprise_private.safety_scenario_sets s
  join psi_enterprise_private.safety_scenario_events a on a.tenant_id=s.tenant_id and a.release_id=s.release_id and a.scenario_id=s.id and a.action='approve'
  where s.tenant_id=p_tenant and s.site_id=p_site
   and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=s.tenant_id and z.release_id=s.release_id and z.scenario_id=s.id and z.action='revoke')
   and not psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,s.dimension,a.actor_id,a.qualification_id)
  on conflict(tenant_id,release_id,scenario_id) do nothing;
  return jsonb_build_object('siteId',p_site,'state','held','heldCount',(select count(*) from psi_enterprise_private.safety_scenario_recheck_holds h join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=h.tenant_id and s.release_id=h.release_id and s.id=h.scenario_id where s.tenant_id=p_tenant and s.site_id=p_site and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=s.tenant_id and z.release_id=s.release_id and z.scenario_id=s.id and z.action='revoke')));
 end if;
 if p_op='list' then
  if p_id is not null or p_dimension is not null or p_evidence_ref is not null or p_evidence_type is not null or p_expires_at is not null or p_reason_code is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('siteId',p_site,'definitionVersion','scenario-reviewer-v1-pilot','canDecide',authority,'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select a.id,a.reviewer_id,a.dimension,a.evidence_ref,a.evidence_type,a.expires_at,a.created_at,(a.reviewer_id=actor) own_submission,
   case when ev.action='revoke' then 'revoke' when ev.action='reject' then 'reject' when a.expires_at<=clock_timestamp() then 'expired' else coalesce(ev.action,'pending') end state
   from psi_enterprise_private.safety_scenario_reviewer_qualifications a left join lateral(select action from psi_enterprise_private.safety_scenario_reviewer_events where tenant_id=a.tenant_id and qualification_id=a.id order by revision desc limit 1) ev on true
   where a.tenant_id=p_tenant and a.site_id=p_site and (authority or a.reviewer_id=actor) order by a.created_at desc,a.id limit 501)x),'[]'::jsonb));
 end if;
 select * into q from psi_enterprise_private.safety_scenario_reviewer_qualifications where tenant_id=p_tenant and id=p_id;
 if p_op='submit' then
  if p_dimension is null or p_dimension not in ('hazard-awareness','stop-work-sensitivity') or p_evidence_ref is null or p_evidence_ref !~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$' or p_evidence_type is null or p_evidence_type not in ('professional_credential','documented_competency') or p_expires_at is null or p_reason_code is not null then raise exception 'Invalid evidence' using errcode='22023';end if;
  if q.id is not null then
   if q.reviewer_id<>actor or q.site_id<>p_site or q.dimension<>p_dimension or q.evidence_ref<>p_evidence_ref or q.evidence_type<>p_evidence_type or q.expires_at<>p_expires_at then raise exception 'Conflict' using errcode='23505';end if;
  else
   if p_expires_at<=clock_timestamp() or p_expires_at>clock_timestamp()+interval '365 days' then raise exception 'Invalid expiry' using errcode='22023';end if;
   if (select count(*) from psi_enterprise_private.safety_scenario_reviewer_qualifications where tenant_id=p_tenant and site_id=p_site)>=500 then raise exception 'Limit' using errcode='23514';end if;
   insert into psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,site_id,id,reviewer_id,dimension,evidence_ref,evidence_type,expires_at) values(p_tenant,p_site,p_id,actor,p_dimension,p_evidence_ref,p_evidence_type,p_expires_at);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted');
 end if;
 if q.id is null or q.site_id<>p_site or (not authority and q.reviewer_id<>actor) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_dimension is not null or p_evidence_ref is not null or p_evidence_type is not null or p_expires_at is not null or p_reason_code is null or not ((p_op='approve' and p_reason_code='evidence_verified') or (p_op='reject' and p_reason_code='evidence_insufficient') or (p_op='revoke' and p_reason_code in ('qualification_withdrawn','scope_changed'))) then raise exception 'Invalid review' using errcode='22023';end if;
 if p_op in ('approve','reject') and q.reviewer_id=actor then raise exception 'Independent qualification review required' using errcode='42501';end if;
 select * into e from psi_enterprise_private.safety_scenario_reviewer_events where tenant_id=p_tenant and qualification_id=p_id order by revision desc limit 1;
 if e.action=p_op and e.actor_id=actor and e.reason_code=p_reason_code then return jsonb_build_object('id',p_id,'state',p_op);end if;
 if (p_op in ('approve','reject') and e.revision is not null) or (p_op='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_op='approve' then
  if q.expires_at<=clock_timestamp() then raise exception 'Expired' using errcode='42501';end if;
  perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
   join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
   where g.tenant_id=p_tenant and g.user_id=q.reviewer_id and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
  if not found or psi_creator_private.command_target_blocked(q.reviewer_id,p_tenant,p_site) then raise exception 'Reviewer inactive' using errcode='42501';end if;
  if exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_qualifications x join psi_enterprise_private.safety_scenario_reviewer_events a on a.tenant_id=x.tenant_id and a.qualification_id=x.id and a.action='approve' where x.tenant_id=p_tenant and x.site_id=p_site and x.reviewer_id=q.reviewer_id and x.dimension=q.dimension and x.id<>q.id and x.expires_at>clock_timestamp() and not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=x.tenant_id and z.qualification_id=x.id and z.action='revoke')) then raise exception 'Withdraw prior qualification first' using errcode='40001';end if;
 end if;
 insert into psi_enterprise_private.safety_scenario_reviewer_events(tenant_id,qualification_id,revision,actor_id,action,reason_code) values(p_tenant,p_id,case when p_op='revoke' then 2 else 1 end,actor,p_op,p_reason_code);
 if p_op='revoke' then
  insert into psi_enterprise_private.safety_scenario_recheck_holds(tenant_id,release_id,scenario_id,qualification_id,actor_id,reason_code)
  select s.tenant_id,s.release_id,s.id,a.qualification_id,actor,'qualification_revoked'
  from psi_enterprise_private.safety_scenario_sets s join psi_enterprise_private.safety_scenario_events a on a.tenant_id=s.tenant_id and a.release_id=s.release_id and a.scenario_id=s.id and a.action='approve'
  where s.tenant_id=p_tenant and s.site_id=p_site and a.qualification_id=p_id
   and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=s.tenant_id and z.release_id=s.release_id and z.scenario_id=s.id and z.action='revoke')
  on conflict(tenant_id,release_id,scenario_id) do nothing;
 end if;
 return jsonb_build_object('id',p_id,'state',p_op);
end $fn$;
revoke all on function psi_enterprise_private.safety_scenario_reviewer_admin(uuid,uuid,text,uuid,text,text,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.safety_scenario_reviewer_admin(uuid,uuid,text,uuid,text,text,text,timestamptz,text) to authenticated;
create function public.psi_enterprise_safety_scenario_reviewer_admin(p_tenant uuid,p_site uuid,p_op text,p_id uuid default null,p_dimension text default null,p_evidence_ref text default null,p_evidence_type text default null,p_expires_at timestamptz default null,p_reason_code text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_scenario_reviewer_admin(p_tenant,p_site,p_op,p_id,p_dimension,p_evidence_ref,p_evidence_type,p_expires_at,p_reason_code) $fn$;
revoke all on function public.psi_enterprise_safety_scenario_reviewer_admin(uuid,uuid,text,uuid,text,text,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_safety_scenario_reviewer_admin(uuid,uuid,text,uuid,text,text,text,timestamptz,text) to authenticated;

-- Current eligibility is separate from immutable historical approval evidence.
create function psi_enterprise_private.scenario_qualification_current(p_tenant uuid,p_site uuid,p_dimension text,p_reviewer uuid,p_qualification uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(
  select 1 from psi_enterprise_private.safety_scenario_reviewer_qualifications q
  join psi_enterprise_private.safety_scenario_reviewer_events a on a.tenant_id=q.tenant_id and a.qualification_id=q.id and a.action='approve' and a.actor_id<>q.reviewer_id
  join public.psi_enterprise_provisioners g on g.tenant_id=q.tenant_id and g.user_id=q.reviewer_id and g.active
  join public.psi_tenant_memberships m on m.tenant_id=g.tenant_id and m.user_id=g.user_id and m.status='active' and m.role in ('owner','admin')
  join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())
  where q.tenant_id=p_tenant and q.site_id=p_site and q.dimension=p_dimension and q.reviewer_id=p_reviewer
   and (p_qualification is null or q.id=p_qualification) and q.expires_at>statement_timestamp()
   and not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=q.tenant_id and z.qualification_id=q.id and z.action='revoke')
   and not psi_creator_private.command_target_blocked(q.reviewer_id,p_tenant,p_site)
 )
$fn$;
revoke all on function psi_enterprise_private.scenario_qualification_current(uuid,uuid,text,uuid,uuid) from public,anon,authenticated,service_role;

create function psi_enterprise_private.safety_scenario_admin(p_tenant uuid,p_site uuid,p_release uuid,p_op text,p_id uuid,p_dimension text,p_source text,p_rubric jsonb default null,p_reason text default null,p_review_ref text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); r public.psi_tenant_education_releases%rowtype; c psi_enterprise_private.safety_scenario_sets%rowtype; e psi_enterprise_private.safety_scenario_events%rowtype; h text; rh text; receipt_result jsonb; qualification uuid;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null or p_op is null or p_op not in ('list','submit','read','approve','reject','revoke','receipt-submit','receipt-approve','receipt-reject','receipt-revoke') or (p_op<>'list' and (p_id is null or p_dimension is null or p_dimension not in ('hazard-awareness','stop-work-sensitivity'))) then raise exception 'Invalid or forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 select x.* into r from public.psi_tenant_education_releases x join psi_enterprise_private.participation_releases b on b.tenant_id=x.tenant_id and b.release_id=x.id
 join public.psi_tenant_sites s on s.tenant_id=b.tenant_id and s.id=b.site_id and s.active
 where x.tenant_id=p_tenant and x.id=p_release and b.site_id=p_site for share of x,s,b;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 h:=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex');
 if p_op='list' then
  if p_id is not null or p_dimension is not null or p_source is not null or p_rubric is not null or p_reason is not null or p_review_ref is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('releaseId',p_release,'siteId',p_site,'definitionVersion','safety-scenario-v1-pilot','sourceHash',h,'sourceTextKo',r.source_text_ko,'expiresAt',r.expires_at,'revoked',r.revoked,'assessmentEnabled',false,'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select q.id,q.dimension,q.rubric_hash,q.created_at,(q.author_id=actor) own_submission,coalesce(ev.action,'pending') state,jsonb_array_length(q.rubric->'opportunities') opportunity_count,
   case when ev.action='approve' then case when ev.qualification_id is not null and psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,q.dimension,ev.actor_id,ev.qualification_id) and not exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h where h.tenant_id=q.tenant_id and h.release_id=q.release_id and h.scenario_id=q.id) then 'current' else 'recheck_required' end else 'not_applicable' end review_status,
   (coalesce(ev.action,'pending')='pending' and q.author_id<>actor and psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,q.dimension,actor,null)) can_review
   from psi_enterprise_private.safety_scenario_sets q left join lateral(select action,actor_id,qualification_id from psi_enterprise_private.safety_scenario_events where tenant_id=q.tenant_id and release_id=q.release_id and scenario_id=q.id order by revision desc limit 1) ev on true
   where q.tenant_id=p_tenant and q.release_id=p_release and q.site_id=p_site and q.source_hash=h order by q.created_at desc,q.id limit 101)x),'[]'::jsonb));
 end if;
 if p_source is distinct from h then raise exception 'Source conflict' using errcode='40001';end if;
 if p_op in ('submit','approve') then
  if r.revoked or r.expires_at<=clock_timestamp() or not exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=r.created_by and status='active' and role in ('owner','admin')) then raise exception 'Forbidden' using errcode='42501';end if;
  perform 1 from public.psi_tenant_training_drafts where tenant_id=p_tenant and id=r.draft_id and revision=r.draft_revision and worker_ids=r.worker_ids for share;
  if not found then raise exception 'Source conflict' using errcode='40001';end if;
 end if;
 select * into c from psi_enterprise_private.safety_scenario_sets where tenant_id=p_tenant and release_id=p_release and id=p_id;
 -- Read-only reconciliation of the caller's own exact historical operation.
 -- No bypass of account, site, source or central access controls. Never reopens a release.
 if p_op in ('receipt-submit','receipt-approve','receipt-reject','receipt-revoke') then
  if p_op='receipt-submit' then
   if p_reason is not null or p_review_ref is not null or not psi_enterprise_private.validate_safety_scenario(p_dimension,p_rubric) then raise exception 'Invalid receipt input' using errcode='22023';end if;
  else
   if p_rubric is not null or p_reason is null or char_length(btrim(p_reason)) not between 10 and 1000 or p_review_ref is null or char_length(btrim(p_review_ref)) not between 5 and 300 then raise exception 'Invalid receipt input' using errcode='22023';end if;
  end if;
  if (select count(*) from psi_enterprise_private.safety_scenario_receipt_audits where tenant_id=p_tenant)>=100000 then raise exception 'Audit limit' using errcode='23514';end if;
  receipt_result:=jsonb_build_object('id',p_id,'action',substr(p_op,9),'state','not_confirmed');
  if c.id is not null and c.site_id=p_site and c.dimension=p_dimension and c.source_hash=h and c.rubric_hash=encode(pg_catalog.sha256(convert_to(c.rubric::text,'UTF8')),'hex') and psi_enterprise_private.validate_safety_scenario(c.dimension,c.rubric) then
   if p_op='receipt-submit' then
    if c.author_id=actor and c.rubric=p_rubric then receipt_result:=jsonb_build_object('id',p_id,'action','submit','state','received','rubricHash',c.rubric_hash,'receivedAt',c.created_at);end if;
   else
    select * into e from psi_enterprise_private.safety_scenario_events where tenant_id=p_tenant and release_id=p_release and scenario_id=p_id and action=substr(p_op,9) and actor_id=actor and reason=btrim(p_reason) and review_ref=btrim(p_review_ref);
    if found then receipt_result:=jsonb_build_object('id',p_id,'action',e.action,'state','received','rubricHash',c.rubric_hash,'receivedAt',e.occurred_at);end if;
   end if;
  end if;
  insert into psi_enterprise_private.safety_scenario_receipt_audits(tenant_id,site_id,release_id,id,actor_id,scenario_id,dimension,action,mode,purpose,rubric_hash,outcome,received_at)
  values(p_tenant,p_site,p_release,gen_random_uuid(),actor,p_id,p_dimension,substr(p_op,9),'self_exact','self_recovery',receipt_result->>'rubricHash',receipt_result->>'state',(receipt_result->>'receivedAt')::timestamptz);
  return receipt_result;
 end if;
 if p_op='submit' then
  if p_reason is not null or p_review_ref is not null or not psi_enterprise_private.validate_safety_scenario(p_dimension,p_rubric) then raise exception 'Invalid rubric' using errcode='22023';end if;
  rh:=encode(pg_catalog.sha256(convert_to(p_rubric::text,'UTF8')),'hex');
  if c.id is not null then
   if c.site_id<>p_site or c.dimension<>p_dimension or c.source_hash<>h or c.author_id<>actor or c.rubric is distinct from p_rubric or c.rubric_hash<>rh then raise exception 'Conflict' using errcode='23505';end if;
  else
   if (select count(*) from psi_enterprise_private.safety_scenario_sets where tenant_id=p_tenant and release_id=p_release)>=100 then raise exception 'Limit' using errcode='23514';end if;
   insert into psi_enterprise_private.safety_scenario_sets(tenant_id,site_id,release_id,id,dimension,source_hash,rubric,rubric_hash,author_id) values(p_tenant,p_site,p_release,p_id,p_dimension,h,p_rubric,rh,actor);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted','rubricHash',rh);
 end if;
 if c.id is null or c.site_id<>p_site or c.dimension<>p_dimension or c.source_hash<>h then raise exception 'Forbidden' using errcode='42501';end if;
 if c.rubric_hash is distinct from encode(pg_catalog.sha256(convert_to(c.rubric::text,'UTF8')),'hex') or not psi_enterprise_private.validate_safety_scenario(c.dimension,c.rubric) then raise exception 'Invalid evidence' using errcode='40001';end if;
 select * into e from psi_enterprise_private.safety_scenario_events where tenant_id=p_tenant and release_id=p_release and scenario_id=p_id order by revision desc limit 1;
 if p_op='read' then
  if p_rubric is not null or p_reason is not null or p_review_ref is not null then raise exception 'Invalid' using errcode='22023';end if;
  return jsonb_build_object('id',p_id,'dimension',c.dimension,'definitionVersion',c.definition_version,'sourceHash',h,'rubricHash',c.rubric_hash,'rubric',c.rubric,'state',coalesce(e.action,'pending'),'ownSubmission',c.author_id=actor,'reviewReference',e.review_ref,'reviewReason',e.reason,'opportunityCount',jsonb_array_length(c.rubric->'opportunities'),'assessmentEnabled',false,
   'reviewStatus',case when e.action='approve' then case when e.qualification_id is not null and psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,c.dimension,e.actor_id,e.qualification_id) and not exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h where h.tenant_id=c.tenant_id and h.release_id=c.release_id and h.scenario_id=c.id) then 'current' else 'recheck_required' end else 'not_applicable' end,
   'canReview',(coalesce(e.action,'pending')='pending' and c.author_id<>actor and psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,c.dimension,actor,null)));
 end if;
 if p_rubric is not null or p_reason is null or char_length(btrim(p_reason)) not between 10 and 1000 or p_review_ref is null or char_length(btrim(p_review_ref)) not between 5 and 300 then raise exception 'Invalid review' using errcode='22023';end if;
 if p_op in ('approve','reject') and c.author_id=actor then raise exception 'Independent review required' using errcode='42501';end if;
 if e.action=p_op and e.actor_id=actor and e.reason=btrim(p_reason) and e.review_ref=btrim(p_review_ref) then return jsonb_build_object('id',p_id,'state',p_op,'rubricHash',c.rubric_hash);end if;
 if (p_op in ('approve','reject') and e.revision is not null) or (p_op='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_op in ('approve','reject') then
  if not psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,p_dimension,actor,null) then raise exception 'Active independent reviewer qualification required' using errcode='42501';end if;
  select q.id into qualification from psi_enterprise_private.safety_scenario_reviewer_qualifications q
  join psi_enterprise_private.safety_scenario_reviewer_events a on a.tenant_id=q.tenant_id and a.qualification_id=q.id and a.action='approve' and a.actor_id<>actor
  where q.tenant_id=p_tenant and q.site_id=p_site and q.reviewer_id=actor and q.dimension=p_dimension and q.expires_at>clock_timestamp()
   and not exists(select 1 from psi_enterprise_private.safety_scenario_reviewer_events z where z.tenant_id=q.tenant_id and z.qualification_id=q.id and z.action='revoke')
  order by q.created_at desc,q.id limit 1;
  if qualification is null then raise exception 'Active independent reviewer qualification required' using errcode='42501';end if;
 end if;
 if p_op='approve' and exists(select 1 from psi_enterprise_private.safety_scenario_sets s join psi_enterprise_private.safety_scenario_events a on a.tenant_id=s.tenant_id and a.release_id=s.release_id and a.scenario_id=s.id and a.action='approve'
 where s.tenant_id=p_tenant and s.release_id=p_release and s.dimension=p_dimension and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=s.tenant_id and z.release_id=s.release_id and z.scenario_id=s.id and z.action='revoke')) then raise exception 'Withdraw prior approved rubric first' using errcode='40001';end if;
 insert into psi_enterprise_private.safety_scenario_events(tenant_id,release_id,scenario_id,revision,action,actor_id,reason,review_ref,qualification_id) values(p_tenant,p_release,p_id,case when p_op='revoke' then 2 else 1 end,p_op,actor,btrim(p_reason),btrim(p_review_ref),qualification);
 return jsonb_build_object('id',p_id,'state',p_op,'rubricHash',c.rubric_hash);
end $fn$;
revoke all on function psi_enterprise_private.safety_scenario_admin(uuid,uuid,uuid,text,uuid,text,text,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.safety_scenario_admin(uuid,uuid,uuid,text,uuid,text,text,jsonb,text,text) to authenticated;
create function public.psi_enterprise_safety_scenario_admin(p_tenant uuid,p_site uuid,p_release uuid,p_op text,p_id uuid,p_dimension text,p_source text,p_rubric jsonb default null,p_reason text default null,p_review_ref text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,p_op,p_id,p_dimension,p_source,p_rubric,p_reason,p_review_ref) $fn$;
revoke all on function public.psi_enterprise_safety_scenario_admin(uuid,uuid,uuid,text,uuid,text,text,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_safety_scenario_admin(uuid,uuid,uuid,text,uuid,text,text,jsonb,text,text) to authenticated;

-- Delegated metadata-only check: never confirms another person's exact local request.
create function psi_enterprise_private.safety_scenario_receipt_check(p_tenant uuid,p_site uuid,p_release uuid,p_audit uuid,p_scenario uuid,p_dimension text,p_action text,p_hash text,p_purpose text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); a psi_enterprise_private.safety_scenario_receipt_audits%rowtype; receipt_at timestamptz;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null or p_audit is null or p_scenario is null or p_dimension is null or p_dimension not in ('hazard-awareness','stop-work-sensitivity') or p_action is null or p_action not in ('submit','approve','reject','revoke') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_purpose is null or p_purpose not in ('ack_lost','access_revoked','release_expired','version_withdrawn') then raise exception 'Invalid or forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from psi_enterprise_private.participation_releases b join public.psi_tenant_sites s on s.tenant_id=b.tenant_id and s.id=b.site_id and s.active
 where b.tenant_id=p_tenant and b.site_id=p_site and b.release_id=p_release for share of b,s;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select * into a from psi_enterprise_private.safety_scenario_receipt_audits where tenant_id=p_tenant and id=p_audit;
 if found then
  if a.mode<>'delegated_metadata' or a.actor_id<>actor or a.site_id<>p_site or a.release_id<>p_release or a.scenario_id<>p_scenario or a.dimension<>p_dimension or a.action<>p_action or a.rubric_hash<>p_hash or a.purpose<>p_purpose then raise exception 'Conflict' using errcode='23505';end if;
 else
  if (select count(*) from psi_enterprise_private.safety_scenario_receipt_audits where tenant_id=p_tenant)>=100000 then raise exception 'Audit limit' using errcode='23514';end if;
  select case when p_action='submit' then q.created_at else e.occurred_at end into receipt_at
  from psi_enterprise_private.safety_scenario_sets q
  left join psi_enterprise_private.safety_scenario_events e on e.tenant_id=q.tenant_id and e.release_id=q.release_id and e.scenario_id=q.id and e.action=p_action
  where q.tenant_id=p_tenant and q.site_id=p_site and q.release_id=p_release and q.id=p_scenario and q.dimension=p_dimension and q.rubric_hash=p_hash
   and q.rubric_hash=encode(pg_catalog.sha256(convert_to(q.rubric::text,'UTF8')),'hex') and psi_enterprise_private.validate_safety_scenario(q.dimension,q.rubric);
  insert into psi_enterprise_private.safety_scenario_receipt_audits(tenant_id,site_id,release_id,id,actor_id,scenario_id,dimension,action,mode,purpose,rubric_hash,outcome,received_at)
  values(p_tenant,p_site,p_release,p_audit,actor,p_scenario,p_dimension,p_action,'delegated_metadata',p_purpose,p_hash,case when receipt_at is null then 'not_confirmed' else 'received' end,receipt_at) returning * into a;
 end if;
 return jsonb_build_object('auditId',a.id,'scenarioId',a.scenario_id,'action',a.action,'state',a.outcome,'receivedAt',a.received_at,'checkedAt',a.checked_at,'verification','metadata_only');
end $fn$;
revoke all on function psi_enterprise_private.safety_scenario_receipt_check(uuid,uuid,uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.safety_scenario_receipt_check(uuid,uuid,uuid,uuid,uuid,text,text,text,text) to authenticated;
create function public.psi_enterprise_safety_scenario_receipt_check(p_tenant uuid,p_site uuid,p_release uuid,p_audit uuid,p_scenario uuid,p_dimension text,p_action text,p_hash text,p_purpose text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_scenario_receipt_check(p_tenant,p_site,p_release,p_audit,p_scenario,p_dimension,p_action,p_hash,p_purpose) $fn$;
revoke all on function public.psi_enterprise_safety_scenario_receipt_check(uuid,uuid,uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_safety_scenario_receipt_check(uuid,uuid,uuid,uuid,uuid,text,text,text,text) to authenticated;

-- PHASE 05-7C3F3C2B: qualification receipt evidence independent of current qualification state.
create table psi_enterprise_private.safety_scenario_qualification_audits(
 tenant_id uuid not null,site_id uuid not null,id uuid not null,actor_id uuid not null references auth.users(id),
 qualification_id uuid not null,action text not null check(action in ('submit','approve','reject','revoke')),
 mode text not null check(mode in ('self_exact','metadata_only')),
 purpose text not null check(purpose in ('self_recovery','ack_lost','access_revoked','qualification_changed')),
 outcome text not null check(outcome in ('received','not_confirmed')),received_at timestamptz,checked_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),
 foreign key(tenant_id,site_id) references public.psi_tenant_sites(tenant_id,id) on delete restrict,
 check((outcome='received' and received_at is not null) or (outcome='not_confirmed' and received_at is null)),
 check((mode='self_exact' and purpose='self_recovery') or (mode='metadata_only' and purpose<>'self_recovery')),
 check(received_at is null or received_at<=checked_at)
);
alter table psi_enterprise_private.safety_scenario_qualification_audits enable row level security;
alter table psi_enterprise_private.safety_scenario_qualification_audits force row level security;
revoke all on psi_enterprise_private.safety_scenario_qualification_audits from public,anon,authenticated,service_role;
create function psi_enterprise_private.safety_scenario_qualification_receipt(p_tenant uuid,p_site uuid,p_id uuid,p_action text,p_mode text,p_audit uuid,p_purpose text,p_dimension text,p_evidence_ref text,p_evidence_type text,p_expires_at timestamptz,p_reason_code text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); owner_authority boolean; a psi_enterprise_private.safety_scenario_qualification_audits%rowtype; received timestamptz;
begin
 if actor is null or p_tenant is null or p_site is null or p_id is null or p_action is null or p_action not in ('submit','approve','reject','revoke') or p_mode is null or p_mode not in ('self_exact','metadata_only') then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from public.psi_tenant_sites s where s.tenant_id=p_tenant and s.id=p_site and s.active for share;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=actor and status='active' and role='owner') into owner_authority;
 if p_mode='metadata_only' then
  if not owner_authority then raise exception 'Owner required' using errcode='42501';end if;
  if p_audit is null or p_purpose is null or p_purpose not in ('ack_lost','access_revoked','qualification_changed') or p_dimension is not null or p_evidence_ref is not null or p_evidence_type is not null or p_expires_at is not null or p_reason_code is not null then raise exception 'Invalid metadata check' using errcode='22023';end if;
  select * into a from psi_enterprise_private.safety_scenario_qualification_audits where tenant_id=p_tenant and id=p_audit;
  if found then
   if a.mode<>p_mode or a.actor_id<>actor or a.site_id<>p_site or a.qualification_id<>p_id or a.action<>p_action or a.purpose<>p_purpose then raise exception 'Audit conflict' using errcode='23505';end if;
   return jsonb_build_object('auditId',a.id,'qualificationId',a.qualification_id,'action',a.action,'verification',a.mode,'state',a.outcome,'receivedAt',a.received_at,'checkedAt',a.checked_at);
  end if;
  select case when p_action='submit' then q.created_at else e.occurred_at end into received
  from psi_enterprise_private.safety_scenario_reviewer_qualifications q left join psi_enterprise_private.safety_scenario_reviewer_events e on e.tenant_id=q.tenant_id and e.qualification_id=q.id and e.action=p_action
  where q.tenant_id=p_tenant and q.site_id=p_site and q.id=p_id;
 else
  if p_audit is not null or p_purpose is distinct from 'self_recovery' then raise exception 'Invalid exact check' using errcode='22023';end if;
  if p_action='submit' then
   if p_dimension is null or p_dimension not in ('hazard-awareness','stop-work-sensitivity') or p_evidence_ref is null or p_evidence_ref !~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$' or p_evidence_type is null or p_evidence_type not in ('professional_credential','documented_competency') or p_expires_at is null or p_reason_code is not null then raise exception 'Invalid exact check' using errcode='22023';end if;
   select q.created_at into received from psi_enterprise_private.safety_scenario_reviewer_qualifications q
   where q.tenant_id=p_tenant and q.site_id=p_site and q.id=p_id and q.reviewer_id=actor and q.dimension=p_dimension and q.evidence_ref=p_evidence_ref and q.evidence_type=p_evidence_type and q.expires_at=p_expires_at;
  else
   if p_dimension is not null or p_evidence_ref is not null or p_evidence_type is not null or p_expires_at is not null or p_reason_code is null or not ((p_action='approve' and p_reason_code='evidence_verified') or (p_action='reject' and p_reason_code='evidence_insufficient') or (p_action='revoke' and p_reason_code in ('qualification_withdrawn','scope_changed'))) then raise exception 'Invalid exact check' using errcode='22023';end if;
   -- Current owner-only decision and self-only visibility boundaries remain in force.
   if p_action in ('approve','reject') and not owner_authority then raise exception 'Owner required' using errcode='42501';end if;
   select e.occurred_at into received from psi_enterprise_private.safety_scenario_reviewer_qualifications q join psi_enterprise_private.safety_scenario_reviewer_events e on e.tenant_id=q.tenant_id and e.qualification_id=q.id
   where q.tenant_id=p_tenant and q.site_id=p_site and q.id=p_id and (owner_authority or q.reviewer_id=actor) and e.actor_id=actor and e.action=p_action and e.reason_code=p_reason_code;
  end if;
 end if;
 if (select count(*) from psi_enterprise_private.safety_scenario_qualification_audits where tenant_id=p_tenant)>=100000 then raise exception 'Audit limit' using errcode='23514';end if;
 insert into psi_enterprise_private.safety_scenario_qualification_audits(tenant_id,site_id,id,actor_id,qualification_id,action,mode,purpose,outcome,received_at)
 values(p_tenant,p_site,coalesce(p_audit,gen_random_uuid()),actor,p_id,p_action,p_mode,p_purpose,case when received is null then 'not_confirmed' else 'received' end,received) returning * into a;
 return jsonb_build_object('auditId',a.id,'qualificationId',a.qualification_id,'action',a.action,'verification',a.mode,'state',a.outcome,'receivedAt',a.received_at,'checkedAt',a.checked_at);
end $fn$;
revoke all on function psi_enterprise_private.safety_scenario_qualification_receipt(uuid,uuid,uuid,text,text,uuid,text,text,text,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.safety_scenario_qualification_receipt(uuid,uuid,uuid,text,text,uuid,text,text,text,text,timestamptz,text) to authenticated;
create function public.psi_enterprise_safety_scenario_qualification_receipt(p_tenant uuid,p_site uuid,p_id uuid,p_action text,p_mode text,p_audit uuid,p_purpose text,p_dimension text,p_evidence_ref text,p_evidence_type text,p_expires_at timestamptz,p_reason_code text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.safety_scenario_qualification_receipt(p_tenant,p_site,p_id,p_action,p_mode,p_audit,p_purpose,p_dimension,p_evidence_ref,p_evidence_type,p_expires_at,p_reason_code) $fn$;
revoke all on function public.psi_enterprise_safety_scenario_qualification_receipt(uuid,uuid,uuid,text,text,uuid,text,text,text,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_safety_scenario_qualification_receipt(uuid,uuid,uuid,text,text,uuid,text,text,text,text,timestamptz,text) to authenticated;

-- PHASE 05-7C3F3D1: immutable localized scenario evidence; no worker-facing grants or scoring.
create table psi_enterprise_private.safety_scenario_localizations(
 tenant_id uuid not null,release_id uuid not null,scenario_id uuid not null,id uuid not null,
 language text not null check(language in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn')),
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 rubric_hash text not null check(rubric_hash ~ '^[0-9a-f]{64}$'),
 translation_id uuid not null,translation_hash text not null check(translation_hash ~ '^[0-9a-f]{64}$'),
 localized jsonb not null,localized_hash text not null check(localized_hash=encode(pg_catalog.sha256(convert_to(localized::text,'UTF8')),'hex')),
 author_id uuid not null references auth.users(id),created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,scenario_id,id),
 foreign key(tenant_id,release_id,scenario_id) references psi_enterprise_private.safety_scenario_sets(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,translation_id) references psi_enterprise_private.education_translation_candidates(tenant_id,release_id,id) on delete restrict
);
create table psi_enterprise_private.safety_scenario_localization_events(
 tenant_id uuid not null,release_id uuid not null,scenario_id uuid not null,localization_id uuid not null,revision int not null,
 action text not null,actor_id uuid not null references auth.users(id),
 qualification_id uuid,language_evidence_ref text,
 reason_code text not null check(reason_code in ('equivalence_verified','equivalence_insufficient','version_withdrawn')),
 occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,scenario_id,localization_id,revision),
 foreign key(tenant_id,release_id,scenario_id,localization_id) references psi_enterprise_private.safety_scenario_localizations(tenant_id,release_id,scenario_id,id) on delete restrict,
 foreign key(tenant_id,qualification_id) references psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,id) on delete restrict,
 check((revision=1 and qualification_id is not null and language_evidence_ref is not null and language_evidence_ref ~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$' and ((action='approve' and reason_code='equivalence_verified') or (action='reject' and reason_code='equivalence_insufficient'))) or
 (revision=2 and action='revoke' and reason_code='version_withdrawn' and qualification_id is null and language_evidence_ref is null))
);
alter table psi_enterprise_private.safety_scenario_localizations enable row level security;
alter table psi_enterprise_private.safety_scenario_localizations force row level security;
alter table psi_enterprise_private.safety_scenario_localization_events enable row level security;
alter table psi_enterprise_private.safety_scenario_localization_events force row level security;
revoke all on psi_enterprise_private.safety_scenario_localizations,psi_enterprise_private.safety_scenario_localization_events from public,anon,authenticated,service_role;

create function psi_enterprise_private.validate_scenario_localization(p_rubric jsonb,p_localized jsonb) returns boolean
language plpgsql immutable set search_path='' as $fn$
declare k text;v jsonb;o jsonb;i int:=0;j int;choice jsonb;prompts text[]:=array[]::text[];opts text[];
begin
 if jsonb_typeof(p_rubric) is distinct from 'object' or jsonb_typeof(p_rubric->'opportunities') is distinct from 'array' or jsonb_typeof(p_localized) is distinct from 'object' or octet_length(p_localized::text)>50000 then return false;end if;
 if not(p_localized ?& array['task','zone','scenario','opportunities']) or (p_localized-array['task','zone','scenario','opportunities'])<>'{}'::jsonb then return false;end if;
 foreach k in array array['task','zone','scenario'] loop
  if jsonb_typeof(p_localized->k) is distinct from 'string' or char_length(btrim(p_localized->>k))<2 or char_length(p_localized->>k)>(case when k='scenario' then 2000 else 300 end) then return false;end if;
 end loop;
 if jsonb_typeof(p_localized->'opportunities') is distinct from 'array' then return false;end if;
 if jsonb_array_length(p_localized->'opportunities')<>jsonb_array_length(p_rubric->'opportunities') or jsonb_array_length(p_localized->'opportunities') not between 1 and 20 then return false;end if;
 for v in select value from jsonb_array_elements(p_localized->'opportunities') loop
  o:=p_rubric->'opportunities'->i;
  if jsonb_typeof(v) is distinct from 'object' or not(v ?& array['code','prompt','choices']) or (v-array['code','prompt','choices'])<>'{}'::jsonb then return false;end if;
  if jsonb_typeof(v->'code') is distinct from 'string' or v->>'code' is distinct from o->>'code' or jsonb_typeof(v->'prompt') is distinct from 'string' or char_length(btrim(v->>'prompt'))<5 or char_length(v->>'prompt')>500 or btrim(v->>'prompt')=any(prompts) then return false;end if;
  prompts:=array_append(prompts,btrim(v->>'prompt'));
  if jsonb_typeof(v->'choices') is distinct from 'array' then return false;end if;
  if jsonb_array_length(v->'choices')<>jsonb_array_length(o->'choices') then return false;end if;
  j:=0;opts:=array[]::text[];
  for choice in select value from jsonb_array_elements(v->'choices') loop
   if jsonb_typeof(choice) is distinct from 'object' or not(choice ?& array['index','text']) or (choice-array['index','text'])<>'{}'::jsonb then return false;end if;
   if jsonb_typeof(choice->'index') is distinct from 'number' or choice->>'index' is distinct from j::text or jsonb_typeof(choice->'text') is distinct from 'string' or char_length(btrim(choice->>'text'))<1 or char_length(choice->>'text')>300 or btrim(choice->>'text')=any(opts) then return false;end if;
   opts:=array_append(opts,btrim(choice->>'text'));j:=j+1;
  end loop;i:=i+1;
 end loop;
 return true;
end $fn$;
revoke all on function psi_enterprise_private.validate_scenario_localization(jsonb,jsonb) from public,anon,authenticated,service_role;


-- PHASE 05-7C3F3D2A: independently approved language endorsement bound to exact safety qualification.
create table psi_enterprise_private.safety_scenario_language_qualifications(
 tenant_id uuid not null,id uuid not null,qualification_id uuid not null,
 language text not null check(language in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn')),
 evidence_ref text not null check(evidence_ref ~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$'),
 evidence_type text not null check(evidence_type in ('language_credential','documented_language_competency')),
 expires_at timestamptz not null,created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),
 foreign key(tenant_id,qualification_id) references psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,id) on delete restrict,
 check(expires_at>created_at and expires_at<=created_at+interval '366 days')
);
create table psi_enterprise_private.safety_scenario_language_events(
 tenant_id uuid not null,language_qualification_id uuid not null,revision int not null,
 actor_id uuid not null references auth.users(id),action text not null,
 reason_code text not null,occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,language_qualification_id,revision),
 foreign key(tenant_id,language_qualification_id) references psi_enterprise_private.safety_scenario_language_qualifications(tenant_id,id) on delete restrict,
 check((revision=1 and ((action='approve' and reason_code='evidence_verified') or (action='reject' and reason_code='evidence_insufficient'))) or (revision=2 and action='revoke' and reason_code in ('qualification_withdrawn','scope_changed')))
);
alter table psi_enterprise_private.safety_scenario_language_qualifications enable row level security;
alter table psi_enterprise_private.safety_scenario_language_qualifications force row level security;
alter table psi_enterprise_private.safety_scenario_language_events enable row level security;
alter table psi_enterprise_private.safety_scenario_language_events force row level security;
revoke all on psi_enterprise_private.safety_scenario_language_qualifications,psi_enterprise_private.safety_scenario_language_events from public,anon,authenticated,service_role;
alter table psi_enterprise_private.safety_scenario_localization_events add column language_qualification_id uuid;
alter table psi_enterprise_private.safety_scenario_localization_events add foreign key(tenant_id,language_qualification_id) references psi_enterprise_private.safety_scenario_language_qualifications(tenant_id,id) on delete restrict;
alter table psi_enterprise_private.safety_scenario_localization_events add check((action in ('approve','reject') and language_qualification_id is not null) or (action='revoke' and language_qualification_id is null));

create function psi_enterprise_private.scenario_language_current(p_tenant uuid,p_site uuid,p_dimension text,p_reviewer uuid,p_qualification uuid,p_language text,p_language_qualification uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from psi_enterprise_private.safety_scenario_language_qualifications l
 join psi_enterprise_private.safety_scenario_language_events a on a.tenant_id=l.tenant_id and a.language_qualification_id=l.id and a.action='approve' and a.actor_id<>p_reviewer
 where l.tenant_id=p_tenant and l.id=p_language_qualification and l.qualification_id=p_qualification and l.language=p_language and l.expires_at>statement_timestamp()
 and psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,p_dimension,p_reviewer,p_qualification)
 and not exists(select 1 from psi_enterprise_private.safety_scenario_language_events z where z.tenant_id=l.tenant_id and z.language_qualification_id=l.id and z.action='revoke'))
$fn$;
revoke all on function psi_enterprise_private.scenario_language_current(uuid,uuid,text,uuid,uuid,text,uuid) from public,anon,authenticated,service_role;

create function psi_enterprise_private.scenario_language_admin(p_tenant uuid,p_site uuid,p_op text,p_id uuid,p_qualification uuid,p_language text,p_ref text,p_type text,p_expiry timestamptz,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); authority boolean; l psi_enterprise_private.safety_scenario_language_qualifications%rowtype; q psi_enterprise_private.safety_scenario_reviewer_qualifications%rowtype; e psi_enterprise_private.safety_scenario_language_events%rowtype;
begin
 if actor is null or p_tenant is null or p_site is null or p_op is null or p_op not in ('list','submit','approve','reject','revoke') or (p_op<>'list' and p_id is null) then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from public.psi_tenant_sites s where s.tenant_id=p_tenant and s.id=p_site and s.active for share;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select exists(select 1 from public.psi_tenant_memberships where tenant_id=p_tenant and user_id=actor and status='active' and role='owner') into authority;
 if p_op in ('approve','reject') and not authority then raise exception 'Owner required' using errcode='42501';end if;
 if p_op='list' then
  if p_id is not null or p_qualification is not null or p_language is not null or p_ref is not null or p_type is not null or p_expiry is not null or p_reason is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('siteId',p_site,'definitionVersion','scenario-language-v1-pilot','canDecide',authority,'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select lang_row.id,lang_row.qualification_id,parent_row.reviewer_id,parent_row.dimension,lang_row.language,lang_row.evidence_ref,lang_row.evidence_type,lang_row.expires_at,lang_row.created_at,(parent_row.reviewer_id=actor) own_submission,
   coalesce(ev.action,'pending') state,psi_enterprise_private.scenario_language_current(p_tenant,p_site,parent_row.dimension,parent_row.reviewer_id,parent_row.id,lang_row.language,lang_row.id) current
   from psi_enterprise_private.safety_scenario_language_qualifications lang_row join psi_enterprise_private.safety_scenario_reviewer_qualifications parent_row on parent_row.tenant_id=lang_row.tenant_id and parent_row.id=lang_row.qualification_id
   left join lateral(select action from psi_enterprise_private.safety_scenario_language_events z where z.tenant_id=lang_row.tenant_id and z.language_qualification_id=lang_row.id order by revision desc limit 1) ev on true
   where lang_row.tenant_id=p_tenant and parent_row.site_id=p_site and (authority or parent_row.reviewer_id=actor) order by lang_row.created_at desc,lang_row.id limit 1001)x),'[]'::jsonb));
 end if;
 select * into l from psi_enterprise_private.safety_scenario_language_qualifications where tenant_id=p_tenant and id=p_id;
 if p_op='submit' then
  if p_qualification is null or p_language is null or p_language not in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn') or p_ref is null or p_ref !~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$' or p_type is null or p_type not in ('language_credential','documented_language_competency') or p_expiry is null or p_reason is not null then raise exception 'Invalid evidence' using errcode='22023';end if;
  select * into q from psi_enterprise_private.safety_scenario_reviewer_qualifications where tenant_id=p_tenant and id=p_qualification and site_id=p_site and reviewer_id=actor;
  if q.id is null then raise exception 'Forbidden' using errcode='42501';end if;
  if l.id is not null then
   if l.qualification_id<>p_qualification or l.language<>p_language or l.evidence_ref<>p_ref or l.evidence_type<>p_type or l.expires_at<>p_expiry then raise exception 'Conflict' using errcode='23505';end if;
  else
   if not psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,q.dimension,actor,q.id) then raise exception 'Current safety qualification required' using errcode='42501';end if;
   if p_expiry<=clock_timestamp() or p_expiry>clock_timestamp()+interval '365 days' or p_expiry>q.expires_at then raise exception 'Invalid expiry' using errcode='22023';end if;
   if (select count(*) from psi_enterprise_private.safety_scenario_language_qualifications x join psi_enterprise_private.safety_scenario_reviewer_qualifications y on y.tenant_id=x.tenant_id and y.id=x.qualification_id where x.tenant_id=p_tenant and y.site_id=p_site)>=1000 then raise exception 'Limit' using errcode='23514';end if;
   insert into psi_enterprise_private.safety_scenario_language_qualifications(tenant_id,id,qualification_id,language,evidence_ref,evidence_type,expires_at) values(p_tenant,p_id,p_qualification,p_language,p_ref,p_type,p_expiry);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted');
 end if;
 select * into q from psi_enterprise_private.safety_scenario_reviewer_qualifications where tenant_id=p_tenant and id=l.qualification_id and site_id=p_site;
 if l.id is null or q.id is null or (not authority and q.reviewer_id<>actor) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_qualification is not null or p_language is not null or p_ref is not null or p_type is not null or p_expiry is not null or p_reason is null or not ((p_op='approve' and p_reason='evidence_verified') or (p_op='reject' and p_reason='evidence_insufficient') or (p_op='revoke' and p_reason in ('qualification_withdrawn','scope_changed'))) then raise exception 'Invalid decision' using errcode='22023';end if;
 if p_op in ('approve','reject') and q.reviewer_id=actor then raise exception 'Independent decision required' using errcode='42501';end if;
 select * into e from psi_enterprise_private.safety_scenario_language_events where tenant_id=p_tenant and language_qualification_id=p_id order by revision desc limit 1;
 if e.action=p_op and e.actor_id=actor and e.reason_code=p_reason then return jsonb_build_object('id',p_id,'state',p_op);end if;
 if (p_op in ('approve','reject') and e.revision is not null) or (p_op='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_op='approve' then
  if l.expires_at<=clock_timestamp() or l.expires_at>q.expires_at or not psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,q.dimension,q.reviewer_id,q.id) then raise exception 'Current safety and language evidence required' using errcode='42501';end if;
  if exists(select 1 from psi_enterprise_private.safety_scenario_language_qualifications x join psi_enterprise_private.safety_scenario_language_events a on a.tenant_id=x.tenant_id and a.language_qualification_id=x.id and a.action='approve' where x.tenant_id=p_tenant and x.qualification_id=q.id and x.language=l.language and x.id<>l.id and x.expires_at>clock_timestamp() and not exists(select 1 from psi_enterprise_private.safety_scenario_language_events z where z.tenant_id=x.tenant_id and z.language_qualification_id=x.id and z.action='revoke')) then raise exception 'Withdraw prior language qualification first' using errcode='40001';end if;
 end if;
 insert into psi_enterprise_private.safety_scenario_language_events(tenant_id,language_qualification_id,revision,actor_id,action,reason_code) values(p_tenant,p_id,case when p_op='revoke' then 2 else 1 end,actor,p_op,p_reason);
 return jsonb_build_object('id',p_id,'state',p_op);
end $fn$;
revoke all on function psi_enterprise_private.scenario_language_admin(uuid,uuid,text,uuid,uuid,text,text,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_language_admin(uuid,uuid,text,uuid,uuid,text,text,text,timestamptz,text) to authenticated;
create function public.psi_enterprise_scenario_language_admin(p_tenant uuid,p_site uuid,p_op text,p_id uuid default null,p_qualification uuid default null,p_language text default null,p_ref text default null,p_type text default null,p_expiry timestamptz default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_language_admin(p_tenant,p_site,p_op,p_id,p_qualification,p_language,p_ref,p_type,p_expiry,p_reason) $fn$;
revoke all on function public.psi_enterprise_scenario_language_admin(uuid,uuid,text,uuid,uuid,text,text,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_language_admin(uuid,uuid,text,uuid,uuid,text,text,text,timestamptz,text) to authenticated;


-- B3B4A: immutable recheck hold, independent of subsequent reviewer access restoration.
create table psi_enterprise_private.safety_scenario_localization_recheck_holds(
 tenant_id uuid not null,release_id uuid not null,scenario_id uuid not null,localization_id uuid not null,
 approval_revision int not null default 1 check(approval_revision=1),
 qualification_id uuid not null,language_qualification_id uuid not null,
 actor_id uuid not null references auth.users(id),
 reason_code text not null check(reason_code in ('language_revoked','safety_revoked','canonical_withdrawn','canonical_held','translation_withdrawn','language_not_current','canonical_not_current','translation_not_current','release_not_current')),
 held_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,scenario_id,localization_id),
 foreign key(tenant_id,release_id,scenario_id,localization_id,approval_revision) references psi_enterprise_private.safety_scenario_localization_events(tenant_id,release_id,scenario_id,localization_id,revision) on delete restrict,
 foreign key(tenant_id,qualification_id) references psi_enterprise_private.safety_scenario_reviewer_qualifications(tenant_id,id) on delete restrict,
 foreign key(tenant_id,language_qualification_id) references psi_enterprise_private.safety_scenario_language_qualifications(tenant_id,id) on delete restrict
);
alter table psi_enterprise_private.safety_scenario_localization_recheck_holds enable row level security;
alter table psi_enterprise_private.safety_scenario_localization_recheck_holds force row level security;
revoke all on psi_enterprise_private.safety_scenario_localization_recheck_holds from public,anon,authenticated,service_role;

-- B4C: predecessor is server-derived at approval, never chosen by the client.
alter table psi_enterprise_private.safety_scenario_localization_events add column previous_scenario_id uuid,add column previous_localization_id uuid,add column previous_revision int;
alter table psi_enterprise_private.safety_scenario_localization_events add check(
 (previous_scenario_id is null and previous_localization_id is null and previous_revision is null) or
 (action='approve' and previous_scenario_id is not null and previous_localization_id is not null and previous_revision is not null and previous_revision=2 and (previous_scenario_id<>scenario_id or previous_localization_id<>localization_id)));
alter table psi_enterprise_private.safety_scenario_localization_events add foreign key(tenant_id,release_id,previous_scenario_id,previous_localization_id,previous_revision) references psi_enterprise_private.safety_scenario_localization_events(tenant_id,release_id,scenario_id,localization_id,revision) on delete restrict;
create unique index scenario_localization_previous_once on psi_enterprise_private.safety_scenario_localization_events(tenant_id,release_id,previous_scenario_id,previous_localization_id) where previous_localization_id is not null;

create function psi_enterprise_private.scenario_localization_admin(p_tenant uuid,p_site uuid,p_release uuid,p_scenario uuid,p_dimension text,p_source text,p_rubric_hash text,p_op text,p_id uuid,p_language text default null,p_translation uuid default null,p_localized jsonb default null,p_reason_code text default null,p_language_ref text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); material jsonb;c psi_enterprise_private.safety_scenario_sets%rowtype;l psi_enterprise_private.safety_scenario_localizations%rowtype;e psi_enterprise_private.safety_scenario_localization_events%rowtype;tr psi_enterprise_private.education_translation_candidates%rowtype; eligible boolean:=false; base_current boolean:=false; qualification uuid; language_qualification uuid; lh text; hold_row psi_enterprise_private.safety_scenario_localization_recheck_holds%rowtype; prior record; previous_scenario uuid; previous_localization uuid; previous_revision int; lineage_result jsonb; lineage_row jsonb; lineage_prior jsonb; lineage_selected boolean:=false;
begin
 if actor is null or p_op is null or p_op not in ('list','read','lineage','submit','approve','reject','revoke') then raise exception 'Forbidden' using errcode='42501';end if;
 -- Existing authenticated site/release/source and central-control checks; same tenant transaction lock.
 material:=psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,'read',p_scenario,p_dimension,p_source);
 select * into c from psi_enterprise_private.safety_scenario_sets where tenant_id=p_tenant and release_id=p_release and id=p_scenario;
 if p_rubric_hash is distinct from c.rubric_hash then raise exception 'Canonical rubric conflict' using errcode='40001';end if;
 base_current:=material->>'state'='approve' and material->>'reviewStatus'='current' and exists(
  select 1 from public.psi_tenant_education_releases r join public.psi_tenant_training_drafts d on d.tenant_id=r.tenant_id and d.id=r.draft_id and d.revision=r.draft_revision and d.worker_ids=r.worker_ids
  join public.psi_tenant_memberships m on m.tenant_id=r.tenant_id and m.user_id=r.created_by and m.status='active' and m.role in ('owner','admin')
  where r.tenant_id=p_tenant and r.id=p_release and not r.revoked and r.expires_at>clock_timestamp());
 if p_op='list' then
  if p_id is not null or p_language is not null or p_translation is not null or p_localized is not null or p_reason_code is not null or p_language_ref is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('scenarioId',p_scenario,'rubricHash',p_rubric_hash,'canonicalCurrent',base_current,'assessmentEnabled',false,'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select q.id,q.language,q.translation_id,q.translation_hash,q.localized_hash,q.created_at,(q.author_id=actor) own_submission,coalesce(ev.action,'pending') state,h.reason_code hold_reason,h.held_at held_at
   from psi_enterprise_private.safety_scenario_localizations q left join psi_enterprise_private.safety_scenario_localization_recheck_holds h on h.tenant_id=q.tenant_id and h.release_id=q.release_id and h.scenario_id=q.scenario_id and h.localization_id=q.id left join lateral(select action from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.scenario_id=q.scenario_id and z.localization_id=q.id order by z.revision desc limit 1) ev on true
   where q.tenant_id=p_tenant and q.release_id=p_release and q.scenario_id=p_scenario order by q.created_at desc,q.id limit 201)x),'[]'::jsonb));
 end if;
 if p_id is null then raise exception 'Invalid id' using errcode='22023';end if;
 select * into l from psi_enterprise_private.safety_scenario_localizations where tenant_id=p_tenant and release_id=p_release and scenario_id=p_scenario and id=p_id;
 if p_op<>'submit' and l.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if l.id is not null and (l.rubric_hash<>p_rubric_hash or l.source_hash<>p_source or l.localized_hash<>encode(pg_catalog.sha256(convert_to(l.localized::text,'UTF8')),'hex') or not psi_enterprise_private.validate_scenario_localization(c.rubric,l.localized)) then raise exception 'Localization conflict' using errcode='40001';end if;
 if p_op='lineage' then
  if p_language is not null or p_translation is not null or p_localized is not null or p_reason_code is not null or p_language_ref is not null then raise exception 'Invalid lineage query' using errcode='22023';end if;
  if not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events a where a.tenant_id=p_tenant and a.release_id=p_release and a.scenario_id=p_scenario and a.localization_id=p_id and a.action='approve') then raise exception 'Approved history required' using errcode='40001';end if;
  lineage_result:=jsonb_build_object('siteId',p_site,'releaseId',p_release,'scenarioId',p_scenario,'localizationId',p_id,'dimension',p_dimension,'language',l.language,'verification','metadata_only','rows',coalesce((
   select jsonb_agg(to_jsonb(v) order by v."approvedAt",v."scenarioId",v."localizationId") from (
    select x.scenario_id "scenarioId",x.id "localizationId",x.created_at "createdAt",a.occurred_at "approvedAt",z.occurred_at "withdrawnAt",h.reason_code "holdReason",h.held_at "heldAt",a.previous_scenario_id "previousScenarioId",a.previous_localization_id "previousLocalizationId"
    from psi_enterprise_private.safety_scenario_localizations x
    join psi_enterprise_private.safety_scenario_sets sc on sc.tenant_id=x.tenant_id and sc.release_id=x.release_id and sc.id=x.scenario_id
    join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.scenario_id=x.scenario_id and a.localization_id=x.id and a.action='approve'
    left join psi_enterprise_private.safety_scenario_localization_events z on z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke'
    left join psi_enterprise_private.safety_scenario_localization_recheck_holds h on h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.scenario_id=x.scenario_id and h.localization_id=x.id
    where x.tenant_id=p_tenant and x.release_id=p_release and sc.site_id=p_site and sc.dimension=p_dimension and x.language=l.language and x.source_hash=p_source
    order by a.occurred_at,x.scenario_id,x.id limit 201
   ) v),'[]'::jsonb));
  if jsonb_array_length(lineage_result->'rows') not between 1 and 200 then raise exception 'Localization lineage bound exceeded' using errcode='23514';end if;
  -- RPC callers must not receive a partial or broken chain, even when bypassing HTTP validation.
  for lineage_row in select value from jsonb_array_elements(lineage_result->'rows') loop
   if (lineage_row->>'createdAt')::timestamptz>(lineage_row->>'approvedAt')::timestamptz or (lineage_row->>'withdrawnAt')::timestamptz<(lineage_row->>'approvedAt')::timestamptz or (lineage_row->>'heldAt')::timestamptz<(lineage_row->>'approvedAt')::timestamptz or (lineage_row->>'heldAt')::timestamptz>(lineage_row->>'withdrawnAt')::timestamptz then raise exception 'Localization lineage timestamp mismatch' using errcode='40001';end if;
   if lineage_prior is null then
    if lineage_row->>'previousScenarioId' is not null or lineage_row->>'previousLocalizationId' is not null then raise exception 'Localization lineage root mismatch' using errcode='40001';end if;
   elsif lineage_row->>'previousScenarioId' is distinct from lineage_prior->>'scenarioId' or lineage_row->>'previousLocalizationId' is distinct from lineage_prior->>'localizationId' or lineage_prior->>'withdrawnAt' is null or (lineage_prior->>'withdrawnAt')::timestamptz>(lineage_row->>'createdAt')::timestamptz then raise exception 'Localization lineage predecessor mismatch' using errcode='40001';end if;
   if lineage_row->>'scenarioId'=p_scenario::text and lineage_row->>'localizationId'=p_id::text then lineage_selected:=true;end if;
   lineage_prior:=lineage_row;
  end loop;
  if not lineage_selected then raise exception 'Localization lineage scope mismatch' using errcode='40001';end if;
  return lineage_result;
 end if;
 select x.* into tr from psi_enterprise_private.education_translation_candidates x join psi_enterprise_private.education_translation_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.candidate_id=x.id and a.action='approve' and a.actor_id<>x.author_id
 where x.tenant_id=p_tenant and x.release_id=p_release and x.id=(case when p_op='submit' then p_translation else l.translation_id end)
 and x.language=(case when p_op='submit' then p_language else l.language end) and x.source_hash=p_source
 and x.body_hash=encode(pg_catalog.sha256(convert_to(x.body,'UTF8')),'hex')
 and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.candidate_id=x.id and z.action='revoke');
 select * into e from psi_enterprise_private.safety_scenario_localization_events where tenant_id=p_tenant and release_id=p_release and scenario_id=p_scenario and localization_id=p_id order by revision desc limit 1;
 if p_op='read' then
  select * into hold_row from psi_enterprise_private.safety_scenario_localization_recheck_holds where tenant_id=p_tenant and release_id=p_release and scenario_id=p_scenario and localization_id=p_id;
  if p_language is not null or p_translation is not null or p_localized is not null or p_reason_code is not null or p_language_ref is not null then raise exception 'Invalid read' using errcode='22023';end if;
  eligible:=base_current and tr.id is not null and l.translation_hash=tr.body_hash and coalesce(e.action='approve',false) and e.qualification_id is not null and e.language_qualification_id is not null and psi_enterprise_private.scenario_language_current(p_tenant,p_site,p_dimension,e.actor_id,e.qualification_id,l.language,e.language_qualification_id) and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_recheck_holds h where h.tenant_id=l.tenant_id and h.release_id=l.release_id and h.scenario_id=l.scenario_id and h.localization_id=l.id);
  return jsonb_build_object('id',p_id,'scenarioId',p_scenario,'language',l.language,'sourceHash',p_source,'rubricHash',p_rubric_hash,'translationId',l.translation_id,'translationHash',l.translation_hash,'localizedHash',l.localized_hash,'localized',l.localized,'state',coalesce(e.action,'pending'),'ownSubmission',l.author_id=actor,'reviewEligible',eligible,'holdReason',hold_row.reason_code,'heldAt',hold_row.held_at,'assessmentEnabled',false,'languageEvidenceReference',e.language_evidence_ref,'reasonCode',e.reason_code);
 end if;
 if p_op in ('submit','approve') and (not base_current or tr.id is null) then raise exception 'Current canonical and approved education translation required' using errcode='40001';end if;
 if p_op='submit' then
  if p_language is null or p_language not in ('vi','zh','th','km','uz','id','mn','ru','my','kk','bn') or p_translation is null or p_reason_code is not null or p_language_ref is not null or not psi_enterprise_private.validate_scenario_localization(c.rubric,p_localized) then raise exception 'Invalid localization' using errcode='22023';end if;
  lh:=encode(pg_catalog.sha256(convert_to(p_localized::text,'UTF8')),'hex');
  if l.id is not null then
   if l.author_id<>actor or l.language<>p_language or l.translation_id<>p_translation or l.translation_hash<>tr.body_hash or l.localized is distinct from p_localized or l.localized_hash<>lh then raise exception 'Conflict' using errcode='23505';end if;
  else
   if (select count(*) from psi_enterprise_private.safety_scenario_localizations where tenant_id=p_tenant and release_id=p_release and scenario_id=p_scenario)>=200 then raise exception 'Limit' using errcode='23514';end if;
   insert into psi_enterprise_private.safety_scenario_localizations(tenant_id,release_id,scenario_id,id,language,source_hash,rubric_hash,translation_id,translation_hash,localized,localized_hash,author_id)
   values(p_tenant,p_release,p_scenario,p_id,p_language,p_source,p_rubric_hash,p_translation,tr.body_hash,p_localized,lh,actor);
  end if;
  return jsonb_build_object('id',p_id,'state','submitted','localizedHash',lh);
 end if;
 if p_language is not null or p_translation is not null or p_localized is not null or p_reason_code is null or not ((p_op='approve' and p_reason_code='equivalence_verified') or (p_op='reject' and p_reason_code='equivalence_insufficient') or (p_op='revoke' and p_reason_code='version_withdrawn')) then raise exception 'Invalid review' using errcode='22023';end if;
 if p_op in ('approve','reject') then
  if p_language_ref is null or p_language_ref !~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$' then raise exception 'Language competency evidence required' using errcode='22023';end if;
  if actor=l.author_id or actor=c.author_id then raise exception 'Independent review required' using errcode='42501';end if;
 else
  if p_language_ref is not null then raise exception 'Invalid withdrawal' using errcode='22023';end if;
 end if;
 if e.action=p_op and e.actor_id=actor and e.reason_code=p_reason_code and e.language_evidence_ref is not distinct from p_language_ref then return jsonb_build_object('id',p_id,'state',p_op,'localizedHash',l.localized_hash);end if;
 if (p_op in ('approve','reject') and e.revision is not null) or (p_op='revoke' and e.action is distinct from 'approve') then raise exception 'Conflict' using errcode='40001';end if;
 if p_op in ('approve','reject') then
  select q.id into qualification from psi_enterprise_private.safety_scenario_reviewer_qualifications q where q.tenant_id=p_tenant and q.site_id=p_site and q.reviewer_id=actor and q.dimension=p_dimension and psi_enterprise_private.scenario_qualification_current(p_tenant,p_site,p_dimension,actor,q.id) order by q.created_at desc,q.id limit 1;
  if qualification is null then raise exception 'Current safety qualification required' using errcode='42501';end if;
  select x.id into language_qualification from psi_enterprise_private.safety_scenario_language_qualifications x
   where x.tenant_id=p_tenant and x.qualification_id=qualification and x.language=l.language and x.evidence_ref=p_language_ref
   and psi_enterprise_private.scenario_language_current(p_tenant,p_site,p_dimension,actor,qualification,l.language,x.id) order by x.created_at desc,x.id limit 1;
  if language_qualification is null then raise exception 'Approved language qualification required' using errcode='42501';end if;
 end if;
 if p_op='approve' then
  if l.translation_hash is distinct from tr.body_hash then raise exception 'Translation conflict' using errcode='40001';end if;
  if exists(select 1 from psi_enterprise_private.safety_scenario_localizations x join psi_enterprise_private.safety_scenario_sets sc on sc.tenant_id=x.tenant_id and sc.release_id=x.release_id and sc.id=x.scenario_id join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.scenario_id=x.scenario_id and a.localization_id=x.id and a.action='approve' where x.tenant_id=p_tenant and x.release_id=p_release and sc.site_id=p_site and sc.dimension=p_dimension and x.language=l.language and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke')) then raise exception 'Withdraw prior localization first' using errcode='40001';end if;
  -- Only a single withdrawn chain tip in this release/site/dimension/language is eligible.
  for prior in
   select x.scenario_id,x.id,z.occurred_at
   from psi_enterprise_private.safety_scenario_localizations x
   join psi_enterprise_private.safety_scenario_sets sc on sc.tenant_id=x.tenant_id and sc.release_id=x.release_id and sc.id=x.scenario_id
   join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.scenario_id=x.scenario_id and a.localization_id=x.id and a.action='approve'
   join psi_enterprise_private.safety_scenario_localization_events z on z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke'
   where x.tenant_id=p_tenant and x.release_id=p_release and sc.site_id=p_site and sc.dimension=p_dimension and x.language=l.language
    and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events n where n.tenant_id=x.tenant_id and n.release_id=x.release_id and n.previous_scenario_id=x.scenario_id and n.previous_localization_id=x.id)
  loop
   if previous_localization is not null then raise exception 'Ambiguous predecessor chain' using errcode='40001';end if;
   if l.created_at<prior.occurred_at then raise exception 'Create a new localization after withdrawal' using errcode='40001';end if;
   previous_scenario:=prior.scenario_id;previous_localization:=prior.id;previous_revision:=2;
  end loop;
 end if;
 insert into psi_enterprise_private.safety_scenario_localization_events(tenant_id,release_id,scenario_id,localization_id,revision,action,actor_id,qualification_id,language_qualification_id,language_evidence_ref,reason_code,previous_scenario_id,previous_localization_id,previous_revision)
 values(p_tenant,p_release,p_scenario,p_id,case when p_op='revoke' then 2 else 1 end,p_op,actor,qualification,language_qualification,p_language_ref,p_reason_code,previous_scenario,previous_localization,previous_revision);
 return jsonb_build_object('id',p_id,'state',p_op,'localizedHash',l.localized_hash);
end $fn$;
revoke all on function psi_enterprise_private.scenario_localization_admin(uuid,uuid,uuid,uuid,text,text,text,text,uuid,text,uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_localization_admin(uuid,uuid,uuid,uuid,text,text,text,text,uuid,text,uuid,jsonb,text,text) to authenticated;
create function public.psi_enterprise_scenario_localization_admin(p_tenant uuid,p_site uuid,p_release uuid,p_scenario uuid,p_dimension text,p_source text,p_rubric_hash text,p_op text,p_id uuid,p_language text default null,p_translation uuid default null,p_localized jsonb default null,p_reason_code text default null,p_language_ref text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_localization_admin(p_tenant,p_site,p_release,p_scenario,p_dimension,p_source,p_rubric_hash,p_op,p_id,p_language,p_translation,p_localized,p_reason_code,p_language_ref) $fn$;
revoke all on function public.psi_enterprise_scenario_localization_admin(uuid,uuid,uuid,uuid,text,text,text,text,uuid,text,uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_localization_admin(uuid,uuid,uuid,uuid,text,text,text,text,uuid,text,uuid,jsonb,text,text) to authenticated;

-- B3B1: historical self-exact receipt; no mutation, no content projection.
create function psi_enterprise_private.scenario_localization_self_receipt(p_tenant uuid,p_site uuid,p_release uuid,p_scenario uuid,p_dimension text,p_source text,p_rubric_hash text,p_id uuid,p_action text,p_translation_hash text,p_localized_hash text,p_language text,p_translation uuid,p_localized jsonb,p_reason_code text,p_language_ref text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); c psi_enterprise_private.safety_scenario_sets%rowtype; l psi_enterprise_private.safety_scenario_localizations%rowtype; receipt_at timestamptz; checked_at timestamptz;
begin
 if actor is null or p_id is null or p_action is null or p_action not in ('submit','approve','reject','revoke') or p_translation_hash is null or p_translation_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid receipt' using errcode='22023';end if;
 -- Reuse the existing canonical read gate, tenant lock and central controls. No current language qualification is needed for historical evidence.
 perform psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,'read',p_scenario,p_dimension,p_source);
 select * into c from psi_enterprise_private.safety_scenario_sets where tenant_id=p_tenant and site_id=p_site and release_id=p_release and id=p_scenario and dimension=p_dimension and rubric_hash=p_rubric_hash;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if p_action='submit' then
  if p_language is null or p_translation is null or p_localized is null or p_localized_hash is not null or p_reason_code is not null or p_language_ref is not null or not psi_enterprise_private.validate_scenario_localization(c.rubric,p_localized) then raise exception 'Invalid receipt' using errcode='22023';end if;
 else
  if p_localized_hash is null or p_localized_hash !~ '^[0-9a-f]{64}$' or p_language is not null or p_translation is not null or p_localized is not null or p_reason_code is null or not ((p_action='approve' and p_reason_code='equivalence_verified') or (p_action='reject' and p_reason_code='equivalence_insufficient') or (p_action='revoke' and p_reason_code='version_withdrawn')) or (p_action='revoke' and p_language_ref is not null) or (p_action<>'revoke' and (p_language_ref is null or p_language_ref !~ '^[A-Za-z][A-Za-z0-9_-]{4,79}$')) then raise exception 'Invalid receipt' using errcode='22023';end if;
 end if;
 select * into l from psi_enterprise_private.safety_scenario_localizations where tenant_id=p_tenant and release_id=p_release and scenario_id=p_scenario and id=p_id and source_hash=p_source and rubric_hash=p_rubric_hash and translation_hash=p_translation_hash;
 if found and l.localized_hash=encode(pg_catalog.sha256(convert_to(l.localized::text,'UTF8')),'hex') and psi_enterprise_private.validate_scenario_localization(c.rubric,l.localized) then
  if p_action='submit' then
   if l.author_id=actor and l.language=p_language and l.translation_id=p_translation and l.localized=p_localized then receipt_at:=l.created_at;end if;
  elsif l.localized_hash=p_localized_hash then
   select e.occurred_at into receipt_at from psi_enterprise_private.safety_scenario_localization_events e where e.tenant_id=p_tenant and e.release_id=p_release and e.scenario_id=p_scenario and e.localization_id=p_id and e.action=p_action and e.actor_id=actor and e.reason_code=p_reason_code and e.language_evidence_ref is not distinct from p_language_ref;
  end if;
 end if;
 checked_at:=clock_timestamp();
 return jsonb_build_object('id',p_id,'action',p_action,'verification','self_exact','state',case when receipt_at is null then 'not_confirmed' else 'received' end,'receivedAt',receipt_at,'checkedAt',checked_at);
end $fn$;
revoke all on function psi_enterprise_private.scenario_localization_self_receipt(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_localization_self_receipt(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,uuid,jsonb,text,text) to authenticated;
create function public.psi_enterprise_scenario_localization_self_receipt(p_tenant uuid,p_site uuid,p_release uuid,p_scenario uuid,p_dimension text,p_source text,p_rubric_hash text,p_id uuid,p_action text,p_translation_hash text,p_localized_hash text,p_language text,p_translation uuid,p_localized jsonb,p_reason_code text,p_language_ref text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_localization_self_receipt(p_tenant,p_site,p_release,p_scenario,p_dimension,p_source,p_rubric_hash,p_id,p_action,p_translation_hash,p_localized_hash,p_language,p_translation,p_localized,p_reason_code,p_language_ref) $fn$;
revoke all on function public.psi_enterprise_scenario_localization_self_receipt(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_localization_self_receipt(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,uuid,jsonb,text,text) to authenticated;


-- B3B3A: independently authorized metadata-only historical localization audit.
create table psi_enterprise_private.safety_scenario_localization_receipt_audits(
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,id uuid not null,
 actor_id uuid not null references auth.users(id),scenario_id uuid not null,localization_id uuid not null,
 dimension text not null check(dimension in ('hazard-awareness','stop-work-sensitivity')),
 action text not null check(action in ('submit','approve','reject','revoke')),
 purpose text not null check(purpose in ('ack_lost','access_revoked','release_expired','version_withdrawn','qualification_changed')),
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 rubric_hash text not null check(rubric_hash ~ '^[0-9a-f]{64}$'),
 translation_hash text not null check(translation_hash ~ '^[0-9a-f]{64}$'),
 localized_hash text not null check(localized_hash ~ '^[0-9a-f]{64}$'),
 outcome text not null check(outcome in ('received','not_confirmed')),
 received_at timestamptz,checked_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),
 foreign key(tenant_id,site_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,site_id,release_id) on delete restrict,
 check((outcome='received' and received_at is not null and received_at<=checked_at) or (outcome='not_confirmed' and received_at is null))
);
alter table psi_enterprise_private.safety_scenario_localization_receipt_audits enable row level security;
alter table psi_enterprise_private.safety_scenario_localization_receipt_audits force row level security;
revoke all on psi_enterprise_private.safety_scenario_localization_receipt_audits from public,anon,authenticated,service_role;
create function psi_enterprise_private.scenario_localization_receipt_check(p_tenant uuid,p_site uuid,p_release uuid,p_audit uuid,p_scenario uuid,p_localization uuid,p_dimension text,p_action text,p_source text,p_rubric_hash text,p_translation_hash text,p_localized_hash text,p_purpose text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); a psi_enterprise_private.safety_scenario_localization_receipt_audits%rowtype; receipt_at timestamptz;
begin
 if actor is null or p_tenant is null or p_site is null or p_release is null or p_audit is null or p_scenario is null or p_localization is null or p_dimension is null or p_dimension not in ('hazard-awareness','stop-work-sensitivity') or p_action is null or p_action not in ('submit','approve','reject','revoke') or p_purpose is null or p_purpose not in ('ack_lost','access_revoked','release_expired','version_withdrawn','qualification_changed') or p_source is null or p_source !~ '^[0-9a-f]{64}$' or p_rubric_hash is null or p_rubric_hash !~ '^[0-9a-f]{64}$' or p_translation_hash is null or p_translation_hash !~ '^[0-9a-f]{64}$' or p_localized_hash is null or p_localized_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid or forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role in ('owner','admin') for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from psi_enterprise_private.participation_releases b join public.psi_tenant_sites s on s.tenant_id=b.tenant_id and s.id=b.site_id and s.active
 where b.tenant_id=p_tenant and b.site_id=p_site and b.release_id=p_release for share of b,s;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select * into a from psi_enterprise_private.safety_scenario_localization_receipt_audits where tenant_id=p_tenant and id=p_audit;
 if found then
  if a.actor_id<>actor or a.site_id<>p_site or a.release_id<>p_release or a.scenario_id<>p_scenario or a.localization_id<>p_localization or a.dimension<>p_dimension or a.action<>p_action or a.source_hash<>p_source or a.rubric_hash<>p_rubric_hash or a.translation_hash<>p_translation_hash or a.localized_hash<>p_localized_hash or a.purpose<>p_purpose then raise exception 'Conflict' using errcode='23505';end if;
 else
  if (select count(*) from psi_enterprise_private.safety_scenario_localization_receipt_audits where tenant_id=p_tenant)>=100000 then raise exception 'Audit limit' using errcode='23514';end if;
  select case when p_action='submit' then l.created_at else e.occurred_at end into receipt_at
  from psi_enterprise_private.safety_scenario_sets c
  join psi_enterprise_private.safety_scenario_localizations l on l.tenant_id=c.tenant_id and l.release_id=c.release_id and l.scenario_id=c.id
  join psi_enterprise_private.education_translation_candidates tr on tr.tenant_id=l.tenant_id and tr.release_id=l.release_id and tr.id=l.translation_id and tr.language=l.language and tr.source_hash=l.source_hash and tr.body_hash=l.translation_hash
  left join psi_enterprise_private.safety_scenario_localization_events e on e.tenant_id=l.tenant_id and e.release_id=l.release_id and e.scenario_id=l.scenario_id and e.localization_id=l.id and e.action=p_action
  where c.tenant_id=p_tenant and c.site_id=p_site and c.release_id=p_release and c.id=p_scenario and c.dimension=p_dimension and c.source_hash=p_source and c.rubric_hash=p_rubric_hash
   and l.id=p_localization and l.source_hash=p_source and l.rubric_hash=p_rubric_hash and l.translation_hash=p_translation_hash and l.localized_hash=p_localized_hash
   and c.rubric_hash=encode(pg_catalog.sha256(convert_to(c.rubric::text,'UTF8')),'hex') and l.localized_hash=encode(pg_catalog.sha256(convert_to(l.localized::text,'UTF8')),'hex') and tr.body_hash=encode(pg_catalog.sha256(convert_to(tr.body,'UTF8')),'hex')
   and psi_enterprise_private.validate_safety_scenario(c.dimension,c.rubric) and psi_enterprise_private.validate_scenario_localization(c.rubric,l.localized);
  insert into psi_enterprise_private.safety_scenario_localization_receipt_audits(tenant_id,site_id,release_id,id,actor_id,scenario_id,localization_id,dimension,action,purpose,source_hash,rubric_hash,translation_hash,localized_hash,outcome,received_at)
  values(p_tenant,p_site,p_release,p_audit,actor,p_scenario,p_localization,p_dimension,p_action,p_purpose,p_source,p_rubric_hash,p_translation_hash,p_localized_hash,case when receipt_at is null then 'not_confirmed' else 'received' end,receipt_at) returning * into a;
 end if;
 return jsonb_build_object('auditId',a.id,'scenarioId',a.scenario_id,'localizationId',a.localization_id,'action',a.action,'state',a.outcome,'receivedAt',a.received_at,'checkedAt',a.checked_at,'verification','metadata_only');
end $fn$;
revoke all on function psi_enterprise_private.scenario_localization_receipt_check(uuid,uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_localization_receipt_check(uuid,uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text) to authenticated;
create function public.psi_enterprise_scenario_localization_receipt_check(p_tenant uuid,p_site uuid,p_release uuid,p_audit uuid,p_scenario uuid,p_localization uuid,p_dimension text,p_action text,p_source text,p_rubric_hash text,p_translation_hash text,p_localized_hash text,p_purpose text) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_localization_receipt_check(p_tenant,p_site,p_release,p_audit,p_scenario,p_localization,p_dimension,p_action,p_source,p_rubric_hash,p_translation_hash,p_localized_hash,p_purpose) $fn$;
revoke all on function public.psi_enterprise_scenario_localization_receipt_check(uuid,uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_localization_receipt_check(uuid,uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text) to authenticated;


-- Internal only: called under the existing tenant transaction lock by revocation triggers or an owner sweep.
create function psi_enterprise_private.record_localization_recheck_holds(p_tenant uuid,p_site uuid,p_actor uuid,p_reason text default null,p_target uuid default null,p_release uuid default null) returns void
language plpgsql security definer set search_path='' as $fn$
begin
 if p_tenant is null or p_site is null or p_actor is null or (p_reason is not null and (p_target is null or p_reason not in ('language_revoked','safety_revoked','canonical_withdrawn','canonical_held','translation_withdrawn'))) then raise exception 'Invalid hold scope' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 insert into psi_enterprise_private.safety_scenario_localization_recheck_holds(tenant_id,release_id,scenario_id,localization_id,qualification_id,language_qualification_id,actor_id,reason_code)
 select tenant_id,release_id,scenario_id,localization_id,qualification_id,language_qualification_id,p_actor,reason_code from (
  select l.tenant_id,l.release_id,l.scenario_id,l.id localization_id,a.qualification_id,a.language_qualification_id,
   case when p_reason is not null then p_reason
    when not exists(select 1 from public.psi_tenant_education_releases r join public.psi_tenant_training_drafts d on d.tenant_id=r.tenant_id and d.id=r.draft_id and d.revision=r.draft_revision and d.worker_ids=r.worker_ids join public.psi_tenant_memberships m on m.tenant_id=r.tenant_id and m.user_id=r.created_by and m.status='active' and m.role in ('owner','admin') where r.tenant_id=l.tenant_id and r.id=l.release_id and not r.revoked and r.expires_at>clock_timestamp() and l.source_hash=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex')) then 'release_not_current'
    when c.rubric_hash<>l.rubric_hash or c.source_hash<>l.source_hash or c.rubric_hash<>encode(pg_catalog.sha256(convert_to(c.rubric::text,'UTF8')),'hex') or not exists(select 1 from psi_enterprise_private.safety_scenario_events ca where ca.tenant_id=c.tenant_id and ca.release_id=c.release_id and ca.scenario_id=c.id and ca.action='approve' and psi_enterprise_private.scenario_qualification_current(c.tenant_id,c.site_id,c.dimension,ca.actor_id,ca.qualification_id)) or exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=c.tenant_id and z.release_id=c.release_id and z.scenario_id=c.id and z.action='revoke') or exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h where h.tenant_id=c.tenant_id and h.release_id=c.release_id and h.scenario_id=c.id) then 'canonical_not_current'
    when not exists(select 1 from psi_enterprise_private.education_translation_candidates tr join psi_enterprise_private.education_translation_events e on e.tenant_id=tr.tenant_id and e.release_id=tr.release_id and e.candidate_id=tr.id and e.action='approve' and e.actor_id<>tr.author_id where tr.tenant_id=l.tenant_id and tr.release_id=l.release_id and tr.id=l.translation_id and tr.language=l.language and tr.source_hash=l.source_hash and tr.body_hash=l.translation_hash and tr.body_hash=encode(pg_catalog.sha256(convert_to(tr.body,'UTF8')),'hex') and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=tr.tenant_id and z.release_id=tr.release_id and z.candidate_id=tr.id and z.action='revoke')) then 'translation_not_current'
    when not psi_enterprise_private.scenario_language_current(l.tenant_id,c.site_id,c.dimension,a.actor_id,a.qualification_id,l.language,a.language_qualification_id) then 'language_not_current'
    else null end reason_code
  from psi_enterprise_private.safety_scenario_localizations l
  join psi_enterprise_private.safety_scenario_sets c on c.tenant_id=l.tenant_id and c.release_id=l.release_id and c.id=l.scenario_id
  join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=l.tenant_id and a.release_id=l.release_id and a.scenario_id=l.scenario_id and a.localization_id=l.id and a.action='approve'
  where l.tenant_id=p_tenant and c.site_id=p_site and (p_release is null or l.release_id=p_release)
   and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=l.tenant_id and z.release_id=l.release_id and z.scenario_id=l.scenario_id and z.localization_id=l.id and z.action='revoke')
   and (p_reason is null or (p_reason='language_revoked' and a.language_qualification_id=p_target) or (p_reason='safety_revoked' and a.qualification_id=p_target) or (p_reason in ('canonical_withdrawn','canonical_held') and l.scenario_id=p_target) or (p_reason='translation_withdrawn' and l.translation_id=p_target))
 ) affected where reason_code is not null
 on conflict(tenant_id,release_id,scenario_id,localization_id) do nothing;
end $fn$;
revoke all on function psi_enterprise_private.record_localization_recheck_holds(uuid,uuid,uuid,text,uuid,uuid) from public,anon,authenticated,service_role;

create function psi_enterprise_private.localization_recheck_on_revocation() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare scope_site uuid; reason text; target uuid; release_scope uuid;
begin
 if tg_table_name='safety_scenario_language_events' then
  if new.action<>'revoke' then return new;end if;
  select q.site_id into scope_site from psi_enterprise_private.safety_scenario_language_qualifications l join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=l.tenant_id and q.id=l.qualification_id where l.tenant_id=new.tenant_id and l.id=new.language_qualification_id;
  reason:='language_revoked';target:=new.language_qualification_id;
 elsif tg_table_name='safety_scenario_reviewer_events' then
  if new.action<>'revoke' then return new;end if;
  select q.site_id into scope_site from psi_enterprise_private.safety_scenario_reviewer_qualifications q where q.tenant_id=new.tenant_id and q.id=new.qualification_id;
  reason:='safety_revoked';target:=new.qualification_id;
 elsif tg_table_name in ('safety_scenario_events','safety_scenario_recheck_holds') then
  if tg_table_name='safety_scenario_events' then
   if new.action<>'revoke' then return new;end if;
   reason:='canonical_withdrawn';
  else reason:='canonical_held';end if;
  select c.site_id into scope_site from psi_enterprise_private.safety_scenario_sets c where c.tenant_id=new.tenant_id and c.release_id=new.release_id and c.id=new.scenario_id;
  target:=new.scenario_id;release_scope:=new.release_id;
 elsif tg_table_name='education_translation_events' then
  if new.action<>'revoke' then return new;end if;
  select r.site_id into scope_site from psi_enterprise_private.participation_releases r where r.tenant_id=new.tenant_id and r.release_id=new.release_id;
  if scope_site is null then return new;end if;
  reason:='translation_withdrawn';target:=new.candidate_id;release_scope:=new.release_id;
 else raise exception 'Invalid hold trigger';end if;
 perform psi_enterprise_private.record_localization_recheck_holds(new.tenant_id,scope_site,new.actor_id,reason,target,release_scope);
 return new;
end $fn$;
revoke all on function psi_enterprise_private.localization_recheck_on_revocation() from public,anon,authenticated,service_role;
create trigger localization_hold_language after insert on psi_enterprise_private.safety_scenario_language_events for each row execute function psi_enterprise_private.localization_recheck_on_revocation();
create trigger localization_hold_safety after insert on psi_enterprise_private.safety_scenario_reviewer_events for each row execute function psi_enterprise_private.localization_recheck_on_revocation();
create trigger localization_hold_canonical after insert on psi_enterprise_private.safety_scenario_events for each row execute function psi_enterprise_private.localization_recheck_on_revocation();
create trigger localization_hold_canonical_recheck after insert on psi_enterprise_private.safety_scenario_recheck_holds for each row execute function psi_enterprise_private.localization_recheck_on_revocation();
create trigger localization_hold_translation after insert on psi_enterprise_private.education_translation_events for each row execute function psi_enterprise_private.localization_recheck_on_revocation();

create function psi_enterprise_private.scenario_localization_hold_recheck(p_tenant uuid,p_site uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid();
begin
 if actor is null or p_tenant is null or p_site is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,0));
 perform 1 from public.psi_enterprise_provisioners g join public.psi_tenant_memberships m using(tenant_id,user_id)
 join auth.users u on u.id=g.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where g.tenant_id=p_tenant and g.user_id=actor and g.active and m.status='active' and m.role='owner' for share of g,m,u;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,p_tenant,p_site) then raise exception 'Paused' using errcode='55000';end if;
 perform 1 from public.psi_tenant_sites where tenant_id=p_tenant and id=p_site and active for share;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 perform psi_enterprise_private.record_localization_recheck_holds(p_tenant,p_site,actor);
 return jsonb_build_object('siteId',p_site,'state','held','heldCount',(select count(*) from psi_enterprise_private.safety_scenario_localization_recheck_holds h join psi_enterprise_private.safety_scenario_sets c on c.tenant_id=h.tenant_id and c.release_id=h.release_id and c.id=h.scenario_id where h.tenant_id=p_tenant and c.site_id=p_site and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.scenario_id=h.scenario_id and z.localization_id=h.localization_id and z.action='revoke')));
end $fn$;
revoke all on function psi_enterprise_private.scenario_localization_hold_recheck(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_localization_hold_recheck(uuid,uuid) to authenticated;
create function public.psi_enterprise_scenario_localization_hold_recheck(p_tenant uuid,p_site uuid) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_localization_hold_recheck(p_tenant,p_site) $fn$;
revoke all on function public.psi_enterprise_scenario_localization_hold_recheck(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_localization_hold_recheck(uuid,uuid) to authenticated;


-- PHASE 05-7C4A: read-only deployment preflight. No assignment, response, scoring or worker access is created.
-- A candidate is an as-of snapshot, not permission to distribute. Future activation must revalidate every pin.
create function psi_enterprise_private.scenario_deployment_candidate(p_tenant uuid,p_site uuid,p_release uuid,p_scenario uuid,p_dimension text,p_source text,p_rubric_hash text,p_starts timestamptz,p_ends timestamptz,p_languages text[]) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare material jsonb; r public.psi_tenant_education_releases%rowtype; c psi_enterprise_private.safety_scenario_sets%rowtype; l psi_enterprise_private.safety_scenario_localizations%rowtype; detail jsonb; lng text; n int; target_count int; target_digest text; pins jsonb:='[]'::jsonb; now_at timestamptz:=clock_timestamp();
begin
 if p_starts is null or p_ends is null or not isfinite(p_starts) or not isfinite(p_ends) or p_starts<now_at or p_ends<=p_starts or p_ends-p_starts>interval '7 days' or p_languages is null or cardinality(p_languages) not between 1 and 12 or array_ndims(p_languages)<>1 or not ('ko'=any(p_languages)) or exists(select 1 from unnest(p_languages) x where x is null or x not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn')) or (select count(distinct x) from unnest(p_languages) x)<>cardinality(p_languages) then raise exception 'Invalid deployment scope' using errcode='22023';end if;
 -- Existing administrator, verified auth, tenant advisory lock, central control, site and source gates.
 material:=psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,'read',p_scenario,p_dimension,p_source);
 if material->>'rubricHash' is distinct from p_rubric_hash or material->>'state'<>'approve' or material->>'reviewStatus'<>'current' then raise exception 'Canonical evidence unavailable' using errcode='40001';end if;
 select * into c from psi_enterprise_private.safety_scenario_sets where tenant_id=p_tenant and release_id=p_release and id=p_scenario;
 if not exists(select 1 from psi_enterprise_private.safety_scenario_events a join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=a.tenant_id and q.id=a.qualification_id where a.tenant_id=p_tenant and a.release_id=p_release and a.scenario_id=p_scenario and a.action='approve' and q.expires_at>p_ends) then raise exception 'Canonical qualification ends before window' using errcode='40001';end if;
 select x.* into r from public.psi_tenant_education_releases x join public.psi_tenant_training_drafts d on d.tenant_id=x.tenant_id and d.id=x.draft_id and d.revision=x.draft_revision and d.worker_ids=x.worker_ids join public.psi_tenant_memberships m on m.tenant_id=x.tenant_id and m.user_id=x.created_by and m.status='active' and m.role in ('owner','admin')
 where x.tenant_id=p_tenant and x.id=p_release and not x.revoked and x.expires_at>=p_ends for share of x,d,m;
 if not found then raise exception 'Education window unavailable' using errcode='40001';end if;
 target_count:=cardinality(r.worker_ids);
 if target_count is null or target_count not between 1 and 10000 or (select count(distinct x) from unnest(r.worker_ids) x)<>target_count or (select count(*) from psi_enterprise_private.participation_targets t where t.tenant_id=p_tenant and t.release_id=p_release)<>target_count then raise exception 'Cohort mismatch' using errcode='40001';end if;
 -- Lock and verify the exact existing account-bound cohort, never accept target IDs from caller.
 perform 1 from psi_enterprise_private.participation_targets t
 join public.psi_tenant_worker_accounts a on a.tenant_id=t.tenant_id and a.worker_id=t.worker_id and a.user_id=t.user_id and a.revision=t.account_revision and a.active
 join public.psi_tenant_workers w on w.tenant_id=t.tenant_id and w.id=t.worker_id and w.active
 join auth.users u on u.id=t.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) and lower(u.email)=a.email
 where t.tenant_id=p_tenant and t.release_id=p_release and t.site_id=p_site and t.worker_id=any(r.worker_ids)
 and not psi_creator_private.command_target_blocked(t.user_id,p_tenant,p_site) for share of t,a,w,u;
 get diagnostics n=row_count;
 if n<>target_count then raise exception 'Cohort identity unavailable' using errcode='40001';end if;
 select encode(pg_catalog.sha256(convert_to(jsonb_agg(jsonb_build_array(t.worker_id,t.user_id,t.account_revision) order by t.worker_id)::text,'UTF8')),'hex') into target_digest
 from psi_enterprise_private.participation_targets t where t.tenant_id=p_tenant and t.release_id=p_release;
 foreach lng in array p_languages loop
  if lng='ko' then
   pins:=pins||jsonb_build_array(jsonb_build_object('language','ko','localizationId',null,'localizedHash',null,'translationId',null,'translationHash',null));
  else
   select count(*) into n from psi_enterprise_private.safety_scenario_localizations x join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.scenario_id=x.scenario_id and a.localization_id=x.id and a.action='approve'
   where x.tenant_id=p_tenant and x.release_id=p_release and x.scenario_id=p_scenario and x.language=lng and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke');
   if n<>1 then raise exception 'Unique approved language required' using errcode='40001';end if;
   select x.* into l from psi_enterprise_private.safety_scenario_localizations x join psi_enterprise_private.safety_scenario_localization_events a on a.tenant_id=x.tenant_id and a.release_id=x.release_id and a.scenario_id=x.scenario_id and a.localization_id=x.id and a.action='approve'
   where x.tenant_id=p_tenant and x.release_id=p_release and x.scenario_id=p_scenario and x.language=lng and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke');
   detail:=psi_enterprise_private.scenario_localization_admin(p_tenant,p_site,p_release,p_scenario,p_dimension,p_source,p_rubric_hash,'read',l.id);
   if detail->>'reviewEligible' is distinct from 'true' or detail->>'state' is distinct from 'approve' or detail->>'language' is distinct from lng then raise exception 'Language evidence unavailable' using errcode='40001';end if;
   if not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events a join psi_enterprise_private.safety_scenario_language_qualifications q on q.tenant_id=a.tenant_id and q.id=a.language_qualification_id join psi_enterprise_private.safety_scenario_reviewer_qualifications s on s.tenant_id=a.tenant_id and s.id=a.qualification_id where a.tenant_id=p_tenant and a.release_id=p_release and a.scenario_id=p_scenario and a.localization_id=l.id and a.action='approve' and q.expires_at>p_ends and s.expires_at>p_ends) then raise exception 'Language qualification ends before window' using errcode='40001';end if;
   pins:=pins||jsonb_build_array(jsonb_build_object('language',lng,'localizationId',l.id,'localizedHash',l.localized_hash,'translationId',l.translation_id,'translationHash',l.translation_hash));
  end if;
 end loop;
 now_at:=clock_timestamp();
 if now_at>=p_starts then raise exception 'Deployment window already started' using errcode='40001';end if;
 return jsonb_build_object('siteId',p_site,'releaseId',p_release,'scenarioId',p_scenario,'dimension',p_dimension,'sourceHash',p_source,'rubricHash',p_rubric_hash,'startsAt',p_starts,'endsAt',p_ends,'checkedAt',now_at,'state','candidate_only','assessmentEnabled',false,'targetCount',target_count,'cohortHash',target_digest,'languages',pins);
end $fn$;
revoke all on function psi_enterprise_private.scenario_deployment_candidate(uuid,uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text[]) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_deployment_candidate(uuid,uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text[]) to authenticated;
create function public.psi_enterprise_scenario_deployment_candidate(p_tenant uuid,p_site uuid,p_release uuid,p_scenario uuid,p_dimension text,p_source text,p_rubric_hash text,p_starts timestamptz,p_ends timestamptz,p_languages text[]) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_deployment_candidate(p_tenant,p_site,p_release,p_scenario,p_dimension,p_source,p_rubric_hash,p_starts,p_ends,p_languages) $fn$;
revoke all on function public.psi_enterprise_scenario_deployment_candidate(uuid,uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text[]) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_deployment_candidate(uuid,uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text[]) to authenticated;


-- PHASE 05-7C4C1: immutable review candidate, not a worker deployment.
create table psi_enterprise_private.safety_scenario_deployment_candidates(
 tenant_id uuid not null,site_id uuid not null,release_id uuid not null,id uuid not null,scenario_id uuid not null,
 dimension text not null check(dimension in ('hazard-awareness','stop-work-sensitivity')),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=16384),
 snapshot_hash text not null check(snapshot_hash=encode(pg_catalog.sha256(convert_to(snapshot::text,'UTF8')),'hex')),
 author_id uuid not null references auth.users(id),created_at timestamptz not null default clock_timestamp(),
 previous_candidate_id uuid,
 primary key(tenant_id,release_id,id),
 unique(tenant_id,site_id,release_id,dimension,id),
 check(previous_candidate_id is null or previous_candidate_id<>id),
 foreign key(tenant_id,site_id,release_id,dimension,previous_candidate_id) references psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,site_id,release_id,dimension,id) on delete restrict,
 foreign key(tenant_id,site_id,release_id) references psi_enterprise_private.participation_releases(tenant_id,site_id,release_id) on delete restrict,
 foreign key(tenant_id,release_id,scenario_id) references psi_enterprise_private.safety_scenario_sets(tenant_id,release_id,id) on delete restrict
);
-- One root and one successor per version in the same release/site/dimension chain.
create unique index deployment_candidate_root on psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,site_id,release_id,dimension) where previous_candidate_id is null;
create unique index deployment_candidate_successor on psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,site_id,release_id,dimension,previous_candidate_id) where previous_candidate_id is not null;
create table psi_enterprise_private.safety_scenario_deployment_events(
 tenant_id uuid not null,release_id uuid not null,candidate_id uuid not null,revision int not null,
 action text not null,actor_id uuid not null references auth.users(id),
 reason_code text not null,occurred_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,candidate_id,revision),
 foreign key(tenant_id,release_id,candidate_id) references psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,release_id,id) on delete restrict,
 check((revision=1 and action='approve' and reason_code='deployment_evidence_verified') or (revision in (1,2) and action='revoke' and reason_code='candidate_withdrawn'))
);
alter table psi_enterprise_private.safety_scenario_deployment_candidates enable row level security;
alter table psi_enterprise_private.safety_scenario_deployment_candidates force row level security;
alter table psi_enterprise_private.safety_scenario_deployment_events enable row level security;
alter table psi_enterprise_private.safety_scenario_deployment_events force row level security;
revoke all on psi_enterprise_private.safety_scenario_deployment_candidates,psi_enterprise_private.safety_scenario_deployment_events from public,anon,authenticated,service_role;

-- PHASE 05-7C4C4: append-only post-approval hold, independent of historic approval.
create table psi_enterprise_private.safety_scenario_deployment_recheck_holds(
 tenant_id uuid not null,release_id uuid not null,candidate_id uuid not null,
 approval_revision int not null default 1 check(approval_revision=1),
 actor_id uuid not null references auth.users(id),reason_code text not null,
 evidence_id uuid,evidence_revision int,evidence_at timestamptz,held_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,candidate_id),
 foreign key(tenant_id,release_id,candidate_id,approval_revision) references psi_enterprise_private.safety_scenario_deployment_events(tenant_id,release_id,candidate_id,revision) on delete restrict,
 check((reason_code='snapshot_recheck_failed' and evidence_id is null and evidence_revision is null and evidence_at is null) or (reason_code in ('canonical_withdrawn','canonical_held','localization_withdrawn','localization_held') and evidence_id is not null and evidence_revision is null and evidence_at is null) or (reason_code in ('worker_account_changed','education_release_revoked') and evidence_id is not null and evidence_revision is not null and evidence_revision>=2 and evidence_at is not null and evidence_at<=held_at and (reason_code<>'education_release_revoked' or (evidence_id=release_id and evidence_revision=2))))
);
alter table psi_enterprise_private.safety_scenario_deployment_recheck_holds enable row level security;
alter table psi_enterprise_private.safety_scenario_deployment_recheck_holds force row level security;
revoke all on psi_enterprise_private.safety_scenario_deployment_recheck_holds from public,anon,authenticated,service_role;

create function psi_enterprise_private.deployment_hold_on_material_change() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare reason text; evidence uuid; canonical uuid;
begin
 if tg_table_name='safety_scenario_events' then
  if new.action<>'revoke' then return new;end if;
  reason:='canonical_withdrawn';evidence:=new.scenario_id;
 elsif tg_table_name='safety_scenario_recheck_holds' then
  reason:='canonical_held';evidence:=new.scenario_id;
 elsif tg_table_name='safety_scenario_localization_events' then
  if new.action<>'revoke' then return new;end if;
  reason:='localization_withdrawn';evidence:=new.localization_id;
 elsif tg_table_name='safety_scenario_localization_recheck_holds' then
  reason:='localization_held';evidence:=new.localization_id;
 else raise exception 'Invalid deployment hold trigger';end if;
 canonical:=new.scenario_id;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.tenant_id::text,0));
 insert into psi_enterprise_private.safety_scenario_deployment_recheck_holds(tenant_id,release_id,candidate_id,actor_id,reason_code,evidence_id)
 select c.tenant_id,c.release_id,c.id,new.actor_id,reason,evidence
 from psi_enterprise_private.safety_scenario_deployment_candidates c
 join psi_enterprise_private.safety_scenario_deployment_events a on a.tenant_id=c.tenant_id and a.release_id=c.release_id and a.candidate_id=c.id and a.revision=1 and a.action='approve'
 where c.tenant_id=new.tenant_id and c.release_id=new.release_id and c.scenario_id=canonical
 and (reason in ('canonical_withdrawn','canonical_held') or exists(select 1 from jsonb_array_elements(c.snapshot->'languages') v where v->>'localizationId'=evidence::text))
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=c.tenant_id and z.release_id=c.release_id and z.candidate_id=c.id and z.action='revoke')
 on conflict(tenant_id,release_id,candidate_id) do nothing;
 return new;
end $fn$;
revoke all on function psi_enterprise_private.deployment_hold_on_material_change() from public,anon,authenticated,service_role;
create trigger deployment_hold_canonical after insert on psi_enterprise_private.safety_scenario_events for each row execute function psi_enterprise_private.deployment_hold_on_material_change();
create trigger deployment_hold_canonical_recheck after insert on psi_enterprise_private.safety_scenario_recheck_holds for each row execute function psi_enterprise_private.deployment_hold_on_material_change();
create trigger deployment_hold_localization after insert on psi_enterprise_private.safety_scenario_localization_events for each row execute function psi_enterprise_private.deployment_hold_on_material_change();
create trigger deployment_hold_localization_recheck after insert on psi_enterprise_private.safety_scenario_localization_recheck_holds for each row execute function psi_enterprise_private.deployment_hold_on_material_change();

create function psi_enterprise_private.scenario_deployment_review(p_tenant uuid,p_site uuid,p_release uuid,p_id uuid,p_op text,p_snapshot jsonb default null,p_hash text default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype; e psi_enterprise_private.safety_scenario_deployment_events%rowtype; proof jsonb; langs text[]; digest text; state text; checked timestamptz; scenario uuid; dim text; eligibility text; action_name text; receipt_at timestamptz; hold_row psi_enterprise_private.safety_scenario_deployment_recheck_holds%rowtype; item record; previous_id uuid; tips int; previous_withdrawn timestamptz; submitted_at timestamptz; lineage_rows jsonb:='[]'::jsonb; lineage_prev uuid; lineage_prev_created timestamptz; lineage_prev_revoke timestamptz; lineage_found boolean:=false; lineage_count int:=0; cause record; observed_at timestamptz;
begin
 if p_op is null or p_op not in ('list','submit','read','approve','revoke','receipt-submit','receipt-approve','receipt-revoke','hold-recheck','lineage') or (p_op in ('list','hold-recheck'))<>(p_id is null) then raise exception 'Invalid deployment operation' using errcode='22023';end if;
 -- Historical read/revoke must still work after source withdrawal; reuse list's authorization and lock.
 perform psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,'list',null,null,null);
 if p_op='hold-recheck' then
  if p_snapshot is not null or p_hash is not null or p_reason is not null then raise exception 'Invalid recheck' using errcode='22023';end if;
  if not exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=p_tenant and m.user_id=actor and m.role='owner' and m.status='active') then raise exception 'Owner recheck required' using errcode='42501';end if;
  -- Reconcile observed current failures before the planned start. No scheduler or auth table trigger.
  for item in select x.*,ap.occurred_at approval_at from psi_enterprise_private.safety_scenario_deployment_candidates x
   join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.candidate_id=x.id and ap.revision=1 and ap.action='approve'
   where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and (x.snapshot->>'startsAt')::timestamptz>clock_timestamp()
    and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.candidate_id=x.id and z.action='revoke')
    and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.candidate_id=x.id)
  loop
   eligibility:='recheck_required';
   begin
    select array_agg(v->>'language' order by i) into langs from jsonb_array_elements(item.snapshot->'languages') with ordinality as x(v,i);
    proof:=psi_enterprise_private.scenario_deployment_candidate(p_tenant,p_site,p_release,item.scenario_id,item.dimension,item.snapshot->>'sourceHash',item.snapshot->>'rubricHash',(item.snapshot->>'startsAt')::timestamptz,(item.snapshot->>'endsAt')::timestamptz,langs);
    if proof-'checkedAt'=item.snapshot then eligibility:='review_ready';end if;
   exception when sqlstate '40001' or sqlstate '42501' or sqlstate '55000' or sqlstate '22023' then eligibility:='recheck_required';
   end;
   if eligibility='recheck_required' and clock_timestamp()<(item.snapshot->>'startsAt')::timestamptz then
    -- Read only committed legacy events. Do not install a trigger acquiring a tenant lock after legacy row locks.
    observed_at:=clock_timestamp();
    select v.reason,v.evidence_id,v.revision,v.occurred_at into cause from (
     select 'worker_account_changed'::text reason,legacy_ev.worker_id evidence_id,legacy_ev.revision,legacy_ev.occurred_at
     from psi_enterprise_private.participation_targets t
     join public.psi_tenant_worker_account_events legacy_ev on legacy_ev.tenant_id=t.tenant_id and legacy_ev.worker_id=t.worker_id and legacy_ev.revision>t.account_revision
     where t.tenant_id=p_tenant and t.site_id=p_site and t.release_id=p_release
       and legacy_ev.occurred_at between item.approval_at and observed_at
     union all
     select 'education_release_revoked'::text,legacy_ev.release_id,legacy_ev.revision,legacy_ev.occurred_at
     from public.psi_tenant_education_release_events legacy_ev where legacy_ev.tenant_id=p_tenant and legacy_ev.release_id=p_release
       and legacy_ev.action='revoked' and legacy_ev.revision=2 and legacy_ev.occurred_at between item.approval_at and observed_at
    ) v order by v.occurred_at,v.reason,v.evidence_id,v.revision limit 1;
    if observed_at<(item.snapshot->>'startsAt')::timestamptz then
     insert into psi_enterprise_private.safety_scenario_deployment_recheck_holds(tenant_id,release_id,candidate_id,actor_id,reason_code,evidence_id,evidence_revision,evidence_at,held_at)
     values(p_tenant,p_release,item.id,actor,coalesce(cause.reason,'snapshot_recheck_failed'),cause.evidence_id,cause.revision,cause.occurred_at,observed_at) on conflict do nothing;
    end if;
   end if;
  end loop;
  return jsonb_build_object('siteId',p_site,'releaseId',p_release,'state','held','assessmentEnabled',false,'heldCount',(select count(*) from psi_enterprise_private.safety_scenario_deployment_recheck_holds h join psi_enterprise_private.safety_scenario_deployment_candidates x on x.tenant_id=h.tenant_id and x.release_id=h.release_id and x.id=h.candidate_id where h.tenant_id=p_tenant and h.release_id=p_release and x.site_id=p_site and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=h.tenant_id and z.release_id=h.release_id and z.candidate_id=h.candidate_id and z.action='revoke')));
 end if;
 if p_op='list' then
  if p_snapshot is not null or p_hash is not null or p_reason is not null then raise exception 'Invalid list' using errcode='22023';end if;
  return jsonb_build_object('siteId',p_site,'releaseId',p_release,'assessmentEnabled',false,'verification','historical_only','rows',coalesce((
   select jsonb_agg(to_jsonb(v) order by v."createdAt" desc,v.id) from (
    select x.id,x.scenario_id "scenarioId",x.dimension,x.snapshot_hash "snapshotHash",x.created_at "createdAt",x.snapshot->'startsAt' "startsAt",x.snapshot->'endsAt' "endsAt",x.snapshot->'targetCount' "targetCount",(x.author_id=actor) "ownSubmission",coalesce(z.action,'pending') state
    from psi_enterprise_private.safety_scenario_deployment_candidates x left join lateral(select ev.action from psi_enterprise_private.safety_scenario_deployment_events ev where ev.tenant_id=x.tenant_id and ev.release_id=x.release_id and ev.candidate_id=x.id order by ev.revision desc limit 1) z on true
    where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release order by x.created_at desc,x.id limit 201
   )v),'[]'::jsonb));
 end if;
 select * into c from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=p_tenant and release_id=p_release and id=p_id;
 if c.id is not null and c.site_id<>p_site then raise exception 'Forbidden' using errcode='42501';end if;
 if p_op='lineage' then
  if p_snapshot is not null or p_hash is not null or p_reason is not null then raise exception 'Invalid lineage' using errcode='22023';end if;
  if c.id is null then raise exception 'Forbidden' using errcode='42501';end if;
  -- Historical metadata only, same scope. Validate the whole chain at the direct RPC boundary.
  for item in select x.id,x.previous_candidate_id,x.scenario_id,x.created_at,
    ap.occurred_at approved_at,rv.occurred_at withdrawn_at,h.held_at,h.reason_code hold_reason
   from psi_enterprise_private.safety_scenario_deployment_candidates x
   left join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.candidate_id=x.id and ap.action='approve'
   left join psi_enterprise_private.safety_scenario_deployment_events rv on rv.tenant_id=x.tenant_id and rv.release_id=x.release_id and rv.candidate_id=x.id and rv.action='revoke'
   left join psi_enterprise_private.safety_scenario_deployment_recheck_holds h on h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.candidate_id=x.id
   where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.dimension=c.dimension
   order by x.created_at,x.id limit 201
  loop
   lineage_count:=lineage_count+1;
   if lineage_count>200 then raise exception 'Deployment lineage bound exceeded' using errcode='23514';end if;
   if item.previous_candidate_id is distinct from lineage_prev or (lineage_prev is not null and (lineage_prev_created>=item.created_at or lineage_prev_revoke is null or lineage_prev_revoke>item.created_at)) then raise exception 'Deployment lineage predecessor mismatch' using errcode='40001';end if;
   if item.approved_at<item.created_at or item.withdrawn_at<item.created_at or item.withdrawn_at<item.approved_at or (item.hold_reason is null)<>(item.held_at is null) or (item.held_at is not null and (item.approved_at is null or item.held_at<item.approved_at or item.held_at>item.withdrawn_at)) then raise exception 'Deployment lineage event mismatch' using errcode='40001';end if;
   lineage_rows:=lineage_rows||jsonb_build_array(jsonb_build_object('id',item.id,'scenarioId',item.scenario_id,'previousCandidateId',item.previous_candidate_id,'createdAt',item.created_at,'approvedAt',item.approved_at,'withdrawnAt',item.withdrawn_at,'holdReason',item.hold_reason,'heldAt',item.held_at,'state',case when item.withdrawn_at is not null then 'revoke' when item.approved_at is not null then 'approve' else 'pending' end));
   if item.id=p_id then lineage_found:=true;end if;
   lineage_prev:=item.id;lineage_prev_created:=item.created_at;lineage_prev_revoke:=item.withdrawn_at;
  end loop;
  if not lineage_found then raise exception 'Deployment lineage selected candidate missing' using errcode='40001';end if;
  return jsonb_build_object('siteId',p_site,'releaseId',p_release,'id',p_id,'dimension',c.dimension,'assessmentEnabled',false,'verification','metadata_only','rows',lineage_rows);
 end if;
 if p_op in ('receipt-submit','receipt-approve','receipt-revoke') then
  action_name:=substring(p_op from 9);
  if action_name='submit' then
   if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' or octet_length(p_snapshot::text)>16384 or p_hash is not null or p_reason is not null then raise exception 'Invalid receipt' using errcode='22023';end if;
   if c.id is not null and c.author_id=actor and c.snapshot=p_snapshot then receipt_at:=c.created_at;end if;
  else
   if p_snapshot is not null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_reason is distinct from (case when action_name='approve' then 'deployment_evidence_verified' else 'candidate_withdrawn' end) then raise exception 'Invalid receipt' using errcode='22023';end if;
   if c.id is not null and c.snapshot_hash=p_hash then
    select occurred_at into receipt_at from psi_enterprise_private.safety_scenario_deployment_events where tenant_id=p_tenant and release_id=p_release and candidate_id=p_id and action=action_name and actor_id=actor and reason_code=p_reason;
   end if;
  end if;
  return jsonb_build_object('id',p_id,'action',action_name,'state',case when receipt_at is null then 'not_confirmed' else 'received' end,'verification','self_exact','snapshotHash',case when receipt_at is null then null else c.snapshot_hash end,'receivedAt',receipt_at,'checkedAt',clock_timestamp(),'assessmentEnabled',false);
 end if;
 if p_op='submit' then
  if p_hash is not null or p_reason is not null or p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' or octet_length(p_snapshot::text)>16384 or jsonb_typeof(p_snapshot->'languages') is distinct from 'array' then raise exception 'Invalid snapshot' using errcode='22023';end if;
  if c.id is not null then
   if c.author_id<>actor or c.snapshot is distinct from p_snapshot then raise exception 'Candidate conflict' using errcode='23505';end if;
   return jsonb_build_object('id',c.id,'state','submitted','snapshotHash',c.snapshot_hash,'receivedAt',c.created_at,'assessmentEnabled',false);
  end if;
  scenario:=(p_snapshot->>'scenarioId')::uuid;dim:=p_snapshot->>'dimension';
  select array_agg(v->>'language' order by i) into langs from jsonb_array_elements(p_snapshot->'languages') with ordinality as x(v,i);
  proof:=psi_enterprise_private.scenario_deployment_candidate(p_tenant,p_site,p_release,scenario,dim,p_snapshot->>'sourceHash',p_snapshot->>'rubricHash',(p_snapshot->>'startsAt')::timestamptz,(p_snapshot->>'endsAt')::timestamptz,langs);
  -- Normalize time zone representation to canonical UTC instants before comparing other exact pins.
  if proof-'checkedAt' is distinct from p_snapshot then raise exception 'Candidate snapshot changed' using errcode='40001';end if;
  if exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates x where x.tenant_id=p_tenant and x.release_id=p_release and x.dimension=dim and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.candidate_id=x.id and z.action='revoke')) then raise exception 'Withdraw previous deployment candidate first' using errcode='40001';end if;
  if (select count(*) from psi_enterprise_private.safety_scenario_deployment_candidates where tenant_id=p_tenant and release_id=p_release)>=200 then raise exception 'Candidate limit' using errcode='23514';end if;
  -- Derive predecessor from the single withdrawn chain tip; clients cannot choose lineage.
  select count(*) into tips from psi_enterprise_private.safety_scenario_deployment_candidates x
  where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.dimension=dim
  and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates y where y.tenant_id=x.tenant_id and y.site_id=x.site_id and y.release_id=x.release_id and y.dimension=x.dimension and y.previous_candidate_id=x.id);
  if tips>1 or (tips=0 and exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates x where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.dimension=dim)) then raise exception 'Deployment predecessor ambiguous' using errcode='40001';end if;
  if tips=1 then
   select x.id into previous_id from psi_enterprise_private.safety_scenario_deployment_candidates x
   where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.dimension=dim
   and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_candidates y where y.tenant_id=x.tenant_id and y.site_id=x.site_id and y.release_id=x.release_id and y.dimension=x.dimension and y.previous_candidate_id=x.id);
   select z.occurred_at into previous_withdrawn from psi_enterprise_private.safety_scenario_deployment_events z where z.tenant_id=p_tenant and z.release_id=p_release and z.candidate_id=previous_id and z.action='revoke';
   if not found then raise exception 'Withdraw predecessor first' using errcode='40001';end if;
  end if;
  submitted_at:=clock_timestamp();
  if submitted_at>=(p_snapshot->>'startsAt')::timestamptz or (previous_id is not null and previous_withdrawn>submitted_at) then raise exception 'Deployment predecessor or window changed' using errcode='40001';end if;
  digest:=encode(pg_catalog.sha256(convert_to(p_snapshot::text,'UTF8')),'hex');
  insert into psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,site_id,release_id,id,scenario_id,dimension,snapshot,snapshot_hash,author_id,previous_candidate_id,created_at) values(p_tenant,p_site,p_release,p_id,scenario,dim,p_snapshot,digest,actor,previous_id,submitted_at) returning * into c;
  return jsonb_build_object('id',c.id,'state','submitted','snapshotHash',c.snapshot_hash,'receivedAt',c.created_at,'assessmentEnabled',false);
 end if;
 if c.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_snapshot is not null then raise exception 'Unexpected snapshot' using errcode='22023';end if;
 select * into e from psi_enterprise_private.safety_scenario_deployment_events where tenant_id=p_tenant and release_id=p_release and candidate_id=p_id order by revision desc limit 1;
 state:=coalesce(e.action,'pending');
 if p_op='read' then
  if p_hash is not null or p_reason is not null then raise exception 'Invalid read' using errcode='22023';end if;
  select * into hold_row from psi_enterprise_private.safety_scenario_deployment_recheck_holds where tenant_id=p_tenant and release_id=p_release and candidate_id=p_id;
  checked:=clock_timestamp();
  if state='revoke' then eligibility:='withdrawn';
  elsif checked>=(c.snapshot->>'endsAt')::timestamptz then eligibility:='window_ended';
  elsif checked>=(c.snapshot->>'startsAt')::timestamptz then eligibility:='window_started';
  elsif hold_row.candidate_id is not null then eligibility:='recheck_required';
  else
   eligibility:='recheck_required';
   begin
    select array_agg(v->>'language' order by i) into langs from jsonb_array_elements(c.snapshot->'languages') with ordinality as x(v,i);
    proof:=psi_enterprise_private.scenario_deployment_candidate(p_tenant,p_site,p_release,c.scenario_id,c.dimension,c.snapshot->>'sourceHash',c.snapshot->>'rubricHash',(c.snapshot->>'startsAt')::timestamptz,(c.snapshot->>'endsAt')::timestamptz,langs);
    if proof-'checkedAt'=c.snapshot then eligibility:='review_ready';end if;
   exception when sqlstate '40001' or sqlstate '42501' or sqlstate '55000' or sqlstate '22023' then eligibility:='recheck_required';
   end;
  end if;
  checked:=clock_timestamp();
  if state<>'revoke' and checked>=(c.snapshot->>'endsAt')::timestamptz then eligibility:='window_ended';
  elsif state<>'revoke' and checked>=(c.snapshot->>'startsAt')::timestamptz then eligibility:='window_started';end if;
  return jsonb_build_object('id',p_id,'snapshot',c.snapshot,'snapshotHash',c.snapshot_hash,'state',state,'ownSubmission',c.author_id=actor,'createdAt',c.created_at,'decidedAt',e.occurred_at,'eligibility',eligibility,'checkedAt',checked,'holdReason',hold_row.reason_code,'heldAt',hold_row.held_at,'previousCandidateId',c.previous_candidate_id,'assessmentEnabled',false);
 end if;
 if p_hash is distinct from c.snapshot_hash or p_reason is distinct from (case when p_op='approve' then 'deployment_evidence_verified' else 'candidate_withdrawn' end) then raise exception 'Decision mismatch' using errcode='40001';end if;
 -- Exact historical replay, even after later withdrawal, is not a new approval.
 select * into e from psi_enterprise_private.safety_scenario_deployment_events where tenant_id=p_tenant and release_id=p_release and candidate_id=p_id and action=p_op;
 if found then
  if e.actor_id<>actor or e.reason_code<>p_reason then raise exception 'Decision conflict' using errcode='23505';end if;
  return jsonb_build_object('id',p_id,'state',p_op,'snapshotHash',c.snapshot_hash,'receivedAt',e.occurred_at,'assessmentEnabled',false);
 end if;
 if state='revoke' then raise exception 'Candidate withdrawn' using errcode='40001';end if;
 if p_op='approve' then
  if c.author_id=actor then raise exception 'Independent approval required' using errcode='42501';end if;
  if state<>'pending' then raise exception 'Candidate not pending' using errcode='40001';end if;
  select array_agg(v->>'language' order by i) into langs from jsonb_array_elements(c.snapshot->'languages') with ordinality as x(v,i);
  proof:=psi_enterprise_private.scenario_deployment_candidate(p_tenant,p_site,p_release,c.scenario_id,c.dimension,c.snapshot->>'sourceHash',c.snapshot->>'rubricHash',(c.snapshot->>'startsAt')::timestamptz,(c.snapshot->>'endsAt')::timestamptz,langs);
  if proof-'checkedAt' is distinct from c.snapshot then raise exception 'Candidate snapshot changed' using errcode='40001';end if;
 end if;
 insert into psi_enterprise_private.safety_scenario_deployment_events(tenant_id,release_id,candidate_id,revision,action,actor_id,reason_code) values(p_tenant,p_release,p_id,case when state='approve' then 2 else 1 end,p_op,actor,p_reason) returning * into e;
 return jsonb_build_object('id',p_id,'state',p_op,'snapshotHash',c.snapshot_hash,'receivedAt',e.occurred_at,'assessmentEnabled',false);
end $fn$;
revoke all on function psi_enterprise_private.scenario_deployment_review(uuid,uuid,uuid,uuid,text,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_deployment_review(uuid,uuid,uuid,uuid,text,jsonb,text,text) to authenticated;
create function public.psi_enterprise_scenario_deployment_review(p_tenant uuid,p_site uuid,p_release uuid,p_id uuid,p_op text,p_snapshot jsonb default null,p_hash text default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_deployment_review(p_tenant,p_site,p_release,p_id,p_op,p_snapshot,p_hash,p_reason) $fn$;
revoke all on function public.psi_enterprise_scenario_deployment_review(uuid,uuid,uuid,uuid,text,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_deployment_review(uuid,uuid,uuid,uuid,text,jsonb,text,text) to authenticated;


-- PHASE 05-7C5A: worker-selected language metadata only. No assessment, response or assignment is created.
create function psi_enterprise_private.scenario_worker_access_candidate(p_release uuid,p_worker uuid,p_candidate uuid,p_language text default null) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); own_target psi_enterprise_private.participation_targets%rowtype; c psi_enterprise_private.safety_scenario_deployment_candidates%rowtype; r public.psi_tenant_education_releases%rowtype; sc psi_enterprise_private.safety_scenario_sets%rowtype; loc psi_enterprise_private.safety_scenario_localizations%rowtype; pin jsonb; lng text; langs text[]:=array[]::text[]; source_digest text; cohort_digest text; n int; starts_at timestamptz; ends_at timestamptz; checked timestamptz;
 unavailable jsonb:=jsonb_build_object('state','unavailable','assessmentEnabled',false);
begin
 if actor is null or p_release is null or p_worker is null or p_candidate is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_language is not null and p_language not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then raise exception 'Invalid language' using errcode='22023';end if;
 -- Existing worker read acquires the tenant lock and validates verified auth, exact target account revision, site and education.
 if coalesce(psi_enterprise_private.participation_worker(p_release,p_worker)->>'state','unavailable') not in ('open','received') then return unavailable;end if;
 select t.* into own_target from psi_enterprise_private.participation_targets t where t.release_id=p_release and t.worker_id=p_worker and t.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_array_length(psi_creator_private.command_pauses())>0 or psi_creator_private.command_target_blocked(actor,own_target.tenant_id,own_target.site_id) then raise exception 'Paused' using errcode='55000';end if;
 select x.* into c from psi_enterprise_private.safety_scenario_deployment_candidates x
 join psi_enterprise_private.safety_scenario_deployment_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.candidate_id=x.id and ap.revision=1 and ap.action='approve' and ap.actor_id<>x.author_id
 where x.tenant_id=own_target.tenant_id and x.site_id=own_target.site_id and x.release_id=p_release and x.id=p_candidate
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_events rv where rv.tenant_id=x.tenant_id and rv.release_id=x.release_id and rv.candidate_id=x.id and rv.action='revoke')
 and not exists(select 1 from psi_enterprise_private.safety_scenario_deployment_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.candidate_id=x.id);
 if not found then return unavailable;end if;
 if c.snapshot_hash is distinct from encode(pg_catalog.sha256(convert_to(c.snapshot::text,'UTF8')),'hex') or c.snapshot->>'siteId' is distinct from c.site_id::text or c.snapshot->>'releaseId' is distinct from p_release::text or c.snapshot->>'scenarioId' is distinct from c.scenario_id::text or c.snapshot->>'dimension' is distinct from c.dimension or c.snapshot->>'state' is distinct from 'candidate_only' or c.snapshot->'assessmentEnabled' is distinct from 'false'::jsonb then return unavailable;end if;
 starts_at:=(c.snapshot->>'startsAt')::timestamptz;ends_at:=(c.snapshot->>'endsAt')::timestamptz;
 -- This pilot deliberately exposes selection only BEFORE the proposed assessment window.
 if starts_at is null or ends_at is null or not isfinite(starts_at) or not isfinite(ends_at) or starts_at<=clock_timestamp() or ends_at<=starts_at or ends_at-starts_at>interval '7 days' then return unavailable;end if;
 select x.* into r from public.psi_tenant_education_releases x join public.psi_tenant_training_drafts d on d.tenant_id=x.tenant_id and d.id=x.draft_id and d.revision=x.draft_revision and d.worker_ids=x.worker_ids
 join public.psi_tenant_memberships m on m.tenant_id=x.tenant_id and m.user_id=x.created_by and m.status='active' and m.role in ('owner','admin')
 where x.tenant_id=c.tenant_id and x.id=p_release and not x.revoked and x.expires_at>=ends_at for share of x,d,m;
 if not found then return unavailable;end if;
 source_digest:=encode(pg_catalog.sha256(convert_to(r.source_text_ko,'UTF8')),'hex');
 if c.snapshot->>'sourceHash' is distinct from source_digest then return unavailable;end if;
 -- Whole-cohort consistency is checked even for an individual preview; no target count or identity is returned.
 if cardinality(r.worker_ids) is null or cardinality(r.worker_ids) not between 1 and 10000 or cardinality(r.worker_ids)<>(select count(distinct w) from unnest(r.worker_ids) w)
 or c.snapshot->>'targetCount' is distinct from cardinality(r.worker_ids)::text or cardinality(r.worker_ids)<>(select count(*) from psi_enterprise_private.participation_targets t where t.tenant_id=c.tenant_id and t.release_id=p_release) then return unavailable;end if;
 perform 1 from psi_enterprise_private.participation_targets t
 join public.psi_tenant_worker_accounts a on a.tenant_id=t.tenant_id and a.worker_id=t.worker_id and a.user_id=t.user_id and a.revision=t.account_revision and a.active
 join public.psi_tenant_workers w on w.tenant_id=t.tenant_id and w.id=t.worker_id and w.active
 join auth.users u on u.id=t.user_id and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp()) and lower(u.email)=a.email
 where t.tenant_id=c.tenant_id and t.release_id=p_release and t.site_id=c.site_id and t.worker_id=any(r.worker_ids) and not psi_creator_private.command_target_blocked(t.user_id,c.tenant_id,c.site_id) for share of t,a,w,u;
 get diagnostics n=row_count;
 if n<>cardinality(r.worker_ids) then return unavailable;end if;
 select encode(pg_catalog.sha256(convert_to(jsonb_agg(jsonb_build_array(t.worker_id,t.user_id,t.account_revision) order by t.worker_id)::text,'UTF8')),'hex') into cohort_digest from psi_enterprise_private.participation_targets t where t.tenant_id=c.tenant_id and t.release_id=p_release;
 if c.snapshot->>'cohortHash' is distinct from cohort_digest then return unavailable;end if;
 select x.* into sc from psi_enterprise_private.safety_scenario_sets x
 join psi_enterprise_private.safety_scenario_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.scenario_id=x.id and ap.action='approve' and ap.actor_id<>x.author_id
 join psi_enterprise_private.safety_scenario_reviewer_qualifications q on q.tenant_id=ap.tenant_id and q.id=ap.qualification_id and q.expires_at>ends_at
 where x.tenant_id=c.tenant_id and x.site_id=c.site_id and x.release_id=p_release and x.id=c.scenario_id and x.dimension=c.dimension and x.source_hash=source_digest and x.rubric_hash=c.snapshot->>'rubricHash'
 and x.rubric_hash=encode(pg_catalog.sha256(convert_to(x.rubric::text,'UTF8')),'hex') and psi_enterprise_private.validate_safety_scenario(x.dimension,x.rubric)
 and psi_enterprise_private.scenario_qualification_current(x.tenant_id,x.site_id,x.dimension,ap.actor_id,ap.qualification_id)
 and not exists(select 1 from psi_enterprise_private.safety_scenario_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.id and z.action='revoke')
 and not exists(select 1 from psi_enterprise_private.safety_scenario_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.scenario_id=x.id);
 if not found then return unavailable;end if;
 if jsonb_typeof(c.snapshot->'languages') is distinct from 'array' or jsonb_array_length(c.snapshot->'languages') not between 1 and 12 then return unavailable;end if;
 for pin in select value from jsonb_array_elements(c.snapshot->'languages') loop
  lng:=pin->>'language';
  if lng is null or lng=any(langs) or lng not in ('ko','vi','zh','th','km','uz','id','mn','ru','my','kk','bn') then return unavailable;end if;
  if lng='ko' then
   if pin is distinct from jsonb_build_object('language','ko','localizationId',null,'localizedHash',null,'translationId',null,'translationHash',null) then return unavailable;end if;
  else
   select x.* into loc from psi_enterprise_private.safety_scenario_localizations x
   join psi_enterprise_private.safety_scenario_localization_events ap on ap.tenant_id=x.tenant_id and ap.release_id=x.release_id and ap.scenario_id=x.scenario_id and ap.localization_id=x.id and ap.action='approve' and ap.actor_id<>x.author_id and ap.actor_id<>sc.author_id
   join psi_enterprise_private.safety_scenario_language_qualifications lq on lq.tenant_id=ap.tenant_id and lq.id=ap.language_qualification_id and lq.expires_at>ends_at
   join psi_enterprise_private.safety_scenario_reviewer_qualifications sq on sq.tenant_id=ap.tenant_id and sq.id=ap.qualification_id and sq.expires_at>ends_at
   join psi_enterprise_private.education_translation_candidates tr on tr.tenant_id=x.tenant_id and tr.release_id=x.release_id and tr.id=x.translation_id and tr.language=x.language and tr.source_hash=source_digest and tr.body_hash=x.translation_hash and tr.body_hash=encode(pg_catalog.sha256(convert_to(tr.body,'UTF8')),'hex')
   join psi_enterprise_private.education_translation_events ta on ta.tenant_id=tr.tenant_id and ta.release_id=tr.release_id and ta.candidate_id=tr.id and ta.action='approve' and ta.actor_id<>tr.author_id
   where x.tenant_id=c.tenant_id and x.release_id=p_release and x.scenario_id=sc.id and x.id::text=pin->>'localizationId' and x.language=lng and x.source_hash=source_digest and x.rubric_hash=sc.rubric_hash
   and x.localized_hash=encode(pg_catalog.sha256(convert_to(x.localized::text,'UTF8')),'hex') and psi_enterprise_private.validate_scenario_localization(sc.rubric,x.localized)
   and psi_enterprise_private.scenario_language_current(c.tenant_id,c.site_id,c.dimension,ap.actor_id,ap.qualification_id,lng,ap.language_qualification_id)
   and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.scenario_id=x.scenario_id and z.localization_id=x.id and z.action='revoke')
   and not exists(select 1 from psi_enterprise_private.safety_scenario_localization_recheck_holds h where h.tenant_id=x.tenant_id and h.release_id=x.release_id and h.scenario_id=x.scenario_id and h.localization_id=x.id)
   and not exists(select 1 from psi_enterprise_private.education_translation_events z where z.tenant_id=tr.tenant_id and z.release_id=tr.release_id and z.candidate_id=tr.id and z.action='revoke');
   if not found or pin is distinct from jsonb_build_object('language',lng,'localizationId',loc.id,'localizedHash',loc.localized_hash,'translationId',loc.translation_id,'translationHash',loc.translation_hash) then return unavailable;end if;
  end if;
  langs:=array_append(langs,lng);
 end loop;
 if not ('ko'=any(langs)) or (p_language is not null and not (p_language=any(langs))) then return unavailable;end if;
 checked:=clock_timestamp();
 if checked>=starts_at then return unavailable;end if;
 -- No default language, nationality inference, original material, answer keys, personal identifiers or write capability.
 return jsonb_build_object('state','selection_only','assessmentEnabled',false,'releaseId',p_release,'candidateId',c.id,'dimension',c.dimension,'languages',to_jsonb(langs),'selectedLanguage',p_language,'checkedAt',checked,'startsAt',starts_at,'endsAt',ends_at);
end $fn$;
revoke all on function psi_enterprise_private.scenario_worker_access_candidate(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_worker_access_candidate(uuid,uuid,uuid,text) to authenticated;
create function public.psi_enterprise_scenario_worker_access_candidate(p_release uuid,p_worker uuid,p_candidate uuid,p_language text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_worker_access_candidate(p_release,p_worker,p_candidate,p_language) $fn$;
revoke all on function public.psi_enterprise_scenario_worker_access_candidate(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_scenario_worker_access_candidate(uuid,uuid,uuid,text) to authenticated;


-- PHASE 05-7C5C1: individually authorized preview locator, never a bearer credential.
create table psi_enterprise_private.safety_scenario_worker_links(
 id uuid primary key,tenant_id uuid not null,site_id uuid not null,release_id uuid not null,candidate_id uuid not null,worker_id uuid not null,
 user_id uuid not null references auth.users(id),account_revision int not null,snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),
 issued_by uuid not null references auth.users(id),issued_at timestamptz not null,expires_at timestamptz not null,
 revoked_by uuid references auth.users(id),revoked_at timestamptz,
 foreign key(tenant_id,release_id,candidate_id) references psi_enterprise_private.safety_scenario_deployment_candidates(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict,
 check(expires_at>issued_at and expires_at<=issued_at+interval '24 hours'),
 check((revoked_by is null and revoked_at is null) or (revoked_by is not null and revoked_at is not null and revoked_at>=issued_at))
);
alter table psi_enterprise_private.safety_scenario_worker_links enable row level security;
alter table psi_enterprise_private.safety_scenario_worker_links force row level security;
revoke all on psi_enterprise_private.safety_scenario_worker_links from public,anon,authenticated,service_role;
create index scenario_worker_link_scope on psi_enterprise_private.safety_scenario_worker_links(tenant_id,release_id,candidate_id,worker_id);
create function psi_enterprise_private.scenario_worker_link_admin(p_tenant uuid,p_site uuid,p_release uuid,p_candidate uuid,p_worker uuid,p_id uuid,p_op text,p_expires timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare actor uuid:=auth.uid(); l psi_enterprise_private.safety_scenario_worker_links%rowtype; t psi_enterprise_private.participation_targets%rowtype; proof jsonb; checked timestamptz; page_rows jsonb; page_count int; cursor_id uuid; receipt_at timestamptz; action_name text;
begin
 if p_op is null or p_op not in ('issue','revoke','list','receipt-issue','receipt-revoke') or p_candidate is null or (p_op='list' and (p_worker is not null or p_expires is not null)) or (p_op<>'list' and (p_id is null or p_worker is null or (p_op in ('issue','receipt-issue'))<>(p_expires is not null))) then raise exception 'Invalid link request' using errcode='22023';end if;
 perform psi_enterprise_private.safety_scenario_admin(p_tenant,p_site,p_release,'list',null,null,null);
 if not exists(select 1 from public.psi_tenant_memberships m where m.tenant_id=p_tenant and m.user_id=actor and m.role='owner' and m.status='active') then raise exception 'Owner required' using errcode='42501';end if;
 if p_op='list' then
  proof:=psi_enterprise_private.scenario_deployment_review(p_tenant,p_site,p_release,p_candidate,'read',null,null,null);
  checked:=clock_timestamp();
  -- Owner-only target page. Historical locator state is distinct from current candidate eligibility.
  with page as (
   select pt.worker_id,w.name,w.worker_code,x.id link_id,x.issued_at,x.expires_at
   from psi_enterprise_private.participation_targets pt
   join public.psi_tenant_workers w on w.tenant_id=pt.tenant_id and w.id=pt.worker_id
   left join lateral(select z.id,z.issued_at,z.expires_at from psi_enterprise_private.safety_scenario_worker_links z where z.tenant_id=pt.tenant_id and z.site_id=pt.site_id and z.release_id=pt.release_id and z.candidate_id=p_candidate and z.worker_id=pt.worker_id and z.revoked_at is null and z.expires_at>checked order by z.issued_at desc,z.id limit 1) x on true
   where pt.tenant_id=p_tenant and pt.site_id=p_site and pt.release_id=p_release and (p_id is null or pt.worker_id>p_id)
   order by pt.worker_id limit 101
  ), first_page as(select * from page order by worker_id limit 100)
  select coalesce((select jsonb_agg(jsonb_build_object('workerId',worker_id,'name',name,'workerCode',worker_code,'link',case when link_id is null then null else jsonb_build_object('id',link_id,'issuedAt',issued_at,'expiresAt',expires_at) end) order by worker_id) from first_page),'[]'::jsonb),(select count(*) from page),(select worker_id from first_page order by worker_id desc limit 1)
  into page_rows,page_count,cursor_id;
  return jsonb_build_object('siteId',p_site,'releaseId',p_release,'candidateId',p_candidate,'checkedAt',checked,'startsAt',proof->'snapshot'->>'startsAt','canIssue',coalesce(proof->>'state'='approve' and proof->>'eligibility'='review_ready' and checked<(proof->'snapshot'->>'startsAt')::timestamptz,false),'rows',page_rows,'nextAfter',case when page_count>100 then cursor_id else null end,'assessmentEnabled',false);
 end if;
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=p_id;
 if p_op in ('receipt-issue','receipt-revoke') then
  action_name:=substring(p_op from 9);checked:=clock_timestamp();
  if l.id is not null and l.tenant_id=p_tenant and l.site_id=p_site and l.release_id=p_release and l.candidate_id=p_candidate and l.worker_id=p_worker then
   if action_name='issue' and l.issued_by=actor and l.expires_at=p_expires then receipt_at:=l.issued_at;
   elsif action_name='revoke' and l.revoked_by=actor and l.revoked_at is not null then receipt_at:=l.revoked_at;end if;
  end if;
  return jsonb_build_object('id',p_id,'action',action_name,'state',case when receipt_at is null then 'not_confirmed' else 'received' end,'receivedAt',receipt_at,'checkedAt',checked,'verification','self_exact','assessmentEnabled',false);
 end if;
 if l.id is not null and (l.tenant_id is distinct from p_tenant or l.site_id is distinct from p_site or l.release_id is distinct from p_release or l.candidate_id is distinct from p_candidate or l.worker_id is distinct from p_worker) then raise exception 'Link scope conflict' using errcode='40001';end if;
 if p_op='revoke' then
  if l.id is null then raise exception 'Forbidden' using errcode='42501';end if;
  if l.revoked_at is null then update psi_enterprise_private.safety_scenario_worker_links set revoked_at=clock_timestamp(),revoked_by=actor where id=p_id returning * into l;end if;
  return jsonb_build_object('id',l.id,'state','revoked','revokedAt',l.revoked_at,'assessmentEnabled',false);
 end if;
 proof:=psi_enterprise_private.scenario_deployment_review(p_tenant,p_site,p_release,p_candidate,'read',null,null,null);
 checked:=clock_timestamp();
 if proof->>'state' is distinct from 'approve' or proof->>'eligibility' is distinct from 'review_ready' or not isfinite(p_expires) or p_expires<=checked or p_expires>checked+interval '24 hours' or p_expires>(proof->'snapshot'->>'startsAt')::timestamptz then raise exception 'Link not eligible' using errcode='40001';end if;
 select x.* into t from psi_enterprise_private.participation_targets x where x.tenant_id=p_tenant and x.site_id=p_site and x.release_id=p_release and x.worker_id=p_worker;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 if l.id is not null then
  if l.issued_by<>actor or l.expires_at<>p_expires or l.revoked_at is not null or l.snapshot_hash is distinct from proof->>'snapshotHash' or l.user_id<>t.user_id or l.account_revision<>t.account_revision then raise exception 'Link replay conflict' using errcode='40001';end if;
 else
  if exists(select 1 from psi_enterprise_private.safety_scenario_worker_links x where x.tenant_id=p_tenant and x.release_id=p_release and x.candidate_id=p_candidate and x.worker_id=p_worker and x.revoked_at is null and x.expires_at>checked) then raise exception 'Revoke existing link first' using errcode='40001';end if;
  insert into psi_enterprise_private.safety_scenario_worker_links(id,tenant_id,site_id,release_id,candidate_id,worker_id,user_id,account_revision,snapshot_hash,issued_by,issued_at,expires_at) values(p_id,p_tenant,p_site,p_release,p_candidate,p_worker,t.user_id,t.account_revision,proof->>'snapshotHash',actor,checked,p_expires) returning * into l;
 end if;
 return jsonb_build_object('id',l.id,'state','issued','issuedAt',l.issued_at,'expiresAt',l.expires_at,'assessmentEnabled',false);
end $fn$;
create function psi_enterprise_private.scenario_worker_link_read(p_id uuid,p_language text default null) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare l psi_enterprise_private.safety_scenario_worker_links%rowtype; actor uuid:=auth.uid(); proof jsonb; checked timestamptz;
begin
 if actor is null or p_id is null then raise exception 'Forbidden' using errcode='42501';end if;
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=p_id and x.user_id=actor;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 -- Same tenant lock order as worker preview and manager review. Re-read after locking.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(l.tenant_id::text,0));
 select x.* into l from psi_enterprise_private.safety_scenario_worker_links x where x.id=p_id and x.user_id=actor;
 if not found or l.revoked_at is not null or l.expires_at<=clock_timestamp() then return jsonb_build_object('state','unavailable','assessmentEnabled',false);end if;
 proof:=psi_enterprise_private.scenario_worker_access_candidate(l.release_id,l.worker_id,l.candidate_id,p_language);
 if proof->>'state' is distinct from 'selection_only' then return jsonb_build_object('state','unavailable','assessmentEnabled',false);end if;
 if not exists(select 1 from psi_enterprise_private.participation_targets t join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=t.tenant_id and c.release_id=t.release_id and c.id=l.candidate_id and c.site_id=t.site_id where t.tenant_id=l.tenant_id and t.site_id=l.site_id and t.release_id=l.release_id and t.worker_id=l.worker_id and t.user_id=actor and t.account_revision=l.account_revision and c.snapshot_hash=l.snapshot_hash) then return jsonb_build_object('state','unavailable','assessmentEnabled',false);end if;
 checked:=clock_timestamp();
 if checked>=l.expires_at or checked>=(proof->>'startsAt')::timestamptz then return jsonb_build_object('state','unavailable','assessmentEnabled',false);end if;
 return proof||jsonb_build_object('accessId',l.id,'workerId',l.worker_id,'expiresAt',l.expires_at);
end $fn$;
create function public.psi_enterprise_scenario_worker_link_admin(p_tenant uuid,p_site uuid,p_release uuid,p_candidate uuid,p_worker uuid,p_id uuid,p_op text,p_expires timestamptz default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_worker_link_admin(p_tenant,p_site,p_release,p_candidate,p_worker,p_id,p_op,p_expires) $fn$;
create function public.psi_enterprise_scenario_worker_link_read(p_id uuid,p_language text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.scenario_worker_link_read(p_id,p_language) $fn$;
revoke all on function psi_enterprise_private.scenario_worker_link_admin(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamptz),public.psi_enterprise_scenario_worker_link_admin(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamptz),psi_enterprise_private.scenario_worker_link_read(uuid,text),public.psi_enterprise_scenario_worker_link_read(uuid,text) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.scenario_worker_link_admin(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamptz),public.psi_enterprise_scenario_worker_link_admin(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamptz),psi_enterprise_private.scenario_worker_link_read(uuid,text),public.psi_enterprise_scenario_worker_link_read(uuid,text) to authenticated;

commit;

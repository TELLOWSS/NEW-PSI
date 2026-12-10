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
 translation_id uuid not null,translation_hash text not null check(translation_hash ~ '^[0-9a-f]{64}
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
   select q.id,q.created_at,(q.author_id=actor) own_submission,coalesce(e.action,'pending') state,jsonb_array_length(q.questions) question_count
   from psi_enterprise_private.education_quiz_sets q left join lateral(select action from psi_enterprise_private.education_quiz_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.id order by revision desc limit 1)e on true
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
   select q.id,q.language,q.translation_id,q.translation_hash,q.created_at,(q.author_id=actor) own_submission,coalesce(e.action,'pending') state
   from psi_enterprise_private.education_quiz_localizations q left join lateral(select action from psi_enterprise_private.education_quiz_localization_events z where z.tenant_id=q.tenant_id and z.release_id=q.release_id and z.quiz_id=q.quiz_id and z.localization_id=q.id order by revision desc limit 1)e on true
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
commit;
),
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
 correct_count int not null,question_count int not null,received_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,release_id,quiz_id,worker_id),unique(tenant_id,release_id,request_id),
 foreign key(tenant_id,release_id,quiz_id) references psi_enterprise_private.education_quiz_sets(tenant_id,release_id,id) on delete restrict,
 foreign key(tenant_id,release_id,worker_id) references psi_enterprise_private.participation_targets(tenant_id,release_id,worker_id) on delete restrict,
 check(question_count between 1 and 20 and correct_count between 0 and question_count),
 check(jsonb_typeof(answers)='array' and jsonb_array_length(answers)=question_count)
);
do $fn$ declare t text;begin
 foreach t in array array['education_quiz_sets','education_quiz_events','education_quiz_responses'] loop
 execute format('alter table psi_enterprise_private.%I enable row level security',t);
 execute format('alter table psi_enterprise_private.%I force row level security',t);
 execute format('revoke all on psi_enterprise_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $fn$;
create function psi_enterprise_private.quiz_admin(p_tenant uuid,p_site uuid,p_release uuid,p_op text,p_id uuid,p_source text,p_questions jsonb default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); material jsonb; c psi_enterprise_private.education_quiz_sets%rowtype; e psi_enterprise_private.education_quiz_events%rowtype; q jsonb; v jsonb; n int;
begin
 if actor is null or p_id is null or p_op is null or p_op not in ('read','submit','approve','reject','revoke') then raise exception 'Invalid or forbidden' using errcode='42501';end if;
 -- Existing admin gate checks explicit provisioner, tenant, site, release and locks tenant.
 material:=psi_enterprise_private.translation_admin(p_tenant,p_site,p_release,'list');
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
create function psi_enterprise_private.quiz_worker(p_release uuid,p_worker uuid,p_language text,p_quiz uuid default null,p_request uuid default null,p_answers jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v jsonb;t uuid;h text;c psi_enterprise_private.education_quiz_sets%rowtype;r psi_enterprise_private.education_quiz_responses%rowtype;q jsonb;a jsonb;i int:=0;correct int:=0;n int;
begin
 if auth.uid() is null or p_language is distinct from 'ko' then raise exception 'Korean-only pilot' using errcode='42501';end if;
 -- Reuse immutable target identity, verified account, site, release and draft validity.
 v:=psi_enterprise_private.participation_worker(p_release,p_worker);
 if v->>'state'='not_enabled' then return jsonb_build_object('state','unavailable');end if;
 select tenant_id,encode(pg_catalog.sha256(convert_to(source_text_ko,'UTF8')),'hex') into t,h from public.psi_tenant_education_releases where id=p_release;
 select x.* into c from psi_enterprise_private.education_quiz_sets x join psi_enterprise_private.education_quiz_events e on e.tenant_id=x.tenant_id and e.release_id=x.release_id and e.quiz_id=x.id and e.action='approve'
 where x.tenant_id=t and x.release_id=p_release and x.source_hash=h and not exists(select 1 from psi_enterprise_private.education_quiz_events z where z.tenant_id=x.tenant_id and z.release_id=x.release_id and z.quiz_id=x.id and z.action='revoke');
 if not found then
  if p_request is not null or p_answers is not null or p_quiz is not null then raise exception 'Quiz unavailable' using errcode='40001';end if;
  return jsonb_build_object('state','unavailable');
 end if;
 select * into r from psi_enterprise_private.education_quiz_responses where tenant_id=t and release_id=p_release and quiz_id=c.id and worker_id=p_worker;
 if p_request is null then
  if p_answers is not null or p_quiz is not null then raise exception 'Invalid' using errcode='22023';end if;
  if r.request_id is not null then return jsonb_build_object('state','received','quizId',c.id,'requestId',r.request_id,'receivedAt',r.received_at,'language',r.language,'localizationId',r.localization_id);end if;
  return jsonb_build_object('state','open','quizId',c.id,'language','ko','sourceHash',h,'questions',(select jsonb_agg(value-array['correctIndex','sourceReference'] order by ordinality) from jsonb_array_elements(c.questions) with ordinality));
 end if;
 if p_quiz is distinct from c.id then raise exception 'Quiz conflict' using errcode='40001';end if;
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
  if r.actor_id<>auth.uid() or r.request_id<>p_request or r.answers<>p_answers then raise exception 'Conflict' using errcode='23505';end if;
 else
  insert into psi_enterprise_private.education_quiz_responses(tenant_id,release_id,quiz_id,worker_id,actor_id,request_id,answers,correct_count,question_count)
  values(t,p_release,c.id,p_worker,auth.uid(),p_request,p_answers,correct,n) returning * into r;
 end if;
 return jsonb_build_object('state','received','quizId',c.id,'requestId',r.request_id,'receivedAt',r.received_at,'language',r.language,'localizationId',r.localization_id);
end $fn$;
-- Private functions and invoker wrappers mirror existing pilot boundary. No browser service key.
revoke all on function psi_enterprise_private.quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),psi_enterprise_private.quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function psi_enterprise_private.quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),psi_enterprise_private.quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) to authenticated;
create function public.psi_enterprise_quiz_admin(p_tenant uuid,p_site uuid,p_release uuid,p_op text,p_id uuid,p_source text,p_questions jsonb default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_admin(p_tenant,p_site,p_release,p_op,p_id,p_source,p_questions,p_reason) $fn$;
create function public.psi_enterprise_quiz_worker(p_release uuid,p_worker uuid,p_language text,p_quiz uuid default null,p_request uuid default null,p_answers jsonb default null) returns jsonb language sql security invoker set search_path='' as $fn$ select psi_enterprise_private.quiz_worker(p_release,p_worker,p_language,p_quiz,p_request,p_answers) $fn$;
revoke all on function public.psi_enterprise_quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),public.psi_enterprise_quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.psi_enterprise_quiz_admin(uuid,uuid,uuid,text,uuid,text,jsonb,text),public.psi_enterprise_quiz_worker(uuid,uuid,text,uuid,uuid,jsonb,uuid) to authenticated;
commit;

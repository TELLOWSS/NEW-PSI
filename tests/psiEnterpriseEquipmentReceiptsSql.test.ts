import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import {nativeMode,nativeSession,verifyNativeDeploymentRace} from './helpers/nativeDeploymentRace';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
const uuid=(n:number)=>'e9400000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,other,site,siteB,siteOther,owner,field,hq,exec,fieldB,record]=Array.from({length:11},(_,i)=>uuid(i+1));
const photo='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKp0AAAAASUVORK5CYII=';
const hash=createHash('sha256').update(Buffer.from(photo,'base64')).digest('hex');
let db:PGlite;
const who=async(user:string)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);};
const write=async(action:string,expected:number,request:string,opts:{s?:string;t?:string;id?:string;file?:string;note?:string}={})=>{
 const withFile=action==='submit'||action==='resubmit';
 return (await db.query<{j:any}>('select public.psi_enterprise_equipment_write($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[opts.t||tenant,opts.s||site,opts.id||record,request,expected,action,action==='submit'?'펌프카 001':null,opts.note||'합성 점검 기록',withFile?'image/png':null,withFile?(opts.file||photo):null])).rows[0].j;
};
const read=async(s=site,id:string|null=null,rev:number|null=null,t=tenant)=>(await db.query<{j:any}>('select public.psi_enterprise_equipment_read($1,$2,$3,$4) j',[t,s,id,rev])).rows[0].j;
beforeAll(async()=>{
 if(nativeMode){
  const session=await nativeSession();
  db=session as unknown as PGlite;
  const empty=await db.query<{safe:boolean}>("select to_regnamespace('auth') is null and to_regclass('public.psi_tenants') is null safe");
  if(!empty.rows[0]?.safe)throw Error('Native synthetic fixture requires a fresh empty database');
 }else db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;");
 for(const p of ['migrations/20260929000000_tenant_identity_foundation.sql','releases/role_handoff_site_identity.sql','releases/role_handoff.sql','proposals/psi_enterprise_site_admin_pilot.sql','proposals/psi_enterprise_account_invites_pilot.sql','proposals/psi_enterprise_scoped_accounts_pilot.sql','proposals/psi_enterprise_equipment_receipts_pilot.sql'])await db.exec(await readFile('supabase/'+p,'utf8'));
 // Synthetic Storage metadata schema: policy evaluation only, no object service calls.
 await db.exec("create schema storage; create table storage.buckets(id text primary key,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(bucket_id text not null,name text not null,primary key(bucket_id,name)); alter table storage.objects enable row level security; alter table storage.objects force row level security; grant usage on schema storage to anon,authenticated; grant select,insert,update,delete on storage.objects to anon,authenticated; create policy existing_permissive on storage.objects for all to anon,authenticated using(true) with check(true); insert into storage.buckets values('psi-enterprise-equipment-originals',false,20971520,array['image/jpeg','image/png']);");
 await db.exec(await readFile('supabase/proposals/psi_enterprise_equipment_storage_staging.sql','utf8'));
 await db.exec(await readFile('supabase/proposals/psi_enterprise_equipment_storage_finalize.sql','utf8'));
 await db.exec(await readFile('supabase/proposals/psi_enterprise_equipment_command_pilot.sql','utf8'));
 await db.exec("alter table auth.users add column banned_until timestamptz;create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;grant execute on function auth.jwt() to authenticated;");
 await db.exec(await readFile('supabase/proposals/psi_creator_control_pilot.sql','utf8'));
 await db.exec(await readFile('supabase/proposals/psi_creator_command_gate_pilot.sql','utf8'));
 await db.exec(await readFile('supabase/proposals/psi_enterprise_safety_work_pilot.sql','utf8'));
 await db.exec('alter table auth.users add column deleted_at timestamptz');
 for(const f of ['20260930010000_tenant_training_drafts.sql','20260930020000_tenant_training_audience.sql','20260930030000_tenant_education_release.sql'])await db.exec(await readFile('supabase/migrations/'+f,'utf8'));
 await db.exec(await readFile('supabase/proposals/psi_enterprise_worker_participation_pilot.sql','utf8'));
 await db.exec(await readFile('supabase/proposals/psi_enterprise_participation_actions_pilot.sql','utf8'));
 await db.exec(await readFile('supabase/proposals/psi_enterprise_education_translations_pilot.sql','utf8'));
 const members=[[owner,'owner@example.test'],[field,'field@example.test'],[hq,'hq@example.test'],[exec,'exec@example.test'],[fieldB,'fieldb@example.test']];
 for(const [id,email] of members)await db.query('insert into auth.users values($1,$2,now())',[id,email]);
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic A'),($2,'Synthetic B')",[tenant,other]);
 await db.query("insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$2,'owner')",[tenant,owner]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'Site A'),($1,$3,'Site B'),($4,$5,'Site C')",[tenant,site,siteB,other,siteOther]);
 await db.query('insert into public.psi_enterprise_provisioners values($1,$2,true)',[tenant,owner]);
 for(const [idx,user,email,s,role] of [[1,field,'field@example.test',site,'field'],[2,hq,'hq@example.test',site,'hq'],[3,exec,'exec@example.test',site,'executive'],[4,fieldB,'fieldb@example.test',siteB,'field']] as const){
  await who(owner);
  const digest=String(idx).repeat(64);
  const inv=(await db.query<{j:any}>("select public.psi_enterprise_invite_admin($1,'issue',$2,$3,$4,$5,'test invite',null) j",[tenant,s,email,role,digest])).rows[0].j.id;
  await who(user);await db.query('select public.psi_enterprise_invite_accept($1)',[digest]);
  await who(owner);await db.query("select public.psi_enterprise_scope_admin($1,'activate',$2,'test scope')",[tenant,inv]);
 }
},30000);
afterAll(async()=>{if(db)await db.close()});
describe('scoped original photo receipts',()=>{
 it('persists originals and immutable revisions, verifies idempotency, denies cross-site and executive detail',async()=>{
  await who(field);
  await expect(write('submit',0,uuid(100),{s:siteB})).rejects.toMatchObject({code:'42501'});
  await expect(write('submit',0,uuid(100),{t:other,s:siteOther})).rejects.toMatchObject({code:'42501'});
  await expect(write('submit',0,uuid(100),{file:'eHh4eHh4eHg='})).rejects.toMatchObject({code:'22023'});
  const receipt=await write('submit',0,uuid(100));
  expect(receipt).toMatchObject({id:record,requestId:uuid(100),revision:1,state:'submitted',sha256:hash});
  expect(await write('submit',0,uuid(100))).toEqual(receipt);
  await expect(write('submit',0,uuid(100),{note:'변경 요청'})).rejects.toMatchObject({code:'23505'});
  await expect(write('review',1,uuid(101))).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select original from psi_enterprise_private.equipment_check_events')).rejects.toMatchObject({code:'42501'});
  await who(fieldB);await expect(read(site,record,1)).rejects.toMatchObject({code:'42501'});
  await who(exec);expect(await read()).toEqual({role:'executive',summary:{submitted:1,returned:0,reviewed:0}});
  await expect(read(site,record,1)).rejects.toMatchObject({code:'42501'});
  await who(hq);expect(await read(site,record,1)).toMatchObject({base64:photo,sha256:hash});
  expect(await write('return',1,uuid(102))).toMatchObject({revision:2,state:'returned',sha256:null});
  await expect(write('review',1,uuid(103))).rejects.toMatchObject({code:'40001'});
  await who(field);expect(await write('resubmit',2,uuid(104))).toMatchObject({revision:3,state:'submitted',sha256:hash});
  expect(await read(site,record,1)).toMatchObject({base64:photo,sha256:hash});
  await who(hq);expect(await write('review',3,uuid(105))).toMatchObject({revision:4,state:'reviewed'});
  expect((await read(site,record)).history.map((x:any)=>x.revision)).toEqual([4,3,2,1]);
  await who(exec);expect((await read()).summary).toEqual({submitted:0,returned:0,reviewed:1});
  await db.exec('reset role');
  expect((await db.query('select * from psi_enterprise_private.equipment_check_events')).rows).toHaveLength(4);
  expect((await db.query('select original from psi_enterprise_private.equipment_check_events where original is not null')).rows).toHaveLength(2);
 });
 it('reserves large originals only for the assigned field actor; staging never issues a receipt',async()=>{
  const request=uuid(200),check=uuid(201),bucket='psi-enterprise-equipment-originals';
  const reserve=async(s=site,bytes=3145728,digest='a'.repeat(64))=>(await db.query<{j:any}>("select public.psi_enterprise_equipment_reserve_upload($1,$2,$3,$4,0,'submit','image/jpeg',$5,$6) j",[tenant,s,check,request,bytes,digest])).rows[0].j;
  await who(hq);await expect(reserve()).rejects.toMatchObject({code:'42501'});
  await who(field);await expect(reserve(siteB)).rejects.toMatchObject({code:'42501'});
  await expect(reserve(site,2097152)).rejects.toMatchObject({code:'22023'});
  const r=await reserve();
  expect(r).toMatchObject({requestId:request,bucket,path:tenant+'/'+site+'/'+field+'/'+request+'/original',state:'reserved_not_received'});
  expect(await reserve()).toEqual(r);
  await expect(reserve(site,3145728,'b'.repeat(64))).rejects.toMatchObject({code:'23505'});
  await expect(db.query('insert into storage.objects values($1,$2)',[bucket,'unreserved/original'])).rejects.toMatchObject({code:'42501'});
  await who(fieldB);await expect(db.query('insert into storage.objects values($1,$2)',[bucket,r.path])).rejects.toMatchObject({code:'42501'});
  await who(field);await db.query('insert into storage.objects values($1,$2)',[bucket,r.path]);
  expect((await db.query('select * from storage.objects where bucket_id=$1',[bucket])).rows).toEqual([]);
  await db.query("update storage.objects set name='tampered' where bucket_id=$1",[bucket]);
  await db.query('delete from storage.objects where bucket_id=$1',[bucket]);
  await db.query("insert into storage.objects values('unrelated-bucket','existing-policy-still-works')");
  expect((await db.query("select * from storage.objects where bucket_id='unrelated-bucket'")).rows).toHaveLength(1);
  await who(exec);expect((await db.query('select * from storage.objects where bucket_id=$1',[bucket])).rows).toEqual([]);
  await db.exec('reset role;set role anon');
  await expect(db.query('insert into storage.objects values($1,$2)',[bucket,'anon/original'])).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role');
  expect((await db.query('select name from storage.objects where bucket_id=$1',[bucket])).rows).toEqual([{name:r.path}]);
  expect((await db.query('select * from psi_enterprise_private.equipment_check_events where request_id=$1',[request])).rows).toEqual([]);
 });

 it('only trusted service can finalize a reserved immutable object; committed reads respect role and site',async()=>{
  const request=uuid(200),check=uuid(201),bucket='psi-enterprise-equipment-originals',path=tenant+'/'+site+'/'+field+'/'+request+'/original',digest='a'.repeat(64);
  const finalize=async(actor=field,note='Verified synthetic storage')=>(await db.query<{j:any}>("select public.psi_enterprise_equipment_storage_finalize($1,$2,$3,$4,$5,0,'submit','Large pump',$6,'image/jpeg',3145728,$7) j",[actor,tenant,site,check,request,note,digest])).rows[0].j;
  const descriptor=async()=>(await db.query<{j:any}>('select public.psi_enterprise_equipment_storage_descriptor($1,$2,$3,1) j',[tenant,site,check])).rows[0].j;
  await who(field);await expect(finalize()).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role;set role service_role');
  await expect(finalize(fieldB)).rejects.toMatchObject({code:'42501'});
  const ack=await finalize();
  expect(ack).toMatchObject({id:check,requestId:request,revision:1,state:'submitted',sha256:digest});
  expect(await finalize()).toEqual(ack);
  await expect(finalize(field,'Changed note')).rejects.toMatchObject({code:'23505'});
  await who(field);expect(await descriptor()).toMatchObject({role:'field',bucket,path,bytes:3145728,sha256:digest});
  expect((await db.query('select name from storage.objects where bucket_id=$1',[bucket])).rows).toEqual([{name:path}]);
  await who(hq);expect(await descriptor()).toMatchObject({role:'hq',path});expect((await db.query('select name from storage.objects where bucket_id=$1',[bucket])).rows).toHaveLength(1);
  await who(fieldB);await expect(descriptor()).rejects.toMatchObject({code:'42501'});expect((await db.query('select * from storage.objects where bucket_id=$1',[bucket])).rows).toEqual([]);
  await who(exec);await expect(descriptor()).rejects.toMatchObject({code:'42501'});expect((await db.query('select * from storage.objects where bucket_id=$1',[bucket])).rows).toEqual([]);
  await db.exec('reset role');
  expect((await db.query('select storage_path,original from psi_enterprise_private.equipment_check_events where request_id=$1',[request])).rows).toEqual([{storage_path:path,original:null}]);
 });

 it('aggregates authorized sites and only committed receipts; acknowledgement is individual and independent of review',async()=>{
  const secondHq=uuid(301);
  await db.exec('reset role');
  await db.query("insert into auth.users values($1,'secondhq@example.test',now())",[secondHq]);
  for(const [s,h] of [[site,'5'.repeat(64)],[siteB,'6'.repeat(64)]]){
   await who(owner);
   const inv=(await db.query<{j:any}>("select public.psi_enterprise_invite_admin($1,'issue',$2,'secondhq@example.test','hq',$3,'test command',null) j",[tenant,s,h])).rows[0].j.id;
   await who(secondHq);await db.query('select public.psi_enterprise_invite_accept($1)',[h]);
   await who(owner);await db.query("select public.psi_enterprise_scope_admin($1,'activate',$2,'test command')",[tenant,inv]);
  }
  const snap=async()=>(await db.query<{j:any}>('select public.psi_enterprise_equipment_command_snapshot() j')).rows[0].j;
  const ack=async(s=site,request=uuid(100),t=tenant)=>(await db.query<{j:any}>('select public.psi_enterprise_equipment_notice_ack($1,$2,$3) j',[t,s,request])).rows[0].j;
  await who(hq);
  const first=await snap();
  expect(first.sites).toEqual([expect.objectContaining({tenant_id:tenant,site_id:site,work_role:'hq',submitted:1,returned:0,reviewed:1,unread:3})]);
  expect(first.unreadTotal).toBe(3);
  expect(first.notices.map((n:any)=>n.request_id)).toEqual([uuid(100),uuid(104),uuid(200)]);
  expect(first.notices[0]).not.toHaveProperty('original');
  await expect(ack(siteB)).rejects.toMatchObject({code:'42501'});
  await expect(ack(site,uuid(100),other)).rejects.toMatchObject({code:'42501'});
  await expect(ack(site,uuid(102))).rejects.toMatchObject({code:'42501'});
  const receipt=await ack();expect(await ack()).toEqual(receipt);
  const readBack=await snap();expect(readBack.unreadTotal).toBe(2);expect(readBack.sites[0]).toMatchObject({submitted:1,reviewed:1,unread:2});
  await who(secondHq);const multi=await snap();expect(multi.sites.map((s:any)=>s.site_id).sort()).toEqual([site,siteB].sort());expect(multi.unreadTotal).toBe(3);
  await who(exec);const executive=await snap();expect(executive.sites).toEqual([expect.objectContaining({site_id:site,work_role:'executive',submitted:1,reviewed:1,unread:0})]);expect(executive.notices).toEqual([]);await expect(ack()).rejects.toMatchObject({code:'42501'});
  await who(field);expect((await snap()).sites).toEqual([]);await expect(ack()).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select * from psi_enterprise_private.equipment_notice_reads')).rejects.toMatchObject({code:'42501'});
 });

 it('enforces temporary overview pause on RPC while preserving receipt, original and HQ review paths',async()=>{
  const creator=uuid(401),approver=uuid(402),creatorSession=uuid(403),approverSession=uuid(404);
  const pauseId=uuid(405),resumeId=uuid(406),secondPause=uuid(407),expiredPause=uuid(408);
  await db.exec('reset role');
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'creator@example.test',now()),($2,'approver@example.test',now())",[creator,approver]);
  await db.query("insert into auth.sessions values($1,$2,null),($3,$4,null)",[creatorSession,creator,approverSession,approver]);
  await db.query("insert into psi_creator_private.operators values($1,'creator',true),($2,'approver',true)",[creator,approver]);
  await db.query("insert into psi_creator_private.scopes(user_id,kind) values($1,'system'),($2,'system')",[creator,approver]);
  await db.exec('update psi_creator_private.config set enabled=true');
  const operator=async(user:string,session:string)=>{
   await who(user);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:user,session_id:session,aal:'aal2',amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)}]})]);
  };
  const control=async(op:string,id:string,action:string|null=null)=>(await db.query<{j:any}>('select public.psi_creator_control($1,$2,$3,null,$4,$5,$6) j',[op,id,op==='request'?'system':null,action,op==='request'?'INC-PAUSE':null,op==='request'?'Synthetic optional dashboard control':null])).rows[0].j;
  const approve=async(id:string,action:string)=>{
   await operator(creator,creatorSession);await control('request',id,action);
   await expect(control('execute',id)).rejects.toMatchObject({code:'42501'});
   await operator(approver,approverSession);await control('approve',id);
   await expect(control('execute',id)).rejects.toMatchObject({code:'42501'});
   await operator(creator,creatorSession);
  };
  const snapshot=async()=>(await db.query<{j:any}>('select public.psi_enterprise_equipment_command_snapshot() j')).rows[0].j;
  await approve(pauseId,'feature_pause');expect(await control('execute',pauseId)).toMatchObject({state:'control_recorded',mode:'feature',operation:'pause',commandPauses:[expect.objectContaining({requestId:pauseId})]});
  await who(hq);await expect(snapshot()).rejects.toMatchObject({code:'55000'});
  await expect(db.query('select psi_enterprise_private.equipment_command_snapshot_core()')).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select public.psi_enterprise_equipment_notice_ack($1,$2,$3)',[tenant,site,uuid(200)])).rejects.toMatchObject({code:'55000'});
  const newRecord=uuid(410);
  await who(field);expect(await write('submit',0,uuid(411),{id:newRecord})).toMatchObject({state:'submitted',revision:1});
  expect(await read(site,newRecord,1)).toMatchObject({base64:photo,sha256:hash});
  await who(hq);expect(await write('review',1,uuid(412),{id:newRecord})).toMatchObject({state:'reviewed'});
  await approve(resumeId,'feature_resume');expect(await control('execute',resumeId)).toMatchObject({state:'control_recorded',operation:'resume',commandPauses:[]});
  // Replaying a previously executed request must never reapply it.
  expect(await control('execute',pauseId)).toMatchObject({state:'control_recorded',operation:'pause',commandPauses:[]});
  await operator(creator,creatorSession);
  const events=(await control('audit',pauseId)).events;
  expect(events.map((e:any)=>e.event)).toEqual(['control_executed','approved','requested']);
  expect(events[0]).not.toHaveProperty('session_id');
  await who(hq);await expect(control('audit',pauseId)).rejects.toMatchObject({code:'42501'});
  expect((await snapshot()).sites).toHaveLength(1);
  await approve(secondPause,'maintenance_enable');await control('execute',secondPause);
  await operator(approver,approverSession);await control('revoke',secondPause);
  await who(hq);expect((await snapshot()).sites).toHaveLength(1);
  await approve(expiredPause,'feature_pause');await control('execute',expiredPause);
  await db.exec('reset role');
  await db.query("update psi_creator_private.requests set approved_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where id=$1",[expiredPause]);
  await who(hq);expect((await snapshot()).sites).toHaveLength(1);
  await db.exec('reset role');
  expect((await db.query("select * from psi_creator_private.audit where event='control_executed'")).rows).toHaveLength(4);
 });

 it('restricts only the exact approved tenant/site/account overview and restores only the named restriction',async()=>{
  const creator=uuid(401),approver=uuid(402),creatorSession=uuid(403),approverSession=uuid(404),secondHq=uuid(301);
  const a=uuid(501),b=uuid(502),c=uuid(503),d=uuid(504),e=uuid(505);
  await db.exec('reset role');
  await db.query("insert into psi_creator_private.scopes(user_id,kind,tenant_id) values($1,'tenant',$3),($2,'tenant',$3)",[creator,approver,tenant]);
  const operator=async(user:string,session:string)=>{await who(user);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:user,session_id:session,aal:'aal2',amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)}]})]);};
  const control=async(op:string,id:string,action:string|null=null,targetKind:string|null=null,targetId:string|null=null,restoreOf:string|null=null,t=tenant)=>(await db.query<{j:any}>('select public.psi_creator_control($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[op,id,op==='request'?'tenant':null,op==='request'?t:null,action,op==='request'?'INC-TARGET':null,op==='request'?'Synthetic scoped overview restriction':null,targetKind,targetId,restoreOf])).rows[0].j;
  const approve=async(id:string,action:string,kind:string,target:string,restore:string|null=null)=>{
   await operator(creator,creatorSession);await control('request',id,action,kind,target,restore);
   await expect(control('execute',id)).rejects.toMatchObject({code:'42501'});
   await operator(approver,approverSession);await control('approve',id);
   await operator(creator,creatorSession);return control('execute',id);
  };
  const snapshot=async()=>(await db.query<{j:any}>('select public.psi_enterprise_equipment_command_snapshot() j')).rows[0].j;
  await operator(creator,creatorSession);
  await expect(control('request',a,'account_suspend','account',field)).rejects.toMatchObject({code:'42501'});
  await expect(control('request',a,'account_suspend','site',siteOther)).rejects.toMatchObject({code:'42501'});
  await expect(control('request',a,'account_suspend','tenant',other)).rejects.toMatchObject({code:'42501'});
  expect(await approve(a,'account_suspend','account',hq)).toMatchObject({mode:'target',operation:'pause'});
  await who(hq);expect(await snapshot()).toMatchObject({sites:[],notices:[],unreadTotal:0,restrictedSites:1});
  await expect(db.query('select public.psi_enterprise_equipment_notice_ack($1,$2,$3)',[tenant,site,uuid(200)])).rejects.toMatchObject({code:'55000'});
  expect(await read(site,record,1)).toMatchObject({base64:photo});
  await who(secondHq);expect((await snapshot()).sites).toHaveLength(2);
  await who(exec);expect((await snapshot()).sites).toHaveLength(1);
  await approve(b,'account_suspend','site',site);
  await who(secondHq);expect(await snapshot()).toMatchObject({sites:[expect.objectContaining({site_id:siteB})],restrictedSites:1});
  await operator(creator,creatorSession);await expect(control('request',c,'account_restore','site',siteB,b)).rejects.toMatchObject({code:'42501'});
  await approve(c,'account_restore','account',hq,a);
  await who(hq);expect((await snapshot()).restrictedSites).toBe(1); // site restriction remains
  await approve(d,'account_restore','site',site,b);
  await who(hq);expect((await snapshot()).restrictedSites).toBe(0);
  await who(secondHq);expect((await snapshot()).sites).toHaveLength(2);
  await approve(e,'account_suspend','tenant',tenant);
  await who(secondHq);expect(await snapshot()).toMatchObject({sites:[],restrictedSites:2});
  await operator(approver,approverSession);await control('revoke',e);
  await who(secondHq);expect((await snapshot()).sites).toHaveLength(2);
 });

 it('isolates safety records by verified site and role with immutable revision and aggregate-only executive access',async()=>{
  const row=uuid(601),otherRow=uuid(602),r1=uuid(610),r2=uuid(611),r3=uuid(612),r4=uuid(613),r5=uuid(614);
  const send=async(action:string,id:string,request:string,expected:number,note:string,kind:string|null=null,s=site,t=tenant)=>(await db.query<{j:any}>('select public.psi_enterprise_safety_work_write($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[t,s,id,request,expected,action,kind,kind?'2026-12-10':null,kind?'Synthetic safety record':null,note])).rows[0].j;
  const list=async(s=site,id:string|null=null,t=tenant)=>(await db.query<{j:any}>('select public.psi_enterprise_safety_work_read($1,$2,$3) j',[t,s,id])).rows[0].j;
  const overview=async()=>(await db.query<{j:any}>('select public.psi_enterprise_safety_work_overview() j')).rows[0].j;
  await who(field);
  const ack=await send('submit',row,r1,0,'Initial risk note','risk');
  expect(ack).toMatchObject({id:row,requestId:r1,revision:1,state:'submitted'});
  expect(await send('submit',row,r1,0,'Initial risk note','risk')).toEqual(ack);
  await expect(send('submit',row,r1,0,'Changed note','risk')).rejects.toMatchObject({code:'23505'});
  await expect(send('submit',otherRow,r2,0,'Wrong site','tbm',siteB)).rejects.toMatchObject({code:'42501'});
  await expect(send('review',row,r2,1,'Self review')).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select * from psi_enterprise_private.safety_work_events')).rejects.toMatchObject({code:'42501'});
  await who(fieldB);expect((await list(siteB)).records).toEqual([]);await expect(list(site,row)).rejects.toMatchObject({code:'42501'});
  expect(await send('submit',otherRow,r2,0,'Other site TBM','tbm',siteB)).toMatchObject({state:'submitted'});
  await who(hq);expect((await list()).records).toEqual([expect.objectContaining({id:row,category:'risk'})]);
  await expect(list(siteB,otherRow)).rejects.toMatchObject({code:'42501'});
  expect(await send('return',row,r3,1,'Clarify risk')).toMatchObject({state:'returned',revision:2});
  await who(field);expect(await send('resubmit',row,r4,2,'Added controls')).toMatchObject({revision:3});
  await who(hq);await expect(send('review',row,r5,2,'Stale review')).rejects.toMatchObject({code:'40001'});
  expect(await send('review',row,r5,3,'Reviewed note')).toMatchObject({state:'reviewed',revision:4});
  expect((await list(site,row)).history.map((e:any)=>e.action)).toEqual(['submit','return','resubmit','review']);
  await who(exec);await expect(list()).rejects.toMatchObject({code:'42501'});
  const x=await overview();expect(x.rows).toHaveLength(3);
  expect(x.rows.find((v:any)=>v.category==='risk')).toMatchObject({site_id:site,work_role:'executive',reviewed:1,submitted:0,returned:0});
  expect(JSON.stringify(x)).not.toContain('Initial risk note');expect(JSON.stringify(x)).not.toContain('Synthetic safety record');
  await who(field);expect((await overview()).rows).toEqual([]);
 });

 it('binds verified worker account snapshot and accepts one personal response, with site-only aggregate counts',async()=>{
  const user=uuid(701),req=uuid(704),response=uuid(705);
  await db.exec('reset role');
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'participation@example.test',now())",[user]);
  await who(owner);
  const worker=(await db.query<any>("insert into public.psi_tenant_workers(tenant_id,name,worker_code,trade) values($1,'Synthetic worker','P-1','Test') returning id",[tenant])).rows[0].id;
  const draft=(await db.query<any>("insert into public.psi_tenant_training_drafts(tenant_id,title,site_name,source_text_ko,worker_ids) values($1,'Synthetic education','Site A','합성 교육',array[$2::uuid]) returning id",[tenant,worker])).rows[0].id;
  await db.query("select public.psi_link_worker_account($1,$2,'participation@example.test',0)",[tenant,worker]);
  const release=(await db.query<any>("select (public.psi_publish_tenant_education($1,$2,1,$3,24)).id as id",[tenant,draft,req])).rows[0].id;
  const bind=async(s=site,t=tenant)=>(await db.query<any>('select public.psi_enterprise_participation_bind($1,$2,$3) j',[t,s,release])).rows[0].j;
  const read=async()=>(await db.query<any>('select public.psi_enterprise_participation_worker($1,$2) j',[release,worker])).rows[0].j;
  const submit=async(task='Synthetic task',request=response)=>(await db.query<any>('select public.psi_enterprise_participation_worker($1,$2,$3,$4,$5,$6,$7,$8) j',[release,worker,request,task,'Synthetic hazard','high','Synthetic control','Synthetic commitment'])).rows[0].j;
  const summary=async(s=site)=>(await db.query<any>('select public.psi_enterprise_participation_summary($1,$2) j',[tenant,s])).rows[0].j;
  await who(user);expect(await read()).toEqual({state:'not_enabled'});await expect(submit()).rejects.toMatchObject({code:'42501'});
  await who(hq);await expect(bind()).rejects.toMatchObject({code:'42501'});
  await who(owner);await expect(bind(siteB)).rejects.toMatchObject({code:'42501'});await expect(bind(siteOther,other)).rejects.toMatchObject({code:'42501'});
  expect(await bind()).toEqual({state:'bound',releaseId:release,siteId:site,targetCount:1});expect(await bind()).toMatchObject({targetCount:1});
  await who(field);await expect(read()).rejects.toMatchObject({code:'42501'});
  await who(user);expect(await read()).toEqual({state:'open'});const ack=await submit();expect(ack).toMatchObject({state:'received',requestId:response});expect(await submit()).toEqual(ack);expect(await read()).toEqual(ack);
  await expect(submit('Different task')).rejects.toMatchObject({code:'23505'});await expect(submit('Synthetic task',uuid(706))).rejects.toMatchObject({code:'23505'});
  await expect(db.query('select * from psi_enterprise_private.participation_responses')).rejects.toMatchObject({code:'42501'});
  await who(hq);expect((await summary()).rows).toEqual([expect.objectContaining({target_count:1,received_count:1,high_count:1})]);await expect(summary(siteB)).rejects.toMatchObject({code:'42501'});
  await who(exec);const result=await summary();expect(result.role).toBe('executive');expect(JSON.stringify(result)).not.toContain('Synthetic hazard');expect(JSON.stringify(result)).not.toContain(worker);
  const action=async(op:string,expected:number,request:string,note='Synthetic field control confirmed',s=site)=>(await db.query<any>('select public.psi_enterprise_participation_action_write($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,s,release,response,request,expected,op,note])).rows[0].j;
  const riskRead=async(s=site,detail:string|null=null)=>(await db.query<any>('select public.psi_enterprise_participation_action_read($1,$2,$3,$4) j',[tenant,s,release,detail])).rows[0].j;
  const actionOverview=async()=>(await db.query<any>('select public.psi_enterprise_participation_action_overview() j')).rows[0].j;
  await expect(riskRead()).rejects.toMatchObject({code:'42501'});
  await who(user);await expect(riskRead()).rejects.toMatchObject({code:'42501'});
  await who(fieldB);await expect(riskRead(siteB)).rejects.toMatchObject({code:'42501'});
  await who(field);expect((await riskRead()).rows).toEqual([expect.objectContaining({response_id:response,grade:'high',state:'pending',revision:0})]);
  expect(JSON.stringify(await riskRead())).not.toContain(worker);
  await expect(action('confirm',0,uuid(710))).rejects.toMatchObject({code:'42501'});
  const reported=await action('report',0,uuid(710));expect(reported).toMatchObject({state:'reported',revision:1});expect(await action('report',0,uuid(710))).toEqual(reported);
  await expect(action('report',0,uuid(710),'Different synthetic note')).rejects.toMatchObject({code:'23505'});
  await who(hq);await expect(action('confirm',0,uuid(711))).rejects.toMatchObject({code:'40001'});
  expect(await action('return',1,uuid(711))).toMatchObject({state:'returned',revision:2});
  await who(field);expect(await action('report',2,uuid(712))).toMatchObject({state:'reported',revision:3});
  await who(hq);expect(await action('confirm',3,uuid(713))).toMatchObject({state:'confirmed',revision:4});
  const hist=await riskRead(site,response);expect(hist.history.map((v:any)=>v.action)).toEqual(['report','return','report','confirm']);
  await who(exec);let totals=await actionOverview();expect(totals.rows.find((v:any)=>v.site_id===site)).toMatchObject({response_count:1,confirmed_count:1,high_unconfirmed:0});expect(JSON.stringify(totals)).not.toContain('Synthetic hazard');
  await expect(action('reopen',4,uuid(714))).rejects.toMatchObject({code:'42501'});
  await who(hq);expect(await action('reopen',4,uuid(714))).toMatchObject({state:'returned',revision:5});
  totals=await actionOverview();expect(totals.rows.find((v:any)=>v.site_id===site)).toMatchObject({returned_count:1,high_unconfirmed:1});
  await expect(db.query('delete from psi_enterprise_private.participation_action_events')).rejects.toMatchObject({code:'42501'});
  // Translation approval is distinct from participation and risk review.
  const reviewer=uuid(720),candidate=uuid(721),candidate2=uuid(722);
  await db.exec('reset role');
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'translation-reviewer@example.test',now())",[reviewer]);
  await db.query("insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$2,'admin')",[tenant,reviewer]);
  await db.query('insert into public.psi_enterprise_provisioners values($1,$2,true)',[tenant,reviewer]);
  const translate=async(op:string,id:string|null=null,source:string|null=null,lang:string|null=null,body:string|null=null,reason:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_translation_admin($1,$2,$3,$4,$5,$6,$7,$8,$9) j',[tenant,s,release,op,id,lang,source,body,reason])).rows[0].j;
  const workerTranslation=async(lang='vi')=>(await db.query<any>('select public.psi_enterprise_translation_worker($1,$2,$3) j',[release,worker,lang])).rows[0].j;
  await who(user);expect(await workerTranslation()).toEqual({state:'unavailable'});
  await who(field);await expect(translate('list')).rejects.toMatchObject({code:'42501'});
  await who(owner);await expect(translate('list',null,null,null,null,null,siteB)).rejects.toMatchObject({code:'42501'});
  const source=(await translate('list')).sourceHash;
  expect(source).toBe(createHash('sha256').update('합성 교육').digest('hex'));
  await expect(translate('submit',candidate,'0'.repeat(64),'vi','Synthetic translation')).rejects.toMatchObject({code:'40001'});
  expect(await translate('submit',candidate,source,'vi','Synthetic translation')).toMatchObject({state:'submitted',id:candidate});
  await expect(translate('approve',candidate,source,null,null,'Independent review notes')).rejects.toMatchObject({code:'42501'});
  await who(user);expect(await workerTranslation()).toEqual({state:'unavailable'});
  await who(reviewer);expect(await translate('approve',candidate,source,null,null,'Independent review notes')).toMatchObject({state:'approve'});
  await who(user);expect(await workerTranslation()).toMatchObject({state:'approved',id:candidate,sourceHash:source,body:'Synthetic translation'});
  expect(await workerTranslation('zh')).toEqual({state:'unavailable'});
  await expect(db.query('select * from psi_enterprise_private.education_translation_candidates')).rejects.toMatchObject({code:'42501'});
  await who(owner);await translate('submit',candidate2,source,'vi','Replacement translation');
  await who(reviewer);await expect(translate('approve',candidate2,source,null,null,'Independent review notes')).rejects.toMatchObject({code:'40001'});
  await translate('revoke',candidate,source,null,null,'Withdraw prior approval');
  await who(user);expect(await workerTranslation()).toEqual({state:'unavailable'});
  await who(reviewer);await translate('approve',candidate2,source,null,null,'Independent review notes');
  await who(user);expect(await workerTranslation()).toMatchObject({state:'approved',id:candidate2,body:'Replacement translation'});
  // Comprehension is independent of attendance and self-reported participation.
  await db.exec('reset role');
  await db.exec(await readFile('supabase/proposals/psi_enterprise_education_quiz_pilot.sql','utf8'));

  // Scenario rubrics are independent from quiz comprehension and actual worker conduct.
  const hazardId=uuid(890),stopId=uuid(891),replacementId=uuid(892);
  const hazard={task:'합성 형틀작업',zone:'합성 지상층',sourceRef:'SYNTH-RISK-REV-1',scenario:'합성 평가 장면에서 중요 위험요인을 식별한다.',opportunities:[{code:'FALL_01',criterion:'합성 위험요인 기준 확인',prompt:'이 장면의 중요 위험요인은 무엇인가?',choices:['개구부 추락 위험','해당 위험 없음'],correctIndex:0,expectedAction:'identify_critical_hazard'}]};
  const stop={...hazard,opportunities:[{code:'STOP_01',criterion:'합성 작업중지 판단 기준 확인',prompt:'급박한 위험이 확인된 상황에서 적절한 판단은?',choices:['작업중지 및 보고','작업 계속'],correctIndex:0,expectedAction:'stop_and_report'}]};
  const scenario=async(op:string,id=hazardId,dimension='hazard-awareness',rubric:any=null,reason:string|null=null,reviewRef:string|null=null,s=site,h=source,t=tenant)=>(await db.query<any>('select public.psi_enterprise_safety_scenario_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[t,s,release,op,id,dimension,h,rubric===null?null:JSON.stringify(rubric),reason,reviewRef])).rows[0].j;
  for(const denied of [field,hq,exec,user]){await who(denied);await expect(scenario('submit',hazardId,'hazard-awareness',hazard)).rejects.toMatchObject({code:'42501'});}
  await who(owner);
  await expect(scenario('submit',hazardId,'hazard-awareness',hazard,null,null,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(scenario('submit',hazardId,'hazard-awareness',hazard,null,null,site,'0'.repeat(64))).rejects.toMatchObject({code:'40001'});
  for(const bad of [null,{...hazard,score:100},{...hazard,opportunities:[]},{...hazard,opportunities:[hazard.opportunities[0],hazard.opportunities[0]]},{...hazard,opportunities:[{...hazard.opportunities[0],correctIndex:2}]},{...hazard,opportunities:[{...hazard.opportunities[0],expectedAction:'stop_and_report'}]}])await expect(scenario('submit',hazardId,'hazard-awareness',bad)).rejects.toMatchObject({code:'22023'});
  const ha=await scenario('submit',hazardId,'hazard-awareness',hazard);expect(ha).toMatchObject({id:hazardId,state:'submitted',rubricHash:expect.stringMatching(/^[0-9a-f]{64}$/)});
  expect(await scenario('submit',hazardId,'hazard-awareness',hazard)).toEqual(ha);
  await expect(scenario('submit',hazardId,'hazard-awareness',{...hazard,zone:'변경된 구간'})).rejects.toMatchObject({code:'23505'});
  await expect(scenario('approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'42501'});
  await expect(scenario('submit',stopId,'stop-work-sensitivity',hazard)).rejects.toMatchObject({code:'22023'});
  await scenario('submit',stopId,'stop-work-sensitivity',stop);
  await scenario('submit',replacementId,'hazard-awareness',{...hazard,zone:'대체 합성 구간'});
  const listScenarios=async(s=site)=>(await db.query<any>("select public.psi_enterprise_safety_scenario_admin($1,$2,$3,'list',null,null,null) j",[tenant,s,release])).rows[0].j;
  const listed=await listScenarios();expect(listed).toMatchObject({siteId:site,releaseId:release,sourceHash:source,assessmentEnabled:false,definitionVersion:'safety-scenario-v1-pilot'});expect(listed.rows).toHaveLength(3);expect(listed.rows.every((row:any)=>row.own_submission&&row.opportunity_count===1&&row.rubric===undefined&&row.author_id===undefined)).toBe(true);
  await expect(listScenarios(siteB)).rejects.toMatchObject({code:'42501'});
  await who(reviewer);
  await expect(scenario('approve',hazardId,'hazard-awareness',null,'Independent synthetic review',null)).rejects.toMatchObject({code:'22023'});
  expect(await scenario('read')).toMatchObject({state:'pending',ownSubmission:false,opportunityCount:1,assessmentEnabled:false,rubric:hazard});
  // Independently approved qualifications bind the reviewer's actual account, site and dimension.
  const qHaz=uuid(897),qStop=uuid(898),qExpiry=new Date(Date.now()+30*86400000).toISOString();
  const qual=async(op:string,id:string|null=null,dimension:string|null=null,evidenceRef:string|null=null,evidenceType:string|null=null,expiry:string|null=null,reason:string|null=null,s=site,t=tenant)=>(await db.query<any>('select public.psi_enterprise_safety_scenario_reviewer_admin($1,$2,$3,$4,$5,$6,$7,$8,$9) j',[t,s,op,id,dimension,evidenceRef,evidenceType,expiry,reason])).rows[0].j;
  await expect(scenario('approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'42501'});
  for(const bad of [field,hq,exec,user]){await who(bad);await expect(qual('list')).rejects.toMatchObject({code:'42501'});}
  await who(reviewer);
  await expect(qual('submit',qHaz,'hazard-awareness','bad reference','professional_credential',qExpiry)).rejects.toMatchObject({code:'22023'});
  await expect(qual('submit',qHaz,'hazard-awareness','SYNTH-QUAL-A','professional_credential','2000-01-01T00:00:00Z')).rejects.toMatchObject({code:'22023'});
  const qAck=await qual('submit',qHaz,'hazard-awareness','SYNTH-QUAL-A','professional_credential',qExpiry);
  expect(qAck).toEqual({id:qHaz,state:'submitted'});
  expect(await qual('submit',qHaz,'hazard-awareness','SYNTH-QUAL-A','professional_credential',qExpiry)).toEqual(qAck);
  await expect(qual('submit',qHaz,'hazard-awareness','SYNTH-QUAL-B','professional_credential',qExpiry)).rejects.toMatchObject({code:'23505'});
  await expect(qual('approve',qHaz,null,null,null,null,'evidence_verified')).rejects.toMatchObject({code:'42501'});
  await expect(scenario('approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'42501'});
  await qual('submit',qStop,'stop-work-sensitivity','SYNTH-QUAL-B','documented_competency',qExpiry);
  await who(owner);
  // A designated admin can register or withdraw only their own qualification, not decide others'.
  await db.exec('reset role;begin');
  try{
   await who(owner);const ownerQual=uuid(899);await qual('submit',ownerQual,'hazard-awareness','SYNTH-OWNER-REF','documented_competency',qExpiry);
   await who(reviewer);const ownOnly=await qual('list');expect(ownOnly.canDecide).toBe(false);expect(ownOnly.rows.every((x:any)=>x.own_submission&&x.reviewer_id===reviewer)).toBe(true);expect(ownOnly.rows.some((x:any)=>x.id===ownerQual)).toBe(false);
   await db.exec('savepoint forbidden_qualification');await expect(qual('approve',ownerQual,null,null,null,null,'evidence_verified')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint forbidden_qualification;release savepoint forbidden_qualification');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(owner);
  const qRows=await qual('list');expect(qRows.canDecide).toBe(true);expect(qRows.rows).toHaveLength(2);expect(qRows.rows.every((x:any)=>x.reviewer_id===reviewer&&!x.own_submission&&x.state==='pending')).toBe(true);
  await expect(qual('approve',qHaz,null,null,null,null,'evidence_verified',siteB)).rejects.toMatchObject({code:'42501'});
  await expect(qual('approve',qHaz,null,null,null,null,'evidence_verified',siteOther,other)).rejects.toMatchObject({code:'42501'});
  expect(await qual('approve',qHaz,null,null,null,null,'evidence_verified')).toEqual({id:qHaz,state:'approve'});
  expect(await qual('approve',qHaz,null,null,null,null,'evidence_verified')).toEqual({id:qHaz,state:'approve'});
  await who(reviewer);expect(await qual('list')).toMatchObject({canDecide:false});await expect(scenario('approve',stopId,'stop-work-sensitivity',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'42501'});
  await who(owner);await qual('approve',qStop,null,null,null,null,'evidence_verified');
  await who(reviewer);await expect(db.query('select * from psi_enterprise_private.safety_scenario_reviewer_qualifications')).rejects.toMatchObject({code:'42501'});
  // Qualification receipt evidence is historical, not proof of current authorization.
  const qReceipt=async(action:string,mode:string,aid:string|null,purpose:string,ref:string|null=null,dim:string|null=null,typ:string|null=null,expiry:string|null=null,reason:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_safety_scenario_qualification_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) j',[tenant,s,qHaz,action,mode,aid,purpose,dim,ref,typ,expiry,reason])).rows[0].j;
  const qSelf=await qReceipt('submit','self_exact',null,'self_recovery','SYNTH-QUAL-A','hazard-awareness','professional_credential',qExpiry);expect(qSelf).toMatchObject({qualificationId:qHaz,action:'submit',verification:'self_exact',state:'received',receivedAt:expect.any(String)});
  expect(await qReceipt('submit','self_exact',null,'self_recovery','SYNTH-QUAL-B','hazard-awareness','professional_credential',qExpiry)).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(qReceipt('approve','self_exact',null,'self_recovery',null,null,null,null,'evidence_verified')).rejects.toMatchObject({code:'42501'});
  await expect(qReceipt('approve','metadata_only',uuid(910),'access_revoked')).rejects.toMatchObject({code:'42501'});
  await who(owner);
  expect(await qReceipt('approve','self_exact',null,'self_recovery',null,null,null,null,'evidence_verified')).toMatchObject({state:'received',verification:'self_exact'});
  expect(await qReceipt('submit','self_exact',null,'self_recovery','SYNTH-QUAL-A','hazard-awareness','professional_credential',qExpiry)).toMatchObject({state:'not_confirmed'});
  const qa=await qReceipt('approve','metadata_only',uuid(910),'access_revoked');expect(qa).toMatchObject({auditId:uuid(910),qualificationId:qHaz,verification:'metadata_only',state:'received'});
  expect(Object.keys(qa).sort()).toEqual(['action','auditId','checkedAt','qualificationId','receivedAt','state','verification']);
  expect(await qReceipt('approve','metadata_only',uuid(910),'access_revoked')).toEqual(qa);
  await expect(qReceipt('revoke','metadata_only',uuid(910),'access_revoked')).rejects.toMatchObject({code:'23505'});
  expect(await qReceipt('reject','metadata_only',uuid(911),'access_revoked')).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(qReceipt('approve','metadata_only',uuid(910),'access_revoked',null,null,null,null,null,siteB)).rejects.toMatchObject({code:'23505'});
  await db.exec('reset role;begin');
  try{
   await who(owner);await qual('revoke',qHaz,null,null,null,null,'qualification_withdrawn');
   expect(await qReceipt('approve','self_exact',null,'self_recovery',null,null,null,null,'evidence_verified')).toMatchObject({state:'received'});
   await db.exec('reset role');await db.query("update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(owner);expect(await qReceipt('approve','metadata_only',uuid(912),'access_revoked')).toMatchObject({state:'received'});
   await who(reviewer);await db.exec('savepoint qdenied');await expect(qReceipt('submit','self_exact',null,'self_recovery','SYNTH-QUAL-A','hazard-awareness','professional_credential',qExpiry)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint qdenied;release savepoint qdenied');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);await expect(db.query('select * from psi_enterprise_private.safety_scenario_qualification_audits')).rejects.toMatchObject({code:'42501'});
  const approved=await scenario('approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF');expect(approved).toMatchObject({state:'approve',rubricHash:ha.rubricHash});
  expect(await scenario('approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).toEqual(approved);
  await expect(scenario('approve',replacementId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'40001'});
  expect(await scenario('approve',stopId,'stop-work-sensitivity',null,'Independent synthetic review','SYNTH-EXPERT-REF')).toMatchObject({state:'approve'});
  await scenario('revoke',hazardId,'hazard-awareness',null,'Withdraw synthetic prior version','SYNTH-REVOKE-REF');
  await db.exec('reset role;begin');
  try{
   await who(owner);await qual('revoke',qHaz,null,null,null,null,'qualification_withdrawn');
   expect((await listScenarios()).rows.find((x:any)=>x.id===hazardId).review_status).toBe('not_applicable');
   expect(await scenario('read',replacementId)).toMatchObject({canReview:false,reviewStatus:'not_applicable'});
   await who(reviewer);await db.exec('savepoint denied_qual');await expect(scenario('approve',replacementId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied_qual;release savepoint denied_qual');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await db.exec('reset role;begin');
  try{
   await db.query("update psi_enterprise_private.safety_scenario_reviewer_qualifications set created_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 day' where tenant_id=$1 and id=$2",[tenant,qHaz]);
   await who(reviewer);await db.exec('savepoint expired_qual');await expect(scenario('approve',replacementId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint expired_qual;release savepoint expired_qual');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);
  expect(await scenario('approve',replacementId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).toMatchObject({state:'approve'});
  expect(await scenario('read',replacementId)).toMatchObject({reviewStatus:'current',canReview:false});
  // Localization references exact canonical and approved education translation versions.
  const scLoc=uuid(920),scLoc2=uuid(921),scHash=(await scenario('read',replacementId)).rubricHash;
  const scenarioLocalized={task:'Cong viec mau',zone:'Khu vuc mau',scenario:'Tinh huong danh gia mau',opportunities:[{code:'FALL_01',prompt:'Nguy co quan trong la gi?',choices:[{index:0,text:'Nguy co nga cao'},{index:1,text:'Khong co nguy co'}]}]};
  const sl=async(op:string,id:string|null=null,language:string|null=null,translation:string|null=null,body:any=null,reason:string|null=null,ref:string|null=null,s=site,h=scHash,sc=replacementId)=>(await db.query<any>('select public.psi_enterprise_scenario_localization_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) j',[tenant,s,release,sc,'hazard-awareness',source,h,op,id,language,translation,body===null?null:JSON.stringify(body),reason,ref])).rows[0].j;
  for(const denied of [field,hq,exec,user]){await who(denied);await expect(sl('list')).rejects.toMatchObject({code:'42501'});}
  await who(owner);
  await expect(sl('list',null,null,null,null,null,null,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(sl('list',null,null,null,null,null,null,site,'0'.repeat(64))).rejects.toMatchObject({code:'40001'});
  await expect(sl('submit',scLoc,'vi',candidate,scenarioLocalized)).rejects.toMatchObject({code:'40001'});
  await expect(sl('submit',scLoc,'zh',candidate2,scenarioLocalized)).rejects.toMatchObject({code:'40001'});
  for(const bad of [{...scenarioLocalized,correctIndex:0},{...scenarioLocalized,opportunities:[]},{...scenarioLocalized,opportunities:[{...scenarioLocalized.opportunities[0],code:'WRONG'}]},{...scenarioLocalized,opportunities:[{...scenarioLocalized.opportunities[0],correctIndex:0}]},{...scenarioLocalized,opportunities:[{...scenarioLocalized.opportunities[0],choices:[{index:1,text:'Nguy co nga cao'},{index:0,text:'Khong co nguy co'}]}]},{...scenarioLocalized,opportunities:[{...scenarioLocalized.opportunities[0],choices:[{index:0,text:'Same'},{index:1,text:'Same'}]}]}])await expect(sl('submit',scLoc,'vi',candidate2,bad)).rejects.toMatchObject({code:'22023'});
  const la=await sl('submit',scLoc,'vi',candidate2,scenarioLocalized);expect(la).toMatchObject({id:scLoc,state:'submitted',localizedHash:expect.stringMatching(/^[0-9a-f]{64}$/)});
  expect(await sl('submit',scLoc,'vi',candidate2,scenarioLocalized)).toEqual(la);
  await expect(sl('submit',scLoc,'vi',candidate2,{...scenarioLocalized,zone:'Changed zone'})).rejects.toMatchObject({code:'23505'});
  const listedLoc=await sl('list');expect(listedLoc).toMatchObject({scenarioId:replacementId,rubricHash:scHash,canonicalCurrent:true,assessmentEnabled:false,rows:[{id:scLoc,language:'vi',state:'pending'}]});expect(listedLoc.rows[0].localized).toBeUndefined();
  const slReceipt=async(action:string,body:any=null,reason:string|null=null,ref:string|null=null,th=listedLoc.rows[0].translation_hash,locId=scLoc,s=site)=>(await db.query<any>('select public.psi_enterprise_scenario_localization_self_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) j',[tenant,s,release,replacementId,'hazard-awareness',source,scHash,locId,action,th,action==='submit'?null:la.localizedHash,action==='submit'?'vi':null,action==='submit'?candidate2:null,body===null?null:JSON.stringify(body),reason,ref])).rows[0].j;
  expect(await slReceipt('submit',scenarioLocalized)).toMatchObject({id:scLoc,action:'submit',verification:'self_exact',state:'received',receivedAt:expect.any(String)});
  expect(await slReceipt('submit',{...scenarioLocalized,zone:'Changed zone'})).toMatchObject({state:'not_confirmed',receivedAt:null});
  expect(await slReceipt('submit',scenarioLocalized,null,null,'0'.repeat(64))).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(slReceipt('submit',scenarioLocalized,null,null,listedLoc.rows[0].translation_hash,scLoc,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(sl('approve',scLoc,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF')).rejects.toMatchObject({code:'42501'});
  await sl('submit',scLoc2,'vi',candidate2,scenarioLocalized);
  await who(reviewer);await expect(sl('approve',scLoc,null,null,null,'equivalence_verified')).rejects.toMatchObject({code:'22023'});
  await expect(sl('approve',scLoc,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF')).rejects.toMatchObject({code:'42501'});
  const langVi=uuid(923),langZh=uuid(924),langExpiry=new Date(Date.now()+20*86400000).toISOString();
  const langQual=async(op:string,id:string|null=null,safety:string|null=null,lang:string|null=null,ref:string|null=null,typ:string|null=null,expiry:string|null=null,reason:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_scenario_language_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[tenant,s,op,id,safety,lang,ref,typ,expiry,reason])).rows[0].j;
  await expect(langQual('submit',langVi,qHaz,'ko','SYNTH-LANGUAGE-REF','language_credential',langExpiry)).rejects.toMatchObject({code:'22023'});
  await expect(langQual('submit',langVi,qHaz,'vi','SYNTH-LANGUAGE-REF','language_credential',new Date(Date.now()+40*86400000).toISOString())).rejects.toMatchObject({code:'22023'});
  const langAck=await langQual('submit',langVi,qHaz,'vi','SYNTH-LANGUAGE-REF','language_credential',langExpiry);
  expect(langAck).toEqual({id:langVi,state:'submitted'});expect(await langQual('submit',langVi,qHaz,'vi','SYNTH-LANGUAGE-REF','language_credential',langExpiry)).toEqual(langAck);
  await expect(langQual('submit',langVi,qHaz,'vi','SYNTH-OTHER-REF','language_credential',langExpiry)).rejects.toMatchObject({code:'23505'});
  await langQual('submit',langZh,qHaz,'zh','SYNTH-LANGUAGE-ZH','documented_language_competency',langExpiry);
  await expect(langQual('approve',langVi,null,null,null,null,null,'evidence_verified')).rejects.toMatchObject({code:'42501'});
  await who(owner);expect(await langQual('list')).toMatchObject({siteId:site,canDecide:true,definitionVersion:'scenario-language-v1-pilot'});
  await expect(langQual('approve',langVi,null,null,null,null,null,'evidence_verified',siteB)).rejects.toMatchObject({code:'42501'});
  await langQual('approve',langZh,null,null,null,null,null,'evidence_verified');
  await who(reviewer);await expect(sl('approve',scLoc,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-ZH')).rejects.toMatchObject({code:'42501'});
  await who(owner);await langQual('approve',langVi,null,null,null,null,null,'evidence_verified');
  await who(reviewer);
  expect(await langQual('list')).toMatchObject({canDecide:false});
  await expect(sl('approve',scLoc,null,null,null,'equivalence_verified','SYNTH-OTHER-REF')).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select * from psi_enterprise_private.safety_scenario_language_qualifications')).rejects.toMatchObject({code:'42501'});
  const locReview=await sl('approve',scLoc,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF');expect(locReview).toMatchObject({id:scLoc,state:'approve',localizedHash:la.localizedHash});
  expect(await sl('approve',scLoc,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF')).toEqual(locReview);
  expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-LANGUAGE-REF')).toMatchObject({state:'received',action:'approve',verification:'self_exact'});
  expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-OTHER-REF')).toMatchObject({state:'not_confirmed',receivedAt:null});
  expect(await slReceipt('submit',scenarioLocalized)).toMatchObject({state:'not_confirmed',receivedAt:null});
  expect(await slReceipt('reject',null,'equivalence_insufficient','SYNTH-LANGUAGE-REF')).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(sl('approve',scLoc2,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF')).rejects.toMatchObject({code:'40001'});
  // Independent real-clock native fixture, no manual clock injection and no mutable
  // candidate edits. Return before the long-window fixture used by the other jobs.
  if(nativeMode&&process.env.PSI_NATIVE_ASSESSMENT_CLOCK==='1'){
   await db.exec('reset role');
   for(const p of ['psi_enterprise_worker_language_receipt_pilot.sql','psi_enterprise_scenario_assessment_access_design.sql','psi_enterprise_scenario_assessment_lifecycle_design.sql','psi_enterprise_scenario_assessment_response_design.sql'])await db.exec(await readFile('supabase/proposals/'+p,'utf8'));
   const responseMutation=process.env.PSI_NATIVE_RESPONSE_MUTATION||'';
   // Strict runtime is opt-in in all real-clock and response ordering jobs.
   // The physical restore fixture tests it transactionally and retains V21.
   await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_authority_witness_design.sql','utf8'));
   await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_authority_runtime_design.sql','utf8'));
   await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_transport_design.sql','utf8'));
   if(!responseMutation)await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_http_pilot_design.sql','utf8'));
   if(responseMutation&&!['account','release','qr','canonical','localization'].includes(responseMutation))throw Error('Unknown isolated response mutation');
   const responseOrder=process.env.PSI_NATIVE_RESPONSE_ORDER||'mutation_first';
   if(!['mutation_first','response_first'].includes(responseOrder)||(!responseMutation&&responseOrder==='response_first'))throw Error('Unknown isolated response order');
   const assessmentLanguage=responseMutation==='localization'?'vi':'ko';
   const timing=(await db.query<{start:string;end:string}>("select (clock_timestamp()+interval '9 seconds')::text as start,(clock_timestamp()+$1::interval)::text as end",[responseMutation?'45 seconds':'19 seconds'])).rows[0];
   const cid=uuid(940),locator=uuid(961),rid=uuid(971),grant=uuid(981),decision=uuid(983);
   await who(owner);
   const plan=(await db.query<any>('select public.psi_enterprise_scenario_deployment_candidate($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[tenant,site,release,replacementId,'hazard-awareness',source,scHash,timing.start,timing.end,['ko','vi']])).rows[0].j;
   const {checkedAt,...snapshot}=plan;
   const deployment=async(op:string,p:any=null,h:string|null=null,reason:string|null=null)=>(await db.query<any>('select public.psi_enterprise_scenario_deployment_review($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,site,release,cid,op,p===null?null:JSON.stringify(p),h,reason])).rows[0].j;
   const submitted=await deployment('submit',snapshot);
   await who(reviewer);expect(await deployment('approve',null,submitted.snapshotHash,'deployment_evidence_verified')).toMatchObject({state:'approve'});
   await who(owner);expect((await db.query<any>('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,site,release,cid,worker,locator,'issue',timing.start])).rows[0].j).toMatchObject({state:'issued'});
   await who(user);expect((await db.query<any>('select public.psi_enterprise_scenario_worker_language_select($1,$2,$3) j',[locator,rid,assessmentLanguage])).rows[0].j).toMatchObject({state:'recorded'});
   const claim=async(actor:string)=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);};
   const lifecycle=async(op:string,receipt:string|null=null,event:string|null=null,reason:string|null=null)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) j',[tenant,site,release,cid,worker,grant,op,receipt,null,event,reason])).rows[0].j;
   await claim(reviewer);expect(await lifecycle('submit',rid)).toMatchObject({state:'submitted'});
   await claim(owner);
   if(!responseMutation){
    await db.exec('begin');
    try{
     await db.query("delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id=$1 and operation_kind='submit'",[grant]);
     await expect(lifecycle('approve',null,decision,'independent_access_reviewed')).rejects.toMatchObject({code:'40001'});
    }finally{await db.exec('rollback');}
    expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=$1',[grant])).rows[0].n).toBe(0);
   }
   expect(await lifecycle('approve',null,decision,'independent_access_reviewed')).toMatchObject({state:'approve'});
   await claim(user);
   const unavailable={state:'unavailable',assessmentEnabled:false};
   const real=async()=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle_design($1) j',[grant])).rows[0].j;
   const transport=async(action:string,id:string|null=null,p:any=null,d:any=null)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_transport($1,$2,$3,$4,$5) j',[grant,action,id,p===null?null:JSON.stringify(p),d===null?null:JSON.stringify(d)])).rows[0].j;
   const preview=async()=>(await db.query<any>('select public.psi_enterprise_scenario_worker_link_read($1,$2) j',[locator,'ko'])).rows[0].j;
   const waitUntil=async(at:string)=>{await db.query('select pg_sleep(greatest(0,extract(epoch from ($1::timestamptz-clock_timestamp()))+0.1)::double precision)',[at]);};
   expect((await db.query<{ok:boolean}>('select clock_timestamp()<$1::timestamptz ok',[timing.start])).rows[0].ok).toBe(true);
   expect(await preview()).toMatchObject({state:'selection_only',assessmentEnabled:false});
   expect(await real()).toEqual(unavailable);expect(await transport('proof')).toEqual(unavailable);expect(await transport('material')).toEqual(unavailable);
   await waitUntil(timing.start);
   expect((await db.query<{ok:boolean}>('select clock_timestamp()>=$1::timestamptz and clock_timestamp()<$2::timestamptz ok',[timing.start,timing.end])).rows[0].ok).toBe(true);
   expect(await preview()).toEqual(unavailable);
   expect(await real()).toMatchObject({state:'design_only',assessmentEnabled:false,language:assessmentLanguage,dimension:'hazard-awareness'});
   // Build the exact version pin from the persisted language selection, not from
   // an untrusted worker/tenant ID. Explicit decline and omitted answers differ.
   const material=(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_pin(r) pin,s.rubric from psi_enterprise_private.safety_scenario_worker_language_receipts r join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=r.tenant_id and c.release_id=r.release_id and c.id=r.candidate_id join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=c.tenant_id and s.release_id=c.release_id and s.id=c.scenario_id where r.request_id=$1',[rid])).rows[0];
   const answers=material.rubric.opportunities.map((o:any,i:number)=>i===0?{code:o.code,state:'selected',index:0}:{code:o.code,state:'declined'});
   const safeProof=await transport('proof');
   expect(safeProof).toMatchObject({state:'design_only',assessmentEnabled:false,grantId:grant,pin:material.pin,opportunities:material.rubric.opportunities.map((o:any)=>({code:o.code,choiceCount:o.choices.length})),checkedAt:expect.any(String),startsAt:expect.any(String),endsAt:expect.any(String)});
   expect(Object.keys(safeProof).sort()).toEqual(['assessmentEnabled','checkedAt','endsAt','grantId','opportunities','pin','startsAt','state']);
   expect(safeProof.opportunities.every((o:any)=>Object.keys(o).sort().join(',')==='choiceCount,code')).toBe(true);
   const display=await transport('material');
   const sourceMaterial=assessmentLanguage==='ko'?material.rubric:(await db.query<any>('select localized from psi_enterprise_private.safety_scenario_localizations where id=$1',[material.pin.localizationId])).rows[0].localized;
   expect(display).toMatchObject({state:'design_only',assessmentEnabled:false,grantId:grant,pin:material.pin,opportunities:safeProof.opportunities,material:{task:sourceMaterial.task,zone:sourceMaterial.zone,scenario:sourceMaterial.scenario,opportunities:sourceMaterial.opportunities.map((q:any)=>({code:q.code,prompt:q.prompt,choices:q.choices.map((v:any)=>assessmentLanguage==='ko'?v:v.text)}))}});
   expect(Object.keys(display.material).sort()).toEqual(['opportunities','scenario','task','zone']);
   expect(display.material.opportunities.every((q:any)=>Object.keys(q).sort().join(',')==='choices,code,prompt')).toBe(true);
   console.info('PASS native assessment material: pinned exact language, ordered display-only questions and choices, no answer keys: '+assessmentLanguage);
   const responseId=uuid(991),otherResponse=uuid(992);
   const writeResponse=async(id=responseId,p=material.pin,d=answers)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_write($1,$2,$3,$4) j',[grant,id,JSON.stringify(p),JSON.stringify(d)])).rows[0].j;
   const confirm=async(id:string,digest:string)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_receipt($1,$2,$3) j',[grant,id,digest])).rows[0].j;
   const confirmExact=async(id=responseId,p=material.pin,d=answers)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_receipt_exact($1,$2,$3,$4) j',[grant,id,JSON.stringify(p),JSON.stringify(d)])).rows[0].j;
   // Each mutation runs in a fresh native CI database, not in the restore
   // fixture. The real approval and real assessment window remain unchanged.
   if(responseMutation){
    const mutation=await nativeSession(),monitor=await nativeSession();
    const isIdentity=responseMutation==='account',isRelease=responseMutation==='release';
    const actor=responseMutation==='canonical'||responseMutation==='localization'?reviewer:owner;
    const result=()=>writeResponse().then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
    const receipt=()=>confirmExact().then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
    const count=async()=>(await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses where tenant_id=$1',[tenant])).rows[0].n;
    const change=async()=>{
     switch(responseMutation){
      case 'account':return mutation.query('select public.psi_suspend_worker_account($1,$2,1)',[tenant,worker]);
      case 'release':return mutation.query('select public.psi_revoke_tenant_education($1,$2,1)',[tenant,release]);
      case 'qr':return mutation.query('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,$5,$6,$7,$8)',[tenant,site,release,cid,worker,locator,'revoke',null]);
      case 'canonical':return mutation.query('select public.psi_enterprise_safety_scenario_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[tenant,site,release,'revoke',replacementId,'hazard-awareness',source,null,'Withdraw synthetic canonical version','SYNTH-REVOKE-REF']);
      case 'localization':return mutation.query('select public.psi_enterprise_scenario_localization_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[tenant,site,release,replacementId,'hazard-awareness',source,scHash,'revoke',scLoc,null,null,null,'version_withdrawn',null]);
      default:throw Error('Unknown response mutation');
     }
    };
    try{
     await mutation.exec('set role authenticated');
     await mutation.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
     const writerPid=(await db.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
     const mutationPid=(await mutation.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
     expect(writerPid).not.toBe(mutationPid);
     const waitBlocked=async(waiting=writerPid,blocker=mutationPid)=>{
      for(let n=0;n<100;n++){
       const r=(await monitor.query<{ok:boolean}>('select $1::int=any(pg_blocking_pids($2::int)) ok',[blocker,waiting])).rows[0];
       if(r.ok)return;
       await monitor.query('select pg_sleep(0.025)');
      }
      throw Error('Expected actual assessment response/authority lock wait');
     };
     expect(await count()).toBe(0);
     expect(await receipt()).toMatchObject({ok:true,value:{state:'not_confirmed',recordedAt:null}});
     if(responseOrder==='response_first'){
      // Capture the exact durable row, not just its ID or response digest.
      // First commit the writer while the real authority RPC is blocked.
      const row=async()=>(await monitor.query<{original:string}>('select to_jsonb(r)::text original from psi_enterprise_private.safety_scenario_assessment_responses r where request_id=$1',[responseId])).rows[0]?.original;
      const mutationResult=()=>change().then(()=>({ok:true}),error=>({ok:false,code:error.code}));
      await db.exec('begin');
      const ack=await writeResponse();
      expect(ack).toMatchObject({state:'recorded',requestId:responseId,grantId:grant,responseHash:expect.stringMatching(/^[a-f0-9]{64}$/),assessmentEnabled:false});
      await mutation.exec('begin');const pendingRollback=mutationResult();
      await waitBlocked(mutationPid,writerPid);
      expect(await count()).toBe(0);expect(await row()).toBeUndefined();
      await db.exec('commit');
      expect(await pendingRollback).toEqual({ok:true});
      expect(await count()).toBe(1);
      const pinned=await row();expect(typeof pinned).toBe('string');
      // Roll back the authority change; the confirmed response must survive.
      await mutation.exec('rollback');
      expect(await row()).toBe(pinned);
      expect(await writeResponse()).toEqual(ack);
      expect(await confirmExact()).toMatchObject({state:'received',recordedAt:ack.recordedAt,responseHash:ack.responseHash});
      // The exact replay itself holds the tenant lock. Commit a second real
      // authority change only after that replay has completed.
      await db.exec('begin');expect(await writeResponse()).toEqual(ack);
      await mutation.exec('begin');const pendingCommit=mutationResult();
      await waitBlocked(mutationPid,writerPid);
      expect(await row()).toBe(pinned);
      await db.exec('commit');expect(await pendingCommit).toEqual({ok:true});
      await mutation.exec('commit');
      const denied=isIdentity||isRelease?{ok:false,code:'42501'}:{ok:true,value:unavailable};
      expect(await result()).toEqual(denied);
      const newAttempt=await writeResponse(otherResponse).then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
      expect(newAttempt).toEqual(denied);
      // Receipt reads require current identity but not current eligibility.
      // A suspended account cannot read even its own historic receipt.
      const digestReceipt=()=>confirm(responseId,ack.responseHash).then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
      if(isIdentity){
       expect(await receipt()).toEqual({ok:false,code:'42501'});
       expect(await digestReceipt()).toEqual({ok:false,code:'42501'});
      }else{
       expect(await receipt()).toMatchObject({ok:true,value:{state:'received',requestId:responseId,recordedAt:ack.recordedAt,responseHash:ack.responseHash,assessmentEnabled:false}});
       expect(await digestReceipt()).toMatchObject({ok:true,value:{state:'received',recordedAt:ack.recordedAt,responseHash:ack.responseHash}});
       expect(await confirm(otherResponse,ack.responseHash)).toMatchObject({state:'not_confirmed',recordedAt:null});
       expect(await confirm(responseId,'0'.repeat(64))).toMatchObject({state:'not_confirmed',recordedAt:null});
       const changed=answers.map((o:any,i:number)=>i===0?{code:o.code,state:'declined'}:o);
       expect(await confirmExact(responseId,material.pin,changed)).toMatchObject({state:'not_confirmed',recordedAt:null});
      }
      expect(await count()).toBe(1);expect(await row()).toBe(pinned);
      // Independent historical integrity does not depend on the caller retaining
      // current identity. A later valid revocation must not invalidate evidence.
      expect((await monitor.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_response_integrity($1) ok',[responseId])).rows[0].ok).toBe(true);
     }else{
     // Rollback control: same mutation, same real response and scope, both
     // transactions rolled back. Proves the command itself could have succeeded.
     await mutation.exec('begin');await change();
     await db.exec('begin');const rollbackWait=result();await waitBlocked();
     expect(await count()).toBe(0);
     await mutation.exec('rollback');
     expect(await rollbackWait).toMatchObject({ok:true,value:{state:'recorded',requestId:responseId,assessmentEnabled:false}});
     await db.exec('rollback');
     expect(await count()).toBe(0);
     expect(await receipt()).toMatchObject({ok:true,value:{state:'not_confirmed',recordedAt:null}});
     expect(await real()).toMatchObject({state:'design_only',language:assessmentLanguage});
     // The same authority change now commits before the pending response.
     // The worker request is already waiting in the real DB, not simulated.
     await mutation.exec('begin');await change();
     const pending=result();await waitBlocked();
     expect(await count()).toBe(0);
     expect((await monitor.query<{ok:boolean}>('select clock_timestamp()>=$1::timestamptz and clock_timestamp()<$2::timestamptz ok',[timing.start,timing.end])).rows[0].ok).toBe(true);
     await mutation.exec('commit');
     const denied=isIdentity||isRelease?{ok:false,code:'42501'}:{ok:true,value:unavailable};
     expect(await pending).toEqual(denied);
     expect(await result()).toEqual(denied);
     // A denied write cannot claim success via historical receipt. Account
     // revision invalidation also denies current identity; other mutations
     // may leave identity valid, but never fabricate an original.
     if(isIdentity)expect(await receipt()).toEqual({ok:false,code:'42501'});
     else expect(await receipt()).toMatchObject({ok:true,value:{state:'not_confirmed',recordedAt:null}});
     expect(await count()).toBe(0);
     }
     // Verify the committed change independently from the writer's denial.
     let proof;
     switch(responseMutation){
      case 'account':proof=await monitor.query<{ok:boolean}>('select exists(select 1 from public.psi_tenant_worker_accounts where tenant_id=$1 and worker_id=$2 and not active and revision>1) ok',[tenant,worker]);break;
      case 'release':proof=await monitor.query<{ok:boolean}>('select exists(select 1 from public.psi_tenant_education_releases where tenant_id=$1 and id=$2 and revoked) ok',[tenant,release]);break;
      case 'qr':proof=await monitor.query<{ok:boolean}>('select exists(select 1 from psi_enterprise_private.safety_scenario_worker_links where id=$1 and revoked_at is not null) ok',[locator]);break;
      case 'canonical':proof=await monitor.query<{ok:boolean}>("select exists(select 1 from psi_enterprise_private.safety_scenario_events where tenant_id=$1 and release_id=$2 and scenario_id=$3 and action='revoke') ok",[tenant,release,replacementId]);break;
      case 'localization':proof=await monitor.query<{ok:boolean}>("select exists(select 1 from psi_enterprise_private.safety_scenario_localization_events where tenant_id=$1 and release_id=$2 and scenario_id=$3 and localization_id=$4 and action='revoke') ok",[tenant,release,replacementId,scLoc]);break;
     }
     expect(proof?.rows[0].ok).toBe(true);
     expect((await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_requests where id=$1',[grant])).rows[0].n).toBe(1);
     expect((await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=$1',[grant])).rows[0].n).toBe(1);
     expect((await monitor.query<{ok:boolean}>('select clock_timestamp()<$1::timestamptz ok',[timing.end])).rows[0].ok).toBe(true);
     if(responseOrder==='response_first')console.info('PASS native assessment response-first commit: '+responseMutation+'; original unchanged, replay denied, historical receipt policy verified; rollback control passed');
     else console.info('PASS native assessment response mutation-first commit: '+responseMutation+'; blocked write denied, zero originals, no false receipt; rollback control passed');
    }finally{
     await db.exec('rollback');await mutation.exec('rollback');
     await Promise.allSettled([mutation.close(),monitor.close()]);
    }
    return;
   }
   expect(await confirmExact()).toMatchObject({state:'not_confirmed',recordedAt:null});
   await expect(writeResponse(responseId,material.pin,answers.slice(1))).rejects.toMatchObject({code:'22023'});
   await expect(writeResponse(responseId,{...material.pin,snapshotHash:'0'.repeat(64)})).rejects.toMatchObject({code:'40001'});
   await expect(writeResponse(responseId,material.pin,answers.map((o:any,i:number)=>i===0?{...o,index:999}:o))).rejects.toMatchObject({code:'22023'});
   expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses')).rows[0].n).toBe(0);
   // Same actual eligible interval, privileged corruption only in rollback scope.
   for(const [sql,args] of [
    ["delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id=$1 and operation_kind='approve' and subject_kind='requester'",[grant]],
    ["update psi_enterprise_private.safety_scenario_assessment_authority_witnesses set digest=repeat('0',64) where request_id=$1 and operation_kind='submit'",[grant]]
   ] as [string,unknown[]][]){
    await db.exec('begin');try{
     await db.query(sql,args);
     expect(await real()).toEqual(unavailable);
     expect(await writeResponse()).toEqual(unavailable);
     expect(await confirmExact()).toMatchObject({state:'not_confirmed',recordedAt:null});
     expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses')).rows[0].n).toBe(0);
    }finally{await db.exec('rollback');}
    expect(await real()).toMatchObject({state:'design_only'});
   }
   const publicPilot=async(action:string,id:string|null=null,p:any=null,d:any=null)=>(await db.query<any>('select public.psi_enterprise_scenario_assessment_pilot($1,$2,$3,$4,$5) j',[grant,action,id,p===null?null:JSON.stringify(p),d===null?null:JSON.stringify(d)])).rows[0].j;
   const discover=async(access=locator)=>(await db.query<any>('select public.psi_enterprise_scenario_assessment_discover($1) j',[access])).rows[0].j;
   await who(user);await expect(publicPilot('proof')).rejects.toMatchObject({code:'42501'});expect(await discover()).toEqual(unavailable);
   await expect(discover(uuid(999))).rejects.toMatchObject({code:'42501'});
   await claim(user);
   await db.query("insert into psi_assessment_pilot_private.permits(grant_id,user_id,write_enabled,receipt_enabled,write_until,receipt_until) values($1,$2,true,true,clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours')",[grant,user]);
   await who(user);
   expect(await publicPilot('proof')).toMatchObject({state:'design_only',grantId:grant,pin:material.pin});
   expect(await publicPilot('material')).toMatchObject({state:'design_only',grantId:grant,material:display.material});
   const found=await discover();
   expect(found).toMatchObject({state:'available',assessmentEnabled:false,accessId:locator,grantId:grant,candidateId:cid,language:assessmentLanguage,canWrite:true,checkedAt:expect.any(String),receiptUntil:expect.any(String)});
   expect(Object.keys(found).sort()).toEqual(['accessId','assessmentEnabled','canWrite','candidateId','checkedAt','grantId','language','receiptUntil','state']);
   await expect(db.query('select * from psi_assessment_pilot_private.permits')).rejects.toMatchObject({code:'42501'});
   const response=await publicPilot('write',responseId,material.pin,answers);
   await claim(user);
   expect(response).toMatchObject({state:'recorded',requestId:responseId,grantId:grant,responseHash:expect.stringMatching(/^[a-f0-9]{64}$/),assessmentEnabled:false});
   expect(await writeResponse(responseId,material.pin,[...answers].reverse())).toEqual(response);
   await expect(writeResponse(otherResponse)).rejects.toMatchObject({code:'40001'});
   const changed=answers.map((o:any,i:number)=>i===0?{code:o.code,state:'declined'}:o);
   await expect(writeResponse(responseId,material.pin,changed)).rejects.toMatchObject({code:'40001'});
   expect(await confirm(responseId,response.responseHash)).toMatchObject({state:'received',recordedAt:response.recordedAt,assessmentEnabled:false});
   expect(await confirm(responseId,'0'.repeat(64))).toMatchObject({state:'not_confirmed',recordedAt:null});
   expect(await confirm(otherResponse,response.responseHash)).toMatchObject({state:'not_confirmed',recordedAt:null});
   expect(await confirmExact()).toMatchObject({state:'received',responseHash:response.responseHash,recordedAt:response.recordedAt});
   expect(await transport('receipt',responseId,material.pin,answers)).toMatchObject({state:'received',responseHash:response.responseHash,recordedAt:response.recordedAt});
   expect(await confirmExact(responseId,material.pin,changed)).toMatchObject({state:'not_confirmed',recordedAt:null});
   await claim(owner);await expect(confirm(responseId,response.responseHash)).rejects.toMatchObject({code:'42501'});await expect(confirmExact()).rejects.toMatchObject({code:'42501'});await expect(transport('proof')).rejects.toMatchObject({code:'42501'});await expect(transport('receipt',responseId,material.pin,answers)).rejects.toMatchObject({code:'42501'});
   await who(user);await expect(db.query('select * from psi_enterprise_private.safety_scenario_assessment_responses')).rejects.toMatchObject({code:'42501'});
   await expect(writeResponse()).rejects.toMatchObject({code:'42501'});await expect(confirmExact()).rejects.toMatchObject({code:'42501'});await expect(transport('proof')).rejects.toMatchObject({code:'42501'});
   await claim(user);
   expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_response_integrity($1) ok',[responseId])).rows[0].ok).toBe(true);
   const pinnedOriginal=(await db.query<{row:string}>('select to_jsonb(x)::text row from psi_enterprise_private.safety_scenario_assessment_responses x where request_id=$1',[responseId])).rows[0].row;
   await db.exec('begin');
   try{
    await db.query("delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id=$1 and operation_kind='approve' and subject_kind='actor'",[grant]);
    expect(await real()).toEqual(unavailable);expect(await writeResponse()).toEqual(unavailable);
    expect(await confirm(responseId,response.responseHash)).toMatchObject({state:'not_confirmed',recordedAt:null});
    expect(await confirmExact()).toMatchObject({state:'not_confirmed',recordedAt:null});
    expect((await db.query<{row:string}>('select to_jsonb(x)::text row from psi_enterprise_private.safety_scenario_assessment_responses x where request_id=$1',[responseId])).rows[0].row).toBe(pinnedOriginal);
   }finally{await db.exec('rollback');}
   expect(await confirmExact()).toMatchObject({state:'received',recordedAt:response.recordedAt,responseHash:response.responseHash});
   expect(await writeResponse()).toEqual(response);
   console.info('PASS native V22 runtime authority: missing or altered witness blocks approval, access, write and historical receipt; rollback restores exact original');
   console.info('PASS native private assessment response: exact version, complete explicit states, idempotent replay, conflict and private historical receipt');
   // Hold the tenant lock in the primary session while actual requests from
   // independent sessions enter before end and become unblocked only after end.
   const accessSession=await nativeSession(),writeSession=await nativeSession();
   try{
    for(const session of [accessSession,writeSession])await session.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
    const pidA=(await accessSession.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
    const pidW=(await writeSession.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
    await db.exec('begin');await db.query('select pg_advisory_xact_lock(hashtextextended($1::text,0))',[tenant]);
    expect((await db.query<{ok:boolean}>('select clock_timestamp()<$1::timestamptz ok',[timing.end])).rows[0].ok).toBe(true);
    const accessWait=accessSession.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle_design($1) j',[grant]).then(x=>x.rows[0].j,e=>({error:e.code}));
    const writeWait=writeSession.query<any>('select psi_enterprise_private.scenario_assessment_response_write($1,$2,$3,$4) j',[grant,otherResponse,JSON.stringify(material.pin),JSON.stringify(answers)]).then(x=>x.rows[0].j,e=>({error:e.code}));
    let blocked=false;
    for(let n=0;n<80;n++){
     const check=(await db.query<{ok:boolean}>('select cardinality(pg_blocking_pids($1::int))>0 and cardinality(pg_blocking_pids($2::int))>0 ok',[pidA,pidW])).rows[0].ok;
     if(check){blocked=true;break;}await db.query('select pg_sleep(0.025)');
    }
    expect(blocked).toBe(true);
    expect((await db.query<{ok:boolean}>('select clock_timestamp()<$1::timestamptz ok',[timing.end])).rows[0].ok).toBe(true);
    await waitUntil(timing.end);await db.exec('commit');
    expect(await accessWait).toEqual(unavailable);expect(await writeWait).toEqual(unavailable);
   }finally{await db.exec('rollback');await Promise.allSettled([accessSession.close(),writeSession.close()]);}
   expect(await real()).toEqual(unavailable);expect(await transport('proof')).toEqual(unavailable);expect(await transport('write',responseId,material.pin,answers)).toEqual(unavailable);expect(await transport('receipt',responseId,material.pin,answers)).toMatchObject({state:'received',responseHash:response.responseHash});
   await claim(user);await db.query('update psi_assessment_pilot_private.permits set write_enabled=false where grant_id=$1',[grant]);
   await who(user);await expect(publicPilot('write',responseId,material.pin,answers)).rejects.toMatchObject({code:'42501'});await expect(publicPilot('material')).rejects.toMatchObject({code:'42501'});
   expect(await publicPilot('receipt',responseId,material.pin,answers)).toMatchObject({state:'received',responseHash:response.responseHash});
   expect(await discover()).toMatchObject({state:'available',grantId:grant,canWrite:false});
   await who(owner);await expect(publicPilot('receipt',responseId,material.pin,answers)).rejects.toMatchObject({code:'42501'});await expect(discover()).rejects.toMatchObject({code:'42501'});
   await claim(user);await db.query("update psi_assessment_pilot_private.permits set write_until=clock_timestamp()-interval '2 seconds',receipt_until=clock_timestamp()-interval '1 second' where grant_id=$1",[grant]);
   await who(user);await expect(publicPilot('receipt',responseId,material.pin,answers)).rejects.toMatchObject({code:'42501'});expect(await discover()).toEqual(unavailable);
   await claim(user);
   expect((await db.query<{ok:boolean}>("select not has_function_privilege('anon','public.psi_enterprise_scenario_assessment_pilot(uuid,text,uuid,jsonb,jsonb)','EXECUTE') and not has_function_privilege('service_role','public.psi_enterprise_scenario_assessment_pilot(uuid,text,uuid,jsonb,jsonb)','EXECUTE') ok")).rows[0].ok).toBe(true);
   console.info('PASS native assessment discovery: opaque QR exact self, empty and expired permit deny, current proof vs receipt-only, minimal metadata');
   console.info('PASS native assessment HTTP pilot: empty permit denies, authenticated self only, write shutdown retains receipt, expired permit and private table ACL');
   console.info('PASS native assessment transport: strict self proof, minimal opportunity metadata, exact write and historical receipt, pre-start/expiry and private ACL');
   expect(await writeResponse()).toEqual(unavailable);
   expect(await confirm(responseId,response.responseHash)).toMatchObject({state:'received',recordedAt:response.recordedAt});
   expect(await confirmExact()).toMatchObject({state:'received',responseHash:response.responseHash,recordedAt:response.recordedAt});
   // Normal later withdrawal preserves the original; backdated withdrawal and
   // privileged corruption are independently detected by historical integrity.
   await claim(owner);expect(await lifecycle('revoke',null,uuid(994),'access_withdrawn')).toMatchObject({state:'revoke',revision:2});
   await claim(user);expect(await confirm(responseId,response.responseHash)).toMatchObject({state:'received',recordedAt:response.recordedAt});
   await db.exec('begin');
   try{
    await db.query("update psi_enterprise_private.safety_scenario_assessment_decisions set occurred_at=(select recorded_at from psi_enterprise_private.safety_scenario_assessment_responses where request_id=$1) where event_id=$2",[responseId,uuid(994)]);
    expect(await confirm(responseId,response.responseHash)).toMatchObject({state:'not_confirmed',recordedAt:null});
   }finally{await db.exec('rollback');}
   await db.exec('begin');
   try{
    await db.query("update psi_enterprise_private.safety_scenario_assessment_responses set response_hash=repeat('0',64) where request_id=$1",[responseId]);
    expect(await confirm(responseId,'0'.repeat(64))).toMatchObject({state:'not_confirmed',recordedAt:null});
   }finally{await db.exec('rollback');}
   expect(await confirm(responseId,response.responseHash)).toMatchObject({state:'received',recordedAt:response.recordedAt});
   expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses')).rows[0].n).toBe(1);
   console.info('PASS native assessment expiry lock crossing: actual blocked access and write rejected; immutable response and historical receipt preserved');
   const witness=async()=>(await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_authority_witness_integrity($1) ok',[grant])).rows[0].ok;
   const witnesses=async()=>(await db.query<any>('select operation_kind,subject_kind,actor_id,manager_role,digest from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id=$1 order by operation_kind,subject_kind',[grant])).rows;
   expect(await witness()).toBe(true);
   const captured=await witnesses();
   expect(captured.map(({digest,...row}:any)=>row)).toEqual([
    {operation_kind:'approve',subject_kind:'actor',actor_id:owner,manager_role:'owner'},
    {operation_kind:'approve',subject_kind:'requester',actor_id:reviewer,manager_role:'admin'},
    {operation_kind:'revoke',subject_kind:'actor',actor_id:owner,manager_role:'owner'},
    {operation_kind:'submit',subject_kind:'actor',actor_id:reviewer,manager_role:'admin'}
   ]);
   expect(captured.every((r:any)=>/^[a-f0-9]{64}$/.test(r.digest))).toBe(true);
   // A later role change must not rewrite or erase the evidence.
   await db.exec('begin');
   try{
    await db.query("update public.psi_tenant_memberships set role='viewer' where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
    await db.query("update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
    expect(await witness()).toBe(true);expect(await witnesses()).toEqual(captured);
   }finally{await db.exec('rollback');}
   for(const [sql,args] of [
    ["update psi_enterprise_private.safety_scenario_assessment_authority_witnesses set digest=repeat('0',64) where request_id=$1 and operation_kind='submit'",[grant]],
    ["delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id=$1 and operation_kind='approve' and subject_kind='requester'",[grant]],
    ["update psi_enterprise_private.safety_scenario_assessment_authority_witnesses set actor_id=$2 where request_id=$1 and operation_kind='submit'",[grant,owner]]
   ] as [string,unknown[]][]){
    await db.exec('begin');try{await db.query(sql,args);
     // Even a rehashed wrong actor cannot match the authoritative lifecycle row.
     if(sql.includes('actor_id'))await db.query("update psi_enterprise_private.safety_scenario_assessment_authority_witnesses w set digest=psi_enterprise_private.scenario_authority_witness_digest(w) where request_id=$1 and operation_kind='submit'",[grant]);
     expect(await witness()).toBe(false);
    }finally{await db.exec('rollback');}
   }
   expect(await witness()).toBe(true);expect(await witnesses()).toEqual(captured);
   await who(user);
   await expect(db.query('select * from psi_enterprise_private.safety_scenario_assessment_authority_witnesses')).rejects.toMatchObject({code:'42501'});
   await expect(db.query('select psi_enterprise_private.scenario_authority_witness_integrity($1)',[grant])).rejects.toMatchObject({code:'42501'});
   await claim(user);
   console.info('PASS native authority witness: exact submit/approve/requester/revoke coverage, later role change preserved, tamper and missing witness denied, private ACL');

   expect(await preview()).toEqual(unavailable);
   expect((await db.query<any>('select public.psi_enterprise_scenario_worker_language_receipt($1,$2,$3) j',[locator,rid,'ko'])).rows[0].j).toMatchObject({state:'received',assessmentEnabled:false});
   expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_decisions where request_id=$1',[grant])).rows[0].n).toBe(2);
   console.info('PASS native real-clock assessment window: pre-start preview only, in-window design-only, expired denial, historical language receipt retained');
   return;
  }
  // Deployment preflight is read-only and pins the exact current canonical and language material.
  const restoreWindow=nativeMode&&process.env.PSI_NATIVE_RESTORE_FIXTURE==='1';
  const plannedStart=new Date(Date.now()+(restoreWindow?30000:3600000)).toISOString(),plannedEnd=new Date(Date.now()+(restoreWindow?90000:7200000)).toISOString();
  const preflight=async(languages=['ko','vi'],s=site,h=scHash,starts=plannedStart,ends=plannedEnd)=>(await db.query<any>('select public.psi_enterprise_scenario_deployment_candidate($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[tenant,s,release,replacementId,'hazard-awareness',source,h,starts,ends,languages])).rows[0].j;
  await who(owner);
  const plan=await preflight();
  expect(plan).toMatchObject({siteId:site,releaseId:release,scenarioId:replacementId,dimension:'hazard-awareness',sourceHash:source,rubricHash:scHash,state:'candidate_only',assessmentEnabled:false,targetCount:1,cohortHash:expect.stringMatching(/^[0-9a-f]{64}$/),languages:[{language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null},{language:'vi',localizationId:scLoc,localizedHash:la.localizedHash,translationId:candidate2,translationHash:listedLoc.rows[0].translation_hash}]});
  expect(Object.keys(plan).sort()).toEqual(['assessmentEnabled','checkedAt','cohortHash','dimension','endsAt','languages','releaseId','rubricHash','scenarioId','siteId','sourceHash','startsAt','state','targetCount']);
  for(const privateValue of [worker,user,reviewer,scenarioLocalized.scenario,hazard.opportunities[0].expectedAction])expect(JSON.stringify(plan)).not.toContain(privateValue);
  expect((await preflight()).cohortHash).toBe(plan.cohortHash);
  for(const invalidLanguages of [[],['vi'],['ko','ko'],['ko','xx']])await expect(preflight(invalidLanguages)).rejects.toMatchObject({code:'22023'});
  await expect(preflight(['ko','zh'])).rejects.toMatchObject({code:'40001'});
  await expect(preflight(['ko','vi'],site,'0'.repeat(64))).rejects.toMatchObject({code:'40001'});
  await expect(preflight(['ko','vi'],siteB)).rejects.toMatchObject({code:'42501'});
  await expect(preflight(['ko','vi'],site,scHash,plannedStart,new Date(Date.now()+48*3600000).toISOString())).rejects.toMatchObject({code:'40001'});
  await expect(preflight(['ko','vi'],site,scHash,plannedEnd,plannedStart)).rejects.toMatchObject({code:'22023'});
  for(const denied of [field,hq,exec,user]){await who(denied);await expect(preflight()).rejects.toMatchObject({code:'42501'});}
  await db.exec('reset role;begin');
  try{
   await db.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[user]);
   await who(owner);await db.exec('savepoint denied_candidate_cohort');await expect(preflight()).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint denied_candidate_cohort;release savepoint denied_candidate_cohort');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(owner);
  // Persist only the server-revalidated preflight snapshot; no worker deployment is created.
  const deploymentId=uuid(940),secondDeployment=uuid(941),{checkedAt:ignoredCheckedAt,...deploymentSnapshot}=plan;
  const deployment=async(op:string,id:string|null=deploymentId,snapshot:any=null,hash:string|null=null,reason:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_scenario_deployment_review($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,s,release,id,op,snapshot===null?null:JSON.stringify(snapshot),hash,reason])).rows[0].j;
  const approveDeployment=(id=deploymentId,hash:string)=>deployment('approve',id,null,hash,'deployment_evidence_verified');
  await expect(deployment('submit',deploymentId,{...deploymentSnapshot,targetCount:2})).rejects.toMatchObject({code:'40001'});
  await expect(deployment('submit',deploymentId,{...deploymentSnapshot,assessmentEnabled:true})).rejects.toMatchObject({code:'40001'});
  expect(await deployment('receipt-submit',deploymentId,deploymentSnapshot)).toMatchObject({state:'not_confirmed',snapshotHash:null,receivedAt:null,verification:'self_exact'});
  expect(await deployment('list',null)).toMatchObject({siteId:site,releaseId:release,verification:'historical_only',rows:[],assessmentEnabled:false});
  const deploymentAck=await deployment('submit',deploymentId,deploymentSnapshot);
  expect(deploymentAck).toMatchObject({id:deploymentId,state:'submitted',snapshotHash:expect.stringMatching(/^[0-9a-f]{64}$/),assessmentEnabled:false,receivedAt:expect.any(String)});
  expect(await deployment('submit',deploymentId,deploymentSnapshot)).toEqual(deploymentAck);
  expect(await deployment('receipt-submit',deploymentId,deploymentSnapshot)).toMatchObject({action:'submit',state:'received',snapshotHash:deploymentAck.snapshotHash,receivedAt:deploymentAck.receivedAt});
  expect(await deployment('receipt-submit',deploymentId,{...deploymentSnapshot,targetCount:2})).toMatchObject({state:'not_confirmed',receivedAt:null});
  const historyList=await deployment('list',null);expect(historyList.rows).toEqual([{id:deploymentId,scenarioId:replacementId,dimension:'hazard-awareness',snapshotHash:deploymentAck.snapshotHash,createdAt:deploymentAck.receivedAt,startsAt:deploymentSnapshot.startsAt,endsAt:deploymentSnapshot.endsAt,targetCount:1,ownSubmission:true,state:'pending'}]);
  expect(await deployment('read')).toMatchObject({state:'pending',eligibility:'review_ready',decidedAt:null,assessmentEnabled:false});
  await expect(deployment('submit',deploymentId,{...deploymentSnapshot,cohortHash:'0'.repeat(64)})).rejects.toMatchObject({code:'23505'});
  await expect(deployment('submit',secondDeployment,deploymentSnapshot)).rejects.toMatchObject({code:'40001'});
  await expect(approveDeployment(deploymentId,deploymentAck.snapshotHash)).rejects.toMatchObject({code:'42501'});
  await expect(deployment('read',deploymentId,null,null,null,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select * from psi_enterprise_private.safety_scenario_deployment_candidates')).rejects.toMatchObject({code:'42501'});
  await expect(db.query('delete from psi_enterprise_private.safety_scenario_deployment_events')).rejects.toMatchObject({code:'42501'});
  const workerAccess=async(language:string|null=null,candidate=deploymentId,w=worker,r=release)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_access_candidate($1,$2,$3,$4) j',[r,w,candidate,language])).rows[0].j;
  const accessUnavailable={state:'unavailable',assessmentEnabled:false};
  await who(user);await expect(deployment('read')).rejects.toMatchObject({code:'42501'});
  expect(await workerAccess()).toEqual(accessUnavailable);
  await expect(workerAccess('invalid')).rejects.toMatchObject({code:'22023'});
  await expect(workerAccess(null,deploymentId,uuid(999))).rejects.toMatchObject({code:'42501'});
  await expect(workerAccess(null,deploymentId,worker,uuid(999))).rejects.toMatchObject({code:'42501'});
  await who(reviewer);expect(await deployment('receipt-submit',deploymentId,deploymentSnapshot)).toMatchObject({state:'not_confirmed',snapshotHash:null});
  expect(await deployment('receipt-approve',deploymentId,null,deploymentAck.snapshotHash,'deployment_evidence_verified')).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(approveDeployment(deploymentId,'0'.repeat(64))).rejects.toMatchObject({code:'40001'});
  // Native mode runs the same real SQL fixture up to the pending candidate, then independent sessions.
  // The ordinary PGlite test continues through all historical and recovery assertions.
  if(nativeMode){
   await db.exec('reset role;begin');
   await db.exec(await readFile('supabase/proposals/psi_enterprise_worker_language_receipt_pilot.sql','utf8'));
   await db.exec('commit');
   if(process.env.PSI_NATIVE_RESTORE_FIXTURE==='1'){
    // Same authentic RPC fixture, separate from the concurrency matrix. No production connection.
    await who(reviewer);expect(await approveDeployment(deploymentId,deploymentAck.snapshotHash)).toMatchObject({state:'approve',assessmentEnabled:false});
    const locator=uuid(961),expiry=plannedStart;
    const link=async(op:string)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,site,release,deploymentId,worker,locator,op,op==='issue'?expiry:null])).rows[0].j;
    await who(owner);expect(await link('issue')).toMatchObject({state:'issued',id:locator});
    await who(user);
    await db.exec('reset role');
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_access_design.sql','utf8'));
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_lifecycle_design.sql','utf8'));
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_response_design.sql','utf8'));
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_authority_witness_design.sql','utf8'));
    const claimRestore=async(actor:string)=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);};
    const lifecycleRestore=async(op:string,id:string,receipt:string|null=null,previous:string|null=null,event:string|null=null,reason:string|null=null)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) j',[tenant,site,release,deploymentId,worker,id,op,receipt,previous,event,reason])).rows[0].j;
    const saved=[];
    for(const [req,lang] of [[uuid(971),'vi'],[uuid(972),'ko']]){
     await who(user);
     const r=(await db.query<any>('select public.psi_enterprise_scenario_worker_language_select($1,$2,$3) j',[locator,req,lang])).rows[0].j;
     expect(r).toMatchObject({state:'recorded',requestId:req,language:lang,assessmentEnabled:false});saved.push(r);
     const first=lang==='vi',grant=first?uuid(981):uuid(982);
     if(!first){await claimRestore(owner);expect(await lifecycleRestore('revoke',uuid(981),null,null,uuid(984),'language_changed')).toMatchObject({state:'revoke',revision:2});}
     await claimRestore(reviewer);expect(await lifecycleRestore('submit',grant,req,first?null:uuid(981))).toMatchObject({state:'submitted'});
     await claimRestore(owner);expect(await lifecycleRestore('approve',grant,null,null,first?uuid(983):uuid(985),'independent_access_reviewed')).toMatchObject({state:'approve',revision:1});
    }
    expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_lineage_integrity($1,128) ok',[uuid(982)])).rows[0].ok).toBe(true);
    expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_lineage_authority_integrity($1,128) ok',[uuid(982)])).rows[0].ok).toBe(true);
    expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where tenant_id=$1',[tenant])).rows[0].n).toBe(7);
    // Actual worker response after the approved start; no timestamp injection.
    await claimRestore(user);
    const material=(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_pin(r) pin,s.rubric from psi_enterprise_private.safety_scenario_worker_language_receipts r join psi_enterprise_private.safety_scenario_deployment_candidates c on c.tenant_id=r.tenant_id and c.release_id=r.release_id and c.id=r.candidate_id join psi_enterprise_private.safety_scenario_sets s on s.tenant_id=c.tenant_id and s.release_id=c.release_id and s.id=c.scenario_id where r.request_id=$1',[uuid(972)])).rows[0];
    const answers=material.rubric.opportunities.map((o:any,i:number)=>i===0?{code:o.code,state:'selected',index:0}:{code:o.code,state:'declined'});
    // Native adapter enforces a 12s statement timeout. Keep it unchanged:
    // bounded, short server-clock waits instead of a single ~30s statement.
    let started=false;
    for(let n=0;n<24;n++){
     const timing=(await db.query<{started:boolean;open:boolean}>('select clock_timestamp()>=$1::timestamptz started,clock_timestamp()<$2::timestamptz open',[plannedStart,plannedEnd])).rows[0];
     expect(timing.open).toBe(true);
     if(timing.started){started=true;break;}
     await db.query('select pg_sleep(least(2,greatest(0,extract(epoch from ($1::timestamptz-clock_timestamp()))+0.05))::double precision)',[plannedStart]);
    }
    expect(started).toBe(true);
    // Real independent PostgreSQL sessions, same worker and exact version pin.
    // No public API exposure. Confirm actual blocking, not simulated ordering.
    const responseSql='select psi_enterprise_private.scenario_assessment_response_write($1,$2,$3,$4) j';
    const params=(id:string,d=answers)=>[uuid(982),id,JSON.stringify(material.pin),JSON.stringify(d)];
    const command=async(s:{query:<T=any>(sql:string,args?:unknown[])=>Promise<{rows:T[]}>},id=uuid(991),d=answers)=>(await s.query<any>(responseSql,params(id,d))).rows[0].j;
    const outcome=(p:Promise<any>)=>p.then(value=>({ok:true,value}),error=>({ok:false,error}));
    const competing=await nativeSession(),monitor=await nativeSession();
    let original:any;
    try{
     await competing.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
     const primaryPid=(await db.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
     const competingPid=(await competing.query<{pid:number}>('select pg_backend_pid() pid')).rows[0].pid;
     expect(primaryPid).not.toBe(competingPid);
     const blocked=async(waiting:number,blocker:number)=>{
      for(let n=0;n<80;n++){
       const r=(await monitor.query<{ok:boolean}>('select $1::int=any(pg_blocking_pids($2::int)) ok',[blocker,waiting])).rows[0];
       if(r.ok)return;
       await monitor.query('select pg_sleep(0.025)');
      }
      throw Error('Expected real assessment response lock contention');
     };
     const count=async()=>(await monitor.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses where tenant_id=$1',[tenant])).rows[0].n;
     // First writer rolls back; the blocked retry can write, but its own rollback
     // must also leave zero durable originals and no historical ACK.
     await db.exec('begin');
     expect(await command(db)).toMatchObject({state:'recorded',requestId:uuid(991)});
     await competing.exec('begin');
     const waitingRollback=outcome(command(competing));await blocked(competingPid,primaryPid);
     expect(await count()).toBe(0);
     await db.exec('rollback');
     expect(await waitingRollback).toMatchObject({ok:true,value:{state:'recorded',requestId:uuid(991)}});
     expect(await count()).toBe(0);
     await competing.exec('rollback');
     expect(await count()).toBe(0);
     const lost=(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_receipt_exact($1,$2,$3,$4) j',params(uuid(991)))).rows[0].j;
     expect(lost).toMatchObject({state:'not_confirmed',recordedAt:null});
     // Existing account/release authority commands contend on the same tenant
     // lock. Roll back each mutation and the waiting write; preserve zero rows.
     for(const mode of ['account','release']){
      await competing.exec('reset role;set role authenticated');
      await competing.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
      await competing.exec('begin');
      if(mode==='account')await competing.query('select public.psi_suspend_worker_account($1,$2,1)',[tenant,worker]);
      else await competing.query('select public.psi_revoke_tenant_education($1,$2,1)',[tenant,release]);
      await db.exec('begin');
      const waiting=outcome(command(db));await blocked(primaryPid,competingPid);
      await competing.exec('rollback');
      expect(await waiting).toMatchObject({ok:true,value:{state:'recorded'}});
      await db.exec('rollback');expect(await count()).toBe(0);
     }
     await competing.exec('reset role');
     await competing.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
     // Commit the winner, then the exact waiting retry must return the SAME
     // durable original. A new UUID or changed answer may not overwrite it.
     await db.exec('begin');
     original=await command(db);
     expect(original).toMatchObject({state:'recorded',requestId:uuid(991)});
     const replay=outcome(command(competing));await blocked(competingPid,primaryPid);
     expect(await count()).toBe(0);
     await db.exec('commit');
     expect(await replay).toEqual({ok:true,value:original});
     expect(await count()).toBe(1);
     // Hold an actual replay transaction while a competing new UUID waits.
     await db.exec('begin');expect(await command(db)).toEqual(original);
     const conflict=outcome(command(competing,uuid(992)));await blocked(competingPid,primaryPid);
     await db.exec('commit');
     expect(await conflict).toMatchObject({ok:false,error:{code:'40001'}});
     const changed=answers.map((o:any,i:number)=>i===0?{code:o.code,state:'declined'}:o);
     await expect(command(competing,uuid(991),changed)).rejects.toMatchObject({code:'40001'});
     expect(await count()).toBe(1);
     console.info('PASS native V21 response race: actual blocked rollback and exact replay, one committed original, conflicting UUID rejected');
     console.info('PASS native V21 mutation rollback: account and release commands block response, rollback leaves no original');
    }finally{
     await db.exec('rollback');await competing.exec('rollback');
     await Promise.allSettled([competing.close(),monitor.close()]);
    }
    expect(original).toMatchObject({state:'recorded',requestId:uuid(991),grantId:uuid(982),assessmentEnabled:false});
    expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_response_integrity($1) ok',[uuid(991)])).rows[0].ok).toBe(true);
    // Strict V22 in a rollback-only transaction on the complete two-generation
    // lineage. Keep the legacy V21 restore contract after rollback.
    await db.exec('begin');
    try{
     await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_authority_runtime_design.sql','utf8'));
     const runtime=async()=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle_design($1) j',[uuid(982)])).rows[0].j;
     const receipt=async()=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_receipt_exact($1,$2,$3,$4) j',params(uuid(991)))).rows[0].j;
     expect(await runtime()).toMatchObject({state:'design_only',assessmentEnabled:false});
     expect(await receipt()).toMatchObject({state:'received',responseHash:original.responseHash});
     await db.query("delete from psi_enterprise_private.safety_scenario_assessment_authority_witnesses where request_id=$1 and operation_kind='submit'",[uuid(981)]);
     expect(await runtime()).toEqual({state:'unavailable',assessmentEnabled:false});
     expect(await command(db)).toEqual({state:'unavailable',assessmentEnabled:false});
     expect(await receipt()).toMatchObject({state:'not_confirmed',recordedAt:null});
     expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses')).rows[0].n).toBe(1);
    }finally{await db.exec('rollback');}
    expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_lineage_authority_integrity($1,128) ok',[uuid(982)])).rows[0].ok).toBe(true);
    expect(await command(db)).toEqual(original);
    console.info('PASS native V22 strict ancestor runtime: missing ancestor witness blocks access, write and receipt; rollback retains original and V21 contract');
    await who(owner);expect(await link('revoke')).toMatchObject({state:'revoked'});
    await claimRestore(user);
    const recovered=(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_receipt_exact($1,$2,$3,$4) j',[uuid(982),uuid(991),JSON.stringify(material.pin),JSON.stringify(answers)])).rows[0].j;
    expect(recovered).toMatchObject({state:'received',responseHash:original.responseHash,recordedAt:original.recordedAt});
    console.info('Native V21 fixture seeded: actual assessment response and exact historical receipt after QR withdrawal');
    await who(user);
    for(const r of saved){
     const h=(await db.query<any>('select public.psi_enterprise_scenario_worker_language_receipt($1,$2,$3) j',[locator,r.requestId,r.language])).rows[0].j;
     expect(h).toMatchObject({state:'received',recordedAt:r.recordedAt,assessmentEnabled:false});
    }
    await db.exec('reset role');
    // V19 includes the later risk-evidence proposal too. Install it only in the restore fixture,
    // after the prior text-only action flow reached revision 5. Preserve real binary originals.
    await db.exec(await readFile('supabase/proposals/psi_enterprise_risk_evidence_pilot.sql','utf8'));
    const restoredAfter='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
    const restoredAfterHash=createHash('sha256').update(Buffer.from(restoredAfter,'base64')).digest('hex');
    const evidence=async(op:string,expected:number,req:string,b:string|null=null,a:string|null=null,bh:string|null=null,ah:string|null=null)=>(await db.query<any>('select public.psi_enterprise_risk_evidence_write($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) j',[tenant,site,release,response,req,expected,op,'Synthetic actual risk evidence',b?'image/png':null,b,a?'image/png':null,a,bh,ah])).rows[0].j;
    await who(field);expect(await evidence('report',5,uuid(730),photo,restoredAfter)).toMatchObject({revision:6,state:'reported',beforeHash:hash,afterHash:restoredAfterHash});
    await who(hq);expect(await evidence('confirm',6,uuid(731),null,null,hash,restoredAfterHash)).toMatchObject({revision:7,state:'confirmed',beforeHash:hash,afterHash:restoredAfterHash});
    await db.exec('reset role');
    expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.participation_action_originals where tenant_id=$1',[tenant])).rows[0].n).toBe(2);
    console.info('Native isolated restore fixture seeded: approved materials, revoked QR, two exact historical receipts and two binary risk originals');
    expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_lineage_integrity($1,128) ok',[uuid(982)])).rows[0].ok).toBe(true);
    console.info('Native V20 fixture seeded: two immutable assessment requests and three actual lifecycle decision events');
    return;
   }
   // Native race only: install private assessment proposals in the disposable database.
   // Independent V19 restore fixture above returns before installation.
   if(['approval_first','selection_mutation_first'].includes(process.env.PSI_NATIVE_ORDER||'')){
    await db.exec('reset role;begin');
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_access_design.sql','utf8'));
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_lifecycle_design.sql','utf8'));
    await db.exec('commit');
   }
   await verifyNativeDeploymentRace(db,{tenant,other,site,release,worker,user,owner,reviewer,candidateId:deploymentId,snapshotHash:deploymentAck.snapshotHash,scenarioId:replacementId,sourceHash:source,rubricHash:scHash,startsAt:plannedStart,endsAt:plannedEnd});
   return;
  }
  const approvedDeployment=await approveDeployment(deploymentId,deploymentAck.snapshotHash);
  expect(approvedDeployment).toMatchObject({state:'approve',assessmentEnabled:false});
  expect(await approveDeployment(deploymentId,deploymentAck.snapshotHash)).toEqual(approvedDeployment);
  expect(await deployment('read')).toMatchObject({id:deploymentId,state:'approve',snapshot:deploymentSnapshot,ownSubmission:false,eligibility:'review_ready',assessmentEnabled:false});
  expect(await deployment('receipt-approve',deploymentId,null,deploymentAck.snapshotHash,'deployment_evidence_verified')).toMatchObject({state:'received',receivedAt:approvedDeployment.receivedAt,verification:'self_exact'});
  // Worker chooses a language explicitly; only metadata, not an assessment, is returned.
  await who(user);
  const access=await workerAccess();
  expect(access).toMatchObject({state:'selection_only',assessmentEnabled:false,releaseId:release,candidateId:deploymentId,dimension:'hazard-awareness',languages:['ko','vi'],selectedLanguage:null,startsAt:deploymentSnapshot.startsAt,endsAt:deploymentSnapshot.endsAt});
  expect(Object.keys(access).sort()).toEqual(['assessmentEnabled','candidateId','checkedAt','dimension','endsAt','languages','releaseId','selectedLanguage','startsAt','state']);
  expect(await workerAccess('vi')).toMatchObject({...access,selectedLanguage:'vi',checkedAt:expect.any(String)});
  expect(await workerAccess('ko')).toMatchObject({...access,selectedLanguage:'ko',checkedAt:expect.any(String)});
  expect((await workerAccess()).selectedLanguage).toBeNull(); // no persisted preference or default
  expect(await workerAccess('zh')).toEqual(accessUnavailable);
  expect(await workerAccess(null,secondDeployment)).toEqual(accessUnavailable);
  await who(owner);await expect(workerAccess()).rejects.toMatchObject({code:'42501'});
  await who(field);await expect(workerAccess()).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role;begin');
  try{
   // Forged but internally hashed snapshot must still fail exact material pin checks.
   await db.query("update psi_enterprise_private.safety_scenario_deployment_candidates set snapshot=jsonb_set(snapshot,'{languages,1,localizedHash}',to_jsonb(repeat('0',64))),snapshot_hash=encode(sha256(convert_to(jsonb_set(snapshot,'{languages,1,localizedHash}',to_jsonb(repeat('0',64)))::text,'UTF8')),'hex') where tenant_id=$1 and release_id=$2 and id=$3",[tenant,release,deploymentId]);
   await who(user);expect(await workerAccess('ko')).toEqual(accessUnavailable);expect(await workerAccess('vi')).toEqual(accessUnavailable);
  }finally{await db.exec('rollback');await db.exec('reset role');}
  // Explicit owner-issued preview locator: not a credential and never an assessment assignment.
  const linkId=uuid(961),linkExpiry=new Date(Date.now()+10*60000).toISOString();
  const linkAdmin=async(op:string,id=linkId,w=worker,candidate=deploymentId,expires:string|null=op==='issue'?linkExpiry:null,s=site)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,s,release,candidate,w,id,op,expires])).rows[0].j;
  const linkList=async(after:string|null=null)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_link_admin($1,$2,$3,$4,null,$5,\'list\',null) j',[tenant,site,release,deploymentId,after])).rows[0].j;
  const linkRead=async(id=linkId,language:string|null=null)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_link_read($1,$2) j',[id,language])).rows[0].j;
  await who(reviewer);await expect(linkAdmin('issue')).rejects.toMatchObject({code:'42501'});await expect(linkList()).rejects.toMatchObject({code:'42501'});
  await who(owner);await expect(linkAdmin('issue',linkId,worker,deploymentId,new Date(Date.now()-1000).toISOString())).rejects.toMatchObject({code:'40001'});
  const issuedLink=await linkAdmin('issue');expect(issuedLink).toMatchObject({id:linkId,state:'issued',assessmentEnabled:false,issuedAt:expect.any(String)});
  expect(Date.parse(issuedLink.expiresAt)).toBe(Date.parse(linkExpiry));
  expect(await linkAdmin('issue')).toEqual(issuedLink);
  const targets=await linkList();expect(targets).toMatchObject({siteId:site,releaseId:release,candidateId:deploymentId,canIssue:true,assessmentEnabled:false,nextAfter:null});
  expect(targets.rows.find((r:any)=>r.workerId===worker)).toMatchObject({workerId:worker,name:expect.any(String),workerCode:expect.any(String),link:{id:linkId,issuedAt:issuedLink.issuedAt,expiresAt:issuedLink.expiresAt}});
  for(const r of targets.rows){expect(Object.keys(r).sort()).toEqual(['link','name','workerCode','workerId']);}
  // The worker account's UUID is generated by the database, not by uuid(n).
  // Assert pagination against actual ordered row identities, not an arbitrary fixture prefix.
  const orderedTargetIds=targets.rows.map((r:any)=>r.workerId as string);
  expect(orderedTargetIds.length).toBeGreaterThan(0);
  expect(orderedTargetIds).toEqual([...new Set(orderedTargetIds)].sort());
  for(const cursor of orderedTargetIds){
   expect((await linkList(cursor)).rows.map((r:any)=>r.workerId)).toEqual(orderedTargetIds.filter((id:string)=>id>cursor));
  }
  expect((await linkList('00000000-0000-0000-0000-000000000000')).rows.map((r:any)=>r.workerId)).toEqual(orderedTargetIds);
  expect((await linkList('ffffffff-ffff-ffff-ffff-ffffffffffff')).rows).toEqual([]);
  expect(await linkAdmin('receipt-issue',linkId,worker,deploymentId,linkExpiry)).toMatchObject({id:linkId,action:'issue',state:'received',verification:'self_exact',receivedAt:issuedLink.issuedAt,assessmentEnabled:false});
  expect(await linkAdmin('receipt-issue',linkId,worker,deploymentId,new Date(Date.parse(linkExpiry)+1000).toISOString())).toMatchObject({state:'not_confirmed',receivedAt:null});
  expect(await linkAdmin('receipt-revoke')).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(linkAdmin('issue',uuid(962))).rejects.toMatchObject({code:'40001'});
  await expect(linkAdmin('issue',linkId,uuid(999))).rejects.toMatchObject({code:'40001'});
  await expect(linkRead()).rejects.toMatchObject({code:'42501'});
  await who(field);await expect(linkRead()).rejects.toMatchObject({code:'42501'});
  await who(user);const ownLink=await linkRead();expect(ownLink).toMatchObject({state:'selection_only',assessmentEnabled:false,accessId:linkId,workerId:worker,releaseId:release,candidateId:deploymentId,selectedLanguage:null,languages:['ko','vi']});
  expect(await linkRead(linkId,'vi')).toMatchObject({state:'selection_only',selectedLanguage:'vi',assessmentEnabled:false});
  expect(await linkRead(linkId,'zh')).toEqual(accessUnavailable);
  expect(Object.keys(ownLink).sort()).toEqual(['accessId','assessmentEnabled','candidateId','checkedAt','dimension','endsAt','expiresAt','languages','releaseId','selectedLanguage','startsAt','state','workerId']);
  await expect(linkRead(uuid(999))).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select * from psi_enterprise_private.safety_scenario_worker_links')).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role;begin');
  try{
   await db.query("update psi_enterprise_private.safety_scenario_worker_links set issued_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' where id=$1",[linkId]);
   await who(user);expect(await linkRead()).toEqual(accessUnavailable);
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await db.exec('reset role;begin');
  try{
   await who(owner);const revoked=await linkAdmin('revoke');expect(revoked).toMatchObject({id:linkId,state:'revoked',assessmentEnabled:false});expect(await linkAdmin('revoke')).toEqual(revoked);
   expect(await linkAdmin('receipt-revoke')).toMatchObject({state:'received',receivedAt:revoked.revokedAt,action:'revoke'});expect(await linkAdmin('receipt-issue',linkId,worker,deploymentId,linkExpiry)).toMatchObject({state:'received',receivedAt:issuedLink.issuedAt});expect((await linkList()).rows.find((r:any)=>r.workerId===worker).link).toBeNull();
   await db.exec('savepoint link_replay');await expect(linkAdmin('issue')).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint link_replay;release savepoint link_replay');
   await who(user);expect(await linkRead()).toEqual(accessUnavailable);
  }finally{await db.exec('rollback');await db.exec('reset role');}
  // Install proposal only in the disposable PGlite database; keep schema for V19 recovery tests.
  await db.exec('reset role;begin');
  await db.exec(await readFile('supabase/proposals/psi_enterprise_worker_language_receipt_pilot.sql','utf8'));
  await db.exec('commit');
  await db.exec('begin');
  try{
   const selectLanguage=async(requestId=uuid(971),language:string|null='vi',accessId=linkId)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_language_select($1,$2,$3) j',[accessId,requestId,language])).rows[0].j;
   const receipt=async(requestId=uuid(971),language='vi',accessId=linkId)=>(await db.query<any>('select public.psi_enterprise_scenario_worker_language_receipt($1,$2,$3) j',[accessId,requestId,language])).rows[0].j;
   await who(user);
   expect(await receipt()).toMatchObject({state:'not_confirmed',recordedAt:null,assessmentEnabled:false});
   const saved=await selectLanguage();
   expect(saved).toMatchObject({requestId:uuid(971),accessId:linkId,language:'vi',state:'recorded',assessmentEnabled:false,recordedAt:expect.any(String)});
   expect(Object.keys(saved).sort()).toEqual(['accessId','assessmentEnabled','language','recordedAt','requestId','state']);
   expect(await selectLanguage()).toEqual(saved);
   expect(await receipt()).toMatchObject({requestId:uuid(971),accessId:linkId,language:'vi',recordedAt:saved.recordedAt,state:'received',verification:'self_exact_historical',assessmentEnabled:false});
   expect(Object.keys(await receipt()).sort()).toEqual(['accessId','assessmentEnabled','checkedAt','language','recordedAt','requestId','state','verification']);
   expect(await receipt(uuid(971),'ko')).toMatchObject({state:'not_confirmed',recordedAt:null});
   expect(await receipt(uuid(973))).toMatchObject({state:'not_confirmed',recordedAt:null});
   const ko=await selectLanguage(uuid(972),'ko');
   expect(ko).toMatchObject({requestId:uuid(972),language:'ko',state:'recorded',assessmentEnabled:false});
   expect(await selectLanguage(uuid(973),'zh')).toEqual(accessUnavailable);
   const deny=async(fn:()=>Promise<any>,code:string)=>{
    await db.exec('savepoint selection_denied');
    try{await expect(fn()).rejects.toMatchObject({code});}
    finally{await db.exec('rollback to savepoint selection_denied;release savepoint selection_denied');}
   };
   await deny(()=>selectLanguage(uuid(971),'ko'),'40001');
   await deny(()=>selectLanguage(uuid(973),null),'22023');
   await deny(()=>selectLanguage(uuid(973),'xx'),'22023');
   await deny(()=>selectLanguage(uuid(973),'vi',uuid(999)),'42501');
   await deny(()=>db.query('select * from psi_enterprise_private.safety_scenario_worker_language_receipts'),'42501');
   await deny(()=>db.query("update psi_enterprise_private.safety_scenario_worker_language_receipts set language='ko'"),'42501');
   await deny(()=>db.query('delete from psi_enterprise_private.safety_scenario_worker_language_receipts'),'42501');
   await deny(()=>db.query('select psi_enterprise_private.scenario_worker_language_receipt_integrity($1)',[uuid(971)]),'42501');
   await who(owner);await deny(()=>selectLanguage(),'42501');await deny(()=>receipt(),'42501');
   await who(field);await deny(()=>selectLanguage(),'42501');await deny(()=>receipt(),'42501');
   await db.exec('reset role');
   const savedRows=(await db.query<any>('select * from psi_enterprise_private.safety_scenario_worker_language_receipts order by request_id')).rows;
   expect(savedRows).toHaveLength(2);
   expect(savedRows[0]).toMatchObject({request_id:uuid(971),access_id:linkId,tenant_id:tenant,site_id:site,release_id:release,candidate_id:deploymentId,worker_id:worker,user_id:user,snapshot_hash:deploymentAck.snapshotHash,language:'vi',material_pin:expect.objectContaining({language:'vi'})});
   expect(savedRows[1]).toMatchObject({request_id:uuid(972),language:'ko',material_pin:{language:'ko',localizationId:null,localizedHash:null,translationId:null,translationHash:null}});
   // Private design-only access contract: install and remove the entire proposal inside
   // this synthetic savepoint. V19 recovery and the actual QR route remain unchanged.
   await db.exec('reset role;savepoint assessment_access_design');
   try{
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_access_design.sql','utf8'));
    const grantId=uuid(981);
    await db.query("insert into psi_enterprise_private.safety_scenario_assessment_access_design(id,tenant_id,site_id,release_id,candidate_id,worker_id,language_receipt_id,snapshot_hash,requested_by,approved_by,requested_at,approved_at,starts_at,ends_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,clock_timestamp(),clock_timestamp(),$11,$12)",[grantId,tenant,site,release,deploymentId,worker,uuid(972),deploymentAck.snapshotHash,reviewer,owner,plannedStart,plannedEnd]);
    const at=async(time:string,grant=grantId)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_access_at($1,$2) j',[grant,time])).rows[0].j;
    const real=async()=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_access_design($1) j',[grantId])).rows[0].j;
    const claim=async(id:string)=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
    await claim(user);
    expect(await real()).toEqual(accessUnavailable); // actual clock is still before start
    expect(await at(new Date(Date.parse(plannedStart)-1).toISOString())).toEqual(accessUnavailable);
    const eligible=await at(plannedStart);
    expect(eligible).toMatchObject({state:'design_only',assessmentEnabled:false,language:'ko',dimension:'hazard-awareness'});
    expect(Object.keys(eligible).sort()).toEqual(['assessmentEnabled','dimension','endsAt','language','startsAt','state']);
    expect(await at(new Date(Date.parse(plannedEnd)-1).toISOString())).toEqual(eligible);
    expect(await at(plannedEnd)).toEqual(accessUnavailable);
    await deny(()=>at(plannedStart,linkId),'42501'); // the old QR is not the new grant
    await claim(owner);await deny(()=>at(plannedStart),'42501');
    await who(user);await deny(()=>at(plannedStart),'42501');
    await deny(()=>real(),'42501');
    await deny(()=>db.query('select * from psi_enterprise_private.safety_scenario_assessment_access_design'),'42501');
    await deny(()=>db.query('delete from psi_enterprise_private.safety_scenario_assessment_access_design'),'42501');
    await claim(user);
    const negative: Array<[string,unknown[]]>=[
     ["update psi_enterprise_private.safety_scenario_assessment_access_design set language_receipt_id=$2 where id=$1",[grantId,uuid(971)]],
     ["update psi_enterprise_private.safety_scenario_assessment_access_design set snapshot_hash=repeat('0',64) where id=$1",[grantId]],
     ["update psi_enterprise_private.safety_scenario_assessment_access_design set withdrawn_at=clock_timestamp(),withdrawn_by=$2 where id=$1",[grantId,owner]],
     ["update psi_enterprise_private.safety_scenario_worker_links set revoked_at=clock_timestamp(),revoked_by=$2 where id=$1",[linkId,owner]],
     ["update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]],
    ];
    for(const [sql,args] of negative){
     await db.exec('savepoint assessment_access_negative');
     try{await db.query(sql,args);expect(await at(plannedStart)).toEqual(accessUnavailable);}
     finally{await db.exec('rollback to savepoint assessment_access_negative;release savepoint assessment_access_negative');}
    }
    expect(await at(plannedStart)).toEqual(eligible);
    console.info('PASS private assessment design: exact independent grant, latest language, interval boundaries, denied public roles, revocation and scope tamper');
    // Exercise actual private commands as the privileged synthetic harness with
    // explicit auth.uid claims. No authenticated-role execute grant is added.
    await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_lifecycle_design.sql','utf8'));
    const req=uuid(982),nextReq=uuid(983),thirdReq=uuid(984),approval=uuid(985),withdrawal=uuid(986),nextApproval=uuid(987);
    const lifecycle=async(op:string,id=req,receiptId:string|null=null,previous:string|null=null,event:string|null=null,reason:string|null=null,s=site)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) j',[tenant,s,release,deploymentId,worker,id,op,receiptId,previous,event,reason])).rows[0].j;
    const eventAt=async(id=req,time=plannedStart)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_lifecycle_at($1,$2) j',[id,time])).rows[0].j;
    // Owner is otherwise allowed to approve, but never their own request.
    await claim(owner);await db.exec('savepoint owner_self_approval');
    try{
     await lifecycle('submit',thirdReq,uuid(972));
     await deny(()=>lifecycle('approve',thirdReq,null,null,approval,'independent_access_reviewed'),'42501');
    }finally{await db.exec('rollback to savepoint owner_self_approval;release savepoint owner_self_approval');}
    await claim(reviewer);
    await deny(()=>lifecycle('submit',req,uuid(971)),'40001'); // stale choice
    await deny(()=>lifecycle('submit',req,uuid(972),null,null,null,siteB),'42501');
    const submitted=await lifecycle('submit',req,uuid(972));
    expect(submitted).toMatchObject({id:req,state:'submitted',assessmentEnabled:false});
    expect(await lifecycle('submit',req,uuid(972))).toEqual(submitted);
    await deny(()=>lifecycle('submit',req,uuid(971)),'40001');
    await deny(()=>lifecycle('submit',thirdReq,uuid(972)),'40001');
    await deny(()=>lifecycle('approve',req,null,null,approval,'independent_access_reviewed'),'42501');
    await claim(user);expect(await eventAt()).toEqual(accessUnavailable);
    await deny(()=>lifecycle('submit',thirdReq,uuid(972)),'42501');
    await claim(owner);
    const approved=await lifecycle('approve',req,null,null,approval,'independent_access_reviewed');
    expect(approved).toMatchObject({id:req,eventId:approval,state:'approve',revision:1,assessmentEnabled:false});
    expect(await lifecycle('approve',req,null,null,approval,'independent_access_reviewed')).toEqual(approved);
    await deny(()=>lifecycle('revoke',req,null,null,approval,'language_changed'),'40001');
    await claim(user);expect(await eventAt()).toEqual(eligible);
    expect(await eventAt(req,plannedEnd)).toEqual(accessUnavailable);
    await db.exec('savepoint lifecycle_approval_tamper');
    try{
     await db.query("update psi_enterprise_private.safety_scenario_assessment_decisions set actor_id=$2 where event_id=$1",[approval,reviewer]);
     expect(await eventAt()).toEqual(accessUnavailable);
    }finally{await db.exec('rollback to savepoint lifecycle_approval_tamper;release savepoint lifecycle_approval_tamper');}
    expect(await eventAt()).toEqual(eligible);
    // New language is explicitly stored; previous grant immediately ceases to qualify.
    await who(user);expect(await selectLanguage(uuid(975),'vi')).toMatchObject({state:'recorded',language:'vi'});
    await claim(user);expect(await eventAt()).toEqual(accessUnavailable);
    await claim(reviewer);await deny(()=>lifecycle('submit',nextReq,uuid(975),req),'40001');
    await claim(owner);
    const revoked=await lifecycle('revoke',req,null,null,withdrawal,'language_changed');
    expect(revoked).toMatchObject({id:req,state:'revoke',revision:2,assessmentEnabled:false});
    expect(await lifecycle('revoke',req,null,null,withdrawal,'language_changed')).toEqual(revoked);
    // Exact historical replays do not reinstate a withdrawn request.
    expect(await lifecycle('approve',req,null,null,approval,'independent_access_reviewed')).toEqual(approved);
    await deny(()=>lifecycle('approve',req,null,null,uuid(988),'independent_access_reviewed'),'40001');
    await claim(reviewer);
    expect(await lifecycle('submit',nextReq,uuid(975),req)).toMatchObject({id:nextReq,state:'submitted'});
    await deny(()=>lifecycle('submit',thirdReq,uuid(975),req),'40001');
    await claim(owner);
    await deny(()=>lifecycle('approve',nextReq,null,null,approval,'independent_access_reviewed'),'40001');
    expect(await lifecycle('approve',nextReq,null,null,nextApproval,'independent_access_reviewed')).toMatchObject({state:'approve',revision:1});
    await claim(user);expect(await eventAt()).toEqual(accessUnavailable);
    expect(await eventAt(nextReq)).toMatchObject({state:'design_only',assessmentEnabled:false,language:'vi'});
    await who(user);await deny(()=>eventAt(nextReq),'42501');
    await deny(()=>db.query('select * from psi_enterprise_private.safety_scenario_assessment_requests'),'42501');
    await deny(()=>db.query('delete from psi_enterprise_private.safety_scenario_assessment_decisions'),'42501');
    await claim(owner);
    const rows=(await db.query<any>('select id,previous_id,language_receipt_id from psi_enterprise_private.safety_scenario_assessment_requests order by id')).rows;
    expect(rows).toEqual([{id:req,previous_id:null,language_receipt_id:uuid(972)},{id:nextReq,previous_id:req,language_receipt_id:uuid(975)}]);
    expect((await db.query<any>('select request_id,revision,action from psi_enterprise_private.safety_scenario_assessment_decisions order by request_id,revision')).rows).toEqual([{request_id:req,revision:1,action:'approve'},{request_id:req,revision:2,action:'revoke'},{request_id:nextReq,revision:1,action:'approve'}]);
    console.info('PASS private assessment lifecycle: independent decision, exact replay, latest language, terminal withdrawal, linear replacement and original rows retained');
    // SQL decision contract parity including explicit decline (one opportunity
   // in the native real-time fixture) and missing / duplicate / extra fields.
   await db.exec('reset role');
   await db.exec(await readFile('supabase/proposals/psi_enterprise_scenario_assessment_response_design.sql','utf8'));
   const responseRubric={...hazard,opportunities:[hazard.opportunities[0],{...hazard.opportunities[0],code:'FALL_02',prompt:'추가 합성 판단 기회에서 위험요인을 확인한다.'}]};
   const selected={code:'FALL_01',state:'selected',index:0},declined={code:'FALL_02',state:'declined'};
   const validateDecisions=async(value:unknown)=>(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_decisions($1,$2,$3) j',['hazard-awareness',JSON.stringify(responseRubric),JSON.stringify(value)])).rows[0].j;
   expect(await validateDecisions([declined,selected])).toEqual([selected,declined]);
   expect(await validateDecisions([{code:'FALL_01',state:'declined'},declined])).toEqual([{code:'FALL_01',state:'declined'},declined]);
   for(const bad of [[],[selected],[selected,selected],[{...selected,index:0.5},declined],[{...selected,index:2},declined],[{...selected,score:100},declined],[selected,{...declined,index:0}],[selected,{...declined,code:'OTHER'}]])expect(await validateDecisions(bad)).toBeNull();
   await claim(user);
   const beforeStart=(await db.query<any>('select psi_enterprise_private.scenario_assessment_response_write($1,$2,$3,$4) j',[nextReq,uuid(991),JSON.stringify({}),JSON.stringify([selected,declined])])).rows[0].j;
   expect(beforeStart).toEqual(accessUnavailable);
   expect((await db.query<{n:number}>('select count(*) n from psi_enterprise_private.safety_scenario_assessment_responses')).rows[0].n).toBe(0);
   await claim(owner);
   console.info('PASS private assessment response decision contract: explicit decline, complete canonical order, invalid and missing denied; no pre-start original');

    // Three-generation chain: corrupt the oldest ancestor, not just the immediate parent.
    await who(user);expect(await selectLanguage(uuid(976),'ko')).toMatchObject({state:'recorded',language:'ko'});
    await claim(owner);expect(await lifecycle('revoke',nextReq,null,null,uuid(989),'language_changed')).toMatchObject({state:'revoke',revision:2});
    await claim(reviewer);expect(await lifecycle('submit',thirdReq,uuid(976),nextReq)).toMatchObject({state:'submitted'});
    await claim(owner);expect(await lifecycle('approve',thirdReq,null,null,uuid(990),'independent_access_reviewed')).toMatchObject({state:'approve',revision:1});
    await claim(user);
    const intact=await eventAt(thirdReq);
    expect(intact).toMatchObject({state:'design_only',assessmentEnabled:false,language:'ko'});
    const lineage=async(id=thirdReq,limit=128)=>(await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_assessment_lineage_integrity($1,$2) ok',[id,limit])).rows[0].ok;
    expect(await lineage()).toBe(true);expect(await lineage(thirdReq,2)).toBe(false);expect(await lineage(req)).toBe(false);
    const brokenAncestors:Array<[string,unknown[]]>=[
     ["update psi_enterprise_private.safety_scenario_assessment_requests set snapshot_hash=repeat('0',64) where id=$1",[req]],
     ["update psi_enterprise_private.safety_scenario_assessment_requests set requested_by=$2 where id=$1",[req,user]],
     ["update psi_enterprise_private.safety_scenario_assessment_decisions set actor_id=$2 where event_id=$1",[approval,reviewer]],
     ["update psi_enterprise_private.safety_scenario_assessment_decisions set actor_id=$2 where event_id=$1",[withdrawal,user]],
     ["update psi_enterprise_private.safety_scenario_assessment_decisions set occurred_at=clock_timestamp()+interval '1 hour' where event_id=$1",[withdrawal]],
     ["delete from psi_enterprise_private.safety_scenario_assessment_decisions where event_id=$1",[approval]],
     ["update psi_enterprise_private.safety_scenario_assessment_requests set previous_id=$2 where id=$1",[req,thirdReq]],
    ];
    for(const [sql,args] of brokenAncestors){
     await db.exec('savepoint lineage_tamper');
     try{await db.query(sql,args);expect(await lineage()).toBe(false);expect(await eventAt(thirdReq)).toEqual(accessUnavailable);}
     finally{await db.exec('rollback to savepoint lineage_tamper;release savepoint lineage_tamper');}
    }
    expect(await lineage()).toBe(true);expect(await eventAt(thirdReq)).toEqual(intact);
    await who(user);await deny(()=>lineage(),'42501');
    await claim(user);
    console.info('PASS private assessment whole lineage: three generations, old ancestor tamper, missing decision, cycle and traversal bound denied; intact evidence restored');


   }finally{await db.exec('reset role;rollback to savepoint assessment_access_design;release savepoint assessment_access_design');}
   await who(owner);await linkAdmin('revoke');
   await who(user);expect(await selectLanguage(uuid(974),'vi')).toEqual(accessUnavailable);
   expect(await selectLanguage()).toEqual(accessUnavailable); // current proof is not historical receipt retrieval
   expect(await receipt()).toMatchObject({state:'received',recordedAt:saved.recordedAt,assessmentEnabled:false});
   await db.exec('reset role;savepoint receipt_ban');
   await db.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[user]);
   await who(user);await deny(()=>receipt(),'42501');
   await db.exec('reset role;rollback to savepoint receipt_ban;release savepoint receipt_ban');
   await db.exec('savepoint receipt_pin');
   await db.query("update psi_enterprise_private.safety_scenario_worker_language_receipts set material_pin=jsonb_set(material_pin,'{localizedHash}',to_jsonb(repeat('0',64))) where request_id=$1",[uuid(971)]);
   await who(user);expect(await receipt()).toMatchObject({state:'not_confirmed',recordedAt:null});
   await db.exec('reset role;rollback to savepoint receipt_pin;release savepoint receipt_pin');
   // Recheck the entire approved material chain, even when the worker selected Korean.
   const historicalTamper:Array<[string,unknown[]]>=[
    ["update psi_enterprise_private.safety_scenario_events set occurred_at=clock_timestamp()+interval '1 hour' where tenant_id=$1 and scenario_id=$2 and action='approve'",[tenant,replacementId]],
    ["update psi_enterprise_private.safety_scenario_reviewer_events set occurred_at=clock_timestamp()+interval '1 hour' where tenant_id=$1 and qualification_id=$2 and action='approve'",[tenant,qHaz]],
    ["update psi_enterprise_private.safety_scenario_language_events set occurred_at=clock_timestamp()+interval '1 hour' where tenant_id=$1 and language_qualification_id=$2 and action='approve'",[tenant,langVi]],
    ["update psi_enterprise_private.safety_scenario_localization_events set occurred_at=clock_timestamp()+interval '1 hour' where tenant_id=$1 and localization_id=$2 and action='approve'",[tenant,scLoc]],
    ["update psi_enterprise_private.education_translation_events set occurred_at=clock_timestamp()+interval '1 hour' where tenant_id=$1 and candidate_id=$2 and action='approve'",[tenant,candidate2]],
    ["update psi_enterprise_private.education_translation_candidates set body=body||' altered' where tenant_id=$1 and id=$2",[tenant,candidate2]],
   ];
   for(const [sql,args] of historicalTamper){
    await db.exec('reset role;savepoint material_history');
    await db.query(sql,args);
    expect((await db.query<{ok:boolean}>('select psi_enterprise_private.scenario_worker_language_receipt_integrity($1) ok',[uuid(971)])).rows[0].ok).toBe(false);
    await who(user);
    expect(await receipt()).toMatchObject({state:'not_confirmed',recordedAt:null});
    expect(await receipt(uuid(972),'ko')).toMatchObject({state:'not_confirmed',recordedAt:null});
    await db.exec('reset role;rollback to savepoint material_history;release savepoint material_history');
   }
   // A real later qualification withdrawal must not erase historical receipt evidence.
   await db.exec('savepoint later_material_withdrawal');
   await who(owner);await langQual('revoke',langVi,null,null,null,null,null,'qualification_withdrawn');
   await who(user);expect(await receipt()).toMatchObject({state:'received',recordedAt:saved.recordedAt});
   expect(await receipt(uuid(972),'ko')).toMatchObject({state:'received',recordedAt:ko.recordedAt});
   await db.exec('reset role');
   // A forged withdrawal dated before selection invalidates both pinned-language receipts.
   await db.query("update psi_enterprise_private.safety_scenario_language_events set occurred_at=(select recorded_at-interval '1 microsecond' from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=$3) where tenant_id=$1 and language_qualification_id=$2 and action='revoke'",[tenant,langVi,uuid(971)]);
   await who(user);expect(await receipt()).toMatchObject({state:'not_confirmed',recordedAt:null});
   expect(await receipt(uuid(972),'ko')).toMatchObject({state:'not_confirmed',recordedAt:null});
   await db.exec('reset role;rollback to savepoint later_material_withdrawal;release savepoint later_material_withdrawal');
   await who(user);expect(await receipt()).toMatchObject({state:'received',recordedAt:saved.recordedAt});
   await db.exec('reset role');
   expect((await db.query<any>('select * from psi_enterprise_private.safety_scenario_worker_language_receipts order by request_id')).rows).toEqual(savedRows);
  }finally{await db.exec('rollback');await db.exec('reset role');}
  // Preserve two valid historical rows for the full V19 recovery inventory (synthetic data only).
  await who(user);
  for(const [req,lang] of [[uuid(971),'vi'],[uuid(972),'ko']]){
   const result=(await db.query<any>('select public.psi_enterprise_scenario_worker_language_select($1,$2,$3) j',[linkId,req,lang])).rows[0].j;
   expect(result).toMatchObject({state:'recorded',language:lang,assessmentEnabled:false});
  }
  await db.exec('reset role');
  // Automatic material revocation preserves the first causal hold and historical approval.
  await db.exec('reset role;begin');
  try{
   await who(owner);await langQual('revoke',langVi,null,null,null,null,null,'qualification_withdrawn');
   const held=await deployment('read');expect(held).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:'localization_held',heldAt:expect.any(String),assessmentEnabled:false});
   expect(await deployment('hold-recheck',null)).toMatchObject({siteId:site,releaseId:release,state:'held',heldCount:1,assessmentEnabled:false});
   expect((await deployment('read')).heldAt).toBe(held.heldAt);
   await who(user);expect(await workerAccess('ko')).toEqual(accessUnavailable);expect(await workerAccess('vi')).toEqual(accessUnavailable);
   expect(await linkRead()).toEqual(accessUnavailable);
   await who(reviewer);expect(await deployment('receipt-approve',deploymentId,null,deploymentAck.snapshotHash,'deployment_evidence_verified')).toMatchObject({state:'received',receivedAt:approvedDeployment.receivedAt});
   await db.exec('savepoint deployment_hold_direct_denied');await expect(db.query('delete from psi_enterprise_private.safety_scenario_deployment_recheck_holds')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint deployment_hold_direct_denied;release savepoint deployment_hold_direct_denied');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  // No implicit permanent write on read. Owner explicitly reconciles the observed account failure.
  await who(reviewer);await expect(deployment('hold-recheck',null)).rejects.toMatchObject({code:'42501'});
  await who(owner);expect(await deployment('hold-recheck',null)).toMatchObject({state:'held',heldCount:0,assessmentEnabled:false});
  await db.exec('reset role');
  await db.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[user]);
  await who(reviewer);expect(await deployment('read')).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:null,heldAt:null,assessmentEnabled:false});
  await who(owner);expect(await deployment('hold-recheck',null)).toMatchObject({state:'held',heldCount:1,assessmentEnabled:false});
  const persistentDeploymentHold=await deployment('read');
  expect(persistentDeploymentHold).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:'snapshot_recheck_failed',heldAt:expect.any(String),assessmentEnabled:false});
  await db.exec('reset role');await db.query('update auth.users set banned_until=null where id=$1',[user]);
  await who(user);expect(await workerAccess('vi')).toEqual(accessUnavailable);
  await who(owner);expect(await deployment('hold-recheck',null)).toMatchObject({heldCount:1});
  expect(await deployment('read')).toMatchObject({state:'approve',eligibility:'recheck_required',heldAt:persistentDeploymentHold.heldAt});
  await expect(deployment('submit',secondDeployment,deploymentSnapshot)).rejects.toMatchObject({code:'40001'});
  await who(owner);
  const withdrawnDeployment=await deployment('revoke',deploymentId,null,deploymentAck.snapshotHash,'candidate_withdrawn');
  expect(withdrawnDeployment).toMatchObject({state:'revoke',assessmentEnabled:false});
  expect(await deployment('revoke',deploymentId,null,deploymentAck.snapshotHash,'candidate_withdrawn')).toEqual(withdrawnDeployment);
  await who(reviewer);expect(await approveDeployment(deploymentId,deploymentAck.snapshotHash)).toEqual(approvedDeployment);
  expect(await deployment('read')).toMatchObject({state:'revoke',eligibility:'withdrawn',holdReason:'snapshot_recheck_failed',heldAt:persistentDeploymentHold.heldAt,assessmentEnabled:false});
  expect(await deployment('receipt-approve',deploymentId,null,deploymentAck.snapshotHash,'deployment_evidence_verified')).toMatchObject({state:'received',receivedAt:approvedDeployment.receivedAt});
  expect(await deployment('receipt-revoke',deploymentId,null,deploymentAck.snapshotHash,'candidate_withdrawn')).toMatchObject({state:'not_confirmed',receivedAt:null});
  await who(user);expect(await workerAccess()).toEqual(accessUnavailable);
  await who(owner);expect(await deployment('receipt-revoke',deploymentId,null,deploymentAck.snapshotHash,'candidate_withdrawn')).toMatchObject({state:'received',receivedAt:withdrawnDeployment.receivedAt});
  await db.exec('reset role;begin');
  try{
   await who(owner);const replacement=await deployment('submit',secondDeployment,deploymentSnapshot);
   expect(await deployment('read',secondDeployment)).toMatchObject({state:'pending',previousCandidateId:deploymentId,holdReason:null,eligibility:'review_ready'});
   await db.exec('savepoint replacement_self');await expect(approveDeployment(secondDeployment,replacement.snapshotHash)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint replacement_self;release savepoint replacement_self');
   await who(reviewer);expect(await approveDeployment(secondDeployment,replacement.snapshotHash)).toMatchObject({state:'approve',assessmentEnabled:false});
   expect(await deployment('read',secondDeployment)).toMatchObject({state:'approve',previousCandidateId:deploymentId,holdReason:null});
   expect(await deployment('read',deploymentId)).toMatchObject({state:'revoke',previousCandidateId:null,holdReason:'snapshot_recheck_failed'});
   const thirdDeployment=uuid(942);
   await who(owner);await db.exec('savepoint replacement_overlap');await expect(deployment('submit',thirdDeployment,deploymentSnapshot)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint replacement_overlap;release savepoint replacement_overlap');
   await who(reviewer);await deployment('revoke',secondDeployment,null,replacement.snapshotHash,'candidate_withdrawn');
   await who(owner);const third=await deployment('submit',thirdDeployment,deploymentSnapshot);expect(await deployment('read',thirdDeployment)).toMatchObject({state:'pending',previousCandidateId:secondDeployment});
   await who(reviewer);await approveDeployment(thirdDeployment,third.snapshotHash);
   await who(user);expect(await workerAccess('vi',thirdDeployment)).toMatchObject({state:'selection_only',selectedLanguage:'vi',candidateId:thirdDeployment});expect(await workerAccess('vi',deploymentId)).toEqual(accessUnavailable);
   await who(reviewer);const history=await deployment('lineage',thirdDeployment);
   expect(history).toMatchObject({siteId:site,releaseId:release,id:thirdDeployment,dimension:'hazard-awareness',verification:'metadata_only',assessmentEnabled:false,rows:[{id:deploymentId,previousCandidateId:null,state:'revoke',holdReason:'snapshot_recheck_failed'},{id:secondDeployment,previousCandidateId:deploymentId,state:'revoke'},{id:thirdDeployment,previousCandidateId:secondDeployment,state:'approve'}]});
   for(const item of history.rows)expect(Object.keys(item).sort()).toEqual(['approvedAt','createdAt','heldAt','holdReason','id','previousCandidateId','scenarioId','state','withdrawnAt']);
   expect((await deployment('lineage',deploymentId)).rows).toEqual(history.rows);
   await db.exec('savepoint lineage_scope');await expect(deployment('lineage',thirdDeployment,null,null,null,siteB)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint lineage_scope;release savepoint lineage_scope');
   await who(user);await db.exec('savepoint lineage_worker');await expect(deployment('lineage',thirdDeployment)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint lineage_worker;release savepoint lineage_worker');
   // Legacy durable mutations do not take the enterprise tenant advisory lock.
   // Exercise their real public RPCs under savepoints; do not add an inverse-order trigger.
   const holdSource=await readFile('scripts/export-psi-safety-recovery-inventory.sql','utf8');
   const holdStart=holdSource.indexOf('-- First observed hold is immutable;'),holdEnd=holdSource.indexOf('-- A replacement approval',holdStart);
   expect(holdStart).toBeGreaterThanOrEqual(0);expect(holdEnd).toBeGreaterThan(holdStart);
   const holdAssertion="do $fn$ declare t uuid:='"+tenant+"'; begin "+holdSource.slice(holdStart,holdEnd)+" end $fn$;";
   await who(owner);await db.exec('savepoint lineage_account_change');
   await db.query('select public.psi_suspend_worker_account($1,$2,1)',[tenant,worker]);
   expect(await deployment('read',thirdDeployment)).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:null});
   await db.query("select public.psi_link_worker_account($1,$2,'participation@example.test',2)",[tenant,worker]);
   await who(user);await db.exec('savepoint access_changed_account');await expect(workerAccess('vi',thirdDeployment)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint access_changed_account;release savepoint access_changed_account');
   await who(owner);expect(await deployment('read',thirdDeployment)).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:null});
   expect(await deployment('hold-recheck',null)).toMatchObject({state:'held',heldCount:1});
   const accountHold=await deployment('read',thirdDeployment);
   expect(accountHold).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:'worker_account_changed'});
   expect(await deployment('hold-recheck',null)).toMatchObject({heldCount:1});
   expect((await deployment('read',thirdDeployment)).heldAt).toBe(accountHold.heldAt);
   await db.exec('reset role');
   const accountProof=(await db.query<any>("select h.evidence_id,h.evidence_revision,h.evidence_at=e.occurred_at exact_at from psi_enterprise_private.safety_scenario_deployment_recheck_holds h join public.psi_tenant_worker_account_events e on e.tenant_id=h.tenant_id and e.worker_id=h.evidence_id and e.revision=h.evidence_revision where h.tenant_id=$1 and h.candidate_id=$2",[tenant,thirdDeployment])).rows;
   expect(accountProof).toEqual([{evidence_id:worker,evidence_revision:2,exact_at:true}]);
   await db.exec(holdAssertion);
   await db.exec('savepoint account_evidence_tamper');
   await db.query("update psi_enterprise_private.safety_scenario_deployment_recheck_holds set evidence_revision=3 where tenant_id=$1 and candidate_id=$2",[tenant,thirdDeployment]);
   try{await expect(db.exec(holdAssertion)).rejects.toThrow('Deployment hold evidence mismatch');}finally{await db.exec('rollback to savepoint account_evidence_tamper;release savepoint account_evidence_tamper');}
   await db.exec('rollback to savepoint lineage_account_change;release savepoint lineage_account_change');
   await who(owner);await db.exec('savepoint lineage_release_change');
   await db.query('select public.psi_revoke_tenant_education($1,$2,1)',[tenant,release]);
   await who(user);await db.exec('savepoint access_revoked_release');await expect(workerAccess('vi',thirdDeployment)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint access_revoked_release;release savepoint access_revoked_release');
   await who(owner);expect(await deployment('read',thirdDeployment)).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:null});
   expect(await deployment('hold-recheck',null)).toMatchObject({state:'held',heldCount:1});
   expect(await deployment('read',thirdDeployment)).toMatchObject({state:'approve',eligibility:'recheck_required',holdReason:'education_release_revoked'});
   expect((await deployment('lineage',thirdDeployment)).rows[2]).toMatchObject({id:thirdDeployment,state:'approve',holdReason:'education_release_revoked'});
   await db.exec('reset role');
   const releaseProof=(await db.query<any>("select h.evidence_id,h.evidence_revision,h.evidence_at=e.occurred_at exact_at from psi_enterprise_private.safety_scenario_deployment_recheck_holds h join public.psi_tenant_education_release_events e on e.tenant_id=h.tenant_id and e.release_id=h.evidence_id and e.revision=h.evidence_revision where h.tenant_id=$1 and h.candidate_id=$2",[tenant,thirdDeployment])).rows;
   expect(releaseProof).toEqual([{evidence_id:release,evidence_revision:2,exact_at:true}]);
   await db.exec(holdAssertion);
   await db.exec('savepoint release_evidence_tamper');
   await db.query("update psi_enterprise_private.safety_scenario_deployment_recheck_holds set evidence_at=evidence_at-interval '1 microsecond' where tenant_id=$1 and candidate_id=$2",[tenant,thirdDeployment]);
   try{await expect(db.exec(holdAssertion)).rejects.toThrow('Deployment hold evidence mismatch');}finally{await db.exec('rollback to savepoint release_evidence_tamper;release savepoint release_evidence_tamper');}
   await db.exec('rollback to savepoint lineage_release_change;release savepoint lineage_release_change');
   await db.exec('reset role');
   const deploymentRecoverySource=await readFile('scripts/export-psi-safety-recovery-inventory.sql','utf8');
   const beginLine=deploymentRecoverySource.indexOf('-- Every replacement must point to its immediate withdrawn predecessor');
   const endLine=deploymentRecoverySource.indexOf('-- First observed hold',beginLine);
   expect(beginLine).toBeGreaterThanOrEqual(0);expect(endLine).toBeGreaterThan(beginLine);
   const deploymentRecoveryCheck="do $fn$ declare t uuid:='"+tenant+"'; begin "+deploymentRecoverySource.slice(beginLine,endLine)+" end $fn$;";
   await db.exec(deploymentRecoveryCheck);
   await db.exec('savepoint deployment_predecessor_tamper');
   await db.query("update psi_enterprise_private.safety_scenario_deployment_events set occurred_at=clock_timestamp()+interval '1 minute' where tenant_id=$1 and candidate_id=$2 and action='revoke'",[tenant,secondDeployment]);
   await who(owner);await db.exec('savepoint deployment_lineage_rpc_tamper');
   await expect(deployment('lineage',thirdDeployment)).rejects.toMatchObject({code:'40001'});
   await db.exec('rollback to savepoint deployment_lineage_rpc_tamper;release savepoint deployment_lineage_rpc_tamper');await db.exec('reset role');
   try{await expect(db.exec(deploymentRecoveryCheck)).rejects.toThrow('Deployment predecessor evidence mismatch');}finally{await db.exec('rollback to savepoint deployment_predecessor_tamper;release savepoint deployment_predecessor_tamper');}
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await db.exec('reset role;begin');
  try{
   await who(owner);const fresh=await deployment('submit',secondDeployment,deploymentSnapshot);
   await db.exec('reset role');await db.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[user]);
   await who(reviewer);await db.exec('savepoint deployment_stale');await expect(approveDeployment(secondDeployment,fresh.snapshotHash)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint deployment_stale;release savepoint deployment_stale');
   expect(await deployment('read',secondDeployment)).toMatchObject({state:'pending',eligibility:'recheck_required',assessmentEnabled:false});
   expect(await deployment('revoke',secondDeployment,null,fresh.snapshotHash,'candidate_withdrawn')).toMatchObject({state:'revoke',assessmentEnabled:false});
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(owner);
  const slAudit=async(auditId:string,action='approve',purpose='access_revoked',lh=la.localizedHash,s=site)=>(await db.query<any>('select public.psi_enterprise_scenario_localization_receipt_check($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) j',[tenant,s,release,auditId,replacementId,scLoc,'hazard-awareness',action,source,scHash,listedLoc.rows[0].translation_hash,lh,purpose])).rows[0].j;
  await who(owner);
  const locAudit=await slAudit(uuid(930));expect(locAudit).toMatchObject({auditId:uuid(930),scenarioId:replacementId,localizationId:scLoc,action:'approve',verification:'metadata_only',state:'received'});
  expect(Object.keys(locAudit).sort()).toEqual(['action','auditId','checkedAt','localizationId','receivedAt','scenarioId','state','verification']);
  expect(await slAudit(uuid(930))).toEqual(locAudit);
  await expect(slAudit(uuid(930),'approve','ack_lost')).rejects.toMatchObject({code:'23505'});
  expect(await slAudit(uuid(931),'reject')).toMatchObject({state:'not_confirmed',receivedAt:null});
  expect(await slAudit(uuid(932),'approve','access_revoked','0'.repeat(64))).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(slAudit(uuid(933),'approve','access_revoked',la.localizedHash,siteB)).rejects.toMatchObject({code:'42501'});
  await who(field);await expect(slAudit(uuid(933))).rejects.toMatchObject({code:'42501'});
  await who(reviewer);await expect(slAudit(uuid(930))).rejects.toMatchObject({code:'23505'});
  await expect(db.query('select * from psi_enterprise_private.safety_scenario_localization_receipt_audits')).rejects.toMatchObject({code:'42501'});
  const locDetail=await sl('read',scLoc);expect(locDetail).toMatchObject({state:'approve',reviewEligible:true,assessmentEnabled:false,localized:scenarioLocalized});expect(JSON.stringify(locDetail)).not.toContain('correctIndex');
  // A different authorized administrator can audit the prior approval when the original actor loses access.
  await db.exec('reset role;begin');
  try{
   await db.query("update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(reviewer);await db.exec('savepoint loc_audit_denied');await expect(slAudit(uuid(934))).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint loc_audit_denied;release savepoint loc_audit_denied');
   await who(owner);expect(await slAudit(uuid(934))).toMatchObject({state:'received',action:'approve',verification:'metadata_only'});
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);
  // Roll back historical reject/revoke cases so existing inventory counts remain unchanged.
  await db.exec('reset role;begin');
  try{
   await who(reviewer);
   await sl('reject',scLoc2,null,null,null,'equivalence_insufficient','SYNTH-LANGUAGE-REF');
   const rejectedReceipt=await slReceipt('reject',null,'equivalence_insufficient','SYNTH-LANGUAGE-REF',listedLoc.rows[0].translation_hash,scLoc2);
   expect(rejectedReceipt).toMatchObject({id:scLoc2,action:'reject',state:'received',verification:'self_exact',receivedAt:expect.any(String)});
   expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-LANGUAGE-REF',listedLoc.rows[0].translation_hash,scLoc2)).toMatchObject({state:'not_confirmed',receivedAt:null});
   await sl('revoke',scLoc,null,null,null,'version_withdrawn');
   expect(await sl('read',scLoc)).toMatchObject({state:'revoke',reviewEligible:false});
   expect(await slReceipt('revoke',null,'version_withdrawn')).toMatchObject({id:scLoc,action:'revoke',state:'received',verification:'self_exact'});
   expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-LANGUAGE-REF')).toMatchObject({action:'approve',state:'received'});
   await who(owner);
   expect(await slReceipt('submit',scenarioLocalized)).toMatchObject({action:'submit',state:'received'});
   expect(await slReceipt('revoke',null,'version_withdrawn')).toMatchObject({state:'not_confirmed',receivedAt:null});
   expect(await slReceipt('reject',null,'equivalence_insufficient','SYNTH-LANGUAGE-REF',listedLoc.rows[0].translation_hash,scLoc2)).toMatchObject({state:'not_confirmed',receivedAt:null});
  }finally{await db.exec('rollback');await db.exec('reset role');}

  const locHolds=async()=>{await db.exec('reset role');return (await db.query<any>('select localization_id,reason_code from psi_enterprise_private.safety_scenario_localization_recheck_holds where tenant_id=$1',[tenant])).rows;};
  const sweepLoc=async(s=site)=>(await db.query<any>('select public.psi_enterprise_scenario_localization_hold_recheck($1,$2) j',[tenant,s])).rows[0].j;
  await db.exec('reset role;begin');
  try{
   await who(reviewer);await db.exec('savepoint denied_loc_sweep');await expect(sweepLoc()).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied_loc_sweep;release savepoint denied_loc_sweep');
   await who(owner);expect(await sweepLoc()).toMatchObject({state:'held',heldCount:0});
   await db.exec('reset role');await db.query("update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(owner);expect(await sweepLoc()).toMatchObject({state:'held',heldCount:1});expect(await sweepLoc()).toMatchObject({state:'held',heldCount:1});
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:expect.stringMatching(/^(canonical_not_current|language_not_current)$/)}]);
   await db.query("update public.psi_enterprise_provisioners set active=true where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(reviewer);expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false});
   expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-LANGUAGE-REF')).toMatchObject({state:'received'});
   await db.exec('savepoint denied_loc_hold_read');await expect(db.query('select * from psi_enterprise_private.safety_scenario_localization_recheck_holds')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied_loc_hold_read;release savepoint denied_loc_hold_read');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await db.exec('reset role;begin');
  try{
   await who(owner);const heldDeployment=await deployment('submit',secondDeployment,deploymentSnapshot);
   await langQual('revoke',langVi,null,null,null,null,null,'qualification_withdrawn');
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'language_revoked'}]);
   await who(owner);await db.exec('savepoint held_candidate');await expect(preflight()).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint held_candidate;release savepoint held_candidate');
   expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false,holdReason:'language_revoked',heldAt:expect.any(String)});
   expect((await sl('list')).rows.find((x:any)=>x.id===scLoc)).toMatchObject({state:'approve',hold_reason:'language_revoked',held_at:expect.any(String)});
   await who(reviewer);await db.exec('savepoint deployment_language_held');await expect(approveDeployment(secondDeployment,heldDeployment.snapshotHash)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint deployment_language_held;release savepoint deployment_language_held');
   expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-LANGUAGE-REF')).toMatchObject({state:'received',action:'approve'});
   await db.exec('savepoint lang_denied');await expect(sl('approve',scLoc2,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint lang_denied;release savepoint lang_denied');
   // A new language qualification alone must never re-enable the old held version.
   const langReplacement=uuid(935),nextLoc=uuid(936),nextRef='SYNTH-LANGUAGE-NEW';
   await langQual('submit',langReplacement,qHaz,'vi',nextRef,'language_credential',langExpiry);
   await who(owner);await langQual('approve',langReplacement,null,null,null,null,null,'evidence_verified');
   await who(reviewer);
   expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false,holdReason:'language_revoked'});
   await db.exec('savepoint before_withdraw');await expect(sl('approve',scLoc2,null,null,null,'equivalence_verified',nextRef)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint before_withdraw;release savepoint before_withdraw');
   await sl('revoke',scLoc,null,null,null,'version_withdrawn');
   await db.exec('savepoint stale_draft');await expect(sl('approve',scLoc2,null,null,null,'equivalence_verified',nextRef)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint stale_draft;release savepoint stale_draft');
   await db.exec('savepoint old_version');await expect(sl('approve',scLoc,null,null,null,'equivalence_verified',nextRef)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint old_version;release savepoint old_version');
   const newBody={...scenarioLocalized,zone:'Khu vuc cap nhat'};
   await who(owner);await sl('submit',nextLoc,'vi',candidate2,newBody);
   await db.exec('savepoint own_new_version');await expect(sl('approve',nextLoc,null,null,null,'equivalence_verified',nextRef)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint own_new_version;release savepoint own_new_version');
   await who(reviewer);const nextAck=await sl('approve',nextLoc,null,null,null,'equivalence_verified',nextRef);
   expect(await sl('approve',nextLoc,null,null,null,'equivalence_verified',nextRef)).toEqual(nextAck);
   expect(await sl('read',nextLoc)).toMatchObject({state:'approve',reviewEligible:true,holdReason:null,localized:newBody});
   await db.exec('savepoint deployment_replaced_pin');await expect(approveDeployment(secondDeployment,heldDeployment.snapshotHash)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint deployment_replaced_pin;release savepoint deployment_replaced_pin');
   expect(await deployment('revoke',secondDeployment,null,heldDeployment.snapshotHash,'candidate_withdrawn')).toMatchObject({state:'revoke',assessmentEnabled:false});
   expect(await sl('read',scLoc)).toMatchObject({state:'revoke',reviewEligible:false,holdReason:'language_revoked',localized:scenarioLocalized});
   expect(await slReceipt('approve',null,'equivalence_verified','SYNTH-LANGUAGE-REF')).toMatchObject({state:'received',action:'approve'});
   await db.exec('reset role');
   expect((await db.query<any>("select previous_scenario_id,previous_localization_id,previous_revision from psi_enterprise_private.safety_scenario_localization_events where tenant_id=$1 and localization_id=$2 and action='approve'",[tenant,nextLoc])).rows).toEqual([{previous_scenario_id:replacementId,previous_localization_id:scLoc,previous_revision:2}]);
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'language_revoked'}]);
   await who(owner);
   await db.exec('savepoint lineage_pending');await expect(sl('lineage',scLoc2)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint lineage_pending;release savepoint lineage_pending');
   const history=await sl('lineage',nextLoc);
   expect(history).toMatchObject({siteId:site,releaseId:release,scenarioId:replacementId,localizationId:nextLoc,dimension:'hazard-awareness',language:'vi',verification:'metadata_only',rows:[{scenarioId:replacementId,localizationId:scLoc,withdrawnAt:expect.any(String),holdReason:'language_revoked',previousScenarioId:null,previousLocalizationId:null},{scenarioId:replacementId,localizationId:nextLoc,withdrawnAt:null,holdReason:null,previousScenarioId:replacementId,previousLocalizationId:scLoc}]});
   expect(Object.keys(history.rows[0]).sort()).toEqual(['approvedAt','createdAt','heldAt','holdReason','localizationId','previousLocalizationId','previousScenarioId','scenarioId','withdrawnAt']);
   await db.exec('savepoint lineage_wrong_site');await expect(sl('lineage',nextLoc,null,null,null,null,null,siteB)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint lineage_wrong_site;release savepoint lineage_wrong_site');
   await who(field);await db.exec('savepoint lineage_denied');await expect(sl('lineage',nextLoc)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint lineage_denied;release savepoint lineage_denied');
   // Second replacement across a new canonical version in the same release.
   const thirdScenario=uuid(937),thirdLoc=uuid(938),staleThird=uuid(939);
   await who(reviewer);await scenario('revoke',replacementId,'hazard-awareness',null,'Withdraw synthetic canonical version','SYNTH-REVOKE-REF');
   await who(owner);const thirdCanonical=await scenario('submit',thirdScenario,'hazard-awareness',{...hazard,zone:'세 번째 합성 구간'});
   await who(reviewer);await scenario('approve',thirdScenario,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF');
   await who(owner);await sl('submit',staleThird,'vi',candidate2,newBody,null,null,site,thirdCanonical.rubricHash,thirdScenario);
   await who(reviewer);await db.exec('savepoint cross_duplicate');await expect(sl('approve',staleThird,null,null,null,'equivalence_verified',nextRef,site,thirdCanonical.rubricHash,thirdScenario)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint cross_duplicate;release savepoint cross_duplicate');
   await sl('revoke',nextLoc,null,null,null,'version_withdrawn');
   await db.exec('savepoint cross_stale');await expect(sl('approve',staleThird,null,null,null,'equivalence_verified',nextRef,site,thirdCanonical.rubricHash,thirdScenario)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint cross_stale;release savepoint cross_stale');
   await who(owner);await sl('submit',thirdLoc,'vi',candidate2,{...newBody,zone:'Khu vuc thu ba'},null,null,site,thirdCanonical.rubricHash,thirdScenario);
   await who(reviewer);await sl('approve',thirdLoc,null,null,null,'equivalence_verified',nextRef,site,thirdCanonical.rubricHash,thirdScenario);
   const chain=await sl('lineage',thirdLoc,null,null,null,null,null,site,thirdCanonical.rubricHash,thirdScenario);
   expect(chain.rows.map((x:any)=>({id:x.localizationId,previous:x.previousLocalizationId,scenario:x.scenarioId,hold:x.holdReason}))).toEqual([{id:scLoc,previous:null,scenario:replacementId,hold:'language_revoked'},{id:nextLoc,previous:scLoc,scenario:replacementId,hold:'canonical_withdrawn'},{id:thirdLoc,previous:nextLoc,scenario:thirdScenario,hold:null}]);
   expect((await sl('lineage',scLoc)).rows).toEqual(chain.rows);
   expect(await sl('read',thirdLoc,null,null,null,null,null,site,thirdCanonical.rubricHash,thirdScenario)).toMatchObject({reviewEligible:true,assessmentEnabled:false});
   // Run the actual recovery assertion block inside the rollback fixture and reject a missing predecessor.
   await db.exec('reset role');
   const recoverySource=await readFile('scripts/export-psi-safety-recovery-inventory.sql','utf8');
   // The full export also references participation originals, created later in this fixture.
   // Use the actual lineage assertion verbatim here; full inventory validation still runs below.
   const assertionStart=recoverySource.indexOf('-- A replacement approval must follow the withdrawn tip in the same release/site/dimension/language.');
   const assertionEnd=recoverySource.indexOf('end $fn$;',assertionStart);
   expect(assertionStart).toBeGreaterThanOrEqual(0);expect(assertionEnd).toBeGreaterThan(assertionStart);
   const recoveryCheck="do $fn$ declare t uuid:=current_setting('psi.recovery_tenant_id')::uuid; begin "+recoverySource.slice(assertionStart,assertionEnd+'end $fn$;'.length);
   await db.query("select set_config('psi.recovery_tenant_id',$1,true)",[tenant]);
   await db.exec('savepoint lineage_snapshot');
   await db.exec(recoveryCheck);
   await db.exec('rollback to savepoint lineage_snapshot');await db.exec('release savepoint lineage_snapshot');
   await db.exec('savepoint lineage_tamper');
   await db.query("update psi_enterprise_private.safety_scenario_localization_events set previous_scenario_id=null,previous_localization_id=null,previous_revision=null where tenant_id=$1 and localization_id=$2 and action='approve'",[tenant,thirdLoc]);
   // Check direct RPC as well as recovery, retaining the same forged row for both assertions.
   await who(owner);await db.exec('savepoint lineage_rpc_tamper');
   await expect(sl('lineage',thirdLoc,null,null,null,null,null,site,thirdCanonical.rubricHash,thirdScenario)).rejects.toMatchObject({code:'40001'});
   await db.exec('rollback to savepoint lineage_rpc_tamper');await db.exec('release savepoint lineage_rpc_tamper');await db.exec('reset role');
   try{await expect(db.exec(recoveryCheck)).rejects.toThrow('Localization predecessor evidence mismatch');}
   finally{await db.exec('rollback to savepoint lineage_tamper');await db.exec('release savepoint lineage_tamper');}

  }finally{await db.exec('rollback');await db.exec('reset role');}
  await db.exec('reset role;begin');
  try{
   await db.query("update psi_enterprise_private.safety_scenario_language_qualifications set created_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 day' where tenant_id=$1 and id=$2",[tenant,langVi]);
   await who(reviewer);expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false});
   await db.exec('savepoint lang_expired');await expect(sl('approve',scLoc2,null,null,null,'equivalence_verified','SYNTH-LANGUAGE-REF')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint lang_expired;release savepoint lang_expired');
   await who(owner);expect(await sweepLoc()).toMatchObject({state:'held',heldCount:1});expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'language_not_current'}]);
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);
  await db.exec('reset role;begin');
  try{
   await who(owner);await qual('revoke',qHaz,null,null,null,null,'qualification_withdrawn');
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'safety_revoked'}]);
   await who(owner);expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false,assessmentEnabled:false});
   await db.exec('savepoint loc_hold');await expect(sl('submit',uuid(922),'vi',candidate2,scenarioLocalized)).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint loc_hold;release savepoint loc_hold');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await db.exec('reset role;begin');
  try{
   await who(reviewer);await translate('revoke',candidate2,source,null,null,'Withdraw translated education in synthetic rollback');
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'translation_withdrawn'}]);
   await who(reviewer);expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false});
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);await expect(db.query('select * from psi_enterprise_private.safety_scenario_localizations')).rejects.toMatchObject({code:'42501'});

  await db.exec('reset role;begin');
  try{
   await who(reviewer);await scenario('revoke',replacementId,'hazard-awareness',null,'Withdraw synthetic canonical version','SYNTH-REVOKE-REF');
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'canonical_withdrawn'}]);
   await who(owner);expect(await sl('read',scLoc)).toMatchObject({state:'approve',reviewEligible:false,holdReason:'canonical_withdrawn'});
  }finally{await db.exec('rollback');await db.exec('reset role');}
  // Explicit owner reconciliation persists a hold even if temporary account restrictions are removed.
  await db.exec('reset role;begin');
  try{
   await db.query("update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(owner);expect(await qual('hold-recheck')).toEqual({siteId:site,state:'held',heldCount:2});
   expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'canonical_held'}]);
   await db.exec('reset role');
   await db.query("update public.psi_enterprise_provisioners set active=true where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(owner);expect(await scenario('read',replacementId)).toMatchObject({state:'approve',reviewStatus:'recheck_required'});
   expect(await qual('hold-recheck')).toEqual({siteId:site,state:'held',heldCount:2});
   await who(reviewer);await db.exec('savepoint denied_sweep');await expect(qual('hold-recheck')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied_sweep;release savepoint denied_sweep');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);
  await db.exec('reset role;begin');
  try{
   await who(owner);await qual('revoke',qHaz,null,null,null,null,'qualification_withdrawn');
   expect(await scenario('read',replacementId)).toMatchObject({state:'approve',reviewStatus:'recheck_required',canReview:false});
   expect((await listScenarios()).rows.find((x:any)=>x.id===replacementId).review_status).toBe('recheck_required');
   expect(await qual('hold-recheck')).toEqual({siteId:site,state:'held',heldCount:1});
   expect(await qual('hold-recheck')).toEqual({siteId:site,state:'held',heldCount:1});
   await db.exec('reset role');
   const holds=(await db.query<any>("select scenario_id,qualification_id,reason_code from psi_enterprise_private.safety_scenario_recheck_holds where tenant_id=$1",[tenant])).rows;
   expect(holds).toEqual([{scenario_id:replacementId,qualification_id:qHaz,reason_code:'qualification_revoked'}]);
   await who(owner);await db.exec('savepoint denied_hold_read');await expect(db.query('select * from psi_enterprise_private.safety_scenario_recheck_holds')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied_hold_read;release savepoint denied_hold_read');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(reviewer);
  expect(await scenario('read')).toMatchObject({state:'revoke',assessmentEnabled:false,rubric:hazard});
  expect(await scenario('receipt-approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).toMatchObject({id:hazardId,action:'approve',state:'received',rubricHash:ha.rubricHash,receivedAt:expect.any(String)});
  expect(await scenario('receipt-approve',hazardId,'hazard-awareness',null,'Different synthetic review','SYNTH-EXPERT-REF')).toEqual({id:hazardId,action:'approve',state:'not_confirmed'});
  await who(owner);expect(await scenario('receipt-submit',hazardId,'hazard-awareness',hazard)).toMatchObject({id:hazardId,action:'submit',state:'received',rubricHash:ha.rubricHash});
  expect(await scenario('receipt-submit',hazardId,'hazard-awareness',{...hazard,zone:'변경된 구간'})).toEqual({id:hazardId,action:'submit',state:'not_confirmed'});
  expect(await scenario('receipt-approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).toEqual({id:hazardId,action:'approve',state:'not_confirmed'});
  await db.exec('reset role;begin');
  try{
   await db.query("update public.psi_tenant_education_releases set expires_at=clock_timestamp(),revoked=true where tenant_id=$1 and id=$2",[tenant,release]);
   await who(owner);expect(await scenario('receipt-submit',hazardId,'hazard-awareness',hazard)).toMatchObject({state:'received'});
   await who(reviewer);expect(await scenario('receipt-approve',hazardId,'hazard-awareness',null,'Independent synthetic review','SYNTH-EXPERT-REF')).toMatchObject({state:'received'});
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(owner);
  const delegate=async(auditId=uuid(893),action='approve',digest=ha.rubricHash,s=site,t=tenant)=>(await db.query<any>('select public.psi_enterprise_safety_scenario_receipt_check($1,$2,$3,$4,$5,$6,$7,$8,$9) j',[t,s,release,auditId,hazardId,'hazard-awareness',action,digest,'access_revoked'])).rows[0].j;
  const da=await delegate();expect(da).toMatchObject({auditId:uuid(893),scenarioId:hazardId,action:'approve',state:'received',verification:'metadata_only',receivedAt:expect.any(String),checkedAt:expect.any(String)});
  expect(Object.keys(da).sort()).toEqual(['action','auditId','checkedAt','receivedAt','scenarioId','state','verification']);
  expect(await delegate()).toEqual(da);
  await expect(delegate(uuid(893),'submit')).rejects.toMatchObject({code:'23505'});
  expect(await delegate(uuid(894),'approve','0'.repeat(64))).toMatchObject({state:'not_confirmed',receivedAt:null});
  await expect(delegate(uuid(895),'approve',ha.rubricHash,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(delegate(uuid(895),'approve',ha.rubricHash,siteOther,other)).rejects.toMatchObject({code:'42501'});
  await who(reviewer);await expect(delegate()).rejects.toMatchObject({code:'23505'});
  await db.exec('reset role;begin');
  try{
   await db.query("update public.psi_enterprise_provisioners set active=false where tenant_id=$1 and user_id=$2",[tenant,reviewer]);
   await who(owner);expect(await delegate(uuid(895))).toMatchObject({state:'received',verification:'metadata_only'});
   await who(reviewer);await db.exec('savepoint denied_audit');await expect(delegate(uuid(896))).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied_audit;release savepoint denied_audit');
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(owner);await expect(db.query('select * from psi_enterprise_private.safety_scenario_receipt_audits')).rejects.toMatchObject({code:'42501'});
  for(const denied of [field,hq,exec,user]){await who(denied);await expect(delegate(uuid(896))).rejects.toMatchObject({code:'42501'});}
  await who(user);await expect(scenario('read')).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select * from psi_enterprise_private.safety_scenario_sets')).rejects.toMatchObject({code:'42501'});
  const quiz=uuid(740),quiz2=uuid(741),quizReq=uuid(742);
  const qs=[{prompt:'합성 위험 상황에서 무엇을 먼저 해야 하는가?',choices:['작업중지 및 보고','그대로 작업'],correctIndex:0,sourceReference:'합성 교육 시험 문항'}];
  const quizAdmin=async(op:string,id=quiz,questions:any=null,reason:string|null=null,s=site,h=source)=>(await db.query<any>('select public.psi_enterprise_quiz_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[tenant,s,release,op,id,h,questions===null?null:JSON.stringify(questions),reason])).rows[0].j;
  const quizWorker=async(id:string|null=null,request:string|null=null,answers:any=null,lang='ko',localization:string|null=null)=>(await db.query<any>('select public.psi_enterprise_quiz_worker($1,$2,$3,$4,$5,$6,$7) j',[release,worker,lang,id,request,answers===null?null:JSON.stringify(answers),localization])).rows[0].j;
  await who(user);expect(await quizWorker()).toEqual({state:'unavailable'});
  await who(field);await expect(quizAdmin('submit',quiz,qs)).rejects.toMatchObject({code:'42501'});
  await who(owner);await expect(quizAdmin('submit',quiz,qs,null,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(quizAdmin('submit',quiz,qs,null,site,'0'.repeat(64))).rejects.toMatchObject({code:'40001'});
  await expect(quizAdmin('submit',quiz,[{...qs[0],correctIndex:2}])).rejects.toMatchObject({code:'22023'});
  await expect(quizAdmin('submit',quiz,[{...qs[0],choices:['같음','같음']}])).rejects.toMatchObject({code:'22023'});
  expect(await quizAdmin('submit',quiz,qs)).toEqual({state:'submitted',id:quiz});
  const quizList=async(s=site)=>(await db.query<any>('select public.psi_enterprise_quiz_admin($1,$2,$3,$4,$5,$6) j',[tenant,s,release,'list',null,null])).rows[0].j;
  expect(await quizList()).toMatchObject({releaseId:release,sourceHash:source,sourceTextKo:'합성 교육',rows:[{id:quiz,state:'pending',own_submission:true,question_count:1}]});
  await expect(quizList(siteB)).rejects.toMatchObject({code:'42501'});
  await who(user);await expect(quizList()).rejects.toMatchObject({code:'42501'});await who(owner);
  expect(await quizAdmin('submit',quiz,qs)).toEqual({state:'submitted',id:quiz});
  await expect(quizAdmin('submit',quiz,[{...qs[0],correctIndex:1}])).rejects.toMatchObject({code:'23505'});
  await expect(quizAdmin('approve',quiz,null,'Independent review notes')).rejects.toMatchObject({code:'42501'});
  await who(user);expect(await quizWorker()).toEqual({state:'unavailable'});
  await expect(quizAdmin('read')).rejects.toMatchObject({code:'42501'});
  await who(reviewer);expect(await quizAdmin('read')).toMatchObject({state:'pending',ownSubmission:false,questions:qs});
  expect(await quizAdmin('approve',quiz,null,'Independent review notes')).toEqual({state:'approve',id:quiz});
  await who(user);const openQuiz=await quizWorker();expect(openQuiz).toMatchObject({state:'open',quizId:quiz,language:'ko',questions:[{prompt:qs[0].prompt,choices:qs[0].choices}]});
  expect(JSON.stringify(openQuiz)).not.toContain('correctIndex');expect(JSON.stringify(openQuiz)).not.toContain('sourceReference');
  expect(await quizWorker(null,null,null,'vi')).toEqual({state:'unavailable'});
  await expect(quizWorker(null,null,null,'xx')).rejects.toMatchObject({code:'42501'});
  await expect(quizWorker(quiz,quizReq,[])).rejects.toMatchObject({code:'22023'});
  await expect(quizWorker(quiz2,quizReq,[0])).rejects.toMatchObject({code:'40001'});
  await expect(quizWorker(quiz,quizReq,['0'])).rejects.toMatchObject({code:'22023'});
  const quizAck=await quizWorker(quiz,quizReq,[0]);expect(quizAck).toMatchObject({state:'received',quizId:quiz,requestId:quizReq});
  expect(await quizWorker(quiz,quizReq,[0])).toEqual(quizAck);
  expect(await quizWorker()).toEqual(quizAck);
  await expect(quizWorker(quiz,quizReq,[1])).rejects.toMatchObject({code:'23505'});
  await expect(db.query('select * from psi_enterprise_private.education_quiz_responses')).rejects.toMatchObject({code:'42501'});
  await who(exec);await expect(quizWorker()).rejects.toMatchObject({code:'42501'});
  await who(owner);await quizAdmin('submit',quiz2,qs);
  await who(reviewer);await expect(quizAdmin('approve',quiz2,null,'Independent review notes')).rejects.toMatchObject({code:'40001'});
  await quizAdmin('revoke',quiz,null,'Withdraw prior quiz approval');
  await who(user);expect(await quizWorker()).toEqual({state:'unavailable'});
  expect(await quizWorker(quiz,quizReq,[0])).toEqual(quizAck);
  await expect(quizWorker(quiz,quizReq,[1])).rejects.toMatchObject({code:'23505'});
  await expect(quizWorker(quiz,uuid(746),[0])).rejects.toMatchObject({code:'40001'});
  await who(reviewer);await quizAdmin('approve',quiz2,null,'Independent review notes');
  const localization=uuid(743),loc2=uuid(744),reqLoc=uuid(745);
  const locQuestions=[{prompt:'Cần làm gì trước tiên?',choices:['Dừng việc và báo cáo','Tiếp tục làm việc']}];
  const locAdmin=async(op:string,id=localization,lang:string|null=null,tr:string|null=null,questions:any=null,reason:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_quiz_localization_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) j',[tenant,s,release,quiz2,source,op,id,lang,tr,questions===null?null:JSON.stringify(questions),reason])).rows[0].j;
  await who(user);expect(await quizWorker(null,null,null,'vi')).toEqual({state:'unavailable'});
  await who(field);await expect(locAdmin('submit',localization,'vi',candidate2,locQuestions)).rejects.toMatchObject({code:'42501'});
  await who(owner);await expect(locAdmin('submit',localization,'vi',candidate,locQuestions)).rejects.toMatchObject({code:'40001'});
  await expect(locAdmin('submit',localization,'vi',candidate2,locQuestions,null,siteB)).rejects.toMatchObject({code:'42501'});
  await expect(locAdmin('submit',localization,'vi',candidate2,[{...locQuestions[0],correctIndex:1}])).rejects.toMatchObject({code:'22023'});
  await expect(locAdmin('submit',localization,'vi',candidate2,[{...locQuestions[0],choices:['a','b','c']}])).rejects.toMatchObject({code:'22023'});
  expect(await locAdmin('submit',localization,'vi',candidate2,locQuestions)).toEqual({state:'submitted',id:localization});
  const locList=async(s=site)=>(await db.query<any>('select public.psi_enterprise_quiz_localization_admin($1,$2,$3,$4,$5,$6,$7) j',[tenant,s,release,quiz2,source,'list',null])).rows[0].j;
  expect(await locList()).toMatchObject({quizId:quiz2,sourceHash:source,rows:[{id:localization,language:'vi',translation_id:candidate2,state:'pending',own_submission:true}]});
  await expect(locList(siteB)).rejects.toMatchObject({code:'42501'});
  await who(user);await expect(locList()).rejects.toMatchObject({code:'42501'});await who(owner);
  await expect(locAdmin('approve',localization,null,null,null,'Independent review notes')).rejects.toMatchObject({code:'42501'});
  await who(user);expect(await quizWorker(null,null,null,'vi')).toEqual({state:'unavailable'});
  await who(reviewer);expect(await locAdmin('read')).toMatchObject({state:'pending',questions:locQuestions,canonicalQuestions:qs,ownSubmission:false});
  expect(await locAdmin('approve',localization,null,null,null,'Reviewed meaning and choice ordering')).toEqual({state:'approve',id:localization});
  await who(user);const localized=await quizWorker(null,null,null,'vi');expect(localized).toMatchObject({state:'open',quizId:quiz2,language:'vi',localizationId:localization,questions:locQuestions});expect(JSON.stringify(localized)).not.toContain('correctIndex');
  await expect(quizWorker(quiz2,reqLoc,[0],'vi')).rejects.toMatchObject({code:'40001'});
  await expect(quizWorker(quiz2,reqLoc,[0],'vi',loc2)).rejects.toMatchObject({code:'40001'});
  const locAck=await quizWorker(quiz2,reqLoc,[0],'vi',localization);expect(locAck).toMatchObject({state:'received',language:'vi',localizationId:localization});
  expect(await quizWorker(quiz2,reqLoc,[0],'vi',localization)).toEqual(locAck);
  expect(await quizWorker()).toEqual(locAck);
  await expect(quizWorker(quiz2,reqLoc,[0],'ko')).rejects.toMatchObject({code:'23505'});
  await expect(db.query('select * from psi_enterprise_private.education_quiz_localizations')).rejects.toMatchObject({code:'42501'});

  // Closed-cohort metric: permission and open period gate, then synthetic immutable cohort in rollback-only transaction.
  const metric=async(s=site,t=tenant)=>(await db.query<any>('select public.psi_enterprise_quiz_comprehension_summary($1,$2,$3) j',[t,s,release])).rows[0].j;
  const reviewOverview=async(audience='executive')=>(await db.query<any>('select public.psi_enterprise_quiz_review_overview($1) j',[audience])).rows[0].j;
  const statusRow=(state:string)=>({tenant_id:tenant,site_id:site,tenant_name:expect.any(String),site_name:expect.any(String),review_state:state});
  await who(exec);expect(await reviewOverview()).toMatchObject({audience:'executive',definitionVersion:'quiz-review-v1-pilot',rows:[statusRow('no_candidate')]});
  expect((await reviewOverview('hq')).rows).toEqual([]);
  await expect(reviewOverview('field')).rejects.toMatchObject({code:'42501'});
  await who(hq);expect((await reviewOverview('hq')).rows).toEqual([statusRow('no_candidate')]);expect((await reviewOverview()).rows).toEqual([]);
  for(const denied of [field,fieldB,owner,user]){await who(denied);expect((await reviewOverview()).rows).toEqual([]);}
  await who(owner);expect(await metric()).toMatchObject({state:'open',definitionVersion:'comprehension-v1-pilot'});
  await expect(metric(siteB)).rejects.toMatchObject({code:'42501'});await expect(metric(siteOther,other)).rejects.toMatchObject({code:'42501'});
  for(const denied of [field,hq,exec,user]){await who(denied);await expect(metric()).rejects.toMatchObject({code:'42501'});}
  await db.exec('reset role;begin');
  try{
   await db.query("update public.psi_tenant_education_releases set expires_at=clock_timestamp() where tenant_id=$1 and id=$2",[tenant,release]);
   await who(owner);const small=await metric();expect(small.state).toBe('suppressed');expect(small.correctCount).toBeUndefined();expect(small.targetCount).toBeUndefined();
   await db.exec('reset role');
   const cohort=[worker];
   for(let i=0;i<9;i++){
    const uid=uuid(800+i),wid=uuid(820+i);cohort.push(wid);
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[uid,'metric-'+i+'@example.test']);
    await db.query("insert into public.psi_tenant_workers(tenant_id,id,name,worker_code,trade) values($1,$2,'Synthetic metric worker',$3,'Test')",[tenant,wid,'MET-'+i]);
    await db.query("insert into public.psi_tenant_worker_accounts(tenant_id,worker_id,user_id,email,updated_by) values($1,$2,$3,$4,$5)",[tenant,wid,uid,'metric-'+i+'@example.test',owner]);
    await db.query("insert into psi_enterprise_private.participation_targets(tenant_id,site_id,release_id,worker_id,user_id,account_revision) values($1,$2,$3,$4,$5,1)",[tenant,site,release,wid,uid]);
    await db.query("insert into psi_enterprise_private.education_quiz_responses(tenant_id,release_id,quiz_id,worker_id,actor_id,request_id,answers,correct_count,question_count,language) values($1,$2,$3,$4,$5,$6,$7,$8,1,'ko')",[tenant,release,quiz2,wid,uid,uuid(840+i),JSON.stringify([i<4?0:1]),i<4?1:0]);
   }
   await db.query("update public.psi_tenant_training_drafts set worker_ids=$3 where tenant_id=$1 and id=$2",[tenant,draft,cohort]);
   await db.query("update public.psi_tenant_education_releases set worker_ids=$3,expires_at=clock_timestamp(),draft_revision=(select revision from public.psi_tenant_training_drafts where tenant_id=$1 and id=$4) where tenant_id=$1 and id=$2",[tenant,release,cohort,draft]);
   await who(owner);const available=await metric();expect(available).toMatchObject({state:'available',targetCount:10,responseCount:10,missingCount:0,correctCount:5,questionCount:10,comprehensionPercent:50,coveragePercent:100,quizId:quiz2,sourceHash:source});
   expect(JSON.stringify(available)).not.toContain(worker);expect(available.answers).toBeUndefined();
   // Overlap with even a revoked, other-site bound release suppresses all numeric output.
   await db.exec('reset role;savepoint overlapping_cohort');
   const duplicateRelease=uuid(880);
   await db.query("insert into public.psi_tenant_education_releases(tenant_id,id,request_id,draft_id,draft_revision,title,site_name,source_text_ko,worker_ids,duration_hours,expires_at,revoked,created_by) select tenant_id,$3,$4,draft_id,draft_revision,title,'Site B',source_text_ko,array[$5::uuid],duration_hours,expires_at,true,created_by from public.psi_tenant_education_releases where tenant_id=$1 and id=$2",[tenant,release,duplicateRelease,uuid(881),worker]);
   await db.query("insert into psi_enterprise_private.participation_releases(tenant_id,site_id,release_id,bound_by) values($1,$2,$3,$4)",[tenant,siteB,duplicateRelease,owner]);
   await db.query("insert into psi_enterprise_private.participation_targets(tenant_id,site_id,release_id,worker_id,user_id,account_revision) values($1,$2,$3,$4,$5,1)",[tenant,siteB,duplicateRelease,worker,user]);
   await who(owner);const overlap=await metric();expect(overlap.state).toBe('suppressed');expect(overlap.targetCount).toBeUndefined();expect(overlap.correctCount).toBeUndefined();expect(JSON.stringify(overlap)).not.toContain(duplicateRelease);
   await db.exec('reset role;rollback to savepoint overlapping_cohort;release savepoint overlapping_cohort');
   await who(owner);expect(await metric()).toMatchObject({state:'available',comprehensionPercent:50});
   await who(exec);const overview=await reviewOverview();expect(overview.rows).toEqual([statusRow('review_candidate')]);expect(Object.keys(overview.rows[0]).sort()).toEqual(['review_state','site_id','site_name','tenant_id','tenant_name']);expect(JSON.stringify(overview)).not.toContain(release);expect(JSON.stringify(overview)).not.toContain(worker);
   await who(hq);expect((await reviewOverview('hq')).rows).toEqual([statusRow('review_candidate')]);
   await db.exec('reset role');
   // Exercise actual creator dual-approval controls inside a rollback-only savepoint.
   await db.exec('savepoint metric_controls');
   const operator=async(u:string,s:string)=>{await who(u);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:u,session_id:s,aal:'aal2',amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)}]})]);};
   const applyControl=async(id:string,action:string,kind:'system'|'tenant')=>{
    const command=async(op:string)=>(await db.query<any>('select public.psi_creator_control($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) j',[op,id,op==='request'?kind:null,op==='request'&&kind==='tenant'?tenant:null,op==='request'?action:null,op==='request'?'INC-METRIC':null,op==='request'?'Synthetic metric control test':null,op==='request'&&kind==='tenant'?'site':null,op==='request'&&kind==='tenant'?site:null,null])).rows[0].j;
    await operator(uuid(401),uuid(403));await command('request');
    await operator(uuid(402),uuid(404));await command('approve');
    await operator(uuid(401),uuid(403));await command('execute');
   };
   const expectPaused=async(fn:()=>Promise<any>)=>{await db.exec('savepoint rejected_metric');await expect(fn()).rejects.toMatchObject({code:'55000'});await db.exec('rollback to savepoint rejected_metric;release savepoint rejected_metric');};
   await applyControl(uuid(882),'account_suspend','tenant');
   await who(exec);expect((await reviewOverview()).rows).toEqual([]);
   await who(owner);await expectPaused(()=>metric());
   await db.exec('reset role;rollback to savepoint metric_controls');
   await applyControl(uuid(883),'feature_pause','system');
   await who(exec);await expectPaused(()=>reviewOverview());
   await who(owner);await expectPaused(()=>metric());
   await db.exec('reset role;rollback to savepoint metric_controls;release savepoint metric_controls');
   await who(owner);expect(await metric()).toMatchObject({state:'available',comprehensionPercent:50});
   await db.exec('reset role');
   await db.query("update psi_enterprise_private.education_quiz_responses set correct_count=0 where tenant_id=$1 and release_id=$2 and request_id=$3",[tenant,release,reqLoc]);
   await who(owner);expect(await metric()).toMatchObject({state:'evidence_invalid'});
   await who(exec);expect((await reviewOverview()).rows).toEqual([statusRow('review_candidate')]); // no response evidence used

   await db.exec('reset role');
   await db.query("update psi_enterprise_private.education_quiz_responses set correct_count=1 where tenant_id=$1 and release_id=$2 and request_id=$3",[tenant,release,reqLoc]);
   // Withdrawal after close invalidates comprehension without changing the response or revealing a subset.
   await who(reviewer);await translate('revoke',candidate2,source,null,null,'Withdraw translated material in synthetic rollback');
   await who(owner);const withdrawnMetric=await metric();expect(withdrawnMetric.state).toBe('evidence_invalid');expect(withdrawnMetric.correctCount).toBeUndefined();
   await who(exec);expect((await reviewOverview()).rows).toEqual([statusRow('review_candidate')]);
   await db.exec('reset role');
   await db.query("update public.psi_tenant_education_releases set revoked=true where tenant_id=$1 and id=$2",[tenant,release]);
   await who(owner);expect(await metric()).toMatchObject({state:'revoked'});
   await who(exec);expect((await reviewOverview()).rows).toEqual([statusRow('no_candidate')]);
  }finally{await db.exec('rollback');await db.exec('reset role');}
  await who(owner);await locAdmin('submit',loc2,'vi',candidate2,locQuestions);
  await who(reviewer);await expect(locAdmin('approve',loc2,null,null,null,'Reviewed meaning and choice ordering')).rejects.toMatchObject({code:'40001'});
  await translate('revoke',candidate2,source,null,null,'Withdraw translated material');
  await who(user);expect(await quizWorker(null,null,null,'vi')).toEqual({state:'unavailable'});
  expect(await quizWorker(quiz2,reqLoc,[0],'vi',localization)).toEqual(locAck);
  await expect(quizWorker(quiz2,reqLoc,[1],'vi',localization)).rejects.toMatchObject({code:'23505'});
  await expect(quizWorker(quiz2,uuid(747),[0],'vi',localization)).rejects.toMatchObject({code:'40001'});
  await who(exec);await expect(quizWorker(quiz2,reqLoc,[0],'vi',localization)).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role');
  expect((await db.query('select correct_count,question_count,language from psi_enterprise_private.education_quiz_responses order by language')).rows).toEqual([{correct_count:1,question_count:1,language:'ko'},{correct_count:1,question_count:1,language:'vi'}]);
  // Apply the evidence upgrade after exercising the previous text-only version.
  await db.exec('reset role');
  await db.exec(await readFile('supabase/proposals/psi_enterprise_risk_evidence_pilot.sql','utf8'));
  const after='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
  const afterHash=createHash('sha256').update(Buffer.from(after,'base64')).digest('hex');
  const ev=async(op:string,expected:number,request:string,b:string|null=null,a:string|null=null,bh:string|null=null,ah:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_risk_evidence_write($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) j',[tenant,s,release,response,request,expected,op,'Synthetic actual risk evidence',b?'image/png':null,b,a?'image/png':null,a,bh,ah])).rows[0].j;
  const evRead=async(revision:number|null=null,phase:string|null=null,s=site)=>(await db.query<any>('select public.psi_enterprise_risk_evidence_read($1,$2,$3,$4,$5,$6) j',[tenant,s,release,response,revision,phase])).rows[0].j;
  await who(field);await expect(action('report',5,uuid(730))).rejects.toMatchObject({code:'42501'});
  await expect(ev('report',5,uuid(730),photo,null)).rejects.toMatchObject({code:'22023'});
  await expect(ev('report',5,uuid(730),photo,photo)).rejects.toMatchObject({code:'22023'});
  await expect(ev('report',5,uuid(730),photo,Buffer.from('invalid png').toString('base64'))).rejects.toMatchObject({code:'22023'});
  expect((await riskRead(site,response)).history.at(-1).revision).toBe(5);
  const evidenceAck=await ev('report',5,uuid(730),photo,after);
  expect(evidenceAck).toMatchObject({revision:6,state:'reported',beforeHash:hash,afterHash});
  expect(await ev('report',5,uuid(730),photo,after)).toEqual(evidenceAck);
  await expect(ev('report',5,uuid(730),after,photo)).rejects.toMatchObject({code:'23505'});
  expect((await evRead()).rows).toHaveLength(2);
  await expect(db.query('select * from psi_enterprise_private.participation_action_originals')).rejects.toMatchObject({code:'42501'});
  await who(fieldB);await expect(evRead(6,'before',siteB)).rejects.toMatchObject({code:'42501'});
  await who(exec);await expect(evRead()).rejects.toMatchObject({code:'42501'});
  await who(hq);expect(await evRead(6,'before')).toMatchObject({revision:6,phase:'before',base64:photo,sha256:hash});
  expect(await evRead(6,'after')).toMatchObject({base64:after,sha256:afterHash});
  await expect(ev('confirm',6,uuid(731))).rejects.toMatchObject({code:'40001'});
  await expect(ev('confirm',6,uuid(731),null,null,afterHash,hash)).rejects.toMatchObject({code:'40001'});
  expect(await ev('confirm',6,uuid(731),null,null,hash,afterHash)).toMatchObject({revision:7,state:'confirmed',beforeHash:hash,afterHash});
  expect((await riskRead(site,response)).history.at(-1).action).toBe('confirm');
  await who(owner);await db.query('select public.psi_suspend_worker_account($1,$2,1)',[tenant,worker]);await who(user);await expect(read()).rejects.toMatchObject({code:'42501'});
  await who(field);expect((await summary()).rows[0].received_count).toBe(1);
  // Account is suspended, but designated provisioner can check an exact receipt without revealing answers or identity.
  const receiptCheck=async(audit=uuid(748),request=reqLoc,purpose='access_revoked',s=site,t=tenant)=>(await db.query<any>('select public.psi_enterprise_quiz_receipt_check($1,$2,$3,$4,$5,$6) j',[t,s,release,audit,request,purpose])).rows[0].j;
  for(const denied of [field,hq,exec,user]){await who(denied);await expect(receiptCheck()).rejects.toMatchObject({code:'42501'});}
  await who(owner);await expect(receiptCheck(uuid(748),reqLoc,'access_revoked',siteB)).rejects.toMatchObject({code:'42501'});
  await expect(receiptCheck(uuid(748),reqLoc,'access_revoked',siteOther,other)).rejects.toMatchObject({code:'42501'});
  const recoveryAck=await receiptCheck();expect(recoveryAck).toEqual({auditId:uuid(748),requestId:reqLoc,state:'received',receivedAt:locAck.receivedAt,checkedAt:expect.any(String)});
  expect(await receiptCheck()).toEqual(recoveryAck);
  await expect(receiptCheck(uuid(748),quizReq)).rejects.toMatchObject({code:'23505'});
  const missing=await receiptCheck(uuid(749),uuid(750),'ack_lost');expect(missing).toMatchObject({state:'not_found',receivedAt:null});
  await expect(db.query('select * from psi_enterprise_private.education_quiz_receipt_audits')).rejects.toMatchObject({code:'42501'});
  await who(reviewer);await expect(receiptCheck()).rejects.toMatchObject({code:'23505'});
  await db.exec('reset role');
  expect((await db.query('select * from psi_enterprise_private.education_quiz_receipt_audits')).rows).toHaveLength(2);
  expect((await db.query('select * from psi_enterprise_private.education_quiz_responses')).rows).toHaveLength(2);
  const sourceSql=await readFile('scripts/export-psi-safety-recovery-inventory.sql','utf8');
  const inventorySql=sourceSql.replace(":'tenant_id'",()=>"'"+tenant+"'").replace(' \\gset',';');
  const snapshot=async()=>{const result=await db.exec(inventorySql);return result.find(x=>x.rows[0]?.jsonb_build_object)?.rows[0].jsonb_build_object as any;};
  const inv=await snapshot();
  expect(inv.tenantId).toBe(tenant);expect(inv.version).toBe(19);expect(inv.tables).toHaveLength(39);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_worker_language_receipts').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_worker_links').count).toBe(1);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_deployment_recheck_holds').count).toBe(1);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_deployment_candidates').count).toBe(1);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_deployment_events').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_language_qualifications').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_language_events').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_localization_receipt_audits').count).toBe(3);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_localization_recheck_holds').count).toBe(1);
  expect(await locHolds()).toEqual([{localization_id:scLoc,reason_code:'translation_withdrawn'}]);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_localizations').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_localization_events').count).toBe(1);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_qualification_audits').count).toBe(6);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_recheck_holds').count).toBe(0);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_reviewer_qualifications').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_reviewer_events').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_receipt_audits').count).toBe(7);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_sets').count).toBe(3);
  expect(inv.tables.find((v:any)=>v.name==='safety_scenario_events').count).toBe(4);
  expect(inv.tables.find((v:any)=>v.name==='education_quiz_receipt_audits').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='education_quiz_responses').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='education_quiz_localizations').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='participation_action_originals').count).toBe(2);
  expect(inv.tables.find((v:any)=>v.name==='education_translation_candidates').count).toBe(2);
  expect((await snapshot()).tables).toEqual(inv.tables);
  // Receipt evidence and deletion detection: integrity assertion vs. independent source digest comparison.
  await db.query("update psi_enterprise_private.safety_scenario_worker_language_receipts set account_revision=account_revision+1 where request_id=$1",[uuid(971)]);
  try{await expect(snapshot()).rejects.toThrow('Worker language receipt evidence mismatch');}finally{await db.exec('rollback');}
  await db.query("update psi_enterprise_private.safety_scenario_worker_language_receipts set account_revision=account_revision-1 where request_id=$1",[uuid(971)]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  const originalReceipt=(await db.query<any>('select recorded_at::text as recorded_at from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=$1',[uuid(971)])).rows[0];
  await db.query("update psi_enterprise_private.safety_scenario_worker_language_receipts set recorded_at=(select expires_at from psi_enterprise_private.safety_scenario_worker_links where id=$2) where request_id=$1",[uuid(971),linkId]);
  try{await expect(snapshot()).rejects.toThrow('Worker language receipt evidence mismatch');}finally{await db.exec('rollback');}
  // Restore the exact timestamp through text round-trip (microseconds, not JS Date).
  await db.query("update psi_enterprise_private.safety_scenario_worker_language_receipts set recorded_at=$2 where request_id=$1",[uuid(971),originalReceipt.recorded_at]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  // The actual later translation withdrawal preserves prior receipts. A backdated withdrawal
  // after material approval but before selection must fail the V19 receipt-specific gate.
  const originalWithdrawal=(await db.query<{at:string}>("select occurred_at::text at from psi_enterprise_private.education_translation_events where tenant_id=$1 and release_id=$2 and candidate_id=$3 and action='revoke'",[tenant,release,candidate2])).rows[0];
  expect(originalWithdrawal).toBeDefined();
  await db.query("update psi_enterprise_private.education_translation_events set occurred_at=(select recorded_at-interval '1 microsecond' from psi_enterprise_private.safety_scenario_worker_language_receipts where request_id=$4) where tenant_id=$1 and release_id=$2 and candidate_id=$3 and action='revoke'",[tenant,release,candidate2,uuid(971)]);
  try{await expect(snapshot()).rejects.toThrow('Worker language receipt evidence mismatch');}finally{await db.exec('rollback');}
  await db.query("update psi_enterprise_private.education_translation_events set occurred_at=$4 where tenant_id=$1 and release_id=$2 and candidate_id=$3 and action='revoke'",[tenant,release,candidate2,originalWithdrawal.at]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  const removed=(await db.query<{row_json:string}>('delete from psi_enterprise_private.safety_scenario_worker_language_receipts r where request_id=$1 returning to_jsonb(r)::text row_json',[uuid(972)])).rows[0];
  const missingLanguageReceipt=await snapshot();
  expect(missingLanguageReceipt.tables.find((v:any)=>v.name==='safety_scenario_worker_language_receipts').count).toBe(1);
  expect(missingLanguageReceipt.tables.find((v:any)=>v.name==='safety_scenario_worker_language_receipts').digest).not.toBe(inv.tables.find((v:any)=>v.name==='safety_scenario_worker_language_receipts').digest);
  await db.query('insert into psi_enterprise_private.safety_scenario_worker_language_receipts select (jsonb_populate_record(null::psi_enterprise_private.safety_scenario_worker_language_receipts,$1::jsonb)).*',[removed.row_json]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  // A link's original target or snapshot pin cannot be forged and still pass recovery.
  await db.query("update psi_enterprise_private.safety_scenario_worker_links set snapshot_hash=repeat('0',64) where id=$1",[linkId]);
  try{await expect(snapshot()).rejects.toThrow('Worker preview link evidence mismatch');}finally{await db.exec('rollback');}
  await db.query("update psi_enterprise_private.safety_scenario_worker_links set snapshot_hash=$2 where id=$1",[linkId,deploymentAck.snapshotHash]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  // A hold reason forged to point to nonexistent material withdrawal must fail recovery.
  await db.query("update psi_enterprise_private.safety_scenario_deployment_recheck_holds set reason_code='canonical_withdrawn',evidence_id=$3 where tenant_id=$1 and candidate_id=$2",[tenant,deploymentId,replacementId]);
  try{await expect(snapshot()).rejects.toThrow('Deployment hold evidence mismatch');}finally{await db.exec('rollback');}
  await db.query("update psi_enterprise_private.safety_scenario_deployment_recheck_holds set reason_code='snapshot_recheck_failed',evidence_id=null where tenant_id=$1 and candidate_id=$2",[tenant,deploymentId]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  // A forged approval actor must fail historical evidence checks even with intact snapshot hashes.
  await db.query("update psi_enterprise_private.safety_scenario_deployment_events set actor_id=$3 where tenant_id=$1 and candidate_id=$2 and action='approve'",[tenant,deploymentId,owner]);
  try{await expect(snapshot()).rejects.toThrow('Deployment decision evidence mismatch');}finally{await db.exec('rollback');}
  await db.query("update psi_enterprise_private.safety_scenario_deployment_events set actor_id=$3 where tenant_id=$1 and candidate_id=$2 and action='approve'",[tenant,deploymentId,reviewer]);
  expect((await snapshot()).tables).toEqual(inv.tables);
  // A changed record in a restored test snapshot must change the supplemental digest.
  await db.query("update psi_enterprise_private.participation_action_events set note='Synthetic changed restore note' where tenant_id=$1 and release_id=$2 and revision=7",[tenant,release]);
  const changed=await snapshot();
  expect(changed.tables.find((v:any)=>v.name==='participation_action_events').digest).not.toBe(inv.tables.find((v:any)=>v.name==='participation_action_events').digest);
  // A fabricated explicit hold reason without its historical revocation must fail recovery.
  await db.query("update psi_enterprise_private.safety_scenario_localization_recheck_holds set reason_code='language_revoked' where tenant_id=$1 and localization_id=$2",[tenant,scLoc]);
  try{await expect(snapshot()).rejects.toThrow('Localization recheck hold evidence mismatch');}finally{await db.exec('rollback');}
  await db.query("update psi_enterprise_private.safety_scenario_localization_recheck_holds set reason_code='translation_withdrawn' where tenant_id=$1 and localization_id=$2",[tenant,scLoc]);
  expect((await snapshot()).tables.find((v:any)=>v.name==='safety_scenario_localization_recheck_holds')).toEqual(inv.tables.find((v:any)=>v.name==='safety_scenario_localization_recheck_holds'));
  // A forged historical receipt timestamp must not pass recovery evidence validation.
  await db.query("update psi_enterprise_private.safety_scenario_localization_receipt_audits set received_at=received_at-interval '1 second' where tenant_id=$1 and id=$2",[tenant,uuid(930)]);
  try{await expect(snapshot()).rejects.toThrow('Localization receipt audit evidence mismatch');}finally{await db.exec('rollback');}


 },nativeMode?120000:30000); // Only this long integrated SQL fixture; preserve all SQL timeouts.

});

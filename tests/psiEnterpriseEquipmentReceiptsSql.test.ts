import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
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
 db=new PGlite();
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

});

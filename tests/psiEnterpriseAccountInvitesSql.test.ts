import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
const uuid=(n:number)=>'e9200000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,other,site,otherSite,owner,admin,invitee,wrong,unverified]=Array.from({length:9},(_,i)=>uuid(i+1));
let db:PGlite;
const who=async(user:string)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);};
const adminCall=async(action:string,s:string|null=null,email:string|null=null,role:string|null=null,hash:string|null=null,reason:string|null=null,invite:string|null=null,t=tenant)=>
 (await db.query<{j:any}>('select public.psi_enterprise_invite_admin($1,$2,$3,$4,$5,$6,$7,$8) j',[t,action,s,email,role,hash,reason,invite])).rows[0].j;
const accept=async(hash:string)=>(await db.query<{j:any}>('select public.psi_enterprise_invite_accept($1) j',[hash])).rows[0].j;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;");
 for(const p of ['migrations/20260929000000_tenant_identity_foundation.sql','releases/role_handoff_site_identity.sql','releases/role_handoff.sql','proposals/psi_enterprise_site_admin_pilot.sql','proposals/psi_enterprise_account_invites_pilot.sql','proposals/psi_enterprise_invite_delivery_pilot.sql'])await db.exec(await readFile('supabase/'+p,'utf8'));
 for(const [i,email,verified] of [[owner,'owner@example.test',true],[admin,'admin@example.test',true],[invitee,'field@example.test',true],[wrong,'wrong@example.test',true],[unverified,'pending@example.test',false]] as const)
  await db.query('insert into auth.users values($1,$2,case when $3::boolean then now() else null end)',[i,email,verified]);
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic A'),($2,'Synthetic B')",[tenant,other]);
 await db.query("insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$2,'owner'),($1,$3,'admin')",[tenant,owner,admin]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'Site A'),($3,$4,'Site B')",[tenant,site,other,otherSite]);
 await db.query("insert into public.psi_enterprise_provisioners values($1,$2,true),($1,$3,true)",[tenant,owner,admin]);
},30000);
afterAll(async()=>{if(db)await db.close()});
describe('staged account invite boundary',()=>{
 it('binds invitations to verified identity, prevents replay, and never grants access',async()=>{
  await who(admin);
  await expect(adminCall('issue',site,'field@example.test','hq','a'.repeat(64),'test')).rejects.toMatchObject({code:'42501'});
  await expect(adminCall('issue',otherSite,'field@example.test','field','a'.repeat(64),'test')).rejects.toMatchObject({code:'42501'});
  await expect(adminCall('list',null,null,null,null,null,null,other)).rejects.toMatchObject({code:'42501'});
  const issued=await adminCall('issue',site,'field@example.test','field','a'.repeat(64),'Approved test');
  await expect(adminCall('issue',site,'field@example.test','field','b'.repeat(64),'duplicate')).rejects.toMatchObject({code:'23505'});
  const pending=await adminCall('issue',site,'pending@example.test','field','b'.repeat(64),'Approved test');
  await who(wrong);
  await expect(accept('a'.repeat(64))).rejects.toMatchObject({code:'42501'});
  await expect(adminCall('list')).rejects.toMatchObject({code:'42501'});
  await who(unverified);
  await expect(accept('b'.repeat(64))).rejects.toMatchObject({code:'42501'});
  await who(invitee);
  expect(await accept('a'.repeat(64))).toEqual({state:'verified_pending_scope'});
  await expect(accept('a'.repeat(64))).rejects.toMatchObject({code:'42501'});
  expect((await db.query('select * from public.psi_tenant_memberships')).rows).toEqual([]);
  expect((await db.query('select * from public.psi_tenant_sites')).rows).toEqual([]);
  await expect(db.query('select token_hash from psi_enterprise_private.account_invites')).rejects.toMatchObject({code:'42501'});
  await who(admin);
  const list=await adminCall('list');
  expect(list.invites.find((i:any)=>i.id===issued.id).accepted_at).toBeTruthy();
  expect(JSON.stringify(list)).not.toContain('token_hash');
  await adminCall('revoke',null,null,null,null,null,pending.id);
  await db.exec('reset role');
  await db.query("update auth.users set email_confirmed_at=now() where id=$1",[unverified]);
  await who(unverified);
  await expect(accept('b'.repeat(64))).rejects.toMatchObject({code:'42501'});
 });
 it('claims only new identities under the original issuer and never grants enterprise access',async()=>{
  await who(owner);
  const first=await adminCall('issue',site,'new-user@example.test','field','c'.repeat(64),'New synthetic account');
  const existing=await adminCall('issue',site,'wrong@example.test','field','d'.repeat(64),'Existing synthetic identity');
  const attempt=uuid(800);
  const claim=async(i:string,actor=owner,t=tenant)=>(await db.query<{j:any}>('select public.psi_enterprise_invite_delivery_claim($1,$2,$3,$4) j',[t,i,actor,attempt])).rows[0].j;
  const finish=async(state:string)=>(await db.query<{j:any}>('select public.psi_enterprise_invite_delivery_finish($1,$2,$3,$4,$5) j',[tenant,first.id,owner,attempt,state])).rows[0].j;
  await expect(claim(first.id)).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role;set role service_role');
  await expect(claim(first.id,admin)).rejects.toMatchObject({code:'42501'});
  await expect(claim(first.id,owner,other)).rejects.toMatchObject({code:'42501'});
  await expect(claim(existing.id)).rejects.toMatchObject({code:'23505'});
  expect(await claim(first.id)).toEqual({inviteId:first.id,attemptId:attempt,email:'new-user@example.test'});
  await expect(claim(first.id)).rejects.toMatchObject({code:'23505'});
  expect(await finish('unconfirmed')).toEqual({inviteId:first.id,state:'unconfirmed'});
  await expect(finish('provider_accepted')).rejects.toMatchObject({code:'42501'});
  await who(owner);
  const list=(await db.query<{j:any}>('select public.psi_enterprise_invite_delivery_list($1) j',[tenant])).rows[0].j;
  expect(list.deliveries).toEqual([expect.objectContaining({invite_id:first.id,state:'unconfirmed'})]);
  expect(JSON.stringify(list)).not.toContain('new-user@example.test');
  await expect(db.query('select * from psi_enterprise_private.invite_deliveries')).rejects.toMatchObject({code:'42501'});
  await who(wrong);await expect(db.query('select public.psi_enterprise_invite_delivery_list($1)',[tenant])).rejects.toMatchObject({code:'42501'});
 });

});

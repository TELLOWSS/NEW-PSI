import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
const id=(n:number)=>'e9900000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,other,creator,approver,outsider,creatorSession,approverSession,outsiderSession,otherSession,request,systemRequest]=Array.from({length:11},(_,i)=>id(i+1));
let db:PGlite;
async function who(user:string,session:string,age=0,aal='aal2'){
 await db.exec('reset role;set role authenticated');
 await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user,JSON.stringify({sub:user,session_id:session,aal,amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)-age}]})]);
}
const rpc=async(op:string,requestId:string|null=null,kind:string|null=null,t:string|null=null,action:string|null=null)=>(await db.query<{j:any}>('select public.psi_creator_control($1,$2,$3,$4,$5,$6,$7) j',[op,requestId,kind,t,action,op==='request'?'INC-001':null,op==='request'?'Synthetic incident investigation':null])).rows[0].j;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz,banned_until timestamptz);create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;");
 for(const p of ['migrations/20260929000000_tenant_identity_foundation.sql','releases/role_handoff_site_identity.sql'])await db.exec(await readFile('supabase/'+p,'utf8'));
 // The diagnostic consumes only existing scoped equipment check state; synthetic fixture.
 await db.exec("create schema psi_enterprise_private;create table psi_enterprise_private.equipment_checks(tenant_id uuid,state text);create table psi_enterprise_private.scoped_accounts(invite_id uuid,revoked_at timestamptz);create table psi_enterprise_private.account_invites(id uuid,tenant_id uuid,site_id uuid,accepted_by uuid,work_role text,revoked_at timestamptz);");
 await db.exec(await readFile('supabase/proposals/psi_creator_control_pilot.sql','utf8'));
 for(const u of [creator,approver,outsider])await db.query('insert into auth.users values($1,now(),null)',[u]);
 for(const [u,s] of [[creator,creatorSession],[approver,approverSession],[outsider,outsiderSession],[creator,otherSession]])await db.query('insert into auth.sessions values($1,$2,null)',[s,u]);
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic A'),($2,'Synthetic B')",[tenant,other]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'Synthetic site')",[tenant,id(80)]);
 await db.query("insert into psi_enterprise_private.equipment_checks values($1,'submitted'),($2,'reviewed')",[tenant,other]);
 await db.query("insert into psi_creator_private.operators values($1,'creator',true),($2,'approver',true)",[creator,approver]);
 for(const u of [creator,approver])await db.query("insert into psi_creator_private.scopes(user_id,kind,tenant_id) values($1,'tenant',$2),($1,'system',null)",[u,tenant]);
},30000);
afterAll(async()=>{if(db)await db.close()});
describe('isolated creator control SQL',()=>{
 it('defaults off; requires fresh TOTP, actual session, separate role, exact scope and audit',async()=>{
  await who(creator,creatorSession);await expect(rpc('list')).rejects.toMatchObject({code:'55000'});
  await db.exec('reset role;update psi_creator_private.config set enabled=true');
  await who(outsider,outsiderSession);await expect(rpc('list')).rejects.toMatchObject({code:'42501'});
  await who(creator,creatorSession,301);await expect(rpc('list')).rejects.toMatchObject({code:'42501'});
  await who(creator,creatorSession,0,'aal1');await expect(rpc('list')).rejects.toMatchObject({code:'42501'});
  await who(creator,outsiderSession);await expect(rpc('list')).rejects.toMatchObject({code:'42501'});
  await who(creator,creatorSession);
  expect((await rpc('list')).role).toBe('creator');
  await expect(rpc('request',request,'tenant',other,'tenant_diagnose')).rejects.toMatchObject({code:'42501'});
  expect(await rpc('request',request,'tenant',tenant,'tenant_diagnose')).toEqual({id:request,state:'request_recorded'});
  expect(await rpc('request',request,'tenant',tenant,'tenant_diagnose')).toEqual({id:request,state:'request_recorded'});
  await expect(rpc('approve',request)).rejects.toMatchObject({code:'42501'});
  await expect(rpc('diagnose',request)).rejects.toMatchObject({code:'42501'});
  await who(approver,approverSession);expect((await rpc('list')).requests[0].state).toBe('pending');
  expect(await rpc('approve',request)).toMatchObject({id:request,state:'approved_not_executed'});
  await expect(rpc('diagnose',request)).rejects.toMatchObject({code:'42501'});
  await who(creator,otherSession);await expect(rpc('diagnose',request)).rejects.toMatchObject({code:'42501'});
  await who(creator,creatorSession);expect(await rpc('diagnose',request)).toEqual({id:request,state:'diagnosed',diagnostic:{activeSites:1,equipmentChecks:1,pendingReview:1}});
  await expect(db.query('delete from psi_creator_private.audit')).rejects.toMatchObject({code:'42501'});
  await who(approver,approverSession);expect(await rpc('revoke',request)).toEqual({id:request,state:'revoked'});
  await who(creator,creatorSession);await expect(rpc('diagnose',request)).rejects.toMatchObject({code:'42501'});
  await rpc('request',systemRequest,'system',null,'maintenance_enable');
  await who(approver,approverSession);await rpc('approve',systemRequest);
  await who(creator,creatorSession);await expect(rpc('diagnose',systemRequest)).rejects.toMatchObject({code:'42501'});
  await db.exec('reset role');
  expect((await db.query('select event from psi_creator_private.audit')).rows).toHaveLength(6);
  await db.query('delete from auth.sessions where id=$1',[creatorSession]);
  await who(creator,creatorSession);await expect(rpc('list')).rejects.toMatchObject({code:'42501'});
 });
 it('binds backup, restore and rollback evidence to approval without executing infrastructure changes',async()=>{
  const backup=id(801),restore=id(802),rollback=id(803),digest='a'.repeat(64),dest='abcdefghijklmnopqrst';
  await db.exec('reset role');
  await db.query('insert into auth.sessions values($1,$2,null) on conflict do nothing',[creatorSession,creator]);
  await who(creator,creatorSession);
  const recovery=async(r:string,action:string,ref:string|null,hash:string|null,destination:string|null,scope='tenant')=>(await db.query<{j:any}>("select public.psi_creator_control('request',$1,$2,$3,$4,'INC-DR','Synthetic recovery evidence',null,null,null,$5,$6,$7) j",[r,scope,scope==='tenant'?tenant:null,action,ref,hash,destination])).rows[0].j;
  await expect(recovery(backup,'backup_verify',null,null,null)).rejects.toMatchObject({code:'23514'});
  expect(await recovery(backup,'backup_verify','backup-001',digest,null)).toMatchObject({state:'request_recorded'});
  expect(await recovery(backup,'backup_verify','backup-001',digest,null)).toMatchObject({state:'request_recorded'});
  await expect(recovery(backup,'backup_verify','backup-001','b'.repeat(64),null)).rejects.toMatchObject({code:'23505'});
  await expect(recovery(restore,'restore_request','backup-001',digest,null)).rejects.toMatchObject({code:'23514'});
  await recovery(restore,'restore_request','backup-001',digest,dest);
  await recovery(rollback,'rollback_request','dpl_abcdefghijklmnop','a'.repeat(40),'prj_abcdefghijklmnop','system');
  await who(approver,approverSession);
  const list=(await rpc('list')).requests;
  expect(list.find((r:any)=>r.id===restore)).toMatchObject({recovery_ref:'backup-001',recovery_digest:digest,recovery_destination:dest});
  await rpc('approve',restore);await rpc('approve',rollback);
  await who(creator,creatorSession);
  await expect(rpc('execute',restore)).rejects.toMatchObject({code:'42501'});
  await expect(rpc('execute',rollback)).rejects.toMatchObject({code:'42501'});
 });

});

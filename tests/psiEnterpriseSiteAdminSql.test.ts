import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
const uuid=(n:number)=>'e9100000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,other,hq,field,exec,otherField,noGrant,otherSite]=Array.from({length:8},(_,i)=>uuid(i+1));
let db:PGlite;
const call=async (tenantId:string,action:string,site:string|null=null,name:string|null=null,target:string|null=null,role:string|null=null,reason:string|null=null)=>
 (await db.query<{j:any}>('select public.psi_enterprise_site_admin($1,$2,$3,$4,$5,$6,$7) j',[tenantId,action,site,name,target,role,reason])).rows[0].j;
const who=async(user:string,role='authenticated')=>{
 await db.exec('reset role;set role '+role);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
};
beforeAll(async()=>{
 db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;");
 for(const p of ['migrations/20260929000000_tenant_identity_foundation.sql','releases/role_handoff_site_identity.sql','releases/role_handoff.sql','proposals/psi_enterprise_site_admin_pilot.sql'])await db.exec(await readFile('supabase/'+p,'utf8'));
 await db.query('insert into auth.users values($1),($2),($3),($4),($5)',[hq,field,exec,otherField,noGrant]);
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic A'),($2,'Synthetic B')",[tenant,other]);
 await db.query("insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$3,'owner'),($1,$4,'reviewer'),($1,$5,'viewer'),($1,$7,'admin'),($2,$6,'reviewer')",[tenant,other,hq,field,exec,otherField,noGrant]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'Other site')",[other,otherSite]);
 await db.query('insert into public.psi_enterprise_provisioners(tenant_id,user_id,active) values($1,$2,true)',[tenant,hq]);
},30000);
afterAll(async()=>{if(db)await db.close()});
describe('P0-2 site administration candidate — isolated database',()=>{
 it('requires explicit provisioner, isolates enterprises, assigns and revokes existing roles without destroying records',async()=>{
  await who(noGrant);
  await expect(call(tenant,'list')).rejects.toMatchObject({code:'42501'});
  await who(field);
  await expect(call(tenant,'create_site',null,'Denied site',null,null,'test')).rejects.toMatchObject({code:'42501'});
  await who(hq);
  await expect(call(other,'list')).rejects.toMatchObject({code:'42501'});
  const result=await call(tenant,'create_site',null,'Synthetic Site A',null,null,'Approved test');
  const site=result.siteId;
  expect(result.action).toBe('create_site');
  await expect(call(tenant,'create_site',null,' synthetic site a ',null,null,'Duplicate')).rejects.toMatchObject({code:'23505'});
  await expect(call(tenant,'assign',otherSite,null,field,'field','Cross site')).rejects.toMatchObject({code:'42501'});
  await expect(call(tenant,'assign',site,null,otherField,'field','Cross tenant')).rejects.toMatchObject({code:'42501'});
  await expect(call(tenant,'assign',site,null,field,'hq','Escalation')).rejects.toMatchObject({code:'42501'});
  await expect(call(tenant,'assign',site,null,hq,'hq','Self escalation')).rejects.toMatchObject({code:'22023'});
  await call(tenant,'assign',site,null,field,'field','Approved field assignment');
  await call(tenant,'assign',site,null,exec,'executive','Approved executive assignment');
  const snapshot=await call(tenant,'list');
  expect(snapshot.sites.map((s:any)=>s.id)).toEqual([site]);
  expect(snapshot.members.some((m:any)=>m.user_id===otherField)).toBe(false);
  expect(snapshot.assignments).toHaveLength(2);
  await expect(db.query('delete from public.psi_enterprise_provisioning_events')).rejects.toMatchObject({code:'42501'});
  await who(field);
  expect((await db.query<{j:any}>('select public.psi_role_handoff_read($1,null,null,null) j',[tenant])).rows[0].j.sites).toEqual([{id:site,name:'Synthetic Site A',role:'field'}]);
  await expect(call(tenant,'list')).rejects.toMatchObject({code:'42501'});
  await who(hq);
  await call(tenant,'revoke',site,null,field,null,'Transfer to other site');
  await who(field);
  expect((await db.query<{j:any}>('select public.psi_role_handoff_read($1,null,null,null) j',[tenant])).rows[0].j.sites).toEqual([]);
  await db.exec('reset role');
  expect((await db.query('select * from public.psi_enterprise_provisioning_events')).rows).toHaveLength(4);
  expect((await db.query('select * from public.psi_role_handoff_assignments')).rows).toHaveLength(2);
  expect((await db.query('select * from public.psi_tenant_sites')).rows).toHaveLength(2);
 });
});

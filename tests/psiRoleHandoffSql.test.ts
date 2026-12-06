import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const uuid=(n:number)=>'d9100000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,other,site,siteB,siteOther,field,hq,executive,fieldB,noAssignment,caseId,caseB]=Array.from({length:12},(_,i)=>uuid(i+1));
let db:PGlite;
const arg=(n:number)=>Array.from({length:n},(_,i)=>'$'+(i+1)).join(',');
async function who(user:string,role='authenticated'){
 await db.exec('reset role; set role '+role);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
}
async function step(action:string,rev:number,options:{s?:string;c?:string;t?:string;original?:string}={}){
 const upload=['submit','resubmit','submit_recheck'].includes(action);
 const row=await db.query<{j:{state:string;revision:number}}>(`select public.psi_role_handoff_write(${arg(12)}) j`,[
  options.t||tenant,options.s||site,options.c||caseId,rev,action,'합성 증빙 확인',action==='submit'?'risk':null,action==='submit'?'high':null,action==='submit'?'Synthetic operational detail':null,action==='submit'?'2026-12-05':null,
  upload?'image/jpeg':null,upload?(options.original||'/9j/AQI='):null,
 ]);
 return row.rows[0].j;
}
const read=async (s:string|null=site,c:string|null=null,rev:number|null=null,t=tenant) =>
 (await db.query<{j:any}>("select public.psi_role_handoff_read($1,$2,$3,$4) j",[t,s,c,rev])).rows[0].j;

beforeAll(async()=>{
 db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;");
 await db.exec(await readFile('supabase/migrations/20260929000000_tenant_identity_foundation.sql','utf-8'));
 for(const f of ['role_handoff_site_identity.sql','role_handoff.sql','role_handoff_recheck_return.sql'])await db.exec(await readFile('supabase/releases/'+f,'utf-8'));
 await db.query('insert into auth.users values($1),($2),($3),($4),($5)',[field,hq,executive,fieldB,noAssignment]);
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic A'),($2,'Synthetic B')",[tenant,other]);
 await db.query("insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$3,'reviewer'),($1,$4,'admin'),($1,$5,'viewer'),($1,$6,'reviewer'),($1,$7,'owner'),($2,$6,'reviewer')",[tenant,other,field,hq,executive,fieldB,noAssignment]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'Synthetic Site A'),($1,$3,'Synthetic Site B'),($4,$5,'Separate tenant')",[tenant,site,siteB,other,siteOther]);
 await db.query("insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id) values($1,$2,$6),($1,$2,$7),($1,$2,$8),($1,$3,$9),($1,$2,$10),($4,$5,$9)",[tenant,site,siteB,other,siteOther,field,hq,executive,fieldB,noAssignment]);
 await db.query("insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role) values($1,$2,$4,'field'),($1,$2,$5,'hq'),($1,$2,$6,'executive'),($1,$3,$7,'field')",[tenant,site,siteB,field,hq,executive,fieldB]);
},30000);
afterAll(async()=>db.close());

describe('Role-specific evidence handoff in a disposable PostgreSQL instance',()=>{
 it('preserves originals, requires independent review, separates published results and rejects cross-site or cross-role actions',async()=>{
  await who(field);
  expect((await read(null)).sites.map((x:any)=>x.id)).toEqual([site]);
  await expect(read(siteB)).rejects.toMatchObject({code:'42501'});
  await expect(step('submit',0,{s:siteB,c:caseB})).rejects.toMatchObject({code:'42501'});
  await expect(step('submit',0,{s:siteOther,t:other,c:caseB})).rejects.toMatchObject({code:'42501'});
  await expect(step('submit',0,{original:'eHh4eHg='})).rejects.toMatchObject({code:'22023'});
  expect(await step('submit',0)).toMatchObject({state:'submitted',revision:1});
  expect(await step('submit',0)).toMatchObject({revision:1});
  await expect(step('submit',0,{original:'/9j/AQM='})).rejects.toMatchObject({code:'23505'});
  await expect(step('confirm',1)).rejects.toMatchObject({code:'42501'});
  await expect(db.query('select original from public.psi_role_handoff_events')).rejects.toMatchObject({code:'42501'});
  await expect(db.query("update public.psi_role_handoff_assignments set work_role='hq'")).rejects.toMatchObject({code:'42501'});

  await who(executive);
  expect((await read()).reports).toEqual([]);
  await expect(read(site,caseId,1)).rejects.toMatchObject({code:'42501'});

  await who(hq);
  expect((await read(site,caseId,1)).base64).toBe('/9j/AQI=');
  expect(await step('return',1)).toMatchObject({state:'returned',revision:2});
  await expect(step('confirm',1)).rejects.toMatchObject({code:'40001'});
  await expect(step('confirm',2)).rejects.toMatchObject({code:'23514'});
  expect(await step('report',2)).toMatchObject({state:'returned',revision:3});

  await who(field);
  expect((await read(site,caseId)).history[1].action).toBe('return');
  expect(await step('resubmit',3,{original:'/9j/AQM='})).toMatchObject({revision:4,state:'submitted'});
  expect((await read(site,caseId,1)).base64).toBe('/9j/AQI=');
  expect((await read(site,caseId,4)).base64).toBe('/9j/AQM=');
  await who(hq);
  expect(await step('confirm',4)).toMatchObject({revision:5,state:'confirmed'});
  await who(executive);
  expect((await read()).reports[0]).toMatchObject({state:'returned'});
  await who(field);
  expect(await step('submit_recheck',5)).toMatchObject({revision:6,state:'recheck_pending'});
  await who(hq);
  expect(await step('report',6)).toMatchObject({revision:7,state:'recheck_pending'});
  expect(await step('return',7)).toMatchObject({revision:8,state:'returned'});
  expect(await step('report',8)).toMatchObject({revision:9,state:'returned'});
  await who(field);
  expect(await step('resubmit',9,{original:'/9j/AQM='})).toMatchObject({revision:10,state:'recheck_pending'});
  expect((await read(site,caseId,6)).base64).toBe('/9j/AQI=');
  expect((await read(site,caseId,10)).base64).toBe('/9j/AQM=');
  const history=(await read(site,caseId)).history;
  expect(history.slice(0,5).map((x:any)=>x.action)).toEqual(['resubmit','report','return','report','submit_recheck']);
  await who(hq);
  await expect(step('confirm',10)).rejects.toMatchObject({code:'23514'});
  expect(await step('confirm_recheck',10)).toMatchObject({revision:11,state:'rechecked'});
  expect(await step('report',11)).toMatchObject({revision:12,state:'rechecked'});

  await who(executive);
  const report=(await read()).reports;
  expect(report).toHaveLength(1);
  expect(Object.keys(report[0]).sort()).toEqual(['category','due_on','priority','reported_at','state']);
  expect(report[0].state).toBe('rechecked');
  await expect(step('report',12)).rejects.toMatchObject({code:'42501'});
  await expect(read(site,caseId)).rejects.toMatchObject({code:'42501'});
  await who(fieldB);
  await expect(read(site,caseId,1)).rejects.toMatchObject({code:'42501'});
  await who(noAssignment);
  expect((await read(null)).sites).toEqual([]);
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await who('', 'anon');
  await expect(read()).rejects.toMatchObject({code:'42501'});
 });
 it('revokes access as soon as an assigned site membership is suspended',async()=>{
  await db.exec('reset role');
  await db.query("update public.psi_tenant_site_memberships set status='suspended' where tenant_id=$1 and site_id=$2 and user_id=$3",[tenant,site,field]);
  await who(field);
  expect((await read(null)).sites).toEqual([]);
  await expect(read()).rejects.toMatchObject({code:'42501'});
 });
});

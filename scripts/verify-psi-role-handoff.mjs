import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { chromium } from 'playwright';
import { preview } from 'vite';

const origin='http://127.0.0.1:4249';
const fakeAuth='https://handoff-identity.example.invalid';
const id=n=>'e9180000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,siteId,fieldId,hqId,ceoId]=[1,2,3,4,5].map(id);
const personas=[
 {name:'field',id:fieldId,role:'reviewer',assignment:'field',label:'현장 관리자'},
 {name:'hq',id:hqId,role:'admin',assignment:'hq',label:'본사 관리자'},
 {name:'ceo',id:ceoId,role:'viewer',assignment:'executive',label:'경영진'},
];
const title='합성 철근 단부 위험 확인';
const inputFile={name:'synthetic.jpg',mimeType:'image/jpeg',buffer:Buffer.from([255,216,255,224,0])};
const db=new PGlite();
const server=await preview({build:{outDir:process.env.PSI_HANDOFF_DIST||'dist'},preview:{host:'127.0.0.1',port:4249,strictPort:true}});
const browser=await chromium.launch({headless:true});
let serial=Promise.resolve();
async function transport(user,method,path,body) {
 const run=serial.then(async()=>{
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user.id]);
  try{
   const [fn,args]=method==='GET'?
    ['psi_role_handoff_read',[tenant,path.searchParams.get('site'),path.searchParams.get('id'),path.searchParams.get('revision')]]:
    ['psi_role_handoff_write',[tenant,body.site,body.id,body.revision,body.action,body.note,body.category??null,body.priority??null,body.title??null,body.dueOn??null,body.media??null,body.base64??null]];
   const output=await db.query('select public.'+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args);
   return {ok:true,result:output.rows[0].result};
  }finally{await db.exec('reset role');}
 });
 serial=run.catch(()=>{});
 return run;
}
const errors=[];
async function signIn(user,mobile){
 const page=await browser.newPage({viewport:{width:mobile?390:1440,height:800},isMobile:mobile,hasTouch:mobile});
 page.on('pageerror',e=>errors.push(e.message));
 const email=user.name+'@example.invalid';
 const userObj={id:user.id,aud:'authenticated',role:'authenticated',email,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
 const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
 const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})+'.synthetic-not-a-real-token';
 await page.route('**/*',async route=>{
  const req=route.request(),path=new URL(req.url());
  if(path.origin===fakeAuth&&path.pathname==='/auth/v1/token')return route.fulfill({json:{access_token:token,refresh_token:'mock-refresh',token_type:'bearer',expires_in:3600,user:userObj}});
  if(path.origin===fakeAuth&&path.pathname==='/auth/v1/user')return route.fulfill({json:userObj});
  if(path.origin!==origin)return route.abort();
  if(path.pathname==='/api/saas/access'){
   assert.equal(req.headers().authorization,'Bearer '+token);
   if(path.searchParams.get('resource')==='role-handoff'){
    assert.equal(req.headers()['x-psi-tenant-id'],tenant);
    try{return await route.fulfill({json:await transport(user,req.method(),path,req.method()==='POST'?req.postDataJSON():null)});}
    catch(e){errors.push(e.message);return route.fulfill({status:403,json:{ok:false,message:'Denied in synthetic SQL'}});}
   }
   return route.fulfill({json:req.headers()['x-psi-tenant-id']?{ok:true,userId:user.id,tenantId:tenant,role:user.role}:{ok:true,userId:user.id,memberships:[{tenant_id:tenant,role:user.role,psi_tenants:{name:'Synthetic Co'}}]}});
  }
  return route.continue();
 });
 await page.goto(origin+'/saas/access?workspace=handoff');
 await page.getByLabel('이메일').fill(email);
 await page.getByLabel('비밀번호').fill('synthetic-test-password');
 await page.getByRole('button',{name:'로그인',exact:true}).click();
 await page.getByRole('button',{name:/Synthetic Co/}).click();
 await page.getByRole('button',{name:new RegExp('합성 현장 · '+user.label)}).click();
 return page;
}
const panel=page=>page.getByRole('region',{name:'역할별 증빙 업무함'});
const note=async(page,value)=>panel(page).getByLabel('내용 또는 확인 근거').fill(value);
const file=async page=>panel(page).getByLabel(/사진·파일 원본/).setInputFiles(inputFile);
const select=async page=>panel(page).getByRole('button',{name:new RegExp(title)}).click();
const submit=async(page,label)=>{await panel(page).getByRole('button',{name:label+' 저장',exact:true}).click();await panel(page).getByText('서버 저장을 확인했습니다.').waitFor();};
const refresh=async(page,user)=>{await panel(page).getByRole('button',{name:new RegExp('합성 현장 · '+user.label)}).click();};
try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
 await db.exec(await readFile('supabase/migrations/20260929000000_tenant_identity_foundation.sql','utf8'));
 await db.exec('create table public.psi_tenant_workers(tenant_id uuid not null references public.psi_tenants(id),id uuid not null,primary key(tenant_id,id));');
 for(const name of ['psi_tenant_site_memberships_staging.sql','psi_role_handoff_staging.sql'])await db.exec(await readFile('supabase/proposals/'+name,'utf8'));
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic Co')",[tenant]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'합성 현장')",[tenant,siteId]);
 for(const u of personas){
  await db.query('insert into auth.users values($1)',[u.id]);
  await db.query('insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$2,$3)',[tenant,u.id,u.role]);
  await db.query('insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id) values($1,$2,$3)',[tenant,siteId,u.id]);
  await db.query('insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role) values($1,$2,$3,$4)',[tenant,siteId,u.id,u.assignment]);
 }
 const field=await signIn(personas[0],true),hq=await signIn(personas[1],false),ceo=await signIn(personas[2],false);
 await panel(ceo).getByText('보고에 반영된 결과가 없습니다.').waitFor();
 await panel(field).getByRole('button',{name:'새 증빙 제출'}).click();
 await panel(field).getByLabel('업무 제목').fill(title);
 await panel(field).getByLabel('우선도').selectOption('high');
 await panel(field).getByLabel('조치 기한').fill('2026-12-25');
 await note(field,'합성 최초 위험 근거');
 await file(field);await submit(field,'본사에 제출');
 await refresh(hq,personas[1]);await select(hq);
 await panel(hq).getByRole('button',{name:'원본 1 내려받기'}).waitFor();
 await panel(hq).getByRole('button',{name:'보완 요청',exact:true}).click();
 await note(hq,'합성 보완 안내');await submit(hq,'보완 요청');
 await refresh(field,personas[0]);await select(field);
 await panel(field).getByText('합성 보완 안내').waitFor();
 await panel(field).getByRole('button',{name:'보완본 제출',exact:true}).click();
 await note(field,'합성 보완본 근거');await file(field);await submit(field,'보완본 제출');
 await refresh(hq,personas[1]);await select(hq);
 await panel(hq).getByRole('button',{name:'증빙 확인',exact:true}).click();
 await note(hq,'합성 검토 확인 근거');await submit(hq,'증빙 확인');
 await refresh(field,personas[0]);await select(field);
 await panel(field).getByRole('button',{name:'재점검 증빙 제출',exact:true}).click();
 await note(field,'합성 재점검 사진');await file(field);await submit(field,'재점검 증빙 제출');
 await refresh(hq,personas[1]);await select(hq);
 await panel(hq).getByRole('button',{name:'재점검 확인',exact:true}).click();
 await note(hq,'합성 재점검 확인');await submit(hq,'재점검 확인');
 await refresh(ceo,personas[2]);
 await panel(ceo).getByText('보고에 반영된 결과가 없습니다.').waitFor();
 await select(hq);await panel(hq).getByRole('button',{name:'경영진 결과에 반영',exact:true}).click();
 await note(hq,'보고 반영용 합성 확인');
 hq.once('dialog',d=>d.accept());
 await submit(hq,'경영진 결과에 반영');
 await refresh(ceo,personas[2]);
 await panel(ceo).getByText('재점검 확인 1건').waitFor();
 assert.equal(await panel(ceo).getByText(title).count(),0);
 assert.equal(await panel(ceo).getByRole('button',{name:/원본|제출|확인 저장/}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS: three separate browser accounts use a shared disposable SQL database; executive receives only published results.');
}finally{
 await browser.close();await db.close();await new Promise(resolve=>server.httpServer.close(resolve));
}

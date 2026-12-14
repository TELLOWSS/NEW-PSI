import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { chromium } from 'playwright';
import { preview } from 'vite';

const origin='http://127.0.0.1:4249';
const fakeAuth='https://handoff-identity.example.invalid';
const id=n=>'e9180000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant,siteId,fieldId,hqId,ceoId,secondSite,secondTenant]=[1,2,3,4,5,6,7].map(id);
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
async function transport(user,method,path,body,scope=tenant) {
 const run=serial.then(async()=>{
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user.id]);
  try{
   const [fn,args]=path.searchParams.get('resource')==='site-replies'?
    ['psi_site_replies',[scope,body?.action??'list',body?.id??null,body?.site??null,body?.source??null,body?.version??null,body?.note??null,body?.due??null,body?.sites??null]]:
    method==='GET'?
    ['psi_role_handoff_read',[scope,path.searchParams.get('site'),path.searchParams.get('id'),path.searchParams.get('revision')]]:
    ['psi_role_handoff_write',[scope,body.site,body.id,body.revision,body.action,body.note,body.category??null,body.priority??null,body.title??null,body.dueOn??null,body.media??null,body.base64??null]];
   const output=await db.query('select public.'+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args);
   return {ok:true,result:output.rows[0].result};
  }finally{await db.exec('reset role');}
 });
 serial=run.catch(()=>{});
 return run;
}
const runAction=(person,caseId,revision,action,extra={})=>transport(person,'POST',new URL(origin),{site:siteId,id:caseId,revision,action,note:'합성 기한 점검용 기록',...extra});
const errors=[];
let capturedWrites=0;
let loseFreshAck=true;
let loseReplyAck=true;
let addConcurrentReport=true;
let loseResubmitAck=true;
const getCase=async()=>(
 await db.query('select id,revision,state from public.psi_role_handoff_cases')).rows[0];
async function signIn(user,mobile,replies=false){
 const page=await browser.newPage({viewport:{width:mobile?320:1440,height:800},isMobile:mobile,hasTouch:mobile});
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date('2026-12-05T15:00:00Z')); // Dec 6, midnight KST, still Dec 5 in UTC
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
   if(['role-handoff','site-replies'].includes(path.searchParams.get('resource'))){
    const scope=req.headers()['x-psi-tenant-id'];
    assert.ok(scope===tenant||(scope===secondTenant&&user.assignment==='field'));
    const body=req.method()==='POST'?req.postDataJSON():null;
    if(req.method()==='POST')capturedWrites+=1;
    try{
     if(user.assignment==='hq'&&body?.action==='return'&&addConcurrentReport){
      addConcurrentReport=false;
      await transport(user,'POST',path,{...body,action:'report',note:'합성 동시 보고'});
     }
     const result=await transport(user,req.method(),path,body,scope);
     if(replies&&body?.action==='submit'&&loseReplyAck){loseReplyAck=false;return route.abort('connectionreset');}
     if(body?.action==='submit'&&loseFreshAck){loseFreshAck=false;return route.abort('connectionreset');}
     if(body?.action==='resubmit'&&loseResubmitAck){loseResubmitAck=false;return route.abort('connectionreset');}
     return await route.fulfill({json:result});
    }catch(e){
     if(e.code==='40001')return route.fulfill({status:409,json:{ok:false,code:'HANDOFF_CONFLICT',message:'Stale revision'}});
     errors.push(e.message);return route.fulfill({status:403,json:{ok:false,message:'Denied in synthetic SQL'}});
    }
   }
   const selectedTenant=req.headers()['x-psi-tenant-id'];
   const memberships=[{tenant_id:tenant,role:user.role,psi_tenants:{name:'Synthetic Co'}}];
   if(user.assignment==='field')memberships.push({tenant_id:secondTenant,role:user.role,psi_tenants:{name:'Synthetic Alternate'}});
   if(selectedTenant)assert.ok(memberships.some(m=>m.tenant_id===selectedTenant));
   return route.fulfill({json:selectedTenant?{ok:true,userId:user.id,tenantId:selectedTenant,role:user.role}:{ok:true,userId:user.id,memberships}});
  }
  return route.continue();
 });
 await page.goto(origin+'/saas/access?workspace='+(replies?'replies':'handoff'));
 await page.getByLabel('이메일').fill(email);
 await page.getByLabel('비밀번호').fill('synthetic-test-password');
 await page.getByRole('button',{name:'로그인',exact:true}).click();
 await page.getByRole('button',{name:/Synthetic Co/}).click();
 if(replies){page.on('dialog',dialog=>dialog.accept());page.setDefaultTimeout(9000);return page;}
 await page.getByRole('button',{name:new RegExp('합성 현장 · '+user.label)}).click();
 return page;
}
const panel=page=>page.getByRole('region',{name:'현장별 증빙',exact:true});
const siteListFailure=page=>panel(page).getByRole('region',{name:'현장 업무 목록 조회 실패',exact:true});
const retrySite=page=>siteListFailure(page).getByRole('button',{name:'같은 목록 다시 불러오기',exact:true});
const primaryListRead=url=>url.pathname==='/api/saas/access'&&url.searchParams.get('resource')==='role-handoff'&&
  url.searchParams.get('site')===siteId&&!url.searchParams.get('id');
const failPrimaryList=route=>route.fulfill({status:503,json:{ok:false,code:'HANDOFF_UNAVAILABLE',message:'Synthetic primary list outage'}});

const receiptRegion=page=>panel(page).getByRole('region',{name:'최근 증빙 저장 확인',exact:true});
const historyRegion=page=>panel(page).getByRole('region',{name:'처리 이력',exact:true});
const nextRegion=page=>panel(page).getByRole('region',{name:'처리 현황과 다음 담당',exact:true});
const fixRegion=page=>panel(page).getByRole('region',{name:'본사 보완 요청',exact:true});
const note=async(page,value)=>panel(page).getByLabel('내용 또는 확인 근거').fill(value);
const file=async page=>panel(page).getByLabel(/사진·파일 원본/).setInputFiles(inputFile);
const row=page=>panel(page).getByRole('button',{name:new RegExp(title)});
const select=async page=>row(page).click();
const back=page=>panel(page).getByRole('button',{name:'← 업무 목록으로'});
const submit=async(page,label)=>{await panel(page).getByRole('button',{name:label+' 저장',exact:true}).click();await panel(page).getByText('서버 저장을 확인했습니다.').waitFor();};
const refresh=async(page,user)=>{await panel(page).getByRole('button',{name:new RegExp('합성 현장 · '+user.label)}).click();};
try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
 await db.exec(await readFile('supabase/migrations/20260929000000_tenant_identity_foundation.sql','utf8'));
 for(const name of ['role_handoff_site_identity.sql','role_handoff.sql','role_handoff_recheck_return.sql'])await db.exec(await readFile('supabase/releases/'+name,'utf8'));
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic Co')",[tenant]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'합성 현장')",[tenant,siteId]);
 for(const u of personas){
  await db.query('insert into auth.users values($1)',[u.id]);
  await db.query('insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$2,$3)',[tenant,u.id,u.role]);
  await db.query('insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id) values($1,$2,$3)',[tenant,siteId,u.id]);
  await db.query('insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role) values($1,$2,$3,$4)',[tenant,siteId,u.id,u.assignment]);
 }
 await db.query("insert into public.psi_tenants(id,name) values($1,'Synthetic Alternate')",[secondTenant]);
 await db.query("insert into public.psi_tenant_memberships(tenant_id,user_id,role) values($1,$2,'reviewer')",[secondTenant,fieldId]);
 await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,'합성 북부현장')",[tenant,secondSite]);
 await db.query('insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id) values($1,$2,$3)',[tenant,secondSite,hqId]);
 await db.query("insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role) values($1,$2,$3,'hq')",[tenant,secondSite,hqId]);
 const field=await signIn(personas[0],true),hq=await signIn(personas[1],false),ceo=await signIn(personas[2],false);
 const reportStatus=panel(hq).getByRole('region',{name:'최근 경영진 보고',exact:true});
 const hqFilters=panel(hq).getByRole('group',{name:'업무 목록 필터'});
 const initialReview=hqFilters.getByRole('button',{name:/^최초 증빙 검토/});
 const recheckReview=hqFilters.getByRole('button',{name:/^재점검 확인 대기/});


 assert.equal(await panel(field).getByRole('searchbox',{name:'현장 찾기'}).count(),0);
 assert.equal(await panel(ceo).getByRole('button',{name:/합성 북부현장/}).count(),0);
 await panel(ceo).getByText('보고에 반영된 결과가 없습니다.').waitFor();
 await panel(field).getByRole('button',{name:'새 증빙 제출'}).click();
 await panel(field).getByLabel('업무 제목').fill(title);
 await panel(field).getByLabel('우선도').selectOption('high');
 await panel(field).getByLabel('조치 기한').fill('2026-12-25');
 await note(field,'합성 최초 위험 근거');
 const attachmentInput=panel(field).getByLabel(/사진·파일 원본/);
 const attachmentPreview=panel(field).getByRole('region',{name:'선택한 첨부 확인',exact:true});
 await attachmentInput.setInputFiles({name:'synthetic-preview.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaEgAAAFkAOGJwRomAAAAAElFTkSuQmCC','base64')});
 const imagePreview=attachmentPreview.getByRole('img',{name:'제출 전 사진 미리보기',exact:true});
 await imagePreview.waitFor();
 await field.waitForFunction(()=>{const img=document.querySelector('img[alt="제출 전 사진 미리보기"]');return img?.naturalWidth>0&&img.src.startsWith('blob:');});
 assert.equal(await attachmentPreview.getByText('synthetic-preview.png',{exact:true}).count(),1);
 assert.equal(await getCase(),undefined,'preview makes no submission');
 await field.getByRole('button',{name:/^Synthetic Co/}).click();
 assert.equal(await attachmentInput.evaluate(n=>n.files[0]?.name),'synthetic-preview.png');
 field.once('dialog',d=>{assert.match(d.message(),/작성 내용과 첨부/);return d.dismiss();});
 await field.getByRole('button',{name:/^Synthetic Alternate/}).click();
 field.once('dialog',d=>{assert.match(d.message(),/작성 내용과 첨부/);return d.dismiss();});
 await field.getByRole('button',{name:'로그아웃',exact:true}).click();
 assert.equal(await attachmentInput.evaluate(n=>n.files[0]?.name),'synthetic-preview.png');
 assert.equal(await panel(field).getByLabel('내용 또는 확인 근거').inputValue(),'합성 최초 위험 근거');
 await attachmentPreview.getByRole('button',{name:'첨부 제거',exact:true}).click();
 assert.equal(await attachmentPreview.count(),0);
 assert.equal(await attachmentInput.inputValue(),'');
 assert.equal(await panel(field).getByLabel('내용 또는 확인 근거').inputValue(),'합성 최초 위험 근거');
 await attachmentInput.setInputFiles({name:'synthetic-preview.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-test')});
 await attachmentPreview.getByText('synthetic-preview.pdf',{exact:true}).waitFor();
 assert.equal(await attachmentPreview.getByRole('img').count(),0,'PDF is never rendered inline');
 await attachmentPreview.getByRole('button',{name:'첨부 제거',exact:true}).click();
 await attachmentInput.setInputFiles({name:'synthetic-empty.png',mimeType:'image/png',buffer:Buffer.alloc(0)});
 await panel(field).getByRole('alert').getByText(/비어 있는 파일/).waitFor();
 assert.equal(await attachmentInput.inputValue(),'');

 field.once('dialog',d=>d.dismiss());
 await back(field).click();
 assert.equal(await panel(field).getByLabel('업무 제목').inputValue(),title);
 await file(field);
 const initialSubmit=panel(field).getByRole('button',{name:'본사에 제출 저장',exact:true});
 const writesBeforeOffline=capturedWrites;
 await field.context().setOffline(true);
 await panel(field).getByText('기기가 오프라인입니다',{exact:true}).waitFor();
 assert.equal(await initialSubmit.isDisabled(),true);
 await note(field,'합성 최초 위험 근거 추가');
 assert.equal(await attachmentInput.evaluate(n=>n.files[0]?.name),'synthetic.jpg');
 assert.equal(await getCase(),undefined);
 await field.context().setOffline(false);
 await panel(field).getByText(/기기 연결이 돌아왔습니다/).waitFor();
 assert.equal(await initialSubmit.isEnabled(),true);
 assert.equal(await panel(field).getByLabel('내용 또는 확인 근거').inputValue(),'합성 최초 위험 근거 추가');
 assert.equal(await attachmentInput.evaluate(n=>n.files[0]?.name),'synthetic.jpg');
 assert.equal(capturedWrites,writesBeforeOffline,'no automatic POST when connection comes back');
 assert.equal(await getCase(),undefined);
 await initialSubmit.click();
 const safeRetry=panel(field).getByRole('button',{name:'같은 증빙으로 다시 확인'});
 await safeRetry.waitFor();
 const first=await getCase();assert.equal(first.revision,1);
 assert.equal(await panel(field).getByLabel('업무 제목').isDisabled(),true,'unconfirmed submission keeps exact payload');
 assert.equal(await panel(field).getByLabel('업무 제목').inputValue(),title);
 await safeRetry.click();
 await panel(field).getByText('서버 저장을 확인했습니다.').waitFor();
 assert.deepEqual(await getCase(),first);
 const reopened=receiptRegion(field).getByRole('button',{name:'방금 저장한 기록 다시 열기',exact:true});
 await receiptRegion(field).getByText(/다음 담당 본사 관리자/).waitFor();
 await field.waitForFunction(()=>document.activeElement?.textContent==='방금 저장한 기록 다시 열기');
 await panel(field).getByRole('button',{name:/현장 처리 대기.*0건/}).click();
 assert.equal(await row(field).count(),0);
 await reopened.click();
 await nextRegion(field).getByText('다음 처리 · 본사 관리자',{exact:true}).waitFor();
 assert.equal(await nextRegion(field).getByText('내 역할에서 처리',{exact:true}).count(),0);
 await historyRegion(field).getByRole('button',{name:'원본 1 내려받기',exact:true}).waitFor();
 await back(field).click();
 assert.equal(await reopened.evaluate(n=>n===document.activeElement),true);
 assert.equal(await panel(field).getByRole('button',{name:/현장 처리 대기.*0건/}).getAttribute('aria-pressed'),'true');
 assert.equal((await db.query('select count(*)::int as n from public.psi_role_handoff_cases')).rows[0].n,1);
 await refresh(hq,personas[1]);
 await initialReview.getByText('1건',{exact:true}).waitFor();
 await recheckReview.getByText('0건',{exact:true}).waitFor();
 await recheckReview.click();
 assert.equal(await row(hq).count(),0);
 await initialReview.click();await select(hq);
 await historyRegion(hq).getByRole('button',{name:'원본 1 내려받기'}).waitFor();
 await nextRegion(hq).getByText('다음 처리 · 본사 관리자',{exact:true}).waitFor();
 await nextRegion(hq).getByText('내 역할에서 처리',{exact:true}).waitFor();
 await reportStatus.getByText('아직 보고에 반영되지 않았습니다',{exact:true}).waitFor();
 const recentOriginal=panel(hq).getByRole('region',{name:'본사 검토용 최근 원본'});
 const download= hq.waitForEvent('download');
 await recentOriginal.getByRole('button',{name:'최근 첨부 원본 내려받기'}).click();
 const original=await download;
 assert.equal(original.suggestedFilename(),'PSI-원본-1.jpg');
 assert.deepEqual(await readFile(await original.path()),inputFile.buffer);
 await panel(hq).getByText('원본 다운로드를 요청했습니다.').waitFor();
 await panel(hq).getByRole('button',{name:'보완 요청',exact:true}).click();
 await note(hq,'합성 보완 안내');
 const returnButton=panel(hq).getByRole('button',{name:'보완 요청 저장',exact:true});
 await returnButton.click();
 await panel(hq).getByText('기록이 변경됐습니다',{exact:true}).waitFor();
 assert.equal(await receiptRegion(hq).count(),0);
 assert.equal(await returnButton.isDisabled(),true);
 assert.equal(await panel(hq).getByLabel('내용 또는 확인 근거').inputValue(),'합성 보완 안내');
 await panel(hq).getByRole('button',{name:'최신 이력 확인',exact:true}).click();
 await panel(hq).getByText('합성 동시 보고',{exact:true}).waitFor();
 assert.equal(await returnButton.isDisabled(),true);
 await panel(hq).getByRole('button',{name:'확인했고 작성 이어가기',exact:true}).click();
 await submit(hq,'보완 요청');
 // A later report must not replace the actual correction request in the field view.
 const returned=await getCase();
 await transport(personas[1],'POST',new URL(origin),{site:siteId,id:returned.id,revision:returned.revision,action:'report',note:'합성 보완 이후 보고 메모'});
 await refresh(field,personas[0]);
 const fieldFilter=panel(field).getByRole('button',{name:/현장 처리 대기.*1건/});
 await fieldFilter.click();
 const search=panel(field).getByRole('searchbox',{name:'업무 찾기'});
 await search.fill('철근단부');
 await select(field);
 await fixRegion(field).getByText('합성 보완 안내',{exact:true}).waitFor();
 assert.equal(await fixRegion(field).getByText('합성 보완 이후 보고 메모').count(),0);
 await historyRegion(field).getByText('합성 보완 이후 보고 메모',{exact:true}).waitFor();
 await nextRegion(field).getByText('다음 처리 · 현장 관리자',{exact:true}).waitFor();
 await nextRegion(field).getByText('내 역할에서 처리',{exact:true}).waitFor();
 assert.equal(await field.evaluate(()=>document.activeElement?.textContent),title);
 await historyRegion(field).getByRole('button',{name:/보완 이력.*1건/}).click();
 await historyRegion(field).getByText('합성 보완 안내',{exact:true}).waitFor();
 assert.equal(await historyRegion(field).getByText('합성 보완 이후 보고 메모',{exact:true}).count(),0);
 await historyRegion(field).getByRole('button',{name:/첨부 이력.*1건/}).click();
 await historyRegion(field).getByRole('button',{name:'원본 1 내려받기',exact:true}).waitFor();
 assert.equal(await historyRegion(field).getByText('합성 보완 안내',{exact:true}).count(),0);
 assert.equal(await search.count(),0,'detail replaces list instead of rendering below it');
 await back(field).click();
 assert.equal(await search.inputValue(),'철근단부');
 assert.equal(await fieldFilter.getAttribute('aria-pressed'),'true');
 assert.equal(await row(field).evaluate(n=>n===document.activeElement),true,'focus returns to opening row');
 assert.equal(await panel(field).evaluate(n=>n.scrollWidth<=n.clientWidth),true,'320px panel does not overflow');
 await select(field);
 await fixRegion(field).getByRole('button',{name:'보완본 제출',exact:true}).click();
 await panel(field).getByText('보완본과 새 설명을 추가합니다. 최초 제출 원본은 이력에 보존됩니다.').waitFor();
 assert.equal(await panel(field).getByLabel('내용 또는 확인 근거').inputValue(),'');
 assert.match(await panel(field).getByLabel('내용 또는 확인 근거').ariaSnapshot(),/내용 또는 확인 근거/);
 await note(field,'   ');
 await file(field);
 await panel(field).getByRole('button',{name:'보완본 제출 저장',exact:true}).click();
 await panel(field).getByRole('alert').getByText(/공백을 제외하고 두 글자/).waitFor();
 await note(field,'합성 보완본 근거');await file(field);
 const resubmitButton=panel(field).getByRole('button',{name:'보완본 제출 저장',exact:true});
 await resubmitButton.click();
 await panel(field).getByText('저장 결과를 확인하지 못했습니다',{exact:true}).waitFor();
 await historyRegion(field).getByRole('button',{name:/보완 이력/}).click();
 await panel(field).getByRole('button',{name:'최신 이력 확인',exact:true}).click();
 await panel(field).getByText(/다른 변경이 있어 같은 요청을 다시 보내지 않습니다/).waitFor();
 assert.equal(await historyRegion(field).getByRole('button',{name:/전체 이력/}).getAttribute('aria-pressed'),'true');
 assert.equal(await resubmitButton.isDisabled(),true);
 assert.equal(await panel(field).getByRole('button',{name:'확인했고 작성 이어가기',exact:true}).count(),0);
 assert.equal(await panel(field).getByLabel('내용 또는 확인 근거').inputValue(),'합성 보완본 근거');
 assert.equal(await panel(field).getByLabel(/사진·파일 원본/).evaluate(n=>n.files[0]?.name),'synthetic.jpg');
 field.once('dialog',d=>d.accept());
 await back(field).click();
 await refresh(hq,personas[1]);await select(hq);
 await recentOriginal.getByText(/보완본 제출/).waitFor();
 const correctionCompare=panel(hq).getByRole('region',{name:'재점검 보완 내용 비교',exact:true});
 assert.equal(await correctionCompare.count(),0,'initial evidence correction is not a recheck correction');

 await historyRegion(hq).getByRole('button',{name:'원본 1 내려받기'}).waitFor();
 await panel(hq).getByRole('button',{name:'증빙 확인',exact:true}).click();
 await note(hq,'합성 검토 확인 근거');await submit(hq,'증빙 확인');
 await refresh(field,personas[0]);await select(field);
 await panel(field).getByRole('button',{name:'재점검 증빙 제출',exact:true}).click();
 await note(field,'합성 재점검 사진');await file(field);await submit(field,'재점검 증빙 제출');
 await refresh(hq,personas[1]);
 await panel(hq).getByRole('button',{name:'본사 현장별 요약 보기',exact:true}).click();
 const currentStages=panel(hq).getByRole('region',{name:'합성 현장 업무 요약',exact:true});
 await currentStages.getByRole('button',{name:'본사 검토 대기 1건',exact:true}).waitFor();
 await currentStages.getByRole('button',{name:'최초 증빙 검토 0건',exact:true}).waitFor();
 await currentStages.getByRole('button',{name:'재점검 확인 대기 1건',exact:true}).click();
 assert.equal(await recheckReview.getAttribute('aria-pressed'),'true');
 await initialReview.click();assert.equal(await row(hq).count(),0);
 await recheckReview.click();await select(hq);await back(hq).click();
 assert.equal(await recheckReview.getAttribute('aria-pressed'),'true');
 assert.equal(await row(hq).evaluate(n=>n===document.activeElement),true);
 await hqFilters.getByRole('button',{name:/^전체/}).click();
 await select(hq);
 await nextRegion(hq).getByRole('heading',{name:'재점검 증빙 검토'}).waitFor();
 assert.equal(await correctionCompare.count(),0,'first recheck is not a correction');
 await panel(hq).getByRole('button',{name:'보완 요청',exact:true}).click();
 await note(hq,'합성 재점검 보완 요청');await submit(hq,'보완 요청');
 const returnedRecheck=await getCase();
 await runAction(personas[1],returnedRecheck.id,returnedRecheck.revision,'report',{note:'합성 내부 보고 메모'});

 await refresh(field,personas[0]);await select(field);
 await fixRegion(field).getByText('합성 재점검 보완 요청',{exact:true}).waitFor();
 assert.equal(await panel(field).getByRole('region',{name:'최근 경영진 보고',exact:true}).count(),0);
 await fixRegion(field).getByText('보완본을 올리면 본사 재점검 확인 단계로 돌아갑니다.',{exact:true}).waitFor();
 await fixRegion(field).getByRole('button',{name:'보완본 제출',exact:true}).click();
 await note(field,'합성 재점검 보완본');await file(field);await submit(field,'보완본 제출');
 await receiptRegion(field).getByText(/저장 확인 시점: 재점검 확인 대기/).waitFor();
 await refresh(hq,personas[1]);await select(hq);
 await nextRegion(hq).getByRole('heading',{name:'재점검 증빙 검토'}).waitFor();
 assert.equal(await panel(hq).getByRole('button',{name:'증빙 확인',exact:true}).count(),0);
 await historyRegion(hq).getByText('합성 재점검 사진',{exact:true}).waitFor();
 await correctionCompare.getByText('합성 재점검 보완 요청',{exact:true}).waitFor();
 await correctionCompare.getByText('합성 재점검 보완본',{exact:true}).waitFor();
 assert.equal(await correctionCompare.getByText('합성 보완 안내',{exact:true}).count(),0);
 assert.equal(await correctionCompare.getByText('합성 내부 보고 메모',{exact:true}).count(),0);
 assert.equal(await panel(ceo).getByRole('region',{name:'재점검 보완 내용 비교'}).count(),0);

 await panel(hq).getByRole('button',{name:'재점검 확인',exact:true}).click();
 await note(hq,'합성 재점검 확인');
 await hq.route(primaryListRead,route=>route.request().method()==='GET'?failPrimaryList(route):route.fallback());
 const writesBeforeRefreshFailure=capturedWrites;
 await panel(hq).getByRole('button',{name:'재점검 확인 저장',exact:true}).click();
 await siteListFailure(hq).getByText(/저장은 완료됐지만 업무 목록을 새로 불러오지 못했습니다/).waitFor();
 assert.equal(capturedWrites,writesBeforeRefreshFailure+1);
 const confirmedWithoutList=await getCase();
 assert.equal(confirmedWithoutList.state,'rechecked');
 const retriesBefore=capturedWrites;
 await retrySite(hq).click();
 await siteListFailure(hq).getByText(/저장은 완료됐지만/).waitFor();
 assert.equal(capturedWrites,retriesBefore,'retry refresh does not POST again');
 await hq.unroute(primaryListRead);
 await retrySite(hq).click();
 await receiptRegion(hq).getByText(/저장 확인 시점: 재점검 확인/).waitFor();
 assert.deepEqual(await getCase(),confirmedWithoutList);

 await refresh(ceo,personas[2]);
 await panel(ceo).getByRole('button',{name:/고위험 미확인.*1건/}).waitFor();
 await select(hq);
 await reportStatus.getByText('현재 상태가 마지막 보고와 다릅니다',{exact:true}).waitFor();
 await reportStatus.getByText('재점검 확인',{exact:true}).waitFor();
 await reportStatus.getByText('보완 요청',{exact:true}).waitFor();
 assert.equal(await panel(field).getByRole('region',{name:'최근 경영진 보고',exact:true}).count(),0);
 assert.equal(await panel(ceo).getByRole('region',{name:'최근 경영진 보고',exact:true}).count(),0);
 const reportOpenPrevious=await getCase();
 await reportStatus.getByRole('button',{name:'경영진 결과에 반영',exact:true}).click();
 assert.deepEqual(await getCase(),reportOpenPrevious,'opening a prior-report comparison never publishes');

 await nextRegion(hq).getByRole('heading',{name:'재점검 확인 기록됨'}).waitFor();
 await note(hq,'보고 반영용 합성 확인');
 const previewRegion=panel(hq).getByRole('region',{name:'경영진 공개 미리보기',exact:true});
 for(const value of ['위험성평가','재점검 확인','고위험','2026-12-25'])await previewRegion.getByText(value,{exact:true}).waitFor();
 assert.equal(await previewRegion.getByText(title,{exact:true}).count(),0);
 assert.equal(await previewRegion.getByText('보고 반영용 합성 확인',{exact:true}).count(),0);
 assert.equal(await previewRegion.getByRole('button',{name:/원본/}).count(),0);
 const publish=panel(hq).getByRole('button',{name:'보고 반영 확정',exact:true});
 const disclosure=previewRegion.getByRole('checkbox',{name:'이 내용이 경영진에게 표시되는 것을 확인했습니다'});
 assert.equal(await publish.isDisabled(),true);
 const previous=await getCase();
 await disclosure.check();
 assert.equal(await publish.isEnabled(),true);
 await disclosure.uncheck();
 assert.equal(await publish.isDisabled(),true);
 assert.deepEqual(await getCase(),previous);
 await disclosure.check();
 await publish.click();
 await panel(hq).getByText('서버 저장을 확인했습니다.').waitFor();
 await select(hq);
 await reportStatus.getByText('현재 상태와 일치',{exact:true}).waitFor();
 await panel(hq).getByRole('button',{name:'경영진 결과에 반영',exact:true}).click();
 await previewRegion.getByText(/이전 보고와 상태가 같습니다/).waitFor();
 assert.equal(await disclosure.isChecked(),false);
 assert.equal(await publish.isDisabled(),true);
 await back(hq).click();
 await refresh(ceo,personas[2]);
 await panel(ceo).getByRole('button',{name:/재점검 확인.*1건/}).click();
 await panel(ceo).getByText('위험성평가',{exact:true}).waitFor();
 assert.equal(await fixRegion(ceo).count(),0);
 assert.equal(await nextRegion(ceo).count(),0);
 assert.equal(await receiptRegion(ceo).count(),0);
 assert.equal(await historyRegion(ceo).count(),0);
 assert.equal(await panel(ceo).getByText('합성 보완 안내',{exact:true}).count(),0);
 await panel(ceo).getByRole('button',{name:/고위험 미확인.*0건/}).click();
 await panel(ceo).getByText('선택한 조건에 맞는 보고가 없습니다.').waitFor();
 assert.equal(await panel(ceo).getByText(title).count(),0);
 assert.equal(await panel(ceo).getByText('보고 반영용 합성 확인',{exact:true}).count(),0);
 assert.equal(await panel(ceo).getByRole('button',{name:/원본|제출|확인 저장/}).count(),0);
 assert.equal(await panel(ceo).getByRole('button',{name:/기한 지남|7일 내 기한/}).count(),0);
 await panel(ceo).getByText(/보고 당시 상태/).waitFor();
 // Seed precise calendar boundaries and a completed historical item, without any executive publication.
 const expiryFixtures=[
  [31,'합성 기한 초과','2026-12-05'],[32,'합성 오늘 기한','2026-12-06'],
  [33,'합성 7일 경계','2026-12-12'],[34,'합성 8일 경계','2026-12-13'],
  [35,'합성 이미 재점검','2026-12-01'],
 ];
 const attachment={media:inputFile.mimeType,base64:inputFile.buffer.toString('base64')};
 for(const [n,title,dueOn] of expiryFixtures)await runAction(personas[0],id(n),0,'submit',{title,dueOn,category:'action',priority:'normal',...attachment});
 await runAction(personas[1],id(35),1,'confirm');
 await runAction(personas[0],id(35),2,'submit_recheck',attachment);
 await runAction(personas[1],id(35),3,'confirm_recheck');
 await refresh(field,personas[0]);
 // The previous case search is intentionally sticky. Reset it before testing the entire site list.
 await panel(field).getByRole('button',{name:'검색·필터 초기화',exact:true}).click();
 await panel(field).getByRole('button',{name:/기한 지남.*1건/}).click();
 await panel(field).getByRole('button',{name:/합성 기한 초과/}).waitFor();
 assert.equal(await panel(field).getByRole('button',{name:/합성 이미 재점검/}).count(),0);
 await panel(field).getByRole('button',{name:/7일 내 기한.*2건/}).click();
 await panel(field).getByRole('button',{name:/합성 오늘 기한.*오늘 기한/}).waitFor();
 await panel(field).getByRole('button',{name:/합성 7일 경계/}).waitFor();
 assert.equal(await panel(field).getByRole('button',{name:/합성 8일 경계/}).count(),0);
 await panel(field).getByRole('searchbox',{name:'업무 찾기'}).fill('7일 경계');
 await panel(field).getByText('조건에 맞는 업무 1건',{exact:true}).waitFor();
 await panel(field).getByRole('button',{name:'검색·필터 초기화',exact:true}).click();
 await panel(field).getByRole('button',{name:/합성 8일 경계/}).waitFor();
 await refresh(hq,personas[1]);
 await panel(hq).getByRole('button',{name:/기한 지남.*1건/}).click();
 await panel(hq).getByRole('button',{name:/합성 기한 초과/}).waitFor();
 await hq.clock.setFixedTime(new Date('2026-12-06T15:00:00Z'));
 await hq.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await panel(hq).getByRole('button',{name:/기한 지남.*2건/}).waitFor();
 await panel(hq).getByRole('button',{name:/합성 오늘 기한.*기한 지남/}).waitFor();
 const siteSearch=panel(hq).getByRole('searchbox',{name:'현장 찾기'});
 const workSearch=panel(hq).getByRole('searchbox',{name:'업무 찾기'});
 await workSearch.fill('기한 초과');
 await panel(hq).getByText('조건에 맞는 업무 1건',{exact:true}).waitFor();
 await siteSearch.fill('북부 현장');
 await panel(hq).getByText(/현재 현장은 변경되지 않았습니다/).waitFor();
 await panel(hq).getByRole('button',{name:/합성 북부현장 · 본사 관리자/}).click();
 await panel(hq).getByRole('heading',{name:/합성 북부현장 · 본사 관리자/}).waitFor();
 await panel(hq).getByText('아직 접수된 증빙이 없습니다.',{exact:true}).waitFor();
 assert.equal(await panel(hq).getByRole('button',{name:/합성 기한 초과/}).count(),0);
 assert.equal(await receiptRegion(hq).count(),0);
 await panel(hq).getByRole('button',{name:/7일 내 기한.*0건/}).click();
 await panel(hq).getByRole('button',{name:'현장 검색 지우기',exact:true}).click();
 await refresh(hq,personas[1]);
 await panel(hq).getByRole('button',{name:/합성 기한 초과/}).waitFor();
 assert.equal(await workSearch.inputValue(),'기한 초과');
 assert.equal(await panel(hq).getByRole('group',{name:'업무 목록 필터'}).getByRole('button',{name:/기한 지남.*2건/}).getAttribute('aria-pressed'),'true');
 await panel(hq).getByRole('button',{name:/합성 북부현장 · 본사 관리자/}).click();
 await panel(hq).getByText('아직 접수된 증빙이 없습니다.',{exact:true}).waitFor();
 assert.equal(await panel(hq).getByRole('button',{name:/7일 내 기한.*0건/}).getAttribute('aria-pressed'),'true');
 const hqOverviewButton=panel(hq).getByRole('button',{name:'본사 현장별 요약 보기',exact:true});
 const hqOverview=panel(hq).getByRole('region',{name:'본사 현장별 업무 요약',exact:true});
 const siteOneSummary=hqOverview.getByRole('region',{name:'합성 현장 업무 요약',exact:true});
 const siteTwoSummary=hqOverview.getByRole('region',{name:'합성 북부현장 업무 요약',exact:true});
 assert.equal(await panel(field).getByRole('button',{name:'본사 현장별 요약 보기',exact:true}).count(),0);
 assert.equal(await panel(ceo).getByRole('button',{name:'본사 현장별 요약 보기',exact:true}).count(),0);
 await hqOverviewButton.click();
 assert.equal(await hqOverview.getByRole('heading',{name:'본사 현장별 업무 요약',exact:true}).evaluate(n=>n===document.activeElement),true);
 await siteOneSummary.getByRole('button',{name:'본사 검토 대기 4건',exact:true}).waitFor();
 await siteOneSummary.getByRole('button',{name:'최초 증빙 검토 4건',exact:true}).waitFor();
 await siteOneSummary.getByRole('button',{name:'재점검 확인 대기 0건',exact:true}).waitFor();
 for(const person of [field,ceo]){
   const other=panel(person).getByRole('group',{name:'업무 목록 필터'});
   assert.equal(await other.getByRole('button',{name:/최초 증빙 검토|재점검 확인 대기/}).count(),0);
 }

 await siteOneSummary.getByRole('button',{name:'기한 지남 2건',exact:true}).waitFor();
 await siteTwoSummary.getByRole('button',{name:'본사 검토 대기 0건',exact:true}).waitFor();
 assert.equal(await hqOverview.getByText('합성 기한 초과',{exact:true}).count(),0);
 assert.equal(await hqOverview.getByText('합성 보완 안내',{exact:true}).count(),0);
 const overdueSummaryButton=siteOneSummary.getByRole('button',{name:'기한 지남 2건',exact:true});
 const hqStamp=await hqOverview.getByText(/^조회 완료/).innerText();
 await hq.route(primaryListRead,failPrimaryList);
 await overdueSummaryButton.click();
 await siteListFailure(hq).getByText(/현장 업무 목록을 불러오지 못했습니다/).waitFor();
 assert.equal(await panel(hq).getByRole('region',{name:'현장 업무',exact:true}).count(),0);
 assert.equal(await retrySite(hq).evaluate(n=>n===document.activeElement),true);
 await hq.unroute(primaryListRead);
 await retrySite(hq).click();
 await panel(hq).getByRole('button',{name:/합성 오늘 기한.*기한 지남/}).waitFor();
 assert.equal(await workSearch.inputValue(),'');
 assert.equal(await panel(hq).getByRole('group',{name:'업무 목록 필터'}).getByRole('button',{name:/기한 지남.*2건/}).getAttribute('aria-pressed'),'true');
 const returnHqOverview=panel(hq).getByRole('button',{name:'← 이전 현장별 요약으로',exact:true});
 let hqReadsOnReturn=0;
 const countHqReads=req=>{if(req.url().includes('resource=role-handoff'))hqReadsOnReturn++;};
 hq.on('request',countHqReads);
 await returnHqOverview.click();
 await overdueSummaryButton.waitFor();
 assert.equal(await overdueSummaryButton.evaluate(n=>n===document.activeElement),true);
 assert.equal(await hqOverview.getByText(/^조회 완료/).innerText(),hqStamp);
 assert.equal(hqReadsOnReturn,0);
 hq.off('request',countHqReads);
 await hqOverview.getByRole('button',{name:'← 현장 선택으로',exact:true}).click();
 const failSiteRead=url=>url.pathname==='/api/saas/access'&&url.searchParams.get('resource')==='role-handoff'&&url.searchParams.get('site')===secondSite&&!url.searchParams.get('id');
 const failSite=route=>route.fulfill({status:503,json:{ok:false,code:'HANDOFF_UNAVAILABLE',message:'Synthetic outage'}});
 await hq.route(failSiteRead,failSite);
 await hqOverviewButton.click();
 await siteOneSummary.getByRole('button',{name:'기한 지남 2건',exact:true}).waitFor();
 await siteTwoSummary.getByText('조회 실패 · 건수를 확인하지 못했습니다.',{exact:true}).waitFor();
 assert.equal(await siteTwoSummary.getByRole('button').count(),0);
 await hqOverview.getByRole('button',{name:'← 현장 선택으로',exact:true}).click();
 assert.equal(await hqOverviewButton.evaluate(n=>n===document.activeElement),true);
 await hq.unroute(failSiteRead,failSite);
 // Add a second executive assignment for this synthetic run only. That site has an unreported record.
 for(const [person,role] of [[personas[0],'field'],[personas[2],'executive']]){
  await db.query('insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id) values($1,$2,$3)',[tenant,secondSite,person.id]);
  await db.query('insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role) values($1,$2,$3,$4)',[tenant,secondSite,person.id,role]);
 }
 const privateTitle='합성 미반영 북부 증빙';
 await runAction(personas[0],id(36),0,'submit',{site:secondSite,title:privateTitle,dueOn:'2026-12-12',category:'action',priority:'high',...attachment});
 const ceoAcross=await signIn(personas[2],true);
 const executiveButton=panel(ceoAcross).getByRole('button',{name:'경영진 현장별 요약 보기',exact:true});
 assert.equal(await panel(ceoAcross).getByRole('button',{name:'본사 현장별 요약 보기',exact:true}).count(),0);
 assert.equal(await panel(hq).getByRole('button',{name:'경영진 현장별 요약 보기',exact:true}).count(),0);
 await executiveButton.click();
 const executiveOverview=panel(ceoAcross).getByRole('region',{name:'경영진 현장별 보고 요약',exact:true});
 const publishedSummary=executiveOverview.getByRole('region',{name:'합성 현장 보고 요약',exact:true});
 const unpublishedSummary=executiveOverview.getByRole('region',{name:'합성 북부현장 보고 요약',exact:true});
 await publishedSummary.getByRole('button',{name:'보고된 결과 1건',exact:true}).waitFor();
 await publishedSummary.getByText(/최근 보고 반영/).waitFor();
 await unpublishedSummary.getByText('반영된 보고 없음',{exact:true}).waitFor();
 await unpublishedSummary.getByRole('button',{name:'보고된 결과 0건',exact:true}).waitFor();
 assert.equal(await executiveOverview.getByText(privateTitle,{exact:true}).count(),0);
 assert.equal(await executiveOverview.getByText(title,{exact:true}).count(),0);
 assert.equal(await executiveOverview.getByRole('button',{name:/검토 대기|기한 지남|원본/}).count(),0);
 const publishedDone=publishedSummary.getByRole('button',{name:'재점검 확인 1건',exact:true});
 await publishedDone.click();
 await panel(ceoAcross).getByText('위험성평가',{exact:true}).waitFor();
 assert.equal(await panel(ceoAcross).getByRole('group',{name:'업무 목록 필터'}).getByRole('button',{name:/재점검 확인.*1건/}).getAttribute('aria-pressed'),'true');
 await panel(ceoAcross).getByRole('button',{name:'← 이전 현장별 요약으로',exact:true}).click();
 assert.equal(await publishedDone.evaluate(n=>n===document.activeElement),true);
 await executiveOverview.getByRole('button',{name:'← 현장 선택으로',exact:true}).click();
 await ceoAcross.route(failSiteRead,failSite);
 await executiveButton.click();
 await unpublishedSummary.getByText('조회 실패 · 건수를 확인하지 못했습니다.',{exact:true}).waitFor();
 assert.equal(await unpublishedSummary.getByText('반영된 보고 없음',{exact:true}).count(),0);
 await executiveOverview.getByRole('button',{name:'← 현장 선택으로',exact:true}).click();
 assert.equal(await executiveButton.evaluate(n=>n===document.activeElement),true);
 await panel(field).getByRole('button',{name:'새 증빙 제출',exact:true}).click();
 await panel(field).getByLabel('업무 제목').fill('합성 전환 전 미제출');
 field.once('dialog',d=>{assert.match(d.message(),/복원할 수 없습니다/);return d.accept();});
 await field.getByRole('button',{name:/^Synthetic Alternate/}).click();
 await panel(field).getByRole('heading',{name:'운영 업무함은 열렸지만 내 배정이 없습니다'}).waitFor();
 assert.equal(await panel(field).getByLabel('업무 제목').count(),0);
 await field.getByRole('button',{name:/^Synthetic Co/}).click();
 await panel(field).getByRole('button',{name:/합성 현장 · 현장 관리자/}).click();
 await panel(field).getByRole('button',{name:'새 증빙 제출',exact:true}).click();
 assert.equal(await panel(field).getByLabel('업무 제목').inputValue(),'');
 await back(field).click();
 assert.deepEqual(errors,[]);
 await field.route('**/api/saas/access?resource=role-handoff',route=>route.fulfill({
   status:503,json:{ok:false,code:'HANDOFF_NOT_READY',message:'not active'}
 }));
 // Open a fresh company panel to trigger assignment discovery again.
   await field.reload();
   await field.getByLabel('이메일').fill('field@example.invalid');
   await field.getByLabel('비밀번호').fill('synthetic-test-password');
   await field.getByRole('button',{name:'로그인',exact:true}).click();
   await field.getByRole('button',{name:/Synthetic Co/}).click();
 await panel(field).getByRole('heading',{name:'운영 업무함 준비 중'}).waitFor();
 assert.equal(await panel(field).getByRole('button',{name:'새 증빙 제출'}).count(),0);
 assert.equal(await panel(field).getByText('운영 시작 전 확인',{exact:true}).count(),0);
 let readiness='disabled';
 await hq.route('**/api/saas/access?resource=role-handoff',route=>{
   if(readiness==='assigned')return route.fallback();
   if(readiness==='empty')return route.fulfill({json:{ok:true,result:{sites:[]}}});
   const disabled=readiness==='disabled';
   return route.fulfill({status:503,json:{ok:false,code:disabled?'HANDOFF_NOT_READY':'HANDOFF_UNAVAILABLE',message:disabled?'꺼짐':'증빙 저장소를 확인할 수 없습니다.'}});
 });
 await hq.reload();
 await hq.getByLabel('이메일').fill('hq@example.invalid');
 await hq.getByLabel('비밀번호').fill('synthetic-test-password');
 await hq.getByRole('button',{name:'로그인',exact:true}).click();
 await hq.getByRole('button',{name:/Synthetic Co/}).click();
 await panel(hq).getByRole('heading',{name:'운영 업무함 준비 중'}).waitFor();
 await panel(hq).getByText('운영 시작 전 확인',{exact:true}).click();
 await panel(hq).getByText('활성화 전',{exact:true}).waitFor();
 await panel(hq).getByText('확인되지 않음',{exact:true}).waitFor();
 await panel(hq).getByText('PSI_ROLE_HANDOFF_ENABLED=true',{exact:true}).waitFor();
 readiness='error';
 await panel(hq).getByRole('button',{name:'다시 확인',exact:true}).click();
 await panel(hq).getByText('확인 실패',{exact:true}).waitFor();
 assert.equal(await panel(hq).getByRole('heading',{name:/운영 업무함은 열렸지만/}).count(),0);
 readiness='empty';
 await panel(hq).getByRole('button',{name:'현장 다시 불러오기',exact:true}).click();
 await panel(hq).getByRole('heading',{name:'운영 업무함은 열렸지만 내 배정이 없습니다'}).waitFor();
 await panel(hq).getByText('활성화 확인',{exact:true}).waitFor();
 await panel(hq).getByText('배정된 현장 없음',{exact:true}).waitFor();
 readiness='assigned';
 await panel(hq).getByRole('button',{name:'배정 다시 확인',exact:true}).click();
 await panel(hq).getByText('2개 현장 조회됨',{exact:true}).waitFor();
 await panel(hq).getByRole('button',{name:'합성 현장 · 본사 관리자',exact:true}).waitFor();
 // An older report beyond the 100-event read window must not appear as never published.
 const longCase=id(81);
 await db.query(`insert into public.psi_role_handoff_cases
   (tenant_id,site_id,id,category,priority,title,due_on,created_by,state,revision)
   values($1,$2,$3,'risk','normal','합성 장기 이력','2026-12-28',$4,'submitted',102)`,[tenant,siteId,longCase,fieldId]);
 await db.query(`insert into public.psi_role_handoff_events (tenant_id,site_id,case_id,revision,action,state,actor,note)
   select $1,$2,$3,n,case when n=1 then 'submit' when n=2 then 'report' when mod(n,2)=1 then 'return' else 'resubmit' end,
     case when n>2 and mod(n,2)=1 then 'returned' else 'submitted' end,
     case when n=1 or (n>2 and mod(n,2)=0) then $4::uuid else $5::uuid end,'합성 장기 이력 시험'
   from generate_series(1,102) n`,[tenant,siteId,longCase,fieldId,hqId]);
 await db.query(`insert into public.psi_role_handoff_reports
   (tenant_id,site_id,case_id,revision,category,priority,state,due_on)
   values($1,$2,$3,2,'risk','normal','submitted','2026-12-28')`,[tenant,siteId,longCase]);
 await refresh(hq,personas[1]);
 await panel(hq).getByRole('button',{name:/합성 장기 이력/}).click();
 await reportStatus.getByText('최근 이력만으로 마지막 보고를 확인할 수 없습니다',{exact:true}).waitFor();
 await hq.setViewportSize({width:320,height:800});
 assert.equal(await reportStatus.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
 assert.equal(await reportStatus.getByText('보고 없음',{exact:true}).count(),0);
 await hq.setViewportSize({width:1440,height:800});
 await back(hq).click();
 await hqOverviewButton.click();
 const initialSummary=siteOneSummary.getByRole('button',{name:/^최초 증빙 검토/});
 await initialSummary.waitFor();
 const revokedSiteRead=url=>url.pathname==='/api/saas/access'&&url.searchParams.get('resource')==='role-handoff'&&url.searchParams.get('site')===siteId;
 await hq.route(revokedSiteRead,route=>route.fulfill({status:403,json:{ok:false,code:'HANDOFF_FORBIDDEN',message:'Synthetic assignment removed'}}));
 await initialSummary.click();
 await panel(hq).getByRole('alert').getByText('Synthetic assignment removed',{exact:true}).waitFor();
 assert.equal(await returnHqOverview.count(),0,'a revoked assignment cannot restore the cached summary');
 assert.equal(await retrySite(hq).count(),0,'authorization loss does not offer a generic retry');
 assert.equal(await hqOverview.count(),0);

 const {verifySiteReplies}=await import('./verify-site-replies.mjs');
 await verifySiteReplies({db,id,tenant,signIn,personas,siteId,secondSite,transport,origin});
 assert.deepEqual(errors,[]);
 console.log('PASS: three separate browser accounts use a shared disposable SQL database; safe recovery is verified without duplicate POST side effects.');
}finally{
 await browser.close();await db.close();await new Promise(resolve=>server.httpServer.close(resolve));
}

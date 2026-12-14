import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';

export async function verifySiteReplies({db,id,tenant,signIn,personas,siteId,secondSite,transport,origin}){
 const output='artifacts/audit/browser/site-replies';
 await mkdir(output,{recursive:true});
 await db.exec(await readFile('supabase/releases/site_replies.sql','utf8'));
 const [field,hq,ceo]=personas;
 const assign=async (s,u)=>{
  await db.query('insert into public.psi_tenant_site_memberships(tenant_id,site_id,user_id) values($1,$2,$3) on conflict do nothing',[tenant,s,u.id]);
  await db.query("insert into public.psi_role_handoff_assignments(tenant_id,site_id,user_id,work_role) values($1,$2,$3,$4) on conflict do nothing",[tenant,s,u.id,u.assignment]);
 };
 const sourceId=id(941),targets=[secondSite];
 for(const [i,name] of ['서관','남문','중앙','수변','신관'].entries()){
  const s=id(951+i);
  targets.push(s);
  await db.query("insert into public.psi_tenant_sites(tenant_id,id,name) values($1,$2,$3)",[tenant,s,name+' 현장']);
 }
 for(const s of targets){
   await assign(s,hq);await assign(s,ceo);
 }
 await assign(secondSite,field);
 const jpg=Buffer.from([255,216,255,224,0]).toString('base64');
 const act=(u,b)=>transport(u,'POST',new URL(origin),{note:'합성 검토 근거',...b});
 const submit=(site,caseId,title)=>act(field,{site,id:caseId,action:'submit',revision:0,category:'action',priority:'normal',title,dueOn:'2099-12-19',media:'image/jpeg',base64:jpg});
 const prompt='서관 2층 위치 표지 확인';
 await submit(siteId,sourceId,'위치 표지 누락 사례');
 await act(hq,{site:siteId,id:sourceId,action:'confirm',revision:1});
 const office=await signIn(hq,false,true);
 const app=p=>p.locator('.sr-app');
 const button=(p,name)=>app(p).getByRole('button',{name,exact:!name.endsWith('열기')});
 const click=async(p,name)=>button(p,name).click();
 const shot=async(p,name)=>{
   await p.waitForTimeout(160);
   await p.screenshot({path:output+'/'+name+'.png',fullPage:true});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+name);
 };
 const task=async(p,name,note,file)=>{
   await app(p).locator('textarea').fill(note);
   if(file)await app(p).locator('input[type=file]').setInputFiles(file);
   await click(p,name);
   await app(p).locator('.sr-ok').waitFor();
 };
 try{
  await click(office,'+ 확인 요청');
  await app(office).getByLabel('최초 보고 현장').selectOption(siteId);
  await app(office).getByLabel(/검토한 사례/).selectOption(sourceId);
  await app(office).locator('textarea').fill(prompt);
  await app(office).locator('input[type=date]').fill('2099-12-19');
  for(const input of await app(office).getByRole('checkbox').all())await input.check();
  await click(office,'현장에 확인 요청');
  await app(office).locator('.sr-card').waitFor();
  assert.equal(await app(office).locator('.sr-sites button').count(),6);
  const targetRows=(await transport(hq,'GET',new URL(origin+'/?resource=site-replies'))).result.rows;
  const others=targetRows.filter(r=>r.site_id!==secondSite);
  for(const r of others.slice(0,4)){
   await assign(r.site_id,field);
   const ref={site:r.site_id,id:r.id};
   await submit(r.site_id,r.id,prompt);
   if(r!==others[3]){
     await act(hq,{...ref,action:'confirm',revision:1});
     await act(field,{...ref,action:'submit_recheck',revision:2,media:'image/jpeg',base64:jpg});
     await act(hq,{...ref,action:'confirm_recheck',revision:3});
   }
   await db.query('update public.psi_role_handoff_assignments set active=false where site_id=$1 and user_id=$2',[r.site_id,field.id]);
  }
  await click(office,'새로고침');
  await office.waitForFunction(()=>document.querySelector('.sr-count strong')?.textContent==='3');
  const selectSite=async()=>app(office).locator('.sr-sites button').filter({hasText:'합성 북부현장'}).click();
  await selectSite();
  assert.equal((await app(office).locator('.sr-count strong').innerText()).trim(),'3');
  await shot(office,'brief');
  await click(office,'요청과 자료 열기');
  await task(office,'회신 다시 요청','위치와 점검 부위가 함께 보이게 촬영해 주세요.');
  const worker=await signIn(field,true,true);
  await app(worker).locator('.sr-card').waitFor();
  assert.equal(await app(worker).locator('.sr-orbit button').count(),1);
  assert.match(await app(worker).locator('.sr-card').innerText(),/합성 북부현장/);
  assert.doesNotMatch(await app(worker).innerText(),/중앙 현장|수변 현장|남문 현장|신관 현장/);
  await shot(worker,'field-320');
  await worker.setViewportSize({width:390,height:844});
  await shot(worker,'field');
  await click(worker,'요청과 자료 열기');
  const picture=async label=>({name:'example.png',mimeType:'image/png',buffer:Buffer.from(await worker.evaluate(text=>{
    const c=document.createElement('canvas');c.width=640;c.height=360;
    const ctx=c.getContext('2d');ctx.fillStyle='#c9dfe3';ctx.fillRect(0,0,640,360);ctx.fillStyle='#315865';
    for(const x of [70,520])ctx.fillRect(x,0,22,360);
    for(const y of [100,205,288])ctx.fillRect(0,y,640,24);
    ctx.fillStyle='#065950';ctx.fillRect(300,45,240,105);ctx.fillStyle='white';ctx.font='bold 44px sans-serif';ctx.fillText(text,324,113);
    return c.toDataURL().split(',')[1]
  },label),'base64')});
  await app(worker).locator('textarea').fill('합성 자료 최초 첨부');
  await app(worker).locator('input[type=file]').setInputFiles(await picture('E'));
  await worker.context().setOffline(true);
  await app(worker).getByText(/오프라인 · 전송하지/).waitFor();
  assert.ok(await button(worker,'현장 회신 제출').isDisabled());
  await click(worker,'기기 저장');
  await app(worker).getByText(/기기에만 저장/).waitFor();
  await click(worker,'불러오기');
  await worker.context().setOffline(false);
  const beforeReply=await db.query("select count(*)::int as n from public.psi_role_handoff_events where site_id=$1",[secondSite]);
  await click(worker,'현장 회신 제출');
  await click(worker,'같은 번호로 접수 확인');
  await app(worker).getByText(/서버 기록이 변경됐습니다/).waitFor();
  const afterReply=await db.query("select count(*)::int as n from public.psi_role_handoff_events where site_id=$1",[secondSite]);
  assert.equal(afterReply.rows[0].n,beforeReply.rows[0].n+1);
  await click(worker,'회신 목록으로');
  async function work(p){
   await click(p,'새로고침');if(p===office)await selectSite();
   await click(p,'요청과 자료 열기');
  }
  await work(office);await task(office,'보완 요청','층 표지가 보이게 다시 촬영해 주세요.');
  await work(worker);await task(worker,'보완 자료 제출','층 표지 포함',await picture('E / 2F'));
  await work(office);await app(office).locator('.sr-image').nth(1).waitFor();
  await shot(office,'compare');
  await task(office,'검토 확인 · 재점검 요청','구도 대조 완료');
  await work(worker);await task(worker,'재점검 증빙 제출','현장 확인',await picture('E / 2F'));
  await work(office);await task(office,'재점검 확인','재확인 근거 검토 완료');
  await selectSite();
  assert.equal(await app(office).locator('.sr-count strong').innerText(),'4');
  await click(office,'증빙 기록 열기');
  await app(office).locator('summary').click();
  const save=office.waitForEvent('download');await click(office,'이 현장 본사용 ZIP');
  const archive=await readFile(await (await save).path());
  assert.equal(archive.readUInt32LE(),0x04034b50);
  assert.ok(archive.includes(Buffer.from('history.json'))&&archive.includes(Buffer.from('sha256')));
  await task(office,'경영진에 결과 반영','본사 보고');
  const executive=await signIn(ceo,false,true);
  await app(executive).locator('.sr-card').waitFor();
  assert.doesNotMatch(await app(executive).innerText(),/서관 2층|보완 자료|촬영해 주세요/);
  assert.equal(await app(executive).locator('.sr-sites button').count(),1);
  await shot(executive,'report');
  console.log('PASS seven sites, independent receipt, recheck, ZIP and restricted executive report');
 }catch(e){console.error((await app(office).innerText()).slice(-450));throw e}
}

import React, {useEffect, useState} from 'react';
import {PsiBrandMark} from '../shared/BrandPhilosophyLogo';
import {PsiOrb} from '../shared/PsiOrb';
import {PsiShiftCapture} from './PsiShiftCapture';
import {shiftQueue,shiftDay,handoverText,lanes,type ShiftLane,type ShiftTask,type Destination} from '../../utils/psiShiftQueue';
import './PsiShift.css';
import {buildFocusTasks} from '../../utils/siteFocus';
import {useSiteFocus} from '../nexus/SiteFocus';
import {scopeNexusWorkspaceData,readAiInvestigations,readHqVisitPlans,NEXUS_HQ_LOOP_UPDATED_EVENT} from '../../utils/nexusHqCommandLoop';
import {readNexusPipelineCases, NEXUS_PIPELINE_UPDATED_EVENT} from '../../utils/nexusQuickPipeline';
import {readEquipmentPhotoSubmissions, NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT} from '../../utils/nexusEquipmentPhotoReport';
import {readExecutiveTrainingCampaigns, NEXUS_CEO_TRAINING_UPDATED_EVENT} from '../../utils/nexusExecutiveTrainingPipeline';
import {readManagedNexusSites, NEXUS_SITE_MASTER_UPDATED_EVENT} from '../../utils/nexusSiteRegistry';
import {readNexusOfflineQueue, NEXUS_OFFLINE_QUEUE_UPDATED_EVENT} from '../../utils/nexusOfflineQueue';
import type {FieldFlowNavigate} from '../../config/psiFieldFlow';

export type HomeLaunch = {kind:Destination; id?:string} | {kind:'orb'|'training'|'stats'};
type Props = {quick:boolean; onQuickOpen:()=>void; role:'hq'|'field'; siteId?:string; open:(to:HomeLaunch)=>void; selectSite:(site:string)=>void; navigate:FieldFlowNavigate};
const events = [NEXUS_HQ_LOOP_UPDATED_EVENT,'storage','focus','online','offline',NEXUS_PIPELINE_UPDATED_EVENT,
  NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT,NEXUS_CEO_TRAINING_UPDATED_EVENT,NEXUS_SITE_MASTER_UPDATED_EVENT,NEXUS_OFFLINE_QUEUE_UPDATED_EVENT];

function snapshot(role:Props['role'], siteId?:string) {
  const field = role==='field';
  const active = readManagedNexusSites(false);
  const scope = siteId || (field ? active[0]?.siteId : undefined);
  if ((field || scope) && !active.some(s=>s.siteId===scope)) return null;
  const data = scopeNexusWorkspaceData({workspaceRole:role,assignedFieldSiteId:scope,selectedSiteId:scope,
    pipelineCases:readNexusPipelineCases(),equipmentReports:readEquipmentPhotoSubmissions(),
    trainingCampaigns:readExecutiveTrainingCampaigns(),visitPlans:readHqVisitPlans(),investigations:readAiInvestigations()});
  const day=shiftDay();
  const tasks=shiftQueue(data,active,field,day);
  const focusRows=buildFocusTasks(data,active,field,day);
  const matches=(row:{siteId?:string})=>!!row.siteId&&(!scope||scope===row.siteId)&&active.some(s=>s.siteId===row.siteId);
  const photos=data.equipmentReports.filter(matches).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
  const answer=photos.find(p=>field ? p.status==='hq_verified_for_ceo'||p.status==='reported_to_ceo' : !!p.resubmittedAt&&p.status==='submitted_to_hq');
  const pending=readNexusOfflineQueue().filter(x=>matches(x)&&x.status!=='synced').length;
  const caseIds=new Set(data.pipelineCases.filter(matches).map(c=>c.caseId));
  const training=data.trainingCampaigns.filter(c=>c.sourcePipelineCaseId&&caseIds.has(c.sourcePipelineCaseId))
    .reduce((sum,c)=>sum+Math.max(0,c.targetWorkers-c.confirmedSignatures),0);
  const site=active.find(s=>s.siteId===scope);
  return {active,site,day,tasks,focusRows,training,photos,answer,pending,online:navigator.onLine,
    scopeName:site?.siteName||'전체 현장',time:new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false})};
}

export function ReviewBadge({siteId}:{siteId?:string}){
  const [count,update]=useState(()=>snapshot('hq',siteId)?.tasks.length??0);
  useEffect(()=>{
    const read=()=>update(snapshot('hq',siteId)?.tasks.length??0);
    read();events.forEach(e=>window.addEventListener(e,read));
    return ()=>events.forEach(e=>window.removeEventListener(e,read));
  },[siteId]);
  return count>0?<span aria-hidden="true" className="shift-count">{count>99?'99+':count}</span>:null;
}

export const PsiDaily: React.FC<Props> = ({role,siteId,open,navigate,selectSite,quick,onQuickOpen}) => {
  const [data,setData]=useState(()=>snapshot(role,siteId));
  const [filter,pick]=useState<ShiftLane|'all'>('all');
  const [limit,show]=useState(4);
  const [receipt,setReceipt]=useState<{id:string;queued:boolean}|null>(null);
  const [message,notify]=useState('');
  const handover=React.useRef<HTMLDialogElement>(null);
  const go=(task:ShiftTask)=>open({kind:task.kind,id:task.id});
  const focus=useSiteFocus({siteId:data?.site?.siteId||'',field:role==='field',sites:data?.active||[],
    rows:data?.focusRows||[],select:selectSite,go,records:()=>navigate('ocr-analysis')});
  useEffect(()=>{
    const read=()=>setData(snapshot(role,siteId));
    const timer=window.setInterval(read,60000);
    events.forEach(e=>window.addEventListener(e,read));
    return ()=>{window.clearInterval(timer);events.forEach(e=>window.removeEventListener(e,read));};
  },[role,siteId]);
  if(!data)return <div role="status">현장 범위를 다시 확인해 주세요. {role==='hq'&&<button type="button" onClick={()=>selectSite('')}>전체 현장 보기</button>}</div>;
  const {site,active,tasks,day,photos,answer,pending,training,scopeName,online,time}=data;
  const field=role==='field';
  const first=tasks[0];
  const count=(l:ShiftLane)=>tasks.filter(t=>t.lane===l).length;
  const list=filter==='all'?(focus.pins?tasks:tasks.slice(1)):tasks.filter(t=>t.lane===filter);
  const report=handoverText(day,site?.shortLabel||scopeName,tasks,pending,field);
  const summary=first?first.context:training?'미서명 '+training+'명':field?'필요한 점검을 바로 시작하세요.':'현재 기기에 연결된 업무 기준';
  const choose=(lane:ShiftLane|'all')=>{pick(lane);show(4);};
  const bySite=active.map(s=>({...s,total:tasks.filter(t=>t.siteId===s.siteId).length,
    stopped:tasks.filter(t=>t.siteId===s.siteId&&t.lane==='stopped').length,
    late:tasks.filter(t=>t.siteId===s.siteId&&t.lane==='late').length}))
    .sort((a,b)=>b.stopped-a.stopped||b.late-a.late||b.total-a.total);
  return <section className="psi-daily no-print" data-focused={!!focus.pins} aria-label="오늘의 우선 업무" data-role={role}>
    <header><PsiBrandMark decorative variant="monochrome" className="psi-day-logo"/>
      {field?<strong>{site?.shortLabel}</strong>:<select aria-label="업무 현장 선택" value={site?.siteId||''} onChange={e=>selectSite(e.currentTarget.value)}>
        <option value="">본사 · 전체 현장</option>
        {active.map(s=><option key={s.siteId} value={s.siteId}>{s.shortLabel}</option>)}
      </select>}
      <span className="sf-updated" data-online={online}>{online?'기기 조회 '+time:'오프라인'}</span>
    </header>
    <div className="psi-day-grid">
      <div className="shift-main">
        {focus.panel}
        {focus.pins?focus.hero:<>
        {!!focus.alerts.length&&focus.dailyTools}
        <div className="psi-day-focus" data-priority={first?.lane}>
          <PsiOrb/>
          <small>{first ? lanes[first.lane]+' · '+count(first.lane)+'건':field?'현장 업무':'본사 검토'}</small>
          <h2>{first?.title||(training?'교육 서명 확인':'대기 업무 없음')}</h2>
          <p>{!field&&first?first.site+' · ':''}{summary}</p>
          <button type="button" onClick={()=>first?go(first):training?open({kind:'training'}):field?navigate('safety-compliance-hub','inspection-photo'):open({kind:'stats'})}>
            {first?.action||(training?'교육 현황 열기':field?'사진점검 시작':'현장별 통계 열기')}<span aria-hidden="true">→</span></button>
        </div></>}
        <div className="shift-tools">
          {field&&site?<PsiShiftCapture key={site.siteId} site={site} quick={quick} onQuickOpen={onQuickOpen} saved={(id,queued)=>{setReceipt({id,queued});choose('all');}}/>:
            <button type="button" onClick={()=>open({kind:'stats'})}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18M6 15v-4m6 4V4m6 11V8"/></svg>현장 비교</button>}
          <button type="button" onClick={()=>open({kind:'photo',id:field?undefined:tasks.find(t=>t.lane==='photo')?.id})}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM9 8h6m-6 5 2 2 4-4"/></svg>{field?'장비 점검':'사진 검토'}</button>
          <button type="button" onClick={()=>{notify('');handover.current?.showModal();}}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h17l-5-5M21 16H4l5 5"/></svg>{field?'교대 인계':'현황 요약'}</button>
        </div>
        {receipt&&<div className="shift-receipt" role="status"><span>{receipt.queued?'기기에 저장 · 접수 확인 필요':'기기에만 저장 · 대기열 등록 실패'}</span>
          <button type="button" onClick={()=>open({kind:'cases',id:receipt.id})}>기록 열기</button></div>}
        {focus.pins&&<button type="button" className="sf-monthly" onClick={()=>navigate('ocr-analysis')}>월간 평가 기록 ↗</button>}
        {!focus.pins&&<div className="sf-intro">
          {!focus.alerts.length&&focus.dailyTools}
          {focus.actions}
        </div>}
        {!field&&!site&&<div className="shift-sites">
          <h3>현장별 확인 순서</h3>
          {bySite.slice(0,5).map(s=><button type="button" key={s.siteId} onClick={()=>selectSite(s.siteId)}>
            <span>{s.shortLabel}</span>{s.stopped>0?<em>중지 {s.stopped}</em>:s.late>0?<em>기한 초과 {s.late}</em>:null}<b>{s.total}건 ›</b></button>)}
        </div>}
      </div>
      <div className="shift-inbox">
        <div className="shift-head"><h3>{field?'내 현장 업무':'본사 검토함'} <b>{tasks.length}</b></h3>
          <span>{site?.isDefaultSeed?'예시 현장':!site&&active.some(s=>s.isDefaultSeed)?'예시 현장 포함':'기기 기록'}</span>
        </div>
        <div className="shift-filters" role="group" aria-label="업무 분류">
          <button type="button" aria-pressed={filter==='all'} onClick={()=>choose('all')}>전체</button>
          {(Object.keys(lanes) as ShiftLane[]).filter(k=>count(k)||filter===k).map(k=>
            <button type="button" key={k} data-lane={k} aria-pressed={filter===k} onClick={()=>choose(k)}>{lanes[k]} {count(k)}</button>)}
        </div>
        <div className="shift-rows">
          {list.slice(0,limit).map(t=><button type="button" className="shift-row" data-lane={t.lane} key={t.kind+t.id} onClick={()=>go(t)}>
            <i aria-hidden="true"/><span><strong>{t.title}</strong><small>{field?'':t.site+' · '}{t.context}</small></span><b aria-hidden="true">›</b>
          </button>)}
          {!list.length&&<p>{!tasks.length?'새로 확인할 조치·사진·조사·순회가 없습니다.':filter==='all'?'우선 업무 외에 남은 일이 없습니다.':'해당 업무가 없습니다.'}</p>}
        </div>
        {list.length>limit&&<button type="button" className="shift-more" onClick={()=>show(n=>n+8)}>남은 업무 {list.length-limit}건 더 보기</button>}
        <div className="psi-day-list">
          {training>0&&<button type="button" onClick={()=>open({kind:'training'})}><span>미서명 {training}명</span><strong>교육 현황</strong></button>}
          {answer&&answer.submissionId!==first?.id&&<button type="button" onClick={()=>open({kind:'photo',id:answer.submissionId})}><span>{field?'검토 결과':'보완 도착'}</span><strong>{answer.equipmentLabel}</strong></button>}
          <button type="button" onClick={()=>open({kind:'cases'})}><span>조치 이력</span><strong>조치와 재확인</strong></button>
          <button type="button" onClick={()=>open({kind:'photo',id:photos[0]?.submissionId})}><span>{photos.length}건</span><strong>점검 사진 전체</strong></button>
          <button type="button" onClick={()=>open({kind:'orb'})}><span>현장 보기</span><strong>퓨어오브 열기</strong></button>
        </div>
      </div>
    </div>
    <dialog ref={handover} className="shift-sheet shift-summary" aria-label="업무 요약">
      <header><h2>{field?'교대 인계':'본사 현황 요약'}</h2><button type="button" onClick={()=>handover.current?.close()}>닫기</button></header>
      <pre>{report}</pre>
      <p>개인 이름·사진·사고 본문은 포함하지 않습니다. 복사해도 업무 상태는 바뀌지 않습니다.</p>
      <footer><span role="status">{message}</span>
        <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(report);notify('복사했습니다.');}catch{notify('위 내용을 길게 눌러 복사하세요.');}}}>요약 복사</button>
      </footer>
    </dialog>
    <a className="psi-replies-link" href="/saas/access?workspace=replies" target="_blank" rel="noopener noreferrer">기업 현장 회신함 <span>↗</span></a>
    <div className="psi-day-receipt">
      <span>{pending?'동기화 확인 필요 '+pending+'건':'이 기기의 기록 기준'}</span>
      <a href="/saas/access?workspace=handoff" rel="noopener noreferrer" target="_blank">기업 계정 접수 확인 ↗</a>
    </div>
  </section>;
}

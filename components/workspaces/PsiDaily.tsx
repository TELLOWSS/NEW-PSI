import React, {useEffect, useState} from 'react';
import {PsiBrandMark} from '../shared/BrandPhilosophyLogo';
import {PsiOrb} from '../shared/PsiOrb';
import {scopeNexusWorkspaceData} from '../../utils/nexusHqCommandLoop';
import {readNexusPipelineCases, NEXUS_PIPELINE_UPDATED_EVENT} from '../../utils/nexusQuickPipeline';
import {readEquipmentPhotoSubmissions, NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT} from '../../utils/nexusEquipmentPhotoReport';
import {readExecutiveTrainingCampaigns, NEXUS_CEO_TRAINING_UPDATED_EVENT} from '../../utils/nexusExecutiveTrainingPipeline';
import {readManagedNexusSites, NEXUS_SITE_MASTER_UPDATED_EVENT} from '../../utils/nexusSiteRegistry';
import {readNexusOfflineQueue, NEXUS_OFFLINE_QUEUE_UPDATED_EVENT} from '../../utils/nexusOfflineQueue';
import type {FieldFlowNavigate} from '../../config/psiFieldFlow';

export type HomeLaunch = {kind:'photo'; id?:string} | {kind:'orb'} | {kind:'cases';id?:string};
type Props = {role:'hq'|'field'; siteId?:string; open:(to:HomeLaunch)=>void; navigate:FieldFlowNavigate};
const events = ['storage','focus','online','offline',NEXUS_PIPELINE_UPDATED_EVENT,
  NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT,NEXUS_CEO_TRAINING_UPDATED_EVENT,NEXUS_SITE_MASTER_UPDATED_EVENT,NEXUS_OFFLINE_QUEUE_UPDATED_EVENT];

function snapshot(role:Props['role'], siteId?:string) {
  const field = role==='field';
  const active = readManagedNexusSites(false);
  const scope = siteId || (field ? active[0]?.siteId : undefined);
  if ((field || scope) && !active.some(s=>s.siteId===scope)) return null;
  const data = scopeNexusWorkspaceData({workspaceRole:role,assignedFieldSiteId:scope,selectedSiteId:scope,
    pipelineCases:readNexusPipelineCases(),equipmentReports:readEquipmentPhotoSubmissions(),
    trainingCampaigns:readExecutiveTrainingCampaigns(),visitPlans:[],investigations:[]});
  const matches = (x:{siteId?:string}) => !scope || x.siteId===scope;
  const cases = data.pipelineCases.filter(c=>matches(c) && c.status!=='closed')
    .sort((a,b)=>Number(!!b.stopWorkFlag)-Number(!!a.stopWorkFlag)||(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));
  const photos = data.equipmentReports.filter(matches).sort((a,b)=> (b.updatedAt||'').localeCompare(a.updatedAt||''));
  const mine = photos.filter(p=>p.status===(field?'revision_requested_hq':'submitted_to_hq'));
  const pending = readNexusOfflineQueue().filter(x=>matches(x)&&x.status!=='synced');
  const answer = photos.find(p=>field ? p.status==='hq_verified_for_ceo'||p.status==='reported_to_ceo' : !!p.resubmittedAt && p.status==='submitted_to_hq');
  const training = data.trainingCampaigns.reduce((sum,c)=>sum + Math.max(0,c.targetWorkers-c.confirmedSignatures),0);
  return {cases,photos,mine,pending,answer,training,scopeName:data.activeSiteMeta?.siteName || '전체 현장',
    online:navigator.onLine, time:new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false})};
}

export const PsiDaily: React.FC<Props> = ({role,siteId,open,navigate}) => {
  const [data,setData]=useState(()=>snapshot(role,siteId));
  useEffect(()=>{
    const read=()=>setData(snapshot(role,siteId));
    events.forEach(e=>window.addEventListener(e,read));
    return ()=>events.forEach(e=>window.removeEventListener(e,read));
  },[role,siteId]);
  if (!data) return <p role="status">현장 범위를 다시 확인해 주세요.</p>;
  const {cases,photos,mine,pending,answer,training,scopeName,online,time}=data;
  const field=role==='field';
  const task=cases[0];
  const photo=mine.at(-1);
  const urgent=task?.stopWorkFlag;
  const review=field?'사진 보완':'사진 검토';
  const priority=!!task && (urgent || !photo || (!!task.dueDate && task.dueDate<=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})));
  const title=priority ? task.locationLabel : photo ? photo.equipmentLabel : training ? '교육 서명 확인' : '새로 확인할 일이 없습니다';
  const caption=priority ? [task.assignee,task.dueDate && task.dueDate+'까지'].filter(Boolean).join('  /  ')
    : photo ? (field?photo.hqReviewNote:photo.siteName) : training ? '미서명 '+training+'명' : '점검 사진과 조치 기록 기준';
  const label=priority ? '미결 조치 열기' : photo ? (field?'보완 요청 열기':'검토 사진 열기') : training ? '교육 현황 열기' : '점검 사진 기록';
  const run=()=>priority ? open({kind:'cases', id:task.caseId}) : photo ? open({kind:'photo',id:photo.submissionId})
    : training ? navigate('education-return','education-feedback') : navigate('safety-compliance-hub','inspection-photo');
  return <section className="psi-daily no-print" aria-label="오늘의 우선 업무">
    <header><PsiBrandMark decorative variant="monochrome" className="psi-day-logo"/><strong>{scopeName}</strong>
      <span>{online ? '기기 조회 '+time : '오프라인'}</span></header>
    <div className="psi-day-grid">
      <div className="psi-day-focus">
        <PsiOrb/>
        <small>{urgent?'작업중지 표시 확인':priority?'기한 확인':photo?review+'  /  '+mine.length+'건':'오늘의 업무'}</small>
        <h2>{title}</h2><p>{caption}</p>
        <button type="button" onClick={run}>{label}<span aria-hidden="true">→</span></button>
      </div>
      <div className="psi-day-list">
        <button type="button" onClick={()=>open({kind:'photo',id:photo?.submissionId})}><span>{field?'보완 요청':'검토 대기'} {mine.length}건</span><strong>점검 사진 {photos.length}건</strong></button>
        <button type="button" onClick={()=>open({kind:'cases',id:task?.caseId})}><span>미결 {cases.length}건</span><strong>조치와 재확인</strong></button>
        {answer && <button type="button" onClick={()=>open({kind:'photo',id:answer.submissionId})}><span>{field?'검토 결과':'보완 도착'}</span><strong>{answer.equipmentLabel}</strong></button>}
        <button type="button" onClick={()=>open({kind:'orb'})}><span>현장 보기</span><strong>퓨어오브 열기</strong></button>
      </div>
    </div>
    <a className="psi-replies-link" href="/saas/access?workspace=replies" target="_blank" rel="noopener noreferrer">기업 현장 회신함 <span>↗</span></a>
    <div className="psi-day-receipt">
      <span>{pending.length?'동기화 확인 필요 '+pending.length+'건':'이 기기의 기록 기준'}</span>
      <a href="/saas/access?workspace=handoff" rel="noopener noreferrer" target="_blank">기업 계정 접수 확인 ↗</a>
    </div>
  </section>;
}

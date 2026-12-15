import type {scopeNexusWorkspaceData} from './nexusHqCommandLoop';
import type {NexusManagedSite} from './nexusSiteRegistry';

type Scope=ReturnType<typeof scopeNexusWorkspaceData>;
export type ShiftLane='stopped'|'late'|'photo'|'approval'|'work'|'visit';
export type Destination='cases'|'photo'|'investigation'|'visit';
export type ShiftTask={
  siteId:string; site:string; id:string; kind:Destination; lane:ShiftLane;
  title:string; action:string; context:string; date:string; weight:number;
};
export const lanes:Record<ShiftLane,string>={
  stopped:'작업중지', late:'기한 초과', photo:'장비 사진', approval:'사고조사', work:'조치·인계', visit:'순회점검',
};
export function shiftDay(now=new Date()){
  return new Date(now.getTime()+9*3600000).toISOString().slice(0,10);
}

// Only explicit, active site IDs enter the daily queue. Keep free text and identities off the home screen.
export function shiftQueue(data:Scope, sites:readonly Pick<NexusManagedSite,'siteId'|'shortLabel'>[],field:boolean,day:string){
  const active=new Map(sites.filter(s=>!data.effectiveSiteId||s.siteId===data.effectiveSiteId).map(s=>[s.siteId,s.shortLabel]));
  const tasks:ShiftTask[]=[];
  const add=(siteId:string|undefined,task:Omit<ShiftTask,'siteId'|'site'>)=>{
    if(siteId && active.has(siteId)) tasks.push({...task,siteId,site:active.get(siteId)!});
  };
  for(const row of data.pipelineCases){
    if(row.status==='closed')continue;
    const date=row.dueDate||'';
    const late=!!date&&date<day;
    const status=row.status==='handover_pending'?'교대 인계':row.status==='recheck_pending'?'재점검':'시정조치';
    const lane=row.stopWorkFlag?'stopped':late?'late':'work';
    const title=row.stopWorkFlag?'작업중지 확인':row.hqDirectiveNote?'본사 지시 확인':status+(late?' 기한 초과':' 확인');
    add(row.siteId,{id:row.caseId,kind:'cases',lane,title,action:'미결 조치 열기',date,
      weight:row.stopWorkFlag?0:late?1:row.hqDirectiveNote?2:date===day?3:8,
      context:[row.matchedCaseCode,date===day?'오늘까지':date?date+'까지':'기한 미지정',row.stopWorkFlag&&row.hqDirectiveNote?'본사 지시':''].filter(Boolean).join(' · ')});
  }
  for(const row of data.equipmentReports){
    if(row.status!==(field?'revision_requested_hq':'submitted_to_hq'))continue;
    add(row.siteId,{id:row.submissionId,kind:'photo',lane:'photo',title:row.equipmentLabel,
      context:(field?'본사 보완 요청':row.resubmittedAt?'보완 도착':'검토 대기')+' · 사진 '+(1+(row.partPhotos?.length||0))+'장',
      action:field?'보완 요청 열기':'검토 사진 열기',date:row.updatedAt||row.createdAt,weight:field||row.resubmittedAt?5:6});
  }
  for(const row of data.investigations){
    if(row.status!==(field?'revision_requested':'ai_draft_pending_hq'))continue;
    add(row.siteId,{id:row.investigationId,kind:'investigation',lane:'approval',
      title:field?'사고조사 보완':'사고조사 검토',context:'상세 가림 · '+row.matchedReferenceCode,
      action:'조사함 열기',date:row.updatedAt||row.createdAt,weight:4});
  }
  for(const row of data.visitPlans){
    if(row.status==='action_issued_closed'||(field&&row.fieldAcknowledgedAt))continue;
    add(row.siteId,{id:row.visitId,kind:'visit',lane:'visit',date:row.visitDate,
      title:field?'순회 일정 접수':row.status==='in_field_inspection'?'순회점검 진행 중':'순회 일정 확인',
      context:row.visitDate===day?'오늘 방문':row.visitDate,action:'순회점검 열기',weight:row.visitDate<=day?7:9});
  }
  return tasks.sort((a,b)=>a.weight-b.weight||(a.date||'9999').localeCompare(b.date||'9999')||a.id.localeCompare(b.id));
}

export function handoverText(day:string,site:string,rows:readonly ShiftTask[],pending:number,field=true){
  const count=(lane:ShiftLane)=>rows.filter(r=>r.lane===lane).length;
  return [day+(field?' · 교대 인계':' · 업무 요약'),site,
    '작업중지 표시 '+count('stopped')+'건 · 그 외 기한 초과 '+count('late')+'건',
    '기타 조치·인계 '+count('work')+'건 · 장비 사진 '+count('photo')+'건',
    '사고조사 '+count('approval')+'건 · 순회 '+count('visit')+'건',
    '기기 기준 · 동기화 확인 필요 '+pending+'건'].join('\n');
}

export function focusFirst<T>(rows:readonly T[],id:string|undefined,key:(row:T)=>string){
  if(!id)return rows;
  const match=rows.find(row=>key(row)===id);
  return match ? [match,...rows.filter(row=>row!==match)] : rows;
}

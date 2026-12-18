import type {scopeNexusWorkspaceData} from './nexusHqCommandLoop';
import type {NexusManagedSite} from './nexusSiteRegistry';
import {shiftQueue, type ShiftTask} from './psiShiftQueue';

export const topics = {
  gangform:'갱폼 작업', opening:'개구부·단부', equipment:'장비 점검', correction:'시정조치',
  visit:'순회점검', recheck:'재점검', form:'거푸집·알폼', support:'동바리·비계',
  rebar:'철근 작업', concrete:'콘크리트 타설', handover:'교대 인계', investigation:'사고조사',
};
export type Topic = keyof typeof topics;
export const topicKeys = Object.keys(topics) as Topic[];
export type Selection = {keys:Topic[]; saved:string};
export const storageKey = (id:string) => 'psi.site-focus.v1.'+encodeURIComponent(id);

export function parseSelection(raw:string|null):Selection {
  try {
    const data=JSON.parse(raw||'null');
    if(Array.isArray(data?.keys) && data.keys.length>=1 && data.keys.length<=3 &&
      new Set(data.keys).size===data.keys.length && data.keys.every((key:Topic)=>topicKeys.includes(key)) &&
      typeof data.saved==='string' && /^\d{4}-\d{2}-\d{2}$/.test(data.saved)) return {keys:data.keys,saved:data.saved};
  } catch { /* An unreadable preference must never affect the warning list. */ }
  return {keys:[],saved:''};
}

export function readSelection(id:string) {
  try { return parseSelection(localStorage.getItem(storageKey(id))); }
  catch { return parseSelection(null); }
}

type Scope=ReturnType<typeof scopeNexusWorkspaceData>;
export type FocusTask=ShiftTask & {topics:Topic[]; owner?:string; delayed:boolean};
export function buildFocusTasks(data:Scope,sites:readonly NexusManagedSite[],field:boolean,day:string):FocusTask[] {
  // Acknowledgement closes the inbox entry, not the inspection itself.
  const tasks=shiftQueue({...data,visitPlans:data.visitPlans.map(v=>({...v,fieldAcknowledgedAt:undefined}))},sites,field,day);
  const cases=new Map(data.pipelineCases.map(row=>[JSON.stringify([row.siteId,row.caseId]),row]));
  return tasks.map(task=>{
    const tags:Topic[]=[];
    const row=task.kind==='cases'?cases.get(JSON.stringify([task.siteId,task.id])):undefined;
    if(row){
      tags.push('correction');
      if(row.processAxis==='gangform') tags.push('gangform');
      if(row.processAxis==='alform'||row.processAxis==='formwork_general') tags.push('form');
      if(row.processAxis==='concrete_pour') tags.push('concrete');
      if(row.processAxis==='rebar') tags.push('rebar');
      if(row.hazardEquipmentAxis==='opening_edge') tags.push('opening');
      if(['system_shoring','system_scaffold'].includes(row.hazardEquipmentAxis)) tags.push('support');
      if(['tower_crane_rigging','aerial_platform'].includes(row.hazardEquipmentAxis)) tags.push('equipment');
      if(row.status==='handover_pending') tags.push('handover');
      if(row.status==='recheck_pending') tags.push('recheck');
    } else if(task.kind==='photo') tags.push('equipment');
    else if(task.kind==='visit') tags.push('visit');
    else if(task.kind==='investigation') tags.push('investigation');
    const delayed=(task.kind==='cases'||task.kind==='visit') && /^\d{4}-\d{2}-\d{2}$/.test(task.date) && task.date<day;
    return {...task,topics:tags,owner:row?.assignee,delayed};
  });
}

export function warningRows(rows:FocusTask[]) {
  return rows.filter(t=>t.lane==='stopped'||t.delayed);
}
export function warningText(rows:FocusTask[]) {
  const stopped=rows.filter(t=>t.lane==='stopped').length;
  const late=rows.filter(t=>t.kind==='cases'&&t.delayed).length;
  const visits=rows.filter(t=>t.kind==='visit'&&t.delayed).length;
  return [stopped&&'작업중지 '+stopped,late&&'기한 초과 '+late,visits&&'순회 지연 '+visits].filter(Boolean).join(' · ');
}

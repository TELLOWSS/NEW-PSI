import {describe,it,expect,vi} from 'vitest';
import {focusFirst,handoverText,shiftDay,shiftQueue} from '../utils/psiShiftQueue';
import {NEXUS_PIPELINE_STORAGE_KEY,saveFieldObservation} from '../utils/nexusQuickPipeline';

const sites=[{siteId:'a',shortLabel:'A'},{siteId:'b',shortLabel:'B'}];
const day='2026-12-16';
const fixture=(effectiveSiteId:string)=>({
  effectiveSiteId,
  pipelineCases:[
    {caseId:'1',siteId:'a',status:'closed',stopWorkFlag:true},
    {caseId:'2',siteId:'a',status:'action_required',dueDate:'2026-12-15',locationLabel:'private',assignee:'private'},
    {caseId:'3',siteId:'b',status:'action_required',stopWorkFlag:true,dueDate:day},
    {caseId:'4',status:'action_required',stopWorkFlag:true},
    {caseId:'5',siteId:'archived',stopWorkFlag:true}
  ],
  equipmentReports:[{submissionId:'6',siteId:'a',status:'submitted_to_hq',equipmentLabel:'tower',updatedAt:day},
    {submissionId:'7',siteId:'a',status:'revision_requested_hq',hqReviewNote:'private',updatedAt:day}],
  investigations:[{siteId:'a',investigationId:'8',status:'ai_draft_pending_hq',incidentTitle:'private',matchedReferenceCode:'A-01'},
    {siteId:'a',investigationId:'9',status:'revision_requested',rawSummary:'private'}],
  visitPlans:[{visitId:'10',siteId:'a',visitDate:day,status:'scheduled_briefed',fieldAcknowledgedAt:day}],
} as unknown as Parameters<typeof shiftQueue>[0]);

describe('Shift tasks',()=>{
  it('orders stop flags first, then late tasks, without double counting closed or ambiguous items',()=>{
    const tasks=shiftQueue(fixture(''),sites,false,day);
    expect(tasks.map(t=>t.id)).toEqual(['3','2','8','6','10']);
    expect(JSON.stringify(tasks)).not.toContain('private');
    expect(shiftQueue(fixture('b'),sites,false,day).map(t=>t.id)).toEqual(['3']);
  });
  it('shows only field follow-ups and keeps names, raw notes and photos out of the handover',()=>{
    const tasks=shiftQueue(fixture('a'),sites,true,day);
    expect(tasks.map(t=>t.id)).toEqual(['2','9','7']);
    const note=handoverText(day,'A',tasks,2);
    expect(note).toContain('기한 초과 1건');
    expect(note).toContain('동기화 확인 필요 2건');
    expect(note+JSON.stringify(tasks)).not.toContain('private');
  });
  it('uses Korean midnight and brings a selected older row into the visible slice without mutating history',()=>{
    expect(shiftDay(new Date('2026-12-15T15:00:00Z'))).toBe(day);
    const rows=Array.from({length:12},(_,n)=>String(n));
    expect(focusFirst(rows,'11',s=>s).slice(0,2)).toEqual(['11','0']);
    expect(rows[0]).toBe('0');
  });
  it('never returns a receipt on quota failure or overwrites corrupted or full storage',()=>{
    const raw={current:null as string|null};
    const store={getItem:()=>raw.current,setItem:vi.fn(()=>{throw Error('quota');})};
    const event=vi.fn();
    vi.stubGlobal('window',{localStorage:store,dispatchEvent:event});
    const input={siteId:'a',locationLabel:'A',observationNote:'QA'};
    try{
      expect(()=>saveFieldObservation(input)).toThrow('저장 공간');
      expect(store.setItem).toHaveBeenCalledWith(NEXUS_PIPELINE_STORAGE_KEY,expect.any(String));
      raw.current='invalid';expect(()=>saveFieldObservation(input)).toThrow('기존 기록');
      raw.current=JSON.stringify(Array(100).fill({caseId:'a'}));
      expect(()=>saveFieldObservation(input)).toThrow('한도');
      expect(store.setItem).toHaveBeenCalledTimes(1);
      expect(event).not.toHaveBeenCalled();
    }finally{vi.unstubAllGlobals();}
  });
});

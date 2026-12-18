import {describe,it,expect} from 'vitest';
import {buildFocusTasks,parseSelection,storageKey,warningRows,warningText} from '../utils/siteFocus';

describe('site focus',()=>{
  it('validates the ordered preference without accepting free text',()=>{
    const read=(...keys:string[])=>parseSelection(JSON.stringify({keys,saved:'2026-12-18'})).keys;
    expect(read('visit','gangform')).toEqual(['visit','gangform']);
    expect(read('visit','visit')).toEqual([]);
    expect(read('personal info')).toEqual([]);
    expect(read('visit','gangform','recheck','equipment')).toEqual([]);
    expect(parseSelection('{').keys).toEqual([]);
    expect(storageKey('A')).not.toEqual(storageKey('B'));
  });
  const siteId='A', day='2026-12-18';
  const record={siteId,caseId:'1',status:'action_required',processAxis:'gangform',hazardEquipmentAxis:'opening_edge',
    stopWorkFlag:true,dueDate:'2026-12-17'};
  const visit={siteId,visitId:'V',status:'in_field_inspection',visitDate:'2026-12-17',fieldAcknowledgedAt:'2026-12-12'};
  const data={effectiveSiteId:'A',pipelineCases:[record,{...record,siteId:'B'},{...record,siteId:undefined},
    {...record,status:'closed'},{...record,caseId:'2',stopWorkFlag:false,dueDate:day}],equipmentReports:[],
    visitPlans:[visit,{...visit,status:'action_issued_closed'}],investigations:[]};
  const rows=buildFocusTasks(data as any,[{siteId:'A',shortLabel:'A'},{siteId:'B',shortLabel:'B'}] as any,true,day);
  it('requires scoped, active, explicit IDs and matches multiple axes without counting closed records',()=>{
    expect(rows.map(r=>r.id)).toEqual(['1','2','V']);
    expect(rows[0].topics).toEqual(['correction','gangform','opening']);
  });
  it('keeps warnings independent of selections, including acknowledged but unfinished inspections',()=>{
    expect(warningRows(rows).map(r=>r.id)).toEqual(['1','V']);
    expect(warningText(rows)).toBe('작업중지 1 · 기한 초과 1 · 순회 지연 1');
    expect(rows.some(row=>row.topics.includes('equipment'))).toBe(false);
  });
});

import type { scopeNexusWorkspaceData } from './nexusHqCommandLoop';
import type { NexusManagedSite } from './nexusSiteRegistry';
import { NEXUS_PROCESS_AXIS_OPTIONS } from './nexusStructuralTaxonomy';
import { NEXUS_EQUIPMENT_TYPE_OPTIONS } from './nexusEquipmentPhotoReport';

export const managementCategories = {
  actions: ['시정조치', '재점검 후 종결한 건수', '등록한 조치', '건'],
  photos: ['장비 점검', '본사 적합 또는 보고 완료', '점검 보고', '건'],
  visits: ['순회점검', '점검 완료', '등록한 순회점검', '건'],
  training: ['교육 서명', '서명 수', '교육 대상 인원', '명'],
  investigations: ['사고조사', '본사 승인 완료', '등록한 조사', '건'],
} as const;
export type Category = keyof typeof managementCategories;
type Scope = ReturnType<typeof scopeNexusWorkspaceData>;
type Site = Pick<NexusManagedSite,'siteId'|'shortLabel'|'siteName'|'isDefaultSeed'>;
type Bucket = { total:number; done:number; previous:number; previousDone:number };
const empty = (): Bucket => ({ total:0, done:0, previous:0, previousDone:0 });
const percent = (n:number, d:number) => d ? n * 100 / d : null;
const summarize = (b:Bucket) => {
  const rate = percent(b.done,b.total);
  const previousRate = percent(b.previousDone,b.previous);
  return {...b,rate,previousRate,delta:rate===null || previousRate===null ? null : rate-previousRate};
};
const dayMs = 86400000;
// Compare registration cohorts at their current status, not end-of-period snapshots.
export function managementStats(scope: Scope, sites: readonly Site[], category:Category, days:30|90|0, asOf:string) {
  const end = Date.parse(asOf+'T00:00:00+09:00')+dayMs;
  const group = sites.filter(s=>!scope.effectiveSiteId || s.siteId===scope.effectiveSiteId);
  const bySite = new Map(group.map(s=>[s.siteId,{...empty(),parts:new Map<string,Bucket>()}]));
  const overall = empty();
  let excluded = 0;
  const add = (site:string|undefined, created:string, label:string, done:number, total=1) => {
    const when = Date.parse(created);
    if (when >= end || (days && when < end - 2*days*dayMs)) return;
    const entry = site && bySite.get(site);
    if (!entry || !Number.isFinite(when) || !Number.isSafeInteger(total) || total<=0 ||
        !Number.isSafeInteger(done) || done<0 || done>total) { excluded++; return; }
    const part = entry.parts.get(label) ?? empty();
    entry.parts.set(label,part);
    for (const b of [overall,entry,part]) {
      if (days && when < end-days*dayMs) { b.previous+=total; b.previousDone+=done; }
      else { b.total+=total; b.done+=done; }
    }
  };
  const process = (id:string) => NEXUS_PROCESS_AXIS_OPTIONS.find(p=>p.id===id)?.shortLabel ?? '기타 공정';
  if(category==='actions') for(const r of scope.pipelineCases)
    add(r.siteId,r.createdAt,process(r.processAxis),Number(r.status==='closed'));
  if(category==='photos') for(const r of scope.equipmentReports)
    add(r.siteId,r.createdAt,NEXUS_EQUIPMENT_TYPE_OPTIONS.find(o=>o.id===r.equipmentType)?.label ?? '기타 장비',
      Number(r.status==='reported_to_ceo'||r.status==='hq_verified_for_ceo'));
  if(category==='visits') for(const r of scope.visitPlans)
    add(r.siteId,r.createdAt,process(r.processAxis),Number(r.status==='action_issued_closed'));
  if(category==='investigations') for(const r of scope.investigations)
    add(r.siteId,r.createdAt,process(r.processAxis),Number(r.status==='hq_approved_propagated'));
  if(category==='training'){
    const ids = new Map(scope.pipelineCases.map(r=>[r.caseId,r.siteId]));
    for(const r of scope.trainingCampaigns)
      add(r.sourcePipelineCaseId ? ids.get(r.sourcePipelineCaseId) : undefined,r.createdAt,
        process(r.processAxis),r.confirmedSignatures,r.targetWorkers);
  }
  const rows=group.map(site=>{
    const {parts,...counts}=bySite.get(site.siteId)!;
    return {id:site.siteId,name:site.shortLabel||site.siteName,...summarize(counts),
      parts:Array.from(parts,([name,b])=>({name,...summarize(b)}))};
  }).sort((a,b)=>(b.rate??-1)-(a.rate??-1)||b.total-a.total);
  return { ...summarize(overall), rows, excluded };
}

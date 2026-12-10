import {scenarioDimension,expectedAction,type ScenarioDimension,type ScenarioRubric} from './safetyScenarioRubric';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,sha=/^[0-9a-f]{64}$/;
const exact=(v:any,ks:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const bounded=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;
export type ScenarioDraftContext={site:string;releaseId:string;sourceHash:string;dimension:ScenarioDimension};
export type ScenarioDraft=ScenarioDraftContext&{requestId:string;savedAt:string;rubric:ScenarioRubric};
export function validScenarioDraft(v:any):v is ScenarioDraft{
 if(!exact(v,['site','releaseId','sourceHash','dimension','requestId','savedAt','rubric'])||typeof v.site!=='string'||!uuid.test(v.site)||typeof v.releaseId!=='string'||!uuid.test(v.releaseId)||typeof v.requestId!=='string'||!uuid.test(v.requestId)||typeof v.sourceHash!=='string'||!sha.test(v.sourceHash)||!scenarioDimension(v.dimension)||typeof v.savedAt!=='string'||!Number.isFinite(Date.parse(v.savedAt)))return false;
 const r=v.rubric;
 if(!exact(r,['task','zone','sourceRef','scenario','opportunities'])||!bounded(r.task,300)||!bounded(r.zone,300)||!bounded(r.sourceRef,300)||!bounded(r.scenario,2000)||!Array.isArray(r.opportunities)||r.opportunities.length<1||r.opportunities.length>20)return false;
 return r.opportunities.every((o:any)=>exact(o,['code','criterion','prompt','choices','correctIndex','expectedAction'])&&bounded(o.code,40)&&bounded(o.criterion,500)&&bounded(o.prompt,500)&&Array.isArray(o.choices)&&o.choices.length>=2&&o.choices.length<=4&&o.choices.every((c:unknown)=>bounded(c,300))&&Number.isInteger(o.correctIndex)&&o.correctIndex>=-1&&o.correctIndex<o.choices.length&&o.expectedAction===expectedAction(v.dimension))&&new TextEncoder().encode(JSON.stringify(v)).length<=50000;
}
export function draftMatchesScope(v:ScenarioDraft,c:Omit<ScenarioDraftContext,'dimension'>){return v.site===c.site&&v.releaseId===c.releaseId&&v.sourceHash===c.sourceHash;}
export function scenarioDraftFingerprint(c:ScenarioDraftContext,r:ScenarioRubric){return JSON.stringify([c.site,c.releaseId,c.sourceHash,c.dimension,r.task,r.zone,r.sourceRef,r.scenario,r.opportunities.map(o=>[o.code,o.criterion,o.prompt,o.choices,o.correctIndex,o.expectedAction])]);}

import {scenarioDimension,type ScenarioDimension,type ScenarioRubric} from './safetyScenarioRubric';
import {scenarioLanguage,type ScenarioLanguage,type ScenarioLocalization} from './safetyScenarioLocalization';
const exact=(v:any,keys:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const bounded=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
export type LocalizationScope={site:string;releaseId:string;scenarioId:string;dimension:ScenarioDimension;sourceHash:string;rubricHash:string};
export type LocalizationDraftContext={scope:LocalizationScope;language:ScenarioLanguage;translationId:string;translationHash:string};
export type LocalizationDraft=LocalizationDraftContext&{requestId:string;savedAt:string;localized:ScenarioLocalization};
export function validLocalizationDraft(v:any,rubric?:ScenarioRubric):v is LocalizationDraft{
 if(!exact(v,['scope','language','translationId','translationHash','requestId','savedAt','localized'])||!exact(v.scope,['site','releaseId','scenarioId','dimension','sourceHash','rubricHash'])||!uuid(v.scope.site)||!uuid(v.scope.releaseId)||!uuid(v.scope.scenarioId)||!scenarioDimension(v.scope.dimension)||!hash(v.scope.sourceHash)||!hash(v.scope.rubricHash)||!scenarioLanguage(v.language)||!uuid(v.translationId)||!hash(v.translationHash)||!uuid(v.requestId)||typeof v.savedAt!=='string'||!Number.isFinite(Date.parse(v.savedAt)))return false;
 const l=v.localized;
 if(!exact(l,['task','zone','scenario','opportunities'])||!bounded(l.task,300)||!bounded(l.zone,300)||!bounded(l.scenario,2000)||!Array.isArray(l.opportunities)||l.opportunities.length<1||l.opportunities.length>20||(rubric&&l.opportunities.length!==rubric.opportunities.length))return false;
 const codes=new Set<string>();
 return l.opportunities.every((o:any,i:number)=>{
  const c=rubric?.opportunities[i];
  if(!exact(o,['code','prompt','choices'])||!bounded(o.code,40)||!o.code.trim()||codes.has(o.code)||!bounded(o.prompt,500)||!Array.isArray(o.choices)||o.choices.length<2||o.choices.length>4||(c&&(o.code!==c.code||o.choices.length!==c.choices.length)))return false;
  codes.add(o.code);
  return o.choices.every((x:any,j:number)=>exact(x,['index','text'])&&x.index===j&&bounded(x.text,300));
 })&&new TextEncoder().encode(JSON.stringify(v)).length<=50000;
}
export function localizationDraftMatchesScope(v:LocalizationDraft,s:LocalizationScope){return v.scope.site===s.site&&v.scope.releaseId===s.releaseId&&v.scope.scenarioId===s.scenarioId&&v.scope.dimension===s.dimension&&v.scope.sourceHash===s.sourceHash&&v.scope.rubricHash===s.rubricHash;}
export function localizationDraftFingerprint(c:LocalizationDraftContext,l:ScenarioLocalization){return JSON.stringify([c.scope.site,c.scope.releaseId,c.scope.scenarioId,c.scope.dimension,c.scope.sourceHash,c.scope.rubricHash,c.language,c.translationId,c.translationHash,l.task,l.zone,l.scenario,l.opportunities.map(o=>[o.code,o.prompt,o.choices.map(x=>[x.index,x.text])])]);}

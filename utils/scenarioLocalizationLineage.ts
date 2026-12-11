import {scenarioLanguage} from './safetyScenarioLocalization.js';
import {scenarioDimension,type ScenarioDimension} from './safetyScenarioRubric.js';

export type LineageScope={site:string;releaseId:string;scenarioId:string;dimension:ScenarioDimension;localizationId:string;language?:string};
export type LineageRow={scenarioId:string;localizationId:string;createdAt:string;approvedAt:string;withdrawnAt:string|null;holdReason:string|null;heldAt:string|null;previousScenarioId:string|null;previousLocalizationId:string|null};
export type LocalizationLineage={siteId:string;releaseId:string;scenarioId:string;localizationId:string;dimension:ScenarioDimension;language:string;verification:'metadata_only';rows:LineageRow[]};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const holdReasons=['language_revoked','safety_revoked','canonical_withdrawn','canonical_held','translation_withdrawn','language_not_current','canonical_not_current','translation_not_current','release_not_current'];
// Project only explicit metadata fields. A broken, truncated, branched or out-of-scope chain must not be displayed.
export function parseLocalizationLineage(d:any,scope:LineageScope):LocalizationLineage|null{
 if(d?.siteId!==scope.site||d.releaseId!==scope.releaseId||d.scenarioId!==scope.scenarioId||d.localizationId!==scope.localizationId||d.dimension!==scope.dimension||!scenarioDimension(d.dimension)||!scenarioLanguage(d.language)||(scope.language!==undefined&&d.language!==scope.language)||d.verification!=='metadata_only'||!Array.isArray(d.rows)||d.rows.length<1||d.rows.length>200)return null;
 const rows:LineageRow[]=[],seen=new Set<string>();
 for(const x of d.rows){
  if(!id(x?.scenarioId)||!id(x.localizationId)||!stamp(x.createdAt)||!stamp(x.approvedAt)||Date.parse(x.createdAt)>Date.parse(x.approvedAt)||!(x.withdrawnAt===null||stamp(x.withdrawnAt)&&Date.parse(x.withdrawnAt)>=Date.parse(x.approvedAt)))return null;
  if(!(x.holdReason===null?x.heldAt===null:holdReasons.includes(x.holdReason)&&stamp(x.heldAt)&&Date.parse(x.heldAt)>=Date.parse(x.approvedAt)&&(x.withdrawnAt===null||Date.parse(x.heldAt)<=Date.parse(x.withdrawnAt))))return null;
  const k=x.scenarioId+':'+x.localizationId,prev=rows[rows.length-1];if(seen.has(k))return null;seen.add(k);
  if(prev){if(x.previousScenarioId!==prev.scenarioId||x.previousLocalizationId!==prev.localizationId||prev.withdrawnAt===null||Date.parse(prev.withdrawnAt)>Date.parse(x.createdAt))return null;}
  else if(x.previousScenarioId!==null||x.previousLocalizationId!==null)return null;
  rows.push({scenarioId:x.scenarioId,localizationId:x.localizationId,createdAt:x.createdAt,approvedAt:x.approvedAt,withdrawnAt:x.withdrawnAt,holdReason:x.holdReason,heldAt:x.heldAt,previousScenarioId:x.previousScenarioId,previousLocalizationId:x.previousLocalizationId});
 }
 if(!seen.has(scope.scenarioId+':'+scope.localizationId))return null;
 return {siteId:scope.site,releaseId:scope.releaseId,scenarioId:scope.scenarioId,localizationId:scope.localizationId,dimension:d.dimension,language:d.language,verification:'metadata_only',rows};
}

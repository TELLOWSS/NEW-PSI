import {scenarioDimension,type ScenarioDimension} from './safetyScenarioRubric';
import {scenarioLanguages} from './safetyScenarioLocalization';
export const deploymentLanguages=['ko',...scenarioLanguages] as const;
export type DeploymentLanguage=typeof deploymentLanguages[number];
export const deploymentLanguageNames:Record<DeploymentLanguage,string>={ko:'한국어',vi:'베트남어',zh:'중국어',th:'태국어',km:'캄보디아어',uz:'우즈베크어',id:'인도네시아어',mn:'몽골어',ru:'러시아어',my:'미얀마어',kk:'카자흐어',bn:'벵골어'};
export const deploymentDimensions:Record<ScenarioDimension,string>={'hazard-awareness':'위험인지도','stop-work-sensitivity':'작업중지 감수성'};
export const deploymentId=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x));
export type DeploymentScope={site:string;releaseId:string;scenarioId:string;dimension:ScenarioDimension;sourceHash:string;rubricHash:string};
export type DeploymentInput={startsAt:string;endsAt:string;languages:DeploymentLanguage[]};
export type DeploymentPin={language:DeploymentLanguage;localizationId:string|null;localizedHash:string|null;translationId:string|null;translationHash:string|null};
export type DeploymentCandidate=DeploymentScope&DeploymentInput&{checkedAt:string;targetCount:number;cohortHash:string;pins:DeploymentPin[]};
export type DeploymentList={sourceHash:string;expiresAt:string;rows:{id:string;dimension:ScenarioDimension;rubricHash:string}[]};
// Interpret date-time-local as Korea Standard Time, independent of browser timezone.
// Reject rollover dates such as February 30 rather than normalizing them.
export function parseKstInput(s:string):string|null{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s))return null;
 const t=Date.parse(s+':00+09:00');if(!Number.isFinite(t))return null;
 const shifted=new Date(t+9*3600000).toISOString().slice(0,16);
 return shifted===s?new Date(t).toISOString():null;
}
export function parseDeploymentList(d:any,site:string,releaseId:string,now=Date.now()):DeploymentList|null{
 if(d?.siteId!==site||d.releaseId!==releaseId||d.definitionVersion!=='safety-scenario-v1-pilot'||d.assessmentEnabled!==false||d.revoked!==false||!stamp(d.expiresAt)||Date.parse(d.expiresAt)<=now||!hash(d.sourceHash)||!Array.isArray(d.rows)||d.rows.length>100)return null;
 const rows:DeploymentList['rows']=[],seen=new Set<string>();
 for(const r of d.rows){
  if(!deploymentId(r?.id)||seen.has(r.id)||!scenarioDimension(r.dimension)||!hash(r.rubric_hash)||!['pending','approve','reject','revoke'].includes(r.state)||!(r.state==='approve'?['current','recheck_required']:['not_applicable']).includes(r.review_status))return null;
  seen.add(r.id);
  if(r.state==='approve'&&r.review_status==='current')rows.push({id:r.id,dimension:r.dimension,rubricHash:r.rubric_hash});
 }
 return {sourceHash:d.sourceHash,expiresAt:d.expiresAt,rows};
}
export function parseDeploymentCandidate(d:any,s:DeploymentScope,b:DeploymentInput):DeploymentCandidate|null{
 if(d?.siteId!==s.site||d.releaseId!==s.releaseId||d.scenarioId!==s.scenarioId||d.dimension!==s.dimension||d.sourceHash!==s.sourceHash||d.rubricHash!==s.rubricHash||d.state!=='candidate_only'||d.assessmentEnabled!==false||!stamp(d.startsAt)||!stamp(d.endsAt)||Date.parse(d.startsAt)!==Date.parse(b.startsAt)||Date.parse(d.endsAt)!==Date.parse(b.endsAt)||!stamp(d.checkedAt)||Date.parse(d.checkedAt)>=Date.parse(d.startsAt)||!Number.isInteger(d.targetCount)||d.targetCount<1||d.targetCount>10000||!hash(d.cohortHash)||!Array.isArray(d.languages)||d.languages.length!==b.languages.length)return null;
 const pins:DeploymentPin[]=[],seen=new Set<string>();
 for(const [i,v] of d.languages.entries()){
  if(v?.language!==b.languages[i]||seen.has(v.language)||!(deploymentLanguages as readonly string[]).includes(v.language)||(v.language==='ko'?[v.localizationId,v.localizedHash,v.translationId,v.translationHash].some(x=>x!==null):!deploymentId(v.localizationId)||!hash(v.localizedHash)||!deploymentId(v.translationId)||!hash(v.translationHash)))return null;
  seen.add(v.language);pins.push({language:v.language,localizationId:v.localizationId,localizedHash:v.localizedHash,translationId:v.translationId,translationHash:v.translationHash});
 }
 if(!seen.has('ko'))return null;
 return {...s,startsAt:d.startsAt,endsAt:d.endsAt,languages:[...b.languages],checkedAt:d.checkedAt,targetCount:d.targetCount,cohortHash:d.cohortHash,pins};
}

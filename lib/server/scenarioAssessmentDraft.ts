// PHASE 05-7C6A: isolated assessment response contract, not a live endpoint.
// Inputs are approved-material candidates supplied by a future trusted server caller.
// This pure module does not authenticate, authorize, read, write, score or enable assessments.
import {validScenarioRubric,type ScenarioDimension} from '../../utils/safetyScenarioRubric';
import {scenarioLanguage,validScenarioLocalization} from '../../utils/safetyScenarioLocalization';
const exact=(v:any,ks:string[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const language=(v:unknown):v is string=>v==='ko'||scenarioLanguage(v);
export type AssessmentMaterialPin={candidateId:string;languageReceiptId:string;snapshotHash:string;sourceHash:string;rubricHash:string;language:string;localizationId:string|null;localizedHash:string|null;translationId:string|null;translationHash:string|null};
export type AssessmentPrompt={code:string;prompt:string;choices:{index:number;text:string}[]};
export type AssessmentDesign={state:'design_only';assessmentEnabled:false;dimension:ScenarioDimension;language:string;task:string;zone:string;scenario:string;opportunities:AssessmentPrompt[]};
export type DraftDecision={code:string;state:'selected';index:number}|{code:string;state:'declined'};
export type AssessmentDraft={pin:AssessmentMaterialPin;requestId:string;decisions:DraftDecision[]};
const pinKeys=['candidateId','languageReceiptId','snapshotHash','sourceHash','rubricHash','language','localizationId','localizedHash','translationId','translationHash'];
function parsePin(v:any):AssessmentMaterialPin|null{
 if(!exact(v,pinKeys)||!uuid(v.candidateId)||!uuid(v.languageReceiptId)||!hash(v.snapshotHash)||!hash(v.sourceHash)||!hash(v.rubricHash)||!language(v.language))return null;
 if(v.language==='ko'){
  if(v.localizationId!==null||v.localizedHash!==null||v.translationId!==null||v.translationHash!==null)return null;
 }else if(!uuid(v.localizationId)||!hash(v.localizedHash)||!uuid(v.translationId)||!hash(v.translationHash))return null;
 return {candidateId:v.candidateId,languageReceiptId:v.languageReceiptId,snapshotHash:v.snapshotHash,sourceHash:v.sourceHash,rubricHash:v.rubricHash,language:v.language,localizationId:v.localizationId,localizedHash:v.localizedHash,translationId:v.translationId,translationHash:v.translationHash};
}
// A shape-valid material pin is not an authorization proof. Future SQL must validate actual
// immutable hashes, exact account, approvals and the assessment window under the tenant lock.
export function buildAssessmentDesign(dimension:unknown,canonical:unknown,pin:unknown,localized?:unknown):AssessmentDesign|null{
 const p=parsePin(pin);
 if(!p||!validScenarioRubric(dimension,canonical))return null;
 const d=dimension as ScenarioDimension;
 if(p.language==='ko'){
  if(localized!==undefined&&localized!==null)return null;
  return {state:'design_only',assessmentEnabled:false,dimension:d,language:p.language,task:canonical.task,zone:canonical.zone,scenario:canonical.scenario,opportunities:canonical.opportunities.map(o=>({code:o.code,prompt:o.prompt,choices:o.choices.map((text,index)=>({index,text}))}))};
 }
 if(!validScenarioLocalization(localized,canonical))return null;
 return {state:'design_only',assessmentEnabled:false,dimension:d,language:p.language,task:localized.task,zone:localized.zone,scenario:localized.scenario,opportunities:localized.opportunities.map(o=>({code:o.code,prompt:o.prompt,choices:o.choices.map(x=>({index:x.index,text:x.text}))}))};
}
// Exact material version binding. No client-supplied tenant/user/score/criterion is accepted.
// Omitted decisions are missing, explicit decline is not an incorrect answer.
// This only validates a draft in memory: neither a submission nor a measurement.
export function validateAssessmentDraft(dimension:unknown,canonical:unknown,expectedPin:unknown,localized:unknown,draft:any):{draft:AssessmentDraft;missingCodes:string[];declinedCodes:string[];readyForReview:boolean;assessmentEnabled:false}|null{
 const pin=parsePin(expectedPin),design=buildAssessmentDesign(dimension,canonical,expectedPin,localized);
 if(!pin||!design||!exact(draft,['pin','requestId','decisions'])||!uuid(draft.requestId)||!Array.isArray(draft.decisions)||draft.decisions.length>design.opportunities.length)return null;
 const supplied=parsePin(draft.pin);
 if(!supplied||pinKeys.some(k=>supplied[k as keyof AssessmentMaterialPin]!==pin[k as keyof AssessmentMaterialPin]))return null;
 const answers=new Map<string,DraftDecision>();
 for(const item of draft.decisions){
  if(!item||typeof item.code!=='string'||answers.has(item.code))return null;
  const o=design.opportunities.find(x=>x.code===item.code);
  if(!o)return null;
  if(item.state==='selected'&&exact(item,['code','state','index'])&&Number.isInteger(item.index)&&item.index>=0&&item.index<o.choices.length)answers.set(item.code,{code:item.code,state:'selected',index:item.index});
  else if(item.state==='declined'&&exact(item,['code','state']))answers.set(item.code,{code:item.code,state:'declined'});
  else return null;
 }
 const codes=design.opportunities.map(x=>x.code);
 const missingCodes=codes.filter(c=>!answers.has(c)),declinedCodes=codes.filter(c=>answers.get(c)?.state==='declined');
 return {draft:{pin,requestId:draft.requestId,decisions:codes.flatMap(c=>answers.has(c)?[answers.get(c)!]:[])},missingCodes,declinedCodes,readyForReview:missingCodes.length===0,assessmentEnabled:false};
}

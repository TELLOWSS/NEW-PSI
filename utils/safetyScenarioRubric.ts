export type ScenarioDimension='hazard-awareness'|'stop-work-sensitivity';
export type Opportunity={code:string;criterion:string;prompt:string;choices:string[];correctIndex:number;expectedAction:'identify_critical_hazard'|'stop_and_report'};
export type ScenarioRubric={task:string;zone:string;sourceRef:string;scenario:string;opportunities:Opportunity[]};
export const scenarioDimension=(v:unknown):v is ScenarioDimension=>v==='hazard-awareness'||v==='stop-work-sensitivity';
const record=(v:any,keys:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const str=(v:any,min:number,max:number)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
export const expectedAction=(d:ScenarioDimension)=>d==='hazard-awareness'?'identify_critical_hazard':'stop_and_report';
export function validScenarioRubric(d:unknown,v:any):v is ScenarioRubric{
 if(!scenarioDimension(d)||!record(v,['task','zone','sourceRef','scenario','opportunities'])||!str(v.task,2,300)||!str(v.zone,2,300)||!str(v.sourceRef,2,300)||!str(v.scenario,2,2000)||!Array.isArray(v.opportunities)||v.opportunities.length<1||v.opportunities.length>20)return false;
 const codes=new Set<string>(),prompts=new Set<string>();
 for(const x of v.opportunities){
  if(!record(x,['code','criterion','prompt','choices','correctIndex','expectedAction'])||typeof x.code!=='string'||!/^[A-Z][A-Z0-9_-]{1,39}$/.test(x.code)||codes.has(x.code)||!str(x.criterion,5,500)||!str(x.prompt,5,500)||prompts.has(x.prompt.trim())||x.expectedAction!==expectedAction(d)||!Array.isArray(x.choices)||x.choices.length<2||x.choices.length>4||!x.choices.every((c:any)=>str(c,1,300))||new Set(x.choices.map((c:string)=>c.trim())).size!==x.choices.length||!Number.isInteger(x.correctIndex)||x.correctIndex<0||x.correctIndex>=x.choices.length)return false;
  codes.add(x.code);prompts.add(x.prompt.trim());
 }
 return new TextEncoder().encode(JSON.stringify(v)).length<=48000;
}

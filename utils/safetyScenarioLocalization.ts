import type {ScenarioRubric} from './safetyScenarioRubric';
export const scenarioLanguages=['vi','zh','th','km','uz','id','mn','ru','my','kk','bn'] as const;
export type ScenarioLanguage=typeof scenarioLanguages[number];
export type ScenarioLocalization={task:string;zone:string;scenario:string;opportunities:{code:string;prompt:string;choices:{index:number;text:string}[]}[]};
export const scenarioLanguage=(x:unknown):x is ScenarioLanguage=>typeof x==='string'&&(scenarioLanguages as readonly string[]).includes(x);
const exact=(v:any,ks:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const text=(v:unknown,min:number,max:number):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
export function validScenarioLocalization(v:any,canonical?:ScenarioRubric):v is ScenarioLocalization{
 if(!exact(v,['task','zone','scenario','opportunities'])||!text(v.task,2,300)||!text(v.zone,2,300)||!text(v.scenario,2,2000)||!Array.isArray(v.opportunities)||v.opportunities.length<1||v.opportunities.length>20||(canonical&&v.opportunities.length!==canonical.opportunities.length))return false;
 const codes=new Set<string>(),prompts=new Set<string>();
 if(!v.opportunities.every((o:any,i:number)=>{
  const c=canonical?.opportunities[i];
  if(!exact(o,['code','prompt','choices'])||!text(o.code,1,40)||codes.has(o.code)||!text(o.prompt,5,500)||prompts.has(o.prompt.trim())||!Array.isArray(o.choices)||o.choices.length<2||o.choices.length>4||(c&&(o.code!==c.code||o.choices.length!==c.choices.length)))return false;
  codes.add(o.code);prompts.add(o.prompt.trim());const opts=new Set<string>();
  return o.choices.every((x:any,j:number)=>{if(!exact(x,['index','text'])||x.index!==j||!text(x.text,1,300)||opts.has(x.text.trim()))return false;opts.add(x.text.trim());return true;});
 }))return false;
 return new TextEncoder().encode(JSON.stringify(v)).length<=50000;
}
export function blankScenarioLocalization(canonical:ScenarioRubric):ScenarioLocalization{
 return {task:'',zone:'',scenario:'',opportunities:canonical.opportunities.map(o=>({code:o.code,prompt:'',choices:o.choices.map((_,index)=>({index,text:''}))}))};
}

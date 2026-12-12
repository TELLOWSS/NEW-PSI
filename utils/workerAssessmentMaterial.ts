// Safe, explicit material packet: no answers or scoring in this contract.
import {parseAssessmentPin,prepareAssessmentWrite,parseAssessmentPending,type AssessmentProof,type AssessmentDecision,type AssessmentPending} from './workerAssessmentOutbox.js';
export type AssessmentQuestion={code:string;prompt:string;choices:string[]};
export type AssessmentMaterial={task:string;zone:string;scenario:string;opportunities:AssessmentQuestion[]};
export type AssessmentMaterialPacket=AssessmentProof&{material:AssessmentMaterial};
const keys=(v:any,k:string[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const str=(v:unknown,min:number,max:number):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
export function parseAssessmentMaterial(v:any,grantId:string,candidateId:string,language:string,now=Date.now()):AssessmentMaterialPacket|null{
 if(!keys(v,['state','assessmentEnabled','grantId','pin','opportunities','checkedAt','startsAt','endsAt','material'])||v.grantId!==grantId)return null;
 const pin=parseAssessmentPin(v.pin,candidateId);
 if(!pin||pin.language!==language||!Array.isArray(v.opportunities)||v.opportunities.length<1||v.opportunities.length>20)return null;
 const {material,...proof}=v;
 const probe={grantId,requestId:grantId,pin,decisions:v.opportunities.map((o:any)=>({code:o?.code,state:'declined'}))};
 if(!prepareAssessmentWrite(probe,proof,candidateId,now))return null;
 if(!keys(material,['task','zone','scenario','opportunities'])||!str(material.task,2,300)||!str(material.zone,2,300)||!str(material.scenario,2,2000)||!Array.isArray(material.opportunities)||material.opportunities.length!==v.opportunities.length)return null;
 const questions:AssessmentQuestion[]=[],prompts=new Set<string>();
 for(let i=0;i<material.opportunities.length;i++){
  const q=material.opportunities[i],m=v.opportunities[i];
  if(!keys(q,['code','prompt','choices'])||q.code!==m.code||!str(q.prompt,5,500)||prompts.has(q.prompt.trim())||!Array.isArray(q.choices)||q.choices.length!==m.choiceCount||!q.choices.every((c:any)=>str(c,1,300))||new Set(q.choices.map((c:string)=>c.trim())).size!==q.choices.length)return null;
  prompts.add(q.prompt.trim());questions.push({code:q.code,prompt:q.prompt,choices:[...q.choices]});
 }
 if(new TextEncoder().encode(JSON.stringify(material)).length>50000)return null;
 return {...proof,pin,material:{task:material.task,zone:material.zone,scenario:material.scenario,opportunities:questions}};
}
// Local draft can omit questions, but never invent a selection. An invalid
// draft is rejected, not silently repaired. No request UUID is created here.
export function parseAssessmentDraft(packet:AssessmentMaterialPacket,decisions:unknown):AssessmentDecision[]|null{
 if(!Array.isArray(decisions)||decisions.length>packet.material.opportunities.length)return null;
 if(!decisions.length)return [];
 const parsed=parseAssessmentPending({grantId:packet.grantId,requestId:packet.grantId,pin:packet.pin,decisions},packet.pin.candidateId);
 if(!parsed)return null;
 for(const d of parsed.decisions){
  const q=packet.material.opportunities.find(x=>x.code===d.code);
  if(!q||d.state==='selected'&&d.index>=q.choices.length)return null;
 }
 return packet.material.opportunities.flatMap(q=>parsed.decisions.filter(d=>d.code===q.code));
}
export function prepareAssessmentDraft(packet:AssessmentMaterialPacket,decisions:unknown,requestId:string,now=Date.now()):AssessmentPending|null{
 const valid=parseAssessmentMaterial(packet,packet.grantId,packet.pin.candidateId,packet.pin.language,now);
 if(!valid)return null;
 const draft=parseAssessmentDraft(valid,decisions);if(!draft)return null;
 const {material,...proof}=valid;
 return prepareAssessmentWrite({grantId:valid.grantId,requestId,pin:valid.pin,decisions:draft},proof,valid.pin.candidateId,now);
}

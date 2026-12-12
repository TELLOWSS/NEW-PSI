import React from 'react';
import {parseAssessmentMaterial,parseAssessmentDraft,type AssessmentMaterialPacket} from '../utils/workerAssessmentMaterial';
import type {AssessmentDecision} from '../utils/workerAssessmentOutbox';
export type AssessmentQuestionCopy={heading:string;progress:string;decline:string;previous:string;next:string;answered:string;unavailable:string};
type Props={packet:AssessmentMaterialPacket;grantId:string;candidateId:string;language:string;decisions:AssessmentDecision[];step:number;onStep:(step:number)=>void;onDecision:(value:AssessmentDecision)=>void;copy:AssessmentQuestionCopy;disabled?:boolean;now?:number};
// Unmounted pilot presentation component. Parent owns authentication, timeout,
// visibility, encrypted save and receipt status. Never performs any network I/O.
export default function WorkerAssessmentQuestions(p:Props){
 const packet=parseAssessmentMaterial(p.packet,p.grantId,p.candidateId,p.language,p.now??Date.now());
 const draft=packet&&parseAssessmentDraft(packet,p.decisions);
 if(!packet||!draft||!Number.isInteger(p.step)||p.step<0||p.step>=packet.material.opportunities.length)return <p role="alert">{p.copy.unavailable}</p>;
 const count=packet.material.opportunities.length,q=packet.material.opportunities[p.step],d=draft.find(x=>x.code===q.code);
 const btn='min-h-12 rounded-xl border px-3 py-3 text-left text-base break-words disabled:opacity-50';
 return <section lang={p.language} className="min-w-0 max-w-2xl mx-auto space-y-4" aria-label={p.copy.heading} data-testid="assessment-question-pilot">
  <header className="space-y-2">
   <h2 className="text-lg font-semibold break-words">{p.copy.heading}</h2>
   <p role="status" className="text-sm">{p.copy.progress} {p.step+1}/{count} · {p.copy.answered} {draft.length}/{count}</p>
   <progress aria-label={p.copy.answered} value={draft.length} max={count} className="w-full"/>
  </header>
  <details className="rounded-xl border p-3" open={p.step===0}>
   <summary className="font-medium break-words">{packet.material.task} · {packet.material.zone}</summary>
   <p className="mt-2 whitespace-pre-wrap break-words">{packet.material.scenario}</p>
  </details>
  <fieldset disabled={p.disabled} className="min-w-0 space-y-3">
   <legend className="mb-3 font-semibold break-words">{q.prompt}</legend>
   {q.choices.map((choice,index)=><button type="button" key={index} aria-pressed={d?.state==='selected'&&d.index===index} className={btn+' w-full '+(d?.state==='selected'&&d.index===index?'border-indigo-600 bg-indigo-50':'border-slate-300')} onClick={()=>p.onDecision({code:q.code,state:'selected',index})}>{choice}</button>)}
   <button type="button" aria-pressed={d?.state==='declined'} className={btn+' w-full '+(d?.state==='declined'?'border-indigo-600 bg-indigo-50':'border-slate-300')} onClick={()=>p.onDecision({code:q.code,state:'declined'})}>{p.copy.decline}</button>
  </fieldset>
  <nav className="grid grid-cols-2 gap-3">
   <button type="button" className={btn+' text-center'} disabled={p.disabled||p.step===0} onClick={()=>p.onStep(p.step-1)}>{p.copy.previous}</button>
   <button type="button" className={btn+' text-center'} disabled={p.disabled||p.step===count-1||!d} onClick={()=>p.onStep(p.step+1)}>{p.copy.next}</button>
  </nav>
 </section>;
}

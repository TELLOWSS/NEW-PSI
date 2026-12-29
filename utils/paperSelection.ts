import type {WorkerRecord} from '../types';
import {calendar, distinct, matchesAssessment, type Plan} from './assessmentRounds';
import type {Evidence} from './psiEvidence';
import {splitInstantRows} from './instantAnalysis';
import type {Decisions} from './psiPaperReview';

// Calendar projections must never rewrite the date, signature or identity of an imported sheet.
export function paperSelection(input:Evidence[], decisions:Decisions, plan:Plan, checked:boolean) {
    const verdict=(row:Evidence)=>row.paper ? decisions.get(row.paper.key) : undefined;
    const split=splitInstantRows(input,verdict);
    const cal=calendar(split.ready,plan);
    const matches=(r:Evidence)=>matchesAssessment(r,plan,cal);
    const originals=input.filter(matches);
    const allowed=(checked?split.checked:split.ready).filter(matches);
    const included=new Set(allowed.map(r=>r.id));
    const rows=allowed.map(r=>({...r,month:cal.anchor(r.site,r.day).slice(0,7)}));
    const months=distinct(plan.months.length ? plan.months : rows.map(r=>r.month));
    const periods=distinct(rows.map(r=>cal.period(r.site,r.day)));
    return {originals,rows,included,months,periods,excluded:originals.length-rows.length};
}

export function registrationReview(records:WorkerRecord[],existing:WorkerRecord[],selected:Evidence[],decisions:Decisions){
    const byId=new Map(existing.map(r=>[r.id,r]));
    const ids=new Set(selected.filter(r=>r.paper && decisions.get(r.paper.key)==='ok').map(r=>r.id));
    let same=0,conflict=0,held=0;
    const fresh:WorkerRecord[]=[];
    const counts=new Map<string,number>();
    for(const r of records)counts.set(r.id,(counts.get(r.id)||0)+1);
    for(const r of records){
        if(!r.id?.trim() || counts.get(r.id)!==1 || !ids.has(r.id)){held++;continue;}
        const old=byId.get(r.id);
        if(!old) fresh.push(r);
        else if(JSON.stringify(old)===JSON.stringify(r))same++;
        else conflict++;
    }
    return {fresh,same,conflict,held};
}

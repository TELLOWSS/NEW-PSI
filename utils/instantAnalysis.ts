import {compute, metrics, type Evidence} from './psiEvidence';
import type {Verdict} from './psiPaperReview';
import {PSI_RA_02_Q2_OPTIONS} from './psiRa02V22';

const hazardLabels = new Set(PSI_RA_02_Q2_OPTIONS.filter(h=>!h.exclusive).map(h=>h.labelKo));

export function splitInstantRows(rows: Evidence[], verdict: (row:Evidence)=>Verdict|undefined) {
    const ready:Evidence[] = [], pending:Evidence[] = [], checked:Evidence[] = [];
    let failed=0, flagged=0, quality=0;
    for (const row of rows) {
        if (row.failed) {failed++; continue;}
        const decision=verdict(row);
        if (row.rejected || decision==='hold' || decision==='flag') {flagged++; continue;}
        ready.push(row);
        if (decision==='ok' || (!row.paper && row.approved)) checked.push(row);
        else pending.push(row);
        if (row.qualityWarning) quality++;
    }
    return {ready, pending, checked, failed, flagged, quality};
}

export function instantAnalysis(rows: Evidence[], verdict: (row:Evidence)=>Verdict|undefined) {
    const {ready,pending,checked,failed,flagged,quality}=splitInstantRows(rows,verdict);
    const counts = new Map<string,number>();
    for (const row of ready) {
        if (row.blank || row.suspect) continue;
        for(const h of row.hazards) if(hazardLabels.has(h)) counts.set(h,(counts.get(h)||0)+1);
    }
    const hazards=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,3);
    const forms = [
        {form:'FORM-1',label:'1차',keys:['causeAction','pledgeAction']},
        {form:'PSI-RA-01',label:'2차',keys:['causeAction','pledgeAction']},
        {form:'PSI-RA-02',label:'3차',keys:['check','requestHint','personalHint']},
    ].map(({form,label,keys})=>{
        const match=(row:Evidence)=>row.form===form;
        const all=ready.filter(match), verified=checked.filter(match), waiting=pending.filter(match);
        return {form,label,size:all.length,items:keys.map(key=>{
            const metric=metrics.find(m=>m.key===key)!;
            return {key,label:metric.label,all:compute(all,metric),checked:compute(verified,metric),
                pending:compute(waiting,metric)};
        })};
    }).filter(f=>f.size);
    const third=ready.filter(x=>x.third && x.blank===false);
    return {
        size:ready.length,checked:checked.length,pending:pending.length,failed,flagged,quality,forms,hazards,
        other:ready.filter(x=>!x.legacy&&!x.third).length,
        pendingRequests:third.filter(x=>x.requestHint && x.request===undefined).length,
        confirmedRequests:third.filter(x=>x.request===true).length,
        unresolvedQ4:third.filter(x=>x.q4NeedsReview).length,
        uncheckedHazards:third.filter(x=>x.q2Conflict).length,
    };
}

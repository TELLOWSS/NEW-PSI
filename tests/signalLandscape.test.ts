import { it, expect } from 'vitest';
import type { WorkerRecord } from '../types';
import { buildRiskTopographyModel, signalRows, signalMatrix } from '../utils/riskTopographyMath';

function make(i:number, codes:string[]=['fall']) {
    return {id:String(i),jobField:'공종'+i,date:'2026-'+String(i).padStart(2,'0')+'-10',language:'KO',
        handwrittenAnswers:[{questionNumber:4,answerText:'안전고리를 체결하겠다'},{questionNumber:5,answerText:'조심'}],
        psiBigDataMeta:{formCode:'FORM-1',standardHazards:codes},
    } as unknown as WorkerRecord;
}
it('retains the seventh trade and month, separates uncoded records, and counts each selected hazard once',()=>{
    const rows=[1,2,3,4,5,6,7].map(i=>make(i));
    rows.push(make(8,[]),make(9,['cut','collapse','cut']));
    const model=buildRiskTopographyModel(rows);
    expect(model.xLabels).toHaveLength(9);
    expect(model.yLabels).toContain('코드 미분류');
    expect(model.yLabels).not.toContain('전도/미끄러짐');
    expect(model.yLabels).toEqual(expect.arrayContaining(['붕괴 위험','절단/베임']));
    expect(model.peaks.reduce((s,c)=>s+c.count,0)).toBe(10);
    expect(buildRiskTopographyModel(rows,'trade-month').yLabels).toHaveLength(9);
});
it('keeps request-only RA02 and Q4 / Q5 distinct and drops absent rows',()=>{
    const legacy=make(1),next={...make(2),psiBigDataMeta:{formCode:'PSI-RA-02'},ra02Metadata:{q4SiteRequest:'통로 조명 요청'}};
    const skipped={...make(3),psiBigDataMeta:{submitted:false}};
    const m=buildRiskTopographyModel([legacy,next,skipped] as WorkerRecord[],'trade-voice');
    expect(m.notSubmittedCount).toBe(1);
    expect(m.yLabels).toEqual(expect.arrayContaining(['대책에만','현장 요청 기재']));
    expect(m.totalSubmitted).toBe(2);
});
it('decouples language and review from the count and never retains another month’s records',()=>{
    const a=make(1),b={...make(2),jobField:a.jobField,language:'VI',nationality:'베트남'};
    const {rows}=signalRows([a,b] as WorkerRecord[],'trade-hazard');
    const all=signalMatrix(rows,'trade-hazard');
    expect(all.peaks[0].count).toBe(2);
    expect(all.peaks[0].byMonth.size).toBe(2);
    expect(signalMatrix(rows.slice(1),'trade-hazard',0,all).peaks[0].records).toEqual([b]);
    expect(signalMatrix([],'trade-hazard',0,all).peaks).toEqual([]);
});

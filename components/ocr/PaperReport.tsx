import React from 'react';
import type { WorkerRecord } from '../../types';
import {compute,metrics,RULE,type Evidence} from '../../utils/psiEvidence';
import {downloadText,type Decisions} from '../../utils/psiPaperReview';
import {PRIVACY_MODE_GUIDE} from '../../utils/rolePrivacyGate';
import {buildPsiInterchangeCsv,buildPsiInterchangePackage} from '../../utils/psiInterchangeStandard';
import {buildWorkerSuggestionAnalytics,readWorkerSuggestionLedgerMap} from '../../utils/workerSuggestionIntake';

type Props={
    rows:Evidence[];
    offline:boolean;
    decisions:Decisions;
    correctionCount?:number;
    filterText:string;
    onlyOk:boolean;
    exportCsv:()=>void;
    sourceRecords?:WorkerRecord[];
    paperKeyByRecordId?:Record<string,string>;
};

export function PaperReport({rows,offline,decisions,correctionCount=0,filterText,onlyOk,exportCsv,sourceRecords,paperKeyByRecordId}:Props){
    const months=[...new Set(rows.map(r=>r.month))].sort();
    const third=rows.filter(r=>r.third).length;
    const old=rows.filter(r=>r.legacy).length;
    const reviewed=rows.filter(r=>r.paper && decisions.has(r.paper.key)).length;
    const matches=rows.filter(r=>r.paper && decisions.get(r.paper.key)==='ok').length;
    const period=months.join(' · ');
    const basis=offline?(onlyOk?'월별 파일 · 대조 일치분':'월별 파일 · 미대조 포함 잠정'):(onlyOk?'저장 기록 · 승인분':'저장 기록 · 미대조 포함 가능');
    const groups=[
        {name:'제출과 작성',keys:['blank','av','sp','al']},
        ...(old?[{name:'1·2세대 위험 표현',keys:['causeAction','pledgeAction','loc','cause','action','fall']}]:[]),
        ...(third?[{name:'3세대 요청',keys:['requestHint','personalHint','check','review','request']}]:[]),
        ...(third&&!offline?[{name:'현장 조치 결과',keys:['tracked','done','heard','rechecked','loop']}]:[]),
    ];
    const suggestionStats=React.useMemo(()=>buildWorkerSuggestionAnalytics(sourceRecords||[],readWorkerSuggestionLedgerMap()),[sourceRecords]);
    const blocks=[
        ...groups.map(g=>({name:g.name,stats:g.keys.map(k=>{
            const m=metrics.find(x=>x.key===k)!;
            return {label:m.label,definition:m.definition,...compute(rows,m)};
        })})),
        ...(suggestionStats.submittedTotal>0?[{
            name:'근로자 제안제도 · 의견 청취 (비식별 요약)',
            stats:[
                {
                    label:'의견 청취 추출 건수',
                    definition:'수기 기록지(1·2·3차)에서 개인 실천 다짐과 ‘없음’을 분리해 추출한 실질 의견 건수 (시행령 제4조 제7호)',
                    rate:suggestionStats.submittedTotal?((suggestionStats.opinionTotal/suggestionStats.submittedTotal)*100).toFixed(1)+'%':'—',
                    yes:suggestionStats.opinionTotal,
                    total:suggestionStats.submittedTotal,
                    reasons:`개인 다짐 분리 ${suggestionStats.personalOnlyTotal}건 · 없음·불필요 제외 ${suggestionStats.excludedNoneTotal}건`,
                },
                {
                    label:'의견 조치·회신 완료율',
                    definition:'보류·개인 다짐으로 분류한 항목을 제외한 의견 중 채택·조치 또는 회신·고지 완료 비율',
                    rate:(suggestionStats.opinionTotal-suggestionStats.declinedTotal)>0?suggestionStats.actionRate.toFixed(1)+'%':'산출 보류',
                    yes:suggestionStats.appliedOrRepliedTotal,
                    total:Math.max(0,suggestionStats.opinionTotal-suggestionStats.declinedTotal),
                    reasons:suggestionStats.byCategory.length?suggestionStats.byCategory.map(c=>`${c.label} ${c.total}건`).join(' · '):'추출 의견 없음',
                },
            ],
        }]:[]),
    ];
    const summary='제출 '+rows.length+'건 · 1·2세대 '+old+'건 · 3세대 '+third+'건 · 기타 '+(rows.length-third-old)+'건';
    const validation=offline?'판정 '+reviewed+'건 · 대조 일치 '+matches+'건 · 대조 전 '+(rows.length-reviewed)+'건'+(correctionCount>0?' · 인라인 보정 '+correctionCount+'건':''):'조회 시점의 기록과 후속 조치 기준';
    const note='기록 한 장을 한 건으로 집계합니다. 판독 표현은 실제 행동이나 재해 감소를 증명하지 않습니다.';
    function save(){
        // Build the offline report exclusively from aggregate text nodes.
        const root=document.createElement('main');
        const add=(parent:HTMLElement,tag:string,text:string)=>{
            const node=document.createElement(tag);
            node.textContent=text;parent.append(node);return node;
        };
        const head=add(root,'header','');
        add(head,'small','PSI　 /　 참여 근거 보고　 ·　 '+RULE);
        add(head,'h1','참여와 현장 개선');
        add(head,'div',period+'　·　'+basis);
        add(head,'div',filterText||'전체 조건');
        add(root,'h2',summary);
        add(root,'p',validation);
        for(const block of blocks){
            const section=add(root,'section','');
            add(section,'h2',block.name);
            for(const s of block.stats){
                const item=add(section,'article','');
                const title=add(item,'div','');
                add(title,'b',s.label);
                add(title,'strong',s.rate+(s.total?'　('+s.yes+' / '+s.total+'건)':''));
                add(item,'p',s.definition);
                if(s.reasons)add(item,'small','제외 내역　'+s.reasons);
            }
        }
        add(root,'footer',note+'　선택 조건이 포함된 내부 검토용 자료입니다.');
        const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none'">
<title>PSI · 참여와 현장 개선</title><style>
body{margin:0;background:#edf3f5;color:#112e43;font:15px/1.6 system-ui,sans-serif;overflow-wrap:anywhere}
main{margin:auto;max-width:840px;padding:4vw;background:white}
header{padding:28px;background:linear-gradient(125deg,#0e2339,#075e5e);color:white;border-radius:16px}
h1{font-size:28px;margin:8px 0}h2{font-size:18px;margin:25px 0 8px;break-after:avoid}
section{border-top:2px solid #067569;margin-top:24px}article{padding:12px 0;border-top:1px solid #d9e1e8;break-inside:avoid}
article div{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}strong{color:#006d5c}
p,article small,footer{font-size:13px;color:#465d70;margin:2px 0}footer{background:#eef8f6;padding:14px;margin-top:20px}
@page{size:A4;margin:15mm}@media print{body{background:white}main{padding:0}header{border:1px solid #0e4342;color:#0e4342;background:white;padding:12px}article{padding:6px 0}}
</style></head><body>`+root.outerHTML+'</body></html>';
        downloadText(html,'PSI-report-'+Date.now()+'.html','text/html');
    }
    function buildInterchange(){
        return buildPsiInterchangePackage(sourceRecords||[],{
            paperDecisions:Object.fromEntries(decisions.entries()),
            paperKeyByRecordId,
            siteLabel:filterText||'전체 현장',
            roundNote:basis,
        });
    }
    function exportInterchangeJson(){
        downloadText(JSON.stringify(buildInterchange(),null,2),'PSI-interchange-v1-'+Date.now()+'.json','application/json');
    }
    function exportInterchangeCsv(){
        downloadText(buildPsiInterchangeCsv(buildInterchange()),'PSI-interchange-v1-'+Date.now()+'.csv','text/csv');
    }
    return <div className="pw-report">
        <div className="pw-report-head">
            <small>05　/　성과 보고　·　{RULE}</small><h3>참여와 현장 개선</h3>
            <div>{period}　·　{basis}</div>
            <p>{filterText||'전체 조건'}</p><strong>{summary}</strong><p>{validation}</p>
        </div>
        <div className="pw-blocks">{blocks.map(block=><section key={block.name}>
            <h4>{block.name}</h4>
            {block.stats.map(s=><details key={s.label}><summary><span>{s.label}</span>
                <b>{s.rate}</b><small>{s.total?s.yes+'/'+s.total+'건':'집계 대상 없음'}</small></summary>
                <p>{s.definition} · {s.reasons||'제외 없음'}</p></details>)}
        </section>)}</div>
        <p>{note} 지표 이름을 누르면 계산 기준과 제외 사유를 볼 수 있습니다.</p>
        <p className="pe-note" role="note"><b>{PRIVACY_MODE_GUIDE['external-masked'].shortBadge} 적용:</b> {PRIVACY_MODE_GUIDE['external-masked'].description}</p>
        <p className="pe-save-scope">저장 범위　{period} · {rows.length}건 · {basis}<br/>{filterText}</p>
        <div className="pw-transfers"><button type="button" className="pw-primary" onClick={save}>보고서 저장 · 인쇄용 (비식별)</button>
            <button type="button" className="pe-tool" onClick={exportCsv}>월별 CSV 저장 (비식별)</button>
            {sourceRecords && sourceRecords.length===rows.length && <details><summary>외부 연동 · 선택한 {rows.length}건</summary><p>원래 작성일과 기록의 회차 ID가 유지됩니다. 전달 전에 포함 항목을 확인하세요.</p>
                <button type="button" className="pe-tool" onClick={exportInterchangeJson}>타 프로그램 연동 JSON (표준 규격)</button>
                <button type="button" className="pe-tool" onClick={exportInterchangeCsv}>타 프로그램 연동 CSV (엑셀·BI용)</button>
            </details>}
        </div>
    </div>;
}

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {
    PsiRa02ExperienceSource,
    PsiRa02SiteCheckNeed,
    WorkerRecord,
} from '../../types';
import type {Evidence} from '../../utils/psiEvidence';
import {PSI_RA_02_Q2_OPTIONS} from '../../utils/psiRa02V22';
import {
    paperContent,
    rosterMatchStatusLabel,
    verdictLabels,
    type Decisions,
    type PaperCorrectionAuditEntry,
    type PaperCorrections,
    type PaperRecordCorrection,
    type Verdict,
} from '../../utils/psiPaperReview';
import {formatWorkerLabelByPrivacy, type PrivacyExportMode} from '../../utils/rolePrivacyGate';
import {
    rankSignatureCandidates,
    type SignatureBankIndex,
    type SignatureReferenceEntry,
} from '../../utils/signatureReferenceBank';

const HAZARD_LABEL_MAP = new Map(PSI_RA_02_Q2_OPTIONS.map((o) => [o.key as string, o.labelKo]));
const Q3_EXP_OPTIONS: Array<[PsiRa02ExperienceSource, string]> = [
    ['unknown', '미확인'],
    ['direct', '직접 겪음'],
    ['witnessed', '목격함'],
    ['anticipated', '예상 위험'],
];
const Q3_CHECK_OPTIONS: Array<[PsiRa02SiteCheckNeed, string]> = [
    ['unknown', '미확인'],
    ['needed', '현장 확인 필요'],
    ['not_needed', '불필요'],
];
const Q3_EXP_LABEL = new Map<string, string>(Q3_EXP_OPTIONS);
const Q3_CHECK_LABEL = new Map<string, string>(Q3_CHECK_OPTIONS);

function buildEditableSlots(answers: Array<[string, string, string]>, isThirdGen: boolean): Array<[string, string, string]> {
    if (answers.length > 0) return answers.map(([q, a, ko]) => [q, a, ko]);
    const count = isThirdGen ? 4 : 5;
    return Array.from({length: count}, (_, i) => [String(i + 1), '', '']);
}

function SignatureThumb({thumbFile,thumbDataUri,alt}:{thumbFile?:File;thumbDataUri?:string;alt:string}){
    const [url,setUrl]=useState('');
    useEffect(()=>{
        if(thumbDataUri||!thumbFile){setUrl('');return;}
        const next=URL.createObjectURL(thumbFile);
        setUrl(next);
        return ()=>URL.revokeObjectURL(next);
    },[thumbFile,thumbDataUri]);
    const src=thumbDataUri||url;
    if(!src)return <span className="pw-sig-empty">미등록</span>;
    return <img src={src} alt={alt} draggable={false} loading="lazy"/>;
}

type Props={
    rows:Evidence[];
    files:File[];
    start:number;
    decisions:Decisions;
    corrections?:PaperCorrections;
    onCorrectionChange?:(next:PaperCorrections)=>void;
    signatureBank?:SignatureBankIndex;
    notSubmittedNames?:ReadonlySet<string>;
    notSubmittedTradesByName?:Readonly<Record<string,string>>;
    editorName?:string;
    onChange:(next:Decisions)=>void;
    onSave:()=>void|false;
    onClose:()=>void;
};

export function PaperDesk({
    rows,
    files,
    start,
    decisions,
    corrections,
    onCorrectionChange,
    signatureBank,
    notSubmittedNames,
    notSubmittedTradesByName,
    editorName='현장 관리자',
    onChange,
    onSave,
    onClose,
}:Props){
    const dialog=useRef<HTMLDialogElement>(null);
    const scanRef=useRef<HTMLDivElement>(null);
    const cache=useRef<{file:File;records:WorkerRecord[]}|undefined>(undefined);
    const [index,setIndex]=useState(start);
    const [zoom,setZoom]=useState(0);
    const [highContrast,setHighContrast]=useState(false);
    const [hidden,setHidden]=useState(false);
    const [privacyMode,setPrivacyMode]=useState<PrivacyExportMode>('internal-realname');
    const [sigSearch,setSigSearch]=useState('');
    const [sigLimit,setSigLimit]=useState(6);
    const [editing,setEditing]=useState(false);
    const [focusQuestionIdx,setFocusQuestionIdx]=useState<number|null>(null);
    const [draftName,setDraftName]=useState('');
    const [draftJob,setDraftJob]=useState('');
    const [draftNat,setDraftNat]=useState('');
    const [draftDate,setDraftDate]=useState('');
    const [draftAnswers,setDraftAnswers]=useState<Array<[string,string,string]>>([]);
    const [draftHazards,setDraftHazards]=useState<string[]>([]);
    const [draftQ3Exp,setDraftQ3Exp]=useState<PsiRa02ExperienceSource>('unknown');
    const [draftQ3Check,setDraftQ3Check]=useState<PsiRa02SiteCheckNeed>('unknown');
    const [draftQ4Personal,setDraftQ4Personal]=useState('');
    const [draftQ4Request,setDraftQ4Request]=useState('');
    const [draftRisk,setDraftRisk]=useState<'상'|'중'|'하'|''>('');
    const answerAreaRefs=useRef<Array<HTMLTextAreaElement|null>>([]);
    const [current,setCurrent]=useState<Awaited<ReturnType<typeof paperContent>>>();
    const [failed,setFailed]=useState(false);
    const [decoded,setDecoded]=useState('');
    const [undo,setUndo]=useState<{index:number;old?:Verdict}>();
    const [message,setMessage]=useState('');
    const safeIndex=rows.length>0?Math.min(Math.max(0,index),rows.length-1):0;
    const row=rows[safeIndex],paper=row?.paper;
    const content=paper&&current?.key===paper.key?current:undefined;
    const savedCorrection=paper?corrections?.get(paper.key):undefined;
    const status=paper?decisions.get(paper.key):undefined;
    const verified=rows.filter(r=>r.paper&&decisions.has(r.paper.key)).length;

    const effectiveName=savedCorrection?.name!==undefined?savedCorrection.name:(content?.worker.name||'');
    const effectiveJob=savedCorrection?.jobField!==undefined?savedCorrection.jobField:(content?.worker.jobField||'');
    const effectiveNat=savedCorrection?.nationality!==undefined?savedCorrection.nationality:(content?.worker.nationality||'');
    const effectiveDate=savedCorrection?.date!==undefined?savedCorrection.date:(content?.worker.date||row?.day||'');
    const effectiveAnswers=savedCorrection?.answers||content?.answers||[];
    const structured=content?.worker.structured;
    const isThirdGen=Boolean(structured?.isThirdGen);
    const effectiveHazards=savedCorrection?.selectedHazards!==undefined?savedCorrection.selectedHazards:(structured?.selectedHazards||[]);
    const effectiveQ3Exp=savedCorrection?.q3ExperienceSource!==undefined?savedCorrection.q3ExperienceSource:(structured?.q3ExperienceSource||'unknown');
    const effectiveQ3Check=savedCorrection?.q3SiteCheckNeed!==undefined?savedCorrection.q3SiteCheckNeed:(structured?.q3SiteCheckNeed||'unknown');
    const effectiveQ4Personal=savedCorrection?.q4PersonalAction!==undefined?savedCorrection.q4PersonalAction:(structured?.q4PersonalAction||'');
    const effectiveQ4Request=savedCorrection?.q4SiteRequest!==undefined?savedCorrection.q4SiteRequest:(structured?.q4SiteRequest||'');
    const effectiveRisk=savedCorrection?.selfAssessedRiskLevel!==undefined?savedCorrection.selfAssessedRiskLevel:(structured?.selfAssessedRiskLevel||'');
    const draftHazardConflict=draftHazards.length>1&&(draftHazards.includes('unknown')||draftHazards.includes('none'));
    const effectiveHazardConflict=effectiveHazards.length>1&&(effectiveHazards.includes('unknown')||effectiveHazards.includes('none'));
    const canConfirmOk=Boolean(content&&!failed&&decoded===paper?.key&&(effectiveAnswers.length>0||effectiveHazards.length>0));

    useEffect(()=>{
        const el=dialog.current;
        if(!el)return;
        if(!el.open)el.showModal();
        const obscure=()=>{if(document.hidden)setHidden(true);};
        document.addEventListener('visibilitychange',obscure);
        return ()=>{if(el.open)el.close();document.removeEventListener('visibilitychange',obscure);};
    },[]);

    useEffect(()=>{
        if(!paper){
            setCurrent(undefined);setDecoded('');setFailed(false);setZoom(0);setEditing(false);setSigSearch('');setSigLimit(6);
            return;
        }
        let disposed=false;
        setCurrent(undefined);setDecoded('');setFailed(false);setZoom(0);setEditing(false);setSigSearch('');setSigLimit(6);
        async function open(){
            const file=files[paper.file];
            if(!file)throw Error('missing-file');
            if(cache.current?.file!==file){
                cache.current=undefined;
                const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
                if(disposed)return;
                cache.current={file,records:data.records};
            }
            const record=cache.current!.records[paper.row];
            if(!record)throw Error('missing-record');
            const next=await paperContent(record);
            if(next.key!==paper.key)throw Error();
            if(!disposed)setCurrent(next);
        }
        void open().catch(()=>{if(!disposed)setFailed(true);});
        return ()=>{disposed=true;};
    },[paper,files]);

    const openInlineEdit=useCallback((targetQuestionIndex?:number)=>{
        if(!content)return;
        setDraftName(savedCorrection?.name!==undefined?savedCorrection.name:content.worker.name);
        setDraftJob(savedCorrection?.jobField!==undefined?savedCorrection.jobField:content.worker.jobField);
        setDraftNat(savedCorrection?.nationality!==undefined?savedCorrection.nationality:content.worker.nationality);
        setDraftDate(savedCorrection?.date!==undefined?savedCorrection.date:content.worker.date);
        const s=content.worker.structured;
        setDraftAnswers(buildEditableSlots(savedCorrection?.answers||content.answers,s.isThirdGen));
        setDraftHazards([...(savedCorrection?.selectedHazards!==undefined?savedCorrection.selectedHazards:s.selectedHazards)]);
        setDraftQ3Exp((savedCorrection?.q3ExperienceSource!==undefined?savedCorrection.q3ExperienceSource:s.q3ExperienceSource||'unknown') as PsiRa02ExperienceSource);
        setDraftQ3Check((savedCorrection?.q3SiteCheckNeed!==undefined?savedCorrection.q3SiteCheckNeed:s.q3SiteCheckNeed||'unknown') as PsiRa02SiteCheckNeed);
        setDraftQ4Personal(savedCorrection?.q4PersonalAction!==undefined?savedCorrection.q4PersonalAction:s.q4PersonalAction);
        setDraftQ4Request(savedCorrection?.q4SiteRequest!==undefined?savedCorrection.q4SiteRequest:s.q4SiteRequest);
        setDraftRisk((savedCorrection?.selfAssessedRiskLevel!==undefined?savedCorrection.selfAssessedRiskLevel:s.selfAssessedRiskLevel||'') as '상'|'중'|'하'|'');
        setFocusQuestionIdx(typeof targetQuestionIndex==='number'?targetQuestionIndex:null);
        setEditing(true);
    },[content,savedCorrection]);

    useEffect(()=>{
        if(!editing||focusQuestionIdx===null)return;
        const el=answerAreaRefs.current[focusQuestionIdx];
        if(el){
            el.scrollIntoView({block:'center',behavior:'smooth'});
            el.focus();
        }
        setFocusQuestionIdx(null);
    },[editing,focusQuestionIdx]);

    const toggleDraftHazard=(key:string)=>{
        setDraftHazards((prev)=>prev.includes(key)?prev.filter((k)=>k!==key):[...prev,key]);
    };

    const addDraftAnswerSlot=()=>{
        setDraftAnswers((prev)=>{
            const nextNo=String(prev.length+1);
            return [...prev,[nextNo,'','']];
        });
    };

    const saveInlineEdit=()=>{
        if(!paper||!content||!onCorrectionChange)return;
        const now=new Date().toISOString();
        const prevName=savedCorrection?.name!==undefined?savedCorrection.name:content.worker.name;
        const prevJob=savedCorrection?.jobField!==undefined?savedCorrection.jobField:content.worker.jobField;
        const prevNat=savedCorrection?.nationality!==undefined?savedCorrection.nationality:content.worker.nationality;
        const prevDate=savedCorrection?.date!==undefined?savedCorrection.date:content.worker.date;
        const prevAns=savedCorrection?.answers||content.answers;
        const audit:PaperCorrectionAuditEntry[]=[...(savedCorrection?.audit||[])];
        const push=(field:string,before:string,after:string)=>{
            if(before.trim()!==after.trim())audit.push({field,before,after,editedAt:now,editedBy:editorName});
        };
        push('성명',prevName,draftName);
        push('공종',prevJob,draftJob);
        push('국적',prevNat,draftNat);
        push('작성일',prevDate,draftDate);
        draftAnswers.forEach(([q,a,ko],qi)=>{
            const [,,pko]=prevAns[qi]||['','',''];
            const pa=(prevAns[qi]||['','',''])[1];
            push(`문항${q||qi+1} 원문`,pa,a);
            push(`문항${q||qi+1} 번역`,pko,ko);
        });
        const prevHazardKey=[...effectiveHazards].sort().join(',');
        const nextHazardKey=[...draftHazards].sort().join(',');
        const hazardsChanged=prevHazardKey!==nextHazardKey;
        if(hazardsChanged)push('위험 체크',prevHazardKey,nextHazardKey);
        if(isThirdGen){
            push('3번 경험 구분',effectiveQ3Exp,draftQ3Exp);
            push('3번 현장 확인',effectiveQ3Check,draftQ3Check);
            push('4번 개인 행동',effectiveQ4Personal,draftQ4Personal);
            push('4번 현장 요청',effectiveQ4Request,draftQ4Request);
        }else{
            push('자가 위험등급',effectiveRisk,draftRisk);
        }
        const nextEntry:PaperRecordCorrection={
            name:draftName.trim(),
            jobField:draftJob.trim(),
            nationality:draftNat.trim(),
            date:draftDate.trim(),
            answers:draftAnswers.map(([q,a,ko])=>[q,a,ko]),
            selectedHazards:hazardsChanged||savedCorrection?.selectedHazards!==undefined?draftHazards:undefined,
            q3ExperienceSource:isThirdGen&&(draftQ3Exp!==effectiveQ3Exp||savedCorrection?.q3ExperienceSource!==undefined)?draftQ3Exp:undefined,
            q3SiteCheckNeed:isThirdGen&&(draftQ3Check!==effectiveQ3Check||savedCorrection?.q3SiteCheckNeed!==undefined)?draftQ3Check:undefined,
            q4PersonalAction:isThirdGen&&(draftQ4Personal!==effectiveQ4Personal||savedCorrection?.q4PersonalAction!==undefined)?draftQ4Personal.trim():undefined,
            q4SiteRequest:isThirdGen&&(draftQ4Request!==effectiveQ4Request||savedCorrection?.q4SiteRequest!==undefined)?draftQ4Request.trim():undefined,
            selfAssessedRiskLevel:!isThirdGen&&(draftRisk!==effectiveRisk||savedCorrection?.selfAssessedRiskLevel!==undefined)?draftRisk:undefined,
            editedAt:now,
            editedBy:editorName,
            audit,
        };
        const nextMap=new Map(corrections||[]);
        nextMap.set(paper.key,nextEntry);
        onCorrectionChange(nextMap);
        setEditing(false);
        setMessage(`체크·판독문 보정을 적용했습니다. (감사이력 ${audit.length}건)`);
    };

    const sigCandidates=useMemo(()=>rankSignatureCandidates(signatureBank,{
        currentName:effectiveName,
        rawName:content?.worker.rawName,
        trade:effectiveJob,
        notSubmittedNames,
        notSubmittedTradesByName,
        searchText:sigSearch,
        limit:sigLimit,
    }),[signatureBank,effectiveName,content?.worker.rawName,effectiveJob,notSubmittedNames,notSubmittedTradesByName,sigSearch,sigLimit]);

    const applySignatureCandidate=(entry:SignatureReferenceEntry)=>{
        if(!paper||!content||!onCorrectionChange)return;
        const now=new Date().toISOString();
        const prevName=effectiveName;
        const prevJob=effectiveJob;
        const nextJob=entry.standardTrade&&entry.standardTrade!=='미확인'?entry.standardTrade:prevJob;
        const audit:PaperCorrectionAuditEntry[]=[...(savedCorrection?.audit||[])];
        if(prevName.trim()!==entry.workerName.trim()){
            audit.push({field:'성명(서명·필체 대조)',before:prevName,after:entry.workerName,editedAt:now,editedBy:editorName});
        }
        if(prevJob.trim()!==nextJob.trim()){
            audit.push({field:'공종(서명·필체 대조)',before:prevJob,after:nextJob,editedAt:now,editedBy:editorName});
        }
        const nextEntry:PaperRecordCorrection={
            ...(savedCorrection||{}),
            name:entry.workerName,
            jobField:nextJob,
            nationality:effectiveNat,
            date:effectiveDate,
            answers:effectiveAnswers.map(([q,a,ko])=>[q,a,ko]),
            editedAt:now,
            editedBy:editorName,
            audit,
        };
        const nextMap=new Map(corrections||[]);
        nextMap.set(paper.key,nextEntry);
        onCorrectionChange(nextMap);
        setMessage(`서명·필체 대조 확정: ${entry.workerName} (${nextJob})`);
    };

    const zoomToNameAndSig=()=>{
        setZoom(2.2);
        requestAnimationFrame(()=>{
            scanRef.current?.scrollTo({top:0,behavior:'smooth'});
        });
    };

    const zoomToCheckboxes=()=>{
        setZoom(2.2);
        requestAnimationFrame(()=>{
            const el=scanRef.current;
            if(el)el.scrollTo({top:Math.round(el.scrollHeight*0.35),behavior:'smooth'});
        });
    };

    const go=useCallback((n:number)=>{
        if(n>=0&&n<rows.length){setIndex(n);setMessage('');}
    },[rows.length]);

    const decide=useCallback((v:Verdict)=>{
        if(!paper || !content || (v==='ok' && !canConfirmOk))return;
        setUndo({index:safeIndex,old:status});
        onChange(new Map(decisions).set(paper.key,v));
        const last=safeIndex===rows.length-1;
        if(!last)setIndex(safeIndex+1);
        setMessage((safeIndex+1)+'번째 · '+verdictLabels[v]+(last?' · 마지막 기록입니다':''));
    },[paper,content,canConfirmOk,safeIndex,status,onChange,decisions,rows.length]);

    const revert=useCallback(()=>{
        if(!undo)return;
        const next=new Map(decisions),key=rows[undo.index]?.paper?.key;
        if(!key)return;
        if(undo.old)next.set(key,undo.old);else next.delete(key);
        onChange(next);go(undo.index);setUndo(undefined);setMessage('직전 판정을 취소했습니다.');
    },[undo,decisions,rows,onChange,go]);

    useEffect(()=>{
        const onWindowKeyDown=(e:KeyboardEvent)=>{
            if(hidden)return;
            const target=e.target as HTMLElement|null;
            const tag=target?.tagName;
            if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||target?.isContentEditable)return;
            if(e.ctrlKey||e.metaKey||e.altKey)return;
            const k=e.key;
            if(k==='1'){e.preventDefault();decide('ok');}
            else if(k==='2'){e.preventDefault();decide('flag');}
            else if(k==='3'){e.preventDefault();decide('hold');}
            else if(k==='ArrowLeft'){e.preventDefault();go(safeIndex-1);}
            else if(k==='ArrowRight'){e.preventDefault();go(safeIndex+1);}
            else if(k==='z'||k==='Z'){e.preventDefault();revert();}
            else if(k==='+'||k==='='){e.preventDefault();setZoom(v=>Math.min(5,(v||1)+0.5));}
            else if(k==='-'){e.preventDefault();setZoom(v=>v<=1?0:v-0.5);}
            else if(k==='0'){e.preventDefault();setZoom(0);}
            else if((k==='e'||k==='E')&&onCorrectionChange){e.preventDefault();if(editing)setEditing(false);else openInlineEdit();}
            else if(k==='m'||k==='M'){e.preventDefault();setPrivacyMode(p=>p==='internal-realname'?'external-masked':'internal-realname');}
        };
        window.addEventListener('keydown',onWindowKeyDown);
        return ()=>window.removeEventListener('keydown',onWindowKeyDown);
    },[hidden,decide,go,safeIndex,revert,onCorrectionChange,editing,openInlineEdit]);

    if(!row||!paper)return null;

    const displayName=formatWorkerLabelByPrivacy(effectiveName,privacyMode,safeIndex);

    return createPortal(<dialog ref={dialog} className="pw-desk" aria-label="수기 원본 검증"
        onCancel={e=>{e.preventDefault();onClose();}}>
        {hidden?<div className="pw-cover"><strong>개인정보 보호를 위해 화면을 가렸습니다</strong>
            <button type="button" onClick={()=>{setHidden(false);setDecoded('');}}>다시 보기</button>
            <button type="button" onClick={onClose}>닫기</button></div>:
        <div className="pw-sheet">
            <header><div><small>PSI　/　원본 검증</small><strong>수기와 판독문 대조</strong></div>
                <button type="button"
                    className={privacyMode==='external-masked'?'pw-privacy-active':''}
                    onClick={()=>setPrivacyMode(p=>p==='internal-realname'?'external-masked':'internal-realname')}>
                    {privacyMode==='internal-realname'?'실명 대조 중 (M)':'발표 마스킹 중 (M)'}
                </button>
                <button type="button" onClick={()=>setHidden(true)}>화면 가리기</button>
                <button type="button" onClick={onClose}>닫기</button></header>
            <div className="pw-page">
                <button type="button" disabled={!index} onClick={()=>go(index-1)}>‹ 이전</button>
                <select aria-label="대조할 기록" value={index} onChange={e=>go(+e.target.value)}>
                    {rows.map((r,i)=>{
                        const corr=r.paper?corrections?.get(r.paper.key):undefined;
                        const nm=formatWorkerLabelByPrivacy(corr?.name!==undefined?corr.name:r.workerName,privacyMode,i);
                        const tr=corr?.jobField!==undefined?corr.jobField:r.trade;
                        return <option key={r.id} value={i}>{i+1} / {rows.length} · {nm} ({tr}) · {r.nationality||r.language} · {r.day} · {r.page||'?'}쪽</option>;
                    })}
                </select>
                <button type="button" disabled={index===rows.length-1} onClick={()=>go(index+1)}>다음 ›</button>
                <span>{row.form}{content?.worker.formRevision?` · ${content.worker.formRevision}`:''} · {row.language} · {row.source}</span>
            </div>
            <div className="pw-pair" key={paper.key}>
                <section>
                    <div className="pw-sub"><b>수기 원본</b>
                        <button type="button" onClick={()=>setZoom(0)}>한 장</button>
                        <button type="button" onClick={()=>setZoom(1)}>폭 맞춤</button>
                        <button type="button" onClick={zoomToNameAndSig}>이름·서명 확대</button>
                        <button type="button" onClick={zoomToCheckboxes}>체크란 확대</button>
                        <button type="button" aria-pressed={highContrast} onClick={()=>setHighContrast(v=>!v)}>체크 진하게</button>
                        <button type="button" aria-label="축소" onClick={()=>setZoom(v=>v<=1?0:v-.5)}>−</button>
                        <button type="button" aria-label="확대" onClick={()=>setZoom(v=>Math.min(5,(v||1)+.5))}>＋</button></div>
                    <div className="pw-scan" ref={scanRef} tabIndex={0}>
                        {failed?<p>이미지를 열 수 없습니다. 최종본을 다시 선택해 주세요.</p>:!content?<p>원본을 여는 중입니다…</p>:
                            content.image?<img alt="수기 원본 기록지" draggable={false} src={content.image}
                                className={highContrast?'is-high-contrast':undefined}
                                style={{width:zoom?zoom*100+'%':'100%',height:zoom?'auto':'100%'}}
                                onLoad={e=>{if(e.currentTarget.naturalWidth)setDecoded(paper.key);}} onError={()=>setFailed(true)}/>:
                            <p>이미지가 없어 일치로 판정할 수 없습니다. PDF 원본을 확인하세요.</p>}
                    </div>
                </section>
                <section>
                    <div className="pw-sub">
                        <b>판독문과 한국어 번역</b>
                        {onCorrectionChange&&content&&<button type="button" onClick={()=>editing?setEditing(false):openInlineEdit()}>
                            {editing?'보정 취소':'인라인 보정 (E)'}
                        </button>}
                        <span>{status?verdictLabels[status]:'대조 전'}</span>
                    </div>
                    <div className="pw-answers" tabIndex={0}>
                        {content?.worker&&<section className="pw-worker-card" aria-label="근로자 및 현장 식별 대조 정보">
                            <div className="pw-worker-head">
                                <strong>근로자 · 현장 식별 정보</strong>
                                <div className="pw-worker-badges">
                                    <span className={`pw-badge is-${content.worker.rosterMatchStatus||'unknown'}`}>
                                        {rosterMatchStatusLabel(content.worker.rosterMatchStatus)}
                                        {privacyMode==='internal-realname'&&content.worker.rosterNo?` #${content.worker.rosterNo}`:''}
                                    </span>
                                    {content.worker.nameConfidence!==null&&<span className="pw-badge is-neutral">이름 신뢰도 {Math.round(content.worker.nameConfidence*100)}%</span>}
                                    {content.worker.signaturePresent!==null&&<span className={`pw-badge ${content.worker.signaturePresent?'is-exact':'is-unmatched'}`}>{content.worker.signaturePresent?'서명 확인':'서명 미확인'}</span>}
                                    {content.worker.sessionRoundId&&<span className="pw-badge is-neutral">회차 {content.worker.sessionRoundId}</span>}
                                    {content.worker.q2ValidationStatus==='conflict'&&<span className="pw-badge is-unmatched">2번 선택 충돌</span>}
                                    {savedCorrection&&<span className="pw-badge is-exact">보정됨 · {savedCorrection.audit.length}건</span>}
                                </div>
                            </div>
                            {editing?<div className="pw-inline-grid">
                                <label>성명<input value={draftName} onChange={e=>setDraftName(e.target.value)}/></label>
                                <label>공종<input value={draftJob} onChange={e=>setDraftJob(e.target.value)}/></label>
                                <label>국적<input value={draftNat} onChange={e=>setDraftNat(e.target.value)}/></label>
                                <label>작성일<input value={draftDate} onChange={e=>setDraftDate(e.target.value)} placeholder="YYYY-MM-DD"/></label>
                            </div>:<dl className="pw-worker-grid">
                                <div>
                                    <dt>성명</dt>
                                    <dd>
                                        <b>{displayName}</b>
                                        {privacyMode==='internal-realname'&&content.worker.rawName&&content.worker.rawName!==effectiveName&&<small>원판독: {content.worker.rawName} → 보정: {effectiveName||'미확인'}</small>}
                                    </dd>
                                </div>
                                <div>
                                    <dt>공종</dt>
                                    <dd>
                                        <b>{effectiveJob||'공종 미확인'}</b>
                                        {(content.worker.rosterRawRole||content.worker.rawJobField)&&<small>
                                            {[content.worker.rosterRawRole&&`출력부: ${content.worker.rosterRawRole}`,content.worker.rawJobField&&content.worker.rawJobField!==effectiveJob&&`원판독: ${content.worker.rawJobField}`].filter(Boolean).join(' · ')}
                                        </small>}
                                    </dd>
                                </div>
                                <div>
                                    <dt>국적 / 언어</dt>
                                    <dd><b>{effectiveNat||'국적 미확인'}</b><small>작성 언어: {content.worker.languageCode||row.language}</small></dd>
                                </div>
                                <div>
                                    <dt>작성일 / 현장 / 단계</dt>
                                    <dd><b>{effectiveDate||row.day}</b><small>{[content.worker.siteName||row.site,content.worker.projectPhase||row.phase,privacyMode==='internal-realname'&&content.worker.teamLeader&&`반장: ${content.worker.teamLeader}`].filter(Boolean).join(' · ')}</small></dd>
                                </div>
                            </dl>}
                            {content.worker.reviewReasons.length>0&&<div className="pw-worker-reasons">
                                {content.worker.reviewReasons.map((reason,ri)=><span key={ri}>{reason}</span>)}
                            </div>}
                            <p className="pw-worker-note">
                                {privacyMode==='internal-realname'
                                    ?'현장·본사 원문 대조용 실명·공종 정보입니다. 외부 보고·인쇄물 저장 시에는 자동 제외됩니다.'
                                    :'발표 마스킹 활성화됨: 회의실 시연용으로 성명·출력부 번호를 가려 표시합니다.'}
                            </p>
                        </section>}
                        {content?.worker&&signatureBank&&signatureBank.totalWorkers>0&&<section className="pw-sig-panel" aria-label="기준 이름·서명 필체 대조">
                            <div className="pw-sig-head">
                                <strong>기준 이름·서명 필체 대조 ({signatureBank.totalWorkers.toLocaleString()}명 DB)</strong>
                                {privacyMode==='internal-realname'&&<input type="search" value={sigSearch} onChange={e=>{setSigSearch(e.target.value);setSigLimit(6);}} placeholder="전체 이름·공종 검색…" aria-label="서명 DB 검색"/>}
                            </div>
                            {privacyMode==='external-masked'?<p className="pw-sig-masked">발표 마스킹 중에는 서명·필체 기준 카드가 숨겨집니다. (M 키로 해제)</p>:<>
                                {sigCandidates.length>0?<div className="pw-sig-grid">
                                    {sigCandidates.map((cand)=><div key={cand.entry.id} className={`pw-sig-card${cand.isAssignedMatch?' is-assigned':cand.isNotSubmittedCandidate?' is-nonsub':''}`}>
                                        <div className="pw-sig-card-head">
                                            <b>{cand.entry.workerName}</b>
                                            <span>{cand.entry.standardTrade}{cand.entry.rawFolder&&cand.entry.rawFolder!==cand.entry.standardTrade?` · ${cand.entry.rawFolder}`:''}</span>
                                        </div>
                                        {cand.reasonTags.length>0&&<div className="pw-sig-tags">{cand.reasonTags.map((t)=><small key={t}>{t}</small>)}</div>}
                                        <div className="pw-sig-imgs">
                                            <figure><figcaption>_1 자필이름</figcaption><SignatureThumb thumbFile={cand.entry.nameFile} thumbDataUri={cand.entry.nameDataUri} alt={`${cand.entry.workerName} 자필이름`}/></figure>
                                            <figure><figcaption>_2 자필서명</figcaption><SignatureThumb thumbFile={cand.entry.sigFile} thumbDataUri={cand.entry.sigDataUri} alt={`${cand.entry.workerName} 자필서명`}/></figure>
                                        </div>
                                        {onCorrectionChange&&<button type="button" className="pw-sig-apply" onClick={()=>applySignatureCandidate(cand.entry)}>
                                            이 근로자로 확정
                                        </button>}
                                    </div>)}
                                </div>:<p className="pw-sig-masked">조건에 맞는 서명 후보가 없습니다. 상단 검색창으로 전체 {signatureBank.totalWorkers.toLocaleString()}명을 조회하세요.</p>}
                                {!sigSearch&&sigCandidates.length>=sigLimit&&sigLimit<20&&<button type="button" className="pw-sig-more" onClick={()=>setSigLimit((v)=>v+6)}>후보 더 보기</button>}
                            </>}
                        </section>}
                        {content?.worker&&<section className="pw-check-card" aria-label="체크 및 선택 항목 대조">
                            <div className="pw-check-head">
                                <strong>체크 · 선택 항목 대조</strong>
                                {onCorrectionChange&&!editing&&<button type="button" className="pw-check-edit-btn" onClick={()=>openInlineEdit()}>
                                    체크·문항 수정 (E)
                                </button>}
                            </div>
                            {editing?<>
                                <div className="pw-hazard-grid" role="group" aria-label="위험요인 체크 선택">
                                    {PSI_RA_02_Q2_OPTIONS.map((opt)=><button key={opt.key} type="button"
                                        className={`pw-hazard-btn${opt.exclusive?' is-exclusive':''}`}
                                        aria-pressed={draftHazards.includes(opt.key)}
                                        onClick={()=>toggleDraftHazard(opt.key)}>
                                        {opt.labelKo}
                                    </button>)}
                                </div>
                                {draftHazardConflict&&<p className="pw-check-hint">‘모름’ 또는 ‘없음’은 단독 선택 항목입니다. 다른 위험과 함께 고르면 충돌 상태로 저장됩니다.</p>}
                                {isThirdGen?<div className="pw-edit-subgrid">
                                    <label>3번 경험 구분
                                        <select value={draftQ3Exp} onChange={e=>setDraftQ3Exp(e.target.value as PsiRa02ExperienceSource)}>
                                            {Q3_EXP_OPTIONS.map(([val,label])=><option key={val} value={val}>{label}</option>)}
                                        </select>
                                    </label>
                                    <label>3번 현장 확인 필요
                                        <select value={draftQ3Check} onChange={e=>setDraftQ3Check(e.target.value as PsiRa02SiteCheckNeed)}>
                                            {Q3_CHECK_OPTIONS.map(([val,label])=><option key={val} value={val}>{label}</option>)}
                                        </select>
                                    </label>
                                    <label>4번 개인 행동
                                        <input value={draftQ4Personal} onChange={e=>setDraftQ4Personal(e.target.value)} placeholder="내가 할 안전행동"/>
                                    </label>
                                    <label>4번 현장·관리자 요청
                                        <input value={draftQ4Request} onChange={e=>setDraftQ4Request(e.target.value)} placeholder="현장에 요청할 개선사항"/>
                                    </label>
                                </div>:<div>
                                    <small>자가 위험등급</small>
                                    <div className="pw-risk-btns" role="group" aria-label="자가 위험등급 선택">
                                        {(['상','중','하',''] as const).map((lv)=><button key={lv||'empty'} type="button"
                                            aria-pressed={draftRisk===lv}
                                            onClick={()=>setDraftRisk(lv)}>{lv||'미기재'}</button>)}
                                    </div>
                                </div>}
                            </>:<>
                                <div className="pw-hazard-chips">
                                    {effectiveHazards.length>0
                                        ? effectiveHazards.map((key)=><span key={key} className={`pw-hazard-chip${effectiveHazardConflict?' is-conflict':''}`}>
                                            {HAZARD_LABEL_MAP.get(key)||key}
                                        </span>)
                                        : <span className="pw-hazard-chip is-empty">체크된 위험 없음 — 원본 확인 필요</span>}
                                </div>
                                {effectiveHazardConflict&&<p className="pw-check-hint">2번 단독 선택(‘모름/없음’)과 다른 위험이 함께 체크되어 있습니다. 수정 버튼으로 정리하세요.</p>}
                                {isThirdGen?<div className="pw-check-meta">
                                    <span>3번 경험: <b>{Q3_EXP_LABEL.get(effectiveQ3Exp)||'미확인'}</b></span>
                                    <span>현장 확인: <b>{Q3_CHECK_LABEL.get(effectiveQ3Check)||'미확인'}</b></span>
                                    <span>4번 개인행동: <b>{effectiveQ4Personal||'미기재'}</b></span>
                                    <span>4번 현장요청: <b>{effectiveQ4Request||'미기재'}</b></span>
                                </div>:<div className="pw-check-meta">
                                    <span>자가 위험등급: <b>{effectiveRisk||'미기재'}</b></span>
                                    {structured?.hazardSource&&<span>분류 출처: <b>{structured.hazardSource==='explicit'?'직접 선택':structured.hazardSource==='mixed'?'혼합':structured.hazardSource==='inferred'?'문맥 추정':'분류 없음'}</b></span>}
                                </div>}
                            </>}
                        </section>}
                        {(paper.review||row.suspect||row.blank)&&<p>{[paper.review?'판독기 검토 표시':'',row.suspect?'오역 의심':'',row.blank?'백지 판독':''].filter(Boolean).join(' · ')}</p>}
                        {editing?<>
                            {draftAnswers.map(([q,a,ko],i)=><article key={i} className="pw-edit-article">
                                <small>문항 {q||i+1}</small>
                                <label>원문<textarea ref={el=>{answerAreaRefs.current[i]=el;}} rows={2} value={a} onChange={e=>setDraftAnswers(prev=>prev.map((x,xi)=>xi===i?[x[0],e.target.value,x[2]]:x))}/></label>
                                <label>한국어 번역<textarea rows={2} value={ko} onChange={e=>setDraftAnswers(prev=>prev.map((x,xi)=>xi===i?[x[0],x[1],e.target.value]:x))}/></label>
                            </article>)}
                            <div className="pw-edit-actions">
                                <button type="button" data-choice="ok" onClick={saveInlineEdit}>보정 적용 (감사이력 기록)</button>
                                <button type="button" onClick={addDraftAnswerSlot}>+ 문항 추가</button>
                                <button type="button" onClick={()=>setEditing(false)}>취소</button>
                            </div>
                        </>:effectiveAnswers.map(([q,a,ko],i)=><article key={i}>
                            <div className="pw-q-head">
                                <div>
                                    <small>문항 {q||i+1}</small>
                                    {!a&&<span className="pw-q-empty-badge">판독문 없음</span>}
                                </div>
                                {onCorrectionChange&&<button type="button" className="pw-q-edit-btn" onClick={()=>openInlineEdit(i)}>
                                    {a?'수정':'직접 입력'}
                                </button>}
                            </div>
                            <div dir="auto" className={!a?'is-empty-text':undefined}>{a||'판독문 없음'}</div>
                            {ko&&ko!==a?<p>한국어　{ko}</p>:!ko&&row.language!=='KO'&&a?<p>한국어 번역 없음</p>:null}
                        </article>)}
                        {content&&!effectiveAnswers.length&&!editing&&<div className="pw-no-answers">
                            <p>인식된 문항이 없습니다. 원본을 보고 체크 항목이나 답변을 직접 입력할 수 있습니다.</p>
                            {onCorrectionChange&&<button type="button" className="pw-check-edit-btn" onClick={()=>openInlineEdit(0)}>문항 직접 입력하기 (E)</button>}
                        </div>}
                    </div>
                </section>
            </div>
            <div className="pw-judge">
                <div>
                    <strong>{verified} / {rows.length}건 판정</strong>
                    <span role="status">{message||'단축키: 1 일치 · 2 수정필요 · 3 보류 · ←/→ 이동 · E 보정 · M 마스킹 · Z 취소'}</span>
                </div>
                <div>{(['ok','flag','hold'] as Verdict[]).map((v,vi)=><button type="button" key={v} data-choice={v} aria-pressed={v===status}
                    disabled={!content||(v==='ok'&&!canConfirmOk)}
                    onClick={()=>decide(v)}>{verdictLabels[v]} ({vi+1})</button>)}</div>
                <div><button type="button" disabled={!undo} onClick={revert}>직전 취소 (Z)</button>
                <button type="button" disabled={!decisions.size&&!(corrections&&corrections.size)} onClick={()=>{if(onSave()!==false)setMessage('판정·보정 파일을 다운로드했습니다.');}}>판정 저장</button></div>
            </div>
        </div>}
    </dialog>,document.body);
}

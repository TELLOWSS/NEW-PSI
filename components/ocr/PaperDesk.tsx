import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {WorkerRecord} from '../../types';
import type {Evidence} from '../../utils/psiEvidence';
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
    const [hidden,setHidden]=useState(false);
    const [privacyMode,setPrivacyMode]=useState<PrivacyExportMode>('internal-realname');
    const [sigSearch,setSigSearch]=useState('');
    const [sigLimit,setSigLimit]=useState(6);
    const [editing,setEditing]=useState(false);
    const [draftName,setDraftName]=useState('');
    const [draftJob,setDraftJob]=useState('');
    const [draftNat,setDraftNat]=useState('');
    const [draftDate,setDraftDate]=useState('');
    const [draftAnswers,setDraftAnswers]=useState<Array<[string,string,string]>>([]);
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

    const openInlineEdit=useCallback(()=>{
        if(!content)return;
        setDraftName(savedCorrection?.name!==undefined?savedCorrection.name:content.worker.name);
        setDraftJob(savedCorrection?.jobField!==undefined?savedCorrection.jobField:content.worker.jobField);
        setDraftNat(savedCorrection?.nationality!==undefined?savedCorrection.nationality:content.worker.nationality);
        setDraftDate(savedCorrection?.date!==undefined?savedCorrection.date:content.worker.date);
        setDraftAnswers((savedCorrection?.answers||content.answers).map(([q,a,ko])=>[q,a,ko]));
        setEditing(true);
    },[content,savedCorrection]);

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
        const nextEntry:PaperRecordCorrection={
            name:draftName.trim(),
            jobField:draftJob.trim(),
            nationality:draftNat.trim(),
            date:draftDate.trim(),
            answers:draftAnswers.map(([q,a,ko])=>[q,a,ko]),
            editedAt:now,
            editedBy:editorName,
            audit,
        };
        const nextMap=new Map(corrections||[]);
        nextMap.set(paper.key,nextEntry);
        onCorrectionChange(nextMap);
        setEditing(false);
        setMessage(`인라인 보정을 적용했습니다. (감사이력 ${audit.length}건)`);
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

    const go=useCallback((n:number)=>{
        if(n>=0&&n<rows.length){setIndex(n);setMessage('');}
    },[rows.length]);

    const decide=useCallback((v:Verdict)=>{
        if(!paper || !content || (v==='ok' && (decoded!==paper.key || !effectiveAnswers.length || failed)))return;
        setUndo({index:safeIndex,old:status});
        onChange(new Map(decisions).set(paper.key,v));
        const last=safeIndex===rows.length-1;
        if(!last)setIndex(safeIndex+1);
        setMessage((safeIndex+1)+'번째 · '+verdictLabels[v]+(last?' · 마지막 기록입니다':''));
    },[paper,content,decoded,effectiveAnswers.length,failed,safeIndex,status,onChange,decisions,rows.length]);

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
                        <button type="button" aria-label="축소" onClick={()=>setZoom(v=>v<=1?0:v-.5)}>−</button>
                        <button type="button" aria-label="확대" onClick={()=>setZoom(v=>Math.min(5,(v||1)+.5))}>＋</button></div>
                    <div className="pw-scan" ref={scanRef} tabIndex={0}>
                        {failed?<p>이미지를 열 수 없습니다. 최종본을 다시 선택해 주세요.</p>:!content?<p>원본을 여는 중입니다…</p>:
                            content.image?<img alt="수기 원본 기록지" draggable={false} src={content.image}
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
                        {(paper.review||row.suspect||row.blank)&&<p>{[paper.review?'판독기 검토 표시':'',row.suspect?'오역 의심':'',row.blank?'백지 판독':''].filter(Boolean).join(' · ')}</p>}
                        {editing?<>
                            {draftAnswers.map(([q,a,ko],i)=><article key={i} className="pw-edit-article">
                                <small>문항 {q||i+1}</small>
                                <label>원문<textarea rows={2} value={a} onChange={e=>setDraftAnswers(prev=>prev.map((x,xi)=>xi===i?[x[0],e.target.value,x[2]]:x))}/></label>
                                <label>한국어 번역<textarea rows={2} value={ko} onChange={e=>setDraftAnswers(prev=>prev.map((x,xi)=>xi===i?[x[0],x[1],e.target.value]:x))}/></label>
                            </article>)}
                            <div className="pw-edit-actions">
                                <button type="button" data-choice="ok" onClick={saveInlineEdit}>보정 적용 (감사이력 기록)</button>
                                <button type="button" onClick={()=>setEditing(false)}>취소</button>
                            </div>
                        </>:effectiveAnswers.map(([q,a,ko],i)=><article key={i}>
                            <small>문항 {q||i+1}</small><div dir="auto">{a||'판독문 없음'}</div>
                            {ko&&ko!==a?<p>한국어　{ko}</p>:!ko&&row.language!=='KO'&&a?<p>한국어 번역 없음</p>:null}
                        </article>)}
                        {content&&!effectiveAnswers.length&&<p>문항 정보가 없습니다.</p>}
                    </div>
                </section>
            </div>
            <div className="pw-judge">
                <div>
                    <strong>{verified} / {rows.length}건 판정</strong>
                    <span role="status">{message||'단축키: 1 일치 · 2 수정필요 · 3 보류 · ←/→ 이동 · E 보정 · M 마스킹 · Z 취소'}</span>
                </div>
                <div>{(['ok','flag','hold'] as Verdict[]).map((v,vi)=><button type="button" key={v} data-choice={v} aria-pressed={v===status}
                    disabled={!content||(v==='ok'&&(failed||decoded!==paper.key||!effectiveAnswers.length))}
                    onClick={()=>decide(v)}>{verdictLabels[v]} ({vi+1})</button>)}</div>
                <div><button type="button" disabled={!undo} onClick={revert}>직전 취소 (Z)</button>
                <button type="button" disabled={!decisions.size&&!(corrections&&corrections.size)} onClick={()=>{if(onSave()!==false)setMessage('판정·보정 파일을 다운로드했습니다.');}}>판정 저장</button></div>
            </div>
        </div>}
    </dialog>,document.body);
}

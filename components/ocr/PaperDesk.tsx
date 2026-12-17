import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {WorkerRecord} from '../../types';
import type {Evidence} from '../../utils/psiEvidence';
import {paperContent, verdictLabels, type Decisions, type Verdict} from '../../utils/psiPaperReview';

type Props={
    rows:Evidence[];
    files:File[];
    start:number;
    decisions:Decisions;
    onChange:(next:Decisions)=>void;
    onSave:()=>void;
    onClose:()=>void;
};

export function PaperDesk({rows,files,start,decisions,onChange,onSave,onClose}:Props){
    const dialog=useRef<HTMLDialogElement>(null);
    const cache=useRef<{file:File;records:WorkerRecord[]}|undefined>(undefined);
    const [index,setIndex]=useState(start);
    const [zoom,setZoom]=useState(0);
    const [hidden,setHidden]=useState(false);
    const [current,setCurrent]=useState<Awaited<ReturnType<typeof paperContent>>>();
    const [failed,setFailed]=useState(false);
    const [decoded,setDecoded]=useState('');
    const [undo,setUndo]=useState<{index:number;old?:Verdict}>();
    const [message,setMessage]=useState('');
    const row=rows[index],paper=row.paper!;
    const content=current?.key===paper.key?current:undefined;
    const status=decisions.get(paper.key);
    const verified=rows.filter(r=>decisions.has(r.paper!.key)).length;
    useEffect(()=>{
        const el=dialog.current!;
        el.showModal();
        const obscure=()=>{if(document.hidden)setHidden(true);};
        document.addEventListener('visibilitychange',obscure);
        return ()=>{el.close();document.removeEventListener('visibilitychange',obscure);};
    },[]);
    useEffect(()=>{
        let disposed=false;
        setCurrent(undefined);setDecoded('');setFailed(false);setZoom(0);
        async function open(){
            const file=files[paper.file];
            // Retain one month only while the private work surface is open.
            if(cache.current?.file!==file){
                cache.current=undefined;
                const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
                if(disposed)return;
                cache.current={file,records:data.records};
            }
            const record=cache.current!.records[paper.row];
            const next=await paperContent(record);
            if(next.key!==paper.key)throw Error();
            if(!disposed)setCurrent(next);
        }
        void open().catch(()=>{if(!disposed)setFailed(true);});
        return ()=>{disposed=true;};
    },[paper,files]);
    function go(n:number){
        if(n>=0&&n<rows.length){setIndex(n);setMessage('');}
    }
    function decide(v:Verdict){
        if(!content || (v==='ok' && (decoded!==paper.key || !content.answers.length || failed)))return;
        setUndo({index,old:status});
        onChange(new Map(decisions).set(paper.key,v));
        const last=index===rows.length-1;
        if(!last)setIndex(index+1);
        setMessage((index+1)+'번째 · '+verdictLabels[v]+(last?' · 마지막 기록입니다':''));
    }
    function revert(){
        if(!undo)return;
        const next=new Map(decisions),key=rows[undo.index].paper!.key;
        if(undo.old)next.set(key,undo.old);else next.delete(key);
        onChange(next);go(undo.index);setUndo(undefined);setMessage('직전 판정을 취소했습니다.');
    }
    return createPortal(<dialog ref={dialog} className="pw-desk" aria-label="수기 원본 검증"
        onCancel={e=>{e.preventDefault();onClose();}} onKeyDown={e=>e.stopPropagation()}>
        {hidden?<div className="pw-cover"><strong>개인정보 보호를 위해 화면을 가렸습니다</strong>
            <button type="button" onClick={()=>{setHidden(false);setDecoded('');}}>다시 보기</button>
            <button type="button" onClick={onClose}>닫기</button></div>:
        <div className="pw-sheet">
            <header><div><small>PSI　/　원본 검증</small><strong>수기와 판독문 대조</strong></div>
                <button type="button" onClick={()=>setHidden(true)}>화면 가리기</button>
                <button type="button" onClick={onClose}>닫기</button></header>
            <div className="pw-page">
                <button type="button" disabled={!index} onClick={()=>go(index-1)}>‹ 이전</button>
                <select aria-label="대조할 기록" value={index} onChange={e=>go(+e.target.value)}>
                    {rows.map((r,i)=><option key={r.id} value={i}>{i+1} / {rows.length} · {r.day} · {r.page||'?'}쪽 · {r.paper!.row+1}행</option>)}
                </select>
                <button type="button" disabled={index===rows.length-1} onClick={()=>go(index+1)}>다음 ›</button>
                <span>{row.form} · {row.language} · {row.source}</span>
            </div>
            <div className="pw-pair" key={paper.key}>
                <section>
                    <div className="pw-sub"><b>수기 원본</b>
                        <button type="button" onClick={()=>setZoom(0)}>한 장</button>
                        <button type="button" onClick={()=>setZoom(1)}>폭 맞춤</button>
                        <button type="button" aria-label="축소" onClick={()=>setZoom(v=>v<=1?0:v-.5)}>−</button>
                        <button type="button" aria-label="확대" onClick={()=>setZoom(v=>Math.min(5,(v||1)+.5))}>＋</button></div>
                    <div className="pw-scan" tabIndex={0}>
                        {failed?<p>이미지를 열 수 없습니다. 최종본을 다시 선택해 주세요.</p>:!content?<p>원본을 여는 중입니다…</p>:
                            content.image?<img alt="수기 원본 기록지" draggable={false} src={content.image}
                                style={{width:zoom?zoom*100+'%':'100%',height:zoom?'auto':'100%'}}
                                onLoad={e=>{if(e.currentTarget.naturalWidth)setDecoded(paper.key);}} onError={()=>setFailed(true)}/>:
                            <p>이미지가 없어 일치로 판정할 수 없습니다. PDF 원본을 확인하세요.</p>}
                    </div>
                </section>
                <section>
                    <div className="pw-sub"><b>판독문과 한국어 번역</b><span>{status?verdictLabels[status]:'대조 전'}</span></div>
                    <div className="pw-answers" tabIndex={0}>
                        {(paper.review||row.suspect||row.blank)&&<p>{[paper.review?'판독기 검토 표시':'',row.suspect?'오역 의심':'',row.blank?'백지 판독':''].filter(Boolean).join(' · ')}</p>}
                        {content?.answers.map(([q,a,ko],i)=><article key={i}>
                            <small>문항 {q||i+1}</small><div dir="auto">{a||'판독문 없음'}</div>
                            {ko&&ko!==a?<p>한국어　{ko}</p>:!ko&&row.language!=='KO'&&a?<p>한국어 번역 없음</p>:null}
                        </article>)}
                        {content&&!content.answers.length&&<p>문항 정보가 없습니다.</p>}
                    </div>
                </section>
            </div>
            <div className="pw-judge">
                <div><strong>{verified} / {rows.length}건 판정</strong><span role="status">{message||'판정하면 다음 장으로 이동합니다.'}</span></div>
                <div>{(['ok','flag','hold'] as Verdict[]).map(v=><button type="button" key={v} data-choice={v} aria-pressed={v===status}
                    disabled={!content||(v==='ok'&&(failed||decoded!==paper.key||!content.answers.length))}
                    onClick={()=>decide(v)}>{verdictLabels[v]}</button>)}</div>
                <div><button type="button" disabled={!undo} onClick={revert}>직전 취소</button>
                <button type="button" disabled={!decisions.size} onClick={()=>{onSave();setMessage('판정 파일을 다운로드했습니다.');}}>판정 저장</button></div>
            </div>
        </div>}
    </dialog>,document.body);
}

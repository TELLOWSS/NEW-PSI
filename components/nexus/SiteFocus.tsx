import React,{useEffect,useRef,useState} from 'react';
import {SensitiveDetails} from './SensitiveDetails';
import {PsiOrb} from '../shared/PsiOrb';
import {readSelection,storageKey,topics,topicKeys,warningRows,warningText,type Topic,type FocusTask} from '../../utils/siteFocus';
import type {NexusManagedSite} from '../../utils/nexusSiteRegistry';
import {shiftDay,type ShiftTask} from '../../utils/psiShiftQueue';
import './SiteFocus.css';

type Props={
  siteId:string; field:boolean; sites:readonly NexusManagedSite[]; rows:FocusTask[];
  select:(id:string)=>void; go:(row:ShiftTask)=>void; records:()=>void;
};
type View='edit'|'warnings'|'compare'|'all'|Topic;

export function useSiteFocus({siteId,field,sites,rows,select,go,records}:Props) {
  const [,refresh]=useState(0);
  const [draft,setDraft]=useState<Topic[]>([]);
  const [error,setError]=useState('');
  const [sheet,setSheet]=useState<{view:View;scope:string}|null>(null);
  const scope=(field?'field:':'hq:')+siteId;
  const site=sites.find(s=>s.siteId===siteId);
  const selection=site?readSelection(siteId):{keys:[],saved:''};
  const selected=selection.keys;
  const dialog=useRef<HTMLDialogElement>(null);
  const view=sheet?.scope===scope?sheet.view:null;
  const compare=!field&&!siteId;
  const alerts=warningRows(rows);
  const matches=(key:Topic)=>rows.filter(row=>row.topics.includes(key));
  const list=!view?[]:view==='warnings'?alerts:view==='all'?rows:view==='compare'||view==='edit'?[]:matches(view);
  const lastKey='psi.focus.last.'+scope;
  let current=selected[0];
  try {
    const last=sessionStorage.getItem(lastKey) as Topic;
    if(selected.includes(last))current=last;
  } catch { /* Use first selection. */ }

  useEffect(()=>{
    const sync=()=>refresh(i=>i+1);
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  useEffect(()=>{setSheet(null);},[scope]);
  useEffect(()=>{
    const node=dialog.current;
    if(!node||!view)return;
    if(!node.open) node.showModal();
    node.scrollTop=0;
    node.querySelector('h2')?.focus({preventScroll:true});
  },[view]);

  const open=(next:View)=>{
    if(next==='edit') {
      if(!field||!site)return;
      setDraft([...selected]);setError('');
    }
    if(topicKeys.includes(next as Topic)){
      try {sessionStorage.setItem(lastKey,next);} catch { /* Optional position only. */ }
    }
    setSheet({view:next,scope});
  };
  const close=()=>{dialog.current?.close();setSheet(null);};
  const save=()=>{
    if(!field||!site||!draft.length||draft.length>3)return;
    try{
      localStorage.setItem(storageKey(siteId),JSON.stringify({keys:draft,saved:shiftDay()}));
      if(readSelection(siteId).keys.join()!==draft.join())throw Error();
      close();
    }catch{setError('이 기기에 저장하지 못했습니다. 브라우저 저장 공간과 권한을 확인하세요.');}
  };
  const title=view==='warnings'?'먼저 확인할 업무':view==='edit'?'우리 현장 집중항목':view==='compare'?'현장별 집중관리':view==='all'?'전체 업무':view?topics[view]:'';
  const toolbar=(daily=false)=><div className="sf-bar">
    {alerts.length>0&&<button type="button" className="sf-warn" onClick={()=>open('warnings')}>
      <span aria-hidden="true">!</span>{warningText(alerts)} <b>›</b>
    </button>}
    <div className="sf-line">
      <strong>{compare?'본사 · 집중관리':daily?'우리 현장 집중관리':site?.shortLabel||'현장 미지정'}</strong>
      {compare?<button type="button" onClick={()=>open('compare')}>현장 비교 ›</button>:field?
        <button type="button" disabled={!site} onClick={()=>open('edit')}>집중항목 설정</button>:
        <button type="button" onClick={()=>select('')}>전체 현장</button>}
    </div>
  </div>;
  const pins=selected.length>0&&<div className="sf-pins" aria-label="현장 집중업무" role="group">
    {selected.map(key=><button key={key} type="button" aria-current={current===key} data-topic={key}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();open(key);}}>
      {topics[key]} <b>{matches(key).length}</b></button>)}
  </div>;
  const summary=current&&<button className="sf-summary" type="button" onClick={()=>open(current)}>
    <span>{topics[current]}<small>확인 대기 {matches(current).length}건 · 기기 기준</small></span><b>→</b>
  </button>;
  const actions=<div className="sf-actions">
    <button type="button" onClick={()=>open('all')}>전체 업무 {rows.length}건</button>
    <button type="button" onClick={records}>월간 평가 기록 ↗</button>
  </div>;
  const panel=view&&<dialog key={scope} ref={dialog} className="sf-dialog no-print" aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
    onCancel={close} onClose={()=>setSheet(null)}>
    <header><button type="button" onClick={close}>← 돌아가기</button><small>{site?.shortLabel||'본사 · 전체 현장'}</small></header>
    <h2 tabIndex={-1}>{title}</h2>
    {view==='edit'?<>
      <p>자주 확인할 업무를 1~3개 고르세요. 선택한 순서대로 구체에 표시합니다.</p>
      <div className="sf-edit">
        {topicKeys.map(key=>{
          const i=draft.indexOf(key);
          return <button key={key} type="button" aria-pressed={i>=0} disabled={i<0&&draft.length===3}
            onClick={()=>setDraft(i>=0?draft.filter(k=>k!==key):[...draft,key])}>
            <b>{i>=0?'0'+(i+1):'+'}</b>{topics[key]}</button>;
        })}
      </div>
      <p>작업중지와 기한 경고는 항상 별도로 표시합니다. 변경 전까지 이 브라우저에만 유지됩니다.</p>
      {error&&<p role="alert">{error}</p>}
      <footer><button type="button" disabled={!draft.length} onClick={save}>집중항목 저장 · {draft.length}/3</button></footer>
    </>:view==='compare'?<>
      <p>이 기기에 설정한 현장별 우선순위와 대기 업무입니다. 현장을 누르면 해당 범위로 이동합니다.</p>
      {sites.map(s=>{
        const setting=readSelection(s.siteId);
        const tasks=rows.filter(r=>r.siteId===s.siteId);
        return <button type="button" key={s.siteId} className="sf-row" onClick={()=>{close();select(s.siteId);}}>
          <strong>{s.shortLabel} · {tasks.length}건 ›</strong>
          <small>{setting.keys.map(k=>topics[k]).join(' · ')||'집중항목 미설정'} {setting.saved}</small>
          {warningText(tasks)&&<em>{warningText(tasks)}</em>}
        </button>;
      })}
      {!sites.length&&<p>연결된 현장이 없습니다.</p>}
    </>:<>
      <p>확인 대기 {list.length}건 · {shiftDay()} 기준<br/>현장 ID가 연결된 기기 기록입니다. 한 업무가 여러 항목에 속할 수 있습니다.</p>
      {list.map(row=><article key={row.siteId+row.kind+row.id} className="sf-row">
        <button type="button" onClick={()=>{close();go(row);}}>
          <strong>{row.title} ›</strong>
          <small>{!site&&row.site+' · '}{row.context}</small>
          {row.delayed&&<em>{row.kind==='visit'?'순회 지연':'기한 초과'}</em>}
        </button>
        {row.kind==='cases'&&(row.owner?<SensitiveDetails label="담당자">{row.owner}</SensitiveDetails>:<small>담당자 미지정</small>)}
      </article>)}
      {!list.length&&<div className="sf-empty">표시할 대기 업무가 없습니다.<br/>현장의 점검 완료 여부는 별도로 확인하세요.</div>}
      <footer>{view!=='all'?<button type="button" onClick={()=>open('all')}>전체 업무 보기</button>:
        <button type="button" onClick={close}>돌아가기</button>}</footer>
    </>}
  </dialog>;
  return {tools:toolbar(),dailyTools:toolbar(true),pins,panel,actions,summary,alerts,
    hero:<section className="sf-hero">{toolbar(true)}<div className="sf-map"><PsiOrb/>{pins}</div>{summary}{actions}</section>};
}

export type SiteFocusControls=ReturnType<typeof useSiteFocus>;

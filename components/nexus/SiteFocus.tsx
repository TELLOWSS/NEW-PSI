import React,{useEffect,useRef,useState} from 'react';
import {FocusEditor, FocusComparison, FocusQueue, FocusIcon} from './FocusSheets';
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
      try {sessionStorage.setItem(lastKey,draft[0]);}catch { /* Session position is optional. */ }
      close();
    }catch{setError('이 기기에 저장하지 못했습니다. 브라우저 저장 공간과 권한을 확인하세요.');}
  };
  const title=view==='warnings'?'먼저 확인할 업무':view==='edit'?'우리 현장 집중항목':view==='compare'?'현장별 집중관리':view==='all'?'전체 업무':view?topics[view]:'';
  const toolbar=(daily=false)=><div className="sf-bar">
    {alerts.length>0&&<button type="button" className="sf-warn" onClick={()=>open('warnings')}>
      <FocusIcon name="alert"/><strong>{warningText(alerts)}</strong><FocusIcon name="chevron"/>
    </button>}
    <div className="sf-line">
      <strong>{compare?'본사 · 집중관리':daily?'우리 현장 집중관리':site?.shortLabel||'현장 미지정'}</strong>
      {compare?<button type="button" onClick={()=>open('compare')}>현장 비교 ›</button>:field?
        <button type="button" disabled={!site} onClick={()=>open('edit')}><FocusIcon name="edit"/>집중항목 설정</button>:
        <button type="button" onClick={()=>select('')}>전체 현장</button>}
    </div>
  </div>;
  const pins=selected.length>0&&<div className="sf-pins" aria-label="현장 집중업무" role="group">
    {selected.map(key=><button key={key} type="button" aria-current={current===key} data-topic={key}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();open(key);}}>
      {topics[key]} <b>{matches(key).length}</b></button>)}
  </div>;
  const summary=current&&<button className="sf-summary" type="button" onClick={()=>open(current)}>
    <span>{topics[current]}<small>확인 대기 {matches(current).length}건 · 기기 기준</small></span><FocusIcon name="chevron"/>
  </button>;
  const actions=<div className="sf-actions">
    <button type="button" onClick={()=>open('all')}>전체 업무 {rows.length}건</button>
    <button type="button" onClick={records}>월간 평가 기록 ↗</button>
  </div>;
  const quick=<div className="sf-foot">
    {summary}
    <button type="button" onClick={()=>open('all')}><FocusIcon name="list"/>전체 업무 {rows.length}건</button>
  </div>;
  const panel=view&&<dialog data-sheet={view==='edit'||view==='compare'?view:'queue'} key={scope} ref={dialog} className="sf-dialog no-print" aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
    onCancel={close} onClose={()=>setSheet(null)}>
    <header><button type="button" onClick={close}><FocusIcon name="back"/>돌아가기</button><small>{site?.shortLabel||'본사 · 전체 현장'}</small></header>
    <h2 tabIndex={-1}>{title}</h2>
    {view==='edit'?<FocusEditor draft={draft} change={setDraft} error={error} save={save}/>:
      view==='compare'?<FocusComparison sites={sites} rows={rows} choose={id=>{close();select(id);}}/>:
      <React.Fragment key={view}>
        <FocusQueue rows={list} siteOnly={!!site} go={row=>{close();go(row);}}
          all={view==='all'} onBack={()=>view==='all'?close():open('all')}/>
      </React.Fragment>}
  </dialog>;
  return {tools:toolbar(),dailyTools:toolbar(true),quick,pins,panel,actions,summary,alerts,
    hero:<section className="sf-hero">
      {toolbar(true)}
      <div className="sf-map"><PsiOrb/>{pins}</div>
      {quick}
    </section>};
}

export type SiteFocusControls=ReturnType<typeof useSiteFocus>;

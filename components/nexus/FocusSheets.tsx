import React,{useState} from 'react';
import './FocusSheets.css';
import {SensitiveDetails} from './SensitiveDetails';
import {readSelection,topics,topicKeys,warningRows,warningText,type Topic,type FocusTask} from '../../utils/siteFocus';
import type {NexusManagedSite} from '../../utils/nexusSiteRegistry';
import {shiftDay,type ShiftTask} from '../../utils/psiShiftQueue';

const paths={
  edit:'M4 7h8m5 0h3M4 17h3m5 0h8M12 4v6m-5 4v6',
  chevron:'M9 5l7 7-7 7',
  back:'M14 5l-7 7 7 7',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  check:'M4 12l5 5L20 6',
  alert:'M12 3 2 20h20L12 3Zm0 6v4m0 3v.5',
  list:'M8 6h12M8 12h12M8 18h12M3 6h.5M3 12h.5M3 18h.5',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  plus:'M5 12h14M12 5v14',
  building:'M3 21h18M5 21V4h10v17M15 10h4v11M9 8h2M9 12h2M9 16h2',
};
export function FocusIcon({name}:{name:keyof typeof paths}){
  return <svg className="sf-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function FocusEditor({draft,change,error,save}:{
  draft:Topic[];change:(keys:Topic[])=>void;error:string;save:()=>void
}){
  return <>
    <p>1~3개를 고르세요. 아래 순서에서 이름을 누르면 맨 앞으로 옮길 수 있습니다.</p>
    <div className="sf-order" role="group" aria-label="집중항목 순서">
      {[0,1,2].map(i=>{
        const key=draft[i];
        return key?<button type="button" key={key} aria-label={topics[key]+(i?' 맨 앞으로':' 첫 번째')} aria-pressed={!i}
          onClick={()=>change([key,...draft.filter(k=>k!==key)])}>
          <span>0{i+1}</span>{topics[key]}</button>:<span key={i}>0{i+1}</span>;
      })}
    </div>
    <div className="sf-edit">
      {topicKeys.map(key=>{
        const i=draft.indexOf(key);
        return <button key={key} type="button" aria-pressed={i>=0} disabled={i<0&&draft.length===3}
          onClick={()=>change(i>=0?draft.filter(k=>k!==key):[...draft,key])}>
          <FocusIcon name={i>=0?'check':'plus'}/>{topics[key]}</button>;
      })}
    </div>
    <p>이 브라우저에만 저장됩니다. 작업중지와 기한 경고는 선택과 관계없이 표시합니다.</p>
    {error&&<p role="alert">{error}</p>}
    <footer><button type="button" disabled={!draft.length} onClick={save}>집중항목 저장 · {draft.length}/3</button></footer>
  </>;
}

export function FocusComparison({sites,rows,choose}:{
  sites:readonly NexusManagedSite[];rows:FocusTask[];choose:(id:string)=>void
}){
  const [filter,pick]=useState<'all'|'alert'|'unset'>('all');
  const [term,search]=useState('');
  const grouped=new Map<string,FocusTask[]>();
  for(const row of rows){
    if(!grouped.has(row.siteId))grouped.set(row.siteId,[]);
    grouped.get(row.siteId)!.push(row);
  }
  const data=sites.map(site=>{
    const tasks=grouped.get(site.siteId)??[];
    const alerts=warningRows(tasks);
    return {site,tasks,alerts,stops:alerts.filter(t=>t.lane==='stopped').length,setting:readSelection(site.siteId)};
  }).sort((a,b)=>b.stops-a.stops||b.alerts.length-a.alerts.length||b.tasks.length-a.tasks.length||a.site.shortLabel.localeCompare(b.site.shortLabel,'ko'));
  const choices=[
    ['all','전체 현장',data.length],
    ['alert','경고 있음',data.filter(s=>s.alerts.length).length],
    ['unset','미설정',data.filter(s=>!s.setting.keys.length).length],
  ] as const;
  const max=data.reduce((n,s)=>Math.max(n,s.tasks.length),1);
  const normal=(s:string)=>s.replace(/\s/g,'').toLowerCase();
  const visible=data.filter(({site,setting,alerts})=>
    (filter==='all'||(filter==='alert'?alerts.length:!setting.keys.length))&&
    normal([site.siteName,site.shortLabel,...setting.keys.map(k=>topics[k])].join(' ')).includes(normal(term)));
  return <>
    <div className="sf-totals" role="group" aria-label="현장 필터">
      {choices.map(([key,label,total])=><button key={key} type="button" data-filter={key}
        aria-pressed={filter===key} onClick={()=>pick(key)}><span>{label}</span><strong>{total}<small>곳</small></strong></button>)}
    </div>
    <div className="sf-search"><FocusIcon name="search"/>
      <input type="search" value={term} aria-label="현장명 또는 집중항목 검색" placeholder="현장명 또는 집중항목 검색" onChange={e=>search(e.currentTarget.value)}/>
      {term&&<button type="button" onClick={()=>search('')}>지우기</button>}
    </div>
    <div className="sf-meta"><span role="status">{visible.length}곳 · 작업중지 우선</span><span>대기 업무 <i/> 경고 포함</span></div>
    {visible.map(({site,setting,tasks,alerts})=><button type="button" key={site.siteId} className="sf-row sf-site"
      onClick={()=>choose(site.siteId)}>
      <span className="sf-site-title"><strong>{site.shortLabel}</strong>
        <small>{setting.keys.map(k=>topics[k]).join(' · ')||'집중항목 미설정'}</small>
      </span>
      <span className="sf-site-count"><b>{tasks.length}건</b>
        <span className="sf-track" aria-hidden="true"><span style={{width:tasks.length/max*100+'%'}}/><i style={{width:alerts.length/max*100+'%'}}/></span>
        {alerts.length>0&&<em>{warningText(alerts)}</em>}
      </span>
      <FocusIcon name="chevron"/>
    </button>)}
    {!visible.length&&<div className="sf-empty">표시할 현장이 없습니다.
      {(filter!=='all'||term)&&<button type="button" onClick={()=>{pick('all');search('');}}>전체 현장 보기</button>}</div>}
    <p>이 브라우저에 연결된 업무 기준입니다. 같은 업무에 경고가 여러 개여도 대기 건수에는 한 번만 포함합니다.</p>
  </>;
}

export function FocusQueue({rows,siteOnly,go,all,onBack}:{
  rows:FocusTask[];siteOnly:boolean;go:(task:ShiftTask)=>void;all:boolean;onBack:()=>void
}){
  const [mode,pick]=useState<'all'|'stopped'|'late'>('all');
  const late=rows.filter(r=>r.delayed);
  const stopped=rows.filter(r=>r.lane==='stopped');
  const visible=mode==='all'?rows:mode==='late'?late:stopped;
  return <>
    <div className="sf-meta"><span role="status">확인 대기 {visible.length}건</span><time>{shiftDay()} 기준</time></div>
    {(rows.length>1||mode!=='all')&&<div className="sf-filter" role="group" aria-label="대기 업무 필터">
      {([['all','전체',rows],['stopped','작업중지',stopped],['late','기한 초과',late]] as const)
        .map(([key,label,list])=><button type="button" key={key} aria-pressed={mode===key}
          onClick={()=>pick(key)}>{label} {list.length}</button>)}
    </div>}
    {visible.map(row=><article key={row.siteId+row.kind+row.id} className="sf-row sf-job" data-lane={row.lane}>
      <button type="button" onClick={()=>go(row)}>
        <span className="sf-job-icon"><FocusIcon name={row.lane==='stopped'?'alert':row.delayed?'clock':'list'}/></span>
        <span><strong>{row.title}</strong><small>{!siteOnly&&row.site+' · '}{row.context}</small>
        {row.delayed&&<em>{row.kind==='visit'?'순회 지연':'기한 초과'}</em>}</span>
        <FocusIcon name="chevron"/>
      </button>
      {row.kind==='cases'&&(row.owner?<SensitiveDetails label="담당자">{row.owner}</SensitiveDetails>:<small>담당자 미지정</small>)}
    </article>)}
    {!visible.length&&<div className="sf-empty">{mode==='all'?'표시할 대기 업무가 없습니다. 현장의 점검 완료 여부는 별도로 확인하세요.':'해당 조건의 업무가 없습니다.'}</div>}
    <p>이 기기에서 현장 ID가 연결된 기록만 표시합니다. 한 업무가 여러 항목에 포함될 수 있습니다.</p>
    <footer><button type="button" onClick={onBack}>{all?'돌아가기':'전체 업무 보기'}</button></footer>
  </>;
}

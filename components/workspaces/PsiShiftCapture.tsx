import React, {useEffect, useRef, useState} from 'react';
import {stageEquipmentImages} from '../../utils/nexusEquipmentImages';
import {PhotoSources, prepareInspectionPhoto, type Photo} from '../inspector/EquipmentCapture';
import {saveFieldObservation} from '../../utils/nexusQuickPipeline';
import {readManagedNexusSites, type NexusManagedSite} from '../../utils/nexusSiteRegistry';
import {enqueueNexusOfflineMutation, NEXUS_OFFLINE_QUEUE_STORAGE_KEY} from '../../utils/nexusOfflineQueue';
import {shiftDay} from '../../utils/psiShiftQueue';

type Draft={where:string; issue:string; note:string; due:string; owner:string; photos?:Photo[]};
const blank=():Draft=>({where:'',issue:'',note:'',due:shiftDay(),owner:'현장 안전담당'});
const issues=['통로 정리','개구부 확인','가설물 확인','장비 점검','보호구 확인','표지 확인'];
const draftKey=(id:string)=>'psi_observation_draft_v1:'+id;
function draftFor(id:string):Draft|null{
  try{
    const key=draftKey(id);
    const raw=sessionStorage.getItem(key);
    if(!raw)return null;
    const {draft,expiry}=JSON.parse(raw);
    if(expiry>Date.now() && typeof draft?.where==='string' && typeof draft.note==='string' &&
      typeof draft.owner==='string' && typeof draft.issue==='string' && typeof draft.due==='string' &&
      (draft.photos===undefined||Array.isArray(draft.photos))){
      const photos:Photo[]=draft.photos??(draft.photo?[draft.photo]:[]);
      if(photos.every(p=>typeof p?.url==='string'&&/^data:image\/jpeg;base64,/.test(p.url)))
        return {...draft,photo:undefined,photos};
    }
    sessionStorage.removeItem(key);
  }catch{/* No automatic storage is required to open a form. */}
  return null;
}

export function PsiShiftCapture({site,saved,quick,onQuickOpen}:{site:NexusManagedSite;key?:string;quick:boolean;onQuickOpen:()=>void;saved:(id:string,queued:boolean)=>void}){
  const sheet=useRef<HTMLDialogElement>(null);
  const [draft,set]=useState<Draft|null>(()=>draftFor(site.siteId));
  const [busy,working]=useState(false);
  const [error,warn]=useState('');
  const submitting=useRef(false);
  const [resume,resuming]=useState(!!draft);
  const [changed,dirty]=useState(false);
  const patch=(v:Partial<Draft>)=>{dirty(true);warn('');set(old=>({...old!,...v}));};
  useEffect(()=>{
    if(!changed)return;
    const before=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener('beforeunload',before);
    return ()=>window.removeEventListener('beforeunload',before);
  },[changed]);
  const start=()=>{
    submitting.current=false;
    const previous=draftFor(site.siteId);
    resuming(!!previous);
    set(previous||blank());
    sheet.current?.showModal();
  };
  useEffect(()=>{
    if(quick&&!sheet.current?.open){start();onQuickOpen();}
  },[quick]);
  const erase=()=>{try{sessionStorage.removeItem(draftKey(site.siteId));}catch{/* storage unavailable */}};
  const close=()=>{
    if(busy)return;
    if((changed||resume)&&!window.confirm('작성한 기록과 임시저장본을 삭제할까요?'))return;
    erase();set(null);resuming(false);dirty(false);warn('');sheet.current?.close();
  };
  const pause=()=>{
    if(busy||!draft)return;
    try{
      sessionStorage.setItem(draftKey(site.siteId),JSON.stringify({draft,expiry:Date.now()+8*3600000}));
      resuming(true);dirty(false);warn('');sheet.current?.close();
    }catch{warn('임시저장 공간이 부족합니다. 입력한 내용은 그대로 두었습니다.');}
  };
  async function attach(input:HTMLInputElement){
    const files=Array.from(input.files||[]);
    if(!files.length||busy)return;
    working(true);warn('');
    const added:Photo[]=[];
    let problem='';
    for(const file of files){
      if(!input.isConnected)return;
      try{
        const photo=await prepareInspectionPhoto(file,true);
        added.push({...photo,name:'점검사진.jpg'});
      }catch(e){problem=(e as Error).message;}
    }
    if(!input.isConnected)return;
    if(added.length)patch({photos:[...(draft?.photos||[]),...added]});
    if(problem)warn((files.length-added.length)+'장 제외 · '+problem);
    working(false);
  }
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!draft||busy||submitting.current)return;
    const observation=[draft.issue,draft.note.trim()].filter(Boolean).join(' · ');
    if(!draft.where.trim()||!observation||!draft.owner.trim()||!draft.due){
      warn('위치, 관찰 항목 또는 메모, 담당과 기한을 확인하세요.');return;
    }
    if(!readManagedNexusSites(false).some(s=>s.siteId===site.siteId)){
      warn('현장이 변경됐습니다. 소속 현장을 확인하세요.');return;
    }
    submitting.current=true;working(true);
    let record;
    let staged:Awaited<ReturnType<typeof stageEquipmentImages>>|undefined;
    const [first,...extras]=draft.photos||[];
    try{
      staged=await stageEquipmentImages(site.siteId,extras.map(({url,thumbnail})=>({part:'전체',url,thumbnail})));
      if(!sheet.current?.isConnected||!readManagedNexusSites(false).some(s=>s.siteId===site.siteId))
        throw new Error('현장을 다시 확인해 주세요.');
      record=saveFieldObservation({siteId:site.siteId,locationLabel:site.shortLabel+' · '+draft.where.trim(),
        observationNote:observation,assignee:draft.owner.trim(),dueDate:draft.due,
        beforePhotoDataUrl:first?.url,photoName:first?'점검사진.jpg':undefined,
        observationPhotos:staged.photos.map(({url,imageKey})=>({url,imageKey})),
        actionTitle:'현장 확인 필요 · '+observation,handoverNote:'담당자가 기록을 검토하고 조치 내용을 정해 주세요.',
        source:'safety-nexus-quick'});
    }catch(e){
      await staged?.rollback();
      submitting.current=false;working(false);
      warn(e instanceof Error?e.message:'저장되지 않았습니다.');return;
    }
    working(false);
    let queued=false;
    try{
      const {entry}=enqueueNexusOfflineMutation({kind:'pipeline_case',siteId:site.siteId,recordId:record.caseId,summary:'현장 확인 · '+record.matchedCaseCode});
      queued=JSON.parse(localStorage.getItem(NEXUS_OFFLINE_QUEUE_STORAGE_KEY)||'[]').some((x:{queueId:string})=>x.queueId===entry.queueId);
    }catch{/* Already saved. Never duplicate the observation if queue storage fails. */}
    erase();set(null);resuming(false);dirty(false);warn('');sheet.current?.close();
    saved(record.caseId,queued);
  };
  return <>
    <button className="shift-new" type="button" onClick={start}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h4l2-3h4l2 3h4q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>
      {resume?'이어서 작성':'빠른 기록'}
    </button>
    <dialog ref={sheet} className="shift-sheet" aria-label="현장 빠른 기록" onCancel={e=>{e.preventDefault();close();}}>
      {draft&&<form onSubmit={submit}>
        <header><div><small>{site.isDefaultSeed?'예시 현장 · ':''}{site.shortLabel}</small><h2>현장 빠른 기록</h2></div>
          <button disabled={busy} type="button" onClick={close}>{resume||changed?'버리기':'닫기'}</button></header>
        <div className="shift-fields">
          <div className="shift-camera">
            <strong aria-live="polite">현장 사진 · {draft.photos?.length||0}장</strong>
            <PhotoSources multiple label="빠른 기록 사진" disabled={busy} onChange={e=>void attach(e.currentTarget)}/>
            {!!draft.photos?.length&&<div className="shift-film">
              {draft.photos.map((photo,i)=><div key={i}>
                <img alt={i?'추가 사진 '+(i+1)+' 미리보기':'첨부 사진 미리보기'} src={photo.url}/>
                <button type="button" disabled={busy} aria-label={(i+1)+'번 사진 삭제'}
                  onClick={()=>patch({photos:draft.photos?.filter((_,j)=>i!==j)})}>{i+1} · 삭제</button>
              </div>)}
            </div>}
          </div>
          <label>어디에서 보셨나요?<input required maxLength={70} placeholder="동·층·구간 입력" value={draft.where} onChange={e=>patch({where:e.target.value})}/></label>
          <fieldset><legend>관찰 항목 선택 또는 메모</legend>
            <div>{issues.map(issue=><button type="button" key={issue} aria-pressed={draft.issue===issue}
              onClick={()=>patch({issue:draft.issue===issue?'':issue})}>{issue}</button>)}</div>
          </fieldset>
          <textarea aria-label="관찰 메모" rows={2} maxLength={240} placeholder="추가 설명을 남기세요. 이름과 연락처는 제외하세요." value={draft.note} onChange={e=>patch({note:e.target.value})}/>
          <div className="shift-pair"><label>담당<input maxLength={40} required value={draft.owner} onChange={e=>patch({owner:e.target.value})}/></label>
            <label>확인 기한<input type="date" required value={draft.due} onChange={e=>patch({due:e.target.value})}/></label></div>
          <p>사진은 선택 사항입니다. 임시저장은 이 탭에서 8시간 동안 이어갈 수 있습니다. 등록하면 기기에 미결 조치로 남습니다.</p>
        </div>
        <footer>{error&&<p role="alert">{error}</p>}
          <button type="button" disabled={busy} onClick={pause}>임시저장</button>
          <button disabled={busy} type="submit">{busy?'사진 준비 중':'미결 조치 등록'}</button>
        </footer>
      </form>}
    </dialog>
  </>;
}

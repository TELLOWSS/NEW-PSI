import React, { useRef, useState } from 'react';
import { PhotoSourceButtons } from '../shared/PhotoSourceButtons';
import type { NexusEquipmentPhotoSubmission, NexusEquipmentTypeOption } from '../../utils/nexusEquipmentPhotoReport';
import {stageEquipmentImages,readEquipmentImage} from '../../utils/nexusEquipmentImages';
import {equipmentParts,outrigger,positions,photoLabels,type Position,type PartPhoto}  from '../../utils/nexusEquipmentParts';
import '../nexus/FieldOperations.css';

export type Photo = { name:string; url:string; thumbnail?:string; position?:Position };
type Evidence = Pick<NexusEquipmentPhotoSubmission,'inspectionPointSummary'|'photoDataUrl'|'photoName'|'primaryPart'|'primaryPosition'|'partPhotos'>;

// Re-encode a decoded still, without EXIF coordinates or the original file payload.
export async function prepareInspectionPhoto(file:File,withThumbnail=false):Promise<Photo>{
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size>24*1024*1024)
    throw new Error('24MB 이하의 휴대폰 사진이나 JPG, PNG, WebP 파일을 선택해 주세요.');
  const image=new Image();
  const src=URL.createObjectURL(file);
  try {
    image.src=src;
    await image.decode();
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d');
    if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error();
    for (const edge of [1440,1100,880]) {
      const scale=Math.min(1,edge/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      context.fillStyle='#fff';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(image,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL('image/jpeg',.82);
      if (url.startsWith('data:image/jpeg;base64,') && url.length<=600000) {
        if(!withThumbnail)return {url,name:file.name};
        const mini=Math.min(1,144/Math.max(canvas.width,canvas.height));
        canvas.width=Math.max(1,Math.round(canvas.width*mini));
        canvas.height=Math.max(1,Math.round(canvas.height*mini));
        context.drawImage(image,0,0,canvas.width,canvas.height);
        return {url,name:file.name,thumbnail:canvas.toDataURL('image/jpeg',.7)};
      }
    }
    throw new Error();
  } catch {
    throw new Error('사진을 읽지 못했습니다. 다른 사진이나 JPG 파일을 선택해 주세요.');
  } finally {URL.revokeObjectURL(src);}
}

export function PhotoSources({label,onChange,disabled=false,multiple=false}:{
  label:string; onChange:React.ChangeEventHandler<HTMLInputElement>; disabled?:boolean; multiple?:boolean;
}){
  const input=useRef<HTMLInputElement>(null);
  return <div className="psi-sources">
    <input ref={input} hidden multiple={multiple} type="file" aria-label={label} accept="image/*" disabled={disabled} onChange={onChange} />
    <PhotoSourceButtons multiple={multiple} input={input} label={label} disabled={disabled}/>
  </div>;
}

type BatchPhoto=Photo & {part:string};
type Inputs={siteId:string; initial?:Photo; onDirty?:(dirty:boolean)=>void};
export function EquipmentCapture({meta,onSave,initial,onDirty,siteId}:Inputs & {
  key?:string;
  meta:NexusEquipmentTypeOption;
  onSave:(input:Evidence)=>boolean;
}){
  const [chosen,setChosen]=useState<string[]>([]);
  const [note,setNote]=useState('');
  const [error,setError]=useState('');
  const checks=meta.defaultChecklist.split(', ');
  const summary=[...chosen,note.trim()].filter(Boolean).join(' · ');
  return <section className="psi-evidence" aria-label="장비별 사진과 확인 항목">
    <strong>사용 전 확인 항목 <small>{chosen.length} / {checks.length}</small></strong>
    <p>기록할 항목을 누르면 요약에 담깁니다. 선택은 점검 결과나 사용 승인을 의미하지 않습니다.</p>
    <div className="psi-checks">
      {checks.map(check=><button type="button" key={check} aria-pressed={chosen.includes(check)}
        onClick={()=>{onDirty?.(true);setError('');setChosen(old=>old.includes(check)?old.filter(x=>x!==check):[...old,check]);}}>
        <span aria-hidden="true">{chosen.includes(check)?'✓':'＋'}</span>{check}
      </button>)}
    </div>
    <div className="psi-note-tools">
      <button type="button" onClick={()=>{onDirty?.(true);setChosen(checks);setError('');}}>모두 담기</button>
      <button type="button" disabled={!chosen.length} onClick={()=>setChosen([])}>선택 해제</button>
    </div>
    <textarea rows={2} aria-label="건설기계 사용전 확인사항" placeholder="직접 입력하거나 특이사항을 덧붙이세요" value={note}
      maxLength={220} onChange={e=>{onDirty?.(true);setNote(e.target.value);setError('');}}/>
    {summary&&<p className="psi-summary"><b>저장할 요약</b> {summary}</p>}
    <PhotoBatch type={meta.id} siteId={siteId} initial={initial} onDirty={onDirty}
      validate={()=>{setError(summary?'':'확인 항목을 선택하거나 확인할 내용을 입력해 주세요.');return !!summary;}}
      error={error} onSave={(photos,first)=>{
        if(!first)return false;
        const ok=onSave({inspectionPointSummary:summary,photoName:first.name,photoDataUrl:first.url,
          primaryPart:first.part==='전체'?undefined:first.part,primaryPosition:first.position,partPhotos:photos});
        if(ok){setChosen([]);setNote('');setError('');onDirty?.(false);}
        return ok;
      }}/>
    <p>이 기기에 저장됩니다. 기업 계정의 접수 여부는 증빙 업무함에서 확인하세요.</p>
  </section>;
}

export function PhotoBatch({siteId,type,initial,onDirty,validate,error,onSave,append=false}:Inputs & {
  type:NexusEquipmentTypeOption['id']; append?:boolean; validate?:()=>boolean; error?:string;
  onSave:(photos:PartPhoto[],first?:BatchPhoto)=>boolean;
}){
  const [images,setImages]=useState<Record<string,Photo[]>>({});
  const [target,setTarget]=useState<Position>();
  const [busy,setBusy]=useState('');
  const [warning,setWarning]=useState('');
  const [preview,setPreview]=useState<{part:string;index:number}>();
  const viewer=useRef<HTMLDialogElement>(null);
  const focusPhoto=preview&&images[preview.part]?.[preview.index];
  function setPosition(index:number,value:string){
    const position=value as Position||undefined;
    setImages(old=>({...old,[outrigger]:old[outrigger].map((p,j)=>j===index?{...p,position}:p)}));
  }
  const anchor=useRef<HTMLButtonElement>(null);
  const slots=['전체',...equipmentParts[type]];
  const all=slots.flatMap(part=>(images[part]||[]).map(photo=>({...photo,part})));
  const add=(part:string,photos:Photo[])=>{
    onDirty?.(true);
    setImages(old=>({...old,[part]:[...(old[part]||[]),...photos]}));
  };
  const selectFiles=async(part:string,input:HTMLInputElement)=>{
    const files=Array.from(input.files||[]);
    if(!files.length||busy)return;
    onDirty?.(true);
    setWarning('');
    const photos:Photo[]=[];
    let problem='';
    for(const [i,file] of files.entries()){
      if(!input.isConnected)return;
      setBusy(part+' · '+(i+1)+' / '+files.length);
      try{
        const photo=await prepareInspectionPhoto(file,true);
        photos.push(part===outrigger?{...photo,position:target}:photo);
      }catch(e){problem=(e as Error).message;}
    }
    if(!input.isConnected)return;
    if(photos.length)add(part,photos);
    setBusy('');
    if(problem)setWarning((files.length-photos.length)+'장 제외 · '+problem);
  };
  async function save(){
    if(!all.length||busy||(validate&&!validate()))return;
    setBusy('사진 저장 중');
    setWarning('');
    let batch:Awaited<ReturnType<typeof stageEquipmentImages>>|undefined;
    try{
      const extras=append?all:all.slice(1);
      batch=await stageEquipmentImages(siteId,extras.map(({part,url,thumbnail,position})=>({part,url,thumbnail,position})));
      if(!anchor.current?.isConnected||!onSave(batch.photos,append?undefined:all[0]))throw new Error();
      setImages({});setTarget(undefined);
    }catch{
      await batch?.rollback();
      if(anchor.current)setWarning('저장하지 못했습니다. 선택한 사진은 유지됩니다. 안내를 확인해 주세요.');
    }finally{if(anchor.current)setBusy('');}
  }
  const locationCount=new Set(images[outrigger]?.map(p=>p.position).filter(Boolean)).size;
  return <>
    <strong>{append?'추가할 사진':'점검 사진'} <small aria-live="polite">총 {all.length}장</small></strong>
    <p>같은 부위도 여러 장 담을 수 있습니다.{!append&&' 전체 사진이 있으면 첫 장을 대표로 씁니다.'}</p>
    {initial?.url&&!images['전체']?.some(p=>p.url===initial.url)&&<button type="button" disabled={!!busy}
      onClick={()=>add('전체',[initial])}>점검 사진을 전체 사진으로 사용</button>}
    {slots.map((part,i)=>{
      const photos=images[part]||[];
      const locate=part===outrigger;
      return <div key={part} className="psi-part">
        <span>{part}</span><b aria-live="polite">{locate&&locationCount+' / 4곳 · '}{photos.length}장</b>
        {locate&&<div className="psi-axles">
          <strong>↑ 차량 앞쪽</strong>
          <svg viewBox="0 0 60 128" className="psi-truck" aria-hidden="true">
            <rect x="12" y="6" width="36" height="116" rx="9" fill="currentColor" opacity=".14"/>
            <g fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="12" y="6" width="36" height="116" rx="9"/>
              <path d="M12 35H48M20 47H40V106H20Z"/>
            </g>
            <path d="M16 24L19 15H41L44 24Z" fill="currentColor"/>
            {positions.map((pos,j)=><path key={pos} d={['M20 53L3 35','M40 53L57 35','M20 92L3 110','M40 92L57 110'][j]}
              strokeLinecap="round" strokeWidth="5" stroke={target===pos?'#ed9a23':'currentColor'}/>)}
          </svg>
          {positions.map(pos=>{
            const n=photos.filter(p=>p.position===pos).length;
            return <button key={pos} type="button" disabled={!!busy} aria-pressed={target===pos}
              onClick={()=>setTarget(target===pos?undefined:pos)}>{pos} <b>{n}장</b></button>;
          })}
          <small aria-live="polite">{target?target+'에 추가 · 다시 누르면 해제':!photos.length?'위치를 누르거나 사진마다 지정하세요.':locationCount===4?'네 위치에 사진이 있습니다.':'미기록 · '+positions.filter(pos=>!photos.some(p=>p.position===pos)).join(' / ')}</small>
        </div>}
        <div className="psi-part-actions">
          <PhotoSources multiple label={i?part+' 사진 첨부':'건설기계 사용전 점검 사진 첨부'} disabled={!!busy}
            onChange={e=>void selectFiles(part,e.currentTarget)}/>
        </div>
        {busy.startsWith(part+' · ')&&<small role="status">{busy}</small>}
        {photos.length>2&&<small className="psi-film-hint">옆으로 밀어 {photos.length}장 보기 →</small>}
        {photos.length>0&&<div className="psi-film" role="group" aria-label={part+' 사진 목록'}>
          {photos.map((photo,index)=>{
            const name=part+' '+(index+1)+'번';
            return <div key={index}>
              <button type="button" className="psi-film-view" aria-label={name+' 확대'} disabled={!!busy}
                onClick={()=>{setPreview({part,index});viewer.current?.showModal();}}>
                <img alt={name+' 점검 사진 미리보기'} src={photo.thumbnail||photo.url}/>
                <b>{index+1}</b>
              </button>
              {locate&&<select aria-label={name+' 위치'} disabled={!!busy} value={photo.position||''}
                onChange={e=>setPosition(index,e.currentTarget.value)}>
                <option value="">미지정</option>
                {positions.map(pos=><option key={pos}>{pos}</option>)}
              </select>}
              <button type="button" className="psi-remove" aria-label={name+' 사진 삭제'} disabled={!!busy}
                onClick={()=>setImages(old=>({...old,[part]:photos.filter((_,j)=>index!==j)}))}>삭제</button>
            </div>;
          })}
        </div>}
      </div>;
    })}
    <dialog className="psi-inspect-shot" aria-label="저장 전 사진 확인" ref={viewer} onClose={()=>setPreview(undefined)}>
      {preview&&focusPhoto&&<>
        <strong>{preview.part} · {preview.index+1}번</strong>
        <img src={focusPhoto.url} alt={preview.part+' 확대 사진'}/>
        {preview.part===outrigger&&<select aria-label="확대 사진 위치" value={focusPhoto.position||''}
          onChange={e=>setPosition(preview.index,e.currentTarget.value)}>
          <option value="">위치 미지정</option>
          {positions.map(pos=><option key={pos}>{pos}</option>)}
        </select>}
        <button type="button" onClick={()=>viewer.current?.close()}>닫기</button>
      </>}
    </dialog>
    {(warning||error)&&<p role="alert">{warning||error}</p>}
    <button type="button" ref={anchor} className="psi-save" disabled={!all.length||!!busy} onClick={()=>void save()}>
      {busy||(all.length?(append?'보완 사진 ':'점검 사진 ')+all.length+(append?'장 추가 저장':'장 저장'):'사진을 먼저 선택하세요')}
    </button>
  </>;
}

export function FullEquipmentImage({url,imageKey,siteId,alt,className}:{
  url:string;imageKey?:string;siteId:string;alt:string;className:string;key?:string;
}){
  const [detail,setDetail]=useState<string>();
  React.useEffect(()=>{
    let current=true;
    if(imageKey)readEquipmentImage({url,imageKey},siteId).then(src=>{if(current)setDetail(src);})
      .catch(()=>{if(current)setDetail('');});
    return ()=>{current=false;};
  },[url,imageKey,siteId]);
  if(imageKey&&detail===undefined)return <span role="status">사진 불러오는 중</span>;
  if(imageKey&&!detail)return <span role="alert">이 기기에서 상세 사진을 찾지 못했습니다.</span>;
  return <img className={className} src={imageKey?detail:url} alt={alt}/>;
}

export function EquipmentParts({item}:{key?:string;item:NexusEquipmentPhotoSubmission}){
  const [selected,select]=useState(-1);
  const photo=item.partPhotos?.[selected];
  if(!item.primaryPart&&!item.partPhotos?.length)return null;
  const labels=photoLabels(item);
  const located=[item.primaryPosition,...(item.partPhotos||[]).map(p=>p.position)].filter(Boolean);
  return <div className="psi-parts">
    <strong>총 {labels.length}장 · 대표 사진 {labels[0]}</strong>
    {(item.primaryPart===outrigger||item.partPhotos?.some(p=>p.part===outrigger))&&<p>아웃트리거 위치 기록 {new Set(located).size} / 4곳</p>}
    {!!item.partPhotos?.length&&<div>{item.partPhotos.map((p,i)=><button type="button" key={i}
      aria-pressed={i===selected} onClick={()=>select(i===selected?-1:i)}>
      <img src={p.url} alt=""/>{labels[i+1]}</button>)}</div>}
    {photo&&<FullEquipmentImage key={photo.imageKey||String(selected)} {...photo} siteId={item.siteId}
      className="psi-part-zoom" alt={labels[selected+1]+' 상세 사진'}/>}
  </div>;
}

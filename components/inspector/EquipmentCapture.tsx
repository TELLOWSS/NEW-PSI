import React, { useRef, useState } from 'react';
import { PhotoSourceButtons } from '../shared/PhotoSourceButtons';
import type { NexusEquipmentPhotoSubmission, NexusEquipmentTypeOption } from '../../utils/nexusEquipmentPhotoReport';
import { equipmentParts } from '../../utils/nexusEquipmentParts';
import '../nexus/FieldOperations.css';

type Photo = { name:string; url:string };
type Evidence = Pick<NexusEquipmentPhotoSubmission,'inspectionPointSummary'|'photoDataUrl'|'photoName'|'primaryPart'|'partPhotos'>;

// Re-encode a decoded still, without EXIF coordinates or the original file payload.
export async function prepareInspectionPhoto(file:File):Promise<Photo>{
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
      if (url.startsWith('data:image/jpeg;base64,') && url.length<=600000) return {url,name:file.name};
    }
    throw new Error();
  } catch {
    throw new Error('사진을 읽지 못했습니다. 다른 사진이나 JPG 파일을 선택해 주세요.');
  } finally {URL.revokeObjectURL(src);}
}

export function PhotoSources({label,onChange,disabled=false}:{
  label:string; onChange:React.ChangeEventHandler<HTMLInputElement>; disabled?:boolean;
}){
  const input=useRef<HTMLInputElement>(null);
  return <div className="psi-sources">
    <input ref={input} hidden type="file" aria-label={label} accept="image/*" disabled={disabled} onChange={onChange} />
    <PhotoSourceButtons input={input} label={label} disabled={disabled}/>
  </div>;
}

export function EquipmentCapture({meta,onSave,initial,onDirty}:{
  key?:string;
  meta:NexusEquipmentTypeOption;
  initial?:Photo;
  onSave:(input:Evidence)=>boolean;
  onDirty?:(dirty:boolean)=>void;
}){
  const [images,setImages]=useState<Record<string,Photo>>({});
  const [chosen,setChosen]=useState<string[]>([]);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const slots=['전체',...equipmentParts[meta.id]];
  const count=Object.keys(images).length;
  const checks=meta.defaultChecklist.split(', ');
  const summary=[...chosen,note.trim()].filter(Boolean).join(' · ');
  const selectFile=async(part:string,input:HTMLInputElement)=>{
    const file=input.files?.[0];
    if(!file||busy)return;
    setBusy(part);setError('');onDirty?.(true);
    try {
      const photo=await prepareInspectionPhoto(file);
      if(input.isConnected) setImages(old=>({...old,[part]:photo}));
    } catch(e){if(input.isConnected)setError((e as Error).message);}
    finally{if(input.isConnected)setBusy('');}
  };
  function save(){
    const [first,...rest]=slots.filter(s=>images[s]);
    if(!first||busy)return;
    if(!summary){setError('확인 항목을 선택하거나 확인할 내용을 입력해 주세요.');return;}
    const ok=onSave({
      inspectionPointSummary:summary,photoName:images[first].name,photoDataUrl:images[first].url,
      primaryPart:first==='전체'?undefined:first,partPhotos:rest.map(part=>({part,url:images[part].url})),
    });
    if(ok){setImages({});setChosen([]);setNote('');setError('');onDirty?.(false);}
    else setError('저장하지 못했습니다. 안내를 확인한 뒤 다시 시도하세요. 선택한 사진은 유지됩니다.');
  }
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
    <strong>점검 사진 <small>{count} / {slots.length}장</small></strong>
    <p>전체 또는 필요한 부위에 한 장씩 담으세요. 전체 사진이 없으면 첫 부위 사진이 대표로 표시됩니다.</p>
    {initial?.url && images['전체']?.url!==initial.url && <button type="button" disabled={!!busy}
      onClick={()=>{onDirty?.(true);setImages(old=>({...old,'전체':initial}));setError('');}}>
      {images['전체']?'전체 사진을 점검 사진으로 교체':'점검 사진을 전체 사진으로 사용'}
    </button>}
    {slots.map((part,i)=><div key={part} className="psi-part">
      {images[part] && <img alt={part+' 점검 사진 미리보기'} src={images[part].url}/>}
      <span>{part}{busy===part?' · 준비 중':images[part]?' ✓':''}</span>
      {images[part]&&<button type="button" className="psi-remove" aria-label={part+' 사진 삭제'} disabled={!!busy}
        onClick={()=>setImages(old=>{const next={...old};delete next[part];return next;})}>삭제</button>}
      <PhotoSources label={i?part+' 사진 첨부':'건설기계 사용전 점검 사진 첨부'} disabled={!!busy}
        onChange={e=>void selectFile(part,e.currentTarget)}/>
    </div>)}
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="psi-save" disabled={!count||!!busy} onClick={save}>
      {busy?'사진 준비 중':count?'점검 사진 '+count+'장 저장':'사진을 먼저 선택하세요'}
    </button>
    <p>이 기기에 저장됩니다. 기업 계정의 접수 여부는 증빙 업무함에서 확인하세요.</p>
  </section>;
}

export function EquipmentParts({item}:{key?:string;item:NexusEquipmentPhotoSubmission}){
  const [selected,select]=useState('');
  const photo=item.partPhotos?.find(p=>p.part===selected);
  if(!item.primaryPart&&!item.partPhotos?.length)return null;
  return <div className="psi-parts">
    <strong>대표 사진 · {item.primaryPart||'전체'}</strong>
    {!!item.partPhotos?.length&&<div>{item.partPhotos.map(p=><button type="button" key={p.part}
      aria-pressed={p===photo} onClick={()=>select(p===photo?'':p.part)}>
      <img src={p.url} alt=""/>{p.part}</button>)}</div>}
    {photo&&<img className="psi-part-zoom" src={photo.url} alt={photo.part+' 상세 사진'}/>}
  </div>;
}

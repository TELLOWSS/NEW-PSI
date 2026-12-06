import React,{useEffect,useId,useRef,useState} from 'react';

export const evidenceMedia=['image/jpeg','image/png','application/pdf'];
const mediaLabel:Record<string,string>={'image/jpeg':'JPG','image/png':'PNG','application/pdf':'PDF'};
export const isEvidenceOriginal=(file:File)=>evidenceMedia.includes(file.type)&&file.size>=5&&file.size<=2097152;
const readableSize=(size:number)=>size>=1048576?`${(size/1048576).toFixed(2)}MB`:`${Math.max(1,Math.ceil(size/1024))}KB`;

type Props={file:File|null;onSelect:(next:File|null,error?:string)=>void;inputClass:string};

const PsiEvidenceOriginalField:React.FC<Props>=({file,onSelect,inputClass})=>{
 const input=useRef<HTMLInputElement>(null);
 const hint=useId();
 const [preview,setPreview]=useState<{file:File;url:string}|null>(null);
 const [failedUrl,setFailedUrl]=useState('');
 const url=preview?.file===file?preview?.url:null;
 const imageSelected=file?.type==='image/jpeg'||file?.type==='image/png';
 useEffect(()=>{
   if(!file||!imageSelected){setPreview(null);return;}
   const objectUrl=URL.createObjectURL(file);
   setPreview({file,url:objectUrl});
   return ()=>URL.revokeObjectURL(objectUrl);
 },[file,imageSelected]);
 const remove=()=>{
   if(input.current){input.current.value='';input.current.focus();}
   onSelect(null);
 };
 return <div className="space-y-2">
   <label className="block">사진·파일 원본 (JPG·PNG·PDF, 2MB 이하)
     <input ref={input} type="file" required accept={evidenceMedia.join(',')} aria-describedby={hint}
       onChange={e=>{
         const next=e.target.files?.[0]||null;
         if(next&&!isEvidenceOriginal(next)){
           e.target.value='';
           onSelect(null,'JPG·PNG·PDF 파일 한 개를 2MB 이하로 선택하세요. 비어 있는 파일은 올릴 수 없습니다.');
         }else onSelect(next);
       }} className={inputClass}/>
   </label>
   <p id={hint} className="text-xs leading-relaxed text-slate-700">사진과 파일 이름을 확인한 뒤 제출하세요. 미리보기만으로는 파일이 올라가지 않습니다.</p>
   {file&&<section aria-label="선택한 첨부 확인" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
     <div className="flex flex-wrap items-start justify-between gap-2">
       <div className="min-w-0">
         <p className="font-semibold [overflow-wrap:anywhere]">{file.name}</p>
         <p className="text-xs text-slate-700">{mediaLabel[file.type]} · {readableSize(file.size)}</p>
       </div>
       <button type="button" className="min-h-11 rounded-xl border border-slate-300 px-3 font-semibold text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700" onClick={remove}>첨부 제거</button>
     </div>
     {imageSelected&&url&&url!==failedUrl&&<img src={url} decoding="async" alt="제출 전 사진 미리보기"
       className="max-h-56 w-full rounded-lg bg-slate-100 object-contain" onError={()=>setFailedUrl(url)}/>}
     {imageSelected&&url===failedUrl&&<p className="text-xs text-amber-950">사진 미리보기를 표시할 수 없습니다. 파일 이름을 확인하거나 사진을 다시 선택하세요.</p>}
     {file.type==='application/pdf'&&<p className="text-xs text-slate-700">PDF는 이 화면에서 파일 이름과 용량만 표시합니다.</p>}
   </section>}
 </div>;
};

export default PsiEvidenceOriginalField;

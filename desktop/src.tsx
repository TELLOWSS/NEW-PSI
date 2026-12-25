import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import MasterSafetyPoster,{type MasterPosterLabels} from '../components/tbm/MasterSafetyPoster';
import {parseMasterProjectFile,serializeMasterProjectFile,inspectMasterOutput,type MasterProjectFile} from '../utils/psiDesignProjectFile';
import {buildMasterLanguagePoster} from '../utils/psiDesignLanguages';
import {type MasterLanguage} from '../utils/psiDesignMaster';
import './style.css';
declare global {interface Window {psiDesktop?:{exportPdf:()=>Promise<boolean>}}}
const labels:MasterPosterLabels={badge:'위험성평가 전파교육',title:'정기안전보건교육',language:'한국어',educationMonth:'',accidents:'최근 재해사례와 반복 위험',highRisks:'위험성평가 [상] 중점작업',focus:'현장 중점관리 POINT',notice:'공지사항',footer:['위험 인지','팀장과 공유','보호구 확인','즉시 보고','안전하게 퇴근'],missingAsset:'사진 등록 필요',emptySection:'등록된 항목 없음'};
function Studio(){
 const [file,setFile]=useState<MasterProjectFile|null>(null);
 const [lang,setLang]=useState<MasterLanguage>('ko');
 const [status,setStatus]=useState('NEW-PSI 프로젝트 JSON을 불러오세요.');
 const root=useRef<HTMLDivElement>(null);
 const bundle=file?.bundles?.[lang];
 const poster=file?(lang==='ko'?{project:file.project,assets:file.assets,labels:{...labels,educationMonth:file.project.educationMonth},languageCode:'ko-KR'}:bundle?buildMasterLanguagePoster(file.project,file.assets,bundle,lang):null):null;
 function save(){if(!file)return;try{const url=URL.createObjectURL(new Blob([serializeMasterProjectFile(file)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='psi-design-'+file.project.educationMonth+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setStatus(String(e));}}
 async function pdf(){try{await document.fonts.ready;const el=root.current?.querySelector<HTMLElement>('[data-master-template]');if(!el)throw Error('미리보기 없음');const errors=inspectMasterOutput(el);if(errors.length)throw Error(errors.join(' / '));if(!window.psiDesktop)throw Error('설치형 프로그램에서 실행하세요.');setStatus(await window.psiDesktop.exportPdf()?'PDF 저장 완료':'저장 취소');}catch(e){setStatus(String(e));}}
 return <><header className="toolbar"><strong>PSI DESIGN STUDIO</strong><label>프로젝트 열기 <input type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{setFile(parseMasterProjectFile(await f.text()));setLang('ko');setStatus('프로젝트 불러오기 완료');}catch(err){setStatus(String(err));}}}/></label><button disabled={!file} onClick={save}>저장</button><button disabled={!poster} onClick={pdf}>PDF 출력</button><span>{status}</span></header><main><aside>{file&&<><h2>프로젝트 설정</h2><label>언어<select value={lang} onChange={e=>setLang(e.target.value as MasterLanguage)}>{['ko',...Object.keys(file.bundles||{}).filter(l=>l!=='ko')].map(l=><option key={l}>{l}</option>)}</select></label><label>현장명<input value={file.project.site} onChange={e=>setFile({...file,project:{...file.project,site:e.target.value}})}/></label><label><input type="checkbox" checked={file.photoLocked} onChange={e=>setFile({...file,photoLocked:e.target.checked})}/>사진 잠금</label>{[file.project.headerAssetId,...[...file.project.accidents,...file.project.highRisks,...file.project.focus].map(c=>c.assetId)].map(id=><label key={id}>{id}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={file.photoLocked} onChange={async e=>{const f=e.target.files?.[0];if(!f||!['image/png','image/jpeg','image/webp'].includes(f.type))return;const reader=new FileReader();reader.onload=()=>setFile(old=>old&&!old.photoLocked?{...old,assets:{...old.assets,[id]:String(reader.result)}}:old);reader.readAsDataURL(f);}}/></label>)}</>}</aside><div className="preview" ref={root}>{poster?<MasterSafetyPoster {...poster}/>:<p>프로젝트를 불러오면 A4 미리보기가 표시됩니다.</p>}</div></main></>;
}
createRoot(document.getElementById('root')!).render(<Studio/>);

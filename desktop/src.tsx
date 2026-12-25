import {loadImageLibraries,saveCompanyImages,parseImageBackup,mergeImageBackup,getLibraryThumbnail,pruneOrphanThumbnails,type LibraryImage} from './imageLibrary';
import {TRADE_EDUCATION_PRESETS,tradeEducationRequest,type TradeEducationId} from '../utils/psiTradeEducation';
import {INCIDENT_TEMPLATES,incidentTemplateLabels,type IncidentTemplateId} from '../utils/psiIncidentEducation';
import {constructionVisualInstructions,constructionImageReview} from '../utils/psiConstructionVisualPolicy';
import {HUIGANG_DRAFT,parseEnterpriseProfile,type EnterpriseProfile} from '../utils/psiEnterpriseProfile';
import {PDFDocument} from 'pdf-lib';
import JSZip from 'jszip';
import {flushSync} from 'react-dom';
import {MASTER_TEMPLATE} from '../utils/psiDesignMaster';
import '@fontsource/noto-sans/400.css';
import '@fontsource/noto-sans/700.css';
import '@fontsource/noto-sans/800.css';
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/700.css';
import '@fontsource/noto-sans-kr/800.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/noto-sans-sc/800.css';
import '@fontsource/noto-sans-myanmar/400.css';
import '@fontsource/noto-sans-myanmar/700.css';
import '@fontsource/noto-sans-myanmar/800.css';
import '@fontsource/noto-sans-khmer/400.css';
import '@fontsource/noto-sans-khmer/700.css';
import '@fontsource/noto-sans-khmer/800.css';
import '@fontsource/noto-sans-thai/400.css';
import '@fontsource/noto-sans-thai/700.css';
import '@fontsource/noto-sans-thai/800.css';
import {toPng} from 'html-to-image';
import React,{useState,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import MasterSafetyPoster,{type MasterPosterLabels} from '../components/tbm/MasterSafetyPoster';
import {parseMasterProjectFile,serializeMasterProjectFile,inspectMasterOutput,type MasterProjectFile} from '../utils/psiDesignProjectFile';
import {buildMasterLanguagePoster,makeMasterLanguageRequest,parseMasterLanguageBundle,makeMasterIndependentReviewRequest,inspectMasterNumericParity} from '../utils/psiDesignLanguages';
import {type MasterLanguage} from '../utils/psiDesignMaster';
import './style.css';
declare global {interface Window {psiDesktop?:{exportPdf:()=>Promise<boolean>;translate:(args:{key:string;model:string;request:unknown})=>Promise<unknown>;reviewImage:(args:{key:string;model:string;image:string;reference?:string;criteria:string})=>Promise<{findings:string[];correction:string;uncertain:boolean}>;illustrate:(args:{key:string;description:string})=>Promise<string>}}}
const labels:MasterPosterLabels={badge:'위험성평가 전파교육',title:'정기안전보건교육',language:'한국어',educationMonth:'',accidents:'최근 재해사례와 반복 위험',highRisks:'위험성평가 [상] 중점작업',focus:'현장 중점관리 POINT',notice:'공지사항',footer:['위험 인지','팀장과 공유','보호구 확인','즉시 보고','안전하게 퇴근'],missingAsset:'사진 등록 필요',emptySection:'등록된 항목 없음'};
function newProject():MasterProjectFile {
 const month=new Date().toISOString().slice(0,7);
 return {format:'psi-design-studio',version:1,project:{version:1,educationMonth:month,assessmentMonth:month,site:'',headerAssetId:'header',warning:'',notice:'',accidents:[],highRisks:[],focus:[]},assets:{},translations:{},bundles:{},photoLocked:true};
}
function Studio(){
 const [reviewReferenceId,setReviewReferenceId]=useState('');
 const [visionReview,setVisionReview]=useState<{findings:string[];correction:string;uncertain:boolean}|null>(null);
 const [imageReviewChecks,setImageReviewChecks]=useState<string[]>([]);
 const [file,setFile]=useState<MasterProjectFile|null>(null);
 const [imageUndo,setImageUndo]=useState<Record<string,{url:string;generated:boolean;replacement:string}>>({});
 const [target,setTarget]=useState<MasterLanguage>('vi');
 const [quality,setQuality]=useState<{language:MasterLanguage;errors:string[]}[]>([]);
 const [enterprise,setEnterprise]=useState<EnterpriseProfile>(()=>{try{return parseEnterpriseProfile(localStorage.getItem('psi-enterprise-v1')||JSON.stringify(HUIGANG_DRAFT));}catch{return HUIGANG_DRAFT;}});
 function saveEnterprise(){try{const p=parseEnterpriseProfile(JSON.stringify(enterprise));localStorage.setItem('psi-enterprise-v1',JSON.stringify(p));setStatus('기업 프로필 저장 완료');}catch(e){setStatus(String(e));}}
 const [imageLibraries,setImageLibraries]=useState<Record<string,LibraryImage[]>>(()=>Object.create(null));
 const [imageSearch,setImageSearch]=useState('');
 const [imageKind,setImageKind]=useState('all');
 const [imageDbReady,setImageDbReady]=useState(false);
 const imageWritePending=useRef(false);
 useEffect(()=>{let active=true;(async()=>{try{
 const stored=await loadImageLibraries();
 const legacy=JSON.parse(localStorage.getItem('psi-image-libraries-v1')||'{}');
 for(const [id,items] of Object.entries(legacy)){
 if(!/^[a-z0-9_-]{1,64}$/.test(id)||!Array.isArray(items))continue;
 const valid=items.filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&typeof x.generated==='boolean'&&typeof x.url==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x.url));
 if(!Object.hasOwn(stored,id)){await saveCompanyImages(id,valid);stored[id]=valid;}
 }
 if(active){setImageLibraries(stored);setImageDbReady(true);}
 }catch(e){if(active)setStatus('이미지 DB 초기화 실패: '+String(e));}})();return()=>{active=false;};},[]);
 const companyImages=Object.prototype.hasOwnProperty.call(imageLibraries,enterprise.id)?imageLibraries[enterprise.id]:[];
 const [libraryPage,setLibraryPage]=useState(0);
 const [libraryThumbs,setLibraryThumbs]=useState<Record<string,string>>({});
 const filteredCompanyImages=companyImages.filter(x=>(imageKind==='all'||x.generated===(imageKind==='ai'))&&[x.name,x.trade,x.method,x.site,x.tags].filter(Boolean).join(' ').toLocaleLowerCase().includes(imageSearch.trim().toLocaleLowerCase()));
 const pageCount=Math.max(1,Math.ceil(filteredCompanyImages.length/12));
 const visibleCompanyImages=filteredCompanyImages.slice(Math.min(libraryPage,pageCount-1)*12,Math.min(libraryPage,pageCount-1)*12+12);
 useEffect(()=>{setLibraryPage(0);},[enterprise.id,imageSearch,imageKind]);
 useEffect(()=>{let cancelled=false;setLibraryThumbs({});const id=enterprise.id;void(async()=>{for(const item of visibleCompanyImages){if(cancelled)return;try{const thumbnail=await getLibraryThumbnail(id,item.id,item.url);if(!cancelled)setLibraryThumbs(old=>({...old,[item.id]:thumbnail}));}catch{if(!cancelled)setLibraryThumbs(old=>({...old,[item.id]:''}));}}})();return()=>{cancelled=true;};},[enterprise.id,companyImages,imageSearch,imageKind,libraryPage]);

 async function storeCompanyImages(items:LibraryImage[]){
 if(!imageDbReady||imageWritePending.current){setStatus('이미지 DB 준비 또는 저장 중입니다. 다시 시도하세요.');return;}
 imageWritePending.current=true;
 try{const id=parseEnterpriseProfile(JSON.stringify(enterprise)).id;if(new Set(items.map(x=>x.id)).size!==items.length)throw Error('중복 이미지 ID');await saveCompanyImages(id,items);setImageLibraries(old=>({...old,[id]:items}));setStatus('기업 이미지 DB 저장 완료');}
 catch(e){setStatus('이미지 DB 저장 실패: '+String(e));}finally{imageWritePending.current=false;}
 }
 const [enterpriseLibrary,setEnterpriseLibrary]=useState<EnterpriseProfile[]>(()=>{try{const raw=JSON.parse(localStorage.getItem('psi-enterprise-library-v1')||'[]');return Array.isArray(raw)?raw.map(p=>parseEnterpriseProfile(JSON.stringify(p))):[];}catch{return [];}});
 function registerEnterprise(p:EnterpriseProfile){try{const next=[...enterpriseLibrary.filter(x=>x.id!==p.id),p];localStorage.setItem('psi-enterprise-library-v1',JSON.stringify(next));setEnterpriseLibrary(next);setEnterprise(p);setQuality([]);setStatus('기업 프로필 라이브러리 등록 완료');}catch(e){setStatus(String(e));}}
 const [templateName,setTemplateName]=useState('');
 type NamedLayout={name:string;emphasis:'balanced'|'accidents'|'highRisks'|'focus'};
 const [templateLibraries,setTemplateLibraries]=useState<Record<string,NamedLayout[]>>(()=>{try{const raw=JSON.parse(localStorage.getItem('psi-layout-libraries-v2')||'{}');const out:Record<string,NamedLayout[]>=Object.create(null);for(const [id,items] of Object.entries(raw)){if(/^[a-z0-9_-]{1,64}$/.test(id)&&Array.isArray(items))out[id]=items.filter(x=>x&&typeof x.name==='string'&&['balanced','accidents','highRisks','focus'].includes(x.emphasis));}return out;}catch{return Object.create(null);}});
 const templateLibrary=Object.hasOwn(templateLibraries,enterprise.id)?templateLibraries[enterprise.id]:[];
 function storeTemplates(next:NamedLayout[]){try{parseEnterpriseProfile(JSON.stringify(enterprise));const all={...templateLibraries,[enterprise.id]:next};localStorage.setItem('psi-layout-libraries-v2',JSON.stringify(all));setTemplateLibraries(all);}catch{setStatus('기업별 템플릿 저장 실패');}}

 const [emphasis,setEmphasis]=useState<'balanced'|'accidents'|'highRisks'|'focus'>('balanced');
 const [apiKey,setApiKey]=useState('');
 const [apiModel,setApiModel]=useState('gpt-4.1-mini');
 const [imageCandidate,setImageCandidate]=useState<{id:string;url:string;source:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [lang,setLang]=useState<MasterLanguage>('ko');
 const [status,setStatus]=useState('NEW-PSI 프로젝트 JSON을 불러오세요.');
 const root=useRef<HTMLDivElement>(null);
 const tradePreset=TRADE_EDUCATION_PRESETS.find(t=>t.id===file?.tradeTemplate);
 const activeLabels=tradePreset?{...labels,badge:'공종별 전문 안전교육',title:tradePreset.name,focus:'공종별 중점관리 사항'}:file?.incidentTemplate?{...labels,...incidentTemplateLabels(file.incidentTemplate)}:labels;
 const bundle=file?.bundles?.[lang];
 const poster=file?(lang==='ko'?{project:file.project,assets:file.assets,labels:{...activeLabels,educationMonth:file.project.educationMonth},languageCode:'ko-KR'}:bundle?buildMasterLanguagePoster(file.project,file.assets,bundle,lang):null):null;
 function editProject(patch:Partial<MasterProjectFile['project']>){
 setFile(old=>old?{...old,project:{...old.project,...patch},translations:{},bundles:{}}:old);setLang('ko');
 }
 function downloadJson(name:string,value:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function auditAll(){
 if(!file||busy)return;
 const original=lang;setBusy(true);setQuality([]);
 const report:{language:MasterLanguage;errors:string[]}[]=[];
 try{
 for(const l of MASTER_TEMPLATE.languages){
 const errors:string[]=[];
 const b=file.bundles?.[l];
 if(l!=='ko'&&!b){report.push({language:l,errors:['번역 미등록']});continue;}
 try{
 if(b){parseMasterLanguageBundle(JSON.stringify(b),file.project,l);errors.push(...inspectMasterNumericParity(file.project,b));}
 flushSync(()=>{setLang(l);setStatus('품질 검사: '+l);});
 await document.fonts.ready;
 await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 const el=root.current?.querySelector<HTMLElement>('[data-master-template]');
 if(!el)throw Error('미리보기 없음');
 await Promise.allSettled(Array.from(el.querySelectorAll('img')).map(img=>img.decode()));
 errors.push(...inspectMasterOutput(el));
 }catch(e){errors.push(String(e));}
 report.push({language:l,errors:[...new Set(errors)]});
 }
 setQuality(report);
 downloadJson('psi-quality-report-'+file.project.educationMonth+'.json',{projectMonth:file.project.educationMonth,report,reviewRequests:report.filter(x=>x.errors.length&&file.bundles?.[x.language]).map(x=>({layoutFindings:x.errors,review:makeMasterIndependentReviewRequest(file.project,file.bundles![x.language]!)}))});
 setStatus('전체 검사 완료: '+report.filter(x=>!x.errors.length).length+'/10 기술검사 통과');
 }finally{setLang(original);setBusy(false);}
 }
 async function importReviewed(raw:string){
 if(!file||busy)return;
 const data=JSON.parse(raw);
 const candidates=Array.isArray(data)?data:[data];
 const next={...file.bundles};
 const accepted:MasterLanguage[]=[];
 const rejected:string[]=[];
 for(const entry of candidates){
 try{
 const candidate=entry.correctedBundle??entry;
 const l=candidate.translation?.language as MasterLanguage;
 if(l==='ko'||!MASTER_TEMPLATE.languages.includes(l))throw Error('지원하지 않는 번역 언어');
 const b=parseMasterLanguageBundle(JSON.stringify(candidate),file.project,l);
 const findings=inspectMasterNumericParity(file.project,b);
 if(findings.length)throw Error(findings.join(' / '));
 next[l]=b;accepted.push(l);
 }catch(e){rejected.push(String(e));}
 }
 if(accepted.length){
 flushSync(()=>{setFile({...file,bundles:next});setQuality([]);setLang(accepted[0]);});
 await document.fonts.ready;
 await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 const el=root.current?.querySelector<HTMLElement>('[data-master-template]');
 const errors=el?inspectMasterOutput(el):['미리보기 없음'];
 setQuality([{language:accepted[0],errors}]);
 }
 setStatus('검수본 반영 '+accepted.length+'건 / 보류 '+rejected.length+'건. 전체 품질 검사를 다시 실행하세요.');
 if(rejected.length)downloadJson('psi-review-rejected.json',{rejected});
 }
 async function autoTranslate(){
 if(!file||busy||!window.psiDesktop||!apiKey.trim())return;
 if(!window.confirm('한국어 교육자료를 OpenAI API에 전송하여 9개 언어 번역·검수·보정을 실행합니다. API 비용이 발생할 수 있습니다. 계속할까요?'))return;
 const bridge=window.psiDesktop,original=lang;let working={...file,bundles:{...file.bundles}};
 const report:{language:MasterLanguage;errors:string[]}[]=[];
 setBusy(true);setQuality([]);
 try{
 for(const l of MASTER_TEMPLATE.languages.filter(l=>l!=='ko')){
 let errors:string[]=[];let candidate:unknown=working.bundles[l]||null;
 for(let attempt=0;attempt<3;attempt++){
 try{
 setStatus(l+' 번역 및 검수 '+(attempt+1)+'/3');
 if(!candidate||errors.length)candidate=await bridge.translate({key:apiKey,model:apiModel,request:{task:'Return only a corrected MasterLanguageBundle JSON object',source:makeMasterLanguageRequest(file.project,l,{...activeLabels,educationMonth:file.project.educationMonth}),candidate,errors}});
 const b=parseMasterLanguageBundle(JSON.stringify(candidate),file.project,l);
 const review=await bridge.translate({key:apiKey,model:apiModel,request:makeMasterIndependentReviewRequest(file.project,b)}) as {correctedBundle?:unknown;findings?:unknown};
 candidate=review.correctedBundle;
 const corrected=parseMasterLanguageBundle(JSON.stringify(candidate),file.project,l);
 errors=inspectMasterNumericParity(file.project,corrected);
 if(errors.length)continue;
 const trial={...working,bundles:{...working.bundles,[l]:corrected}};
 flushSync(()=>{setFile(trial);setLang(l);});
 await document.fonts.ready;
 await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 const el=root.current?.querySelector<HTMLElement>('[data-master-template]');
 if(!el)throw Error('미리보기 없음');
 await Promise.allSettled(Array.from(el.querySelectorAll('img')).map(img=>img.decode()));
 errors=inspectMasterOutput(el);
 if(!errors.length){working=trial;break;}
 if(errors.some(e=>e.startsWith('사진')||e.includes('A4 규격')))break;
 }catch(e){errors=[String(e)];}
 }
 flushSync(()=>{setFile(working);setLang(original);});
 report.push({language:l,errors});
 setQuality([...report]);
 }
 setStatus('AI 처리 완료: '+report.filter(x=>!x.errors.length).length+'/9 기술검사 통과. 원어민 검수 별도 필요.');
 }finally{setFile(working);setLang(original);setBusy(false);}
 }
 async function reviewCandidate(){
 if(!file||!imageCandidate||busy||!window.psiDesktop||!apiKey.trim()||imageCandidate.source!==JSON.stringify(file.project))return;
 const card=[...file.project.accidents,...file.project.highRisks,...file.project.focus].find(c=>c.assetId===imageCandidate.id);if(!card)return;
 const reference=companyImages.find(x=>x.id===reviewReferenceId&&!x.generated)?.url;
 if(!window.confirm('AI 재연 이미지와 공법 설명'+(reference?' 및 선택한 현장 참조사진':'')+'을 외부 AI에 전송하여 검수합니다. 개인정보와 회사 자료의 외부 전송 권한을 확인하세요. API 비용이 발생합니다. 계속할까요?'))return;
 setBusy(true);setVisionReview(null);
 try{const result=await window.psiDesktop.reviewImage({key:apiKey,model:apiModel,image:imageCandidate.url,reference,criteria:JSON.stringify({title:card.title,bullets:card.bullets,review:constructionImageReview([card.title,...card.bullets].join(' '))})});setVisionReview(result);setStatus('AI 참고 검수 완료. 관리자 최종 검토 필요');}catch(e){setStatus(String(e));}finally{setBusy(false);}
 }
 async function generateImage(id:string,correction=''){
 if(!file||busy||!window.psiDesktop||!apiKey.trim()||file.photoLocked)return;
 const card=[...file.project.accidents,...file.project.highRisks,...file.project.focus].find(c=>c.assetId===id);
 if(!card)return;
 if(!window.confirm('해당 카드의 AI 교육용 재연 이미지를 생성합니다. API 비용이 발생하며 실제 사고 사진으로 사용할 수 없습니다. 계속할까요?'))return;
 setBusy(true);setImageCandidate(null);setImageReviewChecks([]);setVisionReview(null);setReviewReferenceId('');
 try{
 const url=await window.psiDesktop.illustrate({key:apiKey,description:JSON.stringify({title:card.title,bullets:card.bullets,correction,technicalInstructions:constructionVisualInstructions([card.title,...card.bullets].join(' ')),context:'Korean construction site, educational reenactment; preserve correct safety practices; no invented accident evidence'})});
 setImageCandidate({id,url,source:JSON.stringify(file.project)});
 setStatus('이미지 생성 완료. 장비·보호구·작업방법의 정확성을 검토 후 승인하세요.');
 }catch(e){setStatus(String(e));}finally{setBusy(false);}
 }
 function repairRequest(){
 if(!file||!poster)return;
 const el=root.current?.querySelector<HTMLElement>('[data-master-template]');
 if(!el)return;
 const errors=inspectMasterOutput(el);
 const cards=Array.from(el.querySelectorAll<HTMLElement>('article[data-fit-status="needs-revision"]')).map(node=>({assetId:node.querySelector('img')?.dataset.assetId,title:node.querySelector('h3')?.textContent,body:node.querySelector('ul')?.textContent}));
 const request={instruction:'Revise only the affected text in the selected language to fit one A4 page. Preserve every hazard, mandatory control, prohibition, condition, number and evidence reference. Use natural concise native-language wording. Never invent facts or change image IDs. Return the original translation bundle schema with unchanged sourceFingerprint. If meaning cannot be preserved, explicitly report that instead of silently omitting it.',language:lang,errors,cards,source:makeMasterLanguageRequest(file.project,lang,{...activeLabels,educationMonth:file.project.educationMonth}),currentBundle:file.bundles?.[lang]||null};
 const url=URL.createObjectURL(new Blob([JSON.stringify(request,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='psi-quality-repair-'+lang+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('품질 보정 요청 저장: '+errors.length+'건. AI 보정 후 재등록 및 재검사하세요.');
 }
 function save(){if(!file)return;try{const url=URL.createObjectURL(new Blob([serializeMasterProjectFile({...file,enterprise,emphasis})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='psi-design-'+file.project.educationMonth+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setStatus(String(e));}}
 async function batch(format:'zip'|'pdf'='zip'){
 if(!file||busy)return;
 const missing=MASTER_TEMPLATE.languages.filter(l=>l!=='ko'&&!file.bundles?.[l]);
 if(missing.length){setStatus('번역 미등록: '+missing.join(', '));return;}
 const original=lang;setBusy(true);
 try{
 const zip=new JSZip();
 const doc=format==='pdf'?await PDFDocument.create():null;
 for(const l of MASTER_TEMPLATE.languages){
 flushSync(()=>{setLang(l);setStatus('출력 중: '+l);});
 await document.fonts.ready;
 await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 const el=root.current?.querySelector<HTMLElement>('[data-master-template]');
 if(!el)throw Error(l+': 미리보기 없음');
 await Promise.all(Array.from(el.querySelectorAll('img')).map(img=>img.decode()));
 const errors=inspectMasterOutput(el);if(errors.length)throw Error(l+': '+errors.join(' / '));
 const url=await toPng(el,{canvasWidth:2480,canvasHeight:3508,pixelRatio:1,backgroundColor:'#fff'});
 if(doc){const image=await doc.embedPng(url);const page=doc.addPage([595.2756,841.8898]);page.drawImage(image,{x:0,y:0,width:595.2756,height:841.8898});}else zip.file('psi-'+file.project.educationMonth+'-'+l+'.png',url.split(',')[1],{base64:true});
 }
 const url=URL.createObjectURL(doc?new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'}):await zip.generateAsync({type:'blob'}));const a=document.createElement('a');a.href=url;a.download='psi-'+file.project.educationMonth+'-10-languages.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('10개 언어 '+format.toUpperCase()+' 출력 완료');
 }catch(e){setStatus(String(e));}finally{setLang(original);setBusy(false);}
 }
 async function png(){try{await document.fonts.ready;const el=root.current?.querySelector<HTMLElement>('[data-master-template]');if(!el)throw Error('미리보기 없음');const errors=inspectMasterOutput(el);if(errors.length)throw Error(errors.join(' / '));const url=await toPng(el,{canvasWidth:2480,canvasHeight:3508,pixelRatio:1,backgroundColor:'#fff'});const a=document.createElement('a');a.href=url;a.download='psi-'+file?.project.educationMonth+'-'+lang+'.png';a.click();setStatus('PNG 출력 완료 (2480 × 3508)');}catch(e){setStatus(String(e));}}
 async function pdf(){try{await document.fonts.ready;const el=root.current?.querySelector<HTMLElement>('[data-master-template]');if(!el)throw Error('미리보기 없음');const errors=inspectMasterOutput(el);if(errors.length)throw Error(errors.join(' / '));if(!window.psiDesktop)throw Error('설치형 프로그램에서 실행하세요.');setStatus(await window.psiDesktop.exportPdf()?'PDF 저장 완료':'저장 취소');}catch(e){setStatus(String(e));}}
 return <><header className="toolbar" inert={busy}><strong>PSI DESIGN STUDIO</strong><button onClick={()=>{if(file&&!window.confirm('현재 프로젝트를 닫고 새로 작성할까요?'))return;setImageUndo({});setFile(newProject());setLang('ko');setStatus('신규 프로젝트');}}>새 프로젝트</button><label>프로젝트 열기 <input type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{const loaded=parseMasterProjectFile(await f.text());if(loaded.enterprise&&loaded.enterprise.id!==enterprise.id&&!window.confirm(loaded.enterprise.name+' 기업 설정으로 전환할까요?'))return;setImageUndo({});setFile(loaded);if(loaded.enterprise)setEnterprise(loaded.enterprise);setEmphasis(loaded.emphasis||'balanced');setQuality([]);setLang('ko');setStatus('프로젝트 불러오기 완료');}catch(err){setStatus(String(err));}}}/></label><button disabled={!file} onClick={save}>저장</button><button disabled={!poster||busy} onClick={repairRequest}>품질 보정 요청</button><button disabled={!file||busy} onClick={auditAll}>10개 언어 품질 검사</button><button disabled={!bundle||busy} onClick={()=>{if(file&&bundle)downloadJson('psi-review-'+lang+'.json',makeMasterIndependentReviewRequest(file.project,bundle));}}>독립 번역 검수 요청</button><button disabled={!poster} onClick={pdf}>PDF 출력</button><button disabled={!poster||busy} onClick={png}>PNG 출력 (300 DPI)</button><button disabled={!file||busy} onClick={()=>batch('zip')}>10개 언어 ZIP 출력</button><button disabled={!file||busy} onClick={()=>batch('pdf')}>10개 언어 통합 PDF</button><span>{status}</span></header><main><aside inert={busy}>{file&&<><h2>프로젝트 설정</h2><fieldset><legend>교육 유형</legend><select value={file.incidentTemplate||''} onChange={e=>{const id=e.target.value as IncidentTemplateId|'';if(!window.confirm('교육 유형 변경 시 기존 번역은 초기화됩니다. 원본 문장과 사진은 유지됩니다.'))return;setFile(old=>old?{...old,incidentTemplate:id||undefined,tradeTemplate:undefined,bundles:{},translations:{}}:old);setLang('ko');setQuality([]);}}><option value="">월간 정기안전보건교육</option>{INCIDENT_TEMPLATES.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><label>공종별 전문 교육<select value={file.tradeTemplate||''} onChange={e=>{const id=e.target.value as TradeEducationId|'';if(!window.confirm('교육 유형 변경 시 기존 번역은 초기화됩니다. 원본 문장과 사진은 유지됩니다.'))return;setFile(old=>old?{...old,tradeTemplate:id||undefined,incidentTemplate:undefined,bundles:{},translations:{}}:old);setLang('ko');setQuality([]);}}><option value="">공종 선택 안 함</option>{TRADE_EDUCATION_PRESETS.map(t=><option key={t.id} value={t.id}>{t.trade} · {t.name}</option>)}</select></label>{tradePreset&&<><p>관리자 확인 질문 (확정된 위험성평가 결과 아님)</p><ul>{tradePreset.review.map(x=><li key={x}>{x}</li>)}</ul><button onClick={()=>downloadJson('psi-trade-'+tradePreset.id+'.json',tradeEducationRequest(tradePreset.id))}>공종별 교육 작성 요청</button></>}</fieldset><fieldset><legend>기업 맞춤 프로필</legend><details><summary>기업 이미지 자산 ({companyImages.length}개)</summary><button disabled={!imageDbReady||busy} onClick={async()=>{if(imageWritePending.current)return;imageWritePending.current=true;try{const count=await pruneOrphanThumbnails();setStatus('연결되지 않은 썸네일 '+count+'개 정리 완료 (원본 유지)');}catch(err){setStatus(String(err));}finally{imageWritePending.current=false;}}}>불필요한 썸네일 정리</button><button disabled={!imageDbReady} onClick={()=>downloadJson(enterprise.id+'.psi-images.json',{format:'psi-image-library',version:1,companyId:enterprise.id,images:companyImages})}>기업 이미지 전체 백업</button><label>백업 병합 복원<input type="file" accept=".json" disabled={!imageDbReady} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;const id=enterprise.id;if(imageWritePending.current){setStatus('이미지 저장 중입니다. 다시 시도하세요.');return;}imageWritePending.current=true;try{const incoming=parseImageBackup(await f.text(),id);const latest=(await loadImageLibraries())[id]||[];const merged=mergeImageBackup(latest,incoming);if(!window.confirm((merged.length-latest.length)+'개 신규 이미지를 기존 라이브러리에 병합할까요?'))return;await saveCompanyImages(id,merged);setImageLibraries(old=>({...old,[id]:merged}));setStatus('기업 이미지 백업 병합 완료');}catch(err){setStatus(String(err));}finally{imageWritePending.current=false;}}}/></label><input placeholder="사진명·공종·공법·현장·위험요인 검색" value={imageSearch} onChange={e=>setImageSearch(e.target.value)}/><select value={imageKind} onChange={e=>setImageKind(e.target.value)}><option value="all">전체</option><option value="actual">비 AI 등록 이미지</option><option value="ai">AI 재연</option></select><p>{filteredCompanyImages.length}개 검색됨</p><div><button disabled={libraryPage<=0} onClick={()=>setLibraryPage(p=>Math.max(0,p-1))}>이전</button> {Math.min(libraryPage,pageCount-1)+1}/{pageCount} <button disabled={libraryPage>=pageCount-1} onClick={()=>setLibraryPage(p=>p+1)}>다음</button></div>{visibleCompanyImages.map(x=><div key={x.id}>{libraryThumbs[x.id]?<img loading="lazy" src={libraryThumbs[x.id]} alt={x.name} style={{width:'100%',maxHeight:100,objectFit:'contain'}}/>:<p>{libraryThumbs[x.id]===''?'미리보기 생성 실패':'미리보기 준비 중'}</p>}<span>{x.name}{x.generated?' (AI 재연)':''}</span><p>{[x.trade,x.method,x.site,x.tags].filter(Boolean).join(' · ')}</p><button disabled={!imageDbReady} onClick={()=>{const trade=window.prompt('공종',x.trade||'');if(trade===null)return;const method=window.prompt('공법',x.method||'');if(method===null)return;const site=window.prompt('현장',x.site||'');if(site===null)return;const tags=window.prompt('위험요인·검색 태그',x.tags||'');if(tags===null)return;storeCompanyImages(companyImages.map(i=>i.id===x.id?{...i,trade:trade.trim(),method:method.trim(),site:site.trim(),tags:tags.trim()}:i));}}>분류 편집</button><button onClick={()=>{if(window.confirm('라이브러리에서 삭제할까요? 프로젝트 사진은 유지됩니다.'))storeCompanyImages(companyImages.filter(i=>i.id!==x.id));}}>삭제</button></div>)}</details><label>기업명<input value={enterprise.name} onChange={e=>setEnterprise({...enterprise,name:e.target.value})}/></label><label>기업 ID<input value={enterprise.id} onChange={e=>setEnterprise({...enterprise,id:e.target.value})}/></label><label>홈페이지<input value={enterprise.website} onChange={e=>setEnterprise({...enterprise,website:e.target.value})}/></label><label>전문공종 (쉼표 구분)<input value={enterprise.trades.join(',')} onChange={e=>setEnterprise({...enterprise,trades:e.target.value.split(',')})}/></label><label>안전보건 경영방침<textarea value={enterprise.safetyPolicy} onChange={e=>setEnterprise({...enterprise,safetyPolicy:e.target.value})}/></label><label>기본색<input type="color" value={enterprise.primaryColor} onChange={e=>setEnterprise({...enterprise,primaryColor:e.target.value})}/></label><label>강조색<input type="color" value={enterprise.accentColor} onChange={e=>setEnterprise({...enterprise,accentColor:e.target.value})}/></label><label>기업 공식 로고<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>2000000){setStatus('로고는 2MB 이하로 등록하세요');return;}const id=enterprise.id;const reader=new FileReader();reader.onload=()=>{try{const url=String(reader.result);if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url))throw Error('로고 형식 오류');setEnterprise(old=>old.id===id?{...old,logoDataUrl:url}:old);setQuality([]);}catch(e){setStatus(String(e));}};reader.readAsDataURL(f);}}/></label>{enterprise.logoDataUrl&&<><img src={enterprise.logoDataUrl} alt="기업 로고" style={{maxWidth:'100%',maxHeight:70,objectFit:'contain'}}/><button onClick={()=>{setEnterprise(old=>({...old,logoDataUrl:undefined}));setQuality([]);}}>로고 제거</button></>}<button onClick={saveEnterprise}>기업 프로필 저장</button><button onClick={()=>{try{registerEnterprise(parseEnterpriseProfile(JSON.stringify(enterprise)));}catch(e){setStatus(String(e));}}}>기업 라이브러리에 등록</button><label>등록 기업 가져오기<select value="" onChange={e=>{const p=enterpriseLibrary.find(x=>x.id===e.target.value);if(p&&window.confirm('기업 디자인을 변경합니다. 현재 교육 내용과 사진은 유지됩니다. 계속할까요?')){setEnterprise(p);setQuality([]);}}}><option value="">기업 선택</option>{enterpriseLibrary.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button onClick={()=>{try{const p=parseEnterpriseProfile(JSON.stringify(enterprise));const url=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=p.id+'.psi-enterprise.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setStatus(String(e));}}}>기업 프로필 파일 내보내기</button><label>기업 프로필 파일 가져오기<input type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>4000000)throw Error('기업 프로필 파일 용량 초과');const p=parseEnterpriseProfile(await f.text());if(window.confirm(p.name+' 프로필을 등록할까요?'))registerEnterprise(p);}catch(e){setStatus(String(e));}}}/></label><button onClick={()=>{setEnterprise(HUIGANG_DRAFT);}}>휘강건설 초기 설정 가져오기</button><p>공식 CI와 경영방침은 관리자 확인 후 저장하세요.</p></fieldset><fieldset><legend>{enterprise.name} 전용 레이아웃 템플릿</legend>{([{name:'기본 월간교육',emphasis:'balanced'},{name:'재해사례 집중교육',emphasis:'accidents'},{name:'고위험 공정 집중교육',emphasis:'highRisks'},{name:'계절별 특별관리',emphasis:'focus'}] as const).map(t=><button key={t.name} onClick={()=>{setEmphasis(t.emphasis);setQuality([]);setStatus(t.name+' 레이아웃 적용');}}>{t.name}</button>)}<label>내 템플릿 이름<input value={templateName} maxLength={60} onChange={e=>setTemplateName(e.target.value)}/></label><button disabled={!templateName.trim()} onClick={()=>{const name=templateName.trim();if(templateLibrary.some(t=>t.name===name)&&!window.confirm('같은 이름의 템플릿을 덮어쓸까요?'))return;storeTemplates([...templateLibrary.filter(t=>t.name!==name),{name,emphasis}]);}}>현재 레이아웃 저장</button>{templateLibrary.map(t=><div key={t.name}><button onClick={()=>{setEmphasis(t.emphasis);setQuality([]);setStatus(t.name+' 적용');}}>{t.name} 가져오기</button><button onClick={()=>{if(window.confirm('이 템플릿을 삭제할까요?'))storeTemplates(templateLibrary.filter(x=>x.name!==t.name));}}>삭제</button></div>)}<p>레이아웃만 적용하며 교육 문구, 사진, 번역은 유지합니다.</p></fieldset><label>월별 강조 레이아웃<select value={emphasis} onChange={e=>{setEmphasis(e.target.value as typeof emphasis);setQuality([]);}}><option value="balanced">기본 균형형</option><option value="accidents">재해사례 강조</option><option value="highRisks">상등급 위험작업 강조</option><option value="focus">중점관리 강조</option></select></label><p>A4 크기와 카드 내용은 유지됩니다. 변경 후 10개 언어 품질 검사를 실시하세요.</p>{imageCandidate&&<fieldset><legend>AI 재연 이미지 검토</legend><label>비교용 현장 참조사진<select value={reviewReferenceId} onChange={e=>{setReviewReferenceId(e.target.value);setVisionReview(null);}}><option value="">참조사진 없이 검수</option>{companyImages.filter(x=>!x.generated).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{companyImages.filter(x=>!x.generated&&x.id===reviewReferenceId).map(x=><img key={x.id} src={x.url} alt="선택한 비교용 참조사진" style={{width:'100%',maxHeight:200,objectFit:'contain'}}/>)}<p>참조사진은 관리자가 정확성을 확인한 사진만 선택하세요.</p><button disabled={busy||!apiKey.trim()} onClick={reviewCandidate}>AI 공법 정확성 검수</button>{visionReview&&<div><strong>AI 참고 검수 결과 (안전 인증 아님)</strong>{visionReview.uncertain&&<p>판별 불확실: 전문가 확인 필요</p>}{visionReview.findings.map((x,i)=><p key={i}>{x}</p>)}<p>{visionReview.correction}</p><button disabled={busy||file.photoLocked||!visionReview.correction.trim()} onClick={()=>generateImage(imageCandidate.id,visionReview.correction)}>보정 지침으로 재생성</button></div>}<img src={imageCandidate.url} alt="AI 교육용 재연 이미지" style={{width:'100%'}}/><p>실제 사고 사진이 아닙니다. 장비 형상, 보호구 및 안전조치가 정확한지 확인하세요.</p>{(()=>{const card=[...file.project.accidents,...file.project.highRisks,...file.project.focus].find(c=>c.assetId===imageCandidate.id);const review=constructionImageReview(card?[card.title,...card.bullets].join(' '):'');return <><p>공법별 검수 기준</p>{review.methods.map(m=><p key={m.id}>{m.criteria}</p>)}{file.assets[imageCandidate.id]&&<><p>현재 등록 이미지 (비교용, 정확성 별도 확인)</p><img src={file.assets[imageCandidate.id]} alt="현재 등록 이미지" style={{width:'100%',maxHeight:220,objectFit:'contain'}}/></>}{review.checks.map(check=><label key={check}><input type="checkbox" checked={imageReviewChecks.includes(check)} onChange={e=>setImageReviewChecks(old=>e.target.checked?[...old,check]:old.filter(x=>x!==check))}/>{check}</label>)}</>;})()}<button disabled={imageReviewChecks.length!==5||file.photoLocked||imageCandidate.source!==JSON.stringify(file.project)} onClick={()=>{if(!window.confirm('AI 재연 이미지임을 확인하고 해당 카드에 적용할까요?'))return;setFile({...file,assets:{...file.assets,[imageCandidate.id]:imageCandidate.url},generatedAssetIds:[...new Set([...(file.generatedAssetIds||[]),imageCandidate.id])]});setImageCandidate(null);setQuality([]);setStatus('재연 이미지 적용 완료. 교육자료에 AI 재연 표시가 자동 적용됩니다.');}}>검토 후 적용</button><button onClick={()=>setImageCandidate(null)}>폐기</button></fieldset>}<fieldset><legend>AI 직접 연동 (선택)</legend><label>OpenAI API 키<input type="password" autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)}/></label><label>모델<input value={apiModel} onChange={e=>setApiModel(e.target.value)}/></label><button disabled={!apiKey.trim()||busy||!window.psiDesktop} onClick={autoTranslate}>9개 언어 자동 번역·검수·보정</button><p>API 키는 현재 실행 중 메모리에만 보관됩니다. 별도 API 요금이 발생합니다.</p></fieldset>{quality.length>0&&<fieldset><legend>최근 품질 검사 결과 (수정 후 재검사 필요)</legend>{quality.map(q=><details key={q.language}><summary>{q.language}: {q.errors.length?q.errors.length+'건 보정 필요':'기술검사 통과'}</summary>{q.errors.map((e,i)=><p key={i}>{e}</p>)}</details>)}</fieldset>}<label>교육월<input type="month" value={file.project.educationMonth} onChange={e=>editProject({educationMonth:e.target.value})}/></label><label>위험성평가 대상월<input type="month" value={file.project.assessmentMonth} onChange={e=>editProject({assessmentMonth:e.target.value})}/></label><label>핵심 안전문구<textarea value={file.project.warning} onChange={e=>editProject({warning:e.target.value})}/></label><label>공지사항<textarea value={file.project.notice} onChange={e=>editProject({notice:e.target.value})}/></label>{(['accidents','highRisks','focus'] as const).map(section=><fieldset key={section}><legend>{{accidents:'재해사례',highRisks:'상등급 작업',focus:'중점관리'}[section]}</legend>{file.project[section].map((card,i)=><div key={card.id}><label>제목<input value={card.title} onChange={e=>editProject({[section]:file.project[section].map((c,j)=>j===i?{...c,title:e.target.value}:c)})}/></label><label>본문 (줄별 항목)<textarea value={card.bullets.join('\n')} onChange={e=>editProject({[section]:file.project[section].map((c,j)=>j===i?{...c,bullets:e.target.value.split('\n')}:c)})}/></label>{section==='highRisks'&&<label>회의자료 상등급 근거<input value={card.evidenceRef||''} onChange={e=>editProject({[section]:file.project[section].map((c,j)=>j===i?{...c,evidenceRef:e.target.value}:c)})}/></label>}</div>)}<button disabled={file.project[section].length>=(section==='highRisks'?3:4)} onClick={()=>{const id=crypto.randomUUID();editProject({[section]:[...file.project[section],{id,assetId:id,title:'',bullets:['']}]});}}>카드 추가</button></fieldset>)}<fieldset><legend>다국어 번역 등록</legend><label>번역 대상<select value={target} onChange={e=>setTarget(e.target.value as MasterLanguage)}>{MASTER_TEMPLATE.languages.filter(l=>l!=='ko').map(l=><option key={l}>{l}</option>)}</select></label><button onClick={()=>{const request=makeMasterLanguageRequest(file.project,target,{...activeLabels,educationMonth:file.project.educationMonth});const url=URL.createObjectURL(new Blob([JSON.stringify(request,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='translation-request-'+target+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('번역 요청 JSON 저장 완료. AI에서 문구만 번역하고 구조와 fingerprint를 유지하세요.');}}>번역 요청 JSON 저장</button><label>번역 결과 JSON 등록<input type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;try{const raw=await f.text();const b=parseMasterLanguageBundle(raw,file.project,target);setFile(old=>{if(!old)return old;try{parseMasterLanguageBundle(raw,old.project,target);return {...old,bundles:{...old.bundles,[target]:b}};}catch{return old;}});setStatus('번역 등록 요청 처리: '+target);}catch(err){setStatus(String(err));}finally{e.target.value='';}}}/></label><label>독립 검수·보정 결과 일괄 등록<input type="file" accept=".json" onChange={async e=>{const input=e.currentTarget;const f=input.files?.[0];if(!f)return;try{await importReviewed(await f.text());}catch(err){setStatus(String(err));}finally{input.value='';}}}/></label><p>등록: {Object.keys(file.bundles||{}).length}/9</p></fieldset><button onClick={()=>{if(!window.confirm('사진과 카드 구성을 유지하고 다음 달 프로젝트를 작성할까요? 번역은 초기화됩니다.'))return;const next=(m:string)=>{const [y,n]=m.split('-').map(Number);return new Date(Date.UTC(y,n,1)).toISOString().slice(0,7);};editProject({educationMonth:next(file.project.educationMonth),assessmentMonth:next(file.project.assessmentMonth),highRisks:file.project.highRisks.map(card=>({...card,evidenceRef:''}))});setStatus('다음 달 초안: 위험성평가 근거와 문구를 반드시 재검토하세요.');}}>다음 달 초안 복제</button><label>언어<select value={lang} onChange={e=>setLang(e.target.value as MasterLanguage)}>{['ko',...Object.keys(file.bundles||{}).filter(l=>l!=='ko')].map(l=><option key={l}>{l}</option>)}</select></label><label>현장명<input value={file.project.site} onChange={e=>setFile({...file,project:{...file.project,site:e.target.value}})}/></label><label><input type="checkbox" checked={file.photoLocked} onChange={e=>setFile({...file,photoLocked:e.target.checked})}/>사진 잠금</label>{[file.project.headerAssetId,...[...file.project.accidents,...file.project.highRisks,...file.project.focus].map(c=>c.assetId)].map(id=><label key={id} style={{display:'block',border:'1px solid #cbd5e1',padding:8,marginBottom:8}}><strong>{id===file.project.headerAssetId?'헤더 배경사진':[...file.project.accidents,...file.project.highRisks,...file.project.focus].find(c=>c.assetId===id)?.title||id}</strong>{file.assets[id]&&<><img src={file.assets[id]} alt="현재 등록 이미지" style={{width:'100%',maxHeight:140,objectFit:'contain',display:'block'}}/><button type="button" onClick={()=>{const a=document.createElement('a');a.href=file.assets[id];a.download=id+'.'+(file.assets[id].match(/^data:image\/(png|jpeg|webp)/)?.[1]||'png');a.click();}}>현재 이미지 원본 저장</button>{imageUndo[id]&&imageUndo[id].replacement===file.assets[id]&&<button disabled={file.photoLocked} onClick={()=>{const previous=imageUndo[id];if(!previous||file.photoLocked||!window.confirm('직전 라이브러리 교체 이전 사진으로 복원할까요?'))return;setFile(old=>old&&!old.photoLocked&&old.assets[id]===previous.replacement?{...old,assets:{...old.assets,[id]:previous.url},generatedAssetIds:[...(old.generatedAssetIds||[]).filter(x=>x!==id),...(previous.generated?[id]:[])]}:old);setImageUndo(old=>{const next={...old};delete next[id];return next;});setQuality([]);}}>직전 사진 복원</button>}<button type="button" onClick={()=>{const duplicate=companyImages.find(x=>x.url===file.assets[id]);if(duplicate){setStatus('동일 이미지가 이미 등록되어 있습니다: '+duplicate.name);return;}const name=window.prompt('기업 라이브러리에 저장할 이미지 이름',id)?.trim();if(!name)return;storeCompanyImages([...companyImages,{id:crypto.randomUUID(),name,trade:tradePreset?.trade,method:tradePreset?.name,site:file.project.site,url:file.assets[id],generated:(file.generatedAssetIds||[]).includes(id)}]);}}>기업 이미지 라이브러리에 저장</button></>}{companyImages.length>0&&<label>기업 이미지 가져오기<select value="" disabled={file.photoLocked} onChange={e=>{const item=companyImages.find(x=>x.id===e.target.value);if(!item||file.photoLocked||!window.confirm(item.name+' 이미지로 교체할까요?'))return;if(file.assets[id])setImageUndo(old=>({...old,[id]:{url:file.assets[id],generated:(file.generatedAssetIds||[]).includes(id),replacement:item.url}}));setFile(old=>old&&!old.photoLocked?{...old,assets:{...old.assets,[id]:item.url},generatedAssetIds:[...(old.generatedAssetIds||[]).filter(x=>x!==id),...(item.generated?[id]:[])]}:old);setQuality([]);}}><option value="">이미지 선택</option>{companyImages.map(x=><option key={x.id} value={x.id}>{x.name}{x.generated?' (AI 재연)':''}</option>)}</select></label>}{id!==file.project.headerAssetId&&<button disabled={file.photoLocked||!apiKey.trim()||busy} onClick={()=>generateImage(id)}>고품질 재연 이미지 생성</button>}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={file.photoLocked} onChange={async e=>{const f=e.target.files?.[0];if(!f||!['image/png','image/jpeg','image/webp'].includes(f.type))return;if(f.size>18*1024*1024){setStatus('이미지 용량은 18MB 이하로 선택하세요.');return;}const source=JSON.stringify(file.project);const reader=new FileReader();reader.onload=()=>setFile(old=>old&&!old.photoLocked&&JSON.stringify(old.project)===source&&[old.project.headerAssetId,...[...old.project.accidents,...old.project.highRisks,...old.project.focus].map(c=>c.assetId)].includes(id)?{...old,assets:{...old.assets,[id]:String(reader.result)},generatedAssetIds:(old.generatedAssetIds||[]).filter(x=>x!==id)}:old);reader.readAsDataURL(f);}}/></label>)}</>}</aside><div className="preview" ref={root}>{poster?<MasterSafetyPoster {...poster} incidentMode={!!file?.incidentTemplate} branding={enterprise} emphasis={emphasis} generatedAssetIds={file?.generatedAssetIds}/>:<p>프로젝트를 불러오면 A4 미리보기가 표시됩니다.</p>}</div></main></>;
}
// Synthetic fixtures are available only in Vite development mode, never in production.
if(import.meta.env.DEV && new URLSearchParams(location.search).has('qa')){
 const fixtureWords:Record<MasterLanguage,string>={ko:'작업 전 안전대를 확인하십시오.',ru:'Перед работой проверьте страховочную привязь.',mn:'Ажил эхлэхийн өмнө хамгаалах бүсээ шалга.',my:'အလုပ်မစမီ ဘေးကင်းရေးခါးပတ်ကို စစ်ဆေးပါ။',vi:'Kiểm tra dây đai an toàn trước khi làm việc.',uz:'Ishdan oldin xavfsizlik kamarini tekshiring.',id:'Periksa sabuk pengaman sebelum bekerja.',zh:'作业前检查安全带。',km:'ពិនិត្យខ្សែក្រវាត់សុវត្ថិភាពមុនពេលធ្វើការ។',th:'ตรวจสอบสายรัดนิรภัยก่อนเริ่มงาน'};
 const l=(new URLSearchParams(location.search).get('lang')||'ko') as MasterLanguage;
 const word=fixtureWords[l]||fixtureWords.ko;
 const dense=new URLSearchParams(location.search).get('density')==='dense';
 const body=dense?word+' '+word:word;
 const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=1024;
 const ctx=canvas.getContext('2d')!;ctx.fillStyle='#64748b';ctx.fillRect(0,0,1536,1024);
 const p=newProject().project;p.warning=word;p.notice=word;p.site='QA TEST ONLY';
 const assets:Record<string,string>={header:canvas.toDataURL()};
 for(const section of ['accidents','highRisks','focus'] as const){
 p[section]=Array.from({length:section==='highRisks'?3:4},(_,i)=>{const id=section+i;assets[id]=assets.header;return {id,assetId:id,title:word,bullets:[body,body],evidenceRef:'QA synthetic only'};});
 }
 const qaLabels={...labels,badge:word,title:word,language:l,educationMonth:'2027-01',accidents:word,highRisks:word,focus:word,notice:word,footer:[word,word,word,word,word] as MasterPosterLabels['footer']};
 createRoot(document.getElementById('root')!).render(<MasterSafetyPoster incidentMode={new URLSearchParams(location.search).get('incident')==='1'} project={p} assets={assets} labels={qaLabels} languageCode={l} emphasis={(['balanced','accidents','highRisks','focus'].includes(new URLSearchParams(location.search).get('layout')||'')?new URLSearchParams(location.search).get('layout'):'balanced') as 'balanced'|'accidents'|'highRisks'|'focus'}/>);
 Object.assign(window,{psiQaInspect:()=>inspectMasterOutput(document.querySelector<HTMLElement>('[data-master-template]')!)});
}else createRoot(document.getElementById('root')!).render(<Studio/>);

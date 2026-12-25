import {TRADE_EDUCATION_PRESETS,type TradeEducationId} from './psiTradeEducation';
import {INCIDENT_TEMPLATES,type IncidentTemplateId} from './psiIncidentEducation';
import {parseEnterpriseProfile,type EnterpriseProfile} from './psiEnterpriseProfile';
import { MASTER_TEMPLATE, validateMasterProject, applyMasterTranslation, type MasterProject, type MasterTranslation, type MasterLanguage } from './psiDesignMaster';

import { parseMasterLanguageBundle, type MasterLanguageBundle } from './psiDesignLanguages';

export interface MasterProjectFile {
  format: 'psi-design-studio'; version: 1;
  project: MasterProject;
  assets: Record<string,string>;
  translations: Partial<Record<MasterLanguage,MasterTranslation>>;
  photoLocked: boolean;
  enterprise?: EnterpriseProfile;
  incidentTemplate?: IncidentTemplateId;
  tradeTemplate?: TradeEducationId;
  emphasis?: 'balanced'|'accidents'|'highRisks'|'focus';
  generatedAssetIds?: string[];
  bundles?: Partial<Record<MasterLanguage,MasterLanguageBundle>>;
}
const isObject = (v: unknown): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
export function parseMasterProjectFile(text: string): MasterProjectFile {
  const v: unknown = JSON.parse(text);
  if (!isObject(v) || v.format!=='psi-design-studio' || v.version!==1 || !isObject(v.project) || !isObject(v.assets) || !isObject(v.translations) || typeof v.photoLocked!=='boolean') throw new Error('지원하지 않는 프로젝트 형식');
  const file = v as unknown as MasterProjectFile;
  if(file.tradeTemplate!==undefined&&!TRADE_EDUCATION_PRESETS.some(t=>t.id===file.tradeTemplate))throw Error('공종 교육 유형 오류');
  if(file.tradeTemplate&&file.incidentTemplate)throw Error('교육 유형 중복');
  if(file.incidentTemplate!==undefined&&!INCIDENT_TEMPLATES.some(t=>t.id===file.incidentTemplate))throw Error('재해교육 유형 오류');
  if(file.enterprise!==undefined)parseEnterpriseProfile(JSON.stringify(file.enterprise));
  if(file.emphasis!==undefined&&!['balanced','accidents','highRisks','focus'].includes(file.emphasis))throw Error('레이아웃 설정 오류');
  if (file.project.version!==1 || validateMasterProject(file.project).length) throw new Error('프로젝트 데이터 오류');
  const ids = new Set([file.project.headerAssetId,...[...file.project.accidents,...file.project.highRisks,...file.project.focus].map(c=>c.assetId)]);
  if(file.generatedAssetIds!==undefined&&(!Array.isArray(file.generatedAssetIds)||file.generatedAssetIds.some(id=>typeof id!=='string'||!ids.has(id)||!file.assets[id])))throw new Error('AI 재연 이미지 기록 오류');
  for (const [id,url] of Object.entries(file.assets)) {
    if (!ids.has(id) || typeof url!=='string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) throw new Error('사진 데이터 오류: '+id);
  }
  for (const [lang,t] of Object.entries(file.translations)) {
    if (!MASTER_TEMPLATE.languages.includes(lang as MasterLanguage) || !t || t.language!==lang) throw new Error('언어 데이터 오류');
    applyMasterTranslation(file.project,t);
  }
  if (file.bundles !== undefined) {
    if (!isObject(file.bundles)) throw new Error('번역 묶음 오류');
    for (const [lang,bundle] of Object.entries(file.bundles)) parseMasterLanguageBundle(JSON.stringify(bundle),file.project,lang as MasterLanguage);
  }
  return file;
}
export function serializeMasterProjectFile(file: MasterProjectFile): string {
  const text=JSON.stringify(file);
  parseMasterProjectFile(text);
  return text;
}
export function inspectMasterOutput(root: HTMLElement): string[] {
 const errors: string[]=[];
 const validation=root.getAttribute('data-validation-errors');
 if(validation)errors.push(...validation.split('|').filter(Boolean));
 const page=root.getBoundingClientRect();
 const sx=page.width/(210*96/25.4),sy=page.height/(297*96/25.4);
 if(Math.abs(root.offsetWidth-210*96/25.4)>1||Math.abs(root.offsetHeight-297*96/25.4)>1||!sx||!sy)errors.push('A4 규격 오류');
 const nodes=[root,...Array.from(root.querySelectorAll<HTMLElement>('[data-overflow-check="true"],h1,h3,li,footer span'))];
 nodes.forEach((node,i)=>{
  if(node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1)errors.push('영역 넘침:'+i+' ['+node.tagName.toLowerCase()+'] '+(node.textContent||'').trim().slice(0,55)+' (가로 '+node.scrollWidth+'/'+node.clientWidth+'px, 세로 '+node.scrollHeight+'/'+node.clientHeight+'px)');
 });
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const text=walker.currentNode;
  if(!text.textContent?.trim())continue;
  const range=document.createRange();range.selectNodeContents(text);
  const owner=text.parentElement;
  if(!owner)continue;
  const boundary=owner.closest('article,header,footer,[data-overflow-check="true"]')||root;
  const b=boundary.getBoundingClientRect();
  for(const rect of Array.from(range.getClientRects())){
   if(rect.left<b.left-1||rect.right>b.right+1||rect.top<b.top-1||rect.bottom>b.bottom+1||rect.left<page.left-1||rect.right>page.right+1||rect.top<page.top-1||rect.bottom>page.bottom+1){errors.push('문자 잘림:['+owner.tagName.toLowerCase()+' / '+boundary.tagName.toLowerCase()+'] '+text.textContent.slice(0,40)+' (상 '+(rect.top-b.top).toFixed(2)+', 하 '+(b.bottom-rect.bottom).toFixed(2)+', 좌 '+(rect.left-b.left).toFixed(2)+', 우 '+(b.right-rect.right).toFixed(2)+'px)');break;}
  }
 }
 root.querySelectorAll('[data-missing-asset]').forEach(node=>errors.push('사진 누락:'+node.getAttribute('data-missing-asset')));
 root.querySelectorAll('img').forEach(img=>{
  const id=img.getAttribute('data-asset-id');
  if(!img.complete||!img.naturalWidth||!img.naturalHeight){errors.push('사진 로딩 오류:'+id);return;}
  const box=img.getBoundingClientRect();
  const w=box.width/sx,h=box.height/sy;
  const fit=getComputedStyle(img).objectFit;
  const scale=fit==='contain'?Math.min(w/img.naturalWidth,h/img.naturalHeight):Math.max(w/img.naturalWidth,h/img.naturalHeight);
  if(!Number.isFinite(scale)||scale<=0||96/scale<200)errors.push('사진 해상도 부족 (최소 200ppi):'+id);
 });
 return [...new Set(errors)];
}

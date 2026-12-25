import { MASTER_TEMPLATE, validateMasterProject, applyMasterTranslation, type MasterProject, type MasterTranslation, type MasterLanguage } from './psiDesignMaster';

import { parseMasterLanguageBundle, type MasterLanguageBundle } from './psiDesignLanguages';

export interface MasterProjectFile {
  format: 'psi-design-studio'; version: 1;
  project: MasterProject;
  assets: Record<string,string>;
  translations: Partial<Record<MasterLanguage,MasterTranslation>>;
  photoLocked: boolean;
  bundles?: Partial<Record<MasterLanguage,MasterLanguageBundle>>;
}
const isObject = (v: unknown): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
export function parseMasterProjectFile(text: string): MasterProjectFile {
  const v: unknown = JSON.parse(text);
  if (!isObject(v) || v.format!=='psi-design-studio' || v.version!==1 || !isObject(v.project) || !isObject(v.assets) || !isObject(v.translations) || typeof v.photoLocked!=='boolean') throw new Error('지원하지 않는 프로젝트 형식');
  const file = v as unknown as MasterProjectFile;
  if (file.project.version!==1 || validateMasterProject(file.project).length) throw new Error('프로젝트 데이터 오류');
  const ids = new Set([file.project.headerAssetId,...[...file.project.accidents,...file.project.highRisks,...file.project.focus].map(c=>c.assetId)]);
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
  if(validation) errors.push(...validation.split('|').filter(Boolean));
  const nodes=[root,...Array.from(root.querySelectorAll<HTMLElement>('[data-overflow-check="true"]'))];
  nodes.forEach((node,i)=>{
    if(node.scrollHeight>node.clientHeight+2 || node.scrollWidth>node.clientWidth+2) errors.push('overflow:'+i);
  });
  root.querySelectorAll('[data-missing-asset]').forEach(node=>errors.push('missing:'+node.getAttribute('data-missing-asset')));
  root.querySelectorAll('img').forEach(img=>{if(!img.complete || !img.naturalWidth) errors.push('image:'+img.getAttribute('data-asset-id'));});
  return errors;
}

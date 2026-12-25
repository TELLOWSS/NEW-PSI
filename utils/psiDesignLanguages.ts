import { MASTER_TEMPLATE, applyMasterTranslation, type MasterProject, type MasterTranslation, type MasterLanguage } from './psiDesignMaster';
import type { MasterPosterLabels, MasterPosterProps } from '../components/tbm/MasterSafetyPoster';

export type MasterLanguageBundle = { translation: MasterTranslation; labels: MasterPosterLabels; sourceFingerprint: string };
export const masterSourceFingerprint = (project: MasterProject): string => JSON.stringify({...project,site:''});
export function makeMasterLanguageRequest(project: MasterProject, language: MasterLanguage, labels: MasterPosterLabels) {
  return {language,sourceFingerprint:masterSourceFingerprint(project),translation:{language,warning:project.warning,notice:project.notice,cards:Object.fromEntries([...project.accidents,...project.highRisks,...project.focus].map(c=>[c.id,{title:c.title,bullets:c.bullets}]))},labels};
}
export function parseMasterLanguageBundle(raw: string, project: MasterProject, language: MasterLanguage): MasterLanguageBundle {
  const b=JSON.parse(raw) as MasterLanguageBundle;
  if (!b || !MASTER_TEMPLATE.languages.includes(language) || b.translation?.language!==language || b.sourceFingerprint!==masterSourceFingerprint(project)) throw new Error('번역 언어 또는 원문 버전 불일치');
  const keys=['badge','title','language','educationMonth','accidents','highRisks','focus','notice','missingAsset','emptySection'] as const;
  if (!b.labels || keys.some(k=>typeof b.labels[k]!=='string'||!b.labels[k].trim()) || !Array.isArray(b.labels.footer) || b.labels.footer.length!==5 || b.labels.footer.some(s=>typeof s!=='string'||!s.trim())) throw new Error('번역 제목 또는 하단 문구 누락');
  applyMasterTranslation(project,b.translation);
  return b;
}
export function buildMasterLanguagePoster(project: MasterProject, assets: Readonly<Record<string,string>>, bundle: MasterLanguageBundle, languageCode: string): MasterPosterProps {
  if (bundle.sourceFingerprint!==masterSourceFingerprint(project) || bundle.translation.language!==languageCode.split('-')[0]) throw new Error('번역 갱신 필요');
  return {project:applyMasterTranslation(project,bundle.translation),assets,labels:bundle.labels,languageCode};
}

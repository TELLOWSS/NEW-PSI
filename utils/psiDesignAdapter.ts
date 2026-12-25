import { getHighGradeRiskShareItems, type TbmEducationDraft } from './tbmEducationStudio';
import { type MasterProject, type MasterCard } from './psiDesignMaster';

/** Preserve source identifiers; never promote a lower-grade risk to fill a card. */
export function draftToMasterProject(draft: TbmEducationDraft, assessmentMonth: string, site: string): MasterProject {
  const card = (id: string, title: string, bullets: string[], evidenceRef?: string): MasterCard => ({
    id, title, bullets: bullets.filter(s => s.trim()), assetId: id, evidenceRef,
  });
  return {
    version: 1, educationMonth: draft.month, assessmentMonth, site,
    headerAssetId: 'header', warning: draft.coreMessage, notice: draft.notices.join(' / '),
    accidents: draft.accidentCases.slice(0,4).map(a => card('accident:'+a.id,a.title,[a.summary,a.lesson],a.source)),
    highRisks: getHighGradeRiskShareItems(draft.risks).slice(0,3).map(r => card('risk:'+r.id,r.risk,[r.action],r.evidenceLabels.join(' / '))),
    focus: draft.focusPoints.slice(0,4).map((s,i) => card('focus:'+i,s,[s])),
  };
}

/** Report capacity omissions explicitly rather than hiding them from reviewers. */
export function masterCapacityWarnings(draft: TbmEducationDraft): string[] {
  const counts = [['재해사례',draft.accidentCases.length,4],['상등급',getHighGradeRiskShareItems(draft.risks).length,3],['중점관리',draft.focusPoints.length,4]] as const;
  return counts.filter(([,n,max])=>n>max).map(([label,n,max])=>label+': '+(n-max)+'건 추가 페이지 필요');
}

export function replaceMasterAsset(assets: Readonly<Record<string,string>>, project: MasterProject, id: string, dataUrl: string, locked: boolean): Record<string,string> {
  if (locked) throw new Error('사진 잠금 상태');
  if (![project.headerAssetId,...[...project.accidents,...project.highRisks,...project.focus].map(c=>c.assetId)].includes(id)) throw new Error('Unknown asset');
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) throw new Error('Unsupported image');
  return {...assets,[id]:dataUrl};
}

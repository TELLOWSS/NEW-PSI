/** Shared master-template contract for the web and desktop renderers.
 * Reference: January 2027 multilingual risk education PDF, 10 pages.
 * Coordinates are normalized against the reference page, not printer pixels.
 */
export const MASTER_TEMPLATE = {
  version: 1,
  id: 'monthly-risk-education-434',
  paper: { widthMm: 210, heightMm: 297, dpi: 300 },
  palette: { navy: '#073e70', blue: '#07568d', orange: '#f56c12', yellow: '#ffd05a', card: '#eef6fb' },
  languages: ['ko','ru','mn','my','vi','uz','id','zh','km','th'],
  sections: [
    { id: 'header', columns: 1, y: 0.009, height: 0.134 },
    { id: 'warning', columns: 1, y: 0.150, height: 0.066 },
    { id: 'accidents', columns: 4, y: 0.224, height: 0.236 },
    { id: 'highRisks', columns: 3, y: 0.467, height: 0.252 },
    { id: 'focus', columns: 4, y: 0.727, height: 0.179 },
    { id: 'notice', columns: 1, y: 0.914, height: 0.042 },
    { id: 'footer', columns: 5, y: 0.962, height: 0.033 },
  ],
} as const;
export type MasterLanguage = typeof MASTER_TEMPLATE.languages[number];
export type MasterCard = { id: string; title: string; bullets: string[]; assetId: string; evidenceRef?: string };
export type MasterProject = {
  version: 1; educationMonth: string; assessmentMonth: string; site: string;
  headerAssetId: string; warning: string; notice: string;
  accidents: MasterCard[]; highRisks: MasterCard[]; focus: MasterCard[];
};
export type MasterTranslation = {
  language: MasterLanguage; warning: string; notice: string;
  cards: Record<string, { title: string; bullets: string[] }>;
};
export function validateMasterProject(project: MasterProject): string[] {
  const errors: string[] = [];
  for (const field of ['educationMonth','assessmentMonth'] as const) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(project[field])) errors.push(field);
  }
  if (!project.headerAssetId) errors.push('headerAssetId');
  const ids = new Set<string>();
  for (const [section, max] of [['accidents',4],['highRisks',3],['focus',4]] as const) {
    if (project[section].length > max) errors.push(section + ':capacity');
    for (const card of project[section]) {
      if (!card.id || ids.has(card.id)) errors.push('card:id');
      ids.add(card.id);
      if (!card.title.trim() || !card.bullets.length || card.bullets.some(b=>!b.trim())) errors.push(card.id + ':text');
      if (!card.assetId) errors.push(card.id + ':asset');
      if (section === 'highRisks' && !card.evidenceRef?.trim()) errors.push(card.id + ':evidence');
    }
  }
  return errors;
}
/** Translation can change copy only. Shared asset IDs and source evidence remain intact. */
export function applyMasterTranslation(project: MasterProject, translation: MasterTranslation): MasterProject {
  const translate = (card: MasterCard): MasterCard => {
    const copy = translation.cards[card.id];
    if (!copy || !copy.title.trim() || copy.bullets.length !== card.bullets.length || copy.bullets.some(b=>!b.trim())) {
      throw new Error('Incomplete translation: ' + card.id);
    }
    return { ...card, title: copy.title, bullets: [...copy.bullets] };
  };
  if (!translation.warning.trim() || !translation.notice.trim()) throw new Error('Incomplete translation');
  return { ...project, warning: translation.warning, notice: translation.notice,
    accidents: project.accidents.map(translate), highRisks: project.highRisks.map(translate), focus: project.focus.map(translate) };
}

import { MASTER_TEMPLATE, applyMasterTranslation, type MasterProject, type MasterTranslation, type MasterLanguage } from './psiDesignMaster';
import type { MasterPosterLabels, MasterPosterProps } from '../components/tbm/MasterSafetyPoster';

export type MasterLanguageBundle = { translation: MasterTranslation; labels: MasterPosterLabels; sourceFingerprint: string };
export const masterSourceFingerprint = (project: MasterProject): string => JSON.stringify({...project,site:''});
export const MASTER_NATIVE_LANGUAGE_POLICY: Record<MasterLanguage,string> = {
 ko:'자연스러운 한국어 현장 안전교육 문체. 짧고 명확한 행동 지시.',
 ru:'Современный естественный русский язык для строительных рабочих. Простые понятные указания, без буквальных калек с корейского.',
 mn:'Монгол кирилл бичгээр, барилгын ажилчдад ойлгомжтой, энгийн бөгөөд байгалийн хэллэгээр бич. Аюулгүй ажиллагааны зааврыг тодорхой өг.',
 my:'မြန်မာ အလုပ်သမားများ နားလည်လွယ်သော သဘာဝကျသည့် မြန်မာဘာသာဖြင့် ရေးပါ။ လုပ်ဆောင်ရမည့် ဘေးကင်းရေးအချက်များကို ရှင်းလင်းစွာ ဖော်ပြပါ။',
 vi:'Dùng tiếng Việt tự nhiên, dễ hiểu đối với công nhân xây dựng. Nêu rõ nguy cơ và hành động an toàn cần thực hiện, tránh dịch từng chữ.',
 uz:'O‘zbekiston ishchilari uchun tabiiy o‘zbek tilida, lotin yozuvida, sodda va aniq xavfsizlik ko‘rsatmalarini yozing.',
 id:'Gunakan bahasa Indonesia yang alami dan mudah dipahami pekerja konstruksi. Nyatakan bahaya dan tindakan keselamatan secara jelas, hindari terjemahan harfiah.',
 zh:'使用自然、简明的简体中文，符合建筑工人的现场用语习惯。明确危险、禁止事项和必须采取的安全措施，避免逐字翻译。',
 km:'ប្រើភាសាខ្មែរធម្មជាតិ ងាយយល់សម្រាប់កម្មករសំណង់។ បញ្ជាក់គ្រោះថ្នាក់ និងវិធានការសុវត្ថិភាពឱ្យច្បាស់លាស់។',
 th:'ใช้ภาษาไทยที่เป็นธรรมชาติและเข้าใจง่ายสำหรับคนงานก่อสร้าง ระบุอันตรายและวิธีปฏิบัติงานอย่างปลอดภัยให้ชัดเจน หลีกเลี่ยงการแปลตรงตัว'
};
export function masterNativeTranslationInstructions(language:MasterLanguage){
 return {nativeStyle:MASTER_NATIVE_LANGUAGE_POLICY[language],rules:[
 'Translate for construction workers, not academic readers. Use familiar local construction terminology and direct actionable instructions.',
 'Preserve every hazard, mandatory control, prohibition, condition, numerical value and unit. Never invent or omit facts.',
 'Keep card IDs, bullet counts, sourceFingerprint and JSON schema unchanged. Translate text values only; do not translate identifiers.',
 'Use concise natural phrasing suitable for A4. Do not sacrifice safety meaning to fit space.',
 'Review each translated bullet against its Korean source, then independently check native fluency and clarity. Flag ambiguous technical terms instead of guessing.',
 'Return a translation bundle containing translation, labels and sourceFingerprint. Do not claim native-speaker certification.'
 ]};
}
export function makeMasterLanguageRequest(project: MasterProject, language: MasterLanguage, labels: MasterPosterLabels) {
  return {language,qualityInstructions:masterNativeTranslationInstructions(language),sourceFingerprint:masterSourceFingerprint(project),translation:{language,warning:project.warning,notice:project.notice,cards:Object.fromEntries([...project.accidents,...project.highRisks,...project.focus].map(c=>[c.id,{title:c.title,bullets:c.bullets}]))},labels};
}
export function inspectMasterLanguageScript(bundle:MasterLanguageBundle,language:MasterLanguage):string[]{
 const errors:string[]=[];
 const scripts:Partial<Record<MasterLanguage,RegExp>>={ko:/\p{Script=Hangul}/u,ru:/\p{Script=Cyrillic}/u,mn:/\p{Script=Cyrillic}/u,my:/\p{Script=Myanmar}/u,vi:/\p{Script=Latin}/u,uz:/\p{Script=Latin}/u,id:/\p{Script=Latin}/u,zh:/\p{Script=Han}/u,km:/\p{Script=Khmer}/u,th:/\p{Script=Thai}/u};
 const fields=[['warning',bundle.translation.warning],['notice',bundle.translation.notice],...Object.entries(bundle.translation.cards).flatMap(([id,card])=>[[id+'.title',card.title],...card.bullets.map((b,i)=>[id+'.bullet.'+i,b])]),...Object.entries(bundle.labels).flatMap(([key,value])=>Array.isArray(value)?value.map((v,i)=>[key+'.'+i,v]):[[key,value]])];
 for(const [key,value] of fields){
  if(typeof value!=='string'||!value.trim()){errors.push('번역 누락:'+key);continue;}
  if(language!=='ko'&&/\p{Script=Hangul}/u.test(value))errors.push('한국어 잔존:'+key);
  if(/\p{L}/u.test(value)&&scripts[language]&&!scripts[language]!.test(value)&&!/^(?:[A-Z0-9]+[\s./-]*)+$/.test(value))errors.push('대상 언어 문자 확인 필요:'+key);
  if(/\uFFFD|\u25A1/.test(value))errors.push('깨진 문자:'+key);
 }
 return errors;
}
export function inspectMasterNumericParity(project:MasterProject,bundle:MasterLanguageBundle):string[]{
 const normalize=(s:string)=>s.normalize('NFKC').replace(/[၀-၉០-៩๐-๙]/g,ch=>String(ch.charCodeAt(0)-(ch.charCodeAt(0)>=0x17e0?0x17e0:ch.charCodeAt(0)>=0x1040&&ch.charCodeAt(0)<=0x1049?0x1040:0x0e50)));
 const nums=(s:string)=>Array.from(normalize(s).matchAll(/\d+(?:[.,]\d+)*/g),m=>m[0].replace(/,/g,'.')).sort().join('|');
 const errors:string[]=[];
 const check=(id:string,a:string,b:string)=>{if(nums(a)!==nums(b))errors.push('수치 정합성 재검토:'+id);};
 check('warning',project.warning,bundle.translation.warning);
 check('notice',project.notice,bundle.translation.notice);
 for(const card of [...project.accidents,...project.highRisks,...project.focus]){
 const t=bundle.translation.cards[card.id];if(!t)continue;
 check(card.id+'.title',card.title,t.title);
 card.bullets.forEach((b,i)=>check(card.id+'.bullet.'+i,b,t.bullets[i]||''));
 }
 return errors;
}
export function makeMasterIndependentReviewRequest(project:MasterProject,bundle:MasterLanguageBundle){
 return {task:'Independent bilingual construction safety review. Compare every Korean source field with the candidate translation. Return corrected bundle and field-level findings. Do not certify human native review.',language:bundle.translation.language,policy:masterNativeTranslationInstructions(bundle.translation.language),source:project,candidate:bundle,automaticFindings:[...inspectMasterLanguageScript(bundle,bundle.translation.language),...inspectMasterNumericParity(project,bundle)],reviewCriteria:['native fluency','technical terminology','mandatory and prohibited actions','conditions and sequence','numeric values and units','no omissions or invented facts','concise A4 wording'],requiredResponse:{correctedBundle:'same MasterLanguageBundle schema',findings:[{field:'card ID and field',issue:'specific discrepancy',correction:'corrected wording',severity:'critical or minor'}]}};
}
export function parseMasterLanguageBundle(raw: string, project: MasterProject, language: MasterLanguage): MasterLanguageBundle {
  const b=JSON.parse(raw) as MasterLanguageBundle;
  if (!b || !MASTER_TEMPLATE.languages.includes(language) || b.translation?.language!==language || b.sourceFingerprint!==masterSourceFingerprint(project)) throw new Error('번역 언어 또는 원문 버전 불일치');
  const keys=['badge','title','language','educationMonth','accidents','highRisks','focus','notice','missingAsset','emptySection'] as const;
  if (!b.labels || keys.some(k=>typeof b.labels[k]!=='string'||!b.labels[k].trim()) || !Array.isArray(b.labels.footer) || b.labels.footer.length!==5 || b.labels.footer.some(s=>typeof s!=='string'||!s.trim())) throw new Error('번역 제목 또는 하단 문구 누락');
  applyMasterTranslation(project,b.translation);
  const scriptErrors=inspectMasterLanguageScript(b,language);
  if(scriptErrors.length)throw new Error(scriptErrors.join(' / '));
  return b;
}
export function buildMasterLanguagePoster(project: MasterProject, assets: Readonly<Record<string,string>>, bundle: MasterLanguageBundle, languageCode: string): MasterPosterProps {
  if (bundle.sourceFingerprint!==masterSourceFingerprint(project) || bundle.translation.language!==languageCode.split('-')[0]) throw new Error('번역 갱신 필요');
  return {project:applyMasterTranslation(project,bundle.translation),assets,labels:bundle.labels,languageCode};
}

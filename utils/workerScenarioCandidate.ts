import {workerUiLanguages} from './workerEducationUi';
import {scenarioDimension,type ScenarioDimension} from './safetyScenarioRubric';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function workerCandidateLink(search:string):string|null{
 const ids=new URLSearchParams(search).getAll('candidateId');
 return ids.length===1&&uuid.test(ids[0])?ids[0].toLowerCase():null;
}
// QR route accepts a single opaque locator, never account identifiers or credentials.
export function workerAccessLink(search:string):string|null{
 const q=new URLSearchParams(search),ids=q.getAll('accessId');
 return ids.length===1&&uuid.test(ids[0])&&Array.from(q.keys()).every(k=>k==='accessId')?ids[0].toLowerCase():null;
}
export function workerAccessUrl(origin:string,accessId:string):string|null{
 if(!uuid.test(accessId))return null;
 try{const u=new URL(origin);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.origin!==origin)return null;return u.origin+'/saas/education?accessId='+accessId.toLowerCase();}catch{return null;}
}
export type WorkerCandidate={state:'selection_only';assessmentEnabled:false;releaseId:string;candidateId:string;dimension:ScenarioDimension;languages:string[];selectedLanguage:string|null;checkedAt:string;startsAt:string;endsAt:string};
export function parseWorkerCandidate(d:any,release:string,candidate:string,language:string|null,now=Date.now()):WorkerCandidate|null{
 if(d?.state!=='selection_only'||d.assessmentEnabled!==false||d.releaseId!==release.toLowerCase()||d.candidateId!==candidate.toLowerCase()||!scenarioDimension(d.dimension)||!Array.isArray(d.languages)||d.languages.length<1||d.languages.length>12||!d.languages.every((l:any)=>workerUiLanguages.some(x=>x.code===l))||new Set(d.languages).size!==d.languages.length||!d.languages.includes('ko')||d.selectedLanguage!==language||(language!==null&&!d.languages.includes(language)))return null;
 if(![d.checkedAt,d.startsAt,d.endsAt].every(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))))return null;
 const checked=Date.parse(d.checkedAt),starts=Date.parse(d.startsAt),ends=Date.parse(d.endsAt);
 if(checked>now+5000||checked<=now-60000||checked>=starts||now>=starts||starts>=ends||ends-starts>7*86400000)return null;
 return {state:'selection_only',assessmentEnabled:false,releaseId:d.releaseId,candidateId:d.candidateId,dimension:d.dimension,languages:[...d.languages],selectedLanguage:language,checkedAt:d.checkedAt,startsAt:d.startsAt,endsAt:d.endsAt};
}
export type WorkerLinkCandidate=WorkerCandidate&{accessId:string;workerId:string;expiresAt:string;languageSelectionEnabled?:true};
export function parseWorkerLinkCandidate(d:any,accessId:string,language:string|null,now=Date.now(),previous?:WorkerLinkCandidate|null):WorkerLinkCandidate|null{
 if(!d||d.accessId!==accessId.toLowerCase()||typeof d.releaseId!=='string'||!uuid.test(d.releaseId)||typeof d.candidateId!=='string'||!uuid.test(d.candidateId)||typeof d.workerId!=='string'||!uuid.test(d.workerId)||typeof d.expiresAt!=='string')return null;
 const base=parseWorkerCandidate(d,d.releaseId,d.candidateId,language,now);
 if(!base||!Number.isFinite(Date.parse(d.expiresAt))||Date.parse(d.expiresAt)<=Math.max(now,Date.parse(base.checkedAt))||Date.parse(d.expiresAt)>Date.parse(base.startsAt))return null;
 if(previous&&(previous.accessId!==d.accessId||previous.workerId!==d.workerId||previous.releaseId!==base.releaseId||previous.candidateId!==base.candidateId||previous.expiresAt!==d.expiresAt||previous.dimension!==base.dimension||previous.startsAt!==base.startsAt||previous.endsAt!==base.endsAt||JSON.stringify(previous.languages)!==JSON.stringify(base.languages)))return null;
 if(d.languageSelectionEnabled!==undefined&&d.languageSelectionEnabled!==true)return null;
 return {...base,accessId:d.accessId,workerId:d.workerId,expiresAt:d.expiresAt,...(d.languageSelectionEnabled===true?{languageSelectionEnabled:true as const}:{})};
}
// UI labels only; never translates approved assessment content.
const copy=[
 ['ko','평가 언어 선택','가장 잘 이해하는 언어를 직접 선택하세요.','언어 확인','평가는 아직 시작할 수 없습니다. 선택은 저장되지 않습니다.','선택 확인 완료','언어를 다시 확인하세요.'],
 ['vi','Chọn ngôn ngữ đánh giá','Tự chọn ngôn ngữ bạn hiểu rõ nhất.','Kiểm tra ngôn ngữ','Chưa thể bắt đầu đánh giá. Lựa chọn không được lưu.','Đã xác nhận lựa chọn','Hãy kiểm tra lại ngôn ngữ.'],
 ['zh','选择评估语言','请自行选择最熟悉的语言。','确认语言','评估尚未开放，选择不会保存。','选择已确认','请重新确认语言。'],
 ['th','เลือกภาษาประเมิน','เลือกภาษาที่คุณเข้าใจดีที่สุดด้วยตนเอง','ตรวจสอบภาษา','ยังเริ่มการประเมินไม่ได้ ระบบไม่บันทึกการเลือก','ยืนยันการเลือกแล้ว','โปรดตรวจสอบภาษาอีกครั้ง'],
 ['km','ជ្រើសភាសាវាយតម្លៃ','សូមជ្រើសភាសាដែលអ្នកយល់ច្បាស់បំផុតដោយខ្លួនឯង។','ពិនិត្យភាសា','មិនទាន់អាចចាប់ផ្តើមវាយតម្លៃបានទេ។ ជម្រើសមិនត្រូវបានរក្សាទុកទេ។','បានផ្ទៀងផ្ទាត់ជម្រើស','សូមពិនិត្យភាសាម្តងទៀត។'],
 ['uz','Baholash tilini tanlang','Eng yaxshi tushunadigan tilni o‘zingiz tanlang.','Tilni tekshirish','Baholash hali boshlanmaydi. Tanlov saqlanmaydi.','Tanlov tasdiqlandi','Tilni qayta tekshiring.'],
 ['id','Pilih bahasa penilaian','Pilih sendiri bahasa yang paling Anda pahami.','Periksa bahasa','Penilaian belum dapat dimulai. Pilihan tidak disimpan.','Pilihan dikonfirmasi','Periksa kembali bahasa.'],
 ['mn','Үнэлгээний хэл сонгох','Хамгийн сайн ойлгодог хэлээ өөрөө сонгоно уу.','Хэл шалгах','Үнэлгээ хараахан эхлэхгүй. Сонголт хадгалагдахгүй.','Сонголт баталгаажсан','Хэлээ дахин шалгана уу.'],
 ['ru','Выбор языка оценки','Самостоятельно выберите язык, который понимаете лучше всего.','Проверить язык','Оценка пока недоступна. Выбор не сохраняется.','Выбор подтверждён','Проверьте язык ещё раз.'],
 ['my','အကဲဖြတ်မည့် ဘာသာစကားရွေးရန်','အကောင်းဆုံး နားလည်သော ဘာသာစကားကို ကိုယ်တိုင်ရွေးပါ။','ဘာသာစကား စစ်ဆေးရန်','အကဲဖြတ်မှု မစနိုင်သေးပါ။ ရွေးချယ်မှုကို မသိမ်းပါ။','ရွေးချယ်မှု အတည်ပြုပြီး','ဘာသာစကားကို ပြန်စစ်ပါ။'],
 ['kk','Бағалау тілін таңдау','Ең жақсы түсінетін тілді өзіңіз таңдаңыз.','Тілді тексеру','Бағалау әлі басталмайды. Таңдау сақталмайды.','Таңдау расталды','Тілді қайта тексеріңіз.'],
 ['bn','মূল্যায়নের ভাষা নির্বাচন','আপনি যে ভাষা সবচেয়ে ভালো বোঝেন তা নিজে বেছে নিন।','ভাষা যাচাই','মূল্যায়ন এখনো শুরু করা যাবে না। নির্বাচন সংরক্ষিত হয় না।','নির্বাচন নিশ্চিত হয়েছে','ভাষা আবার যাচাই করুন।'],
] as const;
export function workerCandidateCopy(language:string){const [,title,guide,check,disabled,confirmed,retry]=copy.find(x=>x[0]===language)||copy[0];return {title,guide,check,disabled,confirmed,retry};}

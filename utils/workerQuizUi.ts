// UI copy only; actual quiz questions are server-approved, never machine translated here.
const rows=[
 ['ko','교육이해도 확인','교육자료를 이해한 내용에 따라 직접 선택하세요.','응답','서버 접수 완료','승인 문항 확인 중','승인 문항 없음 또는 재확인 필요','응답 저장 및 제출','평가 다시 확인'],
 ['vi','Kiểm tra hiểu biết','Tự chọn đáp án theo nội dung đã học.','Đã trả lời','Máy chủ đã nhận','Đang kiểm tra','Chưa có câu hỏi được duyệt hoặc cần kiểm tra lại','Lưu và gửi','Kiểm tra lại'],
 ['zh','培训理解检查','请根据培训内容自行选择答案。','已作答','服务器已接收','正在确认','暂无已批准题目或需要重新确认','保存并提交','重新检查'],
 ['th','ตรวจสอบความเข้าใจ','เลือกคำตอบด้วยตนเองตามเนื้อหาการอบรม','ตอบแล้ว','เซิร์ฟเวอร์ได้รับแล้ว','กำลังตรวจสอบ','ยังไม่มีคำถามที่อนุมัติหรือควรตรวจสอบอีกครั้ง','บันทึกและส่ง','ตรวจสอบอีกครั้ง'],
 ['km','ពិនិត្យការយល់ដឹង','សូមជ្រើសចម្លើយដោយខ្លួនឯងតាមមេរៀន។','បានឆ្លើយ','ម៉ាស៊ីនមេទទួលបានហើយ','កំពុងពិនិត្យ','មិនមានសំណួរអនុម័ត ឬត្រូវពិនិត្យឡើងវិញ','រក្សាទុក និងបញ្ជូន','ពិនិត្យម្តងទៀត'],
 ['uz','Tushunishni tekshirish','O‘quv mazmuniga asoslanib javobni o‘zingiz tanlang.','Javob berildi','Server qabul qildi','Tekshirilmoqda','Tasdiqlangan savol yo‘q yoki qayta tekshiring','Saqlash va yuborish','Qayta tekshirish'],
 ['id','Pemeriksaan pemahaman','Pilih sendiri jawaban berdasarkan materi pelatihan.','Terjawab','Diterima server','Memeriksa','Belum ada soal disetujui atau perlu diperiksa ulang','Simpan dan kirim','Periksa ulang'],
 ['mn','Ойлголтыг шалгах','Сургалтын агуулгад үндэслэн өөрөө хариултаа сонгоно уу.','Хариулсан','Сервер хүлээн авсан','Шалгаж байна','Баталсан асуулт байхгүй эсвэл дахин шалгана уу','Хадгалах ба илгээх','Дахин шалгах'],
 ['ru','Проверка понимания','Выберите ответ самостоятельно по материалам обучения.','Отвечено','Сервер принял','Проверка','Нет утверждённых вопросов или требуется повторная проверка','Сохранить и отправить','Проверить снова'],
 ['my','နားလည်မှု စစ်ဆေးခြင်း','သင်တန်းအကြောင်းအရာအတိုင်း မိမိဘာသာ အဖြေရွေးပါ။','ဖြေပြီး','ဆာဗာက လက်ခံပြီး','စစ်ဆေးနေသည်','အတည်ပြုမေးခွန်းမရှိ သို့မဟုတ် ပြန်စစ်ရန်လိုသည်','သိမ်းပြီး ပို့ရန်','ပြန်စစ်ရန်'],
 ['kk','Түсінуді тексеру','Оқу материалы бойынша жауапты өзіңіз таңдаңыз.','Жауап берілді','Сервер қабылдады','Тексерілуде','Бекітілген сұрақ жоқ немесе қайта тексеріңіз','Сақтау және жіберу','Қайта тексеру'],
 ['bn','বোঝাপড়া যাচাই','প্রশিক্ষণের বিষয় অনুযায়ী নিজে উত্তর বেছে নিন।','উত্তর দেওয়া হয়েছে','সার্ভার গ্রহণ করেছে','যাচাই হচ্ছে','অনুমোদিত প্রশ্ন নেই অথবা আবার যাচাই প্রয়োজন','সংরক্ষণ ও জমা','আবার যাচাই'],
] as const;
export const quizLanguages=rows.map(r=>r[0]);
export function workerQuizUi(code:string){const [,title,guide,progress,received,checking,unavailable,submit,reload]=rows.find(r=>r[0]===code)||rows[0];return {title,guide,progress,received,checking,unavailable,submit,reload};}
export type QuizQuestion={prompt:string;choices:string[]};
export type QuizOpen={state:'open';quizId:string;language:string;localizationId:string|null;sourceHash:string;questions:QuizQuestion[]};
export type QuizPayload={quizId:string;language:string;localizationId:string|null;requestId:string;answers:number[]};
export type QuizReceipt={state:'received';quizId:string;requestId:string;language:string;localizationId:string|null;receivedAt:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,hash=/^[0-9a-f]{64}$/;
const id=(v:any)=>typeof v==='string'&&uuid.test(v);
const lang=(v:any)=>quizLanguages.some(x=>x===v);
const version=(x:any)=>x&&id(x.quizId)&&lang(x.language)&&(x.language==='ko'?x.localizationId===null:id(x.localizationId));
const only=(x:any,keys:string[])=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
export function validQuizPayload(p:any):p is QuizPayload{return !!(only(p,['quizId','language','localizationId','requestId','answers'])&&version(p)&&id(p.requestId)&&Array.isArray(p.answers)&&p.answers.length>=1&&p.answers.length<=20&&p.answers.every((a:any)=>Number.isInteger(a)&&a>=0&&a<=3));}
export function exactQuizReceipt(r:any,p?:QuizPayload):r is QuizReceipt{return !!(only(r,['state','quizId','requestId','language','localizationId','receivedAt'])&&r.state==='received'&&version(r)&&id(r.requestId)&&typeof r.receivedAt==='string'&&Number.isFinite(Date.parse(r.receivedAt))&&(!p||(r.quizId===p.quizId&&r.requestId===p.requestId&&r.language===p.language&&r.localizationId===p.localizationId)));}
export function quizVersionKey(d:any):string{
 if(!only(d,['state','quizId','language','localizationId','sourceHash','questions'])||d.state!=='open'||!version(d)||typeof d.sourceHash!=='string'||!hash.test(d.sourceHash)||!Array.isArray(d.questions)||d.questions.length<1||d.questions.length>20)return '';
 if(!d.questions.every((q:any)=>only(q,['prompt','choices'])&&typeof q.prompt==='string'&&q.prompt.trim().length>=5&&q.prompt.length<=500&&Array.isArray(q.choices)&&q.choices.length>=2&&q.choices.length<=4&&q.choices.every((x:any)=>typeof x==='string'&&x.trim().length>0&&x.length<=300)))return '';
 return JSON.stringify([d.quizId,d.language,d.localizationId,d.sourceHash,d.questions]);
}

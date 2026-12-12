// Draft UI chrome only; no translated assessment content. Native review required.
import {workerLanguageCopy} from './workerLanguageCopy';
const rows=[
 ['ko','위험 인식 응답','문항','응답하지 않겠습니다','이전','다음','응답','자료를 다시 확인하세요','승인된 평가자료 확인','응답 암호화 저장 (미접수)','기기에 저장만 합니다. 서버 접수가 아닙니다.','작성 중 내용은 화면을 닫으면 사라질 수 있습니다.'],
 ['vi','Trả lời nhận diện rủi ro','Câu hỏi','Tôi không trả lời','Trước','Tiếp','Đã trả lời','Kiểm tra lại tài liệu','Kiểm tra tài liệu đã duyệt','Lưu mã hóa câu trả lời (chưa gửi)','Chỉ lưu trên thiết bị, chưa được máy chủ tiếp nhận.','Nội dung đang viết có thể mất khi đóng màn hình.'],
 ['zh','风险识别作答','题目','我选择不回答','上一题','下一题','已回答','请重新确认资料','查看已批准的评估资料','加密保存回答（未接收）','仅保存到设备，尚未由服务器接收。','关闭页面可能丢失正在填写的内容。'],
 ['th','ตอบคำถามการรับรู้ความเสี่ยง','ข้อ','ขอไม่ตอบ','ก่อนหน้า','ถัดไป','ตอบแล้ว','ตรวจสอบข้อมูลอีกครั้ง','ตรวจสอบเอกสารที่อนุมัติ','บันทึกคำตอบแบบเข้ารหัส (ยังไม่ส่ง)','บันทึกในอุปกรณ์เท่านั้น ยังไม่ส่งถึงเซิร์ฟเวอร์','ข้อมูลที่กำลังกรอกอาจหายเมื่อปิดหน้าจอ'],
 ['km','ឆ្លើយសំណួរអំពីហានិភ័យ','សំណួរ','ខ្ញុំសុំមិនឆ្លើយ','មុន','បន្ទាប់','បានឆ្លើយ','សូមពិនិត្យឯកសារម្តងទៀត','ពិនិត្យឯកសារដែលបានអនុម័ត','រក្សាទុកចម្លើយដោយអ៊ិនគ្រីប (មិនទាន់ផ្ញើ)','រក្សាទុកក្នុងឧបករណ៍ប៉ុណ្ណោះ មិនទាន់ទទួលដោយម៉ាស៊ីនមេ។','ចម្លើយកំពុងសរសេរអាចបាត់ពេលបិទអេក្រង់។'],
 ['uz','Xavfni aniqlash javobi','Savol','Javob bermayman','Oldingi','Keyingi','Javob berildi','Materialni qayta tekshiring','Tasdiqlangan materialni tekshirish','Javobni shifrlab saqlash (yuborilmagan)','Faqat qurilmada saqlanadi, server qabul qilmagan.','Ekran yopilsa, yozilayotgan javob yo‘qolishi mumkin.'],
 ['id','Jawaban identifikasi risiko','Pertanyaan','Saya memilih tidak menjawab','Sebelumnya','Berikutnya','Terjawab','Periksa kembali materi','Periksa materi yang disetujui','Simpan jawaban terenkripsi (belum dikirim)','Hanya tersimpan di perangkat, belum diterima server.','Jawaban yang sedang ditulis dapat hilang saat layar ditutup.'],
 ['mn','Эрсдэлийг таних хариулт','Асуулт','Хариулахгүй','Өмнөх','Дараах','Хариулсан','Материалыг дахин шалгана уу','Батлагдсан материалыг шалгах','Хариултыг шифрлэн хадгалах (илгээгээгүй)','Зөвхөн төхөөрөмжид хадгалсан, сервер хүлээж аваагүй.','Дэлгэц хаахад бичиж буй хариулт алдагдаж болно.'],
 ['ru','Ответы о распознавании рисков','Вопрос','Не буду отвечать','Назад','Далее','Отвечено','Проверьте материал снова','Проверить утверждённый материал','Сохранить зашифрованный ответ (не отправлено)','Сохранено только на устройстве, сервер не подтвердил приём.','При закрытии экрана незавершённый ответ может исчезнуть.'],
 ['my','အန္တရာယ်သိရှိမှု ဖြေဆိုချက်','မေးခွန်း','မဖြေဆိုလိုပါ','နောက်သို့','ရှေ့သို့','ဖြေပြီး','အချက်အလက် ပြန်စစ်ပါ','အတည်ပြုထားသော စာရွက်စာတမ်း စစ်ရန်','အဖြေကို စာဝှက်သိမ်းရန် (မပို့ရသေး)','စက်တွင်သာ သိမ်းထားပြီး ဆာဗာမှ မရရှိသေးပါ။','မျက်နှာပြင်ပိတ်လျှင် ရေးနေသောအဖြေ ပျောက်နိုင်ပါသည်။'],
 ['kk','Тәуекелді тану жауабы','Сұрақ','Жауап бермеймін','Алдыңғы','Келесі','Жауап берілді','Материалды қайта тексеріңіз','Бекітілген материалды тексеру','Жауапты шифрлап сақтау (жіберілмеген)','Тек құрылғыда сақталды, сервер қабылдаған жоқ.','Экран жабылса, жазылып жатқан жауап жоғалуы мүмкін.'],
 ['bn','ঝুঁকি শনাক্তকরণের উত্তর','প্রশ্ন','আমি উত্তর দেব না','আগের','পরের','উত্তর দেওয়া হয়েছে','উপকরণ আবার যাচাই করুন','অনুমোদিত উপকরণ যাচাই','উত্তর এনক্রিপ্ট করে সংরক্ষণ (পাঠানো হয়নি)','শুধু ডিভাইসে সংরক্ষিত, সার্ভার গ্রহণ করেনি।','স্ক্রিন বন্ধ করলে লিখতে থাকা উত্তর হারিয়ে যেতে পারে।'],
] as const;
export function workerAssessmentCopy(language:string){
 const row=rows.find(r=>r[0]===language);if(!row)return null;
 const [,heading,progress,decline,previous,next,answered,unavailable,load,save,localOnly,draftWarning]=row;
 const {pass,confirm,pending,receipt,retry,refresh,success,uncertain,warning,checking,error}=workerLanguageCopy(language);
 return {heading,progress,decline,previous,next,answered,unavailable,load,save,localOnly,draftWarning,pass,confirm,pending,receipt,retry,refresh,success,uncertain,warning,checking,error};
}

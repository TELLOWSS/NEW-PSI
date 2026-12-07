export interface SafetyNoticeTranslation {
  title: string;
  body: string;
}

export const SAFETY_NOTICE_BUILT_IN_TRANSLATIONS: Record<string, Record<string, SafetyNoticeTranslation>> = {
  // 시드 1: 고소작업대·비계 추락 예방
  'notice-seed-fall-01': {
    en: {
      title: 'Wear double-hook safety harness on scaffolds & restrict area below',
      body: 'Check double-hook attachment before working above 2m, and maintain barricades and a signaler below to prevent falling-object hazards.',
    },
    vi: {
      title: 'Đeo dây an toàn móc đôi khi làm việc trên cao & phong tỏa phía dưới',
      body: 'Kiểm tra móc đôi dây an toàn trước khi làm việc trên 2m, đặt rào chắn và người cảnh giới phía dưới để phòng vật rơi.',
    },
    zh: {
      title: '高空及脚手架作业双钩系挂安全带并严禁下方通行',
      body: '2米以上高空作业必须检查安全带双钩系挂，并在下方坠落危险区域设置隔离带与安全警戒人员。',
    },
    th: {
      title: 'สวมเข็มขัดนิรภัยแบบ 2 ตะขอเมื่อทำงานบนที่สูงและกั้นเขตด้านล่าง',
      body: 'ตรวจสอบการคล้อง 2 ตะขอก่อนทำงานสูงเกิน 2 เมตร และกั้นเขตห้ามเข้าด้านล่างเพื่อป้องกันวัสดุตกหล่น',
    },
    id: {
      title: 'Gunakan sabuk pengaman kait ganda di perancah & jaga area bawah',
      body: 'Periksa pengait ganda sebelum bekerja di ketinggian di atas 2m, pasang pembatas area bawah dan petugas pengawas.',
    },
    km: {
      title: 'ពាក់ខ្សែក្រវាត់សុវត្ថិភាពទំពក់ពីរ និងហាមចូលតំបន់ខាងក្រោម',
      body: 'ត្រូវពិនិត្យការភ្ជាប់ទំពក់ពីរមុនពេលធ្វើការនៅកម្ពស់លើសពី 2ម៉ែត្រ ហើយដាក់របាំងហាមឃាត់នៅខាងក្រោម។',
    },
    my: {
      title: 'ငြမ်းနှင့်အမြင့်လုပ်ငန်းတွင် ချိတ်နှစ်ခုပါ ခါးပတ်ဝတ်ပြီး အောက်ဘက်ပိတ်ထားပါ',
      body: '၂ မီတာအထက် အလုပ်မစမီ ချိတ်နှစ်ခု ချိတ်ဆက်မှုကို စစ်ဆေးပြီး အောက်ဘက်တွင် အကာအရံနှင့် စောင့်ကြည့်သူထားပါ။',
    },
    uz: {
      title: 'Balandlikda qoʻsh ilgakli xavfsizlik kamarini taqing va pastki hududni yoping',
      body: '2m dan baland ish boshlashdan oldin qoʻsh ilgakni tekshiring va pastki hududni nazorat tasmalari bilan toʻsib qoʻying.',
    },
    ru: {
      title: 'Двойная страховка при работе на лесах и ограждение нижней зоны',
      body: 'Перед работой выше 2 м проверьте оба карабина страховочной привязи и установите ограждение опасной зоны внизу.',
    },
    ne: {
      title: 'उचाइ र स्काफोल्डमा डबल-हुक सेफ्टी बेल्ट लगाउनुहोस् र तलको क्षेत्र रोक्नुहोस्',
      body: '२ मिटरभन्दा माथि काम गर्नुअघि डबल-हुक जडान जाँच गर्नुहोस् र तल झर्ने वस्तुबाट बच्न घेरा र संकेतकर्ता राख्नुहोस्।',
    },
    mn: {
      title: 'Өндөрт ажиллахдаа хоёр дэгээтэй бүс зүүж, доод бүсийг хаах',
      body: '2м-ээс дээш өндөрт ажиллахын өмнө хамгаалах бүсний хоёр дэгээг шалгаж, доор нь хаалт хамгаалалт тавина уу.',
    },
  },
  // 시드 2: 강풍 대비 양중 및 자재 결속
  'notice-seed-wind-02': {
    en: {
      title: 'Check tower crane lifting & tie down materials ahead of strong afternoon wind',
      body: 'Pause lifting immediately if wind gusts exceed 10 m/s, and reinforce tie-downs on outdoor formwork and temporary materials.',
    },
    vi: {
      title: 'Kiểm tra cẩu tháp & chằng buộc vật tư đề phòng gió mạnh buổi chiều',
      body: 'Dừng cẩu ngay khi gió giật vượt 10 m/s và gia cố dây chằng buộc ván khuôn, vật tư ngoài trời.',
    },
    zh: {
      title: '应对午后大风加强塔吊吊装与户外材料捆绑检查',
      body: '瞬时风速超过10m/s时请立即暂停吊装，并加固室外模板及临时材料的防风捆绑。',
    },
    th: {
      title: 'ตรวจทาวเวอร์เครนและมัดยึดวัสดุรับมือลมแรงช่วงบ่าย',
      body: 'หยุดการยกทันทีเมื่อความเร็วลมเกิน 10 เมตร/วินาที และตรวจเพิ่มความแน่นหนาในการมัดวัสดุกลางแจ้ง',
    },
    id: {
      title: 'Periksa crane menara & pengikatan material antisipasi angin kencang sore',
      body: 'Hentikan pengangkatan segera jika embusan angin melebihi 10 m/s dan perkuat ikatan bekisting di area terbuka.',
    },
    km: {
      title: 'ត្រួតពិនិត្យដងស្ទូច និងចងសម្ភារៈការពារខ្យល់បក់ខ្លាំងពេលរសៀល',
      body: 'ផ្អាកការលើកដាក់ភ្លាមនៅពេលខ្យល់បក់លើស 10 ម៉ែត្រ/វិនាទី និងពិនិត្យការចងសម្ភារៈខាងក្រៅឱ្យរឹងមាំ។',
    },
    my: {
      title: 'မွန်းလွဲပိုင်း လေပြင်းအန္တရာယ်ကြောင့် ကရိန်းနှင့် ပစ္စည်းချည်နှောင်မှု စစ်ဆေးပါ',
      body: 'လေတိုက်နှုန်း 10 m/s ကျော်ပါက မတင်ခြင်းကို ချက်ချင်းရပ်ပြီး ပြင်ပပစ္စည်းများကို ခိုင်မာစွာ ချည်နှောင်ပါ။',
    },
    uz: {
      title: 'Kuchli shamolga tayyorgarlik: kran yuklash va materiallarni mahkamlashni tekshiring',
      body: 'Shamol tezligi 10 m/s dan oshsa yuk koʻtarishni darhol toʻxtating va tashqi materiallarni qayta mahkamlang.',
    },
    ru: {
      title: 'Проверка башенного крана и крепления материалов перед сильным ветром',
      body: 'При порывах ветра свыше 10 м/с немедленно приостановите подъём и усильте крепление опалубки и грузов.',
    },
    ne: {
      title: 'दिउँसोको हावाहुरीका लागि टावर क्रेन र सामग्री बाँध्ने काम जाँच गर्नुहोस्',
      body: 'हावाको गति १० m/s नाघेमा तुरुन्तै लिफ्टिङ रोक्नुहोस् र बाहिरी सामग्री बलियो गरी बाँध्नुहोस्।',
    },
    mn: {
      title: 'Үдээс хойш хүчтэй салхинд бэлтгэж кран болон материалын бэхэлгээг шалгана уу',
      body: 'Салхины хурд 10 м/с-ээс хэтэрвэл өргөлтийг шууд зогсоож, гаднах материалын бэхэлгээг чангална уу.',
    },
  },
  // 템플릿 1: 강풍 양중주의
  high_wind: {
    en: {
      title: 'STOP LIFTING immediately when wind gusts exceed 10 m/s',
      body: 'Monitor crane and aerial-lift wind speeds during strong gusts, halt overhead lifting immediately, and evacuate to safe ground level.',
    },
    vi: {
      title: 'DỪNG CẨU NGAY khi gió giật vượt 10 m/s',
      body: 'Kiểm tra liên tục công việc trên cần cẩu tháp và xe nâng người; khi có gió mạnh phải dừng việc ngay và di chuyển xuống mặt đất an toàn.',
    },
    zh: {
      title: '瞬时风速超过10m/s时立即停止吊装及外部作业',
      body: '随时监测塔吊与高空作业平台上部作业条件，出现强阵风时立即停工并撤离至地面安全区。',
    },
    th: {
      title: 'หยุดยกของทันทีเมื่อลมกระโชกเกิน 10 เมตร/วินาที',
      body: 'ตรวจเช็กงานบนทาวเวอร์เครนและกระเช้าลอยฟ้าอย่างต่อเนื่อง หากพบลมแรงให้หยุดงานและอพยพลงพื้นล่างทันที',
    },
    id: {
      title: 'HENTIKAN PENGANGKATAN SEGERA saat embusan angin di atas 10 m/s',
      body: 'Pantau terus pekerjaan crane dan lift udara saat peringatan angin kencang; hentikan kerja dan turun ke area aman jika angin bertiup kencang.',
    },
    km: {
      title: 'ផ្អាកការស្ទូចភ្លាមៗ នៅពេលល្បឿនខ្យល់លើស 10 ម៉ែត្រ/វិនាទី',
      body: 'ត្រូវត្រួតពិនិត្យការងារលើដងស្ទូច និងកន្ត្រកលើកជាប្រចាំ ហើយចុះមកដីមានសុវត្ថិភាពភ្លាមពេលមានខ្យល់កន្ត្រាក់។',
    },
    my: {
      title: 'လေပြင်းတိုက်နှုန်း 10 m/s ကျော်လျှင် ဝန်ချီလုပ်ငန်း ချက်ချင်းရပ်ပါ',
      body: 'တာဝါကရိန်းနှင့် အမြင့်တင်စက် အပေါ်ပိုင်းအလုပ်များကို စစ်ဆေးပြီး လေပြင်းတိုက်ပါက အလုပ်ရပ်၍ မြေပြင်သို့ ဆင်းပါ။',
    },
    uz: {
      title: 'Shamol tezligi 10 m/s dan oshganda yuk koʻtarishni DARHOL TOʻXTATING',
      body: 'Kran va balandlik platformalaridagi ishlarni muntazam tekshiring; kuchli shamolda ishni toʻxtatib yerga tushing.',
    },
    ru: {
      title: 'НЕМЕДЛЕННО ОСТАНОВИТЕ ПОДЪЁМ при порывах ветра свыше 10 м/с',
      body: 'Контролируйте работу башенного крана и автовышек; при шквалистом ветре остановите работы и спуститесь в безопасную зону.',
    },
    ne: {
      title: 'हावाको वेग १० m/s नाघेमा लिफ्टिङ काम तुरुन्तै रोक्नुहोस्',
      body: 'टावर क्रेन र उचाइका काम लगातार जाँच गर्नुहोस्; तीव्र हावा चलेमा तुरुन्त काम रोकेर जमिनको सुरक्षित स्थानमा झर्नुहोस्।',
    },
    mn: {
      title: 'Салхины хурд 10 м/с-ээс хэтэрвэл өргөх ажлыг ШУУД ЗОГСОО',
      body: 'Цамхагт кран болон өргөгч тавцангийн ажлыг байнга шалгаж, хүчтэй салхи гарвал ажлаа зогсоон газарт бууна уу.',
    },
  },
  // 템플릿 2: 고소작업 추락예방
  fall_prevention: {
    en: {
      title: 'Enforce 2-hook harness tie-off on scaffolds & barricade area below',
      body: 'Verify double-hook safety harness connection when working at 2m or above, and keep a 2-person watch and barricade in drop-hazard zones below.',
    },
    vi: {
      title: 'Siết chặt móc đôi dây an toàn trên giàn giáo & rào chắn khu vực dưới',
      body: 'Khi làm việc từ 2m trở lên bắt buộc kiểm tra móc đôi dây an toàn và duy trì 2 người một nhóm kiểm soát khu vực vật rơi phía dưới.',
    },
    zh: {
      title: '严格执行脚手架安全带双钩系挂及下方禁入管控',
      body: '2米及以上高处作业必须确认双钩挂牢，并在下方坠落危险区实行两人一组警戒管控。',
    },
    th: {
      title: 'เข้มงวดการคล้องสายรัด 2 ตะขอบนนั่งร้านและกั้นเขตด้านล่าง',
      body: 'งานสูง 2 เมตรขึ้นไปต้องคล้อง 2 ตะขอทุกครั้ง และจัดชุด 2 คนควบคุมพื้นที่เสี่ยงวัสดุตกหล่นด้านล่าง',
    },
    id: {
      title: 'Wajib kait ganda sabuk pengaman di perancah & jaga zona bawah',
      body: 'Pastikan kait ganda terpasang saat bekerja 2m ke atas, serta lakukan pengawasan berpasangan di zona rawan benda jatuh.',
    },
    km: {
      title: 'ភ្ជាប់ទំពក់ពីរលើខ្សែក្រវាត់សុវត្ថិភាព និងរាំងខ្ទប់តំបន់ខាងក្រោម',
      body: 'ពេលធ្វើការកម្ពស់ 2ម៉ែត្រឡើង ត្រូវប្រាកដថាភ្ជាប់ទំពក់ពីរ ហើយរក្សាការហាមចូលតំបន់គ្រោះថ្នាក់ខាងក្រោមជាក្រុម 2 នាក់។',
    },
    my: {
      title: 'ငြမ်းပေါ်တွင် ခါးပတ်ချိတ်နှစ်ခု တပ်ဆင်ပြီး အောက်ဘက်ဝင်ခွင့်ပိတ်ထားပါ',
      body: '၂ မီတာနှင့်အထက် အလုပ်လုပ်တိုင်း ချိတ်နှစ်ခု သေချာချိတ်ပြီး အောက်ဘက်အန္တရာယ်ဇုန်ကို ၂ ဦးတစ်ဖွဲ့ဖြင့် စောင့်ကြပ်ပါ။',
    },
    uz: {
      title: 'Havoza ishlarida qoʻsh ilgakli kamarni taqing va pastki kirishni yoping',
      body: '2m dan balandda albatta qoʻsh ilgakni mahkamlang va pastdagi xavfli hududda juftlikda nazoratni saqlang.',
    },
    ru: {
      title: 'Двойной зацеп страховки на лесах и контроль прохода внизу',
      body: 'На высоте от 2 м обязательно крепите оба карабина и поддерживайте контроль опасной зоны внизу силами двух человек.',
    },
    ne: {
      title: 'स्काफोल्डमा डबल-हुक बेल्ट अनिवार्य लगाउनुहोस् र तलको प्रवेश रोक्नुहोस्',
      body: '२ मिटर वा माथि काम गर्दा डबल-हुक जडान सुनिश्चित गर्नुहोस् र तल झर्ने जोखिम क्षेत्रमा २ जनाको टोलीले निगरानी राख्नुहोस्।',
    },
    mn: {
      title: 'Шат тавцан дээр хоёр дэгээтэй бүс бэхэлж, доод нэвтрэлтийг хязгаарла',
      body: '2м ба түүнээс дээш өндөрт хоёр дэгээг заавал бэхэлж, доор нь унах аюултай бүсэд 2 хүний хяналт тавина уу.',
    },
  },
  // 템플릿 3: 혹서·혹한기 보건
  weather_care: {
    en: {
      title: 'Take hydration/rest breaks in extreme weather & watch your buddy',
      body: 'If you feel dizzy or short of breath, stop work immediately, notify your team leader or health officer, and rest in a shaded/warm shelter.',
    },
    vi: {
      title: 'Nghỉ ngơi, bổ sung nước khi thời tiết khắc nghiệt & quan sát theo cặp',
      body: 'Khi thấy chóng mặt hoặc khó thở hãy ngừng làm ngay, báo cho tổ trưởng/cán bộ y tế và vào khu vực nghỉ mát hoặc sưởi ấm.',
    },
    zh: {
      title: '极端天气注意防暑防寒休息补水并实行两人互保',
      body: '如出现头晕、呼吸困难等不适症状请立即停工，通知班组长和卫生管理员并前往阴凉/暖房休息。',
    },
    th: {
      title: 'พักดื่มน้ำเมื่ออากาศแปรปรวนและจับคู่ดูแลกัน 2 ต่อ 1',
      body: 'หากมีอาการวิงเวียนหรือหายใจติดขัดให้หยุดทำงานทันที แจ้งหัวหน้าทีมและเข้าพักในจุดพักที่ร่มหรืออบอุ่น',
    },
    id: {
      title: 'Istirahat & minum teratur saat cuaca ekstrem serta saling awasi berpasangan',
      body: 'Jika merasa pusing atau sesak napas segera hentikan pekerjaan, lapor ke ketua tim, dan beristirahat di ruang sejuk atau hangat.',
    },
    km: {
      title: 'សម្រាកផឹកទឹកពេលអាកាសធាតុប្រែប្រួល និងតាមដានគ្នាជាគូ 2 នាក់',
      body: 'ប្រសិនបើវិលមុខ ឬពិបាកដកដង្ហើម សូមឈប់ធ្វើការភ្លាម ជូនដំណឹងដល់ប្រធានក្រុម ហើយទៅសម្រាកនៅកន្លែងសមស្រប។',
    },
    my: {
      title: 'ရာသီဥတုပြင်းထန်ချိန်တွင် နားနေရေသောက်ပြီး ၂ ဦးတစ်တွဲ အပြန်အလှန်စောင့်ကြည့်ပါ',
      body: 'မူးဝေခြင်း သို့မဟုတ် အသက်ရှူကျပ်ခြင်း ခံစားရပါက အလုပ်ချက်ချင်းရပ်၍ အဖွဲ့ခေါင်းဆောင်ထံ အကြောင်းကြားပြီး နားနေခန်းသို့ သွားပါ။',
    },
    uz: {
      title: 'Noqulay ob-havoda suv ichib dam oling va juftlikda bir-biringizni kuzating',
      body: 'Bosh aylanishi yoki nafas qisishi sezilsa ishni darhol toʻxtating, brigadirga xabar bering va dam olish xonasiga oʻting.',
    },
    ru: {
      title: 'Перерывы и питьевой режим при резкой погоде, взаимный контроль в парах',
      body: 'При головокружении или одышке немедленно прекратите работу, сообщите бригадиру и перейдите в комнату отдыха.',
    },
    ne: {
      title: 'मौसम परिवर्तनमा आराम र पानी पिउनुहोस् तथा २ जनाको जोडीमा हेरचाह गर्नुहोस्',
      body: 'चक्कर लाग्ने वा सास फेर्न गाह्रो भएमा तुरुन्तै काम रोकी टोली नेतालाई खबर गर्नुहोस् र आराम कक्षमा जानुहोस्।',
    },
    mn: {
      title: 'Цаг агаарын эрс үед амарч ус уух ба хосоороо харилцан хяна',
      body: 'Толгой эргэх, амьсгал давчдах шинж илэрвэл ажлаа шууд зогсоож, багийн ахлагчид мэдэгдээд амралтын өрөөнд очно уу.',
    },
  },
  // 템플릿 4: 화기·용접 감시
  fire_watch: {
    en: {
      title: 'Check hot-work permit & keep 30-min fire watch after welding',
      body: 'Clear combustibles around welding/cutting, place spark blankets and at least 2 fire extinguishers nearby before starting hot work.',
    },
    vi: {
      title: 'Kiểm tra giấy phép hàn cắt & trực giám sát tàn lửa 30 phút sau khi xong',
      body: 'Dọn sạch vật dễ cháy xung quanh vị trí hàn cắt, trải bạt chống tia lửa và đặt sẵn ít nhất 2 bình chữa cháy gần nơi làm việc.',
    },
    zh: {
      title: '确认动火作业许可并在焊接结束后监护余火30分钟',
      body: '作业前清除周边可燃物、铺设防火花飞溅毯，并在近处配备至少2台灭火器后再开始动火。',
    },
    th: {
      title: 'ตรวจใบอนุญาตงานประกายไฟและเฝ้าระวัง 30 นาทีหลังเชื่อมเสร็จ',
      body: 'เคลื่อนย้ายวัตถุไวไฟรอบจุดเชื่อม ปูผ้ากันสะเก็ดไฟ และเตรียมถังดับเพลิงอย่างน้อย 2 ถังไว้ใกล้ตัวก่อนเริ่มงาน',
    },
    id: {
      title: 'Cek izin kerja panas & jaga pengawasan api 30 menit usai pengelasan',
      body: 'Singkirkan bahan mudah terbakar di sekitar lokasi las, pasang selimut tahan percikan api, dan siapkan minimal 2 APAR terdekat.',
    },
    km: {
      title: 'ពិនិត្យលិខិតអនុញ្ញាតការងារភ្លើង និងតាមដានរងើកភ្លើង 30 នាទីក្រោយផ្សារដែក',
      body: 'យកវត្ថុងាយឆេះចេញ ដាក់កម្រាលការពារផ្កាភ្លើង និងត្រៀមបំពង់ពន្លត់អគ្គិភ័យយ៉ាងតិច 2 គ្រឿងមុនចាប់ផ្តើមការងារ។',
    },
    my: {
      title: 'မီးပွားအလုပ်ခွင့်ပြုမိန့်စစ်ပြီး ဂဟေဆော်ပြီးနောက် မိနစ် ၃၀ မီးစောင့်ကြည့်ပါ',
      body: 'မီးလောင်လွယ်ပစ္စည်းများ ဖယ်ရှားပြီး မီးပွားကာအခင်းနှင့် မီးသတ်ဆေးဘူး အနည်းဆုံး ၂ ဘူး အနီးတွင်ထားပြီးမှ စတင်ပါ။',
    },
    uz: {
      title: 'Olovli ish ruxsatini tekshiring va payvandlashdan keyin 30 daqiqa nazorat qiling',
      body: 'Payvandlash atrofidan yonuvchan materiallarni oling, uchqun toʻsuvchi yopqich va kamida 2 ta oʻt oʻchirgich qoʻying.',
    },
    ru: {
      title: 'Проверьте наряд-допуск и следите 30 минут после сварки за очагами тления',
      body: 'Уберите горючие материалы, постелите искрозащитное полотно и разместите рядом не менее 2 огнетушителей.',
    },
    ne: {
      title: 'हट-वर्क अनुमति जाँच गर्नुहोस् र वेल्डिङपछि ३० मिनेट आगो निगरानी राख्नुहोस्',
      body: 'वरिपरिका ज्वलनशील सामग्री हटाउनुहोस्, स्पार्क-रोकथाम कभर राख्नुहोस् र नजिक कम्तीमा २ वटा अग्निशामक राख्नुहोस्।',
    },
    mn: {
      title: 'Галын ажлын зөвшөөрөл шалгаж, гагнуурын дараа 30 минут цог хяна',
      body: 'Ойролцоох шатамхай материалыг зайлуулж, оч хамгаалах бүтээлэг болон дор хаяж 2 гал унтраагуур ойр байрлуулна уу.',
    },
  },
};

export interface LocalizedNoticeContent {
  title: string;
  body: string;
  isTranslated: boolean;
  source: 'korean' | 'custom_translation' | 'built_in' | 'untranslated_fallback';
}

export const resolveNoticeLocalizedContent = (
  notice: {
    id: string;
    title: string;
    body: string;
    templateId?: string;
    translations?: Record<string, SafetyNoticeTranslation>;
  },
  langCode: string,
): LocalizedNoticeContent => {
  if (!langCode || langCode === 'ko') {
    return {
      title: notice.title,
      body: notice.body,
      isTranslated: true,
      source: 'korean',
    };
  }

  const custom = notice.translations?.[langCode];
  if (custom && custom.title.trim() && custom.body.trim()) {
    return {
      title: custom.title.trim(),
      body: custom.body.trim(),
      isTranslated: true,
      source: 'custom_translation',
    };
  }

  const builtInByTpl = notice.templateId ? SAFETY_NOTICE_BUILT_IN_TRANSLATIONS[notice.templateId]?.[langCode] : undefined;
  if (builtInByTpl) {
    return {
      title: builtInByTpl.title,
      body: builtInByTpl.body,
      isTranslated: true,
      source: 'built_in',
    };
  }

  const builtInById = SAFETY_NOTICE_BUILT_IN_TRANSLATIONS[notice.id]?.[langCode];
  if (builtInById) {
    return {
      title: builtInById.title,
      body: builtInById.body,
      isTranslated: true,
      source: 'built_in',
    };
  }

  return {
    title: notice.title,
    body: notice.body,
    isTranslated: false,
    source: 'untranslated_fallback',
  };
};

const TARGET_LANG_LABELS: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'en', name: '영어(English)' },
  { code: 'vi', name: '베트남어(Tiếng Việt)' },
  { code: 'zh', name: '중국어(中文)' },
  { code: 'th', name: '태국어(ไทย)' },
  { code: 'id', name: '인도네시아어(Bahasa Indonesia)' },
  { code: 'km', name: '캄보디아어(ខ្មែរ)' },
  { code: 'my', name: '미얀마어(မြန်မာ)' },
  { code: 'uz', name: '우즈베크어(Oʻzbekcha)' },
  { code: 'ru', name: '러시아어(Русский)' },
  { code: 'ne', name: '네팔어(नेपाली)' },
  { code: 'mn', name: '몽골어(Монгол)' },
];

export const buildZeroCostNoticeTranslationPrompt = (
  notice: { title: string; body: string; siteName?: string; scopeLabel?: string },
  targetCodes?: readonly string[],
): string => {
  const targets =
    targetCodes && targetCodes.length > 0
      ? TARGET_LANG_LABELS.filter(t => targetCodes.includes(t.code))
      : TARGET_LANG_LABELS;
  const effectiveTargets = targets.length > 0 ? targets : TARGET_LANG_LABELS;

  return [
    '당신은 건설현장 안전보건 전문 통역사입니다.',
    '아래 한국어 현장 안전 공지를 지정된 외국어들로 번역해 주세요.',
    '주의: 명령형·작업중지 지시는 권유가 아니라 명확한 실행 지시로, 건설현장 근로자가 바로 이해할 수 있는 쉬운 일상어로 번역하세요.',
    '반드시 아래 JSON 형식으로만 답변하고 설명 문구는 생략하세요:',
    '{',
    effectiveTargets.map(t => `  "${t.code}": { "title": "${t.name} 제목", "body": "${t.name} 본문" }`).join(',\n'),
    '}',
    '',
    `[공지 원문]`,
    `대상: ${notice.scopeLabel || '전 현장 근로자'} (${notice.siteName || '현장 전체'})`,
    `제목: ${notice.title}`,
    `본문: ${notice.body}`,
  ].join('\n');
};

export interface ParsedTranslationsResult {
  translations: Record<string, SafetyNoticeTranslation>;
  parsedCount: number;
  error?: string;
}

const LANGUAGE_KEY_ALIASES: Record<string, string> = {
  ko: 'ko',
  korean: 'ko',
  한국어: 'ko',
  en: 'en',
  english: 'en',
  영어: 'en',
  vi: 'vi',
  vietnamese: 'vi',
  'tiếng việt': 'vi',
  베트남어: 'vi',
  zh: 'zh',
  cmn: 'zh',
  chinese: 'zh',
  中文: 'zh',
  중국어: 'zh',
  th: 'th',
  thai: 'th',
  태국어: 'th',
  id: 'id',
  indonesian: 'id',
  'bahasa indonesia': 'id',
  인도네시아어: 'id',
  km: 'km',
  kh: 'km',
  khmer: 'km',
  cambodian: 'km',
  캄보디아어: 'km',
  크메르어: 'km',
  my: 'my',
  mm: 'my',
  myanmar: 'my',
  burmese: 'my',
  미얀마어: 'my',
  uz: 'uz',
  uzbek: 'uz',
  우즈베크어: 'uz',
  ru: 'ru',
  russian: 'ru',
  러시아어: 'ru',
  ne: 'ne',
  np: 'ne',
  nepali: 'ne',
  네팔어: 'ne',
  mn: 'mn',
  mongolian: 'mn',
  몽골어: 'mn',
};

const normalizeTranslationLangKey = (rawKey: string): string => {
  const cleaned = String(rawKey || '').trim().toLowerCase();
  if (!cleaned) return '';
  if (LANGUAGE_KEY_ALIASES[cleaned]) return LANGUAGE_KEY_ALIASES[cleaned];
  const base = cleaned.split(/[-_(\s]/)[0];
  return LANGUAGE_KEY_ALIASES[base] || base;
};

const extractTranslationEntries = (
  obj: Record<string, unknown>,
): Record<string, SafetyNoticeTranslation> => {
  let target = obj;
  for (const wrapperKey of ['translations', 'data', 'result', 'notices']) {
    const inner = obj[wrapperKey];
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      target = inner as Record<string, unknown>;
      break;
    }
  }

  const valid: Record<string, SafetyNoticeTranslation> = {};
  for (const [rawKey, val] of Object.entries(target)) {
    const normalizedKey = normalizeTranslationLangKey(rawKey);
    if (!normalizedKey) continue;

    if (typeof val === 'string' && val.trim()) {
      const text = val.trim();
      valid[normalizedKey] = { title: text, body: text };
      continue;
    }

    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const body = typeof rec.body === 'string' ? rec.body.trim() : '';
    if (title || body) {
      valid[normalizedKey] = {
        title: title || body,
        body: body || title,
      };
    }
  }
  return valid;
};

export const parseNoticeTranslationsInput = (rawText: string): ParsedTranslationsResult => {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { translations: {}, parsedCount: 0, error: '붙여넣을 번역 결과가 비어 있습니다.' };
  }

  // 1. JSON path (handles markdown fences & trailing commas)
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const rawSlice = candidate.slice(firstBrace, lastBrace + 1);
    const cleanedJson = rawSlice.replace(/,\s*([}\]])/g, '$1');
    for (const jsonCandidate of [rawSlice, cleanedJson]) {
      try {
        const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
        const valid = extractTranslationEntries(parsed);
        const count = Object.keys(valid).length;
        if (count > 0) {
          return { translations: valid, parsedCount: count };
        }
      } catch {
        // try next candidate
      }
    }
  }

  // 2. Fallback markdown bullet parser: "- vi: 제목 | 본문"
  const fallback: Record<string, SafetyNoticeTranslation> = {};
  for (const line of candidate.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:[-*•]\s*)?\[?([a-zA-Z가-힣-]+)\]?\s*[:：]\s*(.+)$/);
    if (!match) continue;
    const key = normalizeTranslationLangKey(match[1]);
    if (!key) continue;
    const rest = match[2].trim();
    if (!rest) continue;
    const pipeIdx = rest.indexOf('|');
    if (pipeIdx > 0) {
      const title = rest.slice(0, pipeIdx).trim();
      const body = rest.slice(pipeIdx + 1).trim();
      if (title || body) fallback[key] = { title: title || body, body: body || title };
    } else {
      fallback[key] = { title: rest, body: rest };
    }
  }
  if (Object.keys(fallback).length > 0) {
    return { translations: fallback, parsedCount: Object.keys(fallback).length };
  }

  return {
    translations: {},
    parsedCount: 0,
    error: '번역 형식을 인식하지 못했습니다. Gemini/ChatGPT가 생성한 JSON 또는 "- vi: 제목 | 본문" 형식을 그대로 붙여넣어 주세요.',
  };
};

export const CONSTRUCTION_VISUAL_POLICY=[
 {id:'gang-form',terms:/갱\s*폼|gang\s*form/i,description:'반복 동일 단면의 공동주택 외벽 대형 거푸집과 작업발판 케이지 일체형. 외벽 대형 강재 패널, 결합된 다단 작업발판 및 난간을 구분하여 표현. 기준층 반복 인상 또는 지상 조립 등 실제 작업 단계에 맞출 것. 유로폼 벽체 패널 조립이나 독립 비계로 대체 금지.'},
 {id:'euro-form',terms:/유로\s*폼|euro\s*form/i,description:'강재 테두리와 합판 면판의 모듈형 거푸집 패널, 연결핀 및 긴결재를 실제 작업에 맞게 표현. 갱폼 일체형 케이지로 대체 금지.'},
 {id:'al-form',terms:/알\s*폼|AL\s*폼|알루미늄\s*거푸집|aluminum form/i,description:'알루미늄 벽체 및 슬래브 거푸집 패널과 연결핀, 슬래브 지지재를 실제 공정에 맞게 표현. 유로폼 또는 갱폼으로 대체 금지.'}
,
 {id:'system-shoring',terms:/시스템\s*동바리|system shoring/i,description:'수직재·수평재·가새·잭베이스·상부 받침으로 구성된 지지 구조. 외부 작업용 시스템비계와 혼동하지 말고 실제 조립도와 지지 조건을 우선한다.'},
 {id:'pipe-support',terms:/파이프\s*서포트|파이프\s*동바리|pipe support/i,description:'길이 조절식 개별 강재 지주와 상하 받침판. 시스템동바리 격자 구조로 대체하지 않는다. 설치 간격과 고정 상태는 제공된 작업계획에 따른다.'},
 {id:'system-scaffold',terms:/시스템\s*비계|system scaffold/i,description:'수직재·수평재·가새·작업발판·안전난간·벽이음으로 구성되는 작업용 비계. 동바리나 갱폼 케이지와 구별한다.'},
 {id:'tube-scaffold',terms:/강관\s*비계|tube scaffold/i,description:'강관과 클램프를 이용한 비계. 시스템비계의 전용 접합부로 대체하지 않는다.'},
 {id:'rebar',terms:/철근|배근|rebar/i,description:'벽체·기둥·보·슬래브 등 지정된 구조부위의 철근 배근 형태를 구분한다. 철근 간격과 결속·피복 조건을 임의로 확정하지 않는다.'},
 {id:'pump',terms:/펌프\s*카|압송관|concrete pump/i,description:'콘크리트 펌프카 붐과 압송관 또는 고정 배관을 작업 단계에 맞게 표현. 호퍼 양중으로 대체하지 않는다.'},
 {id:'hopper',terms:/호퍼|콘크리트\s*버킷|concrete bucket/i,description:'크레인으로 양중하는 콘크리트 타설용 호퍼가 명시된 경우 인양고리와 배출구가 있는 실제 형식으로 표현. 펌프카 호퍼와 구별한다.'},
 {id:'tower-crane',terms:/타워\s*크레인|tower crane/i,description:'마스트·지브·권상장치가 있는 타워크레인. 이동식 크레인과 구별하고 줄걸이 방식은 승인된 계획에 따른다.'},
 {id:'mobile-crane',terms:/이동식\s*크레인|mobile crane/i,description:'차량 또는 이동식 하부체와 붐을 가진 크레인. 장비 형식에 맞는 지지 구조를 표현하며 아웃트리거 조건은 제공된 계획에 따른다.'},
 {id:'rope-work',terms:/로프\s*작업|외부\s*견출|rope access/i,description:'외벽 로프 작업의 실제 작업자세와 작업용 로프·독립 안전 확보 체계를 구별한다. 구체적인 앵커 및 연결 방식은 승인된 작업계획과 참조사진을 따른다.'}
] as const;
export function constructionVisualInstructions(text:string):string{
 const matches=CONSTRUCTION_VISUAL_POLICY.filter(p=>p.terms.test(text));
 return ['공법과 장비의 구조적 정확성을 우선한다. 작업 단계 및 실제 현장 조건을 임의로 변경하지 않는다. 불확실한 구조는 관리자 제공 참조사진을 우선하며 생성 결과는 전문가 검토 전 실제 현장사진으로 취급하지 않는다.',...matches.map(p=>p.description)].join('\n');
}

export function constructionImageReview(text:string){
 return {methods:CONSTRUCTION_VISUAL_POLICY.filter(p=>p.terms.test(text)).map(p=>({id:p.id,criteria:p.description})),checks:['공법 및 장비 형식 일치','작업 단계 및 구조부위 일치','보호구 및 안전시설 적정성','작업계획서 및 실제 현장 참조사진과 비교','AI 재연 이미지의 실제 사고 증빙 사용 금지']};
}

export const CONSTRUCTION_VISUAL_POLICY=[
 {id:'gang-form',terms:/갱\s*폼|gang\s*form/i,description:'반복 동일 단면의 공동주택 외벽 대형 거푸집과 작업발판 케이지 일체형. 외벽 대형 강재 패널, 결합된 다단 작업발판 및 난간을 구분하여 표현. 기준층 반복 인상 또는 지상 조립 등 실제 작업 단계에 맞출 것. 유로폼 벽체 패널 조립이나 독립 비계로 대체 금지.'},
 {id:'euro-form',terms:/유로\s*폼|euro\s*form/i,description:'강재 테두리와 합판 면판의 모듈형 거푸집 패널, 연결핀 및 긴결재를 실제 작업에 맞게 표현. 갱폼 일체형 케이지로 대체 금지.'},
 {id:'al-form',terms:/알\s*폼|AL\s*폼|알루미늄\s*거푸집|aluminum form/i,description:'알루미늄 벽체 및 슬래브 거푸집 패널과 연결핀, 슬래브 지지재를 실제 공정에 맞게 표현. 유로폼 또는 갱폼으로 대체 금지.'}
] as const;
export function constructionVisualInstructions(text:string):string{
 const matches=CONSTRUCTION_VISUAL_POLICY.filter(p=>p.terms.test(text));
 return ['공법과 장비의 구조적 정확성을 우선한다. 작업 단계 및 실제 현장 조건을 임의로 변경하지 않는다. 불확실한 구조는 관리자 제공 참조사진을 우선하며 생성 결과는 전문가 검토 전 실제 현장사진으로 취급하지 않는다.',...matches.map(p=>p.description)].join('\n');
}

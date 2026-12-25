export const TRADE_EDUCATION_PRESETS=[
{id:'gang-form',trade:'형틀',name:'갱폼 조립·인상·해체',review:['작업 단계 및 인상계획','작업발판·난간·연결부','양중 및 출입통제']},
{id:'euro-form',trade:'형틀',name:'유로폼 설치·해체',review:['패널 연결 및 지지 상태','해체 순서','자재 전도·낙하 방지']},
{id:'al-form',trade:'형틀',name:'알폼 설치·해체',review:['패널·핀·서포트 상태','해체 순서 및 낙하 방지','작업발판 및 보호구']},
{id:'system-shoring',trade:'형틀',name:'시스템동바리',review:['승인 조립도','수직재·수평재·가새','지지 및 해체 조건']},
{id:'pipe-support',trade:'형틀',name:'파이프서포트',review:['지지 조건','상하 받침 및 고정','해체 승인']},
{id:'rebar',trade:'철근',name:'철근 가공·배근',review:['구조부위 및 배근 작업','이동통로 및 돌출부','양중·결속 작업']},
{id:'pump',trade:'콘크리트',name:'펌프카·압송관 타설',review:['장비 배치 및 지지 조건','배관 연결·잔압 관리','작업반경 통제']},
{id:'hopper',trade:'콘크리트',name:'호퍼 양중·타설',review:['양중계획 및 줄걸이','호퍼 상태 및 배출부','신호 및 하부 통제']},
{id:'system-scaffold',trade:'비계',name:'시스템비계',review:['승인 조립도 및 벽이음','발판·난간·가새','조립·해체 순서']},
{id:'tube-scaffold',trade:'비계',name:'강관비계',review:['강관·클램프 상태','벽이음 및 작업발판','조립·해체 순서']},
{id:'rope-work',trade:'견출',name:'외부 로프 견출',review:['작업계획 및 로프 상태','독립 안전 확보','낙하물 및 하부 통제']},
{id:'tower-crane',trade:'양중',name:'타워크레인 양중',review:['양중계획 및 하중 확인','줄걸이·신호','작업반경 통제']},
{id:'mobile-crane',trade:'양중',name:'이동식크레인',review:['장비 배치 및 지반','승인 양중계획','작업반경 통제']},
{id:'finishing',trade:'견출',name:'할석·미장·견출',review:['비산·분진 관리','작업발판 및 이동','공구 및 보호구']},
{id:'cleanup',trade:'해체정리',name:'해체자재 정리·반출',review:['자재 적치 및 이동통로','낙하·끼임 위험','운반 및 반출계획']}
] as const;
export type TradeEducationId=typeof TRADE_EDUCATION_PRESETS[number]['id'];
export function tradeEducationRequest(id:TradeEducationId){
 const p=TRADE_EDUCATION_PRESETS.find(x=>x.id===id);
 if(!p)throw Error('지원하지 않는 공종 교육 유형');
 return {preset:p,instruction:'제공된 현장자료와 승인된 작업계획을 근거로 교육내용을 작성한다. 검토항목은 확인 질문이며 확인된 위험성평가 결과가 아니다. 상등급 및 사고 사실을 추정하거나 임의 생성하지 않는다. 근거 부족 시 관리자 확인을 요청한다.'};
}

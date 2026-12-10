// Measurement definitions are evidence gates, not inferred scores.
// Only education comprehension has a separately authorized pilot calculator.
export const PSI_MEASUREMENT_DEFINITION='psi-six-evidence-v1-pilot' as const;
export const PSI_EVIDENCE_GATES=[
 {id:'hazard-awareness',name:'위험인지도',status:'evidence_required',evidence:'작업별 전문가 검수 중요 위험요인 및 식별 응답',denominator:'확정 중요 위험요인 수',warning:'자기기입 위험등급만으로 산정하지 않음'},
 {id:'education-comprehension',name:'교육이해도',status:'review_only',evidence:'독립 승인 문항·언어별 동등성·유효 응답',denominator:'유효 문항 수',warning:'검토 대상은 산정 가능 또는 교육이수를 의미하지 않음'},
 {id:'practice-participation',name:'실천참여도',status:'evidence_required',evidence:'확정 실천행동 대상 및 현장 관찰·독립 확인',denominator:'확인 대상 행동 수',warning:'자기기입 실천 약속을 실제 행동으로 간주하지 않음'},
 {id:'ppe-compliance',name:'보호구·수칙 준수도',status:'evidence_required',evidence:'보호구·수칙별 기준, 유효 관찰 및 관찰자·일시',denominator:'유효 관찰 수',warning:'장비점검 건수를 준수 실적으로 대체하지 않음'},
 {id:'communication-reporting',name:'소통·보고 적극성',status:'evidence_required',evidence:'확인 가능한 보고 기회 및 적정 보고·응답 기록',denominator:'확인 가능한 보고 기회',warning:'무보고를 안전 또는 불성실로 간주하지 않음'},
 {id:'stop-work-sensitivity',name:'작업중지 감수성',status:'evidence_required',evidence:'검수 위험 시나리오의 판단 기회 및 실제 중지·보고 기록',denominator:'유효 판단 기회 수',warning:'상등급 응답만으로 작업중지 판단·행동을 추정하지 않음'}
] as const;
export type ReviewState='review_candidate'|'no_candidate';
export type EvidenceGateId=typeof PSI_EVIDENCE_GATES[number]['id'];
export function measurementReadiness(review:ReviewState|null){
 return PSI_EVIDENCE_GATES.map(g=>({...g,display:g.id==='education-comprehension'?(review==='review_candidate'?'승인 평가 검토 대상 있음':review==='no_candidate'?'현재 확인된 검토 대상 없음':'서버 검토 상태 미확인'):'객관적 평가 증거 필요',score:null}));
}

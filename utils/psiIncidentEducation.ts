import type {MasterProject,MasterCard} from './psiDesignMaster';
export const INCIDENT_TEMPLATES=[
 {id:'fall',name:'추락·넘어짐 재해예방'},
 {id:'struck',name:'낙하·비래·맞음 재해예방'},
 {id:'caught',name:'끼임·말림 재해예방'},
 {id:'equipment',name:'건설기계 충돌 재해예방'},
 {id:'collapse',name:'붕괴·전도 재해예방'},
 {id:'electric',name:'감전 재해예방'},
 {id:'fire',name:'화재·폭발 재해예방'},
 {id:'asphyxia',name:'질식 재해예방'},
 {id:'near-miss',name:'아차사고 긴급 전파'}
] as const;
export type IncidentEducationInput={
 month:string;site:string;headerAssetId:string;
 warning:string;notice:string;
 verifiedFacts:MasterCard[];
 confirmedHighRisks:MasterCard[];
 approvedPrevention:MasterCard[];
};
export function incidentToMasterProject(input:IncidentEducationInput):MasterProject{
 if(input.verifiedFacts.length>4||input.confirmedHighRisks.length>3||input.approvedPrevention.length>4)throw Error('A4 카드 수 초과: 필수 안전정보를 삭제하지 말고 관리자 검토 필요');
 if(!input.verifiedFacts.length||!input.approvedPrevention.length)throw Error('확인된 사고 경위와 승인된 예방대책을 입력하세요');
 if(!input.warning.trim()||!input.notice.trim())throw Error('핵심 안전문구와 공지사항을 입력하세요');
 if(input.confirmedHighRisks.some(c=>!c.evidenceRef?.trim()))throw Error('상등급 근거 확인 필요');
 return {version:1,educationMonth:input.month,assessmentMonth:input.month,site:input.site,headerAssetId:input.headerAssetId,warning:input.warning,notice:input.notice,accidents:input.verifiedFacts,highRisks:input.confirmedHighRisks,focus:input.approvedPrevention};
}

export type IncidentTemplateId=typeof INCIDENT_TEMPLATES[number]['id'];
export function incidentTemplateLabels(id:IncidentTemplateId){
 const template=INCIDENT_TEMPLATES.find(t=>t.id===id);
 if(!template)throw Error('지원하지 않는 재해 유형');
 return {badge:'재해예방 특별교육',title:template.name,accidents:'확인된 사고 경위 및 현장 상황',highRisks:'근거 확인된 상등급 위험작업',focus:'승인된 재발방지대책',notice:'교육 및 이행 확인'};
}

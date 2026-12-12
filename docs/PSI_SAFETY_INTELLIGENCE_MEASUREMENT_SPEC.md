# PSI 6대 안전지능 지표 — 측정 정의 초안 (PHASE 05-6)

상태: **기획 및 검증 기준 초안. 산정 API/개인 평가/자동 점수는 미구현.** 위험성평가 응답과 조치기록은 안전관리를 지원하며 법정 의무 충족이나 작업 안전을 자동 보증하지 않는다. 고위험 보고 건수가 많다는 이유로 근로자 또는 현장을 불이익 평가하지 않는다.

| 지표 | 검증된 분자/분모 후보 | 현재 확보 자료 및 미충족 사항 |
|---|---|---|
| 위험인지도 | 작업별 검수된 중요 위험요인 식별 수 / 평가 대상 중요 위험요인 수 | 자기기입 작업·위험요인·등급·대책만 확보. 작업별 기준 답안 및 전문가 검수 필요 |
| 교육이해도 | 검증된 이해도 확인 문항 정답 수 / 유효 문항 수 | 교육 열람 및 참여는 정답·이해도 아님. 승인 문항, 언어별 동등성, 응답 자료 필요 |
| 실천참여도 | 확인된 실천행동 건수 / 확인 대상 행동 건수 | 자기기입 실천 약속과 접수 건수는 관찰된 실천 아님. 현장 관찰과 확인 대상 필요 |
| 보호구·수칙 준수도 | 객관적으로 확인한 적합 관찰 건수 / 유효 관찰 건수 | 보호구·수칙별 기준, 표본 및 관찰자·일시 필요. 장비점검 기록으로 대체 금지 |
| 소통·보고 적극성 | 확인된 위험보고 기회 중 적정 보고·응답한 건수 / 확인 가능한 보고 기회 | 자기기입 위험요인 및 조치 이력 확보. 보고 기회와 실제 의사소통 기록 필요. 무보고=안전 또는 불성실 간주 금지 |
| 작업중지 감수성 | 검수된 위험상황에서 적절한 중지·보고 판단 수 / 유효 판단 기회 | 상등급 응답만으로 작업중지 판단·실행을 추정하지 않음. 검증 시나리오·실제 중지와 보고 기록 필요 |

## 현재 표시 가능한 객관적 운영 집계
- 배포별 응답 접수율 = 서버가 확인한 개인별 응답 / 최초 확정 대상자. 기존 회수/만료 대상 및 응답 보존을 표시. 배포 간 동일 근로자 중복 가능하므로 전사 고유 인원 비율로 합산하지 않음.
- 미확인 상등급 응답 = 자기기입 상등급 응답 중 최근 조치상태가 본사 기록 확인이 아닌 건수. 실제 현장 위험 등급이나 위험 제거 여부와 별개.
- 조치기록 확인 비율 후보 = 본사 기록 확인 상태 응답 / 접수 응답. 미보고·본사 대기·재조치·확인 구분. 재개 시 확인 상태에서 제외. 실제 개선 이행률로 표기 금지.

## 산정 출시 게이트
- 공통: 기간/현장/공종/언어/자료 출처 및 버전/평가 대상 정의, 분모 0 또는 결측은 산정 불가(N/A), 가중치 임의 지정 금지. 자료 품질·표본 부족·해석 한계 표시.
- 다국어 교육 및 질문은 자격 있는 검수자 승인 및 동일 평가 의미 확인. 근로자 개인정보 최소화, 접근권한·정정/이의제기 및 보존기간 확정. 관리자 자의적 위험등급 변경 금지.
- 실제 검증된 교육·관찰·행동 자료를 확보하고 현장 전문가와 평가 정의·재현성·편향을 검증하기 전 0~100 총점 및 개인별 순위 제공 금지.
- 근로자 위험보고와 작업중지 권리를 보호하며, 저조한 점수/보고량을 근거로 인사상 불이익을 자동 결정하지 않는다.

## PHASE 05-7C3A — 교육이해도 산정 후보 (2026-12-11 KST)
- 정의 v1-pilot: 한 기업·한 현장·한 교육 배포의 종료 시점 고정 대상자 집단, 독립 승인 및 원문 digest 일치 canonical quiz 1개만. 진행 중은 open/N/A, 배포 회수·원문 변경·유효 평가 없음은 각 상태/N/A. 다른 버전 응답은 보존하되 이 산정에 포함하지 않는다.
- 교육이해도 = 해당 유효 응답 정답 합 / 해당 응답의 유효 문항 합 × 100; 응답 커버리지 = 유효 응답자 수 / 최초 확정 대상자 수 × 100. 결측 수 = 최초 대상자 - 해당 버전 유효 응답자. 무응답을 0점으로 환산하지 않는다. 한 배포 밖의 고유 근로자 비율, 공종·언어별 쪼개기, 전사 PSI 총점으로 해석하지 않는다.
- 검증: 계정/기업/현장/배포 범위·지정 provisioner, 중앙 중지/차단, 대상자 원본 일치, 승인 시각, 원문/번역 digest, 응답자·답안 개수·선택지 범위·서버 정답 재계산. 현재 버전의 증거 중 회수/불일치가 하나라도 있으면 evidence_invalid/N/A, 일부 제거 후 재계산 금지. 계정 정지는 기존 적법 접수 증거를 자동 무효화하지 않으며 별도 정정 정책이 필요하다.
- 개인정보 보호 후보: 종료 전 산정 불가, 대상자 및 응답자 각각 10명 이상, 정답 및 오답이 있는 응답자 각각 5명 이상, 정답 및 오답 문항 각각 5개 이상, 미응답이 1~4명인 경우 전체 억제. 억제 상태에는 분자·분모·점수 전부 반환하지 않는다. 고정 배포 단위 외 필터 없음. 이는 파일럿 보수적 설정이지 익명성 보장이나 승인된 측정 기준이 아니다. 중첩 배포·외부 자료 결합 재식별 위험 및 운영 개인정보 영향평가 추가 검증 필요.
- SQL 후보 + 별도 기본 OFF API flag PSI_ENTERPRISE_QUIZ_COMPREHENSION_ENABLED. RPC는 지정 owner/admin provisioner로 제한, 개인 응답/답안/순위 미반환. API flag는 RPC 자체의 별도 접근권한과 동일하지 않으므로 실제 SQL 배포 자체를 승인 전 보류. 현재 UI 및 경영진 집계 미연결. 실제 2기업·15현장 검증 및 언어 동등성 검수 미실시.

## PHASE 05-7C3B — 지정 본사 관리자 화면
- 기존 v1-pilot 산정 API를 QuizComprehensionPanel에 연결. 한 현장·한 배포의 종료 시점 집계만 표시. 교육이해도와 응답률, 결측을 분리, 분자·분모 및 기준 시각, 원문/문항 버전 추적 가능. N/A 여섯 가지 상태에서는 모든 수치 숨김. 개인 점수/답안/순위 및 공종·언어 필터 없음.
- 서버 반환의 범위·정의·정확한 산술·상한 200 대상자 검증, 허용 필드만 화면에 전달. 새 조회·범위 변경·화면 접기·오프라인·백그라운드·60초 경과 시 기존 화면 수치 제거. 계정 권한 오류 시 화면 초기화. 로컬 저장·자동 polling 없음.
- 실운영 승인 전 API 기본 OFF 유지. 공개 집계의 최소 표본 정책/중첩 배포 재식별 위험, 본사 지정 권한·MFA·개인정보 처리절차, 집계 보존기간 별도 검토 필수. 경영진 화면/전사 합산 미연결.

## PHASE 05-7C3C — 경영진/일반 본사 배정현장 검토 상태
- 경영진 및 scoped HQ에는 기존 승인된 역할·현장 배정에 따른 교육평가 검토 대상 여부만 표시. 교육 종료, 배포 미회수, 원문/대상자 revision 일치, 독립 승인 canonical 문항이 존재하면 review_candidate; 아니면 no_candidate. 응답·대상자 테이블을 읽지 않으므로 이 상태는 이해도 산정 가능이나 참여 실적을 보증하지 않는다. 현장 단위 점수 및 순위, 응답 수/율, 문항/배포 ID, 개인 자료, 전사 총합 미반환. 중앙 차단 현장은 미표시.
- 개인정보 위험 검토: 중첩 월별 교육 대상자, 소집단 차분, 관리자 상세 집계와 경영진 집계의 결합은 재식별 가능. 현재 경영진에 숫자를 제공하지 않는 방식으로 해당 추가 노출을 제한한다. 지정 관리자 상세 집계의 교차 배포 재식별 방지는 미완료; 실제 수치 공개 전 고정 배포/기간 정책, 중복 집단, 내보내기 제한 및 개인정보 책임자 승인 필요. 임의 가중치 및 전사 점수 금지.
- 별도 기본 OFF API PSI_ENTERPRISE_QUIZ_REVIEW_OVERVIEW_ENABLED. SQL 후보 직접 적용/실데이터 사용 금지. 기존 승인된 현장 범위만 UI에 전달, 명시 조회/60초/오프라인/백그라운드/범위 전환/접기 시 삭제.

## PHASE 05-7C3D — 6대 지표 산정 준비상태 및 중복 집단 보호 후보
- PSI 6대 지표 준비상태는 경영진/scoped HQ의 교육평가 검토 현황에서 확인. 교육이해도만 서버의 배정현장 검토 상태에 연동하고, 나머지 5개는 객관적 증거·분모·금지 해석을 명시한다. 전 지표 N/A이며 가중치·총점·개인 또는 현장 순위 없음. 해당 화면은 산정 완료 여부가 아니라 준비상태를 표시한다.
- 지정 관리자 상세 교육이해도 파일럿의 보수적 중복집단 제한: 같은 기업의 다른 바인딩 배포에 동일 worker_id 또는 user_id가 존재하면 수치 전부 suppressed. 타현장·만료·회수도 포함; 중복 대상/배포/인원 미노출. 일상 반복 교육에서도 수치 제한이 발생할 수 있는 매우 보수적인 임시 기준이다. 이전 조회 결과의 회수나 재식별 위험 제거를 보장하지 않는다. 운영 전 중복 집단·기간 정책, 평가 독립성, 보존·공개 정책과 개인정보 영향 검토 필수.
- 중앙 차단과 중지 통제 시험은 합성 데이터/rollback 전용. 기존 SQL 후보와 API 기능 기본 OFF 유지; DB 적용 금지.

## PHASE 05-7C3E — 위험인지도·작업중지 판단 시나리오 근거 모델
- SQL 후보 `safety_scenario_sets` / `safety_scenario_events` (정의 safety-scenario-v1-pilot): 기업·현장·확정 교육 배포, 원문 SHA-256, 작업/구간/기준문서 참조, 합성 또는 검수된 상황, 1~20개 독립 기회(code·criterion·prompt·choices·correctIndex·expectedAction) 및 JSONB 원본 digest. 한 기회는 한 중요 위험요인 식별 또는 한 중지·보고 판단을 표현한다. 중복 기회 코드/질문/선택지, 누락 근거, 잘못된 선택지 번호·분류·추가 필드 거부. 테이블에도 구조/해시 제약 적용.
- 위험인지도 분모 후보 = 승인된 서로 다른 중요 위험요인 식별 기회 수. 선택형 평가 정답은 시나리오에서의 인지 증거일 뿐 실제 작업 구간의 위험 인지 행동을 보증하지 않는다.
- 작업중지 감수성 분모 후보 = 승인된 급박한 위험의 중지·보고 판단 기회 수. v1은 stop_and_report가 기대 행동인 시나리오만 허용. 중지권 행사를 불이익 평가하거나 재개를 강요하는 지표로 사용하지 않는다. 실제 중지/보고 행동과 판단 문항은 별도 관찰 기회·증거 모델로 취급. 평가가 아닌 실제 위험에서는 현장 안전조치와 작업중지권 우선.
- 활성 지정 owner/admin provisioner, 확인된 계정·정확한 현장/배포·중앙 중지/차단 확인. 제출/읽기/독립 승인·반려·회수 RPC 후보. 제출자는 자기 문항 승인/반려 불가, 동일 요청 재접수 가능, 원문/버전 충돌 차단, 배포별·지표별 승인 기준 하나만 활성, 이전 승인 회수 후 대체 가능. 승인 근거 문서 참조와 검수 사유는 필수이며, 검수자 자격 자체를 자동 검증하는 기능은 아직 없음.
- 문항과 판단 기준은 한국어 기준 후보, 근로자 공개·응답·관찰 등록·점수 산정·번역/UI/API 미구현. 모든 지표 준비상태는 기존 N/A 유지. 실현장 작업구간/작업계획서 및 전문가 자격 확인, 문항의 독립성·언어 동등성·안전성 검증, 권한/보존 정책과 평가 설계 승인 필요.
- 복구 보조 inventory v4(21 tables): 두 신규 테이블의 row count/digest, source/rubric digest, 구조, 자기 검수 방지 검사. v1~v3는 신규 데이터 검증에 부적합하므로 거부. 실제 운영 DB/Production 적용 금지.

## PHASE 05-7C3F1 — 시나리오 관리자 작성 및 독립 검수 후보
- 별도 기본 OFF `PSI_ENTERPRISE_SAFETY_SCENARIOS_ENABLED` API와 기존 선행 기능 플래그. 지정 owner/admin의 현장·교육 배포 범위 목록/원본 조회/제출/승인·반려·회수. 목록에는 정답·작성자 ID 미반환, 원문 digest/자료 구조 및 assessmentEnabled=false 검증. 시나리오 원본 조회는 지정 관리자만 허용.
- 구조화 작성 화면: 작업·공종, 작업구간, 기준문서 참조, 평가 상황, 1~20 판단 기회, 2~4 선택지, 정답 직접 선택(초깃값 없음). 지표별 기대 행동 고정. 독립 검수자에게 근거·자격 확인 문서 참조와 사유 및 UI 명시 확인 요구. 이는 실제 자격 증명 서버 검증이나 법정 자격 자동 인증을 의미하지 않는다.
- 별도 scenario-admin 암호화 미접수 보관함(계정/기업/현장/배포), 기존 quiz/draft 범위와 분리. 명시 제출·검수 요청의 원본 저장 후 전송, 같은 요청 복원 및 정확한 ACK와 서버 원본 재조회 검증 후 해당 슬롯 삭제. 미제출 편집 내용은 메모리에만 남으며 이탈 확인 적용. 초안 체크포인트 별도 기능 및 만료·권한 회수 후 감사 조회는 후속. 실제 근로자 평가/배포/점수 비활성 상태 유지.

## PHASE 05-7C3F2 — 미제출 시나리오 초안 및 과거 접수 복구
- scenario-draft 별도 암호화 슬롯, 계정·기업·현장·배포 범위(기존 scenario-admin/quiz와 분리), 미완성 원본 허용(정답 -1 포함)이나 제출 유효성 기준은 완화하지 않는다. 별도 복구 암호, 명시 저장/복원/삭제, 한 범위 1건 수동 체크포인트. 복원 전 서버에서 현재 범위·원문 SHA·미회수·미종료 여부 재확인; 자동 전송 없음. 저장 후 편집은 자동 저장되지 않는다. 제출 내구성 보관 성공 후 복원된 초안의 정확한 슬롯을 정리, 정리 실패 시 제출 요청 보존. 리뷰 사유 및 복수 초안 체크포인트는 미지원.
- receipt-submit/approve/reject/revoke 읽기 전용 RPC 분기와 API: 현재 지정 관리자 인증·현장·교육 배포·원문 및 중앙 통제 확인, 본인 제출의 동일 rubric 또는 본인 과거 검수 이벤트의 동일 action/reason/reviewRef 확인. 최신 승인 상태가 바뀌거나 배포 만료/회수되어도 현재 권한/원문 범위가 유효하면 역사적 기록만 조회. 새 제출·승인 없음. 접수 확인 결과는 id/action/state/hash/시각으로 제한, 미확인 또는 권한 오류 시 기기 기록 보존. 사용자가 별도 삭제를 확인한 경우에만 해당 암호화 슬롯 제거. local request UUID는 서버에 저장된 식별자가 아니므로 서버의 동일 원본·작성자/검수자·행위에 대한 확인임. 과거 접수는 현재 승인·평가 유효성을 보증하지 않는다.
- 만료/회수 이후 기존 기록을 조회할 수 있어도 계정 비활성·중앙 차단·현장 비활성·원문 변경은 우회하지 않는다. 자체 접수조회 행위의 별도 영속 감사 로그 및 권한 상실 후 승인된 관리자 감사 확인 절차는 후속; 기존 제출·검수 이벤트 원본은 보존. 별도 테이블 추가 없음, recovery inventory v4(21) 유지. 운영 SQL 및 실제 평가 비활성 유지.

## PHASE 05-7C3F3A — 시나리오 접수 감사 및 권한 상실 대응
- 기존 본인 동일 요청 접수 확인(receipt-submit/approve/reject/revoke)에 최소정보 감사 행을 추가한다. 본인·기업·현장·배포·시나리오·지표·행위·확인 결과·시각만 보존하며 원문/답안/검수 사유 및 복구 암호는 감사기록에 저장하지 않는다. 성공적으로 수행된 본인 조회마다 감사기록이 남고, 권한 거부 또는 트랜잭션 실패는 이 테이블에 기록되지 않는다.
- 지정 관리자 대리 확인은 자료 UUID·서버 원본 SHA-256·지표·행위·업무상 사유를 이용한 역사적 서버 행위의 존재 확인이다. 다른 계정의 동일 로컬 요청이나 본인성, 검수자 자격, 현재 승인 유효성 확인이 아니다. 계정 권한 복원·재제출·타인의 암호화 보관함 삭제 기능은 제공하지 않는다. 원본 해시를 모르는 경우 승인된 관리자의 기존 목록/원본 조회 범위 안에서 확인하며 추정값을 만들지 않는다.
- 별도 기본 OFF PSI_ENTERPRISE_SCENARIO_RECEIPT_CHECK_ENABLED 및 기존 시나리오/선행 flags. 서버 지정 관리자 verified account/tenant/site/release 및 중앙 pause/target block 유지, 명시 audit UUID에 동일 요청 재확인 가능, 다른 행위·사유·계정 재사용 거부. 확인 결과는 metadata_only, 감사번호/자료 UUID/행위/확인 및 접수 시각으로 제한. self-exact와 delegate metadata의 증거 수준을 구분한다.
- 복구 보조 inventory v5 22개 테이블, scenario receipt audit count/digest 포함, v4 이하 거부. 100,000 rows/tenant 파일럿 상한, 개인정보 처리·감사기록 보존기간·별도 접근통제 정책 및 운영 승인 필요. 실제 근로자 평가·수치 공개 없음.

## PHASE 05-7C3F3B — 독립 검수자 자격 승인 및 실제 검수 권한 연결
- 지정 owner/admin 본인의 계정에 대해 기업·현장·지표별 내부 증빙 참조코드·증빙 유형·종료일을 등록한다. 자격증 원본·번호, 주민번호, 연락처는 등록하지 않는다. 다른 지정 운영자가 별도 승인/반려하고, 승인 후 회수 또는 유효기간 종료 시 신규 시나리오 승인/반려를 차단한다. 파일럿 최대 유효기간 365일이며 실제 자격 만료일을 넘기지 않도록 담당자가 확인한다. 증빙 원본은 별도 승인된 보관소에서 직접 확인하는 구조이며 국가 자격 데이터베이스 자동 조회, 자격증 진위 인증 또는 법적 자격 보증을 의미하지 않는다.
- scenario approve/reject 시 실제 auth.uid()·활성 지정 관리자·정확한 현장 및 dimension·독립 자격 승인·만료/회수 여부를 서버에서 검증하고 qualification_id를 검수 이벤트에 고정한다. 작성자 본인 검수는 여전히 금지된다. 이전에 유효했던 검수 원본은 보존하며 자격 회수 이후 기존 승인 자료의 자동 회수/사용 적격성 재평가는 별도 정책이 필요하다. 기존 승인 회수는 안전상 필요한 조치이므로 활성 지정 관리자에게 허용(신규 승인 자격과 별도). 과거 동일 접수 사실은 자격 만료만으로 없어지지 않는다.
- 별도 기본 OFF PSI_ENTERPRISE_SCENARIO_REVIEWER_ENABLED 및 기존 flags. 권한 심사 목록은 지정 관리자만 접근 가능, 대상 확인에 필요한 계정 UUID/내부 참조코드만 제공, 실제 증빙 원본 미반환. 목록은 조회 시점 상태이며 실제 검수 가능 여부는 매 요청 서버에서 재검증. pending mutation은 동일 ID 재시도 가능하나 메모리 보관, 기기 종료 전 별도 기록 필요. 역할/범위 확인 및 자격 관리 권한 추가 분리, 보존기간, 이의신청 절차, 자격 증빙 원본 검증 및 실환경 검증은 후속.
- recovery inventory v6(24 tables): 자격 원본 및 승인 이벤트 count/digest와 시나리오 검수 이벤트의 당시 자격·독립 승인·만료·회수 시점 검증. v5 이하 거부. 운영 SQL/근로자 배포/평가 점수 미적용.

## PHASE 05-7C3F3C — 자격 권한 분리·재검토·미접수 복구
- 지정 기업 소유자(owner)만 다른 계정의 자격 승인·반려 및 전체 현장 자격 목록 조회 가능. 지정 admin은 본인 자격 조회·등록·회수만 허용. 기업 소유자라도 본인 자격 승인/반려 금지; 소유자가 직접 검수 자격을 신청하면 별도 지정 owner가 필요하다. 추가 중앙 위임 승인자 역할은 미도입. 증빙 원본 대조 및 법적 자격 진위 검증은 수동 절차.
- scenario_qualification_current 내부 함수로 원본 검수 이벤트에 연결된 정확한 자격의 현재 유효성(만료·회수·계정·활성 provisioner/membership·중앙 대상 차단) 확인. 기존 승인 행의 이력 state=approve는 불변이고 별도 review_status=current/recheck_required, 미승인 자료 not_applicable. 현재 자격이 없으면 신규 승인·반려 UI도 can_review=false; 실제 권한은 서버 재검증. 과거 승인자료 recheck_required는 사용 보류/기존 승인 회수 및 새 버전 독립 검수 대상으로 표시. 신규 근로자 배포·점수는 계속 비활성. 회수/만료된 정확한 자격을 다른 신규 자격으로 자동 대체하지 않음. 계정 일시 차단 해제 시 현재 상태는 다시 계산되며 영구 hold/재검토 승인 워크플로우는 후속.
- 별도 scenario-qualification 암호화 outbox: 계정/기업/현장 단위, 배포 및 다른 평가 outbox와 분리. 명시 등록/승인/반려/회수 요청을 기기에 내구성 보관 후 전송, 별도 암호·동일 ID 재접수·정확한 ACK만 해당 slot 삭제. 원본 자격증 파일 보관, 미제출 편집 자동 저장, 권한 변경 뒤 별도 감사 복구는 미지원. 계정 또는 현장 전환 시 다른 범위 보관함에 접근 불가.
- 기존 24개 테이블 inventory v6 유지, 과거 승인 기록 보존. 보존기간·이의제기·실제 증빙 대조 승인 절차·영구 재평가/다국어 동등성은 후속. 운영 적용 금지.

## PHASE 05-7C3F3C2A — 영속적 평가자료 재검토 보류
- 검수 자격 회수 시 같은 자격으로 승인된 미회수 시나리오 버전마다 safety_scenario_recheck_holds에 보류 기록을 같은 트랜잭션으로 생성한다. 시나리오 승인 revision 1, 정확한 qualification_id, 기록자, 사유 코드 및 시각을 보존. 기존 승인 이벤트·원문은 변경하지 않는다. 자료별 최대 한 건, 충돌 시 기존 기록 유지.
- 지정 owner의 현장별 hold-recheck 명시 작업은 현재 자격 미충족 상태의 미회수 승인 자료를 영속 보류한다. 자격 만료, 비활성 계정, 중앙 대상 차단 등에 대응하되 차단 해제 전 작업하지 않으면 일시 차단 이력이 자동 포착되지는 않는다. 보류를 기록한 이후에는 계정 복구 또는 자격 재획득만으로 자동 해제되지 않는다. 직접 보류 해제 기능 없음; 기존 승인 회수 후 새로운 자료 버전과 독립 승인 필요. 과거 승인·보류 증거 모두 보존. 일반 admin은 일괄 재검토 기록 작업 불가.
- 기존 qualification feature flag 내 명시 POST와 owner UI, 기존 API 권한·RLS·현장·중앙 통제 유지. 재실행은 자료별 중복 기록을 방지하되 당시의 최신 상태를 다시 평가하므로 동일 스냅샷 감사 영수증이 아니다. 응답은 미회수 보류 자료 수만 제공. 사용자는 응답 유실 시 목록 조회 후 다시 명시적으로 실행. 현재 평가자료 실제 배포 및 점수 미구현.
- 복구 보조 inventory v7, 25 tables. 신규 보류 기록 해시/건수 및 원본 승인 revision·자격·시각·자격 회수 이벤트의 일치 검증. v6 이하 거부. 자격 자체의 접수 감사, 이의제기 및 보존기간 승인, 영구 보류 후 후속 버전 계보 관리, 다국어 모델은 별도 후속.

## PHASE 05-7C3F3C2B — 검수 자격 접수 감사 및 권한 상실 대응
- 자격 등록/승인/반려/회수의 역사적 접수 확인을 실제 변경과 분리한다. 본인 동일 요청(self_exact)은 등록 당시 계정/지표/증빙 참조/종류/종료시각 또는 본인 검수 이벤트의 행위/사유 코드가 정확히 일치할 때만 확인한다. 현재 지정 관리자 및 site/tenant/중앙 통제 유지, 승인·반려 확인은 현재 지정 owner만. 확인된 과거 행위는 현재 자격의 효력을 뜻하지 않는다.
- 다른 계정의 권한 상실 시 지정 owner가 qualification UUID·행위·업무상 사유 코드로 과거 행위 존재만 metadata_only 확인한다. 타인의 동일 요청·본인성·증빙 진위 확인, 기기 기록 삭제, 권한 복구는 제공하지 않는다. 명시 audit UUID 동일 범위 재확인, 다른 행위·조회자·범위 재사용 거부. 본인 exact 조회는 성공 트랜잭션마다 별도 감사 UUID 생성. 감사기록에 증빙 참조, 자격증 번호, 원본 이미지, 검수 사유 텍스트 또는 복구 암호 저장 금지. 조회자 ID/자료 UUID/site/행위/사유 코드/확인 결과/시각만 저장. 권한 거부 또는 실패 트랜잭션은 해당 테이블에 남지 않는다.
- 기존 qualification 기능 및 별도 기본 OFF PSI_ENTERPRISE_SCENARIO_QUALIFICATION_RECEIPT_ENABLED. 본인 encrypted outbox 복원→읽기 전용 접수 확인→정확한 ACK+사용자 명시 확인→해당 slot만 삭제. 미확인/권한 오류 시 보존. 지정 owner 대리 확인 결과는 최소 DTO, 감사 요청은 메모리 재확인(기기 종료 시 ID 별도 기록 필요).
- 보존/이의제기 운영안(미승인): 원본/이벤트/hold/audit는 승인되지 않은 자동 삭제 금지. 기간은 회사 개인정보 책임자와 안전보건 책임자가 자료의 업무·법정 보존 의무, 분쟁·조사 보존, 최소수집 원칙을 검토하여 확정. 이의제기는 신청자/자료 UUID/사유/별도 승인된 증빙 경로를 통해 다른 권한자로 검토하고 결과를 별도 기록하며 기존 이력은 변경하지 않는다. 보류된 원본 직접 해제 금지, 신규 버전 검수 및 승인 절차 유지. 이의제기 DB/API/UI 및 자동 보존정책은 아직 미구현.
- recovery v8 26 tables, 확인 감사의 원본 행위·시각·본인 exact actor 연결 및 row count/digest 검증. v7 이하 거부. 실제 운영 DB 적용/평가 배포/점수 없음.

## PHASE 05-7C3F3D1 — 다국어 시나리오 근거 모델
- safety_scenario_localizations / safety_scenario_localization_events에 한국어 기준 시나리오 ID·원문 SHA-256·rubric hash, 동일 배포의 독립 승인된 교육 번역 ID·body hash, 번역 원본 JSONB·digest 및 독립 검수 이벤트를 고정한다. 11개 비한국어 vi/zh/th/km/uz/id/mn/ru/my/kk/bn. 한국어 자료는 기존 canonical 사용.
- 번역 자료 허용 필드 task/zone/scenario/opportunities; 각 기회 code/prompt/choices[{index,text}]. 한국어 기회 코드와 순서/개수, 각 선택지 위치·개수 고정, 중복 문항/선택지 및 범위·크기 확인. correctIndex/expectedAction/criterion/sourceRef 등 정답·판단 기준 중복 저장 금지. 선택지 위치의 구조적 일치만 확인하며 번역 의미/난이도/위험판단 기준의 동등성은 사람 검수 필요.
- 지정 관리자 및 정확한 기업·현장·배포·원문·rubric hash와 중앙 통제 확인. 등록/승인 시 현재 유효하고 보류되지 않은 한국어 승인 기준 및 동일 언어의 미회수 승인 교육 번역 필요. 번역 작성자 및 한국어 시나리오 작성자는 승인·반려 불가. 안전 검수자 현장·지표 자격 실제 검증 및 qualification_id 보존, 언어 역량 내부 참조번호·동등성 사유 코드 필수. 언어 증빙은 수동 확인에 의한 참조이며 별도 언어별 자격 승인/만료·회수 정책 및 실제 언어 역량 검증은 후속. 동일 자료 버전의 언어별 미회수 승인 1개; 기존 승인 회수 후 교체. 원본 불변.
- read의 reviewEligible는 기준 승인/현재 자격/보류 여부, 배포 만료·회수·draft/target 변경, 교육 번역 회수·hash, 번역 자체 승인 및 당시 검수자의 현재 안전 자격을 대조한 검토 후보 상태만 의미한다. list는 역사적 상태이며 상세 현재 상태 확인 필요. 실제 배포 적격성이나 검증된 언어 동등성 보증 아님. assessmentEnabled=false; 근로자 API/응답/점수 없음. 일시적인 계정 차단 해제 시 계산 상태가 복구될 수 있고 번역 자체의 별도 영속 보류/재검토 및 언어 자격 승인 모델은 후속.
- recovery v9, 28개 테이블. 번역 원본·이벤트 hash/건수, 고정 원본 및 교육 번역 연결, 구조/독립 검수/과거 안전 자격, 역사적 회수·보류 시각 검증. v8 이하 거부. 실제 번역 텍스트는 합성 테스트뿐이며 운영 SQL 적용 금지.

## PHASE 05-7C3F3D2A — 언어별 독립 검수 자격
- safety_scenario_language_qualifications/events: 언어별 역량 증빙은 기존 현장·지표·계정별 안전 검수 자격의 정확한 ID에 종속된다. 11개 비한국어, 내부 증빙 참조번호와 종류(language_credential/documented_language_competency), 유효기간 최대 365일 및 상위 안전 자격 종료일 이내. 대상자 본인 등록, 다른 지정 owner의 승인/반려, owner 또는 본인 회수. 자기 승인 금지, admin 본인 목록만, 지정 owner 전체 현장 목록, 중앙 통제/활성 계정/현장 확인. 동일 ID 재접수, 동일 상위 자격·언어별 활성 승인 하나, 원본과 결정 이력 보존.
- 번역 승인/반려는 한국어 및 번역 작성자 제외, 현재 안전 자격뿐 아니라 해당 언어의 유효한 독립 승인 자격과 입력한 내부 증빙 참조의 정확한 일치 필요. localization event에 safety qualification_id 및 language_qualification_id 동시 고정. 언어 또는 안전 자격 회수/만료 시 기존 번역의 reviewEligible=false, 기존 이력은 유지. 현재 상태 계산이며 임시 계정 차단 해제에 따른 자동 복구를 영속 보류하는 기능은 별도 후속. 검수 자격 재등록은 새 ID이므로 기존 승인 이력을 자동 대체하지 않는다.
- scenario-language-qualifications GET/POST API 및 route/client, 기존 flags + PSI_ENTERPRISE_SCENARIO_LANGUAGE_ENABLED 기본 OFF, 서버 owner 결정 제한/최소 DTO. 실제 자격증 진위, 언어능력 자동 판정 및 번역 의미 동등성 자동 인증 아님. 승인 시 담당자의 실물 증빙 확인 필요. UI 및 번역 관리 API, 암호화 outbox/초안, 별도 영속 재검토·접수 감사 및 실제 근로자 배포는 미구현.
- recovery v10 30 tables: 언어 자격과 이벤트 원본 및 역사적 안전·언어 자격 연결, 독립 승인/유효기간/회수 검증. v9 이하 거부. 운영 DB 미적용.

## PHASE 05-7C3F3D2B1 — 언어 자격 관리자 UI 및 다국어 시나리오 API
- ScenarioLanguageQualificationPanel: 활성 현장과 본인 승인 안전 자격 선택, 11개 언어/증빙 유형/내부 참조/종료일 등록, 지정 owner 독립 승인·반려, owner/본인 회수. 목록에는 역사 상태와 현재 유효성 분리. 상위 안전 자격 목록의 승인/만료 정보는 조회 시점 후보이며 최종 판단은 서버. 실제 언어 능력 자동 인증 아님.
- scenario-language-qualification 별도 계정/기업/현장 hq-only encrypted outbox. 동일 등록/결정 요청 명시 저장 후 전송, 정확한 id/state ACK 이후 exact slot 삭제, 오류/오프라인/권한 변화 시 유지. 미제출 편집 초안·상태 변경 뒤 과거 접수 감사 복구는 미지원. 상위 이탈 guard 연결.
- scenario-localizations GET list/read 및 POST submit/approve/reject/revoke, 기존 flags+PSI_ENTERPRISE_SCENARIO_LOCALIZATIONS_ENABLED 기본 OFF. 서버 유도 기업 context, 정확한 site/release/scenario/dimension/sourceHash/rubricHash, bounded content와 DTO, 정답 필드 금지, 선택지 index 고정. utils/safetyScenarioLocalization.ts는 독립 구조 검증 및 canonical을 제공한 경우 기회 code/개수/선택지 개수 대조, 빈 번역 양식 생성. 서버 SQL은 실제 canonical 및 교육 번역 버전/독립 자격을 재검증한다. API는 실제 의미 동등성을 판정하지 않는다.
- UI 번역 작성·원문 비교·검수 및 암호화 제출/초안은 별도 후속. 실제 근로자 평가 배포·점수 없음. recovery v10 30 tables 유지.

## PHASE 05-7C3F3D2B2 — 다국어 시나리오 작성·비교 검수 화면
- 한국어 안전 시나리오 상세에서 별도 번역 작업 화면 열기/돌아가기, 원문과 번역을 모바일 세로/PC 2열 비교. 작업·구간·상황·문항·선택지 텍스트만 편집하며 code/index/개수와 기준 정답은 한국어 원본 고정. 11개 언어 및 동일 배포의 승인 교육 번역 선택, 원문 hash/번역 hash 확인, 구조 일치 검증. 번역 의미/난이도 직접 대조 확인 필요, 실제 평가 배포 비활성.
- 독립 검수 화면은 번역 작성자 제외 및 현재 본인 언어 자격(동일 지표·언어) 선택, 검수 확인 및 승인/반려/회수. 한국어 작성자 독립성, 안전/언어 자격·원본/교육번역 의존성 최종 판정은 SQL. 상세의 현재 검토 적격성은 조회 시점 기준, 자격/원본 회수 시 재조회 필요.
- scenario-localization 암호화 outbox(hq-only, 계정/기업/현장/배포 단위 1건, 저장 요청 내 정확한 scenario/source/rubric/translation hash 고정). 명시 저장 후 현재 의존성 재검증→전송→ACK id/state/hash 일치→서버 상세 재조회 및 정확한 원본/상태 비교→exact slot 삭제. 오류/권한/원본 변경/상태 변경/미확인 시 보관 유지. 다른 한국어 시나리오에 저장된 요청은 원래 상세에서 복원해야 함. 초안 수동 저장과 과거 접수 조회는 아직 미구현. 부모/자식 이탈 guard 연결. recovery v10 30 tables 유지.

## PHASE 05-7C3F3D2B3A — 다국어 미제출 초안 암호화 보관
- scenario-localization-draft 별도 hq-only encrypted outbox: 계정·기업·현장·배포 단위 1건(제출 요청과 분리), payload에 정확한 한국어 시나리오 UUID/지표/source hash/rubric hash 및 언어·승인 교육 번역 UUID/hash 고정. 미완성 텍스트 허용하되 문항 code/선택지 index/개수 고정 및 길이·50KB 상한, 별도 정답 필드 금지.
- 명시 저장만 제공, 자동 제출·자동 덮어쓰기 없음. 복원 시 복구 암호·정확한 scope·한국어 원본 구조·서버 현재 canonicalCurrent 및 승인 교육 번역 ID/언어/hash 대조. 원본 보류/회수/변경·권한 상실·오프라인·암호 오류 시 암호화 자료 보존. 새 초안 저장은 이전 초안 명시 삭제 이후 가능. 저장 후 편집이 달라지면 기존 초안과 불일치 상태를 표시하며, 복원 또는 명시 삭제 전 신규 제출 차단. 동일 checkpoint에 한해 정확한 제출 요청 암호화 저장 완료 후 해당 draft slot 삭제하고 전송; 전송 실패 시 제출 outbox 보존. 동일 배포의 다른 시나리오 초안은 원래 상세에서만 복원/삭제 가능. 브라우저 데이터 삭제·기기 분실·암호 분실 복구 불가.
- 별도 초안은 서버 데이터 변경/평가 배포/점수 산정이 아님. recovery v10 30개 테이블 유지. 과거 동일 접수 감사 및 번역 영속 재검토는 후속.


## PHASE 05-7C6A — 근로자 시나리오 응답 검증 계약 (2026-12-11 KST)
- C5D3H 통합판 c6428c5의 합성 기술검증 6 workflows/13 jobs PASS 및 Node 증빙 검증기 14/14 PASS를 전제로 다음 개발 준비. 실제 운영 승인 아님.
- lib/server/scenarioAssessmentDraft.ts는 기존 safety-scenario-v1-pilot canonical rubric과 고정 순서의 다국어 localization에 대한 순수 검증 모듈이다. 입력된 정본·언어 자료의 구조 검증 뒤 작업/구간/상황 및 기회 code/prompt/선택지 index/text만 새 객체로 투영한다. correctIndex, criterion, expectedAction, sourceRef 및 내부 식별자/해시/점수 필드를 투영하지 않는다. 한국어는 정본, 비한국어는 해당 자료만 사용하며 fallback 금지. 12개 언어의 구조 시험은 합성 문자열이며 의미 동등성/답이 노출되지 않는 문항 텍스트는 독립 검수 필요.
- 별도 draft 계약은 후보 UUID, 개인 언어 선택 receipt UUID, snapshot/source/rubric hash, 언어 및 정확한 localization/translation ID/hash의 version pin을 trusted expectedPin과 비교한다. pin 값의 형식·동일성 검증일 뿐 실제 DB 원본 hash/언어/receipt 소유권 검증 아님. JSONB hash 재계산과 실제 인증/기업/현장/계정 revision, 승인/회수/hold/중앙 통제는 후속 SQL에서 tenant lock 아래 검증.
- 선택 응답은 code/state:selected/index, 명시 응답 거절은 code/state:declined, 작성되지 않은 문항은 별도 missingCodes로 분리. 미작성·거절을 오답/0점·위험 무인지로 해석하지 않는다. 중복/알 수 없는 문항/선택지 범위/추가 점수·신원 필드 거부. 입력 순서와 무관하게 승인된 문항 순서로 재구성. readyForReview는 모든 문항에 명시 상태가 있다는 뜻이며 제출/교육이수/실제 현장 행동을 뜻하지 않는다. 명시 거절 사유나 건강/국적 정보는 수집하지 않는다.
- **자기규율 5단계(위험작업→위험요소→등급→안전조치→안전실천 약속) 원본과 선택형 판단 시나리오를 별도 유지한다.** 선택형 문항은 위험인지·중지/보고 판단 근거 후보에 한정. 실제 조치·보호구·보고·작업중지 행동에는 별도 현장 관찰 기회/관찰자/시각/독립 확인이 필요. 기존 교육이해도 quiz와도 혼합 집계 금지. language receipt는 단지 언어 선택 사실.
- 현 모듈은 route/SQL/UI 미연결, assessmentEnabled=false 고정, 서버 저장·평가 시간 개시·점수 산정 없음. 기존 QR은 startsAt 이전에만 유효하며 이후 평가 접근 토큰으로 사용하지 않는다. 후속 실제 pilot은 독립 승인된 개시/종료/접근 모델, 명시 본인 언어 선택 원본, exact pin, 1인 1회 또는 재응답 정책, 고정 분모·결측·이의제기/보존 승인, 별도 암호화 원본/접수 복구, V20 후보 inventory를 먼저 설계해야 한다. 현재 V19 39 tables 변경 없음. 모든 지표 기존 상태 유지, 총점·순위 금지. 


## PHASE 05-7C6B — 별도 평가 접근 및 시간 검증 후보
- 기존 시작 전 개인 QR은 그대로 유지한다. 새로운 접근 후보는 다른 opaque UUID이며 QR UUID, 언어 선택 receipt 자체 또는 JWT만으로 평가 권한을 부여하지 않는다.
- 격리 proposal `supabase/proposals/psi_enterprise_scenario_assessment_access_design.sql`: 정확한 기업·현장·배포·후보·근로자·snapshot hash 및 본인의 언어 receipt, 지정 요청자와 독립 기업 owner 승인자, 요청/승인시각, 고정 시작/종료를 묶은 후보 테이블. 한 근로자·배포 후보당 1행의 보수적 설계. 후보 승인 이전의 명시 선택, 최신 언어 receipt만 인정하며 동일 시각 복수 선택도 차단. 언어 변경 시 이전 후보는 불인정; 새 승인/후보 교체·이의제기 정책과 append-only 계보는 후속 설계가 필요하다. 현재 withdrawn 필드는 합성 반례용이며 실제 변경 RPC는 없다.
- 비공개 invoker 검증 함수는 동일 tenant advisory lock, 기존 historical receipt의 현재 본인 identity 및 과거 무결성, 현재 cohort/교육 배포/자료·검수자 자격·승인·회수·hold 및 snapshot 검사를 재사용한다. 시작 전 QR의 자연 만료는 별개이며 QR 회수는 보수적으로 신규 평가 후보도 차단한다. 요청자 및 독립 승인자의 현재 지정 권한·활성 Auth·중앙 차단 확인. 평가 구간 [startsAt, endsAt), 종료 포함 금지; real-clock entry와 격리된 private synthetic-clock helper 구분. 기존 worker preview proof의 검증 본문을 별도 함수로 복제하였으므로 후속 공통화 및 drift test 필요. 실제 시스템 시간 경과/장기 세션/권한 변경 동시성 검증은 미완료.
- 결과 design_only/assessmentEnabled=false 및 언어·지표·기간만. 문항/답안/정답/개인정보/권한 토큰 반환 없음. public wrapper 없음, anon/authenticated/service_role 직접 table/function 권한 모두 revoke, RLS force. 승인행은 격리 테스트 관리자만 seed하며 실제 승인/발급/회수 API는 없다. 신규 SQL을 운영 DB에 설치하지 않는다.
- PGlite 테스트의 savepoint 안에서만 신규 테이블 및 함수 설치, synthetic time 시작·종료 경계, 이전 QR/타인/직접 권한·잘못된 receipt/snapshot/회수/승인자 권한 상실 반례 실행 후 전부 rollback. 따라서 기존 V19 39 tables 및 기존 운영/복구 계약 불변. 실제 도입 시 별도 V20 이상(신규 접근/결정/회수/감사/응답 테이블 수에 맞춰 버전 확정) 및 백업/복원 검증 필수.
- 지표의 실제 계산, 답안 영속화, 실천행동 관찰, 개인 점수·순위·총점과 평가 활성화는 이 단계에서 구현하지 않음. 신규 SQL CI 결과는 미확정.


## PHASE 05-7C6B2 — 독립 평가 접근 요청·결정 계보 (2026-12-12 KST)
- 신규 격리 proposal `psi_enterprise_scenario_assessment_lifecycle_design.sql`은 C6B 접근 검증의 후속 후보이며 두 비공개 테이블을 추가한다: immutable 요청 원본과 append-only 승인/회수 이벤트. 요청 UUID·이벤트 UUID 별도, 정확한 원본 재요청만 역사적 접수 반환; 다른 범위·행위·사유·작성자의 UUID 재사용은 거부. 회수 이후 과거 승인 ACK 재확인은 신규 승인 또는 현재 접근이 아니다.
- 지정 owner/admin이 최신 본인 언어 receipt를 기반으로 요청하고 별도 지정 owner가 독립 승인. 실제 기존 관리자 권한과 전체 배포 snapshot 재계산, 언어 receipt의 historical integrity, QR 회수 및 최신 언어, 승인·hold·회수·중앙 통제·기간을 tenant advisory lock 안에서 확인. 요청자 권한도 승인 시 다시 확인. owner 본인 요청의 자기 승인 금지. 시작 전 요청/승인만 가능, owner 회수는 시작 후에도 가능. 회수는 terminal; 별도 시도 UUID로 재승인 불가.
- 새 언어 선택 발생 시 기존 승인 접근은 즉시 부적격. 이전 후보를 명시 회수하고 더 나중의 언어 receipt를 고정한 새 요청만 허용, 하나의 root 및 각 이전 후보 하나의 successor, 동일 scope FK. 동일 receipt 재승인/분기/이전 후보 되살리기 금지(보수적 설계, 운영 정책 미승인). 회수와 같은 언어의 신규 선택도 새 receipt가 필요. 새 배포 후보는 별도 scope이며 실제 1인 응답 정책은 후속.
- event-derived proof는 독립 승인 event 및 최신 tip/직전 predecessor 회수·시간·새 receipt를 확인 후 C6B의 현재 근로자/전체 자료 검사 로직을 재사용한 별도 함수로 검증한다. 기존 mutable design 테이블에 행을 새로 넣거나 수정하지 않음. 전체 조상 계보의 독립 역사 검증 및 공통 proof 중복 제거는 후속. 실제 승인 당시 관리자 역할/권한을 독립 역사 자료로 재구성하는 기능은 아직 없음.
- 신규 함수는 private invoker, 모든 API role에 직접 실행/테이블 접근 권한 없음, force RLS, public wrapper/API/UI 미연결. fixture의 privileged role에서 명시 auth.uid claim으로 실제 내부 SQL 명령을 시험하고 rollback한다. 권한 있는 DB owner의 직접 변경까지 물리적으로 방지한다는 의미는 아니다. 기존 V19 39 tables에는 신규 후보를 추가하지 않음. V20+ inventory, 실제 별도 DB 복원, native 동시성 및 실제 시계 검증은 별도 필수. assessmentEnabled=false, 응답/점수/순위/총점 없음.


## PHASE 05-7C6B3 — 전체 승인 계보·공통 검증·동시성 보강 (2026-12-12 KST)
- `scenario_assessment_history_at`는 각 요청 및 독립 승인 시각에 고정 언어 receipt가 최신이었는지, 기존 historical receipt/material integrity, QR/배포/교육 회수·hold·계정 revision 변경 시각을 대조한다. 이후 정상적으로 발생한 변경 자체는 과거 승인 원본을 무효로 보지 않는다. 실제 과거 관리자 역할, Auth 상태 및 중앙 차단의 독립 역사 기록은 아직 없어 역사적 권한 전체를 증명한다고 주장하지 않는다.
- `scenario_assessment_lineage_integrity`는 현재 tip에서 root까지 최대 128행을 모두 확인한다. 동일 기업·현장·배포·후보·근로자·snapshot/기간, receipt 소유범위, 요청/승인/회수 시각·revision·행위·worker/요청자/독립 승인자 분리, 이전 회수 후 교체·더 나중 receipt, 누락·cycle·분리된 계보를 검증한다. 128행은 보수적 파일럿 처리 상한이며 운영 정책 미승인. 교체 전 127행 이하, 신규 승인 및 접근은 128행 이하. 손상된 계보는 신규 승인·교체·접근에 사용하지 않고 안전상 회수는 가능. 과거 exact ACK 재조회는 현재 적격성 검증과 별도.
- C6B 및 C6B2 접근 후보의 중복된 현재 worker/manager/자료/pin 검증을 private invoker `scenario_assessment_current_evidence`로 통합. 기존 시작 전 QR/preview SQL은 변경하지 않는다. 두 시간 구간의 전체 후보 검증 본문 공통화와 drift gate는 후속.
- 격리 PGlite 3세대 승인 계보, 최조상 hash·요청자·승인/회수 actor·회수 시각 변조, 누락 event·cycle·순회 한계 및 API role 직접 접근 차단 시험. 기존 native matrix의 approval_first/selection_mutation_first (account/release, 4 jobs)에 실제 두 DB 세션+monitor를 이용한 승인 vs account/release mutation rollback, approval-first commit 및 mutation rollback, language-first commit vs revoke, stale approval zero events, terminal revoke-first commit 시험 추가. 별도 V19 restore job은 기존 39 tables 유지. 신규 시험 결과 미확정이며 실제 평가 시간이 도래한 real-clock access 및 account/release mutation-first commit vs pending lifecycle approval은 후속 검증.
- V20 이상은 immutable requests/decisions를 대상으로 별도 복구 설계와 실제 restore 필요. 임시 C6B mutable design table은 복구 운영 원본 대상으로 확정하지 않는다. 현재 신규 SQL은 private proposal, 운영 DB 설치/실제 발급/평가 응답/점수/순위/총점/활성화 금지.


## PHASE 05-7C6B4 — V20 평가 접근 원본 복구 후보 (2026-12-12 KST)
- V19 39개 테이블 및 모든 기존 검증 조건 보존. V20은 immutable requests와 append-only decisions 2개를 추가한 41개 테이블로 별도 명시적 버전. decisions는 request FK를 통해 정확한 tenant에 속하는 행만 집계. 임시 C6B mutable design은 목록 대상 제외(합성 schema 의존성으로는 존재하되 0행 유지). 새 V20 exporter는 V19와 동일 repeatable-read read-only transaction, 기존 전체 근거 검증 후 각 scope의 유일한 tip 및 최대 128행 lineage 전체 검증, 누락/cycle/분리/조상 손상 거부, 100000행 상한. 별도 SQL을 사용하며 offline parity test가 V19 본문과 기존 39개 표현식의 일치를 강제한다.
- compare-safety는 기존 strict V19만 허용, compare-safety-v20은 strict 20 및 정확한 41개 이름/건수/digest만 허용. 혼합 버전·누락·중복·변조 거부, 독립 source/restore inventory hash pin 필수. offline verifier의 databaseRestoreVerified=false는 그대로 유지.
- 동일 합성 PostgreSQL 16 native restore job에서 실제 언어 receipt 및 독립 관리자 명령으로 2세대 requests와 3 decisions 생성 후 QR 회수, 원본 V19/V20 별도 export→동일 pg_dump→별도 빈 DB pg_restore→V19 및 V20 각각 비교. V20 lineage/ACL/RLS 및 빈 C6B prototype 확인. 복원 DB에서 최신 approve 삭제(합법적 pending처럼 보일 수 있으므로 독립 source 비교로 탐지), 조상 revoke 시각 변조(exporter 자체 거부), source와 dump 불변 확인. 이후 이미 손상된 합성 복원 DB에서 lifecycle dependent rows만 제거하고 기존 V19 receipt 삭제·위변조 시험을 그대로 실행한다. 운영 원본에 삭제 수행 없음.
- 최신 운영 승인 증빙 검증기는 기존 marker에 V20 restore 3개와 native lifecycle 4 jobs의 marker를 추가 요구한다. V20 검증기/restore 신규 CI 및 실제 실행 결과 미확정. 이전 SHA의 성공을 신규 V20 성공으로 인정하지 않는다. 실제 별도 Supabase 프로젝트/Storage/Auth restore, 과거 관리자 권한 역사적 독립 증거, 실제 평가시간 경계·mutation-first commit vs pending lifecycle approval, preview/assessment proof drift 및 응답 영속화는 후속. 운영 DB 설치·평가 활성화·점수/순위/총점 산정 금지.


## PHASE 05-7C6B5 — V20 복원 검증 및 실제 시간·변경 선행 시험 (2026-12-12 KST)
- 기준 a03a944에서 PostgreSQL 16 실제 별도 DB dump/restore V19 39 및 V20 41 tables 일치, 2 immutable requests/3 decisions, historical lineage/forced RLS/API denial, 최신 승인 삭제/조상 회수시각 위변조 거부 및 원본/dump 불변의 로그 확인. Offline package 8/8, evidence evaluator 16/16, release 338 files/2349 tests PASS. 동일 SHA의 전사 통합검증은 취소되어 전체 기술 승인 판정은 아직 blocked.
- 기존 selection_mutation_first 2 jobs에서 최신 언어 receipt와 terminal predecessor에 연결된 실제 pending lifecycle request를 만들고, account/release mutation이 tenant lock을 잡은 상태에서 근로자 선택 및 독립 승인 요청을 별도 실제 세션으로 대기시킨다. mutation commit 후 selection 42501, approval 40001, 신규 decision 0행, 기존 pending request 1행 보존을 검사한다. 현재 소스 신규 CI 미확정.
- 별도 native-assessment-real-clock job: 실제 DB clock +9초 개시/+14초 종료의 합성 짧은 승인구간, 실제 preflight/승인/QR/언어 receipt/독립 lifecycle 승인으로 fixture 구성, QR 자연 만료와 실제 pg_sleep 시간 경과 확인. 개시 전 preview only/평가 unavailable, 구간 내 preview unavailable/별도 lifecycle design_only, 종료 후 모두 unavailable, 본인 historical receipt 유지. synthetic clock argument는 전달하지 않고 실제 private real-clock entry 호출. 운영 기간 정책이 아니며 테스트 전용. 종료 경계 경쟁(검증 호출이 잠금 대기 중 종료시각을 넘기는 경우)은 후속 추가 검증.
- 기존 preview 후보 proof와 assessment 후보 proof의 SQL 본문을 직접 비교한 결과, 명시된 함수명·권한·시간 조건·결과 상태 차이만 존재함을 확인. parity regression으로 고정하며 실제 공통 함수 추출은 운영 접근 변화 위험 때문에 별도 단계에서 실시.
- 정확 SHA 승인 증빙에 8 native jobs(기존 6 matrix+restore+real-clock), 신규 clock marker 및 mutation-first 2 marker 요구. evaluator 18개 로직 시험 별도 JS 실행 PASS(전체 Node CLI 및 새 CI 미확정).
- 응답 저장 준비: 먼저 본인 current lifecycle tip의 독립 승인, 실제 window, exact receipt/version pin, 현재 권한/자료 증거 검증을 저장 transaction 내부에서 재수행하고 원본·접수증을 분리할 것. 동일 요청 UUID 정확 재시도만 기존 receipt 확인, 내용이 다르면 conflict, 한 배포 후보·근로자당 첫 확정 응답만 허용하는 보수적 후보(실제 정책 승인 필요). 선택/명시 거절/미작성 분리, 미작성 차단 또는 별도 결측 기록 정책을 명시하고, 종료·권한회수 뒤에는 신규 쓰기 금지, 정확 historical confirmation은 현재 본인 확인과 원본 검증을 별도 수행. 재응답/이의제기/보존 기간/관리자 접근 정책 및 V21+ 복구 대상 수는 추가 검토. 아직 응답 table/RPC/API/UI/score/실제 평가 활성화 없음.


## PHASE 05-7C6B6 / C6C1 — 평가 응답 원본·정확 접수 후보 (2026-12-12 KST)
- 기준 71caab5의 동일 SHA 6 CI 전체 PASS, release 339 files/2350 tests, native 8/8 jobs, recovery evidence evaluator 18/18 PASS. Native real clock, account/release mutation-first commit 및 V20 restore 실제 marker 확인.
- 신규 private proposal `psi_enterprise_scenario_assessment_response_design.sql`: immutable responses 1 table, request UUID PK, 동일 기업/배포/후보/근로자당 확정 원본 1건 unique, exact 승인 request FK 및 language receipt FK. 본인/계정 revision/범위/시각은 DB에서 파생하고, caller가 제출하는 자료 pin은 server-derived pin과 동일할 때만 허용. 실제 current lifecycle real-clock proof와 tenant lock을 같은 transaction에서 재검증. 원문 rubric의 승인된 문항 수·code·선택지 범위 및 정확 key set, 중복/미작성/추가 필드 차단. 선택/명시 declined만 완전한 원본으로 인정하며 canonical 순서 정규화, 전 문항 declined도 오답이나 미이수로 판정하지 않음. 미작성은 제출 불가한 draft 상태. 1건 정책은 사용자/책임자 승인 전 보수적 후보.
- 서버 SHA-256은 canonical PostgreSQL JSONB representation의 pin/requestId/decisions에 대해 계산. 동일 UUID+동일 정규화 원본 재시도는 현재 적격시간 안에서만 원래 ACK; 다른 내용/새 UUID의 추가 저장은 conflict. SHA-256은 독립적인 원본 inventory와 결합할 때 변조 검증 근거이며 DB owner의 원본+해시 동시 변조에 대한 서명은 아님. 종료 직전 재검증, 늦은 insert/replay에는 예외로 statement rollback. 외부 transaction이 commit을 늦출 수 있는 한계 및 운영 정책 별도 검토.
- 별도 read-only receipt는 기존 언어 receipt의 현재 본인 identity/site/계정 revision 확인과 원본 요청·승인·자료·언어·회수시각·응답 digest 역사 검증 후 최소 상태/UUID/hash/시각만 반환. 종료 또는 정상적인 사후 회수 뒤에도 역사적 접수 확인 가능, 신규 저장은 불가. digest 없는 lost ACK의 경우 exact 원본 pin/decisions로 서버 digest 재구성 후 동일 receipt gate 실행. 원본을 재작성하거나 신규 UUID를 생성하지 않음. 관리자 직접 원본 조회나 개인 평가 결과 조회는 없음.
- 실제 native real-clock job의 짧은 합성 구간을 +9초 시작/+19초 종료로 조정하고 유효/무효 원본, 동일 UUID replay/conflict, 다른 UUID 추가 등록 거부, 정확 receipt 및 lost ACK, 타인/직접 API role 거부, 실제 tenant lock 대기 중 종료 경과 시 access 및 write unavailable, 정상 사후 회수와 backdated revoke/hash tamper 반례를 추가. PGlite savepoint의 두 문항 합성 rubric으로 선택/declined/미작성/중복/범위/추가 필드 및 pre-start 원본 0행 검증. 신규 CI 실행 결과 미확정.
- 승인 증빙 evaluator는 기존 8 native jobs 유지하며 response storage/expiry lock crossing marker 2개 추가, 20개 로직 시험 별도 JS 실행 PASS. 아직 V21+ inventory 및 실제 복원에는 새 응답 테이블을 연결하지 않았다(V20 41 tables 유지). 원어민 의미 검수, 과거 관리자 권한 독립 증거, 응답 원본 보존/이의제기/재평가 정책, client 암호화 outbox와 접근권한/API/UI, V21+ 복구는 후속. 운영 평가 활성화·실제 응답 수집·점수/순위/총점 금지. 안전행동 관찰 및 자기규율 5단계와 선택형 시나리오 판단의 구분 유지.


## PHASE 05-7C6C2F — 승인 당시 권한 관측 증빙 후보 (2026-12-12 KST)
- 신규 격리 authority witness proposal은 기존 승인 명령의 transaction에서 실제 권한을 다시 조회하여 요청자, 독립 승인자, 승인 당시 요청자, 회수 담당자의 역할 및 검증 상태를 해당 operation ID/tenant/site/time에 결합하고 최소 메타데이터와 digest를 보존한다. 사후 역할 변경은 당시 관측 기록을 덮어쓰지 않는다. 직접 API 접근 및 과거 backfill 금지. 기존 V21은 변경하지 않는다.
- 현재는 transaction-time 관측 증빙이며 과거 관리자 역할 이력을 독립적으로 재구성하는 원장/외부 서명은 아니다. 신규 V22 inventory·physical restore·lineage gate 연결 및 관리자 변경 원장, 개인정보 보존·삭제 정책 확정 필요. 신규 native 시험/CI 결과 미확정. 실제 운영 적용·평가 활성화·점수·순위 금지.


## PHASE 05-7C6C2G — V22 권한 증빙 복구 후보 (2026-12-12 KST)
- 기준 203526e 동일 SHA 6 CI/18 native jobs/2350 tests/10+35 offline tests PASS. V22는 기존 V21 42개 목록에 권한 증빙 1개 추가, 43개 엄격 버전. 원본과 독립 pin 비교 및 전체 승인 계보 증빙, tenant/site, count, full row digest 검증. 기존 V19~V21 및 운영 runtime 경로 불변. 실제 복원 합성 fixture는 2 requests/3 decisions/7 authority witnesses/1 assessment response를 사용하고 누락/변조/정상형 역할+digest 동시 변경의 반례를 요구한다. 신규 CI 미확정. 독립 권한 변경 사건 원장, runtime gate, 보존/삭제 정책, 외부 증명, 암호화 outbox/API/UI 후속. 운영 활성화 금지.


## PHASE 05-7C6C2H — V22 엄격 runtime 후보 (2026-12-12 KST)
- 기준 302fa77 V22 43개 table/7 witnesses 실복원 및 6 CI/18 native jobs/2350 tests/12+38 offline tests PASS. 별도 opt-in private proposal psi_enterprise_scenario_authority_runtime_design.sql은 기존 lifecycle/access/response integrity를 권한 증빙 전체 계보와 연결한다. 신규 승인 및 후속 요청, 현재 접근/쓰기, 과거 원본 확인에서 증빙 무결성을 요구하며 새 회수 자체는 차단하지 않는다. 기존 SQL 본문 parity 유지, 기존 V21 경로와 운영판 미변경.
- 실제 합성 interval과 2-generation lineage에서 누락/변조 증빙으로 신규 쓰기 및 잘못된 접수 확인을 차단하고 원본을 보존하는 시험 추가. 독립 역할 원장/외부 서명/운영 정책/암호화 outbox/API/UI는 후속. 신규 CI 미확정.


## PHASE 05-7C6C2I — 암호화 평가 응답 임시보관 후보
- 기존 안전 보관함 암호화·slot CAS 재사용, 본인+후보별 독립 scope, 동일 후보 후속 grant도 unresolved slot을 덮어쓰지 못함. strict exact pin/explicit decisions, approved opportunity count/order/range, fresh proof; 오프라인 저장은 이미 확보한 짧은 proof 기반 임시보관일 뿐 접수 아님. DB real clock/current authority remains authoritative. 별도 exact historical receipt 확인 후 slot/payload match cleanup, 불명확/실패/변조는 보존. API/UI/자동 재전송 미연결, 실제 데이터 없음. 합성 browser/단위 시험 추가, CI 미확정. 독립 관리자 변경 이력·보존 삭제 정책 및 실제 단말 검증 후속.


## PHASE 05-7C6C2J — 평가 응답 전송 경계 후보
- 기존 strict V22 private DB 함수에 연결하는 최소 proof/write/receipt 명령, 본인 인증/현재 시각/자료 pin/선택지 수만 proof에 포함하고 정답·점수·관리자 내부정보 미포함. 신규 API 공개 없음. explicit retry is receipt-first, same candidate Web Locks, exact stored payload and fresh proof before new write, lost ACK receipt-only recovery and guard/CAS cleanup. Browser test transport mocked, actual SQL verified separately in CI. 신규 CI 미확정. 관리자 변경 원장/보존 정책/실제 HTTP/API/UI/device verification 후속.


## PHASE 05-7C6C2K — Preview HTTP pilot boundary (candidate only)
- Separate server-only Preview gate, prerequisite flags, write kill switch and DB per-grant authenticated permit. Public invoker delegates to narrow private definer; private schema must remain non-exposed. DB empty allowlist and expiry deny by default. Server flags are NOT a direct RPC kill switch; disable DB write permissions too. Receipt recovery remains separate and requires authorized permit. No real SQL/API deployment, actual identity provider/advisor or UI testing. No real assessment activation, scores/rank changes. V22 recovery unchanged; future recovery must explicitly handle pilot permit deny-by-default or new inventory version. New CI unconfirmed.


## PHASE 05-7C6C2L — 승인자료 표시 전용 계약 및 문항 UI 후보
- e329fec native 18/18, offline 13+44 PASS; release ESM import 오류로 실패(단위시험 미실행), 명시 .js 경로 및 browser alias 시정. 신규 material action은 정확한 pin 및 승인 언어 자료의 표시용 문장만 제공, 정답/채점기준 제외, permit/권한/시간 확인. 신규 독립 한 문항 UI와 draft validator는 응답 없음/명시적 거절/선택 구분. 실제 근로자 경로 마운트와 전송 controller/다국어 copy는 후속. 신규 CI 미확정, 운영 변경 없음.


## PHASE 05-7C6C2M — 근로자 평가 전 과정 독립 화면 후보
- 9d62049 release 2364/2364, native 18/18, offline 13+46 PASS; outbox browser import 경로 불일치 FAIL, .js 경로 통일 시정. 신규 독립 패널은 명시 자료 확인→한 문항 응답→암호화 기기 저장(미접수)→별도 exact receipt/retry. 계정·화면·네트워크·timeout guard, 원본 슬롯 보존, 12개 언어 UI chrome 초안. 합성 브라우저 full panel/viewport 시험 추가, 신규 CI 미확정. 운영 route 및 grant discovery 미연결, 실제 Supabase/Auth/실단말/원어민/관리자 승인 별도.


## PHASE 05-7C6C2N — 개인 평가 승인 조회·접근 경로 후보
- 1e2ac84 browser outbox/full panel, native 18/18, offline 13+47 PASS; Release TS2322 key 속성 실패 시정. 승인된 QR locator 전용 경로, verified self discovery, DB exact historical/current proof and permit expiry, HTTP write gate, receipt-only mode; one latest permit only and no account enumeration. Preview-only server and default-off client flag; no real activation. New synthetic route component, native and API tests; CI unconfirmed. Actual login integration, independent authority history, permit retention/restore remain separate.

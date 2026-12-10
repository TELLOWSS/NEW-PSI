# NEW-PSI ENTERPRISE — 전사 운영체계 개발기획 및 릴리스 게이트
기준: 2026-12-10 / main 321944a28951bf7e3837ab1109fbf047267453f5. 기존 NEXUS V10.5, 현장 카메라, QR 교육, 사고 DB, 증빙 업무함 보존.
상태: 개발 브랜치 착수. 운영 DB 및 Production 변경 금지. 아래 단계는 완료 상태가 아닌 개발 계획이다.

## 목표 및 권한
- WORKER: 현장별 유효 QR 및 다국어 평가·교육 참여, 본인 최소 정보.
- FIELD: 개인 계정에 서버가 배정한 현장만 조회/작성, 장비 사용전 점검·조치·재점검·교육·사고 보고.
- HQ: 기업 내 승인된 현장 개설·개인 계정 초대·소속 배정·회수, 본사 검토·보완·순회·교육. 자체 제출 승인 금지.
- EXECUTIVE: 승인·집계 및 미결 위험/전송 누락 표시, 원본 접근은 명시 정책, 경영 의사결정 이력.
- CREATOR: 시스템 운영자. 일반 사용자와 분리된 개인 계정, 별도 인증 및 MFA, 평시 진단 최소권한. 기업 단위 긴급 권한은 사유/사건번호/범위/만료/독립 승인 및 감사기록, 최대 60분을 제안. 권한 정지·기능 차단·유지보수·백업/복구·배포 롤백은 허가된 서버 액션으로만. 법정 기록·감사로그 삭제/변조, 승인자 사칭, 인증 우회 및 서비스키 브라우저 노출 금지. 긴급 가동중지는 실물 작업중지 및 현장 비상 연락을 대체하지 않는다.

## 단계 및 완료 기준
### P0-1 증빙 무결성 (착수)
현장 장비 신규/보완 사진 필수, 합성 SVG 실증빙 제출 방지, 기록 60건 잘림 제거, 저장 실패 명시, 로컬 임시저장과 서버 접수 구분. 데모 데이터는 별도 경로/명확한 표시. 서버 미연결 큐는 미전송 보존.
검증: 사진 없이 등록 불가, 저장 실패 시 완료 표시 없음, 61건 이상 보존, 기존 기록 및 시연 테스트 회귀, 서버 ACK 없이 큐 완료 금지.
### P0-2 기업/현장/개인 계정
기존 tenant identity 및 role_handoff SQL 선행 검증; HQ 전용 현장/계정센터, 개인 초대(임시 비밀번호 대신 안전한 활성화 링크 또는 강제 최초 변경), 중복 방지, 소속 이력, 준공 보존. 실계정 생성은 운영 승인 후. 서버가 tenant_id/site_id/user_id 결정; 모든 API/RLS/Storage 및 오프라인 캐시 격리, 권한 회수 즉시 적용.
검증: A/B 현장 및 타기업 간 직접 API 요청·파일 URL·캐시·검색·보고서 교차 접근 차단, 권한 회수/재로그인.
### P0-3 장비 증빙 실제 전송
비공개 원본 저장소 + 압축 미리보기 분리, 서버 발급 ID, 원본 해시/작성자/촬영 및 접수 시각, 재상신 불변 이력, 멱등키·오프라인 재시도·서버 ACK. 본사 적합 확인/보완은 본사 권한·서버 상태 검증. 경영진 보고 데이터 provenance. 기존 로컬 기록은 별도 승인된 이관 절차로, 출처 불명은 격리.
검증: 서로 다른 단말 FIELD 등록→HQ 수신→보완→재상신→보고, 오프라인 복귀/중복/용량 실패, 원본 복구.
### P0-4 CREATOR 안전기반 및 비상 통제센터
개별 서버 액션 allowlist, 권한 범위와 회사 동의/승인, MFA 재인증, 세션 자동 만료, 업무 중단 최소화 및 감사기록. 읽기 진단 먼저, 유지보수/계정 차단/기능 차단 다음, 복구/롤백은 변경 전 스냅샷과 이중 확인. 실제 비상 접근권 부여는 운영 승인과 별도 검증 전 비활성.
검증: 평시/만료/취소/잘못된 범위 차단, creator 아닌 사용자 차단, 로그 불변, 비상 기능 작동/복원, 권한 승격 경로 차단.
### P1 역할별 UX
통합 로그인 뒤 서버 권한에 맞춰 FIELD/HQ/EXECUTIVE/CREATOR 진입. FIELD 모바일 6개 핵심 메뉴 및 장비점검 1탭, HQ 개설·계정·검토, EXECUTIVE NEXUS BI, CREATOR 진단/비상. 구 사용자 화면 프리셋은 시연 전용으로 격리; 계정 표시/비밀번호 변경/로그아웃. PC와 모바일 독립 최적화. 업무화면 수동 역할 변경 및 임의 현장 선택 제거(정당한 복수 배정 제외).
### P2 전사 검증·전환
격리 Supabase 및 테스트 계정 2기업 2현장 이상, 15현장 부하·다국어·모바일 현장 실기기·백업 복구·장애 대응 테스트. 기존 운영 데이터 백업, 비파괴 마이그레이션/롤백 계획, CI/Preview 통과 및 운영 승인 후 순차 전환. Production 배포 전 책임자 검토. 기존 기능과 데이터 삭제 금지.

## 추적 및 운영 메모
- 코드만 있는 SQL, 환경변수, 시뮬레이션 및 운영 적용을 구분한다.
- 브라우저 로컬 저장을 법정 증빙 또는 본사 서버 수신으로 표현하지 않는다.
- 403으로 Vercel 환경변수 조회 실패; 실계정 및 운영 DB 상태 미확인.
- 브랜치별 PR, 테스트 결과, 제한 사항 및 다음 단계 기록. 운영판 반영은 별도 검증 게이트.

## 2026-12-10 후속 인계 — PHASE 01 검증 및 보완
- PR #272 최초 CI: 단위 2192/2194 통과. 실패 2건은 window.localStorage 테스트 fixture 누락; 실제 브라우저 Storage 계약으로 보완. 전사 브라우저 10/11 통과; 통합 교육 허브의 A4 탭 진입 및 embedded studio selector 수정. 재검증 필요.
- 오프라인 큐 200건 자동 절단 제거, 동일 현장 ID 기준 중복 제한, 충돌 해결안은 서버 ACK 전 pending 유지. 동일 로컬 해결안의 재충돌 검출 방지, 저장 실패 시 기존 영속 큐 유지 및 장비 화면 오류 표시.
- 사진/큐 저장 용량 오류, 205건 대기 보존 및 미접수 충돌 해결 회귀 테스트 추가. 사진과 큐는 아직 별도 로컬 저장이므로 원자적 서버 저장이 아님; 실패한 큐의 복구/재등록, 원본 보존/ACK 및 모든 시연 경로 격리는 후속 검증 필요.
- 현장/계정 관리 P0-2 착수 전: 기존 tenantAuth의 user-scoped 인증 경계를 유지하고, 역할별 DB 할당 및 현장 RLS를 격리 환경에서 먼저 검증. 운영 DB 및 실계정 변경 금지. 최신 CI 및 Preview, 브라우저 회귀 확인 전 main 병합 금지.

## 2026-12-10 후속 인계 — P0-2 본사 현장·계정 관리 후보
- 직전 516bd9e CI TypeScript 오류: NexusHqCommandWorkbench의 큐 저장 결과 참조 위치 오류(본사 검토 핸들러) 확인. 실제 재상신 핸들러로 이동(cebeadf); 최신 CI 재검증 필요.
- 전용 진입: /saas/access?workspace=site-admin (개인 기업 로그인, owner/admin + 명시적 provisioner 권한). 일반 기업계정 화면과 기존 role-handoff를 변경하지 않는다. API resource=site-admin; PSI_ENTERPRISE_SITE_ADMIN_ENABLED 기본 비활성.
- 후보 SQL: supabase/proposals/psi_enterprise_site_admin_pilot.sql. 기존 tenant identity, role_handoff site identity, role_handoff SQL을 전제로 한다. 현장 개설(고유 UUID 및 이름 중복 방지), 기존 활성 기업계정의 현장 역할 배정/회수, 변경 사유 및 행위자·대상 감사이력. 역할 매핑은 reviewer→field, admin→hq, viewer→executive로 제한하며 스스로 배정하거나 기존 역할 덮어쓰기 금지. 기업 역할 자체 변경/신규 인증계정 생성/비밀번호 노출/현장 삭제 없음. 회수는 해당 현장의 기존 소속 전체에도 영향을 미치므로 실제 운영 전에 다른 모듈의 의존성 검증 필요.
- DB에는 명시적 provisioner 승인 없이는 직접 RPC도 거부되며 SQL 적용/권한 배정 자체를 운영에서 수행하지 않았다. 환경변수는 HTTP 진입 제한으로만 사용한다. DB의 직접 호출 비활성화는 provisioner 권한 회수로 수행. 비공개 schema 유지 여부와 권한, RLS/advisors 및 실제 격리 환경 검증 필요.
- 테스트 후보: tests/psiEnterpriseSiteAdminSql.test.ts, tests/psiEnterpriseSiteAdminApi.test.ts. 합성 DB와 HTTP 경계 테스트이며 실제 계정·본사/현장 브라우저 접속 검증 아님.
- 다음 순서: P0-1 수정 CI 완료 → P0-2 SQL/HTTP/브라우저 격리 검증 → 안전한 신규 개인계정 초대/활성화, 사용자 식별 UI(실명/이메일 최소 공개), 변경 경쟁·대규모 목록·준공 읽기 전용·계정 회수 연동 검증 → P0-3 원본 증빙 서버 전송. 기존 업무함 및 NEXUS 통합은 이 후 진행. main/Production 미반영.

## 2026-12-10 후속 인계 — P0-2 계정 초대 및 검증 대기
- e93ce51 CI 실패: TenantSiteAdminPanel의 key 타입 불일치. 선택 기업별 컴포넌트 key 계약 반영, site-admin 화면에 레거시 패널이 섞이지 않도록 격리.
- 실제 코드 확인: tenant_actions_read (20260930000000_tenant_safety_actions.sql), tenant_workers_read (20260930020000_tenant_training_audience.sql) 등 기존 RLS는 활성 기업 소속만 확인하여 현장 단위 접근 경계가 부족하다. FIELD 신규 기업 membership을 자동 생성하거나 기존 소속에 신규 데이터 접근을 부여하면 안 된다. 전체 API/REST/RPC/Storage/공유 관리자 경로 및 기록의 site_id를 먼저 감사해야 한다.
- 후보 SQL: supabase/proposals/psi_enterprise_account_invites_pilot.sql. site-admin 후보 SQL 의존. 본사 승인된 provisioner만 발급/회수, 본사 역할 초대는 owner만, 24시간 일회용 256bit 코드(SHA-256 hash DB 저장), 이메일/현장/역할 결합, 만료/회수/재사용/타기업/미인증 차단. 수락 시 기존 인증된 auth.users.email 및 email_confirmed_at를 확인하여 verified_pending_scope 상태 기록만; 실제 tenant membership/role assignment 생성하지 않는다. 기존 초대가 수락 또는 활성 상태이면 중복 발급 차단; 회수 가능. 코드 원문 재조회 불가.
- API resources account-invites 및 account-invite-accept, 두 운영 flag PSI_ENTERPRISE_SITE_ADMIN_ENABLED 및 PSI_ENTERPRISE_INVITES_ENABLED 기본 비활성. /saas/access?workspace=site-admin 내 초대 목록/발급/회수, /saas/access?workspace=invite 개인 로그인 후 수락. 원문 코드는 1회 메모리 표시, 수신자에게 안전한 별도 전달 필요. 이메일 자동 발송, Auth 사용자 생성, 최초 비밀번호 설정/재설정, 소속 활성화는 이번에 연결하지 않음. 자동 계정 생성 및 실운영 권한 부여 금지.
- 검증 코드 tests/psiEnterpriseAccountInvitesSql.test.ts 및 tests/psiEnterpriseAccountInvitesApi.test.ts; PGlite/HTTP mock 시험 실행 결과 별도 확인 필요. 코드 후보이며 운영 DB에 적용하지 않았다. Supabase changelog markdown 조회 실패, 공식 RLS 문서 확인.
- 다음: CI 수정 및 격리 SQL 검증 → 레거시 기업 전체 RLS/API/Storage 격리 경계 설계 및 자동 테스트 (특히 field 계정 직통 REST 및 RPC) → 이메일 인증 제공자 설정 및 안전한 계정 생성/최초 비번 설정 → verified_pending_scope 승인 및 원자적 소속 활성화 (이력/회수 포함) → 역할별 로그인 후 자동 진입 → P0-3 원본 사진 전송. 권한 검증 전 main/Production 배포 금지.

## 2026-12-10 후속 인계 — P0-2 현장 전용 소속 격리 후보
- 이전 a0d4fd0 릴리스 CI 통과(run 48485466058), 전사 브라우저 시험 실패(run 48485465981: 근로자 검색 문구 변경). 현재 실제 입력란 placeholder에 시험을 정합시킴. 모바일 검증 결과 별도 확인.
- 중요한 설계 결정: 기존 psi_tenant_memberships는 일부 기업 전체 자료 RLS의 접근 기준이므로 신규 현장 전용 계정에 자동 생성하지 않는다. 새 소속은 비공개 psi_enterprise_private.scoped_accounts 및 검증된 초대와 결합한다. 기존 기업 계정/현장 업무함은 그대로 보존. 두 계정 모델은 의도적으로 분리되며 기존 동일 기업 membership(활성/정지 포함)이 발견되면 신규 전용 소속 활성화를 차단한다. 향후 기존 계정 전환은 별도 승인된 데이터/권한 이관으로 처리.
- SQL 후보 supabase/proposals/psi_enterprise_scoped_accounts_pilot.sql: 본사 승인된 provisioner의 수락 초대 활성화/회수, 본사 역할 owner 한정, 동일 기업 다른 역할/동일 현장 중복 차단, 이메일 재확인, 원본 초대·감사이력 보존. 업무 데이터 접근권은 부여하지 않는다. 회수된 초대/소속, 비활성 현장, 이메일 변경, 기존 membership 발생 시 소속 조회 차단. 서버 identity 기반 디렉터리(클라이언트 지정 tenant/site/user 무시가 아닌 요청 거부).
- API scoped-account-admin, scoped-directory; 3개 feature flag 기본 비활성(PSI_ENTERPRISE_SITE_ADMIN_ENABLED, PSI_ENTERPRISE_INVITES_ENABLED, PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED). SQL 직접 호출은 DB provisioner/인증 권한 자체로 제한; HTTP flag는 직접 RPC에 적용되지 않는다. 운영 SQL 적용이나 승인 권한 부여 미실시.
- /saas/access?workspace=site-admin 신규 승인·회수 패널, /saas/access?workspace=scoped 개인 계정 로그인 후 승인된 소속 목록만 조회, 단일 현장 자동 선택, 복수 현장 선택, 권한 재확인. 업무 기능·현장 데이터·경영진 집계 자체는 아직 연결하지 않음.
- PGlite 테스트 tests/psiEnterpriseScopedAccountsSql.test.ts: 가상 2기업 3현장 및 실제 가상 레거시 자료 seed, 현장별 목록 격리, 레거시 근로자/조치/교육/회원 테이블 조회 차단, 권한 없는 계정, 회수, 감사 보존. API 테스트 tests/psiEnterpriseScopedAccountsApi.test.ts. 최신 CI 결과 확인 필요. 적용된 모든 운영 REST/RPC/Storage/공용 관리자 경로의 격리가 검증된 것은 아니다.
- 다음 개발: 최신 CI 및 격리 시험 → scoped identity로 접근하는 독립 장비점검 원본 저장/접수 모듈 설계와 직접 접근 차단 테스트 → 안전한 실제 Auth 계정 생성/이메일 초대·최초 비밀번호 설정 → 역할별 업무 페이지와 데이터 연결. 기존 tenant_memberships를 신규 계정에 발급하지 말 것. main/Production 및 운영 DB 변경 금지(검증 게이트).

## 2026-12-10 후속 인계 — P0-3 장비점검 서버 원본 접수 후보
- 직전 6bd8e20 릴리스 검증 성공(307 파일, 2209/2209 tests, run 48486645091); 현장 전용 계정 SQL/API 시험 통과. 전사 브라우저 run 48486645111은 verify-psi-ocr-entry.mjs 71행 닫기 동작 시간초과, 모바일 run 48486645135은 verify-inspector-quick.mjs 146행 마지막 조회 성공 문구 검증 실패. 두 실패는 미해결, 실제 UI 동작·기존 기능 보호를 별도로 재현해야 한다.
- 후보 SQL supabase/proposals/psi_enterprise_equipment_receipts_pilot.sql: 현장 전용 scoped_accounts 기반의 독립 장비점검 원본 bytea 및 이력. 사용자 identity와 지정 tenant/site/role을 매 요청 검증, 현장 담당자는 본인이 등록한 기록만, 배정 HQ는 현장 기록 검토, executive는 접수/보완/검토 건수만. 기존 기업 membership을 신규로 부여하지 않음. 원본+SHA-256+서버 접수시각+요청 UUID+상태 이력을 동일 트랜잭션에 저장. 동일 요청/동일 내용 재시도 시 이전 ACK, 다른 내용/리비전 충돌 거부. 반려 후 현장 재상신, 독립 HQ 검토. 원본·이력 테이블 직접 접근/변경·삭제 차단. SQL 파일 검증은 MIME/파일 시그니처 및 바이트 해시 확인 수준이며 촬영 진위나 완전한 파일 디코딩 보증이 아님.
- 서버 API equipment-receipts, PSI_ENTERPRISE_EQUIPMENT_ENABLED 및 기존 3개 flag 기본 비활성. 서버가 반환한 UUID/상태/리비전/시각/해시를 검증 후 성공 응답. SQL 직접 호출은 scoped 권한으로 제한, HTTP flag는 직접 RPC를 중지하지 않음. /saas/access?workspace=scoped 배정 현장에서 등록/목록/이력/원본 검증 다운로드/본사 보완 요청·검토/경영진 집계. 이력은 서버에 보존하며 목록 100건 초과 시 일부 데이터로 오인하지 않도록 오류(페이지네이션 후속). 장비 검토는 실제 사용 승인·법정 검사 대체 아님.
- 시험판은 JPEG/PNG 원본 2MiB 이하, 압축·변환·합성 대체 없음. 대용량 원본은 후속 비공개 object storage 연동으로 구현; 실제 용량/백업/보존 정책 검토 필요. 네트워크 실패 시 동일 요청의 메모리 재시도 가능하나 브라우저 종료 후 영속 큐 복원은 아직 없음. 원본 파일 별도 보존 및 이탈 경고. 자동 실시간 푸시/알림 없음, 다른 기기에서 서버 재조회하는 방식. 기존 로컬 NEXUS와 통합하지 않았음.
- 시험 파일 tests/psiEnterpriseEquipmentReceiptsSql.test.ts 및 tests/psiEnterpriseEquipmentReceiptsApi.test.ts: PGlite 합성 2기업/3현장, 원본 동일성/해시/중복·충돌/타 현장·타 기업·역할 거부/본사 보완 및 재검토/경영진 집계/원본 직접 접근 차단. 최신 CI 결과 확인 필요. 운영 DB, actual accounts, storage 및 production 배포 미실시.
- 다음 개발: CI 및 브라우저 실패 원인 확인·수정 → 원본 대용량 private Storage 및 upload/DB commit/idempotent ACK/복구 설계 → 계정별 IndexedDB 미접수 영속 큐(로그아웃/기기 공유 보호) 및 현장↔본사 실기기 교차 시험 → 수신 알림/실시간 구독 및 NEXUS 연결 → 제작자 비상통제센터. 본사 개인계정 생성/이메일 초대/최초 비밀번호 설정도 미완료. 검증 게이트 전 main/Production 및 운영 SQL 변경 금지.

## 2026-12-10 후속 인계 — P0-3-2 암호화 영속 보관함
- 직전 c6a2f24 릴리스 CI 성공(309 파일/2213 테스트, run 48488852098). 전사·모바일 검증은 조회 시 진행 중. 이전 OCR 닫기/마지막 조회 성공 검증 실패의 해소는 확인되지 않았다.
- utils/enterpriseEquipmentOutbox.ts: 인증된 개인계정/기업/현장/역할 조합의 SHA-256 scope, IndexedDB 영속 암호문 1슬롯, AES-256-GCM, 요청별 랜덤 salt/IV/slot, PBKDF2-SHA256 600000회, 별도 복구 암호 12~256자(로그인 비밀번호 저장 없음). scope/slot을 AAD로 결합. 암호문 원본 요청만 보관, 자동삭제/평문 fallback/기존 덮어쓰기 없음. 요청이 다르거나 ACK가 불일치하면 보존.
- TenantEquipmentReceiptPanel 및 TenantAccess 연결: 인증된 사용자 ID와 동일 세션 검증, 기기 저장 트랜잭션 완료 후 서버 전송. 오프라인이면 저장 상태 표시, 재로그인 후 같은 계정과 별도 암호로 복구, 동일 요청 재시도. 복구 또는 생성된 요청이 열린 상태에서 사용자가 선택한 경우 online 이벤트 재시도; 4xx 등 권한/검증 실패는 자동 재시도 중단. 원본 해시/요청 ID/리비전/상태/서버시간 확인 후 해당 slot만 삭제. 저장 완료 전에 화면 이탈 경고. 저장 불가 시 전송 차단. 브라우저 종료/새로고침 뒤 복구하려면 온라인 재로그인 및 원래 암호 필요. 새 로그인 없이 완전 오프라인 앱 재기동은 구현하지 않음.
- 보관함은 파일/요청 2MiB 이하 기존 서버 계약, 사용자별 해당 현장·역할 1슬롯으로 제한. 업무상 개인 전용 기기 권장; 브라우저 저장소 삭제/eviction/기기 분실 및 복구 암호 분실에 대비해 원본 파일 별도 보존 필요. 공유 기기 관리, 조직 보존/회수 절차, 다건 큐, 충돌 후 별도 감사형 취소/복구, 큰 파일 비공개 Storage, 실제 자동 푸시/실기기 교차 검증은 미완료.
- tests/enterpriseEquipmentOutbox.test.ts: 범위·암호·변조·ACK 테스트. scripts/verify-enterprise-equipment-outbox.mjs 및 독립 GitHub workflow .github/workflows/enterprise-equipment-outbox.yml: Chromium 실제 IndexedDB 닫기/다시 열기, 잘못된 암호, 중복 add 차단, 정확한 slot만 ACK 정리. 이 시험은 유틸의 synthetic 시험이며 전체 로그인/서버 전송 end-to-end가 아니다. 최신 CI 확인 필요.
- 다음 순서: 신규 CI 및 기존 브라우저 실패 보완 → 대용량 비공개 Storage 설계/구현(원본 검증·접수 멱등성·업로드 중단 복구·보존 정책) → 다건 영속 큐 및 충돌 복구 → 실기기 교차 시험 및 본사 수신 알림 → 제작자 비상통제. 본사 신규 Auth 사용자 생성/메일 초대/최초 비밀번호 미완료. 운영 DB, 환경변수, 실제 계정, main/Production 변경하지 않음.

## 2026-12-10 후속 인계 — P0-3-3 다건 FIFO 및 대용량 저장소 준비
- 직전 c12200d: 독립 Chromium 암호화 보관함 시험 통과(run 48489795602). 릴리스 CI 실패(run 48489795560) 원인 TenantEquipmentReceiptPanel.tsx 28행 exit guard 괄호 누락(TS1005). 수정함; 전사/모바일 run 48489795521/48489795556 실패, 이전 브라우저 이슈 해소 여부 확인 필요.
- utils/enterpriseEquipmentOutbox.ts: IndexedDB v2 FIFO(동일 계정·기업·현장·역할 최대 20건), 기존 v1 암호문은 업그레이드 단일 트랜잭션 안에서 순서 보존하여 이관, 기존 슬롯 삭제는 복사와 동일 트랜잭션. 실패 시 원상 유지. 중복 slot unique, 한도 count+add 동일 쓰기 트랜잭션, oldest slot만 ACK 후 삭제, 타 건 덮어쓰기/자동 삭제 금지. v1 앱으로 다운그레이드 시 구버전 DB API 호환 안 됨(데이터는 v2에 보존), 롤백 전 별도 호환·복구 검증 필수.
- UI: 새 필드 점검은 앞선 대기 건 유지하며 추가 보관 가능(최대 20건); 화면에서 복구한 건의 온라인 재시도 또는 동일 암호로 보관한 FIFO 순차 전송(명시적 실행), 오류/권한/원본 해시 불일치/암호 불일치 시 중단, 나머지 보존. 보완·HQ 검토는 큐 비운 뒤 수행. 브라우저 재접속 후 개인계정 온라인 로그인 및 암호 필요; 백그라운드 전체 자동전송/완전 오프라인 부팅 아님. 기존 2MiB 서버 계약 유지.
- Chromium scripts/verify-enterprise-equipment-outbox.mjs에 실제 v1 DB seed 후 v2 reopen·이관, 동일 슬롯 중복 방지, FIFO 첫 ACK 후 다음 요청 유지 검증 추가. 최신 실행 확인 필요.
- supabase/proposals/psi_enterprise_equipment_storage_staging.sql: 2MiB 초과~20MiB JPEG/PNG private bucket의 사전 구성 검사, 배정된 field actor/tenant/site/request/check/revision/선언 해시 결합 reservation(24시간, 동일 요청 멱등, 최대 20개 활성 예약), 요청별 서버 계산 고유 object path. 기존 broad permissive policy에도 해당 bucket의 INSERT를 예약자로 제한하는 restrictive gate; anon insert 및 클라이언트 SELECT/UPDATE/DELETE/upsert 금지. 예약 반환값 reserved_not_received만. Bucket 생성/실제 업로드/원본 byte 검증/접수 확정/다운로드 미연결. Reservation만으로 실제 사진 증빙 인정 금지. 기존 작은 파일 접수와 요청 충돌 및 orphan 회수, 만료 갱신, retention, 실제 Storage API 동작은 후속 설계. Storage는 공식 access-control 문서 확인; live project 변경 없음.
- tests/psiEnterpriseEquipmentReceiptsSql.test.ts에 synthetic storage schema 및 기존 permissive policy 환경에서 reservation, 타 계정/현장 차단, raw read/write 제한, unrelated bucket 보존, 접수 이벤트 미생성 검증 추가. 실제 Supabase Storage API 시험이 아님.
- 다음 순서: 최신 CI/브라우저 확인 및 수정 → 서버 전용 실제 객체 다운로드/스트리밍 SHA-256·크기·파일 형식 검증, 서비스 전용 트랜잭션 finalize(권한/예약/요청 멱등/기존 이력 충돌 재확인) 및 authorized download → 대용량 원본 client upload/resume 및 암호화 큐 확장 → 실시간 본사 알림·NEXUS 통합 → 제작자 비상통제. 검증 전 bucket/SQL/flags/계정/production 변경 금지.

## 2026-12-10 후속 인계 — P0-3-4 대용량 원본 서버 검증·접수 확정 후보
- 직전 8d6656f 릴리스 CI 통과(310 파일/2217 테스트, run 48491860727), Chromium v1→v2 FIFO 시험 통과(run 48491860865). 기존 브라우저 실패는 지속(run 48491860725 OCR 닫기 timeout, run 48491860703 인스펙터 마지막 조회 성공 검증).
- supabase/proposals/psi_enterprise_equipment_storage_finalize.sql: 이전 staging 후보 의존. 기존 event 원본 constraint를 식별하여 inline bytea(≤2MiB) 또는 검증된 private storage path(>2~20MiB) 중 정확히 하나를 허용, 기존 데이터 삭제 없음. 신뢰 서비스 전용 finalize RPC: 승인된 실제 field actor·tenant/site, 예약·내용·리비전·객체 존재, 동일 요청/내용 멱등성, 기존 작은 파일 요청 충돌 재확인, 최종 receipt/event/check를 원자적으로 생성. authenticated/anon 호출 금지. 원본 bytes hash는 신뢰 서버 API에서 검증하며 SQL metadata만으로 사진 진위 보증하지 않음.
- staging proposal 갱신: 완료된 동일 요청의 재확인은 예약 만료 후에도 허용; 완료된 예약은 활성 한도에서 제외. 미완료 만료 예약은 자동 갱신/삭제하지 않으므로 관리자 복구 필요. 직접 예약은 기존 DB 권한 범위이며 HTTP flag만으로 RPC 중단되지 않음. 권한 변경 직후 재검증 및 서비스용 키 제한 필요.
- lib/server/tenantEquipmentStorage.ts resource=equipment-storage (reserve/finalize). 모든 기존 flag 및 PSI_ENTERPRISE_EQUIPMENT_STORAGE_ENABLED=true와 서버 전용 PSI_ENTERPRISE_STORAGE_SERVICE_KEY 필요; 값 생성/조회/설정하지 않음. 로그인 identity 검증 후 사용자 권한으로 예약 확인, exact path를 서버가 독립 계산, trusted Storage download의 실제 바이트 길이/MIME signature/SHA-256 대조 후 service-only finalize. 선언 해시나 업로드 완료 신호만으로 접수하지 않음. 서버 Blob 다운로드는 20MiB 제한의 메모리 방식이며 스트리밍/TUS 미구현; 파일 전체 디코딩/촬영 진위/악성 파일 검사 별도 필요.
- committed Storage SELECT RLS: field 원작성자와 배정 HQ만 finalized object 접근, executive/anon/타현장/미확정 객체 차단, 클라이언트 update/delete/upsert 금지. 기존 signed URL/캐시/서비스 키의 권한 및 만료 영향은 실제 환경 별도 검증 필요. 직접 객체 메타데이터 접근은 이 범위 안에서 가능. API receipt GET은 feature flag 활성 시 storage descriptor 확인 후 작은 파일 fallback, 브라우저에서 원본 download와 해시 재검증. 대용량은 Vercel API에 base64를 전송하지 않고 인증된 Supabase Storage 직접 업로드(upsert:false).
- TenantEquipmentReceiptPanel/TenantAccess/enterpriseEquipmentOutbox: 20MiB까지 암호화 원본 보관; 기존 ≤2MiB는 이전 RPC 그대로. >2MiB는 metadata 예약→직접 원본 업로드→서버 실제 바이트 확인→ACK 비교→동일 FIFO slot 정리. 업로드 응답 실패/중복 객체일 경우 동일 경로 검증 시도; 실제 객체가 없으면 원본과 요청 보존 후 전체 파일 재전송. TUS/바이트 오프셋 재개 없음. 20건 × 대용량의 기기 저장공간·메모리/브라우저 eviction/공유기기 성능 시험 필요. 대용량 feature flag off 상태에서 큰 파일은 암호화 큐에만 남고 작은 파일 FIFO도 차단될 수 있음; 배포 전 flag capability/queue recovery UX 보완 필요.
- tests/psiEnterpriseEquipmentReceiptsSql.test.ts에 synthetic storage metadata 기반 service-only finalize/committed read/idempotency/타 역할 차단 시험, tests/psiEnterpriseEquipmentStorageApi.test.ts에 mocked Storage byte verification/forged path/ACK 시험 추가. 실제 Storage object 및 실제 인증/서버/API/다기기 e2e 미실시. 신규 CI 확인 필요.
- 다음: CI/브라우저 검증 보완 → 대용량 capability 확인, 만료·오류·orphan 감사형 복구 및 TUS 지원/실기기 대용량 시험 → 본사 수신 알림·NEXUS 통합 → CREATOR 비상통제. 운영 DB/bucket/secret/flag/main/Production 미변경.

## 2026-12-10 후속 인계 — P0-3-5 본사 수신 알림 및 NEXUS 서버 통합관제 후보
- 직전 7cf0274 검증: 릴리스 run 48503829112 실패(310 파일/2218 테스트 통과, equipment receipts SQL setup 실패로 3 tests skip). 원인은 storage_finalize descriptor의 dollar quote가 단일 $로 변환된 구문 오류. 6a0dbb9에서 수정. 전체 재시험 필요. 오프라인 Chromium run 48503829143 통과. 기존 전사 OCR 닫기 및 인스펙터 마지막 조회 성공 검증은 run 48503829102/48503829174 실패 지속.
- supabase/proposals/psi_enterprise_equipment_command_pilot.sql: 신규 실제 scoped 계정 기반 승인된 기업/현장별 current equipment state 집계, 최초 접수·재상신 event만 본사 수신 대상. 직접 저장한 원본/시뮬레이션/예약/미확정 파일 제외. 개인별 확인 이력의 append-only 테이블+복합 FK, 멱등 ACK, HQ scope 재검증, 전사 membership 신규 부여 없음. 경영진 현장별 건수만 조회, 접수 상세/원본/개인 알림 미노출. 미확인 총건수와 오래된 순 최대 50건 제공(추가 건은 앞선 건 확인 후 조회), 현장 최대 200개 초과 응답 거부. 확인은 본사 검토 완료와 별개.
- lib/server/tenantEquipmentCommand.ts resource=equipment-command, GET snapshot/POST notice ACK. 기존 4개 flag 및 PSI_ENTERPRISE_EQUIPMENT_COMMAND_ENABLED=true 필요(기본 비활성). 서버 확인 identity 기반 조회, 클라이언트 임의 scope/tenant header 거부, strict output projection 및 개수 일치, 정확한 ACK 응답 검증. SQL RPC는 직접 호출 시 자체 scope를 검증하며 HTTP flag가 직접 DB RPC를 제어하지 않음.
- components/TenantEquipmentCommandPanel.tsx: 본사·경영진 scoped 로그인에서 기업별 필터, 배정 현장별 집계/업무함 진입, 본사 개인 미확인 알림 조회/확인. 기본 전경 30초 폴링, 수동 조회, online/visible 재확인, 오프라인/오류·90초 경과 시 현재 수치 숨김. 이는 브라우저 내 주기 조회이며 Supabase Realtime/web push/앱 종료 후 알림 아님. 실제 서버 요청으로만 표시, 모의 자료 혼합 금지. 기존 SafetyNexus.tsx에 별도 로그인 실제 서버 접수 통합관제 링크를 추가함. 기존 NEXUS 3D/BI/로컬 결재 패널에 서버 수치·원본을 직접 병합하지 않았음.
- tests/psiEnterpriseEquipmentReceiptsSql.test.ts에 가상 두 본사 계정의 다현장 집계, 개인별 ACK 및 역할별 제한 검증 추가; tests/psiEnterpriseEquipmentCommandApi.test.ts에 scope override/경영진 상세 차단/DTO/ACK 검증 추가. 최신 CI, actual multi-device/auth/storage, 15현장 부하 시험 미실시.
- 다음 순서: 최신 CI 및 기존 브라우저 오류 보완 → 실제 시험환경에 후보 SQL 순서대로 적용, storage flag capability 및 만료/충돌 복구, 20MiB/TUS 및 기기 큐 검증, 전사 데이터와 로그인 UX 통합 및 푸시/Realtime 선택 검토 → PHASE 04 CREATOR 비상통제(실제 독립 승인·MFA·감사/회수 정책). 신규 Auth 사용자/메일 발급/최초 비밀번호, 운영 전환 미완료. main/Production/운영 DB/bucket/flags/secret 변경 금지.

## 2026-12-10 후속 인계 — P0-4-1 PSI SOVEREIGN CONTROL
- 직전 37ce1c6 릴리스 run 48513342002 통과(312 파일/2225 tests), 오프라인 브라우저 run 48513342094 통과. 전사/모바일 run 48513342167/48513342053 실패. 실제 Storage/auth/15현장/운영 배포 시험은 미완료.
- supabase/proposals/psi_creator_control_pilot.sql: 비공개 psi_creator_private 스키마, default disabled DB config, 별도 creator/approver 개인계정 registry와 explicit system/tenant scopes. 운영자 등록·범위·config를 수정할 app RPC 없음. JWT의 aal2와 5분 이내 totp amr timestamp, auth.uid, auth.sessions의 세션-사용자 일치/not_after, 확인 이메일/ban 확인. 사용자 metadata/클라이언트 전달 MFA/role 신뢰 금지. 실제 Supabase Auth JWT/AMR/schema compatibility는 별도 staging 검증 필요. session existence/not_after 검사만으로 Supabase 정책 전체(유휴/단일세션/refresh revocation)를 보장하지 않음.
- 사건번호·사유·행위·정확한 scope와 세션을 묶어 요청(15분 승인 대기), 다른 계정의 명시적 approver 권한으로 최대 60분 승인, 회수, 자동 만료 판정. 제작자 동일 세션과 유효 MFA/승인자 권한 재확인 후 tenant_diagnose만 실제 수행: 활성 현장/장비점검/검토대기 건수. 원본/개인정보/서비스키/업무 데이터 수정·삭제 없음. 10개 allowlist 중 진단 외는 요청/승인 기록까지만, 유지보수·계정 정지·기능 차단·백업 검증·복구·롤백 실행 연결 없음. 모든 변경과 audit insert 같은 트랜잭션, 앱/서비스 역할 직접 audit 수정·삭제 금지. DB 관리자 자체의 변경에 대한 외부 WORM/감사 서명 보장은 후속. 외부 운영자 등록 변경은 동일 lock 규약 및 승인 절차를 정립해야 함.
- lib/server/creatorControl.ts resource=creator-control, PSI_CREATOR_CONTROL_ENABLED=true AND DB config enabled 필요. user-scoped verified auth, allowlist 입력/상태 응답 검증, 공급자 오류 비공개. 별도 /saas/access?workspace=creator: 메모리 전용 비밀번호 로그인, 기존 등록 TOTP factor challengeAndVerify, 별도 역할/범위 조회, 사건 요청/독립 승인/회수/읽기 진단, UI 5분 내 재인증 유효기간 표시 제어. 등록되지 않은 MFA 가입/재설정이나 운영자 자기 등록 기능 없음. 승인자는 별도 계정. 업무용 관리자 프리셋과 연동하지 않음.
- tests/psiCreatorControlSql.test.ts: synthetic auth.sessions/JWT fixture, default disabled, non-operator, stale/AAL1, session mismatch, scope, self-approval, revoke, audit deletion denial, non-diagnostic no execution. tests/psiCreatorControlApi.test.ts: caller role/MFA/session injection, allowlist 및 unverified status denial. 최신 CI 미확인; 실제 TOTP/두 계정 교차 시험, 만료 및 권한 회수 통합 QA 필요.
- 다음: 최신 CI 및 실제 격리 test environment 확인 → 제작자 권한 등록/독립 승인 운영절차·사건별 감사 이력 조회 및 만료/세션 회수 시험 → 최소 범위 기능 차단/유지보수 policy enforcement(원본 저장·재접수·비상연락 안전 경로 보존), 이중 확인 및 복원, 백업 검증/복구/롤백은 별도 구현·시험. 기존 production 환경변수/DB/bucket/계정/배포/권한 변경 없음. 전사/모바일 실패, 실제 Storage test, Auth 계정 발급, TUS/만료 큐 복구도 미완료.

## 2026-12-10 후속 인계 — P0-4-2 제한적 시스템 통제 및 복원
- 직전 e28498b 릴리스 run 48519858628 통과(314 파일/2229 tests); 오프라인 Chromium run 48519858712 통과. 전사/모바일 run 48519858484/48519858665 신규 커밋으로 취소. 이전 OCR/인스펙터 브라우저 문제의 해소는 확인되지 않음.
- psi_creator_control_pilot.sql 확장: 승인 요청별 단일 실행 및 감사 기록, command_control 두 독립 슬롯(maintenance, feature). 기존 4개 system action(maintenance_enable/disable, feature_pause/resume)은 **선택적 장비점검 다현장 통합관제·알림 확인만** 제어. 전체 서비스 중단 아님. 실제 조치 실행은 동일 제작자 session, 5분 이내 TOTP, 승인자 active scope, 미회수/미만료 grant 재검증, 1회 실행 고유키. 중지 유효시간은 승인 grant 만료(최대 60분)까지; 회수/만료/운영자 범위 해제/DB control disabled 시 effective pause 해제. 두 모드가 독립적으로 모두 해제돼야 재개. 실행 후 동일 요청 재시도는 기존 실행 기록과 현재 effective state를 반환하며 재적용하지 않음.
- 새 후보 supabase/proposals/psi_creator_command_gate_pilot.sql: equipment_command_pilot 및 확장 creator_control_pilot 이후 적용. 기존 private snapshot/notice ACK 함수를 core로 변경, 직접 execute revoke, 권한검증 wrapper에서 pause 시 55000. notice ACK는 creator advisory lock으로 직렬화. 기존 public RPC 재정의. 설치 marker를 동일 transaction에서 설정; marker 없이는 execute 거부. 원본 등록/다운로드/대용량 finalize/재상신/현장별 HQ 검토는 이 gate 범위에 포함하지 않는다. 실제 DB에 미적용.
- creatorControl API execute/audit, tenantEquipmentCommand의 COMMAND_TEMPORARILY_PAUSED 응답, CreatorControlAccess의 별도 실행 확인·서버 상태·사건별 감사 조회. audit은 scope+MFA 기반, session ID 미노출, 최대 100건; 초과 시 오류로 처리. UI 조회 상태는 마지막 서버 조회 시점이며 DB에서 만료 재평가. 실제 조치 및 API 응답은 별도 CI 확인 필요.
- tests/psiEnterpriseEquipmentReceiptsSql.test.ts: 기존 synthetic evidence fixture에 creator/gate 적용, 별도 두 운영자, 무승인·승인자 실행 차단, 중지 RPC 거부 및 core 우회 거부, 중지 중 field 원본 접수/조회/HQ 검토, 독립 복원, 실행 replay, 회수/만료 자동 복원, 감사 조회/권한 거부. tests/psiCreatorControlApi.test.ts execute target injection 및 ACK 검증 추가. 새 CI 결과 미확인.
- 다음: 최신 CI 실패 수정 → 독립 staging에서 실제 auth/MFA/Storage/15현장 e2e 및 gate 복구 시험. 계정·기업 정지 및 복원은 대상 계정/기업 ID를 승인에 명시적으로 결합하는 별도 설계 필요(기존 tenant grant만으로 임의 대상 차단 금지), 현장 비상연락·증빙 보존 경로 보호. 백업 검증/복구/배포 롤백, 외부 불변 감사 보관, 운영자 등록 절차, UI/UX 통합 및 상용화 검증은 미완료. 기존 운영환경/계정/배포 변경 없음.

## 2026-12-10 후속 인계 — P0-4-3 대상별 선택적 통합관제 제한
- 직전 ec7bfcf의 릴리스/전사/모바일/오프라인 CI는 신규 커밋으로 취소됨(run 48520970433/48520970425/48520970634/48520970429). 마지막 확인된 릴리스 성공 e28498b(314 파일/2229 tests), 그 이후 통제 기능 시험은 아직 성공 확인되지 않음.
- psi_creator_control_pilot.sql: 기존 account_suspend/account_restore 요청을 **선택적 통합관제 접근 제한/지정 제한 복원**으로 범위를 좁혀 실행. target_kind(tenant/site/account), target_id UUID, restore_of 원래 제한 요청 UUID를 독립 승인 전 immutable request에 저장. 기업 ID 일치, 실제 소속 현장, 활성 scoped HQ/EXECUTIVE 계정 확인. FIELD 단독 계정은 대상에서 제외. 승인 범위·최근 TOTP·동일 session·별도 approver 권한·만료 재확인 후 단일 실행. 복원은 지정된 기존 제한만 해제, 겹치는 다른 제한은 유지. 권한 만료/회수/운영자 범위 해제 시 자동 해제. 대상 없는 기존 account_suspend/restore 요청은 실행하지 않도록 설계. 로그인/인증 계정 ban, 실제 세션 revoke, 기존 전체 회사 membership, 모든 업무/원본 접근 차단은 미구현.
- psi_creator_command_gate_pilot.sql: 기존 통합관제 core snapshot은 집계 전에 승인된 scope 중 제한 대상만 제외하고 restrictedSites 반환; notice ACK는 동일 scope 제한을 DB에서 거부. 기존 per-site evidence 등록/조회/검토/원본 다운로드/Storage finalize 유지. target gate marker 없으면 실행 불가. 기존 raw/core 직접 실행 금지 유지. 이미 조회된 화면은 다음 refresh/90초 stale 정책까지 남을 수 있음. 현재 사용자 화면에는 제한된 배정 현장 수를 경고하고 집계가 전체 현황이 아님을 표시. 4-2의 전체 통합관제 두 개 pause와 독립적으로 적용.
- creatorControl API와 CreatorControlAccess: 대상 종류 및 정확한 UUID/원래 제한 요청 ID 입력, 독립 승인 화면에 대상 및 요청 ID 표시, 실행 후 active flag 조회, 기존 감사이력 유지. 사용자 이름 검색/target directory는 미구현. 기존 계정 UUID를 확인한 관리 절차가 선행되어야 함. 새 SQL function signature는 기본 인자로 이전 7개 positional parameter 시험을 보존하되 기존 배포 DB가 있다면 별도 migration/overload 제거 검토 필요. 모든 SQL은 아직 proposal임.
- tests/psiEnterpriseEquipmentReceiptsSql.test.ts: field/타기업 대상 거부, 개인 제한 동안 다른 HQ/경영진 집계 유지, 현장 제한 중 나머지 현장 집계, 원래 제한 일치 검증, 겹치는 제한 개별 복원, 기업 제한/회수, 현장 원본 읽기 유지. tests/psiCreatorControlSql.test.ts fixture 보완 및 API exact target/restore 테스트 추가. 최신 CI 미검증.
- 다음: 최신 CI를 완료시켜 실패 수정 및 실제 독립 staging에서 MFA/DB/Storage/15현장 시험; 운영자 승인 대상 선택 UX 및 감사 export 검토. 진정한 계정 정지는 기존 broad legacy access/REST/Storage/인증 세션을 포함해 전체 권한 모델을 검증하고 안전업무 대체 경로를 마련한 뒤 별도 구현. 백업 검증·복구·롤백은 승인·실행 분리 및 복구 검증부터. Production/main/운영 DB/실제 계정/환경변수 미변경.

## 2026-12-10 후속 인계 — P0-4-4 PSI DISASTER RECOVERY
- 직전 f668055 릴리스 run 48521834964 통과(314 파일/2233 tests), 오프라인 Chromium run 48521834968 통과. 전사/모바일 run 48521834948/48521834950 신규 커밋으로 취소; 기존 브라우저 오류 해소 미확인.
- scripts/export-psi-recovery-inventory.sql: 권한 있는 독립 DB 운영자용 read-only repeatable-read export, 기업별 장비점검/변경이력, inline bytea SHA-256 및 Storage metadata 존재 검증, canonical record hash. UTC/ISO 정규화, 100000 checks/events 한도. 실제 DB 실행/덤프 생성/Storage download는 하지 않음.
- scripts/verify-psi-recovery-package.mjs: Node 22 offline read-only verifier. 별도 보관한 manifest SHA-256으로 DB dump/inventory 길이 및 SHA-256, 참조된 Storage original bytes, 기업/현장/요청별 정확한 경로, 리비전 연속성·중복·상태 전이 및 원본 종류 검증. source/restored package 비교 시 canonical equipment fingerprint 일치 검사. 결과 package_bytes_verified 또는 package_and_equipment_inventory_match; databaseRestoreVerified=false로 명시. 파일 검증은 actual restoration/DB 전체/스냅샷 진위/권한 검증과 별개. backup manifest의 독립 신뢰 기준, 암호화 및 안전한 보관, 실제 일관된 snapshot 필요. Symlink 거부; 신뢰된 읽기 전용 디렉터리 전제. Storage 사진은 DB 백업에 포함되지 않음을 Supabase 공식 문서 확인.
- creator_control_pilot SQL/API/UI 확장: backup_verify/restore_request는 backup ref + manifest SHA-256, 복구 요청은 별도 격리 시험 project ref를 고정. rollback_request는 Vercel deployment ID + Git commit SHA + project ID를 고정하고 요청/독립 승인 화면과 이력에 표시. 동일 request의 대상/해시 변경 거부. 형식 및 승인 기록만 관리하고 actual provider backup status/restore project identity/rollback deployment existence는 검증하지 않음. 자동 DB restore, Vercel promote/rollback, 운영 데이터 변경 금지. 기존 7/10인자 positional tests는 default params 유지; 신규 함수 signature는 아직 미적용 proposal.
- scripts/verify-psi-recovery-package.test.mjs 및 .github/workflows/psi-recovery-verification.yml 별도 node:test 검증 추가(정상/복구본 비교, 손상/누락/symlink, 타기업 경로/중복/누락 리비전, 변경 기록 거부). tests/psiCreatorControlSql.test.ts recovery evidence binding/execute 거부 추가. 신규 CI 확인 필요.
- docs/PSI_DISASTER_RECOVERY_RUNBOOK.md: 파일 계약·실행 절차·격리 복구 모의훈련·비밀관리·RPO/RTO 검증 기준. 전체 DB/Storage 자동 백업 생성, 실물 스냅샷 복원, 전체 업무 복구, immutable 외부 감사 및 운영 RPO/RTO 미완료.
- 다음: 최신 CI 완료 및 남은 전사/모바일 오류 수정 → 격리 실제 staging에서 SQL/Storage/MFA/복구 모의훈련(운영과 별개 권한/프로젝트 확인) → PHASE 05 역할별 UI/UX와 계정 온보딩/기존 NEXUS 통합 → PHASE 06 상용화 검증. 전체 로그인 계정 정지, Auth 신규 계정 발급, TUS, 실시간 push, 기존 legacy tenant-wide 접근 격리 등의 잔여 요구사항은 별도 추적. main/Production/운영 DB/계정/secret 변경 없음.

## 2026-12-10 후속 인계 — PHASE 05-1 서버 권한 기반 사용자 업무환경
- 직전 abad2f9: recovery package CI 48522909623 및 encrypted outbox browser CI 48522909559 통과. release CI 48522909645 실패(313/314 files, 2233/2234 tests): backup/restore/rollback execute 거부가 command gate 미설치 오류(55000)로 먼저 반환. 64382c5에서 실행 미지원 action을 우선 42501로 거부하도록 수정; 시험 기대를 완화하지 않음. 전체 최신 검증 필요.
- utils/scopedWorkspaceNavigation.ts 및 tenantScopedAccounts API: verified directory의 UUID/역할/명칭/중복 검사, 허용 필드만 반환, tenant header override 거부. field/hq/executive 외 역할 또는 중복 배정 거부. 역할·현장 선택은 서버 부여 범위 내 표시 방식이며 권한을 추가하지 않는다.
- pages/TenantAccess.tsx: /saas/access?workspace=scoped 공통 개인계정 로그인 이후 단일 역할 자동 진입, 여러 승인된 역할이 실제 존재할 때만 선택. FIELD 단일 배정 현장 자동 선택, 여러 현장은 select; HQ 다현장 관제 및 접수 알림/현장 검토 업무함; EXECUTIVE 통계 화면만(별도 원본/개인 알림/현장 상세 컴포넌트 미탑재). 역할·현장 전환 시 기존 exit guard 및 generation 검사, 권한 재확인·로그아웃 유지. 서버 API/RPC 권한 모델 자체를 변경하지 않고 동일 로그인 계정에 실제 배정된 역할을 표현한다. HQ 계정 개설은 기존 site-admin 별도 승인 계정 필요; scoped HQ에게 관리자 권한 자동 부여하지 않음. CREATOR 별도 인증 유지. 초대 수락 링크와 기존 개인 교육 링크 안내 추가; 근로자 다국어 화면의 본격 재설계는 후속.
- TenantEquipmentCommandPanel: audience별 서버 결과 화면 분리, HQ 알림/상세 업무함, executive 집계만 렌더링. 혼합 역할 계정의 전체 제한 현장 수는 전체 배정 업무 기준으로 명시. 서버 집계 API는 기존 모든 승인된 HQ/EXECUTIVE scope를 반환하며, 화면 필터는 보안 경계가 아님. executive-only 계정의 상세 차단은 기존 SQL/API에서 검증. FIELD receipt panel 모바일 외곽 여백 축소, 등록 폼을 목록 앞 배치, 증빙 지침/해시/보관함 상세 disclosure, 기록 목록 접기. 실제 기기 화면 QA/등록 UX 최적화는 미실시.
- Layout.tsx 우측 상단 로컬 role cycle 버튼 제거, 기존 기기 업무환경으로 명확히 표기하고 개인계정·본사 계정 개설·제작자 별도 인증 진입 링크로 대체. 기존 로컬 preset 유틸 및 다른 모듈 동작 보존. SafetyNexus의 로컬 HQ/FIELD 보기 전환은 기존 기능 호환을 위해 남겨 두되 실제 서버 권한이 아님을 표시. 전체 기존 NEXUS 3D/BI/교육/TBM/기타 모듈의 서버권한 통합·레거시 완전 제거는 미완료.
- tests/scopedWorkspaceNavigation.test.ts 및 scoped API 테스트 추가: 승인된 역할만 표시, 역할 간 현장 전환 차단, malformed/duplicate/forged 역할 거부 및 projection. UI 실기기/320~1440px 브라우저 화면 테스트 미실시. 다음: 최신 CI 및 지속된 전사/모바일 QA 원인 수정 → FIELD 빠른 등록·보관함 UX, HQ/EXECUTIVE 전사 업무 KPI 구분, 근로자 다국어 참여 UX, 본사 계정 발급 및 실제 데이터 연동 → PHASE 06 격리 staging/15현장/교차 역할 및 실기기 검증. main/Production/운영 DB/실제 계정 변경 없음.

## 2026-12-10 후속 인계 — PHASE 05-2 모바일 업무환경 및 근로자 다국어 UI
- 직전 b6277b2: release CI 48524168971 성공(315 files/2238 tests), recovery 48524169041 및 encrypted outbox 48524168957 성공. 기존 전사 48524168980 실패 원인: OCR 상세 modal 뒤 브리핑 토글을 닫기로 잘못 선택; scripts/verify-psi-ocr-entry.mjs에서 실제 근로자 보호 판단 dialog 및 상세창 닫기 button으로 범위를 제한하고 닫힘 확인. 인스펙터 48524168953 실패 원인: 접힌 조회 범위 details 안 innerText가 빈 문자열; scripts/verify-inspector-quick.mjs에서 안내 펼치고 visible 대기 후 기존 성공/집계/stale 조건 검증. 검증 조건 완화 없음. 재실행 결과 필요.
- TenantEquipmentReceiptPanel: FIELD 사진 등록/암호화 보관함/내 기록 3개 탭(신규 등록 우선), HQ 검토 기록/검토 입력/보관함. 화면 전환은 작성 내용·File state 보존, 복구 암호 입력값은 초기화. 촬영(capture=environment)/갤러리 선택 분리, JPEG/PNG 8 bytes~20MiB 입력 확인, object URL 원본 미리보기(재압축 없음)/해제, 통신상태/미저장 작성 알림, 서버 ACK 전 미접수 표시. 기존 암호화 FIFO/별도 12자 복구암호·confirm/원본 해시/서버 ACK 정책 유지. 미접수 대기 요청으로 보완·검토 차단 시 안내. 사진 촬영 UI는 브라우저 file input capture hint이며 실제 Android/iOS 카메라·HEIC 지원 미검증. 사용자 기기에서 온라인 재로그인/복구 암호 필요.
- TenantEquipmentCommandPanel: HQ 개인 미확인 수신 알림 우선, 현장별 검토·보완 대기 필터 및 정렬; executive 집계 전용 검토완료율(완료/조회된 점검 레코드, 안전율·법정점검 이행률 아님), 제한 범위 경고 유지, PC 2열/모바일 1열. 실시간 push/전체 업무 KPI 미구현.
- WorkerTenantEducation: 기존 개인 교육 링크/서버 인증/열람기간 검증 유지. workerEducationUi.ts로 ko/vi/zh/th/km/uz/id/mn/ru/my/kk/bn 12언어의 화면 조작 및 읽기 전용 안내 제공. 승인된 교육 본문은 한국어 원문 그대로 표시(lang=ko), 번역 본문/이수·서명 생성 없음. 오류는 선택 언어 공통 안내 및 한국어 상세. 번역 원어민 검수·실제 근로자 교육 본문 번역/참여/TBM 통합은 미완료.
- scripts/verify-enterprise-workspace-mobile.mjs 및 독립 workflow .github/workflows/enterprise-workspace-mobile.yml: Vite 임시 fixture의 실제 Receipt/Command React 컴포넌트와 synthetic 응답, Chromium 320/390/768/1440px, 원본 선택/잘못된 형식/작성 유지/오프라인 저장→동일 ACK 후 queue 정리, HQ/EXECUTIVE 분리 검증. tests/workerEducationUi.test.ts 12언어 completeness. 실제 서버/로그인/대용량 Storage/모바일 네이티브 카메라/worker UI 브라우저 QA는 별도 필요. 최신 CI 미확인.
- 다음: 신규 CI와 기존 전사/모바일 재검증 완료 및 실패 수정 → 본사 Auth 신규 개인계정 발급과 현장 선택 UX, 기존 NEXUS/실제 업무 모듈 연결(legacy 광범위 접근권한 격리 검증), 실제 근로자 교육 다국어 배포·참여 → PHASE 06 격리 staging/실기기/15현장/권한·MFA·Storage·복구 종합검증. main/Production/운영 DB/계정/secret 미변경.

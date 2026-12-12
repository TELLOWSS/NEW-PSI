# PSI 개인 QR 언어 선택 pilot 운영 승인 체크리스트 (검토안)
 
기준: PHASE 05-7C5D3B / PR #274. 이 문서는 승인 요청 준비자료이며 운영 승인 또는 평가 활성화의 권한을 부여하지 않는다.
 
## A. 코드·증빙 검증 (동일 최종 SHA)
- [ ] release / company-wide / mobile / safety outbox / native PostgreSQL 6 matrix / recovery 6개 workflow 모두 성공. 이전 SHA PASS로 대체하지 않는다.
- [ ] 신규 receipt history SQL의 합성 테스트에서 원문·번역·검수자 독립 승인 및 회수 chronology 위변조 거부 확인. 정상 역사적 기록은 이후 회수에도 보존.
- [ ] 실제 브라우저에서 정상 ACK+receipt, 동일 UUID 재전송, 통신 단절/hidden/timeout, 계정·QR 교차 및 두 탭 UI 전체 저장 경쟁 확인. IndexedDB helper CAS 시험은 별도 증거이며 UI 전체 시험을 대체하지 않는다.
- [ ] 격리 Supabase 환경에서 DB proposal을 명시 transaction으로 검증. 기존 proposal 의존성과 DB 권한/스키마/RLS/advisor 점검. 실제 API role, 본인/타인, 관리자, 회수 및 비활성 계정 반례. Auth 상태 이력 및 현재 권한을 혼동하지 않는다.
- [ ] 독립적으로 보존한 source V19 inventory(39 tables), 실제 격리 복원 후 inventory 비교, 누락/변조/중복 거부 및 백업 파일 보존. V18 기존 운영 원본 변경 금지. digest 일치는 실복원 작업 자체를 대신하지 않는다.
- [ ] 실제 Android/iOS 단말 QR 및 12개 언어 원어민 교정, 접근성·통신 음영·복구 암호 분실 안내 검증.
 
## B. 승인 및 단계적 도입
- [ ] 개인정보/안전보건/시스템 운영 책임자의 별도 서면 승인: 대상 기업·현장·소수 pilot 계정, 처리 목적, 보존/폐기, 접근권, 장애 대응, 중단 기준과 책임자 확정.
- [ ] 배포 전 최종 SHA, 운영 원본 백업 및 검증 결과를 기록. 실DB 적용, main 병합, Production 배포 및 환경 변수 설정은 각각 별도 승인 이후에만 수행.
- [ ] 기존 prerequisite flag는 별도 검토하며 신규 `PSI_ENTERPRISE_SCENARIO_WORKER_LANGUAGE_RECEIPTS_ENABLED`는 기본 OFF 유지. 코드 배포와 실제 기능 활성화를 분리. DB 미설치·미승인 상태에서 flag ON 금지.
- [ ] 언어 선택은 교육이수, 위험 이해, 안전행동, 정답률, 작업허가, 개인평가 또는 6대 지표 점수가 아니다. 실제 평가 활성화 및 응답·점수·순위·총점 산출 금지.
 
## C. 중단 및 원본 보존
- 서버 접수 불일치, 권한 누출, 원본 손상, 복구 불능, 예상 밖 저장 발생 시 신규 pilot 중지 절차 실행(승인된 책임자가 신규 flag OFF 검토). OFF 시 저장뿐 아니라 receipt API도 차단되므로 운영상 별도 복구 지원 절차와 사용자 안내가 필수.
- 암호화 기기 슬롯을 자동 폐기하거나 서버 원본을 삭제/역변환하지 않는다. 복구 요청을 새로운 UUID로 재생성하지 않으며 타계정·다른 QR·권한 우회 금지. 기존 접수 확인과 현재 교육 접근은 별개.
- 롤백은 코드/기능 중단 우선이며 append-only 기록과 감사자료 보존. DB rollback/복원은 별도 책임자 판단·검증·승인 필요. 로그에 개인정보/복구 암호/토큰/원문 문항을 남기지 않는다.
 
## D. 현재 남은 증거
최종 HEAD 신규 SQL 및 회귀 CI 결과, 전체 2탭 UI E2E, 실제 격리 Supabase 및 독립 복원, 실제 단말과 원어민 검토, 개인정보·운영 승인 미확정. 과거 재료 승인 이력의 일관성은 데이터베이스에 남은 이벤트로 검증하되, 역사적 Auth/조직 소속 변경의 독립 증거가 없는 경우 해당 부분까지 증명한다고 주장하지 않는다.


## E. 증빙 등록 — 2026-12-11 KST
기준 SHA `e113df11165d28d3f62e61e62bd231f0e57700a3` (신규 두 탭 UI 보강 전 기준판).
| 검증 | 실행 ID | 확인 |
|---|---|---|
| release | 48771945677 | PASS, job 149938188642, 337 files / 2332 tests, SQL suite 8 tests |
| company-wide | 48771945667 | PASS (재조회) |
| mobile | 48771945747 | PASS |
| safety outbox | 48771945722 | PASS |
| native PostgreSQL | 48771945673 | PASS |
| recovery | 48771945974 | PASS (패키지 검증, 실제 운영 복원 아님) |

후속 `ab10a94`는 실패 시 복구 암호를 초기화하며 원본은 보존한다. `e69d2ec`는 동일 계정·QR, 동일 origin의 두 Chromium 탭에서 실제 UI 버튼 경쟁을 시험한다. 양쪽 foreground 상태를 합성 지정하여 background invalidation과 분리하고, 승자 POST 응답을 보류한 상태에서 패자의 미확인 표시와 동일 encrypted slot을 확인한다. 원본 조회·명시 refresh와 정상 ACK/receipt 이후 정리, 단일 POST/receipt를 검증한다. 이는 동시에 준비된 **미확정 1건**의 경쟁 시험이지 모든 기기·모든 시점의 영구 중복 방지를 증명하지 않는다. 신규 HEAD CI 및 실행 로그 확인 전 A 체크 항목의 완료 처리를 하지 않는다.

실제 격리 Supabase 배포/복원, 실제 운영 인증 및 단말, 원어민, 보존 정책 및 책임자 서면 승인: 미실시 또는 미확정. 실제 운영 연결 및 feature flag 변경 없음.


## F. 독립 합성 PostgreSQL 복원 시험 — C5D3D
- 신규 native-isolated-restore job은 기존 6개 native 동시성 matrix와 별개 CI 서비스에서 실제 RPC를 통해 승인자료, 개인 QR 및 2건의 언어 접수증 생성 후 QR 회수. 운영 데이터는 사용하지 않는다.
- `scripts/verify-psi-native-restore.sh`는 GitHub Actions/CI, 명시 합성 모드, 정확한 서비스 컨테이너 ID와 postgres:16, 고정 합성 DB/사용자만 허용. URL/운영 비밀 입력 경로 없음.
- source V19 export를 dump 전에 고정, pg_dump custom archive 생성 및 SHA-256, 빈 별도 DB(template0) 생성, pg_restore --single-transaction --exit-on-error, restored V19 별도 export, 기존 compare-safety 검증기로 39개 테이블 건수·digest 비교. 원본은 quiescent 합성 fixture.
- restored DB에서 exact historical RPC(회수 QR, 2건) 및 RLS/ACL을 원본과 비교. 복원 DB에서만 1건 삭제→inventory 불일치, 남은 접수시각 변조→exporter 거부를 확인하고, 원본 inventory 및 dump hash 불변 확인. 합성 임시파일만 사용하며 자동 제거.
- 본 시험은 실제 PostgreSQL 16 엔진의 물리적 dump/논리 복원 실행 검증을 목표로 한다. source/restore는 동일 격리 CI 인스턴스 내 서로 다른 DB이며, Supabase의 별도 프로젝트·스토리지 객체·실제 Auth 및 운영 역할/전사 데이터 전체 복원은 아님. 39개 테이블 중 빈 테이블이 있을 수 있다. 기존 offline verifier의 databaseRestoreVerified=false 의미를 변경하지 않는다. 신규 job PASS 및 원본 로그 확인 전 완료 처리 금지.


## G. 복원 오류 시정 및 UI 시험 증빙 — C5D3E
- 기준 b7572eb의 모바일 실제 job 149945115758 (run 48774011476) PASS: full two-tab UI race, one POST, exact shared encrypted winner, loser no false receipt, explicit refresh. 기준판의 release 48774011412 및 safety outbox 48774011373, recovery package 48774011421 PASS; company-wide 48774011369 후속 commit으로 취소.
- 동일 기준 native run 48774011452: 기존 6 matrix PASS, 신규 native-isolated-restore job 149945140932 FAIL. 실제 receipt fixture 생성 성공 후 source export에서 relation psi_enterprise_private.participation_action_originals does not exist. 초기 native fixture가 위험 증빙 proposal 설치 지점 전에 종료되는 원인. 실제 dump/restore까지 도달하지 못했음.
- 6ef0cd9: restore-only 분기에서 기존 risk evidence proposal 설치 및 실제 field report revision 6/HQ confirm revision 7 RPC로 before/after PNG 2개 기록. 39개 전체 V19 기준 유지. ca8ee79: source 및 restore 원본 2건 필수, bytes/length/digest 별도 비교. 290e9df: 다른 합성 본사/관리자 계정의 historical RPC 거부(42501) 양쪽 확인, 전체 성공 뒤에만 CI step summary에 archive hash, source/restore inventory hash, V19 fingerprint, table/row counts, 검증 범위 등록. 신규 결과 미확정. 운영 승인 체크 항목 완료 표시 없음.


## H. C5D3F 동일 SHA 자동 승인 증빙 보강 (별도 evidence branch)
- 후보 PR #274의 HEAD `87bf5347d82227dba6672122c09050615a8c9bac`는 변경하지 않았다. 실행 중인 기존 CI를 취소하지 않도록 이 문서와 신규 read-only 도구는 별도 `feat/psi-worker-language-pilot-evidence`에 준비했다. 후보 브랜치에 병합되지 않았다.
- `57e6ffc` scripts/verify-psi-pilot-ci-evidence.mjs: 고정 repo/PR/branch, 정확한 40자리 SHA, 최신 실행 및 attempt, 6 workflow, native 6 matrix + restore 1 job, restore positive/negative 4 log markers, mobile full two-tab 및 interruption 3 log markers를 필수 검사. 실행 중 변경된 PR/CI 상태는 거부. GitHub CLI 읽기 전용 API 사용. 로그 원문 비출력, 실패/대기/취소/누락은 blocked. synthetic_technical_gate_pass도 productionApproved=false.
- `72c27b7` 단위시험 14개: 저장된 evaluator/test 소스를 분리된 JS 스코프에서 실행해 14/14 PASS 확인(테스트 로직만; Node CLI 전체 실행 및 별도 CI는 미실시). 실제 GitHub API 실행/attempt별 jobs/모바일 로그로 evaluator 실행: release 48774627056, mobile 48774626979, outbox 48774627044, recovery 48774627058 PASS. company 48774627124 in_progress, native 48774627033 pending. 결과 blocked, productionApproved=false. Native restore 실제 성공 미확정.
- 사용법(별도 evidence branch checkout, 이미 인증된 읽기 권한 gh CLI): `node --test scripts/verify-psi-pilot-ci-evidence.test.mjs`; `node scripts/verify-psi-pilot-ci-evidence.mjs <현재 PR #274의 정확한 40자리 HEAD SHA>`. API 오류/상태 변경 시 실패로 처리. 새 토큰/운영 비밀 입력·DB 접근 불필요.
- 다음: 기존 PR HEAD CI 완료 결과를 먼저 확인, 특히 복원 job 실제 로그 및 step summary 확인. 실패 시 candidate 브랜치에서 오류 시정. 별도 증빙 브랜치의 변경은 검증 후 필요한 시점에만 candidate로 통합하고, 통합 시 새 HEAD 전체 CI 재검증. 실제 Supabase/Storage/Auth/실단말/원어민 및 책임자 승인 미확정. 운영 변경 없음.


## I. C5D3G — 동일 SHA 합성 기술검증 PASS 증빙
대상: PR #274, `87bf5347d82227dba6672122c09050615a8c9bac`, 2026-12-11 KST. 실제 GitHub Actions API와 attempt별 jobs, native 및 mobile 로그 확인.
| Workflow | Run ID (attempt 1) | Jobs | Result |
|---|---:|---:|---|
| release | 48774627056 | 1 | PASS |
| company-wide | 48774627124 | 2 | PASS |
| mobile | 48774626979 | 1 | PASS |
| outbox | 48774627044 | 1 | PASS |
| native | 48774627033 | 7 | PASS |
| recovery package | 48774627058 | 1 | PASS |

Native restore job 149949731892: 실제 PostgreSQL 16 pg_dump/pg_restore 별도 DB 및 V19 39개 table count/digest 동일, 2 historical receipts/2 binary originals, before/after byte identity, forced RLS/ACL/other-account denial, deletion/chronology tamper rejection 및 source/dump unchanged의 4 PASS marker 확인. Mobile 동일 SHA full two-tab 및 offline/hidden/timeout 4 marker 확인. 기존 실패한 149945140932와 구분. 새 evaluator에 실제 API/로그를 입력한 결과 `synthetic_technical_gate_pass`, blockers=[], productionApproved=false. 총 6 workflows/13 jobs. 이 증빙은 오직 위 SHA에만 해당한다. GitHub step summary의 fingerprint 상세값은 직접 조회하지 못했으므로 기재하지 않는다.
 
`01bfa0b`로 기존 offline recovery workflow에 Node 단위시험 14개를 연결하였다. 다음 candidate HEAD에는 증빙 도구와 문서가 통합되며, 위 SHA의 성공을 신규 SHA 성공으로 간주하지 않는다. 통합 후 동일 SHA 6 workflow 재검증 및 Node 실제 실행 결과 확인. CLI 전체 gh 실행은 별도 읽기 권한 환경에서 확인 필요. 기술 검증은 합성 환경에 한정되며 실제 Supabase 별도 프로젝트, Storage, 운영 Auth, 실단말, 원어민, 개인정보/안전보건/운영 책임자 승인 체크 항목은 계속 미완료. 평가 활성화, 운영 배포 및 DB 변경 금지.

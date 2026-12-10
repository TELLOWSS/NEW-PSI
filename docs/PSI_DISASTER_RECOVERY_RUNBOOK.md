# PSI DISASTER RECOVERY — 격리 시험 운영절차 (P0-4-4)
상태: **개발 후보 / 실제 백업·복구 실행 미연결**. 이 문서와 CLI는 운영 DB를 변경하지 않는다.

## 1. 백업 대상과 분리 보관
- Supabase DB 백업에는 Storage object bytes가 포함되지 않는다. [공식 백업 문서](https://supabase.com/docs/guides/platform/backups)와 [격리 프로젝트 복구](https://supabase.com/docs/guides/platform/clone-project)를 참고한다. DB dump와 실제 비공개 사진 파일을 독립 보존한다.
- DB 전체 dump에는 다른 기업/인증 정보가 포함될 수 있으므로 별도 권한의 암호화된 보관소에서만 취급한다. GitHub, 채팅, 공개 bucket, Vercel 로그에 저장 금지. 파일 목록/해시도 업무 메타데이터다. CLI는 암호화/비밀관리/백업 생성 도구가 아니다.
- 승인된 독립 운영자가 일관된 DB snapshot(또는 쓰기가 중지된 **격리 시험 복제본**)과 그 시점의 Storage 원본을 수집한다. 운영 중 쓰기 중단을 자동 수행하지 않는다. 단순히 동일한 시각 문자열을 기입하는 것으로 일관된 snapshot이 보장되지 않는다.
- 복구 목표 RPO/RTO, 보존기간, 접근자, 암호화·키회수, 외부 불변 저장, 백업 주기, 교차지역 보관, 비용은 운영 환경 확인 및 별도 승인 필요.

## 2. 검증 패키지 계약
Node 22 이상. PostgreSQL 권한 있는 운영자가 read-only SQL을 **격리된 DB**에서 실행:
```sh
psql -X -qAt -v ON_ERROR_STOP=1 -v tenant_id='기업-UUID' -f scripts/export-psi-recovery-inventory.sql > inventory.json
```
DB dump는 기존 승인된 백업 절차에서 확보하고, 아래 경로를 준비한다. Storage 원본은 inventory의 storagePath 각각을 정확히 objects/ 아래 보관한다. SQL export는 inline original hash와 storage metadata 존재 여부를 확인한다. Storage 실제 byte는 CLI가 검사한다.

```text
package/
  manifest.json
  database.dump
  inventory.json
  objects/<tenant-id>/<site-id>/<actor-id>/<request-id>/original
```

manifest.json 스키마(예시값은 자리표시자이며 실제 값으로 교체):
```json
{
  "version": 1,
  "tenantId": "기업 UUID",
  "capturedAt": "inventory.json의 capturedAt",
  "database": {"path":"database.dump","bytes":123,"sha256":"실제 파일 SHA-256"},
  "inventory": {"path":"inventory.json","bytes":456,"sha256":"실제 파일 SHA-256"}
}
```
bytes는 파일의 바이트 길이, sha256은 소문자 64자리. trusted backup exporter가 기록한 원본 manifest의 SHA-256을 패키지와 별개의 접근통제된 장소(외부 감사 기록 등)에 보존한다. 검사 직전에 패키지에서 계산한 해시를 신뢰 기준으로 삼으면 변조 탐지 근거가 되지 않는다. manifest는 서명 또는 외부 WORM 그 자체가 아니다.

## 3. 실제 파일 검증
```sh
node scripts/verify-psi-recovery-package.mjs verify /secure/package <independent-manifest-sha256>
```
검증 결과 package_bytes_verified: pinned manifest, dump, inventory, 참조된 외부 사진 원본의 길이/해시, 기업/현장/요청 경로, 전체 리비전 연결성 검사 완료. **DB 복원 성공 아님**. 파일은 신뢰된 읽기 전용 스냅샷 디렉터리에서 검사한다. symlink 금지; 악의적 동시 파일 교체/OS 관리자 공격에 대한 보장은 없다. inventory 최대 100,000 checks/events 및 JSON 100MiB. 참조되지 않은 orphan object 및 전체 서비스 파일/테이블은 범위 밖.

## 4. 독립 승인 및 복구 모의훈련
제작자 workspace=creator:
1. backup_verify: 기업, 백업 식별번호, 독립 보관 manifest SHA-256, 사건/사유 고정. 독립 승인자 확인.
2. restore_request: 동일 백업 식별번호/manifest digest, 정확한 격리 시험 project ref 입력 및 독립 승인. ref 형식 확인만 수행; 실제 프로젝트의 격리 여부를 운영자가 별도 검증해야 함. 운영 DB 덮어쓰기 금지.
3. 인프라 관리자가 별도 승인된 절차로 격리 복구 프로젝트를 구성하고, Storage 원본/설정, Auth 설정 및 필요한 기능을 복원한다. 통제센터는 DB 복원 API를 호출하지 않는다.
4. 복구 DB에서 inventory를 다시 독립 추출하고 복구된 실제 파일을 별도 package로 저장, 독립 manifest SHA-256 기록. 양쪽 패키지 검증:
```sh
node scripts/verify-psi-recovery-package.mjs compare /secure/source <source-manifest-sha256> /secure/restored <restored-manifest-sha256>
```
package_and_equipment_inventory_match는 점검·리비전·원본 해시 및 행의 canonical fingerprint 일치이며, DB 전체 복구나 데이터베이스의 진위/일관성, 사용자 권한, 다른 PSI 업무, 앱 정상동작을 보증하지 않는다. 실제 Auth/MFA/RLS, Storage, 2개 기업/15현장, 현장→HQ→경영진, 오프라인 queue replay, API, 감사, RPO/RTO를 각각 시험한다. 결과와 실패 증빙을 외부 안전한 감사 저장소에 남긴다.
5. 롤백 요청은 Vercel 프로젝트 ID, 실제 대상 deployment ID, 정확한 Git commit SHA를 승인에 고정한다. 후보 배포가 해당 프로젝트 및 커밋과 일치하는지, DB 스키마/queue v2 호환성, 보존 정책, production alias/rollback 권한을 별도 확인한다. 현재 자동 rollback/promote API 없음. 운영 전환에는 별도 승인 필수.

## 5. 검증
```sh
node --test scripts/verify-psi-recovery-package.test.mjs
```
합성 데이터 시험이다. 신규 CI/실제 격리 복구 환경/운영 데이터 백업 상태/보존기간/스냅샷 일관성/외부 파일 수집/복구 API/실제 Vercel rollback 미검증. 원본 삭제, 자동 재시도 복구, 계정·secret 변경 없음.

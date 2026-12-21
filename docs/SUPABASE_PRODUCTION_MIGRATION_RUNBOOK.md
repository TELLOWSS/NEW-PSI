# Supabase 원격 DB 마이그레이션 및 7개 현장 RBAC 적용 런북

이 문서는 `NEW-PSI`의 다현장(7개 현장 이상)·본사 통합 관제 운영 전환을 위해 Supabase SQL Editor에서 실행해야 하는 SQL 마이그레이션 순서와 검증 절차를 정리합니다.

> **원칙:** 모든 SQL 파일은 `begin; ... commit;` 트랜잭션과 `if not exists` 구문으로 작성되어 기존 운영 데이터를 보존하며 재실행(멱등성)이 가능합니다. 실행 전 Supabase 대시보드에서 **수동 백업 스냅샷**을 확보하세요.

---

## 1. 권장 실행 순서

1. **보안·API 사용량 기반**
   - `supabase_api_security_migration.sql`
   - `supabase_rls_policies.sql`
2. **근로자·교육·서명 무결성**
   - `supabase_workers_trade_team_migration.sql`
   - `supabase_workers_soft_delete_migration.sql`
   - `supabase_training_ack_migration.sql`
   - `supabase_training_session_targeting_migration.sql`
   - `supabase_training_signature_integrity_migration.sql`
   - `supabase_worker_auth_gateway_migration.sql`
3. **보호사건 폐루프 & 하네스 이력**
   - `supabase_harness_workflow_migration.sql`
   - `supabase_safety_integrity_migration.sql`
   - `supabase_safety_case_closed_loop_migration.sql`
4. **관리자 위험 기준 & 이력 & 현장/세부작업 확장**
   - `supabase_survey_risk_baselines_migration.sql`
   - `supabase_survey_risk_baseline_history_migration.sql`
   - `supabase_survey_risk_baselines_scope_migration.sql` *(현장×월×공종×세부작업 확장)*
5. **다현장·멀티테넌트 RBAC / RLS 정책**
   - `supabase_tenant_site_rbac_rls_migration.sql`

---

## 2. JWT `app_metadata` 클레임 규약

Supabase Auth 사용자별 `app_metadata`에 아래 필드를 서버 관리자 스크립트로 부여합니다(`user_metadata`는 사용자가 임의 수정 가능하므로 절대 권한 판정에 사용하지 않습니다).

```json
{
  "tenant_id": "corp-yongin-partner",
  "psi_role": "site_manager",
  "allowed_site_ids": ["site-yongin-23", "site-pyeongtaek-01"]
}
```

| 역할(`psi_role`) | 접근 가능 현장 | 기준 변경/승인 | 전사 포트폴리오 |
| --- | --- | :---: | :---: |
| `hq_executive` | 같은 `tenant_id` 전체 현장 | 허용 | 허용 |
| `site_manager` | `allowed_site_ids` 포함 현장만 | 허용 | 제한 |
| `field_supervisor` | `allowed_site_ids` 포함 현장만 | 읽기/점검 등록 | 제한 |

---

## 3. 적용 후 필수 검증 쿼리

```sql
-- 1) 주요 테이블 RLS 활성화 확인
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('workers', 'training_sessions', 'safety_cases', 'survey_risk_baselines')
order by tablename;

-- 2) 다현장 RBAC 정책 등록 확인
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and policyname like '%_tenant_site_%'
order by tablename, policyname;

-- 3) 관리자 기준 테이블 현장×월×공종×세부작업 스키마 확인
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'survey_risk_baselines'
order by ordinal_position;
```

## 4. 회귀 점검 체크리스트

- [ ] `hq_executive` 계정으로 소속 테넌트의 모든 현장 데이터 조회 가능 여부
- [ ] `site_manager` 계정으로 미허용 `site_id` 조회/수정 시 0건 또는 차단(fail-closed) 확인
- [ ] 타 `tenant_id` 데이터 교차 접근 불가 확인
- [ ] 관리자 API(`/api/admin/safety-management`)에서 `list-history`, `safety-cases` 정상 응답 확인
- [ ] 배포 후 `node scripts/check-security-headers.mjs --url <프로덕션URL>` `7/7 passed` 확인

-- Multi-Tenant & Multi-Site RBAC/RLS Migration (2026-12-22)
-- 목적:
-- - 본사(hq_executive) / 현장소장·안전관리자(site_manager) / 현장감독(field_supervisor) 역할 기반 행 수준 격리
-- - app_metadata.tenant_id, app_metadata.psi_role, app_metadata.allowed_site_ids 기반 fail-closed RLS
-- - 기존 단일 현장 레코드는 tenant_id='default', site_id='default'로 안전하게 보존

begin;

create or replace function public.psi_current_tenant_id()
returns text
language sql
stable
as $$
    select nullif(trim(coalesce(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')), '');
$$;

create or replace function public.psi_current_role()
returns text
language sql
stable
as $$
    select nullif(trim(coalesce(auth.jwt() -> 'app_metadata' ->> 'psi_role', '')), '');
$$;

create or replace function public.psi_allowed_site_ids()
returns text[]
language sql
stable
as $$
    select coalesce(
        array(
            select trim(value)
            from jsonb_array_elements_text(coalesce(auth.jwt() -> 'app_metadata' -> 'allowed_site_ids', '[]'::jsonb)) as value
            where length(trim(value)) > 0
        ),
        array[]::text[]
    );
$$;

create or replace function public.psi_can_access_site(row_tenant_id text, row_site_id text)
returns boolean
language sql
stable
as $$
    select (
        public.psi_current_tenant_id() is not null
        and row_tenant_id = public.psi_current_tenant_id()
        and (
            public.psi_current_role() = 'hq_executive'
            or (
                public.psi_current_role() in ('site_manager', 'field_supervisor')
                and row_site_id = any(public.psi_allowed_site_ids())
            )
        )
    );
$$;

-- 대상 테이블에 tenant_id / site_id 컬럼을 안전하게 보강(테이블 존재 시에만 적용)
do $$
declare
    tbl text;
begin
    foreach tbl in array array['workers', 'training_sessions', 'safety_cases', 'survey_risk_baselines']
    loop
        if exists (
            select 1 from information_schema.tables
            where table_schema = 'public' and table_name = tbl
        ) then
            execute format('alter table public.%I add column if not exists tenant_id text not null default ''default''', tbl);
            execute format('alter table public.%I add column if not exists site_id text not null default ''default''', tbl);
            execute format('create index if not exists %I on public.%I (tenant_id, site_id)', tbl || '_tenant_site_idx', tbl);
            execute format('alter table public.%I enable row level security', tbl);

            execute format('drop policy if exists %I on public.%I', tbl || '_tenant_site_select', tbl);
            execute format(
                'create policy %I on public.%I for select to authenticated using (public.psi_can_access_site(tenant_id, site_id))',
                tbl || '_tenant_site_select',
                tbl
            );

            execute format('drop policy if exists %I on public.%I', tbl || '_tenant_site_write', tbl);
            execute format(
                'create policy %I on public.%I for all to authenticated using (public.psi_can_access_site(tenant_id, site_id) and public.psi_current_role() in (''hq_executive'', ''site_manager'')) with check (public.psi_can_access_site(tenant_id, site_id) and public.psi_current_role() in (''hq_executive'', ''site_manager''))',
                tbl || '_tenant_site_write',
                tbl
            );
        end if;
    end loop;
end $$;

commit;

-- 적용 후 검증 쿼리:
-- select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('workers','training_sessions','safety_cases','survey_risk_baselines');
-- select schemaname, tablename, policyname, cmd from pg_policies where schemaname = 'public' and policyname like '%_tenant_site_%' order by tablename;

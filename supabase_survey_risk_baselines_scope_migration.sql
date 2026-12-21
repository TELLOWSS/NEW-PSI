-- Survey Risk Baselines Scope Extension Migration (2026-12-22)
-- 목적:
-- - 기존 (month_key, trade) 기준 모델을 (site_id, month_key, trade, task_key)로 확장
-- - 기존 행은 site_id='default', task_key=''로 보존해 하위 호환성 100% 유지

begin;

alter table public.survey_risk_baselines
    add column if not exists site_id text not null default 'default';

alter table public.survey_risk_baselines
    add column if not exists task_key text not null default '';

alter table public.survey_risk_baselines
    drop constraint if exists survey_risk_baselines_month_key_trade_key;

create unique index if not exists survey_risk_baselines_scope_uidx
    on public.survey_risk_baselines (site_id, month_key, trade, task_key);

create index if not exists survey_risk_baselines_site_month_idx
    on public.survey_risk_baselines (site_id, month_key desc, trade);

commit;

-- 적용 후 검증:
-- select site_id, month_key, trade, task_key, level from public.survey_risk_baselines order by site_id, month_key desc, trade;

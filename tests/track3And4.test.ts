import { describe, expect, it } from 'vitest';
import {
    canAccessSite,
    canApproveWorkerRecord,
    canMutateSiteBaseline,
    canViewExecutivePortfolio,
    filterRowsByTenantScope,
    parseTenantScopeFromClaims,
} from '../lib/server/tenantRbac';
import {
    getManagerRiskBaselineKey,
    resolveScopedManagerRiskBaseline,
    type ManagerRiskBaselineMap,
} from '../utils/surveyRiskGap';
import { buildHierarchicalSafetyAnalysis } from '../utils/hierarchicalSafetyAnalytics';
import { buildHierarchicalAnalyticsDeckSpec } from '../utils/hierarchicalAnalyticsPptx';
import type { WorkerRecord } from '../types';

describe('Track 3: multi-tenant RBAC policy engine', () => {
    it('fails closed when JWT app_metadata claims are missing or incomplete', () => {
        expect(parseTenantScopeFromClaims(null)).toBeNull();
        expect(parseTenantScopeFromClaims({})).toBeNull();
        expect(parseTenantScopeFromClaims({ app_metadata: { tenant_id: 't1', psi_role: 'site_manager' } })).toBeNull();
        expect(canAccessSite(null, 't1', 's1')).toBe(false);
        expect(filterRowsByTenantScope([{ tenant_id: 't1', site_id: 's1' }], null)).toEqual([]);
    });

    it('isolates tenants and restricts site_manager / field_supervisor to allowed sites', () => {
        const hq = parseTenantScopeFromClaims({
            sub: 'u-hq',
            app_metadata: { tenant_id: 'corp-a', psi_role: 'hq_executive', allowed_site_ids: [] },
        });
        const siteMgr = parseTenantScopeFromClaims({
            sub: 'u-mgr',
            app_metadata: { tenant_id: 'corp-a', psi_role: 'site_manager', allowed_site_ids: ['site-1'] },
        });
        const sup = parseTenantScopeFromClaims({
            sub: 'u-sup',
            app_metadata: { tenant_id: 'corp-a', psi_role: 'field_supervisor', allowed_site_ids: ['site-1'] },
        });

        expect(canViewExecutivePortfolio(hq)).toBe(true);
        expect(canViewExecutivePortfolio(siteMgr)).toBe(false);
        expect(canAccessSite(hq, 'corp-a', 'site-7')).toBe(true);
        expect(canAccessSite(hq, 'corp-b', 'site-1')).toBe(false);
        expect(canAccessSite(siteMgr, 'corp-a', 'site-1')).toBe(true);
        expect(canAccessSite(siteMgr, 'corp-a', 'site-2')).toBe(false);
        expect(canMutateSiteBaseline(siteMgr, 'corp-a', 'site-1')).toBe(true);
        expect(canMutateSiteBaseline(sup, 'corp-a', 'site-1')).toBe(false);
        expect(canApproveWorkerRecord(sup, 'corp-a', 'site-1')).toBe(false);

        const rows = [
            { id: '1', tenant_id: 'corp-a', site_id: 'site-1' },
            { id: '2', tenant_id: 'corp-a', site_id: 'site-2' },
            { id: '3', tenant_id: 'corp-b', site_id: 'site-1' },
        ];
        expect(filterRowsByTenantScope(rows, hq).map((r) => r.id)).toEqual(['1', '2']);
        expect(filterRowsByTenantScope(rows, siteMgr).map((r) => r.id)).toEqual(['1']);
    });
});

describe('Track 3: scoped manager risk baselines', () => {
    it('keeps legacy month::trade keys compatible and resolves 4-tier fallback precedence', () => {
        expect(getManagerRiskBaselineKey('2026-12', '형틀')).toBe('2026-12::형틀');
        expect(getManagerRiskBaselineKey('2026-12', '형틀', { siteId: 'site-1', taskKey: '단부해체' })).toBe(
            'site-1::2026-12::형틀::단부해체',
        );

        const baselines: ManagerRiskBaselineMap = {
            '2026-12::형틀': { trade: '형틀', monthKey: '2026-12', level: '중', updatedAt: '1' },
            'site-1::2026-12::형틀::*': { trade: '형틀', monthKey: '2026-12', siteId: 'site-1', level: '하', updatedAt: '2' },
            'site-1::2026-12::형틀::단부해체': { trade: '형틀', monthKey: '2026-12', siteId: 'site-1', taskKey: '단부해체', level: '상', updatedAt: '3' },
        };

        expect(resolveScopedManagerRiskBaseline(baselines, '2026-12', '형틀', { siteId: 'site-1', taskKey: '단부해체' })?.level).toBe('상');
        expect(resolveScopedManagerRiskBaseline(baselines, '2026-12', '형틀', { siteId: 'site-1', taskKey: '일반조립' })?.level).toBe('하');
        expect(resolveScopedManagerRiskBaseline(baselines, '2026-12', '형틀', { siteId: 'site-9' })?.level).toBe('중');
    });
});

describe('Track 4: executive analytics PPTX deck specification', () => {
    it('builds a 4-slide executive summary deck from hierarchical analytics', () => {
        const makeRecord = (id: string, patch: Partial<WorkerRecord>): WorkerRecord => ({
            id,
            name: '홍길동',
            jobField: '형틀',
            nationality: '대한민국',
            date: '2026-11-15',
            safetyScore: 82,
            safetyLevel: '고급',
            strengths: [],
            weakAreas: [],
            suggestions: [],
            handwrittenAnswers: [{ questionNumber: '1', answerText: '확인', koreanTranslation: '확인' }],
            fullText: '',
            ...patch,
        } as WorkerRecord);

        const analysis = buildHierarchicalSafetyAnalysis([
            makeRecord('r1', { name: '김민수', nationality: '대한민국', safetyScore: 84, siteName: '용인현장' } as Partial<WorkerRecord>),
            makeRecord('r2', { name: '응우옌', nationality: '베트남', safetyScore: 68, siteName: '용인현장' } as Partial<WorkerRecord>),
        ]);

        const spec = buildHierarchicalAnalyticsDeckSpec(analysis, { asOfDate: '2026-12-22' });
        expect(spec.totalSlides).toBe(4);
        expect(spec.fileName).toContain('2026-12-22');
        expect(spec.fileName.endsWith('.pptx')).toBe(true);
        expect(spec.slides.map((s) => s.kind)).toEqual([
            'cover_summary',
            'site_comparison',
            'trade_nationality',
            'worker_cohorts',
        ]);
        expect(spec.slides[0].kpiCards?.some((c) => c.value.includes('-16점'))).toBe(true);
    });
});

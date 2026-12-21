export type PsiTenantRole = 'hq_executive' | 'site_manager' | 'field_supervisor';

export interface TenantScopeContext {
    tenantId: string;
    role: PsiTenantRole;
    allowedSiteIds: readonly string[];
    actorId?: string;
}

const VALID_ROLES = new Set<PsiTenantRole>([
    'hq_executive',
    'site_manager',
    'field_supervisor',
]);

const normalizeIdentifier = (value: unknown): string => String(value || '').trim();

export const parseTenantScopeFromClaims = (
    claims: Record<string, unknown> | null | undefined,
): TenantScopeContext | null => {
    if (!claims || typeof claims !== 'object') return null;
    const appMeta = claims.app_metadata;
    if (!appMeta || typeof appMeta !== 'object') return null;

    const meta = appMeta as Record<string, unknown>;
    const tenantId = normalizeIdentifier(meta.tenant_id);
    const roleRaw = normalizeIdentifier(meta.psi_role) as PsiTenantRole;

    if (!tenantId || !VALID_ROLES.has(roleRaw)) return null;

    const rawSites = meta.allowed_site_ids;
    const allowedSiteIds = Array.isArray(rawSites)
        ? Array.from(new Set(rawSites.map(normalizeIdentifier).filter(Boolean)))
        : [];

    if (roleRaw !== 'hq_executive' && allowedSiteIds.length === 0) {
        return null;
    }

    const actorId = normalizeIdentifier(claims.sub) || undefined;
    return {
        tenantId,
        role: roleRaw,
        allowedSiteIds,
        actorId,
    };
};

export const canAccessSite = (
    ctx: TenantScopeContext | null | undefined,
    tenantId: string,
    siteId: string,
): boolean => {
    if (!ctx) return false;
    const targetTenant = normalizeIdentifier(tenantId);
    const targetSite = normalizeIdentifier(siteId);
    if (!targetTenant || !targetSite) return false;
    if (ctx.tenantId !== targetTenant) return false;
    if (ctx.role === 'hq_executive') return true;
    return ctx.allowedSiteIds.includes(targetSite);
};

export const canViewExecutivePortfolio = (
    ctx: TenantScopeContext | null | undefined,
): boolean => Boolean(ctx && ctx.role === 'hq_executive');

export const canMutateSiteBaseline = (
    ctx: TenantScopeContext | null | undefined,
    tenantId: string,
    siteId: string,
): boolean => {
    if (!ctx) return false;
    if (ctx.role !== 'hq_executive' && ctx.role !== 'site_manager') return false;
    return canAccessSite(ctx, tenantId, siteId);
};

export const canApproveWorkerRecord = (
    ctx: TenantScopeContext | null | undefined,
    tenantId: string,
    siteId: string,
): boolean => {
    if (!ctx) return false;
    if (ctx.role !== 'hq_executive' && ctx.role !== 'site_manager') return false;
    return canAccessSite(ctx, tenantId, siteId);
};

export const filterRowsByTenantScope = <
    T extends { tenant_id?: string | null; site_id?: string | null },
>(
    rows: readonly T[],
    ctx: TenantScopeContext | null | undefined,
): T[] => {
    if (!ctx) return [];
    return rows.filter((row) => {
        const rowTenant = normalizeIdentifier(row.tenant_id);
        const rowSite = normalizeIdentifier(row.site_id);
        return canAccessSite(ctx, rowTenant, rowSite);
    });
};

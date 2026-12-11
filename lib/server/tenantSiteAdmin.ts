import { requireTenantContext, sendTenantError, TenantAccessError } from './tenantAuth.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = (): never => { throw new TenantAccessError(400, 'SITE_ADMIN_INPUT', '현장과 계정 및 변경 사유를 확인해 주세요.'); };
const id = (v: unknown): string => typeof v === 'string' && uuid.test(v) ? v.toLowerCase() : invalid();
const text = (v: unknown, max: number): string => typeof v === 'string' && v.trim().length >= 2 && v.length <= max ? v.trim() : invalid();
const roles = ['field','hq','executive'];
function parse(value: unknown): Record<string, unknown> {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  if (!raw || Buffer.byteLength(raw) > 4096) return invalid();
  let b; try { b = JSON.parse(raw); } catch { return invalid(); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return invalid();
  return b;
}
export default async function tenantSiteAdmin(req: any, res: any) {
  if (process.env.PSI_ENTERPRISE_SITE_ADMIN_ENABLED !== 'true')
    return res.status(503).json({ ok:false, code:'SITE_ADMIN_NOT_READY', message:'본사 현장·계정 관리 기능은 아직 운영 승인되지 않았습니다.' });
  if (!['GET','POST'].includes(req.method)) { res.setHeader('Allow','GET, POST'); return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'}); }
  try {
    const c = await requireTenantContext(req,['owner','admin']);
    if (Object.keys(req.query || {}).some(k => k !== 'resource')) return invalid();
    const params = {p_tenant:c.tenantId,p_action:'list',p_site:null as string|null,p_name:null as string|null,p_target:null as string|null,p_role:null as string|null,p_reason:null as string|null};
    if (req.method === 'POST') {
      const b = parse(req.body);
      if (b.action !== 'create_site' && b.action !== 'assign' && b.action !== 'revoke') return invalid();
      params.p_action = b.action;
      const keys = b.action === 'create_site' ? ['action','name','reason'] : b.action === 'assign' ? ['action','siteId','userId','workRole','reason'] : ['action','siteId','userId','reason'];
      if (Object.keys(b).some(k => !keys.includes(k))) return invalid();
      params.p_reason = text(b.reason,500);
      if (b.action === 'create_site') params.p_name = text(b.name,160);
      else {
        params.p_site = id(b.siteId); params.p_target = id(b.userId);
        if (params.p_target === c.userId.toLowerCase()) return invalid();
        if (b.action === 'assign') { if (typeof b.workRole !== 'string' || !roles.includes(b.workRole)) return invalid(); params.p_role = b.workRole; }
      }
    }
    const {data,error} = await c.client.rpc('psi_enterprise_site_admin',params);
    if (error) {
      if (error.code === '42501') throw new TenantAccessError(403,'SITE_ADMIN_FORBIDDEN','본사 개설권한 또는 대상 현장 소속을 확인해 주세요.');
      if (['23505','40001'].includes(error.code)) throw new TenantAccessError(409,'SITE_ADMIN_CONFLICT','이미 등록된 현장이거나 기존 권한과 충돌합니다.');
      if (['22023','23514'].includes(error.code)) return invalid();
      throw new TenantAccessError(503,'SITE_ADMIN_UNAVAILABLE','현장 관리 저장소를 확인할 수 없습니다.');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TenantAccessError(503,'SITE_ADMIN_UNAVAILABLE','현장 관리 응답을 확인할 수 없습니다.');
    if (req.method === 'GET') {
      if (!Array.isArray(data.sites) || !Array.isArray(data.members) || !Array.isArray(data.assignments) ||
          data.sites.length > 500 || data.members.length > 500 || data.assignments.length > 2000)
        throw new TenantAccessError(503,'SITE_ADMIN_SCOPE_LIMIT','관리 목록의 범위를 확인해 주세요. 일부 목록으로 변경하지 않습니다.');
    } else if (data.action !== params.p_action || typeof data.siteId !== 'string' || !uuid.test(data.siteId) || (params.p_site && data.siteId !== params.p_site)) {
      throw new TenantAccessError(503,'SITE_ADMIN_UNAVAILABLE','처리 결과를 확인할 수 없습니다. 목록을 다시 조회해 주세요.');
    }
    return res.status(200).json({ok:true,result:req.method==='GET'?{...data,canReconcileDeployment:c.role==='owner'}:data});
  } catch (error) { return sendTenantError(res,error); }
}

import {createHash} from 'node:crypto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantAccountInvites';
const m=vi.hoisted(()=>({auth:vi.fn(),principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),requireTenantContext:m.auth,authenticateTenantUser:m.principal}));
const tenant='e9200000-0000-4000-8000-000000000001',site='e9200000-0000-4000-8000-000000000002';
function response(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
const enable=()=>{vi.stubEnv('PSI_ENTERPRISE_INVITES_ENABLED','true');vi.stubEnv('PSI_ENTERPRISE_SITE_ADMIN_ENABLED','true');};
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('invite API',()=>{
 it('is unavailable by default',async()=>{vi.stubEnv('PSI_ENTERPRISE_INVITES_ENABLED','false');const r=response();await handler({method:'POST'},r);expect(r.status).toHaveBeenCalledWith(503);expect(m.auth).not.toHaveBeenCalled();});
 it('issues a random one-time code and sends only hash to database',async()=>{
  enable();m.auth.mockResolvedValue({tenantId:tenant,role:'owner',client:{rpc:m.rpc}});m.rpc.mockResolvedValue({data:{id:site,state:'issued',expiresAt:'2026-12-11T00:00:00Z'},error:null});
  const r=response();await handler({method:'POST',query:{resource:'account-invites'},body:{action:'issue',siteId:site,email:'FIELD@example.test',workRole:'field',reason:'approved'}},r);
  expect(r.status).toHaveBeenCalledWith(200);const token=r.json.mock.calls[0][0].result.token;expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(m.rpc.mock.calls[0][1]).toMatchObject({p_tenant:tenant,p_email:'field@example.test',p_hash:createHash('sha256').update(token).digest('hex')});
  expect(JSON.stringify(m.rpc.mock.calls)).not.toContain(token);
 });
 it('uses identity without membership for acceptance and returns pending only',async()=>{
  enable();m.principal.mockResolvedValue({client:{rpc:m.rpc}});m.rpc.mockResolvedValue({data:{state:'verified_pending_scope'},error:null});
  const r=response();await handler({method:'POST',query:{resource:'account-invite-accept'},body:{token:'a'.repeat(43)}},r);
  expect(m.auth).not.toHaveBeenCalled();expect(r.json).toHaveBeenCalledWith({ok:true,result:{state:'verified_pending_scope'}});
 });
});

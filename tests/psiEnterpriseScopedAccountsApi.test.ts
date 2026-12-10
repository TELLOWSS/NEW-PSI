import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantScopedAccounts';
const m=vi.hoisted(()=>({auth:vi.fn(),principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),requireTenantContext:m.auth,authenticateTenantUser:m.principal}));
const tenant='e9300000-0000-4000-8000-000000000001',invite='e9300000-0000-4000-8000-000000000002';
const enable=()=>{for(const k of ['PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('scoped directory API',()=>{
 it('defaults to disabled',async()=>{vi.stubEnv('PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','false');const r=res();await handler({method:'GET'},r);expect(r.status).toHaveBeenCalledWith(503);expect(m.principal).not.toHaveBeenCalled()});
 it('uses identity only; rejects client scope overrides',async()=>{
  enable();m.principal.mockResolvedValue({client:{rpc:m.rpc}});m.rpc.mockResolvedValue({data:{assignments:[]},error:null});
  const bad=res();await handler({method:'GET',query:{resource:'scoped-directory',siteId:invite}},bad);expect(bad.status).toHaveBeenCalledWith(400);expect(m.rpc).not.toHaveBeenCalled();
  const good=res();await handler({method:'GET',query:{resource:'scoped-directory'}},good);expect(m.auth).not.toHaveBeenCalled();expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scope_directory',{});expect(good.json).toHaveBeenCalledWith({ok:true,result:{assignments:[]}});
 });
 it('requires company authority for administration',async()=>{
  enable();m.auth.mockResolvedValue({tenantId:tenant,client:{rpc:m.rpc}});m.rpc.mockResolvedValue({data:{id:invite,state:'active'},error:null});
  const r=res();await handler({method:'POST',query:{resource:'scoped-account-admin'},body:{action:'activate',inviteId:invite,reason:'approved'}},r);
  expect(m.auth).toHaveBeenCalledWith(expect.anything(),['owner','admin']);expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_scope_admin',{p_tenant:tenant,p_action:'activate',p_invite:invite,p_reason:'approved'});expect(r.status).toHaveBeenCalledWith(200);
 });
 it('projects authenticated assignment fields and denies forged roles or duplicate scope',async()=>{
  enable();m.principal.mockResolvedValue({client:{rpc:m.rpc}});
  const row={tenant_id:tenant,tenant_name:'Synthetic tenant',site_id:invite,site_name:'Synthetic site',work_role:'field'};
  const req={method:'GET',query:{resource:'scoped-directory'}};
  m.rpc.mockResolvedValueOnce({data:{assignments:[{...row,secret:'hidden'}]},error:null});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{assignments:[row]}});
  m.rpc.mockResolvedValueOnce({data:{assignments:[{...row,work_role:'creator'}]},error:null});
  const forged=res();await handler(req,forged);expect(forged.status).toHaveBeenCalledWith(503);
  m.rpc.mockResolvedValueOnce({data:{assignments:[row,row]},error:null});
  const duplicate=res();await handler(req,duplicate);expect(duplicate.status).toHaveBeenCalledWith(503);
 });

});

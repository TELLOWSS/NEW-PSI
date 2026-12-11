import { afterEach,describe,expect,it,vi } from 'vitest';
import handler from '../lib/server/tenantSiteAdmin';
const mock=vi.hoisted(()=>({auth:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),requireTenantContext:mock.auth}));
const tenant='e9100000-0000-4000-8000-000000000001',actor='e9100000-0000-4000-8000-000000000002',site='e9100000-0000-4000-8000-000000000003',target='e9100000-0000-4000-8000-000000000004';
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('enterprise site admin HTTP boundary',()=>{
 it('rejects disabled feature before authentication',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_SITE_ADMIN_ENABLED','false');const r=res();
  await handler({method:'POST'},r);expect(r.status).toHaveBeenCalledWith(503);expect(mock.auth).not.toHaveBeenCalled();
 });
 it('uses verified company context and rejects extra inputs and self-assignment',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_SITE_ADMIN_ENABLED','true');mock.auth.mockResolvedValue({tenantId:tenant,userId:actor,client:{rpc:mock.rpc}});
  for(const body of [{action:'create_site',name:'New site',reason:'approved',tenantId:site},{action:'assign',siteId:site,userId:actor,workRole:'hq',reason:'self'}]){
   const r=res();await handler({method:'POST',body},r);expect(r.status).toHaveBeenCalledWith(400);
  }
  expect(mock.rpc).not.toHaveBeenCalled();
  mock.rpc.mockResolvedValue({data:{siteId:site,action:'assign'},error:null});
  const r=res();await handler({method:'POST',body:{action:'assign',siteId:site,userId:target,workRole:'field',reason:'approved'}},r);
  expect(mock.auth).toHaveBeenCalledWith(expect.anything(),['owner','admin']);
  expect(mock.rpc).toHaveBeenCalledWith('psi_enterprise_site_admin',{p_tenant:tenant,p_action:'assign',p_site:site,p_name:null,p_target:target,p_role:'field',p_reason:'approved'});
  expect(r.status).toHaveBeenCalledWith(200);
 });
 it('derives deployment reconciliation capability from verified membership, not RPC or client claims',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_SITE_ADMIN_ENABLED','true');
  for(const role of ['owner','admin']){
   mock.auth.mockResolvedValue({tenantId:tenant,userId:actor,role,client:{rpc:mock.rpc}});
   mock.rpc.mockResolvedValue({data:{sites:[],members:[],assignments:[],canReconcileDeployment:role!=='owner'},error:null});
   const r=res();await handler({method:'GET'},r);expect(r.json).toHaveBeenCalledWith({ok:true,result:{sites:[],members:[],assignments:[],canReconcileDeployment:role==='owner'}});
  }
 });
 it('fails closed on denied database grant and incomplete list',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_SITE_ADMIN_ENABLED','true');mock.auth.mockResolvedValue({tenantId:tenant,userId:actor,client:{rpc:mock.rpc}});
  mock.rpc.mockResolvedValueOnce({error:{code:'42501',message:'private data'}}).mockResolvedValueOnce({data:{sites:[],members:[]},error:null});
  const a=res(),b=res();await handler({method:'GET'},a);await handler({method:'GET'},b);
  expect(a.status).toHaveBeenCalledWith(403);expect(JSON.stringify(a.json.mock.calls)).not.toContain('private data');expect(b.status).toHaveBeenCalledWith(503);
 });
});

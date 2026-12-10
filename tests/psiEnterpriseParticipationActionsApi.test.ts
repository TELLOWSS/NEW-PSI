import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantParticipationActions';
const m=vi.hoisted(()=>({principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
const id=(n:number)=>'e9500000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),releaseId=id(3),responseId=id(4),requestId=id(5),receivedAt='2026-12-10T11:11:00Z';
const req={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'participation-actions',site,releaseId},body:{responseId,requestId,expected:0,action:'report',note:'Synthetic field control record'}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_PARTICIPATION_ACTIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('worker risk follow-up API',()=>{
 it('defaults off and rejects forged role, grade or work clearance',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_PARTICIPATION_ACTIONS_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const body of [{...req.body,role:'hq'},{...req.body,grade:'low'},{...req.body,workAuthorized:true},{...req.body,note:'x'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('returns exact receipt and fails closed on mismatched acknowledgment or stale revision',async()=>{
  enable();const ack={responseId,requestId,revision:1,state:'reported',receivedAt};
  m.rpc.mockResolvedValueOnce({data:ack,error:null}).mockResolvedValueOnce({data:{...ack,responseId:id(6)},error:null}).mockResolvedValueOnce({data:null,error:{code:'40001'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_participation_action_write',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_response:responseId,p_request:requestId,p_expected:0,p_action:'report'}));
  const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);
  const conflict=res();await handler(req,conflict);expect(conflict.status).toHaveBeenCalledWith(409);
 });
 it('projects only aggregates and rejects inconsistent counts and caller scope override',async()=>{
  enable();const get={method:'GET',query:{resource:'participation-action-overview'},headers:{}};
  const row={tenant_id:tenant,site_id:site,tenant_name:'Synthetic tenant',site_name:'Synthetic site',work_role:'executive',response_count:3,high_count:2,pending_count:1,reported_count:1,returned_count:0,confirmed_count:1,high_unconfirmed:1};
  m.rpc.mockResolvedValueOnce({data:{asOf:receivedAt,restrictedSites:0,rows:[{...row,note:'private',worker_id:id(9)}]},error:null}).mockResolvedValueOnce({data:{asOf:receivedAt,restrictedSites:0,rows:[{...row,confirmed_count:3}]},error:null});
  const ok=res();await handler(get,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{asOf:receivedAt,restrictedSites:0,rows:[row]}});
  const impossible=res();await handler(get,impossible);expect(impossible.status).toHaveBeenCalledWith(503);
  const override=res();await handler({...get,headers:{'x-psi-tenant-id':tenant}},override);expect(override.status).toHaveBeenCalledWith(400);
 });
});
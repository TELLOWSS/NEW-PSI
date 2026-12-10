import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantParticipation';
const m=vi.hoisted(()=>({principal:vi.fn(),context:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal,requireTenantContext:m.context}));
const id=(n:number)=>'e9800000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),releaseId=id(3),workerId=id(4),requestId=id(5),receivedAt='2026-12-10T11:00:00Z';
const req={method:'POST',headers:{},query:{resource:'worker-participation',releaseId,workerId},body:{requestId,task:'Synthetic task',hazard:'Synthetic hazard',grade:'high',measure:'Synthetic measure',commitment:'Synthetic commitment'}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});m.context.mockResolvedValue({tenantId:tenant,client:{rpc:m.rpc}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('worker participation API',()=>{
 it('defaults off and rejects role, worker and fabricated completion fields',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_PARTICIPATION_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const body of [{...req.body,workerId:id(6)},{...req.body,role:'hq'},{...req.body,completed:true},{...req.body,grade:'critical'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('returns only the exact server receipt and rejects mismatched or forbidden responses',async()=>{
  enable();const ack={state:'received',requestId,receivedAt};m.rpc.mockResolvedValueOnce({data:ack,error:null}).mockResolvedValueOnce({data:{...ack,requestId:id(7)},error:null}).mockResolvedValueOnce({data:null,error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_participation_worker',expect.objectContaining({p_release:releaseId,p_worker:workerId,p_request:requestId,p_grade:'high'}));
  const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);
  const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
 it('binds explicit site and returns aggregate projection without personal responses',async()=>{
  enable();const bind={method:'POST',query:{resource:'participation-bind'},body:{siteId:site,releaseId}};
  m.rpc.mockResolvedValueOnce({data:{state:'bound',siteId:site,releaseId,targetCount:2},error:null});
  const ok=res();await handler(bind,ok);expect(ok.status).toHaveBeenCalledWith(200);
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_participation_bind',{p_tenant:tenant,p_site:site,p_release:releaseId});
  const get={method:'GET',headers:{'x-psi-tenant-id':tenant},query:{resource:'participation-summary',site}};
  const row={release_id:releaseId,title:'Synthetic education',expires_at:receivedAt,revoked:false,target_count:2,received_count:1,high_count:1};
  m.rpc.mockResolvedValueOnce({data:{role:'executive',asOf:receivedAt,rows:[{...row,worker_id:workerId,hazard:'private'}]},error:null}).mockResolvedValueOnce({data:{role:'executive',asOf:receivedAt,rows:[{...row,received_count:3}]},error:null});
  const summary=res();await handler(get,summary);expect(summary.json).toHaveBeenCalledWith({ok:true,result:{role:'executive',asOf:receivedAt,rows:[row]}});
  const impossible=res();await handler(get,impossible);expect(impossible.status).toHaveBeenCalledWith(503);
 });
});
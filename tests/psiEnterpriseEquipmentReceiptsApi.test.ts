import {createHash} from 'node:crypto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantEquipmentReceipts';
const m=vi.hoisted(()=>({principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
const id=(n:number)=>'e9400000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),record=id(3),requestId=id(4),base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKp0AAAAASUVORK5CYII=';
const hash=createHash('sha256').update(Buffer.from(base64,'base64')).digest('hex');
const enable=()=>{for(const k of ['PSI_ENTERPRISE_EQUIPMENT_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');};
const req={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'equipment-receipts',site},body:{id:record,requestId,expected:0,action:'submit',equipment:'Synthetic pump',note:'Synthetic evidence',media:'image/png',base64}};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('equipment receipt API',()=>{
 it('is disabled by default',async()=>{vi.stubEnv('PSI_ENTERPRISE_EQUIPMENT_ENABLED','false');const r=res();await handler(req,r);expect(r.status).toHaveBeenCalledWith(503);expect(m.principal).not.toHaveBeenCalled()});
 it('requires matching server receipt including original hash, request and revision',async()=>{
  enable();m.principal.mockResolvedValue({client:{rpc:m.rpc}});
  const receipt={id:record,requestId,revision:1,state:'submitted',receivedAt:'2026-12-10T00:00:00Z',sha256:hash};
  m.rpc.mockResolvedValueOnce({data:{...receipt,sha256:'0'.repeat(64)},error:null}).mockResolvedValueOnce({data:receipt,error:null});
  const bad=res(),good=res();await handler(req,bad);await handler(req,good);expect(bad.status).toHaveBeenCalledWith(503);expect(good.json).toHaveBeenCalledWith({ok:true,result:receipt});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_equipment_write',expect.objectContaining({p_tenant:tenant,p_site:site,p_request:requestId,p_base64:base64}));
 });
 it('rejects role injection, returns aggregate only and hides provider details',async()=>{
  enable();m.principal.mockResolvedValue({client:{rpc:m.rpc}});
  const bad=res();await handler({...req,body:{...req.body,role:'hq'}},bad);expect(bad.status).toHaveBeenCalledWith(400);expect(m.rpc).not.toHaveBeenCalled();
  m.rpc.mockResolvedValueOnce({data:{role:'executive',summary:{submitted:1,returned:0,reviewed:2},base64:'private'},error:null}).mockResolvedValueOnce({error:{code:'42501',message:'secret'},data:null});
  const get={method:'GET',headers:req.headers,query:req.query};const good=res(),denied=res();await handler(get,good);await handler(get,denied);
  expect(good.json).toHaveBeenCalledWith({ok:true,result:{role:'executive',summary:{submitted:1,returned:0,reviewed:2}}});expect(denied.status).toHaveBeenCalledWith(403);expect(JSON.stringify(denied.json.mock.calls)).not.toContain('secret');
 });
});

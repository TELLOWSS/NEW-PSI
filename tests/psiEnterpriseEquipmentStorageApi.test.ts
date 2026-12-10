import {createHash} from 'node:crypto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import handler,{verifyLargeOriginal} from '../lib/server/tenantEquipmentStorage';
const m=vi.hoisted(()=>({principal:vi.fn(),reserve:vi.fn(),download:vi.fn(),finalize:vi.fn(),create:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
vi.mock('@supabase/supabase-js',()=>({createClient:m.create}));
const id=(n:number)=>'e9700000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),actor=id(3),record=id(4),requestId=id(5),bucket='psi-enterprise-equipment-originals',path=tenant+'/'+site+'/'+actor+'/'+requestId+'/original';
// Signature-only synthetic payload, NOT a decodable photograph.
const bytes=Buffer.alloc(2097153);Buffer.from('ffd8ff','hex').copy(bytes);Buffer.from('ffd9','hex').copy(bytes,bytes.length-2);
const digest=createHash('sha256').update(bytes).digest('hex');
const body={operation:'finalize',id:record,requestId,expected:0,action:'submit',equipment:'Synthetic pump',note:'Synthetic evidence',media:'image/jpeg',bytes:bytes.length,sha256:digest};
const req={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'equipment-storage',site},body};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
const enable=()=>{for(const k of ['PSI_ENTERPRISE_EQUIPMENT_STORAGE_ENABLED','PSI_ENTERPRISE_EQUIPMENT_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');vi.stubEnv('VITE_SUPABASE_URL','https://synthetic.invalid');vi.stubEnv('PSI_ENTERPRISE_STORAGE_SERVICE_KEY','sb_secret_synthetic_test_not_real');m.principal.mockResolvedValue({userId:actor,client:{rpc:m.reserve}});m.create.mockReturnValue({storage:{from:()=>({download:m.download})},rpc:m.finalize});m.reserve.mockResolvedValue({data:{bucket,path,requestId,state:'reserved_not_received',expiresAt:'2026-12-11T00:00:00Z'},error:null});};
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('large original trusted verifier',()=>{
 it('rejects byte-count, signature and digest mismatch',()=>{
  expect(verifyLargeOriginal(bytes,'image/jpeg',bytes.length,digest)).toBe(true);
  expect(verifyLargeOriginal(bytes,'image/png',bytes.length,digest)).toBe(false);
  expect(verifyLargeOriginal(bytes,'image/jpeg',bytes.length-1,digest)).toBe(false);
  const modified=Buffer.from(bytes);modified[5]=1;expect(verifyLargeOriginal(modified,'image/jpeg',bytes.length,digest)).toBe(false);
 });
 it('does not finalize reservation alone or forged path',async()=>{
  enable();const reserve=res();await handler({...req,body:{...body,operation:'reserve'}},reserve);
  expect(reserve.json).toHaveBeenCalledWith({ok:true,result:{bucket,path,requestId,state:'reserved_not_received',expiresAt:'2026-12-11T00:00:00Z'}});
  expect(m.download).not.toHaveBeenCalled();expect(m.finalize).not.toHaveBeenCalled();
  m.reserve.mockResolvedValueOnce({data:{bucket,path:'wrong/path',requestId,state:'reserved_not_received',expiresAt:'2026-12-11T00:00:00Z'},error:null});
  const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);expect(m.download).not.toHaveBeenCalled();
 });
 it('refuses changed object and commits only matching verified bytes',async()=>{
  enable();const modified=Buffer.from(bytes);modified[5]=1;
  m.download.mockResolvedValueOnce({data:new Blob([modified]),error:null}).mockResolvedValueOnce({data:new Blob([bytes]),error:null});
  const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(409);expect(m.finalize).not.toHaveBeenCalled();
  const ack={id:record,requestId,revision:1,state:'submitted',receivedAt:'2026-12-10T00:00:00Z',sha256:digest};
  m.finalize.mockResolvedValue({data:ack,error:null});
  const accepted=res();await handler(req,accepted);
  expect(m.download).toHaveBeenCalledWith(path);
  expect(m.finalize).toHaveBeenCalledWith('psi_enterprise_equipment_storage_finalize',expect.objectContaining({p_actor:actor,p_tenant:tenant,p_site:site,p_request:requestId,p_sha256:digest,p_bytes:bytes.length}));
  expect(accepted.json).toHaveBeenCalledWith({ok:true,result:ack});
 });
});

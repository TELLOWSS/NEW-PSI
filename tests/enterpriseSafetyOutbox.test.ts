import {describe,expect,it} from 'vitest';
import {safetyScopeKey,sealSafetyRequest,openSafetyRequest,type SafetyOutboxScope} from '../utils/enterpriseSafetyOutbox';
const id=(n:number)=>'e9600000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope:SafetyOutboxScope={kind:'risk-action',userId:id(1),tenantId:id(2),siteId:id(3),releaseId:id(4),role:'field'};
const pass='synthetic-recovery-password';
const payload={responseId:id(5),requestId:id(6),expected:0,action:'report',note:'Synthetic restricted action',evidence:{body:{beforeBase64:'Synthetic original bytes',afterBase64:'Synthetic other original bytes'},beforeHash:'a'.repeat(64),afterHash:'b'.repeat(64)}};
describe('encrypted safety work outbox',()=>{
 it('separates company, site, user, role, module, release and worker scopes',async()=>{
  const k=await safetyScopeKey(scope);
  for(const other of [{...scope,userId:id(9)},{...scope,tenantId:id(9)},{...scope,siteId:id(9)},{...scope,releaseId:id(9)},{...scope,role:'hq' as const},{...scope,kind:'safety-work' as const,releaseId:undefined}])expect(await safetyScopeKey(other)).not.toBe(k);
  const worker:SafetyOutboxScope={kind:'worker-participation',userId:id(1),role:'worker',releaseId:id(4),workerId:id(7)};
  expect(await safetyScopeKey(worker)).not.toBe(k);
  const quiz:SafetyOutboxScope={...worker,kind:'worker-quiz'};
  expect(await safetyScopeKey(quiz)).not.toBe(await safetyScopeKey(worker));
  expect(await safetyScopeKey({...quiz,workerId:id(8)})).not.toBe(await safetyScopeKey(quiz));
  await expect(safetyScopeKey({...quiz,tenantId:id(2)})).rejects.toThrow();
  const admin:SafetyOutboxScope={kind:'quiz-admin',role:'hq',userId:id(1),tenantId:id(2),siteId:id(3),releaseId:id(4)};
  const adminKey=await safetyScopeKey(admin);
  expect(adminKey).not.toBe(await safetyScopeKey({...scope,role:'hq'}));
  for(const other of [{...admin,userId:id(9)},{...admin,tenantId:id(9)},{...admin,siteId:id(9)},{...admin,releaseId:id(9)}])expect(await safetyScopeKey(other)).not.toBe(adminKey);
  await expect(safetyScopeKey({...admin,role:'field'})).rejects.toThrow();
  await expect(safetyScopeKey({...admin,releaseId:undefined})).rejects.toThrow();
  await expect(safetyScopeKey({...admin,workerId:id(7)})).rejects.toThrow();
  expect(await safetyScopeKey({...worker,workerId:id(8)})).not.toBe(await safetyScopeKey(worker));
  await expect(safetyScopeKey({...worker,tenantId:id(2)})).rejects.toThrow();
  await expect(safetyScopeKey({...scope,releaseId:undefined})).rejects.toThrow();
 });
 it('authenticates exact payload, scope, slot and original bytes without plaintext fallback',async()=>{
  const k=await safetyScopeKey(scope),e=await sealSafetyRequest(k,payload,pass);
  expect(JSON.stringify(e)).not.toContain(payload.note);expect(JSON.stringify(e)).not.toContain(payload.evidence.body.beforeBase64);
  expect(await openSafetyRequest(k,e,pass)).toEqual(payload);
  await expect(openSafetyRequest(k,e,'wrong-passphrase-123')).rejects.toThrow();
  await expect(openSafetyRequest('0'.repeat(64),e,pass)).rejects.toThrow();
  await expect(openSafetyRequest(k,{...e,slotId:id(99)},pass)).rejects.toThrow();
  const damaged=e.ciphertext.slice(0);new Uint8Array(damaged)[0]^=1;
  await expect(openSafetyRequest(k,{...e,ciphertext:damaged},pass)).rejects.toThrow();
  expect(await openSafetyRequest(k,e,pass)).toEqual(payload);
 },15000);
 it('rejects invalid request identity, oversize records and short recovery passphrases',async()=>{
  const k=await safetyScopeKey(scope);
  await expect(sealSafetyRequest(k,{...payload,requestId:'wrong'},pass)).rejects.toThrow();
  await expect(sealSafetyRequest(k,{...payload,note:'x'.repeat(3000001)},pass)).rejects.toThrow();
  await expect(sealSafetyRequest(k,payload,'short')).rejects.toThrow();
 });
});
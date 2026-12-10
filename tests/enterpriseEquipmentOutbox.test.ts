import { describe,expect,it } from 'vitest';
import { createHash } from 'node:crypto';
import { equipmentQueueScopeKey,sealEquipmentRequest,openEquipmentRequest,matchesEquipmentReceipt,type EquipmentPendingPayload } from '../utils/enterpriseEquipmentOutbox';
const id=(n:number)=>'e9500000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={userId:id(1),tenantId:id(2),siteId:id(3),role:'field'};
const pass='synthetic-recovery-password-only';
const payload:EquipmentPendingPayload={id:id(4),requestId:id(5),expected:0,action:'submit',equipment:'Synthetic pump',note:'Synthetic restricted evidence',media:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKp0AAAAASUVORK5CYII='};
describe('encrypted equipment outbox',()=>{
 it('isolates user, tenant, site and role and rejects invalid scope',async()=>{
  const key=await equipmentQueueScopeKey(scope);
  for(const other of [{...scope,userId:id(8)},{...scope,tenantId:id(8)},{...scope,siteId:id(8)},{...scope,role:'hq'}])expect(await equipmentQueueScopeKey(other)).not.toBe(key);
  await expect(equipmentQueueScopeKey({...scope,role:'executive'})).rejects.toThrow();
 });
 it('encrypts exact payload and authenticates scope, password, slot and bytes',async()=>{
  const key=await equipmentQueueScopeKey(scope),e=await sealEquipmentRequest(key,payload,pass);
  expect(JSON.stringify(e)).not.toContain(payload.note);expect(JSON.stringify(e)).not.toContain(payload.base64);
  expect(await openEquipmentRequest(key,e,pass)).toEqual(payload);
  await expect(openEquipmentRequest(key,e,'wrong-password-123')).rejects.toThrow();
  await expect(openEquipmentRequest('other-scope',e,pass)).rejects.toThrow();
  await expect(openEquipmentRequest(key,{...e,slotId:id(99)},pass)).rejects.toThrow();
  const changed=e.ciphertext.slice(0);new Uint8Array(changed)[0]^=1;
  await expect(openEquipmentRequest(key,{...e,ciphertext:changed},pass)).rejects.toThrow();
  expect(await openEquipmentRequest(key,e,pass)).toEqual(payload);
 },15000);
 it('only accepts matching original hash, request, revision, state and timestamp',async()=>{
  const ack={id:payload.id,requestId:payload.requestId,revision:1,state:'submitted',receivedAt:'2026-12-10T00:00:00Z',sha256:createHash('sha256').update(Buffer.from(payload.base64!,'base64')).digest('hex')};
  expect(await matchesEquipmentReceipt(payload,ack)).toBe(true);
  for(const bad of [{...ack,requestId:id(99)},{...ack,revision:2},{...ack,state:'reviewed'},{...ack,receivedAt:'invalid'},{...ack,sha256:'0'.repeat(64)}])expect(await matchesEquipmentReceipt(payload,bad)).toBe(false);
 });
});

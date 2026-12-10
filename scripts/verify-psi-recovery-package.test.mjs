import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,mkdir,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {verifyPackage,compareRestoredPackages,validateInventory} from './verify-psi-recovery-package.mjs';
const id=n=>'ee100000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),actor=id(3),check=id(4),request=id(5);
const hash=b=>createHash('sha256').update(b).digest('hex');
const original=Buffer.alloc(2097153,7),objectPath=[tenant,site,actor,request,'original'].join('/');
const capturedAt='2026-12-10T10:00:00.000Z';
const inventory={version:1,tenantId:tenant,capturedAt,checks:[{siteId:site,checkId:check,state:'submitted',revision:1,recordHash:'a'.repeat(64)}],events:[{siteId:site,checkId:check,requestId:request,revision:1,action:'submit',state:'submitted',media:'image/png',sha256:hash(original),bytes:original.length,storagePath:objectPath,recordHash:'b'.repeat(64)}]};
async function fixture(t,data=inventory){
 const root=await mkdtemp(join(tmpdir(),'psi-recovery-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const dump=Buffer.from('synthetic database backup bytes only'),inv=Buffer.from(JSON.stringify(data));
 const manifest={version:1,tenantId:tenant,capturedAt:data.capturedAt,database:{path:'database.dump',bytes:dump.length,sha256:hash(dump)},inventory:{path:'inventory.json',bytes:inv.length,sha256:hash(inv)}};
 const bytes=Buffer.from(JSON.stringify(manifest));await writeFile(join(root,'database.dump'),dump);await writeFile(join(root,'inventory.json'),inv);await writeFile(join(root,'manifest.json'),bytes);
 const object=join(root,'objects',objectPath);await mkdir(dirname(object),{recursive:true});await writeFile(object,original);
 return {root,digest:hash(bytes),object};
}
test('verifies byte identity and compares source/restored inventories without claiming database recovery',async t=>{
 const a=await fixture(t),b=await fixture(t,{...inventory,capturedAt:'2026-12-10T10:10:00.000Z'});
 const ok=await verifyPackage(a.root,a.digest);assert.equal(ok.status,'package_bytes_verified');assert.equal(ok.storageOriginals,1);assert.equal(ok.databaseRestoreVerified,false);
 const compared=await compareRestoredPackages(a.root,a.digest,b.root,b.digest);assert.equal(compared.status,'package_and_equipment_inventory_match');assert.equal(compared.databaseRestoreVerified,false);
 await assert.rejects(verifyPackage(a.root,'0'.repeat(64)),/digest mismatch/);
});
test('rejects missing, modified and symlinked originals and modified dump',async t=>{
 const a=await fixture(t);await writeFile(a.object,Buffer.alloc(original.length,8));await assert.rejects(verifyPackage(a.root,a.digest),/digest mismatch/);
 await rm(a.object);await assert.rejects(verifyPackage(a.root,a.digest));
 await symlink(join(a.root,'database.dump'),a.object);await assert.rejects(verifyPackage(a.root,a.digest),/Symlink/);
 await rm(a.object);await writeFile(a.object,original);await writeFile(join(a.root,'database.dump'),'wrong');await assert.rejects(verifyPackage(a.root,a.digest),/size mismatch/);
});
test('rejects missing revisions, other-tenant object paths, duplicate events and changed records',async t=>{
 assert.throws(()=>validateInventory({...inventory,events:[]},tenant),/Revision history/);
 assert.throws(()=>validateInventory({...inventory,events:[{...inventory.events[0],storagePath:'../secret'}]},tenant),/storage path/);
 assert.throws(()=>validateInventory({...inventory,events:[inventory.events[0],inventory.events[0]]},tenant),/duplicate/);
 const a=await fixture(t),b=await fixture(t,{...inventory,checks:[{...inventory.checks[0],recordHash:'c'.repeat(64)}]});
 await assert.rejects(compareRestoredPackages(a.root,a.digest,b.root,b.digest),/inventory does not match/);
});

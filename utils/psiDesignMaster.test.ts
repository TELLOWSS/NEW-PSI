import { describe, it, expect } from 'vitest';
import { applyMasterTranslation, type MasterProject } from './psiDesignMaster';
import { replaceMasterAsset } from './psiDesignAdapter';
import { makeMasterLanguageRequest, parseMasterLanguageBundle } from './psiDesignLanguages';
import { parseMasterProjectFile, serializeMasterProjectFile } from './psiDesignProjectFile';
const project: MasterProject={version:1,educationMonth:'2026-12',assessmentMonth:'2027-01',site:'test',headerAssetId:'header',warning:'위험 확인',notice:'기록 제출',accidents:[],highRisks:[{id:'r1',title:'추락',bullets:['안전대 확인'],assetId:'r1',evidenceRef:'회의자료 상등급'}],focus:[]};
const labels={badge:'교육',title:'안전',language:'한국어',educationMonth:'2026-12',accidents:'재해',highRisks:'상등급',focus:'중점',notice:'공지',footer:['1','2','3','4','5'] as [string,string,string,string,string],missingAsset:'사진 없음',emptySection:'없음'};
const url='data:image/png;base64,AAAA';
describe('master design contracts',()=>{
 it('keeps image and evidence identifiers when translating',()=>{
   const req=makeMasterLanguageRequest(project,'vi',labels);
   req.translation.cards.r1.title='Ngã cao';
   const result=applyMasterTranslation(project,req.translation);
   expect(result.highRisks[0].assetId).toBe('r1');
   expect(result.highRisks[0].evidenceRef).toBe(project.highRisks[0].evidenceRef);
   expect(project.highRisks[0].title).toBe('추락');
 });
 it('rejects stale translation',()=>{
   const req=makeMasterLanguageRequest(project,'vi',labels);
   expect(()=>parseMasterLanguageBundle(JSON.stringify(req),{...project,warning:'changed'},'vi')).toThrow();
 });
 it('replaces only the selected image and honors lock',()=>{
   const assets={header:url,r1:url};
   expect(()=>replaceMasterAsset(assets,project,'r1',url,true)).toThrow();
   const result=replaceMasterAsset(assets,project,'r1','data:image/png;base64,BBBB',false);
   expect(result.header).toBe(assets.header);
   expect(assets.r1).toBe(url);
 });
 it('round trips language bundles and assets',()=>{
   const bundle=makeMasterLanguageRequest(project,'vi',labels);
   const file={format:'psi-design-studio' as const,version:1 as const,project,assets:{header:url,r1:url},translations:{},bundles:{vi:bundle},photoLocked:true};
   expect(parseMasterProjectFile(serializeMasterProjectFile(file))).toEqual(file);
 });
});

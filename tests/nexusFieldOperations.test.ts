import { describe, expect, it } from 'vitest';
import { managementStats } from '../utils/nexusManagementStats';
import { equipmentParts, validateParts } from '../utils/nexusEquipmentParts';
import { resubmitEquipmentPhotoByField, reviewEquipmentPhotoByHq, NEXUS_EQUIPMENT_TYPE_OPTIONS, readEquipmentPhotoSubmissions, submitEquipmentPhotoReport, writeEquipmentPhotoSubmissions } from '../utils/nexusEquipmentPhotoReport';

const sites=['A','B','C'].map(siteId=>({siteId,shortLabel:siteId,siteName:siteId,isDefaultSeed:false}));
const createdAt='2026-12-15T00:00:00Z';
const closed={siteId:'A',createdAt,caseId:'case1',status:'closed'};
const data=(extra:object)=>({pipelineCases:[],visitPlans:[],investigations:[],trainingCampaigns:[],equipmentReports:[],...extra} as unknown as Parameters<typeof managementStats>[0]);

describe('Management comparison',()=>{
  it('uses Korean registration days, weighted totals, prior period and null when there is no data',()=>{
    const scope=data({pipelineCases:[
      {...closed,createdAt:'2026-11-15T15:00:00Z'},
      {...closed,createdAt:'2026-11-15T14:59:59Z',status:'action_required'},
      {...closed,createdAt:'2026-12-15T15:00:00Z'},
      {...closed,siteId:'B'},...Array(2).fill({...closed,siteId:'B',status:'action_required'}),
      {...closed,siteId:undefined},{...closed,createdAt:'unknown'},
    ]});
    const r=managementStats(scope,sites,'actions',30,'2026-12-15');
    expect(r).toMatchObject({rate:50,done:2,total:4,previous:1,delta:50,excluded:2});
    expect(r.rows.map(s=>s.id)).toEqual(['A','B','C']);
    expect(r.rows[2].rate).toBeNull();
    expect(r.rows[0].parts[0]).toMatchObject({total:1,delta:100});
  });
  it('counts only signatures linked to an in-scope action with a valid denominator',()=>{
    const campaign={createdAt,sourcePipelineCaseId:'case1',targetWorkers:12,confirmedSignatures:9};
    const r=managementStats(data({pipelineCases:[closed],effectiveSiteId:'A',trainingCampaigns:[
      campaign,{...campaign,sourcePipelineCaseId:'missing'},{...campaign,confirmedSignatures:13}
    ]}),sites,'training',90,'2026-12-15');
    expect(r.rows).toHaveLength(1);
    expect(r).toMatchObject({total:12,rate:75,excluded:2});
  });
  it('groups equipment by machine, excludes another site and never returns incident text',()=>{
    const scope=data({effectiveSiteId:'A',equipmentReports:[
      {...closed,status:'reported_to_ceo',equipmentType:'tower_crane'},
      {...closed,status:'revision_requested_hq',equipmentType:'mobile_crane'},
      {...closed,status:'hq_verified_for_ceo',siteId:'B'}],
      investigations:[{...closed,status:'hq_approved_propagated',incidentTitle:'private'}],
      visitPlans:[{...closed,status:'action_issued_closed'}]});
    const r=managementStats(scope,sites,'photos',0,'2026-12-15');
    expect(r).toMatchObject({total:2,rate:50,delta:null});
    expect(r.rows[0].parts).toHaveLength(2);
    for (const category of ['investigations','visits'] as const) {
      const result=managementStats(scope,sites,category,0,'2026-12-15');
      expect(result.rate).toBe(100);
      expect(JSON.stringify(result)).not.toContain('private');
    }
  });
});
describe('Equipment part evidence',()=>{
  const url='data:image/jpeg;base64,/9j/2Q==';
  it('accepts repeated parts and rejects invalid positions, external and oversized part images',()=>{
    for(const {id} of NEXUS_EQUIPMENT_TYPE_OPTIONS){
      const [part]=equipmentParts[id];
      expect(equipmentParts[id]).toHaveLength(3);
      expect(validateParts(id,part,[{part,url},{part,url}])).toHaveLength(2);
      expect(()=>validateParts(id,'전체',[{part:'전체',url,position:'앞 왼쪽'}])).toThrow();
      expect(()=>validateParts(id,part,[{part,url,position:'other' as never}])).toThrow();
      expect(()=>validateParts(id,'other')).toThrow();
      for(const invalid of ['https://invalid.test/',url+'0'.repeat(600001)])
        expect(()=>validateParts(id,undefined,[{part,url:invalid}])).toThrow();
    }
  });
  it('appends supporting views and replaces only a numbered image of a repeated part',()=>{
    writeEquipmentPhotoSubmissions([]);
    const part='아웃트리거·받침';
    const report=submitEquipmentPhotoReport({equipmentType:'concrete_pump_car',siteId:'SITE-01-SUBRC',
      workActivity:'QA',photoDataUrl:url,primaryPart:part,primaryPosition:'앞 왼쪽',
      partPhotos:[{part,url,position:'앞 오른쪽'}]});
    const revise=()=>reviewEquipmentPhotoByHq(report.submissionId,{decision:'revision_requested_hq',reviewerLabel:'HQ'});
    revise();
    const [more]=resubmitEquipmentPhotoByField(report.submissionId,{supplementNote:'QA',
      appendPhotos:[{part,url,position:'뒤 왼쪽'},{part,url,position:'뒤 오른쪽'},{part,url,position:'뒤 오른쪽'}]});
    expect(more.partPhotos).toHaveLength(4);
    expect(more.primaryPosition).toBe('앞 왼쪽');
    revise();
    const change={photoDataUrl:'data:image/jpeg;base64,/9j/2A==',supplementNote:'QA'};
    expect(()=>resubmitEquipmentPhotoByField(report.submissionId,{...change,replacePart:part})).toThrow();
    const [final]=resubmitEquipmentPhotoByField(report.submissionId,{...change,replaceIndex:4});
    expect(final.partPhotos?.slice(0,3)).toEqual(more.partPhotos?.slice(0,3));
    expect(final.partPhotos?.[3]).toEqual({part,url:change.photoDataUrl,position:'뒤 오른쪽'});
    expect(final.revisionHistory?.at(-1)?.previousPhoto).toBe(url);
    expect(final.revisionHistory?.at(-1)?.note).toContain('05 · 아웃트리거·받침 · 뒤 오른쪽');
    writeEquipmentPhotoSubmissions([]);
  });
  it('persists a single pending report with primary and secondary labels and no automatic approval',()=>{
    writeEquipmentPhotoSubmissions([]);
    const input={equipmentType:'tower_crane' as const,workActivity:'QA',siteId:'SITE-01-SUBRC',
      primaryPart:'풍속계',partPhotos:[{part:'와이어로프',url}]};
    expect(()=>submitEquipmentPhotoReport(input)).toThrow();
    const report=submitEquipmentPhotoReport({...input,photoDataUrl:url});
    expect(report.status).toBe('submitted_to_hq');
    expect(readEquipmentPhotoSubmissions()).toEqual([report]);
    expect(report.partPhotos).toEqual(input.partPhotos);
    reviewEquipmentPhotoByHq(report.submissionId,{decision:'revision_requested_hq',reviewerLabel:'HQ'});
    const change={replacePart:'와이어로프',photoDataUrl:'data:image/jpeg;base64,/9j/2A==',supplementNote:'QA'};
    expect(()=>resubmitEquipmentPhotoByField(report.submissionId,{...change,replacePart:'other'})).toThrow();
    const [corrected]=resubmitEquipmentPhotoByField(report.submissionId,change);
    expect(corrected.photoDataUrl).toBe(url);
    expect(corrected.partPhotos?.[0].url).toBe(change.photoDataUrl);
    expect(corrected.revisionHistory?.[1].previousPhoto).toBe(url);
    expect(corrected.status).toBe('submitted_to_hq');
    writeEquipmentPhotoSubmissions([]);
  });
});

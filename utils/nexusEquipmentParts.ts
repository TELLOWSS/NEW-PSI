import type { NexusEquipmentType } from './nexusEquipmentPhotoReport';

// Photo labels only. They do not define pass/fail criteria or clear a machine for use.
export const equipmentParts: Record<NexusEquipmentType,readonly string[]> = {
  concrete_pump_car:['아웃트리거·받침','붐·연결부','엔드호스'],
  tower_crane:['풍속계','인양 훅·샤클','와이어로프'],
  mobile_crane:['아웃트리거·받침','권과방지장치','인양 훅'],
  aerial_work_platform:['작업대·난간','과상승 방지장치','안전대 연결부'],
  excavator_drilling:['버킷·천공부','연결핀','후방 카메라'],
  gangform_hoist:['인양부·샤클','고정 앵커','케이지'],
};

export const outrigger='아웃트리거·받침';
export const positions=['앞 왼쪽','앞 오른쪽','뒤 왼쪽','뒤 오른쪽'] as const;
export type Position=typeof positions[number];
export interface PartPhoto { part:string; url:string; position?:Position; imageKey?:string }
export function partLabel(part:string,position?:Position){
  return part===outrigger ? part+' · '+(position||'위치 미지정') : part;
}
export function photoLabels(item:{primaryPart?:string;primaryPosition?:Position;partPhotos?:readonly PartPhoto[]}){
  const names=[partLabel(item.primaryPart||'전체',item.primaryPosition),...(item.partPhotos||[]).map(p=>partLabel(p.part,p.position))];
  return names.map((name,i)=>String(i+1).padStart(2,'0')+' · '+name);
}

export function validateParts(type:NexusEquipmentType, primaryPart?:string, photos:readonly PartPhoto[]=[],primaryPosition?:Position) {
  const allowed=equipmentParts[type];
  const check=(part:string,position?:Position)=>{
    if(!allowed || (part!=='전체'&&!allowed.includes(part)))throw new Error('장비와 부위가 맞는지 확인해 주세요.');
    if(position!==undefined&&(part!==outrigger||!positions.includes(position)))throw new Error('아웃트리거 위치를 확인해 주세요.');
  };
  check(primaryPart||'전체',primaryPosition);
  return photos.map(({part,url,position,imageKey})=>{
    check(part,position);
    if(typeof url!=='string'||url.length>600000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(url)||
      (imageKey!==undefined&&!/^eq-[a-f0-9]{32}$/.test(imageKey)))throw new Error('부위 사진을 다시 선택해 주세요.');
    return {part,url,...(position?{position}:{}),...(imageKey?{imageKey}:{})};
  });
}

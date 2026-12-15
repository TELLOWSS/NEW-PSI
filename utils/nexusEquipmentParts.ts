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
export interface PartPhoto { part:string; url:string }
export function validateParts(type:NexusEquipmentType, primaryPart?:string, photos:readonly PartPhoto[]=[]) {
  const allowed=equipmentParts[type];
  const seen=new Set<string>();
  for(const part of [...(primaryPart?[primaryPart]:[]),...photos.map(p=>p.part)]) {
    if(!allowed?.includes(part)||seen.has(part)) throw new Error('장비와 부위가 맞는지 확인해 주세요.');
    seen.add(part);
  }
  if(photos.some(p=>!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.url)||p.url.length>600000))
    throw new Error('부위 사진을 다시 선택해 주세요.');
  return photos.map(({part,url})=>({part,url}));
}

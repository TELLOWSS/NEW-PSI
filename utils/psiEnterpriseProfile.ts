export type EnterpriseProfile={version:1;id:string;name:string;website:string;primaryColor:string;accentColor:string;trades:string[];safetyPolicy:string;logoDataUrl?:string};
export const HUIGANG_DRAFT:EnterpriseProfile={version:1,id:'huigang',name:'(주)휘강건설',website:'https://huigang.co.kr/layout/res/home.php?go=main',primaryColor:'#073e70',accentColor:'#f56c12',trades:['형틀','철근','콘크리트','비계','견출'],safetyPolicy:''};
export function parseEnterpriseProfile(raw:string):EnterpriseProfile{
 const p=JSON.parse(raw) as EnterpriseProfile;
 if(!p||p.version!==1||typeof p.id!=='string'||!/^[a-z0-9_-]{1,64}$/.test(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>100)throw Error('기업 기본정보 오류');
 if(typeof p.website!=='string'||(p.website&&!/^https?:\/\//i.test(p.website)))throw Error('홈페이지 주소 오류');
 if(!/^#[0-9a-f]{6}$/i.test(p.primaryColor)||!/^#[0-9a-f]{6}$/i.test(p.accentColor))throw Error('기업 색상 오류');
 if(!Array.isArray(p.trades)||p.trades.length>100||p.trades.some(t=>typeof t!=='string'||!t.trim()||t.length>100)||typeof p.safetyPolicy!=='string')throw Error('기업 공종 또는 방침 오류');
 if(p.logoDataUrl!==undefined&&(typeof p.logoDataUrl!=='string'||p.logoDataUrl.length>3000000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.logoDataUrl)))throw Error('로고 이미지 오류');
 return p;
}

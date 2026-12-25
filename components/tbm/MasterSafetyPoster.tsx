import React from 'react';
import { MASTER_TEMPLATE, validateMasterProject, type MasterProject, type MasterCard } from '../../utils/psiDesignMaster';

export interface MasterPosterLabels {
  badge: string; title: string; language: string; educationMonth: string;
  accidents: string; highRisks: string; focus: string; notice: string;
  footer: [string,string,string,string,string];
  missingAsset: string; emptySection: string;
}
export interface MasterPosterProps {
  project: MasterProject;
  labels: MasterPosterLabels;
  languageCode: string;
  assets: Readonly<Record<string,string>>;
  generatedAssetIds?: readonly string[];
  branding?: {primaryColor:string;accentColor:string;logoDataUrl?:string};
  incidentMode?: boolean;
  emphasis?: 'balanced'|'accidents'|'highRisks'|'focus';
  onSelectAsset?: (assetId: string) => void;
}
const footerPaths=['M12 3 2 21h20L12 3Zm0 6v5m0 3v1','M3 4h18v12H9l-6 5V4Zm4 5h10m-10 3h7','M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Zm-4 9 3 3 5-6','M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4','M3 11 12 3l9 8M5 10v11h14V10m-10 4 2 2 4-4'];
const footerColors=['#ffd05a','#75d4ff','#8ce5b0','#ffb38a','#c4e98b'];
const p = MASTER_TEMPLATE.palette;
const fonts: Record<string,string> = {ko:'Noto Sans KR',zh:'Noto Sans SC',my:'Noto Sans Myanmar',km:'Noto Sans Khmer',th:'Noto Sans Thai'};
const heading: React.CSSProperties = {background:p.blue,color:'#fff',borderRadius:'1.3mm',padding:'0.5mm 1.4mm',fontSize:'10pt',fontWeight:800,display:'flex',alignItems:'center',gap:'1mm',minWidth:0,overflowWrap:'anywhere',lineHeight:1.15};
const numberStyle: React.CSSProperties = {background:p.orange,color:'#fff',borderRadius:'50%',width:'4.5mm',height:'4.5mm',display:'inline-grid',placeItems:'center',flexShrink:0,fontWeight:800,fontFamily:'Noto Sans, sans-serif',lineHeight:1};
export default function MasterSafetyPoster({project,labels,languageCode,assets,generatedAssetIds=[],emphasis='balanced',incidentMode=false,branding,onSelectAsset}:MasterPosterProps) {
  const p={...MASTER_TEMPLATE.palette,navy:incidentMode?'#80252c':branding?.primaryColor||MASTER_TEMPLATE.palette.navy,blue:incidentMode?'#a02d36':branding?.primaryColor||MASTER_TEMPLATE.palette.blue,orange:branding?.accentColor||MASTER_TEMPLATE.palette.orange};
  const posterRef = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    let cancelled=false;
    const fit=()=>{
      if(cancelled || !posterRef.current)return;
      for(const card of posterRef.current.querySelectorAll<HTMLElement>('article[data-overflow-check]')){
        const body=card.querySelector<HTMLElement>('ul');
        const title=card.querySelector<HTMLElement>('h3');
        if(!body || !title)continue;
        const image=card.querySelector<HTMLImageElement>('img');
        const initial=card.dataset.photoHeight||'29mm';
        const mm=parseFloat(initial);
        const textOutside=()=>{const b=body.getBoundingClientRect();return Array.from(body.querySelectorAll('li')).some(li=>{const range=document.createRange();range.selectNodeContents(li);return Array.from(range.getClientRects()).some(rect=>rect.top<b.top-1||rect.bottom>b.bottom+1||rect.left<b.left-1||rect.right>b.right+1);});};
        const over=()=>textOutside() || body.scrollHeight>body.clientHeight+1 || body.scrollWidth>body.clientWidth+1 || card.scrollHeight>card.clientHeight+1 || card.scrollWidth>card.clientWidth+1 || title.scrollWidth>title.clientWidth+1 || title.scrollHeight>title.clientHeight+1 || Array.from(body.querySelectorAll('li')).some(li=>li.scrollHeight>li.clientHeight+1 || li.scrollWidth>li.clientWidth+1);
        // Keep all source text and the same image. Recover space before reducing type.
        const profiles=[
          {photo:1,body:8,title:9,line:1.28,gap:.7,pad:1},
          {photo:1,body:8,title:9,line:1.2,gap:.45,pad:.8},
          {photo:.9,body:8,title:9,line:1.2,gap:.45,pad:.8},
          {photo:.8,body:8,title:9,line:1.18,gap:.4,pad:.7},
          {photo:.75,body:7.75,title:8.75,line:1.18,gap:.4,pad:.7},
          {photo:.7,body:7.5,title:8.5,line:1.15,gap:.35,pad:.65},
          {photo:.5,body:7.5,title:8.5,line:1.15,gap:.25,pad:.5},
          {photo:.4,body:7.5,title:8.5,line:1.15,gap:.2,pad:.5}
        ];
        for(const profile of profiles){
          card.style.gridTemplateRows='auto '+Math.max(9,mm*profile.photo)+'mm minmax(0,1fr)';
          card.style.gap=profile.gap+'mm';card.style.padding=profile.pad+'mm';
          body.style.paddingTop='3px';body.style.paddingBottom='3px';body.style.boxSizing='border-box';
          body.style.fontSize=profile.body+'pt';title.style.fontSize=profile.title+'pt';
          const complex=['my','km','th'].includes(languageCode.split('-')[0]);
          body.style.lineHeight=String(languageCode.split('-')[0]==='my'?1.8:complex?Math.max(1.35,profile.line):profile.line);title.style.lineHeight=languageCode.split('-')[0]==='my'?'1.8':complex?'1.4':'1.15';
          if(image)image.style.objectFit='contain';
          if(!over())break;
        }
        card.dataset.fitStatus=over()?'needs-revision':'fit';
      }
    };
    fit();
    void document.fonts.ready.then(fit);
    return ()=>{cancelled=true;};
  },[project,labels,languageCode,assets,emphasis]);
  const language = languageCode.split('-')[0];
  const rows=language==='my'?[41,15,68,71,54,13,18]:[39,19,68,73,51,12,18];
  const selected=({accidents:2,highRisks:3,focus:4} as const)[emphasis as 'accidents'|'highRisks'|'focus'];
  const denseFocus=project.focus.some(card=>card.bullets.join(' ').length>100);
  if(language==='my'&&denseFocus){rows[4]+=9;rows[0]-=2;rows[1]-=2;rows[3]-=5;}
  if(language==='ru'&&denseFocus&&(selected===2||selected===3)){rows[4]+=4;rows[selected]-=4;}
  if(selected!==undefined){
    // Myanmar glyph metrics need the full balanced focus area even when another section is emphasized.
    if(language==='my'&&selected!==4){rows[selected]+=4;rows[selected===2?3:2]-=4;}
    else for(const i of [2,3,4])rows[i]+=i===selected?8:-4;
  }
  if(language==='my'&&denseFocus&&(selected===3||selected===4)){rows[2]+=2;rows[selected]-=2;}
  const reenactment:Record<string,string>={ko:'AI 교육용 재연',ru:'Реконструкция ИИ',mn:'AI дүрслэл',my:'AI သရုပ်ဖော်ပုံ',vi:'Ảnh tái hiện AI',uz:'AI tasviriy sahna',id:'Rekonstruksi AI',zh:'AI情景再现',km:'រូបភាពបង្កើតដោយ AI',th:'ภาพจำลอง AI'};
  const asset = (id:string, fit:'cover'|'contain'='cover') => assets[id] ? (
    <img src={assets[id]} alt="" data-asset-id={id} onClick={onSelectAsset ? ()=>onSelectAsset(id):undefined} style={{width:'100%',height:'100%',minHeight:0,objectFit:fit,borderRadius:'1mm',cursor:onSelectAsset?'pointer':undefined}}/>
  ) : <div data-missing-asset={id} style={{display:'grid',placeItems:'center',background:'#e2e8f0',color:'#475569',fontSize:'7pt'}}>{labels.missingAsset}</div>;
  const cards = (title:string,index:number,items:MasterCard[],columns:number,photoHeight:string) => (
    <section data-overflow-check="true" style={{display:'grid',gridTemplateRows:language==='my'?'9mm minmax(0,1fr)':'6mm minmax(0,1fr)',gap:'0.8mm',minHeight:0}}>
      <div style={{...heading,background:selected===index+1?p.orange:p.blue}}><span style={{...numberStyle,borderRadius:'1mm'}}>{index}</span>{title}</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))',gap:'1mm',minHeight:0}}>
        {items.length===0 && <div style={{gridColumn:'1 / -1',fontSize:'9pt'}}>{labels.emptySection}</div>}
        {items.map((card,i)=><article key={card.id} data-photo-height={photoHeight} data-overflow-check="true" style={{display:'grid',gridTemplateRows:'auto '+photoHeight+' minmax(0,1fr)',gap:'0.7mm',padding:'1mm',border:'0.25mm solid #b9d4e8',borderRadius:'1.5mm',background:p.card,minWidth:0,minHeight:0}}>
          <h3 style={{margin:0,display:'block',overflowWrap:'anywhere',fontSize:'8.5pt',lineHeight:1.2}}><span style={{...numberStyle,width:'4mm',height:'4mm',marginInlineEnd:'0.6mm'}}>{i+1}</span>{card.title}</h3>
          <div style={{position:'relative',minHeight:0,minWidth:0}}>{asset(card.assetId,index===3?'contain':'cover')}{generatedAssetIds.includes(card.assetId)&&<span style={{position:'absolute',bottom:0,right:0,maxWidth:'100%',background:'#102335',color:'#fff',fontSize:'7pt',padding:'0.4mm 0.8mm',lineHeight:1.2}}>{reenactment[language]||'AI reenactment'}</span>}</div>
          <ul data-overflow-check="true" style={{margin:0,paddingInlineStart:'3mm',paddingTop:language==='my'?'3px':undefined,fontSize:'7.5pt',lineHeight:1.25,overflowWrap:'anywhere'}}>{card.bullets.map((bullet,j)=><li key={j} style={{marginBottom:'0.4mm',paddingBottom:language==='my'?'3px':undefined}}>{bullet}</li>)}</ul>
        </article>)}
      </div>
    </section>
  );
  return <section ref={posterRef} lang={languageCode} data-a4-safety-poster="true" data-master-template={MASTER_TEMPLATE.id} data-overflow-check="true" data-validation-errors={validateMasterProject(project).join('|')} style={{width:'210mm',height:'297mm',boxSizing:'border-box',padding:'2.5mm',display:'grid',gridTemplateRows:rows.map(mm=>mm+'mm').join(' '),gap:'2mm',background:'#fff',color:'#102335',fontFamily:(fonts[language]||'Noto Sans')+', sans-serif',WebkitPrintColorAdjust:'exact',printColorAdjust:'exact'}}>
    <header data-overflow-check="true" style={{position:'relative',isolation:'isolate',borderRadius:'3mm',background:p.navy,color:'#fff',padding:'2mm',display:'grid',alignContent:'center',gap:'0.5mm',minHeight:0,overflow:'hidden'}}>
      <div style={{position:'absolute',inset:'0 0 0 40%',zIndex:-2,overflow:'hidden'}}>{asset(project.headerAssetId)}</div>
      <div style={{position:'absolute',inset:0,zIndex:-1,background:'linear-gradient(90deg,'+p.navy+' 25%,'+p.navy+'bf 52%,transparent 100%)'}}/>
      <div style={{display:'flex',justifyContent:'space-between',fontSize:'8pt'}}><span style={{background:'#ffffff22',border:'1px solid #ffffff77',borderRadius:'4mm',padding:'0.5mm 2mm',fontWeight:700}}>{labels.badge}</span><strong style={{background:'#fff',color:p.navy,borderRadius:'1mm',padding:'0.5mm 2mm'}}>{labels.language}</strong></div>
      <strong style={{fontSize:'20pt',lineHeight:1.05}}>{labels.educationMonth}</strong>
      <h1 style={{fontSize:'16pt',lineHeight:language==='my'?2.05:['ko','zh','th'].includes(language)?1.4:1.15,overflowWrap:'anywhere',color:p.yellow,margin:0}}>{labels.title}</h1>
      <span style={{fontSize:'8pt',display:'flex',alignItems:'center',gap:'1mm'}}>{branding?.logoDataUrl&&<img src={branding.logoDataUrl} alt="" style={{width:'18mm',height:'5mm',objectFit:'contain',background:'#fff'}}/>}{project.site}</span>
    </header>
    <div data-overflow-check="true" style={{border:'0.4mm solid '+p.orange,borderRadius:'2mm',background:'#fff6ed',display:'flex',alignItems:'center',gap:'3mm',padding:'2mm',color:'#c2410c',fontSize:'10pt',lineHeight:1.25,minWidth:0,overflowWrap:'anywhere',fontWeight:800}}><span style={{...numberStyle,width:'9mm',height:'9mm',fontSize:'16pt'}}>!</span>{project.warning}</div>
    {cards(labels.accidents,1,project.accidents,4,'29mm')}
    {cards(labels.highRisks,2,project.highRisks,3,'34mm')}
    {cards(labels.focus,3,project.focus,4,'18mm')}
    <div data-overflow-check="true" style={{display:'flex',alignItems:'center',gap:'2mm',padding:'1mm',border:'0.3mm solid '+p.orange,borderRadius:'2mm',fontSize:'8pt',overflowWrap:'anywhere',color:'#c2410c',fontWeight:800}}><span style={{...heading,flexShrink:1,minWidth:0,maxWidth:'38%',overflowWrap:'anywhere',fontSize:'7.5pt',lineHeight:1.15}}>4 {labels.notice}</span>{project.notice}</div>
    <footer data-overflow-check="true" style={{display:'grid',gridTemplateColumns:'repeat(5,minmax(0,1fr))',alignItems:'center',background:p.navy,color:'#fff',borderRadius:'2mm',fontSize:'7.5pt',lineHeight:1.15,textAlign:'center'}}>{labels.footer.map((label,i)=><span key={i} style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:'1mm',padding:'1mm',borderInlineEnd:i===4?undefined:'1px solid #ffffff66'}}><svg aria-hidden="true" viewBox="0 0 24 24" width="8mm" height="8mm" fill="none" stroke={footerColors[i]} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={footerPaths[i]}/></svg>{label}</span>)}</footer>
  </section>;
}

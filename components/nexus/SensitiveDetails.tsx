import React, { useEffect, useState } from 'react';
import './FieldOperations.css';

// Presentation privacy, inside the existing site / role boundary. Never mount
// hidden content in the DOM, including input defaults, image URLs and labels.
export function SensitiveDetails({children,label='사고 상세'}:{key?:string;children:React.ReactNode;label?:string}){
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    if(!visible)return;
    const close=()=>setVisible(false);
    const id=window.setTimeout(close,60000);
    window.addEventListener('blur',close);
    window.addEventListener('beforeprint',close);
    document.addEventListener('visibilitychange',close);
    return ()=>{
      window.clearTimeout(id);
      window.removeEventListener('blur',close);
      window.removeEventListener('beforeprint',close);
      document.removeEventListener('visibilitychange',close);
    };
  },[visible]);
  return <div className="psi-sensitive" onKeyDown={e=>{
    if(e.key==='Escape'&&visible){ e.stopPropagation();setVisible(false); }
  }}>
    <button type="button" aria-expanded={visible} onClick={()=>setVisible(v=>!v)}>
      {label} {visible?'숨기기':'보기'} <small>{visible?'1분 후 자동 숨김':'민감정보'}</small>
    </button>
    {visible&&<div className="psi-private-body">{children}</div>}
  </div>;
}

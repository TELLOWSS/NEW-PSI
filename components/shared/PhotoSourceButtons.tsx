import React from 'react';

export function PhotoSourceButtons({input,label,disabled=false,multiple=false}:{
  input:React.RefObject<HTMLInputElement | null>; label:string; disabled?:boolean; multiple?:boolean;
}) {
  function choose(camera:boolean){
    const el=input.current;
    if(!el||disabled)return;
    el.value='';
    el.multiple=multiple&&!camera;
    if(camera) el.setAttribute('capture','environment');
    else el.removeAttribute('capture');
    el.click();
  }
  return <>
    <button type="button" className="min-h-11 min-w-16 rounded-xl border border-slate-300 px-3 text-sm font-bold text-slate-800 dark:text-slate-100"
      disabled={disabled} onClick={()=>choose(true)} aria-label={label+' · 촬영'}>촬영</button>
    <button type="button" className="min-h-11 min-w-16 rounded-xl border border-teal-600 bg-teal-50 px-3 text-sm font-bold text-teal-900 dark:bg-teal-950 dark:text-teal-100"
      disabled={disabled} onClick={()=>choose(false)} aria-label={label+' · 사진첩'}>{multiple?'사진첩 · 여러 장':'사진첩'}</button>
  </>;
}

import React, { memo, useId } from 'react';

// One set of model-space contours for both live GPU renderers and the static illustration.
export function orbContours(bands = 52, segments = 96) {
  return Array.from({length: bands}, (_, i) => {
    const y = (2*i + 1) / bands - 1;
    const r = Math.sqrt(1-y*y);
    return Array.from({length: segments}, (_, j) => {
      const angle = j * 2*Math.PI / segments;
      const x = r*Math.sin(angle);
      return [x, y + .145*r*Math.sin(x*2.93 + 3*y), r*Math.cos(angle)] as const;
    });
  });
}

// Append separate line segments in one draw call, without connecting adjacent bands.
export function appendOrbLines(raw: number[], stride: 5 | 6, compact: boolean) {
  const start = raw.length / stride;
  for (const band of compact ? orbContours(38, 72) : orbContours()) {
    let last = band[band.length-1];
    for (const next of band) {
      for (const point of [last, next]) {
        raw.push(...point, 0, 17);
        if (stride === 6) raw.push(0);
      }
      last = next;
    }
  }
  return {start, count: raw.length / stride - start};
}

const paths = orbContours(52, 80).map(band => 'M' + band.map(([x,y,z]) =>
  (173*(.954*x - .3*(.89*y+.42*z))).toFixed(1) + ',' +
  (173*(.3*x + .954*(.89*y+.42*z))).toFixed(1)).join('L') + 'Z');

export const PsiOrb = memo(function PsiOrb() {
  const id = useId().replace(/:/g,'');
  return <svg viewBox="-250 -250 500 500" aria-hidden="true" focusable="false" className="psi-contour-orb">
    <defs>
      <linearGradient id={id+'sky'} x2="1" y2=".44">
        <stop stopColor="#039f9f"/><stop offset=".35" stopColor="#92ffe2"/>
        <stop offset=".7" stopColor="#4ccfff"/><stop offset="1" stopColor="#2078b6"/>
      </linearGradient>
      <radialGradient id={id+'sun'}>
        <stop stopColor="#fffde0"/><stop offset=".07" stopColor="#ffde9c"/>
        <stop offset=".26" stopColor="#ffa441" stopOpacity=".5"/><stop offset="1" stopColor="#ff9a47" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <g fill="none" stroke="#9fffe9"><circle r="221" opacity=".45" strokeDasharray="1 9"/>
      <circle r="191" opacity=".18"/>
      <ellipse rx="245" ry="104" transform="rotate(-34)" opacity=".54"/>
      <circle r="173" fill="#072739" stroke="none" opacity=".65"/>
      {paths.map((d,i)=><path key={i} d={d} stroke={'url(#'+id+'sky)'} opacity=".84" strokeWidth={i%5 ? .9 : 1.5}/>)}
    </g>
    <circle cx="14" cy="-12" r="112" fill={'url(#'+id+'sun)'}/>
    <circle cx="14" cy="-12" r="5" fill="#fffde6"/><circle cx="200" cy="-132" r="4" fill="#aaffec"/>
  </svg>;
});

import React, { memo, useId } from 'react';

// One set of model-space contours for both live GPU renderers and the static illustration.
// Each inclined loop is a great circle. At rest its projected minor radius
// follows the mint/gold cover illustration. Depth stays available during drag.
export function orbContours(bands = 56, segments = 96) {
  return Array.from({length: bands}, (_, i) => {
    const az = Math.PI*i/bands;
    const tilt = (40+31*Math.sin(i*.18))/139;
    const depth = Math.sqrt(1-tilt*tilt);
    return Array.from({length: segments}, (_, j) => {
      const angle = j * 2*Math.PI / segments;
      const x = Math.cos(angle), y = Math.sin(angle)*tilt;
      return [x*Math.cos(az)-y*Math.sin(az), x*Math.sin(az)+y*Math.cos(az), Math.sin(angle)*depth] as const;
    });
  });
}

// Keep the globe opaque inside the limb. Only light beyond the limb fades.
export const ORB_BODY = `
vec3 psiBody(vec2 xy, float clock) {
  float r = length(xy);
  float depth = sqrt(max(0.,1.-r*r));
  float edge = abs(1.-r);
  float light = .5+.5*sin(xy.x*3.4-xy.y*1.9+clock*.36);
  vec3 jade = mix(vec3(.02,.16,.16),vec3(.1,.54,.45),light);
  vec3 col = vec3(.012,.064,.075) + jade*(.12+.14*depth);
  col += jade*(.31*exp(-edge*13.)+.74*exp(-edge*157.));
  vec3 gold = vec3(1.,.61,.19);
  col += gold*(.26*exp(-r*4.)+.72*exp(-r*14.));
  col += vec3(1.,.95,.67)*(1.-smoothstep(.032,.047,r));
  return col;
}
`;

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

const paths = orbContours().map(band => 'M' + band.map(([x,y]) =>
  (173*x).toFixed(1) + ',' + (173*y).toFixed(1)).join('L') + 'Z');

export const PsiOrb = memo(function PsiOrb() {
  const id = useId().replace(/:/g,'');
  return <svg viewBox="-250 -250 500 500" aria-hidden="true" focusable="false" className="psi-contour-orb">
    <defs>
      <linearGradient id={id+'sky'} x2="1" y2=".44">
        <stop stopColor="#35c9ac"/><stop offset=".35" stopColor="#96f8da"/>
        <stop offset=".7" stopColor="#ffcf82"/><stop offset="1" stopColor="#54daba"/>
      </linearGradient>
      <radialGradient id={id+'sun'}>
        <stop stopColor="#fffde0"/><stop offset=".07" stopColor="#ffde9c"/>
        <stop offset=".26" stopColor="#ffa441" stopOpacity=".5"/><stop offset="1" stopColor="#ff9a47" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <g fill="none" stroke="#9fffe9"><circle r="221" opacity=".45" strokeDasharray="1 9"/>
      <circle r="191" opacity=".18"/>
      <ellipse rx="245" ry="104" transform="rotate(-34)" opacity=".54"/>
      <circle r="173" fill="#062b2c" stroke="#65e7c6"/>
      {paths.map((d,i)=><path key={i} d={d} stroke={'url(#'+id+'sky)'} opacity=".66" strokeWidth={i%5 ? .9 : 1.5}/>)}
    </g>
    <circle cx="0" cy="0" r="112" fill={'url(#'+id+'sun)'}/>
    <circle cx="0" cy="0" r="5" fill="#fffde6"/><circle cx="200" cy="-132" r="4" fill="#aaffec"/>
  </svg>;
});

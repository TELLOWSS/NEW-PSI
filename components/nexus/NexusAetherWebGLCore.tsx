import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { NexusOrbitLayer } from '../../utils/nexusSphereProjection';

export type AetherChoreographyState =
  | 'sovereign'
  | 'crown_photo'
  | 'meteo_topo'
  | 'vortex_jump'
  | 'crisis_lockon'
  | 'acoustic_voice';

export interface AetherSatelliteNode {
  id: string;
  label: string;
  status: 'calm' | 'caution' | 'alert';
  selected: boolean;
}

export interface NexusAetherWebGLCoreProps {
  choreographyState: AetherChoreographyState;
  orbitLayer: NexusOrbitLayer;
  accentTone: 'gold' | 'cyan' | 'crimson' | 'emerald';
  vortexNonce: number;
  absorbNonce: number;
  shockwaveNonce: number;
  shockwaveTone: 'emerald' | 'amber' | 'crimson' | 'cyan';
  voiceEnergy: number;
  satellites: readonly AetherSatelliteNode[];
  yaw: number;
  pitch: number;
  paused: boolean;
  reduced: boolean;
  isMobile: boolean;
}

const VERTEX_SHADER = `
precision mediump float;
attribute vec4 a_data;
attribute float a_kind;
attribute float a_aux;
uniform vec2 u_size;
uniform float u_ratio;
uniform float u_time;
uniform float u_yaw;
uniform float u_pitch;
uniform vec2 u_orbOffset;
uniform float u_orbScale;
uniform float u_vortex;
uniform float u_absorb;
uniform float u_beamAlpha;
uniform float u_shock;
uniform vec3 u_shockColor;
uniform vec3 u_accentColor;
uniform float u_voiceEnergy;
uniform float u_bloom;
uniform float u_line;
uniform float u_intensity;
uniform vec4 u_sat0;
uniform vec4 u_sat1;
uniform vec4 u_sat2;
varying vec3 v_color;
varying float v_alpha;
varying float v_kind;

const float PI = 3.14159265;

vec3 rotYP(vec3 p, float ay, float ax) {
  float cy = cos(ay), sy = sin(ay);
  vec3 y = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  float cx = cos(ax), sx = sin(ax);
  return vec3(y.x, y.y * cx - y.z * sx, y.y * sx + y.z * cx);
}

vec3 statusTint(float st) {
  if (st > 1.5) return vec3(1.0, 0.24, 0.36);
  if (st > 0.5) return vec3(0.98, 0.75, 0.26);
  return vec3(0.96, 0.78, 0.44);
}

void main() {
  float seed = a_data.w;
  float kind = a_kind;
  float aux = a_aux;
  vec3 p = a_data.xyz;
  float t = u_time;
  float vortex = clamp(u_vortex, 0.0, 1.0);
  float absorb = clamp(u_absorb, 0.0, 1.0);
  float shockVal = clamp(u_shock, 0.0, 1.0);
  float isPortrait = u_size.y > u_size.x ? 1.0 : 0.0;
  float baseRadius = isPortrait > 0.5
    ? min(u_size.x * 0.34, u_size.y * 0.205)
    : min(u_size.x * 0.275, u_size.y * 0.30);
  float radius = baseRadius * max(0.32, u_orbScale);
  vec2 centerPx = vec2(u_orbOffset.x * (u_size.x * 0.5), -u_orbOffset.y * (u_size.y * 0.5));

  vec3 goldCol = vec3(0.96, 0.76, 0.43);
  vec3 champagneCol = vec3(1.0, 0.93, 0.77);
  vec3 cyanCol = vec3(0.22, 0.85, 0.96);
  vec3 emeraldCol = vec3(0.22, 0.92, 0.68);
  vec3 col = champagneCol;
  float alpha = 0.0;
  float ptSize = 1.8;

  // Kind 0..0.9: Curl-Noise Fluid Sphere Particles (Outer shell + Luminous interior)
  if (kind < 0.9) {
    bool isInner = kind > 0.2;
    vec3 dir = normalize(p + vec3(0.0001));
    // Trigonometric 3D curl-like flow
    float flow1 = sin(dir.y * 5.2 + t * 1.15 + seed * 6.2831) * cos(dir.z * 4.4 - t * 0.85);
    float flow2 = cos(dir.x * 5.0 - t * 1.05 + seed * 9.1) * sin(dir.y * 4.2 + t * 0.7);
    float voiceWave = u_voiceEnergy * 0.055 * sin(dir.y * 14.0 - t * 9.0 + seed * 12.56);
    float disp = (isInner ? 0.022 : 0.015) * flow1 + voiceWave;
    p = p + dir * disp + vec3(flow2 * 0.011, flow1 * 0.009, -flow2 * 0.011);

    // Logarithmic spiral vortex morphing on site jump / approval burst
    if (vortex > 0.001) {
      float radXZ = length(p.xz) + 0.08;
      float theta = atan(p.z, p.x);
      float twist = vortex * (4.1 - 1.55 * radXZ) + seed * 1.2 * vortex;
      float expR = radXZ * (1.0 + 0.72 * vortex * (0.55 + seed));
      p = vec3(cos(theta + twist) * expR, p.y * (1.0 - 0.78 * vortex) + 0.08 * sin(twist) * vortex, sin(theta + twist) * expR);
    }

    p = rotYP(p, u_yaw + t * (0.20 + u_voiceEnergy * 0.25), u_pitch + sin(t * 0.32) * 0.07);
    float lens = 3.05 / (3.05 - clamp(p.z, -1.5, 1.5) * 0.42);
    vec2 sc = centerPx + p.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);

    float near = clamp((p.z + 1.0) * 0.5, 0.0, 1.0);
    float rim = pow(clamp(1.0 - abs(p.z), 0.0, 1.0), 1.95);
    float coreGlow = isInner ? smoothstep(0.95, 0.05, length(a_data.xyz)) : 0.0;
    float sparkle = step(0.84, seed) * pow(0.5 + 0.5 * sin(t * 3.6 + seed * 119.0), 8.0);
    float shockTravel = (1.0 - shockVal) * PI;
    float shockAng = acos(clamp(dir.z, -0.999, 0.999));
    float shockBand = shockVal * exp(-pow(shockAng - shockTravel, 2.0) * 14.0);

    vec3 deepGold = mix(vec3(0.42, 0.24, 0.10), mix(goldCol, champagneCol, 0.58 + rim * 0.42), pow(near, 0.72));
    col = seed < 0.09 ? cyanCol : seed > 0.84 ? mix(champagneCol, u_accentColor, 0.42) : deepGold;
    col = mix(col, champagneCol, coreGlow * 0.68);
    col = mix(col, u_accentColor, (isInner ? 0.28 : 0.16) + u_voiceEnergy * 0.35 + vortex * 0.4);
    col = mix(col, u_shockColor, shockBand * 0.85);
    if (absorb > 0.001) {
      col = mix(col, emeraldCol, absorb * 0.55 * rim);
    }

    alpha = mix(0.32, 1.0, near) * (isInner ? (0.44 + coreGlow * 0.48) : 1.0) * (0.80 + 0.20 * sin(t * 1.7 + seed * 31.0)) * (1.0 + rim * 0.55 + sparkle * 0.58 + shockBand * 0.68 + u_voiceEnergy * 0.30) * u_intensity;
    float baseBloom = 9.4 + seed * 7.6 + (isInner ? 3.2 : 0.0);
    float baseCore = 1.55 + seed * 1.95 + coreGlow * 0.8;
    ptSize = u_ratio * lens * (u_bloom > 0.5 ? baseBloom : baseCore) * (1.0 + sparkle * 0.48 + shockBand * 0.48 + vortex * 0.35);
  }
  // Kind 1..3.9: 3D Perspective Ground Grid Rings, Vernier Ticks & Rotating Radar Sweep (Layer 1)
  else if (kind < 3.9) {
    vec3 gp = rotYP(p, t * 0.038 + u_yaw * 0.24, 1.16);
    float floorAngle = atan(p.y, p.x);
    float sweepDelta = abs(atan(sin(floorAngle - t * 0.85), cos(floorAngle - t * 0.85)));
    float sweepBoost = exp(-sweepDelta * sweepDelta * 3.8);
    float groundY = centerPx.y + radius * (u_orbScale > 0.72 ? 0.96 : 1.12);
    float groundR = baseRadius * mix(0.98, 0.62, 1.0 - clamp(u_orbScale, 0.4, 1.0));
    float lens = 3.1 / (3.1 - gp.z * 0.38);
    vec2 sc = vec2(centerPx.x + gp.x * groundR * lens, groundY + gp.y * groundR * 0.42 * lens);
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    bool isTick = aux > 0.5;
    col = mix(kind > 2.5 ? cyanCol : goldCol, champagneCol, sweepBoost * 0.72);
    float nearFloor = clamp((gp.z + 1.0) * 0.5, 0.15, 1.0);
    alpha = (0.34 + 0.32 * nearFloor + sweepBoost * 0.42) * (1.0 - clamp(u_beamAlpha * 0.42, 0.0, 0.5)) * u_intensity;
    ptSize = u_ratio * (isTick ? (u_bloom > 0.5 ? 7.5 : 2.3 + sweepBoost * 1.4) : 1.7 + sweepBoost * 0.8);
  }
  // Kind 4..6.9: Tilted Gyroscopic Orbital Filaments + Satellite Planets with Comet Trails (Layer 3)
  else if (kind < 6.9) {
    bool isSatPlanet = aux > 0.5;
    float ringIdx = floor(kind - 4.0 + 0.1);
    float tilt = ringIdx < 0.5 ? 0.48 : ringIdx < 1.5 ? -0.82 : 1.06;
    float speed = ringIdx < 0.5 ? 0.26 : ringIdx < 1.5 ? -0.19 : 0.13;
    if (isSatPlanet) {
      float satNum = floor(aux - 1.0 + 0.01);
      float trailFrac = fract(aux);
      vec4 satMeta = satNum < 0.5 ? u_sat0 : satNum < 1.5 ? u_sat1 : u_sat2;
      float angle = seed * PI * 2.0 + t * speed * 1.15 - trailFrac * 0.42 * (speed >= 0.0 ? 1.0 : -1.0);
      float orbR = length(p.xy);
      p = vec3(cos(angle) * orbR, sin(angle) * orbR, 0.0);
      p = rotYP(p, t * 0.14 + ringIdx * 0.95 + u_yaw * 0.45, tilt + u_pitch * 0.3);
      float lens = 3.05 / (3.05 - clamp(p.z, -1.8, 1.8) * 0.38);
      vec2 sc = centerPx + p.xy * radius * lens;
      gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
      col = mix(statusTint(satMeta.y), champagneCol, trailFrac * 0.25);
      bool isSel = satMeta.z > 0.5;
      float trailFade = clamp(1.0 - trailFrac * 1.25, 0.18, 1.0);
      alpha = (satMeta.x > 0.5 ? (isSel ? 1.0 : 0.88) * trailFade : 0.0) * u_intensity;
      ptSize = u_ratio * lens * (u_bloom > 0.5 ? (isSel ? 38.0 : 26.0) : (isSel ? 7.4 : 5.4)) * trailFade;
    } else {
      p = rotYP(p, t * speed + ringIdx * 0.95 + u_yaw * 0.45, tilt + u_pitch * 0.3);
      float lens = 3.05 / (3.05 - clamp(p.z, -1.8, 1.8) * 0.38);
      vec2 sc = centerPx + p.xy * radius * lens;
      gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
      float spark = exp(-pow(min(fract(seed - t * 0.06), 1.0 - fract(seed - t * 0.06)), 2.0) * 320.0);
      col = mix(ringIdx > 1.5 ? cyanCol : goldCol, champagneCol, spark * 0.65);
      alpha = clamp(mix(0.42, 0.82, clamp((p.z + 2.4) / 4.8, 0.0, 1.0)) * (0.80 + spark * 0.95) * u_intensity, 0.0, 0.96);
      ptSize = u_ratio * lens * (u_bloom > 0.5 ? 9.2 : 1.9 + spark * 1.6);
    }
  }
  // Kind 7..7.9: Geodesic Precision Filigree on Orb Surface
  else if (kind < 7.9) {
    p = rotYP(p, u_yaw + t * 0.18, u_pitch + sin(t * 0.32) * 0.07);
    if (vortex > 0.01) p *= (1.0 + vortex * 0.25);
    float lens = 3.05 / (3.05 - clamp(p.z, -1.2, 1.2) * 0.42);
    vec2 sc = centerPx + p.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    col = mix(goldCol, u_accentColor, seed * 0.55);
    alpha = clamp((p.z + 1.1) * 0.48, 0.18, 0.82) * (1.0 - vortex * 0.6) * u_intensity;
    ptSize = u_ratio * 1.45;
  }
  // Kind 8..8.9: 3D Great-Circle Energy Arc Ribbons & Flowing Arc Photons
  else if (kind < 8.9) {
    bool isArcPhoton = kind > 8.4;
    p = rotYP(p, u_yaw + t * 0.20, u_pitch + sin(t * 0.32) * 0.07);
    if (vortex > 0.01) p *= (1.0 + vortex * 0.32);
    float lens = 3.05 / (3.05 - clamp(p.z, -1.3, 1.3) * 0.42);
    vec2 sc = centerPx + p.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    float travel = fract(seed - t * 0.28);
    float pulse = exp(-pow(min(travel, 1.0 - travel), 2.0) * 65.0);
    float front = clamp((p.z + 1.0) * 0.55, 0.18, 1.0);
    col = mix(cyanCol, champagneCol, pulse * 0.82);
    alpha = front * (isArcPhoton ? (0.48 + pulse * 0.52) : (0.28 + pulse * 0.38)) * (1.0 - vortex * 0.5) * u_intensity;
    ptSize = u_ratio * lens * (isArcPhoton ? (u_bloom > 0.5 ? 16.0 : 3.4) : 1.5);
  }
  // Kind 10..11.9: Layer 4 Optical Projection Cone + Approval Particle Absorption Stream
  else if (kind < 11.9) {
    bool isPhoton = kind > 10.9;
    float prog = a_data.x;
    float lane = a_data.y;
    float dirProg = absorb > 0.01 ? fract(prog + absorb * 1.85) : fract(prog - t * 0.42);
    float startY = centerPx.y + radius * 0.55;
    float endY = centerPx.y + radius * 1.95 + (isPortrait > 0.5 ? u_size.y * 0.12 : u_size.y * 0.14);
    float curY = mix(startY, endY, dirProg);
    float spreadX = lane * mix(radius * 0.32, isPortrait > 0.5 ? u_size.x * 0.38 : u_size.x * 0.24, dirProg);
    vec2 sc = vec2(centerPx.x + spreadX, curY);
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    col = absorb > 0.01 ? emeraldCol : mix(cyanCol, u_accentColor, 0.55);
    float envelope = sin(dirProg * PI);
    float activeGain = max(u_beamAlpha, absorb);
    alpha = activeGain * envelope * (isPhoton ? 1.0 : 0.48) * u_intensity;
    ptSize = u_ratio * (isPhoton ? (u_bloom > 0.5 ? 17.0 : 3.8) : 1.6);
  }
  // Kind 15..15.9: Deep Space Starfield
  else {
    vec3 sp = rotYP(p, u_yaw * 0.12 + t * 0.012, u_pitch * 0.10);
    gl_Position = vec4(sp.x * 0.58, -sp.y * 0.58, 0.0, 1.0);
    float twinkle = 0.55 + 0.45 * sin(t * 1.4 + seed * 53.0);
    col = seed > 0.62 ? vec3(0.82, 0.93, 1.0) : vec3(1.0, 0.92, 0.78);
    alpha = (0.14 + 0.40 * seed * twinkle) * u_intensity;
    ptSize = u_ratio * (u_bloom > 0.5 ? 6.5 : 1.3 + seed * 1.3);
  }

  v_color = col;
  v_alpha = alpha;
  v_kind = kind;
  gl_PointSize = ptSize;
}`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform float u_bloom;
uniform float u_line;
varying vec3 v_color;
varying float v_alpha;
varying float v_kind;
void main() {
  if (v_alpha <= 0.004) discard;
  if (u_line > 0.5) {
    gl_FragColor = vec4(v_color * 0.88, min(0.92, v_alpha * 0.52));
    return;
  }
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  if (u_bloom > 0.5) {
    float glow = exp(-r2 * 5.8) * 0.30;
    gl_FragColor = vec4(v_color * glow, v_alpha * 0.36);
  } else {
    float core = smoothstep(0.42, 0.03, sqrt(r2));
    float fringe = exp(-r2 * 5.4) * 0.28;
    gl_FragColor = vec4(v_color * (core + fringe), v_alpha * (core + 0.16 * fringe));
  }
}`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL shader creation failed');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

const ACCENT_RGB: Record<NexusAetherWebGLCoreProps['accentTone'], [number, number, number]> = {
  gold: [0.96, 0.76, 0.43],
  cyan: [0.22, 0.85, 0.96],
  crimson: [1.0, 0.22, 0.36],
  emerald: [0.2, 0.9, 0.65],
};

const SHOCK_RGB: Record<NexusAetherWebGLCoreProps['shockwaveTone'], [number, number, number]> = {
  emerald: [0.2, 0.92, 0.68],
  amber: [0.98, 0.74, 0.24],
  crimson: [1.0, 0.24, 0.36],
  cyan: [0.22, 0.85, 0.96],
};

const AetherSvgFallback: React.FC<{
  choreographyState: AetherChoreographyState;
  accentTone: NexusAetherWebGLCoreProps['accentTone'];
}> = ({ choreographyState, accentTone }) => {
  const isCrown = choreographyState !== 'sovereign';
  const strokeCol =
    accentTone === 'crimson'
      ? '#ff385c'
      : accentTone === 'emerald'
        ? '#34d399'
        : accentTone === 'cyan'
          ? '#38d9f5'
          : '#f4c16d';
  return (
    <svg
      className="nexus-core-canvas nexus-aether-svg-fallback"
      data-renderer="svg-fallback"
      viewBox="0 0 1000 1000"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <g transform={`translate(500 ${isCrown ? 235 : 490}) scale(${isCrown ? 0.56 : 1})`}>
        <circle r="210" fill="none" stroke={strokeCol} strokeOpacity="0.34" strokeWidth="1.4" />
        <circle r="150" fill="none" stroke="#f4c16d" strokeOpacity="0.22" strokeDasharray="3 7" />
        <ellipse rx="275" ry="95" fill="none" stroke={strokeCol} strokeOpacity="0.28" transform="rotate(-24)" />
        <circle r="26" fill={strokeCol} fillOpacity="0.28" />
        <circle r="6" fill="#fff4dc" />
      </g>
    </svg>
  );
};

export const NexusAetherWebGLCore: React.FC<NexusAetherWebGLCoreProps> = ({
  choreographyState,
  accentTone,
  vortexNonce,
  absorbNonce,
  shockwaveNonce,
  shockwaveTone,
  voiceEnergy,
  satellites,
  yaw,
  pitch,
  paused,
  reduced,
  isMobile,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [unavailable, setUnavailable] = useState(false);

  const stateRef = useRef({
    choreographyState,
    accentTone,
    voiceEnergy,
    satellites,
    yaw,
    pitch,
    paused,
    reduced,
    isMobile,
  });
  stateRef.current = {
    choreographyState,
    accentTone,
    voiceEnergy,
    satellites,
    yaw,
    pitch,
    paused,
    reduced,
    isMobile,
  };

  const animRef = useRef({
    vortexStarted: 0,
    absorbStarted: 0,
    shockStarted: 0,
    shockRgb: SHOCK_RGB.cyan,
    curYaw: yaw,
    curPitch: pitch,
    curOffsetX: 0,
    curOffsetY: 0,
    curScale: 1,
    curBeam: 0,
    repaint: () => {},
  });

  useEffect(() => {
    if (vortexNonce > 0 && !paused && !reduced) {
      animRef.current.vortexStarted = performance.now();
    }
    animRef.current.repaint();
  }, [vortexNonce, paused, reduced]);

  useEffect(() => {
    if (absorbNonce > 0 && !paused && !reduced) {
      animRef.current.absorbStarted = performance.now();
    }
    animRef.current.repaint();
  }, [absorbNonce, paused, reduced]);

  useEffect(() => {
    animRef.current.shockRgb = SHOCK_RGB[shockwaveTone];
    if (shockwaveNonce > 0 && !paused && !reduced) {
      animRef.current.shockStarted = performance.now();
    }
    animRef.current.repaint();
  }, [shockwaveNonce, shockwaveTone, paused, reduced]);

  useEffect(() => {
    animRef.current.repaint();
  }, [choreographyState, accentTone, voiceEnergy, satellites, yaw, pitch, isMobile]);

  const lodProfile = useMemo(() => {
    if (typeof navigator === 'undefined') return 'sanctuary-desktop-ultra';
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const cores = navigator.hardwareConcurrency;
    if (isMobile) {
      const low = (typeof mem === 'number' && mem <= 3) || (typeof cores === 'number' && cores <= 4);
      return low ? 'aether-mobile-lite' : 'aether-mobile-hd';
    }
    return 'aether-desktop-ultra';
  }, [isMobile]);

  useEffect(() => {
    if (unavailable) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let observer: ResizeObserver | null = null;
    let raf = 0;
    let disposed = false;
    let lost = false;
    let phase = 0.25;
    let lastTick = 0;
    let lastDraw = 0;
    let visible = typeof document !== 'undefined' ? document.visibilityState === 'visible' : true;

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      lost = true;
      cancelAnimationFrame(raf);
      setUnavailable(true);
    };

    const cleanup = () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (gl && !lost) {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      }
    };

    try {
      gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('WebGL context unavailable');
      canvas.addEventListener('webglcontextlost', onContextLost);

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      program = gl.createProgram();
      if (!program) throw new Error('WebGL program error');
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'Program link failed');
      }

      const isMob = lodProfile !== 'aether-desktop-ultra';
      const isLow = lodProfile === 'aether-mobile-lite';
      canvas.dataset.lod = lodProfile;

      const shellCount = isLow ? 2000 : isMob ? 4600 : 14000;
      const innerCount = isLow ? 600 : isMob ? 1500 : 4200;
      const groundSegs = isLow ? 64 : isMob ? 96 : 160;
      const gyroSegs = isLow ? 110 : isMob ? 180 : 320;
      const geoSegs = isLow ? 64 : isMob ? 96 : 160;
      const bgStarCount = isLow ? 75 : isMob ? 110 : 280;

      // Packed vertex stride: 6 floats (x, y, z, seed, kind, aux)
      const raw: number[] = [];
      const pushVert = (x: number, y: number, z: number, seed: number, kind: number, aux = 0) => {
        raw.push(x, y, z, seed, kind, aux);
      };

      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < shellCount; i++) {
        const y = 1 - ((i + 0.5) * 2) / shellCount;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const a = i * goldenAngle;
        const seed = ((i * 67) % 997) / 997;
        pushVert(Math.cos(a) * r, y, Math.sin(a) * r, seed, 0, 0);
      }

      for (let i = 0; i < innerCount; i++) {
        const y = 1 - ((i + 0.5) * 2) / innerCount;
        const rShell = Math.sqrt(Math.max(0, 1 - y * y));
        const rad = Math.pow(((i * 137 + 71) % 1009) / 1009, 0.85) * 0.78;
        const a = i * goldenAngle * 1.43;
        const seed = ((i * 73 + 251) % 997) / 997;
        pushVert(Math.cos(a) * rShell * rad, y * rad, Math.sin(a) * rShell * rad, seed, 0.35, 0);
      }

      // Layer 1: 4 Perspective Ground Rings + 16 Radial Axis Spokes + 72 Outer Vernier Ticks
      const groundRingRadii = [1.45, 1.95, 2.5, 3.05];
      const groundLineRanges: { start: number; count: number; mode: 'loop' | 'lines' }[] = [];
      for (let rIdx = 0; rIdx < groundRingRadii.length; rIdx++) {
        const gR = groundRingRadii[rIdx];
        const start = raw.length / 6;
        for (let s = 0; s < groundSegs; s++) {
          const ang = (s / groundSegs) * Math.PI * 2;
          pushVert(Math.cos(ang) * gR, Math.sin(ang) * gR, 0, s / groundSegs, rIdx % 2 === 1 ? 3 : 2, 0);
        }
        groundLineRanges.push({ start, count: groundSegs, mode: 'loop' });
      }
      const spokeStart = raw.length / 6;
      for (let sp = 0; sp < 16; sp++) {
        const ang = (sp / 16) * Math.PI * 2;
        pushVert(Math.cos(ang) * 1.38, Math.sin(ang) * 1.38, 0, sp / 16, sp % 4 === 0 ? 3 : 2, 0);
        pushVert(Math.cos(ang) * 3.12, Math.sin(ang) * 3.12, 0, sp / 16, sp % 4 === 0 ? 3 : 2, 0);
      }
      groundLineRanges.push({ start: spokeStart, count: 32, mode: 'lines' });
      for (let tk = 0; tk < 72; tk++) {
        const ang = (tk / 72) * Math.PI * 2;
        pushVert(Math.cos(ang) * 3.18, Math.sin(ang) * 3.18, 0, tk / 72, tk % 6 === 0 ? 3.2 : 2.2, 1);
      }

      // Layer 3: Tilted Gyroscopic Orbital Rings + 3 Satellite Site Planets & 5-Segment Comet Trails
      const gyroRadii = [1.46, 1.78, 2.12];
      const gyroLoopStarts: number[] = [];
      for (let gIdx = 0; gIdx < gyroRadii.length; gIdx++) {
        const orbR = gyroRadii[gIdx];
        gyroLoopStarts.push(raw.length / 6);
        for (let s = 0; s < gyroSegs; s++) {
          const ang = (s / gyroSegs) * Math.PI * 2;
          pushVert(Math.cos(ang) * orbR, Math.sin(ang) * orbR, 0, s / gyroSegs, 4 + gIdx, 0);
        }
        // Head Satellite Planet + 5 Comet Tail Trail Particles per orbital plane
        for (let tIdx = 0; tIdx < 6; tIdx++) {
          pushVert(orbR, 0, 0, 0.14 + gIdx * 0.31, 4 + gIdx, 1 + gIdx + tIdx * 0.12);
        }
      }

      // Layer 3b: Surface Geodesic Precision Rings
      const geoStarts: number[] = [];
      for (const lat of [0, 0.56, -0.56]) {
        const r = Math.cos(lat) * 1.025;
        const y = Math.sin(lat) * 1.025;
        geoStarts.push(raw.length / 6);
        for (let s = 0; s < geoSegs; s++) {
          const ang = (s / geoSegs) * Math.PI * 2;
          pushVert(Math.cos(ang) * r, y, Math.sin(ang) * r, lat === 0 ? 0.8 : 0.3, 7, 0);
        }
      }

      // Layer 2b: 6 Curved 3D Great-Circle Energy Arc Ribbons + Flowing Data Photons
      const arcAnchors: [number, number, number][] = [
        [-0.74, -0.42, 0.52],
        [0.68, -0.48, 0.55],
        [0.92, 0.08, 0.38],
        [0.52, 0.58, 0.62],
        [-0.64, 0.52, 0.56],
        [-0.12, -0.82, 0.56],
      ];
      const arcSegs = isLow ? 18 : 30;
      const energyArcStarts: number[] = [];
      for (let aIdx = 0; aIdx < arcAnchors.length; aIdx++) {
        const va = arcAnchors[aIdx];
        const vb = arcAnchors[(aIdx + 2) % arcAnchors.length];
        energyArcStarts.push(raw.length / 6);
        for (let s = 0; s < arcSegs; s++) {
          const u = s / (arcSegs - 1);
          const mx = va[0] + (vb[0] - va[0]) * u;
          const my = va[1] + (vb[1] - va[1]) * u;
          const mz = va[2] + (vb[2] - va[2]) * u;
          const l = Math.hypot(mx, my, mz) || 1;
          const elev = 1.05 + 0.28 * Math.sin(Math.PI * u);
          pushVert((mx / l) * elev, (my / l) * elev, (mz / l) * elev, u, 8.2, 0);
        }
        // Flowing data photon at u=0.55 on each ribbon
        const um = 0.55;
        const px = va[0] + (vb[0] - va[0]) * um;
        const py = va[1] + (vb[1] - va[1]) * um;
        const pz = va[2] + (vb[2] - va[2]) * um;
        const pl = Math.hypot(px, py, pz) || 1;
        pushVert((px / pl) * 1.32, (py / pl) * 1.32, (pz / pl) * 1.32, um + aIdx * 0.17, 8.6, 0);
      }

      // Layer 4: Optical Projection Cone (6 Rays + Traveling Photon Packets)
      const beamRayStart = raw.length / 6;
      const beamRayCount = 6;
      for (let rIdx = 0; rIdx < beamRayCount; rIdx++) {
        const lane = -0.9 + (rIdx / (beamRayCount - 1)) * 1.8;
        pushVert(0.02, lane, 0, rIdx / beamRayCount, 10.2, 0);
        pushVert(0.98, lane, 0, rIdx / beamRayCount, 10.2, 0);
      }
      const photonCount = isLow ? 28 : 54;
      for (let pIdx = 0; pIdx < photonCount; pIdx++) {
        const prog = ((pIdx * 53) % 100) / 100;
        const lane = ((((pIdx * 37) % 100) / 100) - 0.5) * 1.75;
        pushVert(prog, lane, 0, prog, 11.2, 0);
      }

      // Layer 1b: Distant Starfield
      for (let bIdx = 0; bIdx < bgStarCount; bIdx++) {
        const sx = (((bIdx * 97 + 19) % 1009) / 1009 - 0.5) * 3.4;
        const sy = (((bIdx * 193 + 53) % 1013) / 1013 - 0.5) * 3.4;
        const sz = (((bIdx * 311 + 89) % 997) / 997 - 0.5) * 2.0;
        const seed = ((bIdx * 61) % 997) / 997;
        pushVert(sx, sy, sz, seed, 15.2, 0);
      }

      const data = new Float32Array(raw);
      buffer = gl.createBuffer();
      if (!buffer) throw new Error('WebGL buffer error');
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.useProgram(program);

      const locData = gl.getAttribLocation(program, 'a_data');
      const locKind = gl.getAttribLocation(program, 'a_kind');
      const locAux = gl.getAttribLocation(program, 'a_aux');
      if (locData < 0 || locKind < 0 || locAux < 0) throw new Error('WebGL attrib missing');

      const STRIDE = 24;
      gl.enableVertexAttribArray(locData);
      gl.vertexAttribPointer(locData, 4, gl.FLOAT, false, STRIDE, 0);
      gl.enableVertexAttribArray(locKind);
      gl.vertexAttribPointer(locKind, 1, gl.FLOAT, false, STRIDE, 16);
      gl.enableVertexAttribArray(locAux);
      gl.vertexAttribPointer(locAux, 1, gl.FLOAT, false, STRIDE, 20);

      const uSize = gl.getUniformLocation(program, 'u_size');
      const uRatio = gl.getUniformLocation(program, 'u_ratio');
      const uTime = gl.getUniformLocation(program, 'u_time');
      const uYaw = gl.getUniformLocation(program, 'u_yaw');
      const uPitch = gl.getUniformLocation(program, 'u_pitch');
      const uOrbOffset = gl.getUniformLocation(program, 'u_orbOffset');
      const uOrbScale = gl.getUniformLocation(program, 'u_orbScale');
      const uVortex = gl.getUniformLocation(program, 'u_vortex');
      const uAbsorb = gl.getUniformLocation(program, 'u_absorb');
      const uBeamAlpha = gl.getUniformLocation(program, 'u_beamAlpha');
      const uShock = gl.getUniformLocation(program, 'u_shock');
      const uShockColor = gl.getUniformLocation(program, 'u_shockColor');
      const uAccentColor = gl.getUniformLocation(program, 'u_accentColor');
      const uVoiceEnergy = gl.getUniformLocation(program, 'u_voiceEnergy');
      const uBloom = gl.getUniformLocation(program, 'u_bloom');
      const uLine = gl.getUniformLocation(program, 'u_line');
      const uIntensity = gl.getUniformLocation(program, 'u_intensity');
      const uSat0 = gl.getUniformLocation(program, 'u_sat0');
      const uSat1 = gl.getUniformLocation(program, 'u_sat1');
      const uSat2 = gl.getUniformLocation(program, 'u_sat2');

      const getDpr = () => Math.min(window.devicePixelRatio || 1, isLow ? 1.5 : isMob ? 2.0 : 2.5);

      const packSat = (idx: number): [number, number, number, number] => {
        const sat = stateRef.current.satellites[idx];
        if (!sat) return [0, 0, 0, 0];
        const statusNum = sat.status === 'alert' ? 2 : sat.status === 'caution' ? 1 : 0;
        return [1, statusNum, sat.selected ? 1 : 0, 0];
      };

      const drawFrame = (ratio: number) => {
        if (!gl || !program || disposed || lost) return;
        const st = stateRef.current;
        const a = animRef.current;
        const isStatic = st.paused || st.reduced;

        // Determine target choreography coordinates (NDC -1..1)
        const isCrown = st.choreographyState !== 'sovereign';
        const targetOffsetX = 0;
        const targetOffsetY = isCrown ? (st.isMobile ? 0.64 : 0.54) : (st.isMobile ? 0.16 : 0.06);
        const targetScale = isCrown ? (st.isMobile ? 0.42 : 0.46) : 1.0;
        const targetBeam = isCrown ? 0.96 : 0.0;

        if (isStatic) {
          a.curYaw = st.yaw;
          a.curPitch = st.pitch;
          a.curOffsetX = targetOffsetX;
          a.curOffsetY = targetOffsetY;
          a.curScale = targetScale;
          a.curBeam = targetBeam;
        } else {
          a.curYaw += (st.yaw - a.curYaw) * 0.14;
          a.curPitch += (st.pitch - a.curPitch) * 0.14;
          a.curOffsetX += (targetOffsetX - a.curOffsetX) * 0.11;
          a.curOffsetY += (targetOffsetY - a.curOffsetY) * 0.11;
          a.curScale += (targetScale - a.curScale) * 0.11;
          a.curBeam += (targetBeam - a.curBeam) * 0.12;
        }

        const now = performance.now();
        const vortexElapsed = !isStatic && a.vortexStarted > 0 ? (now - a.vortexStarted) / 950 : 1;
        const vortexVal =
          vortexElapsed >= 0 && vortexElapsed < 1 ? Math.sin(vortexElapsed * Math.PI) : 0;
        const absorbElapsed = !isStatic && a.absorbStarted > 0 ? (now - a.absorbStarted) / 680 : 1;
        const absorbVal =
          absorbElapsed >= 0 && absorbElapsed < 1 ? 1 - absorbElapsed : 0;
        const shockElapsed = !isStatic && a.shockStarted > 0 ? (now - a.shockStarted) / 1350 : 1;
        const shockVal =
          shockElapsed >= 0 && shockElapsed < 1 ? 1 - shockElapsed : 0;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

        gl.uniform2f(uSize, canvas.width, canvas.height);
        gl.uniform1f(uRatio, ratio);
        gl.uniform1f(uTime, phase);
        gl.uniform1f(uYaw, a.curYaw);
        gl.uniform1f(uPitch, a.curPitch);
        gl.uniform2f(uOrbOffset, a.curOffsetX, a.curOffsetY);
        gl.uniform1f(uOrbScale, a.curScale);
        gl.uniform1f(uVortex, vortexVal);
        gl.uniform1f(uAbsorb, absorbVal);
        gl.uniform1f(uBeamAlpha, a.curBeam);
        gl.uniform1f(uShock, shockVal);
        gl.uniform3f(uShockColor, a.shockRgb[0], a.shockRgb[1], a.shockRgb[2]);
        const acc = ACCENT_RGB[st.accentTone];
        gl.uniform3f(uAccentColor, acc[0], acc[1], acc[2]);
        gl.uniform1f(uVoiceEnergy, isStatic ? 0 : Math.max(0, Math.min(1, st.voiceEnergy)));
        const s0 = packSat(0);
        const s1 = packSat(1);
        const s2 = packSat(2);
        gl.uniform4f(uSat0, s0[0], s0[1], s0[2], s0[3]);
        gl.uniform4f(uSat1, s1[0], s1[1], s1[2], s1[3]);
        gl.uniform4f(uSat2, s2[0], s2[1], s2[2], s2[3]);

        const displayW = canvas.width / ratio;
        const widthFactor = Math.max(0.48, Math.pow(Math.min(1, displayW / 720), 0.72));
        gl.uniform1f(uIntensity, Math.min(1, widthFactor * (st.isMobile ? 1.16 : 1.02)));

        const totalVerts = data.length / 6;
        gl.uniform1f(uLine, 0);
        gl.uniform1f(uBloom, 1);
        gl.drawArrays(gl.POINTS, 0, totalVerts);
        gl.uniform1f(uBloom, 0);
        gl.drawArrays(gl.POINTS, 0, totalVerts);

        // GPU Anti-Aliased Vector Lines (Perspective Ground, Orbital Filaments, Geodesic Rings, Optical Beam)
        gl.uniform1f(uLine, 1);
        for (const r of groundLineRanges) {
          gl.drawArrays(r.mode === 'loop' ? gl.LINE_LOOP : gl.LINES, r.start, r.count);
        }
        for (const gStart of gyroLoopStarts) {
          gl.drawArrays(gl.LINE_LOOP, gStart, gyroSegs);
        }
        for (const geoSt of geoStarts) {
          gl.drawArrays(gl.LINE_LOOP, geoSt, geoSegs);
        }
        for (const eaStart of energyArcStarts) {
          gl.drawArrays(gl.LINE_STRIP, eaStart, arcSegs);
        }
        if (a.curBeam > 0.02 || absorbVal > 0.02) {
          gl.drawArrays(gl.LINES, beamRayStart, beamRayCount * 2);
        }
        gl.uniform1f(uLine, 0);
      };

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const ratio = getDpr();
        canvas.width = Math.max(1, Math.round(rect.width * ratio));
        canvas.height = Math.max(1, Math.round(rect.height * ratio));
        gl!.viewport(0, 0, canvas.width, canvas.height);
        drawFrame(ratio);
      };

      let dpr = getDpr();
      animRef.current.repaint = () => drawFrame(dpr);

      const tick = (now: number) => {
        if (disposed || lost || !visible || stateRef.current.paused || stateRef.current.reduced) return;
        if (now - lastDraw >= 30) {
          const boost = 1 + stateRef.current.voiceEnergy * 0.45;
          phase += Math.min(55, Math.max(0, now - lastTick || 30)) * 0.00042 * boost;
          lastTick = now;
          lastDraw = now;
          drawFrame(dpr);
        }
        raf = requestAnimationFrame(tick);
      };

      const onVis = () => {
        visible = document.visibilityState === 'visible';
        cancelAnimationFrame(raf);
        lastTick = 0;
        lastDraw = 0;
        if (visible && !stateRef.current.paused && !stateRef.current.reduced) {
          raf = requestAnimationFrame(tick);
        }
      };

      observer = new ResizeObserver(() => {
        dpr = getDpr();
        resize();
      });
      observer.observe(canvas);
      document.addEventListener('visibilitychange', onVis);
      resize();
      if (visible && !paused && !reduced) {
        raf = requestAnimationFrame(tick);
      }

      return () => {
        disposed = true;
        document.removeEventListener('visibilitychange', onVis);
        animRef.current.repaint = () => {};
        cleanup();
      };
    } catch {
      cleanup();
      setUnavailable(true);
    }
  }, [lodProfile, paused, reduced, unavailable]);

  if (unavailable) {
    return <AetherSvgFallback choreographyState={choreographyState} accentTone={accentTone} />;
  }

  return (
    <canvas
      ref={canvasRef}
      className="nexus-core-canvas nexus-aether-webgl"
      data-renderer="webgl-aether-v5"
      aria-hidden="true"
    />
  );
};

export default NexusAetherWebGLCore;

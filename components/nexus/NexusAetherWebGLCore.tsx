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

export interface AetherPointerNdc {
  x: number;
  y: number;
  active: boolean;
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
  activeAct?: 0 | 1 | 2 | 3 | 4;
  liveMetrics?: readonly number[];
  pointerNdc?: AetherPointerNdc;
}

const DEFAULT_METRICS: readonly number[] = [0.68, 0.84, 0.56, 0.92, 0.64, 0.78, 0.50, 0.88];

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
uniform vec4 u_actWeights0;
uniform float u_actWeight4;
uniform vec4 u_metrics0;
uniform vec4 u_metrics1;
uniform vec3 u_pointer;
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
  if (st > 1.5) return vec3(1.0, 0.26, 0.36);
  if (st > 0.5) return vec3(1.0, 0.78, 0.24);
  return vec3(1.0, 0.80, 0.38);
}

float getMetric(int idx) {
  if (idx <= 0) return u_metrics0.x;
  if (idx == 1) return u_metrics0.y;
  if (idx == 2) return u_metrics0.z;
  if (idx == 3) return u_metrics0.w;
  if (idx == 4) return u_metrics1.x;
  if (idx == 5) return u_metrics1.y;
  if (idx == 6) return u_metrics1.z;
  return u_metrics1.w;
}

float hash1(float n) {
  return fract(sin(n * 127.1 + 31.7) * 43758.5453);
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
  float w0 = u_actWeights0.x;
  float w1 = u_actWeights0.y;
  float w2 = u_actWeights0.z;
  float w3 = u_actWeights0.w;
  float w4 = u_actWeight4;

  float isPortrait = u_size.y > u_size.x ? 1.0 : 0.0;
  float baseRadius = isPortrait > 0.5
    ? min(u_size.x * 0.34, u_size.y * 0.205)
    : min(u_size.x * 0.275, u_size.y * 0.30);
  float radius = baseRadius * max(0.32, u_orbScale);
  vec2 centerPx = vec2(u_orbOffset.x * (u_size.x * 0.5), -u_orbOffset.y * (u_size.y * 0.5));

  vec3 solarAmber = vec3(1.0, 0.56, 0.14);
  vec3 goldCol = vec3(1.0, 0.79, 0.34);
  vec3 champagneCol = vec3(1.0, 0.96, 0.84);
  vec3 cyanCol = vec3(0.24, 0.90, 1.0);
  vec3 emeraldCol = vec3(0.24, 0.95, 0.70);
  vec3 flareRed = vec3(1.0, 0.32, 0.20);
  vec3 col = champagneCol;
  float alpha = 0.0;
  float ptSize = 1.8;

  // Kind 0..0.9: 5-Act Autonomous Morphing Solar Particle Cloud
  if (kind < 0.9) {
    bool isInner = kind > 0.2;
    vec3 dir = normalize(p + vec3(0.0001));
    float flow1 = sin(dir.y * 5.6 + t * 1.25 + seed * 6.2831) * cos(dir.z * 4.8 - t * 0.9);
    float flow2 = cos(dir.x * 5.4 - t * 1.1 + seed * 9.1) * sin(dir.y * 4.5 + t * 0.75);
    float voiceWave = u_voiceEnergy * 0.065 * sin(dir.y * 14.0 - t * 9.0 + seed * 12.56);
    float disp = (isInner ? 0.026 : 0.018) * flow1 + voiceWave;
    vec3 pAct0 = p + dir * disp + vec3(flow2 * 0.012, flow1 * 0.010, -flow2 * 0.012);

    // Act 1: 3D Hologram Bar Chart Columns projected BELOW the elevated Sun Core (+Y is screen-down)
    vec3 pAct1 = pAct0;
    float barFlash = 0.0;
    if (w1 > 0.002 && seed < 0.48) {
      float uNorm = seed / 0.48;
      int barIdx = int(min(7.0, floor(uNorm * 8.0)));
      float localFrac = fract(uNorm * 8.0);
      float barMetric = getMetric(barIdx);
      float barAnim = barMetric * (0.86 + 0.14 * sin(t * 2.2 + float(barIdx) * 0.8));
      float bxSpread = isPortrait > 0.5 ? 1.48 : 2.15;
      float bx = ((float(barIdx) - 3.5) / 3.5) * bxSpread;
      float barW = isPortrait > 0.5 ? 0.14 : 0.20;
      float barX = bx + (hash1(seed * 71.0) - 0.5) * barW;
      float barZ = (hash1(seed * 113.0) - 0.5) * 0.44 + 0.12 * cos(float(barIdx) * 0.45);
      float barH = 0.62 + barAnim * (isPortrait > 0.5 ? 1.55 : 1.72);
      float barY = 2.48 - localFrac * barH;
      pAct1 = vec3(barX, barY, barZ);
      barFlash = smoothstep(0.84, 1.0, localFrac);
    }

    // Act 2: 360-degree Cylindrical Data Drum (36 Holographic Staves wrapping OUTSIDE Core)
    vec3 pAct2 = pAct0;
    float drumScan = 0.0;
    if (w2 > 0.002 && seed < 0.62) {
      float uNorm = seed / 0.62;
      int colIdx = int(min(35.0, floor(uNorm * 36.0)));
      float colV = fract(uNorm * 36.0);
      float ang = (float(colIdx) / 36.0) * PI * 2.0 + t * 0.26;
      int mIdx = int(mod(float(colIdx), 8.0));
      float staveH = 0.38 + getMetric(mIdx) * (0.58 + 0.24 * sin(t * 2.3 + float(colIdx) * 0.55));
      float cylR = isPortrait > 0.5 ? 1.48 : 1.88;
      float ySign = hash1(seed * 97.0) > 0.5 ? 1.0 : -1.0;
      float cylY = ySign * (colV * staveH);
      pAct2 = vec3(cos(ang) * cylR, cylY, sin(ang) * cylR);
      float scanDelta = abs(atan(sin(ang - t * 1.45), cos(ang - t * 1.45)));
      drumScan = exp(-scanDelta * scanDelta * 12.0);
    }

    // Act 3: Wide 3D Perspective Topographic Point-Cloud Horizon (+Y below elevated Core)
    vec3 pAct3 = pAct0;
    float terrainWave = 0.0;
    if (w3 > 0.002 && seed < 0.56) {
      float uNorm = seed / 0.56;
      float gxCell = floor(uNorm * 24.0);
      float gzCell = floor(fract(uNorm * 24.0) * 14.0);
      float gx = ((gxCell / 23.0) - 0.5) * (isPortrait > 0.5 ? 3.2 : 4.8);
      float gz = ((gzCell / 13.0) - 0.5) * 2.8;
      float ripple = sin(gx * 1.6 + t * 1.6) * cos(gz * 1.8 - t * 1.1) * 0.16;
      pAct3 = vec3(gx, 1.32 + ripple, gz);
      float scanZ = sin(t * 1.25) * 1.4;
      terrainWave = exp(-pow(gz - scanZ, 2.0) * 6.5);
    }

    // Act 4: Twin-Arm Galactic Spiral Vortex (Crisp Sparkling Spiral Arms)
    vec3 pAct4 = pAct0;
    float spiralGlow = 0.0;
    if (w4 > 0.002 && seed < 0.88) {
      float arm = mod(floor(seed * 100.0), 2.0);
      float uNorm = seed / 0.88;
      float rSp = 0.24 + pow(uNorm, 0.72) * (isPortrait > 0.5 ? 1.78 : 2.55);
      float twist = rSp * 2.5 - t * 0.72 + arm * PI + (hash1(seed * 173.0) - 0.5) * 0.62;
      float tiltY = (hash1(seed * 211.0) - 0.5) * 0.34 + sin(twist * 0.5) * 0.18;
      pAct4 = vec3(cos(twist) * rSp, tiltY, sin(twist) * rSp);
      spiralGlow = smoothstep(0.4, 2.2, rSp);
    }

    p = pAct0 * w0 + pAct1 * w1 + pAct2 * w2 + pAct3 * w3 + pAct4 * w4;

    if (vortex > 0.001) {
      float radXZ = length(p.xz) + 0.08;
      float theta = atan(p.z, p.x);
      float twist = vortex * (4.1 - 1.55 * radXZ) + seed * 1.2 * vortex;
      float expR = radXZ * (1.0 + 0.72 * vortex * (0.55 + seed));
      p = vec3(cos(theta + twist) * expR, p.y * (1.0 - 0.78 * vortex) + 0.08 * sin(twist) * vortex, sin(theta + twist) * expR);
    }

    p = rotYP(p, u_yaw + t * (0.22 + u_voiceEnergy * 0.25), u_pitch + sin(t * 0.34) * 0.08);
    float lens = 3.05 / (3.05 - clamp(p.z, -2.0, 2.0) * 0.42);
    vec2 sc = centerPx + p.xy * radius * lens;

    // Interactive Magnetic Pointer Field
    if (u_pointer.z > 0.01) {
      vec2 pNdc = vec2(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5));
      vec2 delta = pNdc - u_pointer.xy;
      float dist = length(delta) + 0.0001;
      if (dist < 0.28) {
        float push = (1.0 - dist / 0.28) * 0.065 * u_pointer.z;
        vec2 swirl = vec2(-delta.y, delta.x) * 0.7 + delta * 1.0;
        vec2 pushPx = (swirl / dist) * push * vec2(u_size.x * 0.5, -u_size.y * 0.5);
        sc += pushPx;
      }
    }

    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);

    float near = clamp((p.z + 1.2) * 0.46, 0.0, 1.0);
    float rim = pow(clamp(1.0 - abs(p.z), 0.0, 1.0), 1.85);
    float coreGlow = isInner ? smoothstep(0.95, 0.04, length(a_data.xyz)) : 0.0;
    float sparkle = step(0.82, seed) * pow(0.5 + 0.5 * sin(t * 3.8 + seed * 119.0), 7.0);
    float shockTravel = (1.0 - shockVal) * PI;
    float shockAng = acos(clamp(dir.z, -0.999, 0.999));
    float shockBand = shockVal * exp(-pow(shockAng - shockTravel, 2.0) * 14.0);

    vec3 deepSolar = mix(solarAmber, mix(goldCol, champagneCol, 0.62 + rim * 0.38), pow(near, 0.65));
    col = seed < 0.11 ? cyanCol : seed > 0.86 ? mix(champagneCol, flareRed, 0.35) : deepSolar;
    col = mix(col, champagneCol, coreGlow * 0.78);
    col = mix(col, cyanCol, clamp(barFlash * 0.75 + drumScan * 0.85 + terrainWave * 0.78, 0.0, 0.9));
    col = mix(col, mix(solarAmber, cyanCol, spiralGlow * 0.55), w4 * spiralGlow * 0.65);
    col = mix(col, u_accentColor, (isInner ? 0.22 : 0.12) + u_voiceEnergy * 0.32 + vortex * 0.35);
    col = mix(col, u_shockColor, shockBand * 0.85);
    if (absorb > 0.001) col = mix(col, emeraldCol, absorb * 0.55 * rim);

    float actPop = 1.0 + barFlash * 0.45 + drumScan * 0.55 + terrainWave * 0.45;
    float vortexScale = 1.0 - w4 * 0.28 - w2 * 0.16;
    alpha = mix(0.38, 0.94, near) * (isInner ? (0.46 + coreGlow * 0.44) : 0.92) * (0.82 + 0.18 * sin(t * 1.8 + seed * 31.0)) * (1.0 + rim * 0.48 + sparkle * 0.52 + shockBand * 0.6 + u_voiceEnergy * 0.28) * actPop * vortexScale * u_intensity;
    float baseBloom = 9.0 + seed * 6.8 + (isInner ? 3.0 : 0.0) + coreGlow * 3.0;
    float baseCore = 1.65 + seed * 1.85 + coreGlow * 0.8;
    ptSize = u_ratio * lens * (u_bloom > 0.5 ? baseBloom : baseCore) * (1.0 + sparkle * 0.42 + shockBand * 0.4 + vortex * 0.3 + barFlash * 0.32 + drumScan * 0.34) * (1.0 - w4 * 0.24);
  }
  // Kind 1..3.9: 4-Ring Perspective Ground Grid + 16 Radial Spokes + 72 Outer Vernier Ticks + Radar Sweep
  else if (kind < 3.9) {
    vec3 gp = rotYP(p, t * 0.042 + u_yaw * 0.24, 1.16);
    float floorAngle = atan(p.y, p.x);
    float sweepDelta = abs(atan(sin(floorAngle - t * 0.9), cos(floorAngle - t * 0.9)));
    float sweepBoost = exp(-sweepDelta * sweepDelta * 3.8);
    float groundY = centerPx.y + radius * (u_orbScale > 0.72 ? 0.94 : 1.08);
    float groundR = baseRadius * mix(1.04, 0.64, 1.0 - clamp(u_orbScale, 0.4, 1.0));
    float lens = 3.1 / (3.1 - gp.z * 0.38);
    vec2 sc = vec2(centerPx.x + gp.x * groundR * lens, groundY + gp.y * groundR * 0.42 * lens);
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    bool isTick = aux > 0.5;
    col = mix(kind > 2.5 ? cyanCol : goldCol, champagneCol, sweepBoost * 0.78);
    float nearFloor = clamp((gp.z + 1.0) * 0.5, 0.18, 1.0);
    alpha = (0.48 + 0.34 * nearFloor + sweepBoost * 0.52) * (1.0 - clamp(u_beamAlpha * 0.38, 0.0, 0.45)) * (1.0 - w1 * 0.45) * u_intensity;
    ptSize = u_ratio * (isTick ? (u_bloom > 0.5 ? 8.2 : 2.5 + sweepBoost * 1.5) : 1.9 + sweepBoost * 0.9);
  }
  // Kind 4..6.9: Gyroscopic Orbital Filaments + Site Satellites & 5-Segment Comet Trails
  else if (kind < 6.9) {
    bool isSatPlanet = aux > 0.5;
    float ringIdx = floor(kind - 4.0 + 0.1);
    float tilt = ringIdx < 0.5 ? 0.48 : ringIdx < 1.5 ? -0.82 : 1.06;
    float speed = ringIdx < 0.5 ? 0.26 : ringIdx < 1.5 ? -0.19 : 0.13;
    float satBoost = 1.0 + w3 * 0.38;
    if (isSatPlanet) {
      float satNum = floor(aux - 1.0 + 0.01);
      float trailFrac = fract(aux);
      vec4 satMeta = satNum < 0.5 ? u_sat0 : satNum < 1.5 ? u_sat1 : u_sat2;
      float angle = seed * PI * 2.0 + t * speed * 1.15 - trailFrac * 0.44 * (speed >= 0.0 ? 1.0 : -1.0);
      float orbR = length(p.xy);
      p = vec3(cos(angle) * orbR, sin(angle) * orbR, 0.0);
      p = rotYP(p, t * 0.14 + ringIdx * 0.95 + u_yaw * 0.45, tilt + u_pitch * 0.3);
      float lens = 3.05 / (3.05 - clamp(p.z, -1.8, 1.8) * 0.38);
      vec2 sc = centerPx + p.xy * radius * lens;
      gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
      col = mix(statusTint(satMeta.y), champagneCol, trailFrac * 0.25);
      bool isSel = satMeta.z > 0.5;
      float trailFade = clamp(1.0 - trailFrac * 1.25, 0.20, 1.0);
      alpha = (satMeta.x > 0.5 ? (isSel ? 1.0 : 0.92) * trailFade : 0.0) * (1.0 - w1 * 0.35) * u_intensity;
      ptSize = u_ratio * lens * (u_bloom > 0.5 ? (isSel ? 42.0 : 30.0) : (isSel ? 8.2 : 6.0)) * trailFade * satBoost;
    } else {
      p = rotYP(p, t * speed + ringIdx * 0.95 + u_yaw * 0.45, tilt + u_pitch * 0.3);
      float lens = 3.05 / (3.05 - clamp(p.z, -1.8, 1.8) * 0.38);
      vec2 sc = centerPx + p.xy * radius * lens;
      gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
      float spark = exp(-pow(min(fract(seed - t * 0.06), 1.0 - fract(seed - t * 0.06)), 2.0) * 320.0);
      col = mix(ringIdx > 1.5 ? cyanCol : goldCol, champagneCol, spark * 0.65);
      alpha = clamp(mix(0.46, 0.88, clamp((p.z + 2.4) / 4.8, 0.0, 1.0)) * (0.82 + spark * 0.95) * (1.0 - w1 * 0.4) * u_intensity, 0.0, 0.98);
      ptSize = u_ratio * lens * (u_bloom > 0.5 ? 10.0 : 2.1 + spark * 1.6);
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
    alpha = clamp((p.z + 1.1) * 0.5, 0.22, 0.86) * (1.0 - vortex * 0.6) * (w0 + w2 * 0.6 + w3 * 0.7) * u_intensity;
    ptSize = u_ratio * 1.55;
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
    float front = clamp((p.z + 1.0) * 0.55, 0.20, 1.0);
    col = mix(cyanCol, champagneCol, pulse * 0.82);
    alpha = front * (isArcPhoton ? (0.55 + pulse * 0.45) : (0.32 + pulse * 0.40)) * (1.0 - vortex * 0.5) * (w0 + w3 * 0.8 + w4 * 0.5) * u_intensity;
    ptSize = u_ratio * lens * (isArcPhoton ? (u_bloom > 0.5 ? 18.0 : 3.8) : 1.6);
  }
  // Kind 9..9.9: Act 1 Dedicated 3D Hologram Bar Chart Wireframes & Laser Scanline (+Y screen-down)
  else if (kind < 9.9) {
    int barIdx = int(min(7.0, max(0.0, floor(aux + 0.1))));
    float barMetric = getMetric(barIdx);
    float barAnim = barMetric * (0.86 + 0.14 * sin(t * 2.2 + float(barIdx) * 0.8));
    float barH = 0.62 + barAnim * (isPortrait > 0.5 ? 1.55 : 1.72);
    float bxSpread = isPortrait > 0.5 ? 1.48 : 2.15;
    float bx = ((float(barIdx) - 3.5) / 3.5) * bxSpread;
    float barHalf = isPortrait > 0.5 ? 0.075 : 0.11;
    vec3 bp = vec3(bx + p.x * barHalf, p.y > 0.5 ? 2.48 - barH : 2.48, p.z * 0.20);
    if (kind > 9.5) {
      float scanH = 2.48 - fract(t * 0.35) * 2.15;
      bp = vec3(p.x * (isPortrait > 0.5 ? 1.68 : 2.42), scanH, p.z);
    }
    bp = rotYP(bp, u_yaw * 0.4 + sin(t * 0.25) * 0.12, u_pitch * 0.3);
    float lens = 3.05 / (3.05 - clamp(bp.z, -1.8, 1.8) * 0.36);
    vec2 sc = centerPx + bp.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    col = kind > 9.5 ? cyanCol : mix(solarAmber, champagneCol, p.y > 0.5 ? 0.92 : 0.32);
    alpha = w1 * (kind > 9.5 ? 0.85 : 0.68) * u_intensity;
    ptSize = u_ratio * (u_bloom > 0.5 ? 12.0 : 2.6);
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
  // Kind 12..12.9: Act 0 Tactical Lock-On Laser Rays & Outer Diamond Target Reticles
  else if (kind < 12.9) {
    bool isNodeDot = kind > 12.5;
    vec3 lp = vec3(p.x * (isPortrait > 0.5 ? 0.72 : 1.0), p.y, p.z);
    lp = rotYP(lp, u_yaw * 0.38 + sin(t * 0.45) * 0.14, u_pitch * 0.32);
    float lens = 3.05 / (3.05 - clamp(lp.z, -1.8, 1.8) * 0.38);
    vec2 sc = centerPx + lp.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    float pulse = 0.65 + 0.35 * sin(t * 3.2 + seed * 12.0);
    col = seed > 0.65 ? flareRed : seed > 0.32 ? cyanCol : champagneCol;
    alpha = w0 * pulse * (isNodeDot ? 0.98 : 0.62) * (1.0 - clamp(u_beamAlpha, 0.0, 1.0)) * u_intensity;
    ptSize = u_ratio * lens * (isNodeDot ? (u_bloom > 0.5 ? 28.0 : 5.6) : 1.8);
  }
  // Kind 13..13.9: Act 2 360-degree Cylinder Data Drum Wireframe Rings & Staves
  else if (kind < 13.9) {
    int colIdx = int(min(35.0, max(0.0, floor(aux + 0.1))));
    float staveH = 0.38 + getMetric(int(mod(float(colIdx), 8.0))) * (0.58 + 0.24 * sin(t * 2.3 + float(colIdx) * 0.55));
    float cylScale = isPortrait > 0.5 ? (1.48 / 1.68) : (1.88 / 1.68);
    vec3 cp = vec3(p.x * cylScale, aux >= 0.0 ? (p.y * staveH) : p.y, p.z * cylScale);
    cp = rotYP(cp, u_yaw + t * 0.26, u_pitch * 0.4 + 0.14);
    float lens = 3.05 / (3.05 - clamp(cp.z, -1.9, 1.9) * 0.38);
    vec2 sc = centerPx + cp.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    float ang = atan(cp.z, cp.x);
    float scanGlow = exp(-pow(atan(sin(ang - t * 1.45), cos(ang - t * 1.45)), 2.0) * 10.0);
    col = mix(goldCol, cyanCol, scanGlow * 0.85);
    alpha = w2 * (0.45 + scanGlow * 0.55) * u_intensity;
    ptSize = u_ratio * (u_bloom > 0.5 ? 10.0 : 2.2);
  }
  // Kind 14..14.9: Act 3 Horizon Expanding Wave Rings
  else if (kind < 14.9) {
    float wavePhase = fract(t * 0.28 + seed);
    float waveR = 0.95 + wavePhase * (isPortrait > 0.5 ? 1.85 : 2.55);
    vec3 wp = vec3(p.x * waveR, p.y * waveR, 0.0);
    wp = rotYP(wp, t * 0.05 + u_yaw * 0.24, 1.16);
    float groundY = centerPx.y + radius * 0.96;
    float lens = 3.1 / (3.1 - wp.z * 0.38);
    vec2 sc = vec2(centerPx.x + wp.x * baseRadius * lens, groundY + wp.y * baseRadius * 0.42 * lens);
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    col = mix(goldCol, cyanCol, wavePhase);
    alpha = w3 * sin(wavePhase * PI) * 0.78 * u_intensity;
    ptSize = u_ratio * 2.0;
  }
  // Kind 15..15.9: Deep Space Starfield
  else {
    vec3 sp = rotYP(p, u_yaw * 0.12 + t * 0.014, u_pitch * 0.10);
    gl_Position = vec4(sp.x * 0.58, -sp.y * 0.58, 0.0, 1.0);
    float twinkle = 0.55 + 0.45 * sin(t * 1.6 + seed * 53.0);
    col = seed > 0.62 ? vec3(0.84, 0.95, 1.0) : vec3(1.0, 0.93, 0.78);
    alpha = (0.18 + 0.44 * seed * twinkle) * u_intensity;
    ptSize = u_ratio * (u_bloom > 0.5 ? 7.2 : 1.4 + seed * 1.4);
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
    gl_FragColor = vec4(v_color * 0.96, min(0.96, v_alpha * 0.62));
    return;
  }
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  if (u_bloom > 0.5) {
    float glow = exp(-r2 * 5.2) * 0.36;
    gl_FragColor = vec4(v_color * glow, v_alpha * 0.42);
  } else {
    float core = smoothstep(0.44, 0.03, sqrt(r2));
    float fringe = exp(-r2 * 4.8) * 0.34;
    gl_FragColor = vec4(v_color * (core + fringe), v_alpha * (core + 0.18 * fringe));
  }
}`;

const POST_VS = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const BLUR_FS = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_dir;
uniform float u_threshold;
varying vec2 v_uv;

vec3 sampleTap(vec2 uv) {
  vec4 c = texture2D(u_tex, clamp(uv, 0.002, 0.998));
  if (u_threshold > 0.5) {
    float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    float soft = smoothstep(0.14, 0.65, luma);
    return c.rgb * soft * 1.15;
  }
  return c.rgb;
}

void main() {
  vec3 acc = sampleTap(v_uv) * 0.227027;
  acc += sampleTap(v_uv + u_dir * 1.384615) * 0.316216;
  acc += sampleTap(v_uv - u_dir * 1.384615) * 0.316216;
  acc += sampleTap(v_uv + u_dir * 3.230769) * 0.070270;
  acc += sampleTap(v_uv - u_dir * 3.230769) * 0.070270;
  gl_FragColor = vec4(acc, 1.0);
}`;

const COMPOSITE_FS = `
precision mediump float;
uniform sampler2D u_scene;
uniform sampler2D u_bloomTex;
uniform vec2 u_orbUv;
uniform float u_aspect;
uniform float u_orbScale;
uniform vec3 u_accentColor;
uniform float u_bloomGain;
varying vec2 v_uv;

void main() {
  vec4 sc = texture2D(u_scene, v_uv);
  vec4 bl = texture2D(u_bloomTex, v_uv);

  vec2 d = v_uv - u_orbUv;
  d.x *= u_aspect;
  float dist = length(d) / max(0.35, u_orbScale);
  float innerCorona = exp(-dist * dist * 16.0) * 0.22;
  float outerHalo = exp(-dist * dist * 3.2) * 0.11;
  vec3 coronaCol = mix(vec3(1.0, 0.56, 0.14), u_accentColor, 0.24) * (innerCorona + outerHalo);

  vec3 combined = sc.rgb + bl.rgb * u_bloomGain + coronaCol;
  combined = combined / (1.0 + combined * 0.36);
  float peak = max(max(combined.r, combined.g), combined.b);
  float alpha = clamp(max(sc.a * 0.90, peak * 1.48), 0.0, 1.0);
  gl_FragColor = vec4(combined, alpha);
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

function linkProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL program error');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
  }
  return prog;
}

const ACCENT_RGB: Record<NexusAetherWebGLCoreProps['accentTone'], [number, number, number]> = {
  gold: [1.0, 0.78, 0.34],
  cyan: [0.24, 0.90, 1.0],
  crimson: [1.0, 0.24, 0.36],
  emerald: [0.22, 0.94, 0.68],
};

const SHOCK_RGB: Record<NexusAetherWebGLCoreProps['shockwaveTone'], [number, number, number]> = {
  emerald: [0.22, 0.95, 0.68],
  amber: [1.0, 0.76, 0.24],
  crimson: [1.0, 0.26, 0.36],
  cyan: [0.24, 0.90, 1.0],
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
  activeAct = 0,
  liveMetrics = DEFAULT_METRICS,
  pointerNdc,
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
    activeAct,
    liveMetrics,
    pointerNdc: pointerNdc ?? { x: 0, y: 0, active: false },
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
    activeAct,
    liveMetrics,
    pointerNdc: pointerNdc ?? { x: 0, y: 0, active: false },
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
    curActW: [1, 0, 0, 0, 0] as [number, number, number, number, number],
    pointerStrength: 0,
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
  }, [choreographyState, accentTone, voiceEnergy, satellites, yaw, pitch, isMobile, activeAct, liveMetrics]);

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
    let blurProgram: WebGLProgram | null = null;
    let compProgram: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let quadBuffer: WebGLBuffer | null = null;
    let sceneFbo: WebGLFramebuffer | null = null;
    let sceneTex: WebGLTexture | null = null;
    let pingFbo: WebGLFramebuffer | null = null;
    let pingTex: WebGLTexture | null = null;
    let pongFbo: WebGLFramebuffer | null = null;
    let pongTex: WebGLTexture | null = null;
    let bloomW = 256;
    let bloomH = 256;
    let useFboBloom = false;
    let observer: ResizeObserver | null = null;
    let raf = 0;
    let disposed = false;
    let lost = false;
    let phase = 0.25;
    let lastTick = 0;
    let lastDraw = 0;
    let visible = typeof document !== 'undefined' ? document.visibilityState === 'visible' : true;

    const releaseFbos = () => {
      if (!gl || lost) return;
      if (sceneFbo) gl.deleteFramebuffer(sceneFbo);
      if (sceneTex) gl.deleteTexture(sceneTex);
      if (pingFbo) gl.deleteFramebuffer(pingFbo);
      if (pingTex) gl.deleteTexture(pingTex);
      if (pongFbo) gl.deleteFramebuffer(pongFbo);
      if (pongTex) gl.deleteTexture(pongTex);
      sceneFbo = null;
      sceneTex = null;
      pingFbo = null;
      pingTex = null;
      pongFbo = null;
      pongTex = null;
    };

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
      releaseFbos();
      if (gl && !lost) {
        if (buffer) gl.deleteBuffer(buffer);
        if (quadBuffer) gl.deleteBuffer(quadBuffer);
        if (program) gl.deleteProgram(program);
        if (blurProgram) gl.deleteProgram(blurProgram);
        if (compProgram) gl.deleteProgram(compProgram);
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

      program = linkProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
      blurProgram = linkProgram(gl, POST_VS, BLUR_FS);
      compProgram = linkProgram(gl, POST_VS, COMPOSITE_FS);

      const isMob = lodProfile !== 'aether-desktop-ultra';
      const isLow = lodProfile === 'aether-mobile-lite';
      canvas.dataset.lod = lodProfile;

      const shellCount = isLow ? 2000 : isMob ? 4800 : 15000;
      const innerCount = isLow ? 600 : isMob ? 1600 : 4500;
      const groundSegs = isLow ? 64 : isMob ? 96 : 160;
      const gyroSegs = isLow ? 110 : isMob ? 180 : 320;
      const geoSegs = isLow ? 64 : isMob ? 96 : 160;
      const bgStarCount = isLow ? 80 : isMob ? 120 : 300;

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
        const um = 0.55;
        const px = va[0] + (vb[0] - va[0]) * um;
        const py = va[1] + (vb[1] - va[1]) * um;
        const pz = va[2] + (vb[2] - va[2]) * um;
        const pl = Math.hypot(px, py, pz) || 1;
        pushVert((px / pl) * 1.32, (py / pl) * 1.32, (pz / pl) * 1.32, um + aIdx * 0.17, 8.6, 0);
      }

      // Act 1 Dedicated 3D Bar Chart Wireframe Columns (kind 9.2) + Scanline (9.6)
      const act1LineStart = raw.length / 6;
      for (let b = 0; b < 8; b++) {
        // Left vertical, right vertical, top cap, base cap
        pushVert(-1, 0, 0, b / 7, 9.2, b);
        pushVert(-1, 1, 0, b / 7, 9.2, b);
        pushVert(1, 0, 0, b / 7, 9.2, b);
        pushVert(1, 1, 0, b / 7, 9.2, b);
        pushVert(-1, 1, 0, b / 7, 9.2, b);
        pushVert(1, 1, 0, b / 7, 9.2, b);
        pushVert(-1, 0, 0, b / 7, 9.2, b);
        pushVert(1, 0, 0, b / 7, 9.2, b);
      }
      pushVert(-1, 0, 0.28, 0.5, 9.6, 0);
      pushVert(1, 0, 0.28, 0.5, 9.6, 0);
      const act1LineCount = raw.length / 6 - act1LineStart;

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

      // Act 0 Dedicated Tactical Lock-On Laser Rays & Outer Target Reticles (kind 12.2 / 12.6)
      const lockSpecs: { origin: [number, number, number]; target: [number, number, number]; seed: number }[] = [
        { origin: [0.68, 0.52, 0.52], target: [1.72, 0.72, 0.26], seed: 0.2 },
        { origin: [-0.66, -0.34, 0.55], target: [-1.72, -0.58, 0.34], seed: 0.45 },
        { origin: [0.58, -0.58, 0.48], target: [1.62, -0.82, 0.24], seed: 0.85 },
      ];
      const act0LineStart = raw.length / 6;
      for (const ls of lockSpecs) {
        const [ox, oy, oz] = ls.origin;
        const [tx, ty, tz] = ls.target;
        const elbowX = ox + (tx - ox) * 0.58;
        pushVert(ox, oy, oz, ls.seed, 12.2, 0);
        pushVert(elbowX, ty, tz, ls.seed, 12.2, 0);
        pushVert(elbowX, ty, tz, ls.seed, 12.2, 0);
        pushVert(tx, ty, tz, ls.seed, 12.2, 0);
        // Diamond reticle around target
        const d = 0.14;
        pushVert(tx, ty + d, tz, ls.seed, 12.2, 0);
        pushVert(tx + d, ty, tz, ls.seed, 12.2, 0);
        pushVert(tx + d, ty, tz, ls.seed, 12.2, 0);
        pushVert(tx, ty - d, tz, ls.seed, 12.2, 0);
        pushVert(tx, ty - d, tz, ls.seed, 12.2, 0);
        pushVert(tx - d, ty, tz, ls.seed, 12.2, 0);
        pushVert(tx - d, ty, tz, ls.seed, 12.2, 0);
        pushVert(tx, ty + d, tz, ls.seed, 12.2, 0);
      }
      const act0LineCount = raw.length / 6 - act0LineStart;
      for (const ls of lockSpecs) {
        const [tx, ty, tz] = ls.target;
        pushVert(tx, ty, tz, ls.seed, 12.7, 0);
      }

      // Act 2 Dedicated 360-degree Cylinder Data Drum Hoops & 36 Vertical Stave Ribs (kind 13.2)
      const cylLoopStarts: number[] = [];
      const cylSegs = isLow ? 48 : 84;
      for (const ringY of [0.68, -0.68]) {
        cylLoopStarts.push(raw.length / 6);
        for (let s = 0; s < cylSegs; s++) {
          const ang = (s / cylSegs) * Math.PI * 2;
          pushVert(Math.cos(ang) * 1.68, ringY, Math.sin(ang) * 1.68, s / cylSegs, 13.2, -1);
        }
      }
      const cylStaveStart = raw.length / 6;
      for (let colIdx = 0; colIdx < 36; colIdx++) {
        const ang = (colIdx / 36) * Math.PI * 2;
        const cx = Math.cos(ang) * 1.68;
        const cz = Math.sin(ang) * 1.68;
        pushVert(cx, -1, cz, colIdx / 36, 13.2, colIdx);
        pushVert(cx, 1, cz, colIdx / 36, 13.2, colIdx);
      }
      const cylStaveCount = 72;

      // Act 3 Horizon Expanding Wave Pulse Rings (kind 14.2)
      const act3WaveStarts: number[] = [];
      const waveSegs = isLow ? 48 : 80;
      for (let wIdx = 0; wIdx < 3; wIdx++) {
        act3WaveStarts.push(raw.length / 6);
        for (let s = 0; s < waveSegs; s++) {
          const ang = (s / waveSegs) * Math.PI * 2;
          pushVert(Math.cos(ang), Math.sin(ang), 0, wIdx / 3, 14.2, 0);
        }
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

      quadBuffer = gl.createBuffer();
      if (!quadBuffer) throw new Error('WebGL quad buffer error');
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      const locData = gl.getAttribLocation(program, 'a_data');
      const locKind = gl.getAttribLocation(program, 'a_kind');
      const locAux = gl.getAttribLocation(program, 'a_aux');
      if (locData < 0 || locKind < 0 || locAux < 0) throw new Error('WebGL attrib missing');

      const blurPosLoc = gl.getAttribLocation(blurProgram, 'a_pos');
      const blurTexLoc = gl.getUniformLocation(blurProgram, 'u_tex');
      const blurDirLoc = gl.getUniformLocation(blurProgram, 'u_dir');
      const blurThreshLoc = gl.getUniformLocation(blurProgram, 'u_threshold');

      const compPosLoc = gl.getAttribLocation(compProgram, 'a_pos');
      const compSceneLoc = gl.getUniformLocation(compProgram, 'u_scene');
      const compBloomLoc = gl.getUniformLocation(compProgram, 'u_bloomTex');
      const compOrbUvLoc = gl.getUniformLocation(compProgram, 'u_orbUv');
      const compAspectLoc = gl.getUniformLocation(compProgram, 'u_aspect');
      const compOrbScaleLoc = gl.getUniformLocation(compProgram, 'u_orbScale');
      const compAccentLoc = gl.getUniformLocation(compProgram, 'u_accentColor');
      const compGainLoc = gl.getUniformLocation(compProgram, 'u_bloomGain');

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
      const uActWeights0 = gl.getUniformLocation(program, 'u_actWeights0');
      const uActWeight4 = gl.getUniformLocation(program, 'u_actWeight4');
      const uMetrics0 = gl.getUniformLocation(program, 'u_metrics0');
      const uMetrics1 = gl.getUniformLocation(program, 'u_metrics1');
      const uPointer = gl.getUniformLocation(program, 'u_pointer');

      const createFboTarget = (w: number, h: number): { fbo: WebGLFramebuffer; tex: WebGLTexture } | null => {
        if (!gl) return null;
        const tex = gl.createTexture();
        const fbo = gl.createFramebuffer();
        if (!tex || !fbo) {
          if (tex) gl.deleteTexture(tex);
          if (fbo) gl.deleteFramebuffer(fbo);
          return null;
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        if (!ok) {
          gl.deleteFramebuffer(fbo);
          gl.deleteTexture(tex);
          return null;
        }
        return { fbo, tex };
      };

      const allocFbos = (w: number, h: number) => {
        releaseFbos();
        bloomW = Math.max(128, w >> 2);
        bloomH = Math.max(128, h >> 2);
        const tScene = createFboTarget(w, h);
        const tPing = createFboTarget(bloomW, bloomH);
        const tPong = createFboTarget(bloomW, bloomH);
        if (tScene && tPing && tPong) {
          sceneFbo = tScene.fbo;
          sceneTex = tScene.tex;
          pingFbo = tPing.fbo;
          pingTex = tPing.tex;
          pongFbo = tPong.fbo;
          pongTex = tPong.tex;
          useFboBloom = true;
        } else {
          if (tScene) {
            gl?.deleteFramebuffer(tScene.fbo);
            gl?.deleteTexture(tScene.tex);
          }
          if (tPing) {
            gl?.deleteFramebuffer(tPing.fbo);
            gl?.deleteTexture(tPing.tex);
          }
          if (tPong) {
            gl?.deleteFramebuffer(tPong.fbo);
            gl?.deleteTexture(tPong.tex);
          }
          useFboBloom = false;
        }
      };

      const getDpr = () => Math.min(window.devicePixelRatio || 1, isLow ? 1.5 : isMob ? 2.0 : 2.5);

      const packSat = (idx: number): [number, number, number, number] => {
        const sat = stateRef.current.satellites[idx];
        if (!sat) return [0, 0, 0, 0];
        const statusNum = sat.status === 'alert' ? 2 : sat.status === 'caution' ? 1 : 0;
        return [1, statusNum, sat.selected ? 1 : 0, 0];
      };

      const bindSceneAttribs = () => {
        if (!gl || !buffer) return;
        const STRIDE = 24;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(locData);
        gl.vertexAttribPointer(locData, 4, gl.FLOAT, false, STRIDE, 0);
        gl.enableVertexAttribArray(locKind);
        gl.vertexAttribPointer(locKind, 1, gl.FLOAT, false, STRIDE, 16);
        gl.enableVertexAttribArray(locAux);
        gl.vertexAttribPointer(locAux, 1, gl.FLOAT, false, STRIDE, 20);
      };

      const bindQuadAttrib = (posLoc: number) => {
        if (!gl || !quadBuffer) return;
        for (const loc of [locData, locKind, locAux]) {
          if (loc !== posLoc && loc >= 0) gl.disableVertexAttribArray(loc);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      };

      const drawFrame = (ratio: number) => {
        if (!gl || !program || disposed || lost) return;
        const st = stateRef.current;
        const a = animRef.current;
        const isStatic = st.paused || st.reduced;

        const targetAct = st.choreographyState === 'sovereign' ? st.activeAct : 0;
        for (let k = 0; k < 5; k++) {
          const tgt = k === targetAct ? 1 : 0;
          a.curActW[k] = isStatic ? tgt : a.curActW[k] + (tgt - a.curActW[k]) * 0.125;
        }
        const [w0, w1, w2, w3, w4] = a.curActW;

        const ptrTarget = !isStatic && st.pointerNdc.active ? 1 : 0;
        a.pointerStrength = isStatic ? 0 : a.pointerStrength + (ptrTarget - a.pointerStrength) * 0.14;

        const isCrown = st.choreographyState !== 'sovereign';
        const sovOffY =
          (st.isMobile ? 0.14 : 0.04) * w0 +
          (st.isMobile ? 0.44 : 0.36) * w1 +
          (st.isMobile ? 0.14 : 0.04) * w2 +
          (st.isMobile ? 0.28 : 0.20) * w3 +
          (st.isMobile ? 0.14 : 0.04) * w4;
        const sovScale =
          1.0 * w0 +
          (st.isMobile ? 0.54 : 0.54) * w1 +
          0.90 * w2 +
          0.76 * w3 +
          0.92 * w4;

        const targetOffsetX = 0;
        const targetOffsetY = isCrown ? (st.isMobile ? 0.64 : 0.54) : sovOffY;
        const targetScale = isCrown ? (st.isMobile ? 0.42 : 0.46) : sovScale;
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
        const vortexVal = vortexElapsed >= 0 && vortexElapsed < 1 ? Math.sin(vortexElapsed * Math.PI) : 0;
        const absorbElapsed = !isStatic && a.absorbStarted > 0 ? (now - a.absorbStarted) / 680 : 1;
        const absorbVal = absorbElapsed >= 0 && absorbElapsed < 1 ? 1 - absorbElapsed : 0;
        const shockElapsed = !isStatic && a.shockStarted > 0 ? (now - a.shockStarted) / 1350 : 1;
        const shockVal = shockElapsed >= 0 && shockElapsed < 1 ? 1 - shockElapsed : 0;

        // Pass 1: Render 3D Scene into high-headroom sceneFbo (or screen fallback)
        gl.bindFramebuffer(gl.FRAMEBUFFER, useFboBloom ? sceneFbo : null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

        gl.useProgram(program);
        bindSceneAttribs();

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
        gl.uniform4f(uActWeights0, w0, w1, w2, w3);
        gl.uniform1f(uActWeight4, w4);

        const m = st.liveMetrics;
        gl.uniform4f(uMetrics0, m[0] ?? 0.7, m[1] ?? 0.8, m[2] ?? 0.6, m[3] ?? 0.9);
        gl.uniform4f(uMetrics1, m[4] ?? 0.65, m[5] ?? 0.75, m[6] ?? 0.5, m[7] ?? 0.85);
        gl.uniform3f(uPointer, st.pointerNdc.x, st.pointerNdc.y, a.pointerStrength);

        const displayW = canvas.width / ratio;
        const widthFactor = Math.max(0.5, Math.pow(Math.min(1, displayW / 720), 0.72));
        gl.uniform1f(uIntensity, Math.min(1.08, widthFactor * (st.isMobile ? 1.16 : 1.04)));

        const totalVerts = data.length / 6;
        gl.uniform1f(uLine, 0);
        gl.uniform1f(uBloom, 1);
        gl.drawArrays(gl.POINTS, 0, totalVerts);
        gl.uniform1f(uBloom, 0);
        gl.drawArrays(gl.POINTS, 0, totalVerts);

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
        if (w0 > 0.02 && a.curBeam < 0.95) {
          gl.drawArrays(gl.LINES, act0LineStart, act0LineCount);
        }
        if (w1 > 0.02) {
          gl.drawArrays(gl.LINES, act1LineStart, act1LineCount);
        }
        if (w2 > 0.02) {
          for (const cStart of cylLoopStarts) gl.drawArrays(gl.LINE_LOOP, cStart, cylSegs);
          gl.drawArrays(gl.LINES, cylStaveStart, cylStaveCount);
        }
        if (w3 > 0.02) {
          for (const wStart of act3WaveStarts) gl.drawArrays(gl.LINE_LOOP, wStart, waveSegs);
        }
        if (a.curBeam > 0.02 || absorbVal > 0.02) {
          gl.drawArrays(gl.LINES, beamRayStart, beamRayCount * 2);
        }
        gl.uniform1f(uLine, 0);

        // Pass 2 & 3: 4-Stage Gaussian Bloom & Volumetric Solar Corona Composite
        if (useFboBloom && blurProgram && compProgram && sceneTex && pingTex && pongTex && pingFbo && pongFbo) {
          gl.disable(gl.BLEND);
          gl.useProgram(blurProgram);
          bindQuadAttrib(blurPosLoc);
          gl.activeTexture(gl.TEXTURE0);
          gl.uniform1i(blurTexLoc, 0);

          // 2a: Threshold + Horizontal Blur (sceneTex -> pingFbo)
          gl.bindFramebuffer(gl.FRAMEBUFFER, pingFbo);
          gl.viewport(0, 0, bloomW, bloomH);
          gl.bindTexture(gl.TEXTURE_2D, sceneTex);
          gl.uniform1f(blurThreshLoc, 1.0);
          gl.uniform2f(blurDirLoc, 2.4 / bloomW, 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          // 2b: Vertical Blur (pingTex -> pongFbo)
          gl.bindFramebuffer(gl.FRAMEBUFFER, pongFbo);
          gl.bindTexture(gl.TEXTURE_2D, pingTex);
          gl.uniform1f(blurThreshLoc, 0.0);
          gl.uniform2f(blurDirLoc, 0, 2.4 / bloomH);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          // 2c: Wide Halo Horizontal (pongTex -> pingFbo)
          gl.bindFramebuffer(gl.FRAMEBUFFER, pingFbo);
          gl.bindTexture(gl.TEXTURE_2D, pongTex);
          gl.uniform2f(blurDirLoc, 4.4 / bloomW, 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          // 2d: Wide Halo Vertical (pingTex -> pongFbo)
          gl.bindFramebuffer(gl.FRAMEBUFFER, pongFbo);
          gl.bindTexture(gl.TEXTURE_2D, pingTex);
          gl.uniform2f(blurDirLoc, 0, 4.4 / bloomH);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          // Pass 3: Final Screen Composite + Volumetric Solar Corona
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(compProgram);
          bindQuadAttrib(compPosLoc);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sceneTex);
          gl.uniform1i(compSceneLoc, 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, pongTex);
          gl.uniform1i(compBloomLoc, 1);

          gl.uniform2f(compOrbUvLoc, 0.5 + a.curOffsetX * 0.5, 0.5 + a.curOffsetY * 0.5);
          gl.uniform1f(compAspectLoc, canvas.width / Math.max(1, canvas.height));
          gl.uniform1f(compOrbScaleLoc, a.curScale);
          gl.uniform3f(compAccentLoc, acc[0], acc[1], acc[2]);
          gl.uniform1f(compGainLoc, isCrown ? 0.95 : 1.15);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.activeTexture(gl.TEXTURE0);
          gl.enable(gl.BLEND);
        }
      };

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const ratio = getDpr();
        canvas.width = Math.max(1, Math.round(rect.width * ratio));
        canvas.height = Math.max(1, Math.round(rect.height * ratio));
        allocFbos(canvas.width, canvas.height);
        gl!.viewport(0, 0, canvas.width, canvas.height);
        drawFrame(ratio);
      };

      let dpr = getDpr();
      animRef.current.repaint = () => drawFrame(dpr);

      const tick = (now: number) => {
        if (disposed || lost || !visible || stateRef.current.paused || stateRef.current.reduced) return;
        if (now - lastDraw >= 28) {
          const boost = 1 + stateRef.current.voiceEnergy * 0.45;
          phase += Math.min(55, Math.max(0, now - lastTick || 28)) * 0.00044 * boost;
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
      data-renderer="webgl-aether-v6"
      aria-hidden="true"
    />
  );
};

export default NexusAetherWebGLCore;

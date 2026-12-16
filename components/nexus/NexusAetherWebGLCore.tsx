import { ORB_FLOW } from './orbFlowShader';
import { appendOrbLines, ORB_BODY, orbContours } from '../shared/PsiOrb';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AetherGpuPhysics } from '../../utils/aetherSafetyMath';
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

export interface AetherPickHit {
  kind: 'bar' | 'satellite' | 'spectrum' | 'horizon';
  index: number;
  id?: string;
  screenX: number;
  screenY: number;
}

export interface AetherProjectedAnchor {
  index: number;
  x: number;
  y: number;
  z: number;
}

export interface AetherPickHandle {
  hitTest: (clientX: number, clientY: number) => AetherPickHit | null;
  getProjectedBars: (indices: readonly number[]) => AetherProjectedAnchor[];
  captureFrameDataUrl: () => string | null;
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
  zoom?: number;
  activeAct?: 0 | 1 | 2 | 3 | 4;
  workSignal?: number;
  liveMetrics?: readonly number[];
  pointerNdc?: AetherPointerNdc;
  physics?: AetherGpuPhysics;
  pickRef?: React.MutableRefObject<AetherPickHandle | null>;
}

const DEFAULT_METRICS: readonly number[] = [0.68, 0.84, 0.56, 0.92, 0.64, 0.78, 0.50, 0.88];
const DEFAULT_PHYSICS: AetherGpuPhysics = {
  entropy: 0.25,
  spinSpeed: 0.24,
  horizonAmp: 0.16,
  vortexSpread: 1.0,
  layerChannels: 5,
};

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
uniform float u_intensity;
uniform vec4 u_sats[12];
uniform vec4 u_actWeights0;
uniform float u_actWeight4;
uniform vec4 u_metrics0;
uniform vec4 u_metrics1;
uniform vec3 u_pointer;
uniform vec4 u_physics;
uniform float u_layerChannels;
varying vec3 v_color;
varying float v_alpha;
varying float v_planet;

const float PI = 3.14159265;

vec3 rotYP(vec3 p, float ay, float ax) {
  float cy = cos(ay), sy = sin(ay);
  vec3 y = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  float cx = cos(ax), sx = sin(ax);
  return vec3(y.x, y.y * cx - y.z * sx, y.y * sx + y.z * cx);
}

vec3 statusTint(float st) {
  if (st > 1.5) return vec3(1.0, 0.28, 0.38);
  if (st > 0.5) return vec3(1.0, 0.80, 0.26);
  return vec3(0.28, 0.94, 1.0);
}

vec4 getSat(int idx) {
  if (idx <= 0) return u_sats[0];
  if (idx == 1) return u_sats[1];
  if (idx == 2) return u_sats[2];
  if (idx == 3) return u_sats[3];
  if (idx == 4) return u_sats[4];
  if (idx == 5) return u_sats[5];
  if (idx == 6) return u_sats[6];
  if (idx == 7) return u_sats[7];
  if (idx == 8) return u_sats[8];
  if (idx == 9) return u_sats[9];
  if (idx == 10) return u_sats[10];
  return u_sats[11];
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
  v_planet = 0.0;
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
  vec3 goldCol = vec3(1.0, 0.80, 0.35);
  vec3 champagneCol = vec3(1.0, 0.96, 0.85);
  vec3 cyanCol = vec3(0.26, 0.91, 1.0);
  vec3 emeraldCol = vec3(0.24, 0.95, 0.70);
  vec3 flareRed = vec3(1.0, 0.32, 0.22);
  vec3 col = champagneCol;
  float alpha = 0.0;
  float ptSize = 1.8;

  // Kind 0..0.9: 5-Act Autonomous Morphing Solar Particle Cloud driven by Real PSI Physics
  if (kind < 0.9) {
    bool isInner = kind > 0.2;
    vec3 dir = normalize(p + vec3(0.0001));
    float entropy = u_physics.x;
    float spinRate = u_physics.y;
    float horizonAmp = u_physics.z;
    float vortexSpread = u_physics.w;
    float turbScale = 0.72 + entropy * 1.65;
    float flow1 = sin(dir.y * 5.6 + t * (1.1 + entropy * 1.4) + seed * 6.2831) * cos(dir.z * 4.8 - t * 0.9);
    float flow2 = cos(dir.x * 5.4 - t * 1.1 + seed * 9.1) * sin(dir.y * 4.5 + t * 0.75);
    float heartBeat = entropy * 0.022 * sin(t * (2.6 + entropy * 4.8));
    float voiceWave = u_voiceEnergy * 0.065 * sin(dir.y * 14.0 - t * 9.0 + seed * 12.56);
    float disp = (isInner ? 0.026 : 0.018) * flow1 * turbScale + heartBeat + voiceWave;
    vec3 pAct0 = p + dir * disp + vec3(flow2 * 0.012, flow1 * 0.010, -flow2 * 0.012) * turbScale;
    vec3 pAct0R = rotYP(pAct0, u_yaw + t * (spinRate + u_voiceEnergy * 0.25), u_pitch + sin(t * 0.34) * 0.08);

    // Act 1: Orbital Colosseum + Hemisphere-Parted Central Orb (V8.1 A+B Hybrid)
    vec3 pAct1R = pAct0R;
    float barFlash = 0.0;
    if (w1 > 0.002) {
      float colR = isPortrait > 0.5 ? 1.44 : 1.72;
      if (seed < 0.34) {
        // 8 Orbiting SDF Pillar Spines & Crown Jewels with Helical Unfurl
        float uNorm = seed / 0.34;
        int barIdx = int(min(7.0, floor(uNorm * 8.0)));
        float localFrac = fract(uNorm * 8.0);
        float barMetric = getMetric(barIdx);
        float barAnim = barMetric * (0.88 + 0.12 * sin(t * 2.2 + float(barIdx) * 0.85));
        float swirlLag = (1.0 - w1) * 1.65;
        float colAng = (float(barIdx) / 8.0) * PI * 2.0 + t * 0.22 + 0.32 - swirlLag;
        float baseY = 0.62;
        float barH = 0.42 + barAnim * (isPortrait > 0.5 ? 1.05 : 1.18);
        bool isPeakJewel = localFrac > 0.78;
        float jitter = (hash1(seed * 71.0) - 0.5) * (isPeakJewel ? 0.024 : 0.042);
        float barY = isPeakJewel
          ? (baseY - barH - 0.03 * sin(t * 3.0 + float(barIdx)))
          : (baseY - (localFrac / 0.78) * barH);
        vec3 pBar = vec3(cos(colAng) * colR + jitter, barY, sin(colAng) * colR + jitter);
        pAct1R = rotYP(pBar, u_yaw * 0.72, u_pitch * 0.45 + 0.30);
        barFlash = isPeakJewel ? 1.0 : smoothstep(0.55, 0.78, localFrac) * 0.48;
      } else if (seed < 0.42) {
        // 8 Radial Equatorial Energy Tethers linking Hero Orb Core -> Orbiting Pillar Bases
        float tNorm = (seed - 0.34) / 0.08;
        int barIdx = int(min(7.0, floor(tNorm * 8.0)));
        float radFrac = fract(tNorm * 8.0);
        float colAng = (float(barIdx) / 8.0) * PI * 2.0 + t * 0.22 + 0.32;
        float rTether = mix(0.68, colR, radFrac);
        float yTether = mix(0.06, 0.62, pow(radFrac, 1.35));
        vec3 pTether = vec3(cos(colAng) * rTether, yTether, sin(colAng) * rTether);
        pAct1R = rotYP(pTether, u_yaw * 0.72, u_pitch * 0.45 + 0.30);
        barFlash = 0.65 * (0.5 + 0.5 * sin(radFrac * 14.0 - t * 4.5));
      } else {
        // Remaining 58% Central Hero Orb Gently Parting along Equator revealing Plasma Core
        float hemiSign = pAct0.y >= 0.0 ? 1.0 : -1.0;
        float eqPart = 0.19 * smoothstep(0.05, 0.72, abs(pAct0.y));
        vec3 pCore = isInner
          ? vec3(pAct0.x * 1.14, pAct0.y * 0.46, pAct0.z * 1.14)
          : vec3(pAct0.x, pAct0.y + hemiSign * eqPart, pAct0.z);
        pAct1R = rotYP(pCore, u_yaw + t * (spinRate + 0.12), u_pitch + 0.22);
        barFlash = exp(-abs(pAct0.y) * 7.5) * 0.55;
      }
    }

    // Act 2: Aligned Crown Tip Stars synced 1:1 with 360-deg SDF Light Needles
    vec3 pAct2R = pAct0R;
    float drumScan = 0.0;
    if (w2 > 0.002 && seed < 0.42) {
      float uNorm = seed / 0.42;
      int colIdx = int(min(35.0, floor(uNorm * 36.0)));
      float colV = fract(uNorm * 36.0);
      float ang = (float(colIdx) / 36.0) * PI * 2.0 + t * 0.26;
      int mIdx = int(mod(float(colIdx), 8.0));
      float harmonic = 0.78 + 0.22 * cos(ang * max(3.0, u_layerChannels) - t * 0.9);
      float staveH = 0.38 + getMetric(mIdx) * harmonic * (0.58 + 0.24 * sin(t * 2.3 + float(colIdx) * 0.55));
      float cylR = isPortrait > 0.5 ? 1.48 : 1.88;
      float ySign = hash1(seed * 97.0) > 0.5 ? 1.0 : -1.0;
      float cylY = ySign * staveH * (0.82 + 0.18 * colV);
      vec3 pCyl = vec3(cos(ang) * cylR, cylY, sin(ang) * cylR);
      pAct2R = rotYP(pCyl, u_yaw + t * 0.26, u_pitch * 0.4 + 0.14);
      float scanDelta = abs(atan(sin(ang - t * 1.45), cos(ang - t * 1.45)));
      drumScan = exp(-scanDelta * scanDelta * 12.0);
    }

    // Act 3: Wind-Pressure Topographic Point-Cloud Horizon (+Y below elevated Core)
    vec3 pAct3R = pAct0R;
    float terrainWave = 0.0;
    if (w3 > 0.002 && seed < 0.56) {
      float uNorm = seed / 0.56;
      float gxCell = floor(uNorm * 24.0);
      float gzCell = floor(fract(uNorm * 24.0) * 14.0);
      float gx = ((gxCell / 23.0) - 0.5) * (isPortrait > 0.5 ? 3.2 : 4.8);
      float gz = ((gzCell / 13.0) - 0.5) * 2.8;
      float ripple = sin(gx * 1.6 + t * (1.2 + horizonAmp * 2.4)) * cos(gz * 1.8 - t * 1.1) * horizonAmp;
      vec3 pTerr = vec3(gx, 1.32 + ripple, gz);
      pAct3R = rotYP(pTerr, u_yaw + t * (spinRate + u_voiceEnergy * 0.25), u_pitch + sin(t * 0.34) * 0.08);
      float scanZ = sin(t * 1.25) * 1.4;
      terrainWave = exp(-pow(gz - scanZ, 2.0) * 6.5);
    }

    // Act 4: Closure-Rate Twin-Arm Galactic Spiral Vortex
    vec3 pAct4R = pAct0R;
    float spiralGlow = 0.0;
    if (w4 > 0.002 && seed < 0.88) {
      float arm = mod(floor(seed * 100.0), 2.0);
      float uNorm = seed / 0.88;
      float rSp = (0.24 + pow(uNorm, 0.72) * (isPortrait > 0.5 ? 1.78 : 2.55)) * vortexSpread;
      float twist = rSp * 2.5 - t * (0.55 + entropy * 0.45) + arm * PI + (hash1(seed * 173.0) - 0.5) * 0.62;
      float tiltY = (hash1(seed * 211.0) - 0.5) * 0.34 + sin(twist * 0.5) * 0.18;
      vec3 pSp = vec3(cos(twist) * rSp, tiltY, sin(twist) * rSp);
      pAct4R = rotYP(pSp, u_yaw + t * (spinRate + u_voiceEnergy * 0.25), u_pitch + sin(t * 0.34) * 0.08);
      spiralGlow = smoothstep(0.4, 2.2, rSp);
    }

    p = pAct0R * w0 + pAct1R * w1 + pAct2R * w2 + pAct3R * w3 + pAct4R * w4;

    if (vortex > 0.001) {
      float radXZ = length(p.xz) + 0.08;
      float theta = atan(p.z, p.x);
      float twist = vortex * (4.1 - 1.55 * radXZ) + seed * 1.2 * vortex;
      float expR = radXZ * (1.0 + 0.72 * vortex * (0.55 + seed));
      p = vec3(cos(theta + twist) * expR, p.y * (1.0 - 0.78 * vortex) + 0.08 * sin(twist) * vortex, sin(theta + twist) * expR);
    }

    float lens = 3.05 / (3.05 - clamp(p.z, -2.0, 2.0) * 0.42);
    vec2 sc = centerPx + p.xy * radius * lens;

    if (u_pointer.z > 0.01) {
      vec2 pNdc = vec2(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5));
      vec2 delta = pNdc - u_pointer.xy;
      float dist = length(delta) + 0.0001;
      if (dist < 0.28) {
        float push = (1.0 - dist / 0.28) * 0.017 * u_pointer.z;
        vec2 swirl = vec2(-delta.y, delta.x) * 0.7 + delta;
        sc += (swirl / dist) * push * vec2(u_size.x * 0.5, -u_size.y * 0.5);
      }
    }

    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);

    float near = clamp((p.z + 1.2) * 0.46, 0.0, 1.0);
    float rim = pow(clamp(1.0 - abs(p.z), 0.0, 1.0), 1.85);
    float coreGlow = isInner ? 1.0 - smoothstep(0.04, 0.95, length(a_data.xyz)) : 0.0;
    float sparkle = step(0.82, seed) * pow(0.5 + 0.5 * sin(t * 3.8 + seed * 119.0), 7.0);
    float shockTravel = (1.0 - shockVal) * PI;
    float shockAng = acos(clamp(dir.z, -0.999, 0.999));
    float shockBand = shockVal * exp(-pow(shockAng - shockTravel, 2.0) * 14.0);

    vec3 deepSolar = mix(solarAmber, mix(goldCol, champagneCol, 0.62 + rim * 0.38), pow(near, 0.65));
    col = seed < 0.11 ? cyanCol : seed > 0.86 ? mix(champagneCol, flareRed, 0.35) : deepSolar;
    col = mix(col, champagneCol, coreGlow * 0.78);
    // Physical Entropy Color Temperature: Low entropy -> serene emerald sheen, High entropy -> amber-crimson flare
    float calmTint = (1.0 - smoothstep(0.04, 0.24, entropy)) * 0.22;
    float stressTint = smoothstep(0.36, 0.85, entropy) * 0.38;
    col = mix(col, emeraldCol, calmTint * rim);
    col = mix(col, flareRed, stressTint * (0.45 + 0.55 * rim));
    col = mix(col, cyanCol, clamp(barFlash * 0.75 + drumScan * 0.85 + terrainWave * 0.78, 0.0, 0.9));
    col = mix(col, mix(solarAmber, cyanCol, spiralGlow * 0.55), w4 * spiralGlow * 0.65);
    col = mix(col, u_accentColor, (isInner ? 0.22 : 0.12) + u_voiceEnergy * 0.32 + vortex * 0.35);
    col = mix(col, u_shockColor, shockBand * 0.85);
    if (absorb > 0.001) col = mix(col, emeraldCol, absorb * 0.55 * rim);

    // Cool outer shell, warm interior. Directional filaments stay attached during drag.
    float ribbon = sin(dir.y * 10.0 + sin(dir.x * 4.5 + t * 0.42) * 1.7 + dir.z * 2.4);
    float crest = pow(max(0.0, ribbon), 6.0);
    vec3 sea = mix(vec3(0.08, 0.37, 1.0), vec3(0.15, 1.0, 0.98), 0.5 + 0.5 * dir.x);
    vec3 shell = mix(sea, vec3(0.85, 0.98, 1.0), crest * 0.7 + 0.22 * rim);
    vec3 ember = mix(vec3(1.0, 0.33, 0.06), vec3(1.0, 0.84, 0.46), coreGlow);
    vec3 iris = isInner ? ember : shell;
    iris = mix(iris, u_accentColor, 0.12 * rim + u_voiceEnergy * 0.4);
    col = mix(col, iris, w0 * (1.0 - shockBand) * (1.0 - absorb));
    float actPop = 1.0 + barFlash * 0.42 + drumScan * 0.50 + terrainWave * 0.42;
    float vortexScale = 1.0 - w4 * 0.28 - w2 * 0.16;
    alpha = mix(0.38, 0.94, near) * (isInner ? (0.46 + coreGlow * 0.44) : 0.92) * (0.82 + 0.18 * sin(t * 1.8 + seed * 31.0)) * (1.0 + rim * 0.48 + sparkle * 0.52 + shockBand * 0.6 + u_voiceEnergy * 0.28) * actPop * vortexScale * u_intensity;
    float frontLight = smoothstep(-0.32, 0.64, p.z);
    float exposure = isInner ? (0.32 + coreGlow * 0.24)
      : (0.24 + 0.55 * frontLight) * (0.32 + crest * 1.05 + seed * 0.24);
    alpha *= mix(1.0, exposure * (isInner ? 0.40 : 0.18), w0);
    float baseBloom = 9.0 + seed * 6.8 + (isInner ? 3.0 : 0.0) + coreGlow * 3.0;
    baseBloom *= 1.0 - 0.29 * w0;
    float baseCore = 1.65 + seed * 1.85 + coreGlow * 0.8;
    ptSize = u_ratio * lens * (u_bloom > 0.5 ? baseBloom : baseCore) * (1.0 + sparkle * 0.42 + shockBand * 0.4 + vortex * 0.3 + barFlash * 0.32 + drumScan * 0.34) * (1.0 - w4 * 0.24);
  }
  // Kind 4..6.9: Silky Starlight Orbital Filament Streams + Satellite Planets with 8-Seg Comet Tails
  else if (kind < 6.9) {
    bool isSatPlanet = aux > 0.5;
    float ringIdx = floor(kind - 4.0 + 0.1);
    float tilt = ringIdx < 0.5 ? 1.16 : ringIdx < 1.5 ? -0.58 : 0.84;
    float speed = ringIdx < 0.5 ? 0.26 : ringIdx < 1.5 ? -0.19 : 0.13;
    float satBoost = 1.0 + w3 * 0.38;
    if (isSatPlanet) {
      int satNum = int(clamp(floor(aux - 1.0 + 0.005), 0.0, 11.0));
      float trailFrac = fract(aux);
      vec4 satMeta = getSat(satNum);
      float angle = seed * PI * 2.0 + t * speed * 1.15 - trailFrac * 0.58 * (speed >= 0.0 ? 1.0 : -1.0);
      float orbR = length(p.xy);
      p = vec3(cos(angle) * orbR, sin(angle) * orbR, 0.0);
      p = rotYP(p, t * 0.14 + ringIdx * 0.95 + u_yaw * 0.45, tilt + u_pitch * 0.3);
      float lens = 3.05 / (3.05 - clamp(p.z, -1.8, 1.8) * 0.38);
      vec2 sc = centerPx + p.xy * radius * lens;
      gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
      col = mix(statusTint(satMeta.y), champagneCol, trailFrac * 0.22);
      v_planet = trailFrac < 0.01 ? 1.0 : 0.0;
      bool isSel = satMeta.z > 0.5;
      float trailFade = clamp(1.0 - trailFrac * 1.15, 0.14, 1.0);
      alpha = (satMeta.x > 0.5 ? (isSel ? 1.0 : 0.94) * trailFade : 0.0) * (1.0 - w1 * 0.30) * u_intensity;
      ptSize = u_ratio * lens * (u_bloom > 0.5 ? (isSel ? 44.0 : 32.0) : (isSel ? 8.6 : 6.2)) * trailFade * satBoost;
      if (v_planet > 0.5 && u_bloom < 0.5) ptSize = u_ratio * (isSel ? 30.0 : 22.0);
    } else {
      p = rotYP(p, t * 0.14 + ringIdx * 0.95 + u_yaw * 0.45, tilt + u_pitch * 0.3);
      float lens = 3.05 / (3.05 - clamp(p.z, -1.8, 1.8) * 0.38);
      vec2 sc = centerPx + p.xy * radius * lens;
      gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
      float spark = exp(-pow(min(fract(seed - t * 0.06), 1.0 - fract(seed - t * 0.06)), 2.0) * 260.0);
      float dash = 0.55 + 0.45 * sin(seed * 96.0 - t * 2.2);
      col = mix(ringIdx > 1.5 ? goldCol : cyanCol, champagneCol, spark * 0.72);
      alpha = clamp(mix(0.28, 0.72, clamp((p.z + 2.4) / 4.8, 0.0, 1.0)) * dash * (0.75 + spark * 1.15) * (1.0 - w1 * 0.35) * u_intensity, 0.0, 0.96);
      alpha *= mix(0.27, 1.1, smoothstep(-0.12, 0.32, p.z));
      ptSize = u_ratio * lens * (u_bloom > 0.5 ? (8.2 + spark * 6.0) : (2.5 + spark * 2.0));
    }
  }
  // Kind 7..7.9: Luminous Geodesic Surface Lattice Streams
  else if (kind < 7.9) {
    p = rotYP(p, u_yaw + t * 0.18, u_pitch + sin(t * 0.32) * 0.07);
    if (vortex > 0.01) p *= (1.0 + vortex * 0.25);
    float lens = 3.05 / (3.05 - clamp(p.z, -1.2, 1.2) * 0.42);
    vec2 sc = centerPx + p.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    col = mix(cyanCol, u_accentColor, seed * 0.35);
    alpha = clamp((p.z + 1.0) * 0.42, 0.14, 0.78) * (1.0 - vortex * 0.6) * (w0 + w2 * 0.6 + w3 * 0.7) * u_intensity;
    ptSize = u_ratio * (u_bloom > 0.5 ? 5.2 : 1.35);
  }
  // Kind 8..8.9: Curved 3D Great-Circle Energy Arc Particle Streams & Data Photons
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
    alpha = front * (isArcPhoton ? (0.62 + pulse * 0.38) : (0.28 + pulse * 0.46)) * (1.0 - vortex * 0.5) * (w0 + w3 * 0.8 + w4 * 0.5) * u_intensity;
    ptSize = u_ratio * lens * (isArcPhoton ? (u_bloom > 0.5 ? 19.0 : 4.2) : (u_bloom > 0.5 ? 6.5 : 1.55));
  }
  // Kind 10..11.9: Portal Optical Photon Stream + Core Approval Absorption Burst
  else if (kind < 11.9) {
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
    alpha = activeGain * envelope * u_intensity;
    ptSize = u_ratio * (u_bloom > 0.5 ? 18.0 : 4.0);
  }
  // Kind 12..12.9: Act 0 Outer Lock-On Glowing Target Reticle Nodes
  else if (kind < 12.9) {
    vec3 lp = vec3(p.x * (isPortrait > 0.5 ? 0.72 : 1.0), p.y, p.z);
    lp = rotYP(lp, u_yaw * 0.38 + sin(t * 0.45) * 0.14, u_pitch * 0.32);
    float lens = 3.05 / (3.05 - clamp(lp.z, -1.8, 1.8) * 0.38);
    vec2 sc = centerPx + lp.xy * radius * lens;
    gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
    float pulse = 0.65 + 0.35 * sin(t * 3.2 + seed * 12.0);
    col = seed > 0.65 ? flareRed : seed > 0.32 ? cyanCol : champagneCol;
    alpha = w0 * pulse * (1.0 - clamp(u_beamAlpha, 0.0, 1.0)) * u_intensity;
    ptSize = u_ratio * lens * (u_bloom > 0.5 ? 32.0 : 6.2);
  }
  else if (kind > 16.5) {
    // The proposal's contour surface rotates with the same camera as the live data.
    vec3 n = rotYP(p, .24*sin(u_yaw+t*.36), .22*sin(u_pitch+t*.29));
    float turn=u_yaw*.48+t*.19;
    vec2 uv = mat2(cos(turn),sin(turn),-sin(turn),cos(turn)) * n.xy;
    vec2 sc = uv * radius + centerPx;
    gl_Position = vec4(sc.x * 2.0/u_size.x, -sc.y * 2.0/u_size.y, 0.0, 1.0);
    float gold = 1.-smoothstep(.03,.72,abs(uv.x+.27*uv.y));
    col = mix(vec3(.27,.97,.8),vec3(1.,.79,.39),gold);
    alpha = (.28 + .43*smoothstep(-.55,.63,n.z))*w0*(1.0-vortex)*(.9+.1*cos(t*1.2+uv.x*5.));
    v_planet = -1.0;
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
  gl_PointSize = ptSize;
}`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform float u_bloom;
varying vec3 v_color;
varying float v_alpha;
varying float v_planet;
void main() {
  if (v_alpha <= 0.004) discard;
  if (v_planet < -0.5) { gl_FragColor = vec4(v_color, v_alpha); return; }
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  if (u_bloom > 0.5) {
    float glow = exp(-r2 * 5.2) * 0.36;
    gl_FragColor = vec4(v_color * glow, v_alpha * 0.42);
  } else {
    if (v_planet > 0.5) {
      float r = sqrt(r2);
      float disc = 1.0 - smoothstep(0.22, 0.35, r);
      float ring = 1.0 - smoothstep(0.03, 0.13, abs(r - 0.65));
      gl_FragColor = vec4(mix(v_color, vec3(1.0), disc * 0.65), v_alpha * (disc + ring * 0.9 + 0.28 * (1.0 - r)));
      return;
    }
    float core = 1.0 - smoothstep(0.03, 0.5, sqrt(r2));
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

// Per-pixel Analytical Ray-Plane Holographic Deck Floor Shader (Zero raw 1px lines)
const FLOOR_FS = `
precision mediump float;
uniform float u_time;
uniform float u_aspect;
uniform float u_yaw;
uniform vec2 u_orbUv;
uniform float u_orbScale;
uniform float u_beamAlpha;
uniform vec3 u_accentColor;
uniform vec4 u_actWeights0;
uniform vec4 u_physics;
varying vec2 v_uv;

const float PI = 3.14159265;

void main() {
  float horizonY = clamp(u_orbUv.y - 0.13 * u_orbScale, 0.22, 0.65);
  float dy = horizonY - v_uv.y;
  if (dy <= 0.002) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float persp = 0.34 / max(0.018, dy);
  vec2 fpRaw = vec2((v_uv.x - u_orbUv.x) * u_aspect * persp * 1.35, persp * 1.35 - 2.35);
  float rotA = u_yaw * 0.26 + u_time * 0.035;
  float ca = cos(rotA), sa = sin(rotA);
  vec2 fp = vec2(fpRaw.x * ca + fpRaw.y * sa, fpRaw.y * ca - fpRaw.x * sa);

  float r = length(fp);
  float ang = atan(fp.y, fp.x);
  float aa = clamp(0.016 + persp * 0.014, 0.016, 0.105);

  float fog = exp(-r * r * 0.068) * smoothstep(0.002, 0.14, dy);
  float visScale = (1.0 - clamp(u_beamAlpha * 0.45, 0.0, 0.50)) * (1.0 - u_actWeights0.y * 0.42);
  if (fog * visScale < 0.004) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Layer 1: Warm Solar Orb Reflection Pool on Tactical Floor modulated by Horizon Wind Amp
  float causticRipple = 0.88 + 0.12 * sin(r * 6.5 - u_time * (1.8 + u_physics.z * 3.5));
  float orbPool = exp(-r * r * 0.52) * (0.18 + u_physics.z * 0.22) * causticRipple;

  // Layer 2: Soft-Edged Optical Concentric Telemetry Rings
  float rings = 0.0;
  rings += exp(-pow((r - 1.05) / (aa * 1.15), 2.0)) * 0.45;
  rings += exp(-pow((r - 1.58) / (aa * 1.15), 2.0)) * 0.38;
  rings += exp(-pow((r - 2.22) / (aa * 1.25), 2.0)) * 0.44;
  rings += exp(-pow((r - 2.95) / (aa * 1.35), 2.0)) * 0.34;
  rings += exp(-pow((r - 3.72) / (aa * 1.45), 2.0)) * 0.25;

  // Layer 3: Perspective Micro-Dot Polar Matrix (no jagged lines)
  float dotRadial = abs(fract(r * 2.2 + 0.5) - 0.5) / 2.2;
  float arcStep = PI / 12.0;
  float dotAng = abs(fract(ang / arcStep + 0.5) - 0.5) * arcStep * max(0.35, r);
  float polarDots = smoothstep(aa * 1.45, aa * 0.20, length(vec2(dotRadial, dotAng))) * 0.46;

  // Layer 4: Sweeping Volumetric Radar Light Wedge
  float sweepAng = u_time * (0.55 + u_physics.y * 0.85);
  float angDelta = abs(atan(sin(ang - sweepAng), cos(ang - sweepAng)));
  float radarWedge = exp(-angDelta * angDelta * 7.5) * 0.48;
  float radarEdge = exp(-angDelta * angDelta * 55.0) * 0.42;

  // Layer 5: Act 3 Expanding Wave Pulse Rings
  float w3 = u_actWeights0.w;
  float pulseRings = 0.0;
  if (w3 > 0.01) {
    float p0 = 0.85 + fract(u_time * 0.28) * 3.1;
    float p1 = 0.85 + fract(u_time * 0.28 + 0.33) * 3.1;
    pulseRings += exp(-pow((r - p0) / (aa * 1.9), 2.0)) * sin(fract(u_time * 0.28) * PI);
    pulseRings += exp(-pow((r - p1) / (aa * 1.9), 2.0)) * sin(fract(u_time * 0.28 + 0.33) * PI);
    pulseRings *= w3 * 0.85;
  }

  vec3 warmGold = mix(vec3(1.0, 0.72, 0.28), vec3(0.09, 0.54, 0.94), u_actWeights0.x);
  vec3 softCyan = vec3(0.28, 0.88, 1.0);
  vec3 col = mix(warmGold, u_accentColor, 0.22) * (orbPool + rings * 0.85);
  col += mix(softCyan, warmGold, 0.45) * (polarDots * 0.85);
  col += mix(softCyan, vec3(1.0, 0.94, 0.78), 0.35) * (radarWedge * (0.28 + rings + polarDots) + radarEdge * 0.55);
  col += softCyan * pulseRings;
  col *= fog * visScale * (1.0 - 0.42 * u_actWeights0.x);

  float lum = max(max(col.r, col.g), col.b);
  gl_FragColor = vec4(col, clamp(lum * 1.35, 0.0, 0.92));
}`;

// Solid Translucent Glowing Hologram Monolith Shader (Act 1 3D Bars & Act 2 Cylinder Staves)
const HOLO_MESH_VS = `
precision mediump float;
attribute vec3 a_pos3;
attribute vec2 a_uv;
attribute vec2 a_meta;
uniform vec2 u_size;
uniform float u_time;
uniform float u_yaw;
uniform float u_pitch;
uniform vec2 u_orbOffset;
uniform float u_orbScale;
uniform vec4 u_actWeights0;
uniform vec4 u_metrics0;
uniform vec4 u_metrics1;
uniform float u_layerChannels;
varying vec2 v_uv;
varying vec3 v_col;
varying float v_alpha;

varying float v_kind;

const float PI = 3.14159265;

vec3 rotYP(vec3 p, float ay, float ax) {
  float cy = cos(ay), sy = sin(ay);
  vec3 y = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  float cx = cos(ax), sx = sin(ax);
  return vec3(y.x, y.y * cx - y.z * sx, y.y * sx + y.z * cx);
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

void main() {
  float kind = a_meta.x;
  float idxF = a_meta.y;
  float t = u_time;
  float w1 = u_actWeights0.y;
  float w2 = u_actWeights0.z;
  float isPortrait = u_size.y > u_size.x ? 1.0 : 0.0;
  float baseRadius = isPortrait > 0.5
    ? min(u_size.x * 0.34, u_size.y * 0.205)
    : min(u_size.x * 0.275, u_size.y * 0.30);
  float radius = baseRadius * max(0.32, u_orbScale);
  vec2 centerPx = vec2(u_orbOffset.x * (u_size.x * 0.5), -u_orbOffset.y * (u_size.y * 0.5));

  vec3 p = a_pos3;
  vec3 col = vec3(1.0, 0.78, 0.34);
  float alpha = 0.0;
  vec2 sc = vec2(0.0);

  if (kind < 1.5) {
    // Act 1 360-deg Orbiting Cylindrical Light Pillar Colosseum around Parted Hero Orb
    int barIdx = int(min(7.0, max(0.0, floor(idxF + 0.1))));
    float barMetric = getMetric(barIdx);
    float barAnim = barMetric * (0.88 + 0.12 * sin(t * 2.2 + float(barIdx) * 0.85));
    float barH = 0.42 + barAnim * (isPortrait > 0.5 ? 1.05 : 1.18);
    float colR = isPortrait > 0.5 ? 1.44 : 1.72;
    float colAng = (float(barIdx) / 8.0) * PI * 2.0 + t * 0.22 + 0.32;
    vec3 center3 = rotYP(
      vec3(cos(colAng) * colR, 0.62 - a_pos3.y * barH, sin(colAng) * colR),
      u_yaw * 0.72,
      u_pitch * 0.45 + 0.30
    );
    float lens = 3.05 / (3.05 - clamp(center3.z, -2.0, 2.0) * 0.42);
    vec2 scCenter = centerPx + center3.xy * radius * lens;
    float halfW = (isPortrait > 0.5 ? 0.115 : 0.142) * radius * lens;
    sc = scCenter + vec2(a_pos3.x * halfW, 0.0);
    vec3 heatLow = vec3(0.30, 0.90, 0.72);
    vec3 heatMid = vec3(1.0, 0.78, 0.34);
    vec3 heatHigh = vec3(1.0, 0.38, 0.22);
    vec3 baseHeat = barMetric < 0.45
      ? mix(heatLow, heatMid, smoothstep(0.18, 0.45, barMetric))
      : mix(heatMid, heatHigh, smoothstep(0.60, 0.95, barMetric));
    col = mix(baseHeat, vec3(1.0, 0.95, 0.80), a_uv.y * 0.52);
    float depthFade = mix(0.42, 1.0, smoothstep(-1.6, 1.4, center3.z));
    alpha = w1 * 0.74 * depthFade;
  } else {
    // Act 2 Screen-Aligned M-Channel 360-degree Optical Light Needle Billboard
    int colIdx = int(min(35.0, max(0.0, floor(idxF + 0.1))));
    float ang = (float(colIdx) / 36.0) * PI * 2.0 + t * 0.26;
    float harmonic = 0.78 + 0.22 * cos(ang * max(3.0, u_layerChannels) - t * 0.9);
    float staveH = 0.38 + getMetric(int(mod(float(colIdx), 8.0))) * harmonic * (0.58 + 0.24 * sin(t * 2.3 + float(colIdx) * 0.55));
    float cylR = isPortrait > 0.5 ? 1.48 : 1.88;
    vec3 center3 = rotYP(vec3(cos(ang) * cylR, a_pos3.y * staveH, sin(ang) * cylR), u_yaw + t * 0.26, u_pitch * 0.4 + 0.14);
    float lens = 3.05 / (3.05 - clamp(center3.z, -2.0, 2.0) * 0.38);
    vec2 scCenter = centerPx + center3.xy * radius * lens;
    float needleW = (isPortrait > 0.5 ? 0.068 : 0.088) * radius * lens;
    sc = scCenter + vec2(a_pos3.x * needleW, 0.0);
    float scanAng = atan(center3.z, center3.x);
    float scanGlow = exp(-pow(atan(sin(scanAng - t * 1.45), cos(scanAng - t * 1.45)), 2.0) * 9.0);
    col = mix(vec3(1.0, 0.74, 0.28), vec3(0.30, 0.92, 1.0), scanGlow * 0.86);
    alpha = w2 * (0.36 + scanGlow * 0.46);
  }

  gl_Position = vec4(sc.x / (u_size.x * 0.5), -sc.y / (u_size.y * 0.5), 0.0, 1.0);
  v_uv = a_uv;
  v_col = col;
  v_alpha = alpha;
  v_kind = kind;
}`;

const HOLO_MESH_FS = `
precision mediump float;
uniform float u_time;
varying vec2 v_uv;
varying vec3 v_col;
varying float v_alpha;

varying float v_kind;

void main() {
  if (v_alpha <= 0.004) discard;
  float nx = (v_uv.x - 0.5) * 2.0;

  if (v_kind < 1.5) {
    // Act 1 SDF Feathered Cylindrical Frosted-Glass Light Pillar + Optical Segments
    float outerHalo = exp(-nx * nx * 4.4) * 0.30;
    float bodyMask = smoothstep(0.56, 0.40, abs(nx)) * smoothstep(1.0, 0.92, v_uv.y) * smoothstep(0.0, 0.06, v_uv.y);
    float cylShade = 0.42 + 0.58 * sqrt(max(0.0, 1.0 - pow(min(1.0, abs(nx) / 0.50), 2.0)));
    float segPhase = fract(v_uv.y * 16.0);
    float segMask = 0.38 + 0.62 * smoothstep(0.08, 0.22, segPhase) * smoothstep(0.95, 0.78, segPhase);
    float energyFlow = 0.86 + 0.14 * sin(v_uv.y * 10.0 - u_time * 3.2);
    float peakRing = exp(-pow((v_uv.y - 0.92) / 0.032, 2.0)) * smoothstep(0.62, 0.35, abs(nx));
    float basePool = exp(-pow(v_uv.y / 0.14, 2.0)) * exp(-nx * nx * 2.2) * 0.55;
    float coreLine = exp(-nx * nx * 22.0) * 0.28 * bodyMask;

    vec3 c = mix(v_col, vec3(0.36, 0.95, 1.0), peakRing * 0.72 + coreLine * 0.45);
    c = mix(c, vec3(1.0, 0.96, 0.84), peakRing * 0.48);
    float a = v_alpha * ((bodyMask * cylShade * segMask * energyFlow) + outerHalo + peakRing * 0.82 + basePool + coreLine);
    gl_FragColor = vec4(c * (0.95 + peakRing * 0.65), clamp(a, 0.0, 0.94));
  } else {
    // Act 2 Silky SDF Plasma Light Needle + Symmetrical Crown Tips (No Flat Chopped Ends)
    float core = exp(-nx * nx * 16.0);
    float halo = exp(-nx * nx * 3.4) * 0.26;
    float vFade = smoothstep(0.0, 0.15, v_uv.y) * smoothstep(1.0, 0.85, v_uv.y);
    float tick = 0.68 + 0.32 * smoothstep(0.14, 0.36, fract(v_uv.y * 14.0));
    float tipNode = exp(-pow((abs(v_uv.y - 0.5) - 0.39) / 0.042, 2.0)) * exp(-nx * nx * 8.0);
    vec3 c = mix(v_col, vec3(1.0, 0.95, 0.82), tipNode * 0.62 + core * 0.25);
    float a = v_alpha * vFade * ((core * tick + halo) * 0.95 + tipNode * 0.90);
    gl_FragColor = vec4(c * (0.92 + tipNode * 0.55), clamp(a, 0.0, 0.92));
  }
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
precision highp float;
uniform sampler2D u_scene;
uniform sampler2D u_bloomTex;
uniform vec2 u_orbUv;
uniform float u_aspect;
uniform float u_orbScale;
uniform vec3 u_accentColor;
uniform float u_bloomGain;
// radius in viewport heights, shell weight, yaw, pitch
uniform vec4 u_shell;
uniform float u_time;
varying vec2 v_uv;
${ORB_FLOW}
${ORB_BODY}

void main() {
  vec4 sc = texture2D(u_scene, v_uv);
  vec4 bl = texture2D(u_bloomTex, v_uv);

  vec2 d = v_uv - u_orbUv;
  d.x *= u_aspect;
  vec2 q = d / max(0.001, u_shell.x);
  float r = length(q);
  float w = u_shell.y;
  vec3 combined = sc.rgb + bl.rgb * u_bloomGain;
  vec3 glow = mix(vec3(1.,.43,.095), u_accentColor, .24) * exp(-r*r*1.5) * .22;
  combined += (1.-w) * glow;
  combined /= 1. + combined * .38;
  if (w > .001 && r < 1.48) {
    float surface = 1.-smoothstep(.99,1.012,r);
    vec3 light = psiBody(q,u_time)*surface + aurora(q)*vec3(.25,.19,.12);
    combined = mix(combined, light + combined * (1. - .81 * surface), w);
  }
  float peak = max(max(combined.r, combined.g), combined.b);
  float alpha = clamp(max(sc.a * 0.90, peak * 2.2 + w * (1.0 - smoothstep(.995, 1.012, r))), 0.0, 1.0);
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

// Orthographic fallback for devices without a WebGL context. All paths are
// generated once per camera position, motion only changes the light along them.
function RibbonField({ yaw, pitch, act, values }: {
  yaw: number; pitch: number; act: number; values: readonly number[];
}) {
  const paths = useMemo(() => act===0 ? orbContours().map(band=>{
    const angle=yaw*.48,c=Math.cos(angle),s=Math.sin(angle);
    return 'M'+band.map(([x,y,z])=>{
      const u=x*Math.cos(.24*Math.sin(yaw))+z*Math.sin(.24*Math.sin(yaw));
      const v=y*Math.cos(.22*Math.sin(pitch))-z*Math.sin(.22*Math.sin(pitch));
      return ((u*c-v*s)*290).toFixed(1)+','+((u*s+v*c)*290).toFixed(1);
    }).join('L')+'Z';
  }) : Array.from({ length: 82 }, (_, i) => {
    const lat = (i / 81 - .5) * Math.PI;
    const points = Array.from({ length: 129 }, (_, j) => {
      const a = j * Math.PI / 64;
      const b = lat + Math.cos(lat) * (.34 * Math.sin(3*a + 2*lat) +
        .16 * Math.cos(4*a + lat) + .065 * Math.cos(7*a - 5*lat));
      const x = Math.cos(a + yaw) * Math.cos(b);
      const z = Math.sin(a + yaw) * Math.cos(b);
      const tilt = pitch + .6 * Math.cos(x * 2);
      const y = Math.sin(b) * Math.cos(tilt) - z * Math.sin(tilt);
      const v = j / 128;
      const load = values[i % Math.max(1, values.length)] ?? 0;
      const radius = act === 2 ? 168 + (i % 10) * 8 + load * 51 : 290;
      const arc = a * .75 + Math.PI * .75;
      if (act === 1) return [(i%8 - 3.5)*68 + 20*Math.cos(a), 142-300*load*v + 8*Math.sin(a)];
      if (act === 2) return [radius*Math.cos(a),radius*Math.sin(a)*.62 + 68*Math.sin(3*a + lat)];
      if (act === 3) return [(v-.5)*692, lat*65 + Math.sin(a+lat+yaw)*76 + 28*Math.sin(a*2-pitch)];
      if (act === 4) return [(220+44*Math.cos(lat*4))*Math.cos(arc), (220+44*Math.sin(lat*4))*Math.sin(arc)];
      return [(x*.89-y*.456)*radius,(y*.89+x*.456)*radius];
    });
    return 'M' + points.map(([x,y]) => Math.round(x) + ',' + Math.round(y)).join('L');
  }), [yaw, pitch, act, values]);
  return <g fill="none" stroke="url(#orb-ribbon)">
    {paths.map((d,i) => <path key={i} d={d} strokeWidth={i%11 ? 1.5 : 3.2}
      opacity={act === 0 ? .67 : i%11 ? .34 : .97} pathLength={100} className={i%5 === 0 ? 'orb-tracer' : undefined}
      style={{animationDelay: -i*.27 + 's'}} />)}
  </g>;
}

const AetherSvgFallback: React.FC<{
  choreographyState: AetherChoreographyState;
  zoom: number;
  yaw: number;
  pitch: number;
  workSignal: number;
  activeAct: number;
  liveMetrics: readonly number[];
  satellites: readonly AetherSatelliteNode[];
}> = ({ choreographyState, zoom, yaw, pitch, activeAct, workSignal, liveMetrics, satellites }) => {
  const crown = choreographyState !== 'sovereign';
  const act = crown ? 0 : activeAct;
  return (
    <svg className="nexus-core-canvas nexus-aether-svg-fallback" data-renderer="svg-fallback"
      viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id="orb-ribbon" gradientUnits="userSpaceOnUse" x1="-142" y1="-248" x2="171" y2="245">
          <stop stopColor="#66fff2"/><stop offset=".5" stopColor={act?"#70cfff":"#ffce82"}/>
          <stop offset="1" stopColor={!act||act===4 ? '#6bffdb' : '#9480ff'}/>
        </linearGradient>
        <radialGradient id="orb-shell">
          <stop stopColor="#ffd38b"/><stop offset=".18" stopColor="#473d2c"/><stop offset=".68" stopColor="#062c30"/>
          <stop offset=".94" stopColor="#005276"/><stop offset=".995" stopColor="#4cedff"/>
        </radialGradient>
        <radialGradient id="orb-heat">
          <stop stopColor="#fff"/><stop offset=".09" stopColor="#ffd580"/>
          <stop offset=".32" stopColor="#ff9137" stopOpacity=".95"/>
          <stop offset="1" stopColor="#ff490a" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <g transform={`translate(500 ${crown ? 215 : 447}) scale(${crown ? .45 : zoom})`}>
        {!act && <circle r="290" fill="url(#orb-shell)" className="orb-rim" />}
        <RibbonField yaw={yaw} pitch={pitch} act={act} values={liveMetrics} />
        {!act && <>
          <circle r="10" fill="#fff1be"/>
          {[-32,38].map((angle, i) => <g key={angle} transform={`rotate(${angle + pitch * 38})`}>
            <ellipse rx="362" ry="132" fill="none" stroke="#97e5ff" strokeOpacity=".38" />
            {satellites.map((s, k) => k%2 === i && <circle key={s.id}
              cx={362*Math.cos(k*2.4+yaw)} cy={132*Math.sin(k*2.4+yaw)}
              r={s.selected ? 10 : 6} fill={s.status==='alert' ? '#ff8969' : s.status==='caution' ? '#ffda80' : '#9af9ff'} />)}
          </g>)}
          {workSignal > 0 && <g transform="translate(185 -110)">
            <circle r="154" opacity={workSignal} fill="url(#orb-heat)" />
            <circle r="24" stroke="#ffe9bd" strokeWidth="2" fill="none" className="orb-ping" />
          </g>}
        </>}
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
  zoom = 1.0,
  activeAct = 0,
  workSignal = 0,
  liveMetrics = DEFAULT_METRICS,
  pointerNdc,
  physics = DEFAULT_PHYSICS,
  pickRef,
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
    zoom,
    activeAct,
    workSignal,
    liveMetrics,
    pointerNdc: pointerNdc ?? { x: 0, y: 0, active: false },
    physics,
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
    zoom,
    activeAct,
    workSignal,
    liveMetrics,
    pointerNdc: pointerNdc ?? { x: 0, y: 0, active: false },
    physics,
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
    curPhysics: [physics.entropy, physics.spinSpeed, physics.horizonAmp, physics.vortexSpread] as [
      number,
      number,
      number,
      number,
    ],
    pointerStrength: 0,
    repaint: () => {},
    syncMotion: () => {},
  });

  useEffect(() => {
    if (vortexNonce > 0 && !stateRef.current.paused && !stateRef.current.reduced) {
      animRef.current.vortexStarted = performance.now();
    }
    animRef.current.repaint();
  }, [vortexNonce]);

  useEffect(() => {
    if (absorbNonce > 0 && !stateRef.current.paused && !stateRef.current.reduced) {
      animRef.current.absorbStarted = performance.now();
    }
    animRef.current.repaint();
  }, [absorbNonce]);

  useEffect(() => {
    animRef.current.shockRgb = SHOCK_RGB[shockwaveTone];
    if (shockwaveNonce > 0 && !stateRef.current.paused && !stateRef.current.reduced) {
      animRef.current.shockStarted = performance.now();
    }
    animRef.current.repaint();
  }, [shockwaveNonce, shockwaveTone]);

  useEffect(() => {
    animRef.current.syncMotion();
  }, [paused, reduced]);

  useEffect(() => {
    animRef.current.repaint();
  }, [choreographyState, accentTone, voiceEnergy, satellites, yaw, pitch, zoom, isMobile, activeAct, workSignal, liveMetrics, physics, paused, reduced]);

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
    let floorProgram: WebGLProgram | null = null;
    let holoMeshProgram: WebGLProgram | null = null;
    let blurProgram: WebGLProgram | null = null;
    let compProgram: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let holoBuffer: WebGLBuffer | null = null;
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
        if (holoBuffer) gl.deleteBuffer(holoBuffer);
        if (quadBuffer) gl.deleteBuffer(quadBuffer);
        if (program) gl.deleteProgram(program);
        if (floorProgram) gl.deleteProgram(floorProgram);
        if (holoMeshProgram) gl.deleteProgram(holoMeshProgram);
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
      floorProgram = linkProgram(gl, POST_VS, FLOOR_FS);
      holoMeshProgram = linkProgram(gl, HOLO_MESH_VS, HOLO_MESH_FS);
      blurProgram = linkProgram(gl, POST_VS, BLUR_FS);
      compProgram = linkProgram(gl, POST_VS, (isMobile ? '#define LITE\n' : '') + COMPOSITE_FS);

      const isMob = lodProfile !== 'aether-desktop-ultra';
      const isLow = lodProfile === 'aether-mobile-lite';
      canvas.dataset.lod = lodProfile;

      const shellCount = isLow ? 2000 : isMob ? 4800 : 15000;
      const innerCount = isLow ? 600 : isMob ? 1600 : 4500;
      const gyroSegs = isLow ? 340 : isMob ? 600 : 1200;
      const geoSegs = isLow ? 96 : isMob ? 140 : 220;
      const bgStarCount = isLow ? 80 : isMob ? 120 : 300;

      // Particle vertex buffer: stride 24 bytes (x, y, z, seed, kind, aux)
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

      // Layer 3: Starlight Gyroscopic Orbital Filament Streams + Up to 12 Satellite Planets (4 per ring x 3 tilted rings)
      const gyroRadii = [1.19, 1.34, 1.49];
      for (let gIdx = 0; gIdx < gyroRadii.length; gIdx++) {
        const orbR = gyroRadii[gIdx];
        for (let s = 0; s < gyroSegs; s++) {
          const ang = (s / gyroSegs) * Math.PI * 2;
          pushVert(Math.cos(ang) * orbR, Math.sin(ang) * orbR, 0, s / gyroSegs, 4 + gIdx, 0);
        }
        for (let slot = 0; slot < 4; slot++) {
          const satIdx = slot * 3 + gIdx;
          const satSeed = 0.08 + slot * 0.25 + gIdx * 0.11;
          for (let tIdx = 0; tIdx < 6; tIdx++) {
            pushVert(orbR, 0, 0, satSeed, 4 + gIdx, 1 + satIdx + tIdx * 0.12);
          }
        }
      }

      // Layer 3b: Luminous Geodesic Surface Lattice Streams
      for (const lat of [0, 0.56, -0.56]) {
        const r = Math.cos(lat) * 1.025;
        const y = Math.sin(lat) * 1.025;
        for (let s = 0; s < geoSegs; s++) {
          const ang = (s / geoSegs) * Math.PI * 2;
          pushVert(Math.cos(ang) * r, y, Math.sin(ang) * r, lat === 0 ? 0.8 : 0.3, 7, 0);
        }
      }

      // Layer 2b: 6 Curved 3D Great-Circle Energy Arc Particle Streams + Data Photons
      const arcAnchors: [number, number, number][] = [
        [-0.74, -0.42, 0.52],
        [0.68, -0.48, 0.55],
        [0.92, 0.08, 0.38],
        [0.52, 0.58, 0.62],
        [-0.64, 0.52, 0.56],
        [-0.12, -0.82, 0.56],
      ];
      const arcSegs = isLow ? 26 : 44;
      for (let aIdx = 0; aIdx < arcAnchors.length; aIdx++) {
        const va = arcAnchors[aIdx];
        const vb = arcAnchors[(aIdx + 2) % arcAnchors.length];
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

      // Layer 4: Portal Photon Projection Stream & Core Absorption Flow
      const photonCount = isLow ? 34 : 64;
      for (let pIdx = 0; pIdx < photonCount; pIdx++) {
        const prog = ((pIdx * 53) % 100) / 100;
        const lane = ((((pIdx * 37) % 100) / 100) - 0.5) * 1.75;
        pushVert(prog, lane, 0, prog, 11.2, 0);
      }

      // Act 0 Target Reticle Nodes
      const lockTargets: { target: [number, number, number]; seed: number }[] = [
        { target: [1.72, 0.72, 0.26], seed: 0.2 },
        { target: [-1.72, -0.58, 0.34], seed: 0.45 },
        { target: [1.62, -0.82, 0.24], seed: 0.85 },
      ];
      for (const ls of lockTargets) {
        pushVert(ls.target[0], ls.target[1], ls.target[2], ls.seed, 12.7, 0);
      }

      // Layer 1b: Distant Starfield
      for (let bIdx = 0; bIdx < bgStarCount; bIdx++) {
        const sx = (((bIdx * 97 + 19) % 1009) / 1009 - 0.5) * 3.4;
        const sy = (((bIdx * 193 + 53) % 1013) / 1013 - 0.5) * 3.4;
        const sz = (((bIdx * 311 + 89) % 997) / 997 - 0.5) * 2.0;
        const seed = ((bIdx * 61) % 997) / 997;
        pushVert(sx, sy, sz, seed, 15.2, 0);
      }

      // Solid Translucent Hologram Triangle Meshes for Act 1 (3D Bars) & Act 2 (Cylinder Staves)
      // Stride 28 bytes (7 floats: x, y, z, u, v, kind, aux)
      const holoRaw: number[] = [];
      const pushHoloQuad = (
        v0: [number, number, number, number, number],
        v1: [number, number, number, number, number],
        v2: [number, number, number, number, number],
        v3: [number, number, number, number, number],
        kind: number,
        aux: number,
      ) => {
        for (const vt of [v0, v1, v2, v0, v2, v3]) {
          holoRaw.push(vt[0], vt[1], vt[2], vt[3], vt[4], kind, aux);
        }
      };

      // Act 1: 8 Screen-Aligned Cylindrical Light Pillar Quads (48 verts total)
      for (let b = 0; b < 8; b++) {
        pushHoloQuad([-1, 0, 0, 0, 0], [1, 0, 0, 1, 0], [1, 1, 0, 1, 1], [-1, 1, 0, 0, 1], 1, b);
      }
      // Act 2: 36 360-degree Optical Light Needle Quads (216 verts total)
      for (let colIdx = 0; colIdx < 36; colIdx++) {
        pushHoloQuad([-1, -1, 0, 0, 0], [1, -1, 0, 1, 0], [1, 1, 0, 1, 1], [-1, 1, 0, 0, 1], 2, colIdx);
      }

      const contours = appendOrbLines(raw, 6, isLow);
      const data = new Float32Array(raw);
      buffer = gl.createBuffer();
      if (!buffer) throw new Error('WebGL buffer error');
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

      const holoData = new Float32Array(holoRaw);
      holoBuffer = gl.createBuffer();
      if (!holoBuffer) throw new Error('WebGL holo buffer error');
      gl.bindBuffer(gl.ARRAY_BUFFER, holoBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, holoData, gl.STATIC_DRAW);

      quadBuffer = gl.createBuffer();
      if (!quadBuffer) throw new Error('WebGL quad buffer error');
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      const locData = gl.getAttribLocation(program, 'a_data');
      const locKind = gl.getAttribLocation(program, 'a_kind');
      const locAux = gl.getAttribLocation(program, 'a_aux');
      if (locData < 0 || locKind < 0 || locAux < 0) throw new Error('WebGL attrib missing');

      const hPosLoc = gl.getAttribLocation(holoMeshProgram, 'a_pos3');
      const hUvLoc = gl.getAttribLocation(holoMeshProgram, 'a_uv');
      const hMetaLoc = gl.getAttribLocation(holoMeshProgram, 'a_meta');
      const hSizeLoc = gl.getUniformLocation(holoMeshProgram, 'u_size');
      const hTimeLoc = gl.getUniformLocation(holoMeshProgram, 'u_time');
      const hYawLoc = gl.getUniformLocation(holoMeshProgram, 'u_yaw');
      const hPitchLoc = gl.getUniformLocation(holoMeshProgram, 'u_pitch');
      const hOrbOffLoc = gl.getUniformLocation(holoMeshProgram, 'u_orbOffset');
      const hOrbScaleLoc = gl.getUniformLocation(holoMeshProgram, 'u_orbScale');
      const hActW0Loc = gl.getUniformLocation(holoMeshProgram, 'u_actWeights0');
      const hMet0Loc = gl.getUniformLocation(holoMeshProgram, 'u_metrics0');
      const hMet1Loc = gl.getUniformLocation(holoMeshProgram, 'u_metrics1');
      const hLayerLoc = gl.getUniformLocation(holoMeshProgram, 'u_layerChannels');

      const floorPosLoc = gl.getAttribLocation(floorProgram, 'a_pos');
      const fTimeLoc = gl.getUniformLocation(floorProgram, 'u_time');
      const fAspectLoc = gl.getUniformLocation(floorProgram, 'u_aspect');
      const fYawLoc = gl.getUniformLocation(floorProgram, 'u_yaw');
      const fOrbUvLoc = gl.getUniformLocation(floorProgram, 'u_orbUv');
      const fOrbScaleLoc = gl.getUniformLocation(floorProgram, 'u_orbScale');
      const fBeamLoc = gl.getUniformLocation(floorProgram, 'u_beamAlpha');
      const fAccentLoc = gl.getUniformLocation(floorProgram, 'u_accentColor');
      const fActW0Loc = gl.getUniformLocation(floorProgram, 'u_actWeights0');
      const fPhysicsLoc = gl.getUniformLocation(floorProgram, 'u_physics');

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
      const compShellLoc = gl.getUniformLocation(compProgram, 'u_shell');
      const flowLoc = gl.getUniformLocation(compProgram, 'u_flow');
      const compTimeLoc = gl.getUniformLocation(compProgram, 'u_time');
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
      const uIntensity = gl.getUniformLocation(program, 'u_intensity');
      const uSats = gl.getUniformLocation(program, 'u_sats');
      const uActWeights0 = gl.getUniformLocation(program, 'u_actWeights0');
      const uActWeight4 = gl.getUniformLocation(program, 'u_actWeight4');
      const uMetrics0 = gl.getUniformLocation(program, 'u_metrics0');
      const uMetrics1 = gl.getUniformLocation(program, 'u_metrics1');
      const uPointer = gl.getUniformLocation(program, 'u_pointer');
      const uPhysics = gl.getUniformLocation(program, 'u_physics');
      const uLayerChannels = gl.getUniformLocation(program, 'u_layerChannels');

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

      const getDpr = () => Math.min(window.devicePixelRatio || 1, isLow ? 1.25 : isMob ? 1.8 : 2,
        Math.sqrt(2400000 / Math.max(1, canvas.clientWidth * canvas.clientHeight)));

      const satFlat = new Float32Array(48);
      const packSatsFlat = () => {
        const list = stateRef.current.satellites;
        for (let idx = 0; idx < 12; idx++) {
          const sat = list[idx];
          const base = idx * 4;
          if (!sat) {
            satFlat[base] = 0;
            satFlat[base + 1] = 0;
            satFlat[base + 2] = 0;
            satFlat[base + 3] = 0;
          } else {
            const statusNum = sat.status === 'alert' ? 2 : sat.status === 'caution' ? 1 : 0;
            satFlat[base] = 1;
            satFlat[base + 1] = statusNum;
            satFlat[base + 2] = sat.selected ? 1 : 0;
            satFlat[base + 3] = 0;
          }
        }
      };

      const disableAllAttribs = () => {
        if (!gl) return;
        for (const loc of [locData, locKind, locAux, hPosLoc, hUvLoc, hMetaLoc, floorPosLoc, blurPosLoc, compPosLoc]) {
          if (loc >= 0) gl.disableVertexAttribArray(loc);
        }
      };

      const bindQuadAttrib = (posLoc: number) => {
        if (!gl || !quadBuffer) return;
        disableAllAttribs();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      };

      const bindSceneAttribs = () => {
        if (!gl || !buffer) return;
        disableAllAttribs();
        const STRIDE = 24;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(locData);
        gl.vertexAttribPointer(locData, 4, gl.FLOAT, false, STRIDE, 0);
        gl.enableVertexAttribArray(locKind);
        gl.vertexAttribPointer(locKind, 1, gl.FLOAT, false, STRIDE, 16);
        gl.enableVertexAttribArray(locAux);
        gl.vertexAttribPointer(locAux, 1, gl.FLOAT, false, STRIDE, 20);
      };

      const bindHoloAttribs = () => {
        if (!gl || !holoBuffer) return;
        disableAllAttribs();
        const STRIDE = 28;
        gl.bindBuffer(gl.ARRAY_BUFFER, holoBuffer);
        if (hPosLoc >= 0) {
          gl.enableVertexAttribArray(hPosLoc);
          gl.vertexAttribPointer(hPosLoc, 3, gl.FLOAT, false, STRIDE, 0);
        }
        if (hUvLoc >= 0) {
          gl.enableVertexAttribArray(hUvLoc);
          gl.vertexAttribPointer(hUvLoc, 2, gl.FLOAT, false, STRIDE, 12);
        }
        if (hMetaLoc >= 0) {
          gl.enableVertexAttribArray(hMetaLoc);
          gl.vertexAttribPointer(hMetaLoc, 2, gl.FLOAT, false, STRIDE, 20);
        }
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

        const targetPhys = st.physics;
        const tp: [number, number, number, number] = [
          targetPhys.entropy,
          targetPhys.spinSpeed,
          targetPhys.horizonAmp,
          targetPhys.vortexSpread,
        ];
        for (let k = 0; k < 4; k++) {
          a.curPhysics[k] = isStatic ? tp[k] : a.curPhysics[k] + (tp[k] - a.curPhysics[k]) * 0.09;
        }
        const [pEntropy, pSpin, pHoriz, pSpread] = a.curPhysics;
        const pChannels = targetPhys.layerChannels || 5;

        const ptrTarget = !isStatic && st.pointerNdc.active ? 1 : 0;
        a.pointerStrength = isStatic ? 0 : a.pointerStrength + (ptrTarget - a.pointerStrength) * 0.14;

        const isCrown = st.choreographyState !== 'sovereign';
        const sovOffY =
          (st.isMobile ? 0.14 : 0.04) * w0 +
          (st.isMobile ? 0.14 : 0.05) * w1 +
          (st.isMobile ? 0.14 : 0.04) * w2 +
          (st.isMobile ? 0.28 : 0.20) * w3 +
          (st.isMobile ? 0.14 : 0.04) * w4;
        const sovScale =
          1.0 * w0 +
          (st.isMobile ? 0.84 : 0.88) * w1 +
          0.90 * w2 +
          0.76 * w3 +
          0.92 * w4;

        const targetOffsetX = 0;
        // Reserve room above the scene picker for the compact priority card.
        const viewportWidth = canvas.width / ratio;
        const viewportHeight = canvas.height / ratio;
        const compact = viewportWidth <= 1040 || viewportHeight <= 630;
        const targetOffsetY = isCrown ? (st.isMobile ? 0.64 : 0.54)
          : sovOffY + (st.isMobile ? 0.01 : compact ? 0.14 : 0.005);
        const fit = st.isMobile
          ? Math.min(1, Math.max(0.55, (viewportHeight - 340) /
            (2.5 * Math.min(viewportWidth * 0.34, viewportHeight * 0.205))))
          : compact ? Math.min(0.82, Math.max(0.48, (viewportHeight - 410) / (viewportHeight * 0.64))) : 0.89;
        const targetScale = isCrown ? (st.isMobile ? 0.39 : 0.46) : sovScale * st.zoom * fit;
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

        const acc = ACCENT_RGB[st.accentTone];
        const m = st.liveMetrics;
        const aspect = canvas.width / Math.max(1, canvas.height);
        const orbUvX = 0.5 + a.curOffsetX * 0.5;
        const orbUvY = 0.5 + a.curOffsetY * 0.5;

        gl.bindFramebuffer(gl.FRAMEBUFFER, useFboBloom ? sceneFbo : null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

        // Pass 0: Analytical Per-Pixel Holographic Floor Deck (Zero 1px line noise)
        if (floorProgram && floorPosLoc >= 0) {
          gl.useProgram(floorProgram);
          bindQuadAttrib(floorPosLoc);
          gl.uniform1f(fTimeLoc, phase);
          gl.uniform1f(fAspectLoc, aspect);
          gl.uniform1f(fYawLoc, a.curYaw);
          gl.uniform2f(fOrbUvLoc, orbUvX, orbUvY);
          gl.uniform1f(fOrbScaleLoc, a.curScale);
          gl.uniform1f(fBeamLoc, a.curBeam);
          gl.uniform3f(fAccentLoc, acc[0], acc[1], acc[2]);
          gl.uniform4f(fActW0Loc, w0, w1, w2, w3);
          if (fPhysicsLoc) gl.uniform4f(fPhysicsLoc, pEntropy, pSpin, pHoriz, pSpread);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // Pass 0.5: Solid Translucent Glowing Hologram Bars & Cylinder Ribbons (Acts 1 & 2)
        if (holoMeshProgram && (w1 > 0.01 || w2 > 0.01)) {
          gl.useProgram(holoMeshProgram);
          bindHoloAttribs();
          gl.uniform2f(hSizeLoc, canvas.width, canvas.height);
          gl.uniform1f(hTimeLoc, phase);
          gl.uniform1f(hYawLoc, a.curYaw);
          gl.uniform1f(hPitchLoc, a.curPitch);
          gl.uniform2f(hOrbOffLoc, a.curOffsetX, a.curOffsetY);
          gl.uniform1f(hOrbScaleLoc, a.curScale);
          gl.uniform4f(hActW0Loc, w0, w1, w2, w3);
          gl.uniform4f(hMet0Loc, m[0] ?? 0.7, m[1] ?? 0.8, m[2] ?? 0.6, m[3] ?? 0.9);
          gl.uniform4f(hMet1Loc, m[4] ?? 0.65, m[5] ?? 0.75, m[6] ?? 0.5, m[7] ?? 0.85);
          if (hLayerLoc) gl.uniform1f(hLayerLoc, pChannels);
          if (w1 > 0.01) gl.drawArrays(gl.TRIANGLES, 0, 48);
          if (w2 > 0.01) gl.drawArrays(gl.TRIANGLES, 48, 216);
        }

        // Pass 1: Glowing Solar Particle Cloud, Orbital Streams & Starlight Nodes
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
        gl.uniform3f(uAccentColor, acc[0], acc[1], acc[2]);
        gl.uniform1f(uVoiceEnergy, isStatic ? 0 : Math.max(0, Math.min(1, st.voiceEnergy)));
        packSatsFlat();
        if (uSats) gl.uniform4fv(uSats, satFlat);
        gl.uniform4f(uActWeights0, w0, w1, w2, w3);
        gl.uniform1f(uActWeight4, w4);
        gl.uniform4f(uMetrics0, m[0] ?? 0.7, m[1] ?? 0.8, m[2] ?? 0.6, m[3] ?? 0.9);
        gl.uniform4f(uMetrics1, m[4] ?? 0.65, m[5] ?? 0.75, m[6] ?? 0.5, m[7] ?? 0.85);
        gl.uniform3f(uPointer, st.pointerNdc.x, st.pointerNdc.y, a.pointerStrength);
        if (uPhysics) gl.uniform4f(uPhysics, pEntropy, pSpin, pHoriz, pSpread);
        if (uLayerChannels) gl.uniform1f(uLayerChannels, pChannels);

        const displayW = canvas.width / ratio;
        const widthFactor = Math.max(0.5, Math.pow(Math.min(1, displayW / 720), 0.72));
        gl.uniform1f(uIntensity, Math.min(1.08, widthFactor * (st.isMobile ? 1.16 : 1.04)));

        const totalVerts = contours.start;
        gl.uniform1f(uBloom, 1);
        gl.drawArrays(gl.POINTS, 0, totalVerts);
        gl.uniform1f(uBloom, 0);
        gl.drawArrays(gl.POINTS, 0, totalVerts);

        // Draw the cover geometry at native resolution after the bloom pass.

        // Pass 2 & 3: 4-Stage Multi-Pass FBO Gaussian Bloom & Solar Corona Composite
        if (useFboBloom && blurProgram && compProgram && sceneTex && pingTex && pongTex && pingFbo && pongFbo) {
          gl.disable(gl.BLEND);
          gl.useProgram(blurProgram);
          bindQuadAttrib(blurPosLoc);
          gl.activeTexture(gl.TEXTURE0);
          gl.uniform1i(blurTexLoc, 0);

          gl.bindFramebuffer(gl.FRAMEBUFFER, pingFbo);
          gl.viewport(0, 0, bloomW, bloomH);
          gl.bindTexture(gl.TEXTURE_2D, sceneTex);
          gl.uniform1f(blurThreshLoc, 1.0);
          gl.uniform2f(blurDirLoc, 2.4 / bloomW, 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.bindFramebuffer(gl.FRAMEBUFFER, pongFbo);
          gl.bindTexture(gl.TEXTURE_2D, pingTex);
          gl.uniform1f(blurThreshLoc, 0.0);
          gl.uniform2f(blurDirLoc, 0, 2.4 / bloomH);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.bindFramebuffer(gl.FRAMEBUFFER, pingFbo);
          gl.bindTexture(gl.TEXTURE_2D, pongTex);
          gl.uniform2f(blurDirLoc, 4.4 / bloomW, 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.bindFramebuffer(gl.FRAMEBUFFER, pongFbo);
          gl.bindTexture(gl.TEXTURE_2D, pingTex);
          gl.uniform2f(blurDirLoc, 0, 4.4 / bloomH);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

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

          gl.uniform2f(compOrbUvLoc, orbUvX, orbUvY);
          gl.uniform1f(compAspectLoc, aspect);
          gl.uniform1f(compOrbScaleLoc, a.curScale);
          gl.uniform3f(compAccentLoc, acc[0], acc[1], acc[2]);
          const base = aspect < 1 ? Math.min(aspect * 0.34, 0.205) : Math.min(aspect * 0.275, 0.30);
          gl.uniform4f(compShellLoc, base * Math.max(0.32, a.curScale), w0 * (1 - vortexVal), a.curYaw, a.curPitch);
          gl.uniform1f(compTimeLoc, phase);
          const confirmation = !isStatic && a.absorbStarted > 0
            ? Math.max(0, 1 - (now - a.absorbStarted) / 2400) : 0;
          gl.uniform3f(flowLoc, st.workSignal, confirmation, 1 - confirmation);
          gl.uniform1f(compGainLoc, (isCrown ? 0.95 : 1.15) - w0 * 0.62);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.activeTexture(gl.TEXTURE0);
          gl.enable(gl.BLEND);
        }
        if (w0 > .001) {
          gl.useProgram(program);
          bindSceneAttribs();
          gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
          gl.drawArrays(gl.LINES,contours.start,contours.count);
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
      animRef.current.repaint = () => { if (stateRef.current.paused || stateRef.current.reduced) drawFrame(dpr); };

      const rotYPJs = (px: number, py: number, pz: number, ay: number, ax: number): [number, number, number] => {
        const cy = Math.cos(ay);
        const sy = Math.sin(ay);
        const yx = px * cy + pz * sy;
        const yy = py;
        const yz = pz * cy - px * sy;
        const cx = Math.cos(ax);
        const sx = Math.sin(ax);
        return [yx, yy * cx - yz * sx, yy * sx + yz * cx];
      };

      const hitTest = (clientX: number, clientY: number): AetherPickHit | null => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1 || canvas.width < 1 || canvas.height < 1) return null;
        const st = stateRef.current;
        const a = animRef.current;
        const w = canvas.width;
        const h = canvas.height;
        const scaleX = rect.width / w;
        const scaleY = rect.height / h;
        const isPortrait = h > w;
        const baseRadius = isPortrait ? Math.min(w * 0.34, h * 0.205) : Math.min(w * 0.275, h * 0.30);
        const radius = baseRadius * Math.max(0.32, a.curScale);
        const centerPxX = a.curOffsetX * (w * 0.5);
        const centerPxY = -a.curOffsetY * (h * 0.5);
        const t = phase;

        // 1. Check Act 1 360-deg Orbiting Colosseum SDF Light Pillars when visible (front-most Z wins)
        if (a.curActW[1] > 0.35 && st.choreographyState === 'sovereign') {
          const colR = isPortrait ? 1.44 : 1.72;
          const m = st.liveMetrics;
          let bestBar: AetherPickHit | null = null;
          let bestBarZ = -Infinity;
          for (let barIdx = 0; barIdx < 8; barIdx++) {
            const metric = m[barIdx] ?? 0.65;
            const barAnim = metric * (0.88 + 0.12 * Math.sin(t * 2.2 + barIdx * 0.85));
            const barH = 0.42 + barAnim * (isPortrait ? 1.05 : 1.18);
            const colAng = (barIdx / 8) * Math.PI * 2 + t * 0.22 + 0.32;
            const bx = Math.cos(colAng) * colR;
            const bz = Math.sin(colAng) * colR;
            const ay = a.curYaw * 0.72;
            const ax = a.curPitch * 0.45 + 0.30;
            const [bxT, byT, bzT] = rotYPJs(bx, 0.62 - barH, bz, ay, ax);
            const [, byB] = rotYPJs(bx, 0.62, bz, ay, ax);
            const lens = 3.05 / (3.05 - Math.max(-2.0, Math.min(2.0, bzT)) * 0.42);
            const scTopX = centerPxX + bxT * radius * lens;
            const scTopY = centerPxY + byT * radius * lens;
            const scBotY = centerPxY + byB * radius * lens;
            const halfW = (isPortrait ? 0.115 : 0.142) * radius * lens;

            const cssCenterX = rect.left + (w * 0.5 + scTopX) * scaleX;
            const cssTopY = rect.top + (h * 0.5 + Math.min(scTopY, scBotY)) * scaleY;
            const cssBotY = rect.top + (h * 0.5 + Math.max(scTopY, scBotY)) * scaleY;
            const cssHalfW = Math.max(18, halfW * scaleX * 1.15);

            if (
              bzT > bestBarZ &&
              Math.abs(clientX - cssCenterX) <= cssHalfW &&
              clientY >= cssTopY - 14 &&
              clientY <= cssBotY + 14
            ) {
              bestBarZ = bzT;
              bestBar = {
                kind: 'bar',
                index: barIdx,
                screenX: cssCenterX,
                screenY: cssTopY,
              };
            }
          }
          if (bestBar) return bestBar;
        }

        // 2. Check up to 12 orbiting site satellites
        const satCount = Math.min(12, st.satellites.length);
        let bestSat: AetherPickHit | null = null;
        let bestDist = 30;
        for (let satIdx = 0; satIdx < satCount; satIdx++) {
          const ringIdx = satIdx % 3;
          const slot = Math.floor(satIdx / 3);
          const orbR = gyroRadii[ringIdx];
          const satSeed = 0.08 + slot * 0.25 + ringIdx * 0.11;
          const tilt = ringIdx === 0 ? 1.16 : ringIdx === 1 ? -0.58 : 0.84;
          const speed = ringIdx === 0 ? 0.26 : ringIdx === 1 ? -0.19 : 0.13;
          const angle = satSeed * Math.PI * 2 + t * speed * 1.15;
          const [px, py, pz] = rotYPJs(
            Math.cos(angle) * orbR,
            Math.sin(angle) * orbR,
            0,
            t * 0.14 + ringIdx * 0.95 + a.curYaw * 0.45,
            tilt + a.curPitch * 0.3,
          );
          const lens = 3.05 / (3.05 - Math.max(-1.8, Math.min(1.8, pz)) * 0.38);
          const scX = centerPxX + px * radius * lens;
          const scY = centerPxY + py * radius * lens;
          const cssX = rect.left + (w * 0.5 + scX) * scaleX;
          const cssY = rect.top + (h * 0.5 + scY) * scaleY;
          const d = Math.hypot(clientX - cssX, clientY - cssY);
          if (d < bestDist) {
            bestDist = d;
            bestSat = {
              kind: 'satellite',
              index: satIdx,
              id: st.satellites[satIdx]?.id,
              screenX: cssX,
              screenY: cssY,
            };
          }
        }

        if (bestSat) return bestSat;

        // 3. Check Act 2 360-deg Cylinder Spectrum Drum ring when visible
        if (a.curActW[2] > 0.35 && st.choreographyState === 'sovereign') {
          const cylR = isPortrait ? 1.48 : 1.88;
          let bestSpec: AetherPickHit | null = null;
          let bestSpecD = 32;
          for (let colIdx = 0; colIdx < 12; colIdx++) {
            const ang = (colIdx / 12) * Math.PI * 2 + t * 0.26;
            const [px, py, pz] = rotYPJs(
              Math.cos(ang) * cylR,
              0,
              Math.sin(ang) * cylR,
              a.curYaw + t * 0.26,
              a.curPitch * 0.4 + 0.14,
            );
            const lens = 3.05 / (3.05 - Math.max(-2.0, Math.min(2.0, pz)) * 0.38);
            const cssX = rect.left + (w * 0.5 + centerPxX + px * radius * lens) * scaleX;
            const cssY = rect.top + (h * 0.5 + centerPxY + py * radius * lens) * scaleY;
            const d = Math.hypot(clientX - cssX, clientY - cssY);
            if (d < bestSpecD) {
              bestSpecD = d;
              bestSpec = { kind: 'spectrum', index: colIdx, screenX: cssX, screenY: cssY };
            }
          }
          if (bestSpec) return bestSpec;
        }

        // 4. Check Act 3 Wind-Pressure Horizon Wave Plane when visible
        if (a.curActW[3] > 0.35 && st.choreographyState === 'sovereign') {
          const horizCssY = rect.top + (h * 0.5 + centerPxY + 1.25 * radius) * scaleY;
          if (Math.abs(clientY - horizCssY) <= 56 && Math.abs(clientX - (rect.left + rect.width * 0.5)) <= rect.width * 0.36) {
            return {
              kind: 'horizon',
              index: 0,
              screenX: clientX,
              screenY: horizCssY,
            };
          }
        }

        return null;
      };

      const getProjectedBars = (indices: readonly number[]): AetherProjectedAnchor[] => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1 || canvas.width < 1 || canvas.height < 1) return [];
        const st = stateRef.current;
        const a = animRef.current;
        if (st.choreographyState !== 'sovereign' || (st.activeAct !== 1 && a.curActW[1] < 0.15)) return [];
        const w = canvas.width;
        const h = canvas.height;
        const scaleX = rect.width / w;
        const scaleY = rect.height / h;
        const isPortrait = h > w;
        const baseRadius = isPortrait ? Math.min(w * 0.34, h * 0.205) : Math.min(w * 0.275, h * 0.30);
        const radius = baseRadius * Math.max(0.32, a.curScale);
        const centerPxX = a.curOffsetX * (w * 0.5);
        const centerPxY = -a.curOffsetY * (h * 0.5);
        const colR = isPortrait ? 1.44 : 1.72;
        const t = phase;
        const ay = a.curYaw * 0.72;
        const ax = a.curPitch * 0.45 + 0.30;
        const out: AetherProjectedAnchor[] = [];
        for (const barIdx of indices) {
          if (barIdx < 0 || barIdx > 7) continue;
          const metric = st.liveMetrics[barIdx] ?? 0.65;
          const barAnim = metric * (0.88 + 0.12 * Math.sin(t * 2.2 + barIdx * 0.85));
          const barH = 0.42 + barAnim * (isPortrait ? 1.05 : 1.18);
          const colAng = (barIdx / 8) * Math.PI * 2 + t * 0.22 + 0.32;
          const [bxT, byT, bzT] = rotYPJs(
            Math.cos(colAng) * colR,
            0.62 - barH,
            Math.sin(colAng) * colR,
            ay,
            ax,
          );
          const lens = 3.05 / (3.05 - Math.max(-2.0, Math.min(2.0, bzT)) * 0.42);
          const cssX = rect.left + (w * 0.5 + centerPxX + bxT * radius * lens) * scaleX;
          const cssY = rect.top + (h * 0.5 + centerPxY + byT * radius * lens) * scaleY;
          out.push({ index: barIdx, x: cssX, y: cssY, z: bzT });
        }
        return out;
      };

      const captureFrameDataUrl = (): string | null => {
        if (!gl || disposed || lost) return null;
        try {
          drawFrame(dpr);
          return canvas.toDataURL('image/png');
        } catch {
          return null;
        }
      };

      if (pickRef) {
        pickRef.current = { hitTest, getProjectedBars, captureFrameDataUrl };
      }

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
      // Keep the current phase, particle buffers and camera when pausing.
      animRef.current.syncMotion = onVis;
      onVis();

      return () => {
        disposed = true;
        if (pickRef) pickRef.current = null;
        document.removeEventListener('visibilitychange', onVis);
        animRef.current.repaint = () => {};
        animRef.current.syncMotion = () => {};
        cleanup();
      };
    } catch (err) {
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn('[AETHER WebGL init failed -> SVG fallback]', err);
      }
      cleanup();
      setUnavailable(true);
    }
  }, [lodProfile, unavailable]);

  if (unavailable) {
    return <AetherSvgFallback choreographyState={choreographyState} activeAct={activeAct}
      workSignal={workSignal} satellites={satellites} liveMetrics={liveMetrics} zoom={zoom} yaw={yaw} pitch={pitch} />;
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

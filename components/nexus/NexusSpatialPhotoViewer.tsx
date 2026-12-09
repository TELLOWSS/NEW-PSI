import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AETHER_NB3_HOLO_MATERIAL_PRESETS,
  requestNb3SpatialMaps,
  requestNb3ToBeSimulation,
  synthesizeLocalSpatialMaps,
  type AetherSpatialMaps,
  type AetherSpatialViewMode,
  type AetherToBeSimulation,
} from '../../utils/aetherSpatialHologram';

export interface NexusSpatialPhotoViewerProps {
  photoDataUrl: string;
  siteName: string;
  equipmentLabel: string;
  structuralNodeIndex: string;
  inspectionSummary: string;
  reducedMotion: boolean;
  isMobile: boolean;
}

const SPATIAL_VS = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const SPATIAL_FS = `
precision mediump float;
uniform sampler2D u_photoTex;
uniform sampler2D u_depthTex;
uniform sampler2D u_normalTex;
uniform vec2 u_tilt;
uniform float u_time;
uniform float u_mode; // 0 = 3D Parallax + Normal Relighting, 1 = Depth/Normal Diagnostic
varying vec2 v_uv;

void main() {
  float dCenter = texture2D(u_depthTex, v_uv).r;
  vec2 offset = u_tilt * (dCenter - 0.45) * 0.055;
  vec2 uvP = clamp(v_uv + offset, vec2(0.01), vec2(0.99));

  vec3 albedo = texture2D(u_photoTex, uvP).rgb;
  float depthVal = texture2D(u_depthTex, uvP).r;
  vec3 normEnc = texture2D(u_normalTex, uvP).rgb;
  vec3 N = normalize(normEnc * 2.0 - 1.0);

  vec3 L = normalize(vec3(u_tilt.x * 1.6 + 0.25, -u_tilt.y * 1.6 + 0.35, 0.92));
  float diff = max(0.0, dot(N, L));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(0.0, dot(N, H)), 18.0);
  float rim = pow(clamp(1.0 - N.z, 0.0, 1.0), 1.6);

  float scanLine = exp(-pow(fract(v_uv.y - u_time * 0.18) - 0.5, 2.0) * 140.0) * 0.48;
  vec3 cyanCol = vec3(0.22, 0.85, 0.98);
  vec3 goldCol = vec3(0.96, 0.76, 0.42);

  if (u_mode > 0.5) {
    // Split Screen: Left Depth Heatmap / Right Normal Map
    if (v_uv.x < 0.5) {
      vec3 nearCol = vec3(0.22, 0.85, 0.98);
      vec3 farCol = vec3(0.07, 0.12, 0.24);
      vec3 heat = mix(farCol, mix(goldCol, nearCol, depthVal), smoothstep(0.08, 0.95, depthVal));
      gl_FragColor = vec4(mix(heat, vec3(1.0), scanLine * 0.5), 1.0);
    } else {
      vec3 nVis = normEnc * 0.92 + scanLine * cyanCol * 0.4;
      gl_FragColor = vec4(nVis, 1.0);
    }
    return;
  }

  // 3D Hologram Relighting + Specular + Depth Scan
  vec3 lit = albedo * (0.82 + 0.32 * diff) + spec * 0.24 * goldCol + rim * 0.22 * cyanCol + scanLine * cyanCol * (0.4 + 0.6 * depthVal);
  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}`;

function compileSpatialShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Shader creation failed');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s) || 'Compile error';
    gl.deleteShader(s);
    throw new Error(info);
  }
  return s;
}

const uploadImageTexture = (gl: WebGLRenderingContext, img: HTMLImageElement): WebGLTexture | null => {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  return tex;
};

const loadImg = (src: string): Promise<HTMLImageElement | null> =>
  new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

export const NexusSpatialPhotoViewer: React.FC<NexusSpatialPhotoViewerProps> = ({
  photoDataUrl,
  siteName,
  equipmentLabel,
  structuralNodeIndex,
  inspectionSummary,
  reducedMotion,
  isMobile,
}) => {
  const [viewMode, setViewMode] = useState<AetherSpatialViewMode>('2d');
  const [spatialMaps, setSpatialMaps] = useState<AetherSpatialMaps | null>(null);
  const [toBeSim, setToBeSim] = useState<AetherToBeSimulation | null>(null);
  const [toBeSplitPct, setToBeSplitPct] = useState(55);
  const [busyScan, setBusyScan] = useState(false);
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0.14, y: -0.08 });
  const [glFailed, setGlFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const tiltRef = useRef(tilt);
  tiltRef.current = tilt;

  const preset = useMemo(
    () => AETHER_NB3_HOLO_MATERIAL_PRESETS.find(p => p.nodeIndex === structuralNodeIndex),
    [structuralNodeIndex],
  );

  // Reset derived maps smoothly whenever the active photo changes
  useEffect(() => {
    setSpatialMaps(null);
    setToBeSim(null);
    setGlFailed(false);
  }, [photoDataUrl]);

  // Pre-synthesize instant Sobel Depth + Normal maps when entering 3D or Diagnostic mode
  useEffect(() => {
    if ((viewMode !== '3d_holo' && viewMode !== 'depth_normal') || spatialMaps) return;
    let cancelled = false;
    void synthesizeLocalSpatialMaps(photoDataUrl).then(res => {
      if (!cancelled && res) setSpatialMaps(res);
    });
    return () => {
      cancelled = true;
    };
  }, [viewMode, photoDataUrl, spatialMaps]);

  // Synthesize To-Be AI Safety Correction Overlay when switching to 'tobe'
  useEffect(() => {
    if (viewMode !== 'tobe' || toBeSim) return;
    let cancelled = false;
    setBusyScan(true);
    void requestNb3ToBeSimulation(photoDataUrl, equipmentLabel, inspectionSummary).then(res => {
      if (!cancelled) {
        if (res) setToBeSim(res);
        setBusyScan(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [viewMode, photoDataUrl, equipmentLabel, inspectionSummary, toBeSim]);

  // WebGL 2.5D/3D Parallax + Normal-Map Relighting Render Loop
  useEffect(() => {
    if (glFailed || (viewMode !== '3d_holo' && viewMode !== 'depth_normal') || !spatialMaps) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl: WebGLRenderingContext | null = null;
    let prog: WebGLProgram | null = null;
    let buf: WebGLBuffer | null = null;
    let tPhoto: WebGLTexture | null = null;
    let tDepth: WebGLTexture | null = null;
    let tNormal: WebGLTexture | null = null;
    let raf = 0;
    let disposed = false;

    const cleanup = () => {
      cancelAnimationFrame(raf);
      if (gl) {
        if (tPhoto) gl.deleteTexture(tPhoto);
        if (tDepth) gl.deleteTexture(tDepth);
        if (tNormal) gl.deleteTexture(tNormal);
        if (buf) gl.deleteBuffer(buf);
        if (prog) gl.deleteProgram(prog);
      }
    };

    void (async () => {
      try {
        const [imgP, imgD, imgN] = await Promise.all([
          loadImg(photoDataUrl),
          loadImg(spatialMaps.depthUrl),
          loadImg(spatialMaps.normalUrl),
        ]);
        if (disposed || !imgP || !imgD || !imgN) return;

        gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: false });
        if (!gl) {
          setGlFailed(true);
          return;
        }
        const vs = compileSpatialShader(gl, gl.VERTEX_SHADER, SPATIAL_VS);
        const fs = compileSpatialShader(gl, gl.FRAGMENT_SHADER, SPATIAL_FS);
        prog = gl.createProgram();
        if (!prog) throw new Error('Program failed');
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) || 'Link failed');
        }

        buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

        tPhoto = uploadImageTexture(gl, imgP);
        tDepth = uploadImageTexture(gl, imgD);
        tNormal = uploadImageTexture(gl, imgN);
        if (!tPhoto || !tDepth || !tNormal) throw new Error('Texture creation failed');

        const aPos = gl.getAttribLocation(prog, 'a_pos');
        const uPhoto = gl.getUniformLocation(prog, 'u_photoTex');
        const uDepth = gl.getUniformLocation(prog, 'u_depthTex');
        const uNormal = gl.getUniformLocation(prog, 'u_normalTex');
        const uTilt = gl.getUniformLocation(prog, 'u_tilt');
        const uTime = gl.getUniformLocation(prog, 'u_time');
        const uMode = gl.getUniformLocation(prog, 'u_mode');

        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
        canvas.width = Math.max(120, Math.round((rect.width || 420) * dpr));
        canvas.height = Math.max(90, Math.round((rect.height || 240) * dpr));

        const start = performance.now();
        const render = (now: number) => {
          if (disposed || !gl || !prog) return;
          const elapsed = reducedMotion ? 0 : (now - start) * 0.001;
          const idleSwayX = reducedMotion ? 0 : Math.sin(elapsed * 0.85) * 0.14;
          const idleSwayY = reducedMotion ? 0 : Math.cos(elapsed * 0.65) * 0.08;
          const tx = tiltRef.current.x + idleSwayX;
          const ty = tiltRef.current.y + idleSwayY;

          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.useProgram(prog);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tPhoto);
          gl.uniform1i(uPhoto, 0);

          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, tDepth);
          gl.uniform1i(uDepth, 1);

          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, tNormal);
          gl.uniform1i(uNormal, 2);

          gl.uniform2f(uTilt, tx, ty);
          gl.uniform1f(uTime, elapsed);
          gl.uniform1f(uMode, viewMode === 'depth_normal' ? 1 : 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          if (!reducedMotion) {
            raf = requestAnimationFrame(render);
          }
        };
        raf = requestAnimationFrame(render);
      } catch {
        if (!disposed) setGlFailed(true);
      }
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [glFailed, viewMode, spatialMaps, photoDataUrl, reducedMotion, isMobile]);

  const handleTriggerNb3Scan = () => {
    setBusyScan(true);
    void requestNb3SpatialMaps(photoDataUrl, `${siteName} ${equipmentLabel} ${inspectionSummary}`).then(res => {
      if (res) setSpatialMaps(res);
      setBusyScan(false);
      if (viewMode === '2d') setViewMode('3d_holo');
    });
  };

  return (
    <div
      className="aether-spatial-viewer"
      data-spatial-viewer="true"
      data-spatial-mode={viewMode}
      style={
        preset
          ? ({ '--nb3-accent': preset.accentHex, '--nb3-rim': preset.rimHex } as React.CSSProperties)
          : undefined
      }
    >
      <div className="aether-spatial-toolbar" role="toolbar" aria-label="Nano Banana 3 입체 검측 보기">
        <div className="aether-spatial-tabs">
          {(
            [
              { id: '2d', label: '2D 원판' },
              { id: '3d_holo', label: '3D 홀로그램' },
              { id: 'depth_normal', label: '깊이·법선' },
              { id: 'tobe', label: '개선예시' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              data-spatial-mode-btn={tab.id}
              className={viewMode === tab.id ? 'is-active' : ''}
              onClick={() => setViewMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="aether-nb3-scan-btn"
          data-nb3-spatial-scan="true"
          disabled={busyScan}
          onClick={handleTriggerNb3Scan}
          title="Nano Banana 3 깊이·법선 입체 맵 생성"
        >
          {busyScan ? 'NB3 스캔중' : spatialMaps?.source === 'gemini-nano-banana-3' ? 'NB3 완료' : 'NB3 스캔'}
        </button>
      </div>

      <div
        className="aether-spatial-stage"
        onPointerMove={ev => {
          const r = ev.currentTarget.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return;
          const nx = ((ev.clientX - r.left) / r.width - 0.5) * 2;
          const ny = ((ev.clientY - r.top) / r.height - 0.5) * 2;
          setTilt({ x: nx * 0.45, y: ny * 0.45 });
        }}
        onPointerLeave={() => setTilt({ x: 0.14, y: -0.08 })}
      >
        {viewMode === '2d' && (
          <img
            src={photoDataUrl}
            alt={`${siteName} ${equipmentLabel} 점검 사진`}
          />
        )}

        {(viewMode === '3d_holo' || viewMode === 'depth_normal') && (
          <>
            {!glFailed && spatialMaps ? (
              <canvas ref={canvasRef} className="aether-spatial-canvas" aria-label="3D 공간 홀로그램" />
            ) : (
              <img
                src={photoDataUrl}
                alt={`${siteName} ${equipmentLabel} 3D 프리뷰`}
                style={{
                  transform: `perspective(720px) rotateY(${(tilt.x * 16).toFixed(1)}deg) rotateX(${(-tilt.y * 14).toFixed(1)}deg)`,
                  transition: 'transform 0.12s ease-out',
                }}
              />
            )}
            <span className="aether-spatial-note">
              {viewMode === 'depth_normal'
                ? '좌 깊이 · 우 법선(Normal) · 시각 판독 보조 (실측 필수)'
                : '3D 깊이·법선 재조명 · 시각 판독 보조 (실측 필수)'}
            </span>
          </>
        )}

        {viewMode === 'tobe' && (
          <div className="aether-tobe-stage">
            <img src={photoDataUrl} alt={`${siteName} 현황`} />
            {toBeSim && (
              <div
                className="aether-tobe-overlay"
                style={{ clipPath: `inset(0 0 0 ${100 - toBeSplitPct}%)` }}
              >
                <img src={toBeSim.imageUrl} alt={`${equipmentLabel} AI 개선 예시`} />
              </div>
            )}
            <span className="aether-tobe-badge">
              AI 개선 예시 · 실제 증빙 사용 불가 (C2PA)
            </span>
            <input
              type="range"
              className="aether-tobe-slider"
              data-nb3-tobe-slider="true"
              min={10}
              max={90}
              value={toBeSplitPct}
              onChange={e => setToBeSplitPct(Number(e.target.value))}
              aria-label="현황 대비 AI 개선 예시 비교 슬라이더"
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default NexusSpatialPhotoViewer;

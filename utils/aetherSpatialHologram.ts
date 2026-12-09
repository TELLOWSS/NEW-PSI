export type AetherSpatialViewMode = '2d' | '3d_holo' | 'depth_normal' | 'tobe';

export interface AetherSpatialMaps {
  depthUrl: string;
  normalUrl: string;
  source: 'gemini-nano-banana-3' | 'local_sobel_gpu';
  modelUsed?: string;
  quotaExhausted?: boolean;
  statusReason?: string;
}

export interface AetherToBeSimulation {
  readonly kind: 'ai_simulation_only';
  imageUrl: string;
  source: 'gemini-nano-banana-3' | 'local_guide_overlay';
  watermarkText: string;
  summary: string;
  quotaExhausted?: boolean;
  statusReason?: string;
}

let nb3QuotaCooldownUntil = 0;

export const hexToRgb01 = (hex: string): [number, number, number] => {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [0.22, 0.85, 0.98];
  }
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const normalizeImageForNb3Payload = async (
  imageUrl: string,
  maxDim = 1024,
): Promise<string | null> => {
  if (!imageUrl) return null;
  if (typeof document === 'undefined') {
    const isData = /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(imageUrl);
    return isData && imageUrl.length <= 4_000_000 ? imageUrl : null;
  }
  const img = await loadHtmlImage(imageUrl);
  if (!img) {
    const isData = /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(imageUrl);
    return isData && imageUrl.length <= 4_000_000 ? imageUrl : null;
  }
  const { w, h } = normalizeCanvasSize(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDim);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  try {
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return null;
  }
};

export interface Nb3HoloMaterialPreset {
  nodeIndex: string;
  label: string;
  accentHex: string;
  rimHex: string;
}

export const AETHER_NB3_HOLO_MATERIAL_PRESETS: readonly Nb3HoloMaterialPreset[] = [
  { nodeIndex: '01', label: '지하RC · 펌프카', accentHex: '#38d9f5', rimHex: '#f4c16d' },
  { nodeIndex: '02', label: '슬래브 · 개구부', accentHex: '#22d3ee', rimHex: '#fbbf24' },
  { nodeIndex: '03', label: '외벽 갱폼 인양', accentHex: '#f4c16d', rimHex: '#fb7185' },
  { nodeIndex: '04', label: 'AL폼 · 거푸집', accentHex: '#60a5fa', rimHex: '#38d9f5' },
  { nodeIndex: '05', label: '철근 · 결속', accentHex: '#34d399', rimHex: '#fde68a' },
  { nodeIndex: '06', label: '콘크리트 타설', accentHex: '#fbbf24', rimHex: '#38d9f5' },
  { nodeIndex: '07', label: '시스템동바리', accentHex: '#fb7185', rimHex: '#f4c16d' },
  { nodeIndex: '08', label: '옥상 특수공정', accentHex: '#a78bfa', rimHex: '#38d9f5' },
  { nodeIndex: '09', label: '타워크레인', accentHex: '#f43f5e', rimHex: '#fde047' },
  { nodeIndex: '10', label: '고소작업대', accentHex: '#2dd4bf', rimHex: '#fbbf24' },
];

const loadHtmlImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise(resolve => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const normalizeCanvasSize = (w: number, h: number, maxDim = 384): { w: number; h: number } => {
  const safeW = Math.max(16, w || 320);
  const safeH = Math.max(16, h || 240);
  const scale = Math.min(1, maxDim / Math.max(safeW, safeH));
  return {
    w: Math.max(16, Math.round(safeW * scale)),
    h: Math.max(16, Math.round(safeH * scale)),
  };
};

/**
 * Generates pixel-aligned Depth + 3x3 Sobel Surface Normal maps locally on offscreen canvas
 * so WebGL 3D parallax & normal-map relighting run instantaneously offline or pre-API.
 */
export const synthesizeLocalSpatialMaps = async (
  imageUrl: string,
): Promise<AetherSpatialMaps | null> => {
  if (typeof document === 'undefined' || !imageUrl) return null;
  const img = await loadHtmlImage(imageUrl);
  if (!img) return null;

  const { w, h } = normalizeCanvasSize(img.naturalWidth || img.width, img.naturalHeight || img.height, 360);
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;
  srcCtx.drawImage(img, 0, 0, w, h);

  let pixels: Uint8ClampedArray;
  try {
    pixels = srcCtx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }

  const depthField = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1);
    const groundBias = 0.25 * ny; // bottom foreground closer
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = (maxC - minC) / (maxC + 1e-4);
      const isBlueish = b >= r * 0.96 && b >= g * 0.92;
      const cx = (x / Math.max(1, w - 1)) - 0.5;
      const cy = ny - 0.5;
      const radialFocus = Math.max(0, 1 - Math.hypot(cx, cy) * 1.15);
      let d = Math.max(0.04, Math.min(0.98, 0.52 * lum + 0.28 * radialFocus + groundBias));
      if (ny < 0.38 && lum > 0.58 && (sat < 0.32 || isBlueish)) {
        const skyWeight = (1 - ny / 0.38) * Math.min(1, (lum - 0.58) / 0.3);
        const skyDepth = 0.06 + 0.08 * ny;
        d = d * (1 - skyWeight) + skyDepth * skyWeight;
      }
      depthField[y * w + x] = d;
    }
  }

  // 3x3 Gaussian pre-smoothing so Sobel normals remain crisp and non-noisy
  const smoothDepth = new Float32Array(w * h);
  const sampleRaw = (xx: number, yy: number): number =>
    depthField[Math.max(0, Math.min(h - 1, yy)) * w + Math.max(0, Math.min(w - 1, xx))];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const val =
        (sampleRaw(x - 1, y - 1) +
          2 * sampleRaw(x, y - 1) +
          sampleRaw(x + 1, y - 1) +
          2 * sampleRaw(x - 1, y) +
          4 * sampleRaw(x, y) +
          2 * sampleRaw(x + 1, y) +
          sampleRaw(x - 1, y + 1) +
          2 * sampleRaw(x, y + 1) +
          sampleRaw(x + 1, y + 1)) /
        16;
      smoothDepth[y * w + x] = val;
    }
  }

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = w;
  depthCanvas.height = h;
  const depthCtx = depthCanvas.getContext('2d');
  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const normCtx = normCanvas.getContext('2d');
  if (!depthCtx || !normCtx) return null;

  const depthImgData = depthCtx.createImageData(w, h);
  const normImgData = normCtx.createImageData(w, h);

  const sampleD = (xx: number, yy: number): number => {
    const sx = Math.max(0, Math.min(w - 1, xx));
    const sy = Math.max(0, Math.min(h - 1, yy));
    return smoothDepth[sy * w + sx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const dByte = Math.round(smoothDepth[y * w + x] * 255);
      depthImgData.data[idx] = dByte;
      depthImgData.data[idx + 1] = dByte;
      depthImgData.data[idx + 2] = dByte;
      depthImgData.data[idx + 3] = 255;

      // 3x3 Sobel normal gradient
      const tl = sampleD(x - 1, y - 1);
      const t = sampleD(x, y - 1);
      const tr = sampleD(x + 1, y - 1);
      const l = sampleD(x - 1, y);
      const r = sampleD(x + 1, y);
      const bl = sampleD(x - 1, y + 1);
      const b = sampleD(x, y + 1);
      const br = sampleD(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);
      const nx = -dX * 2.8;
      const ny = -dY * 2.8;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      normImgData.data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      normImgData.data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      normImgData.data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      normImgData.data[idx + 3] = 255;
    }
  }

  depthCtx.putImageData(depthImgData, 0, 0);
  normCtx.putImageData(normImgData, 0, 0);

  return {
    depthUrl: depthCanvas.toDataURL('image/png'),
    normalUrl: normCanvas.toDataURL('image/png'),
    source: 'local_sobel_gpu',
  };
};

/**
 * Generates an explicit non-evidential AI-correction visual overlay when live NB3 key is unavailable.
 * Always stamped with "AI 개선 예시 · 실제 증빙 사용 불가" and isolated under `kind: 'ai_simulation_only'`.
 */
export const buildLocalToBeGuideOverlay = async (
  imageUrl: string,
  equipmentLabel: string,
): Promise<AetherToBeSimulation | null> => {
  if (typeof document === 'undefined' || !imageUrl) return null;
  const img = await loadHtmlImage(imageUrl);
  if (!img) return null;

  const { w, h } = normalizeCanvasSize(img.naturalWidth || img.width, img.naturalHeight || img.height, 640);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);

  // Subtle teal safety enhancement tint
  ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
  ctx.fillRect(0, 0, w, h);

  // Precision mask guide zone (rails / outrigger stabilization frame)
  const padX = Math.round(w * 0.14);
  const padY = Math.round(h * 0.18);
  const boxW = Math.round(w * 0.72);
  const boxH = Math.round(h * 0.58);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(padX, padY, boxW, boxH);
  ctx.setLineDash([]);

  // Checkmark & To-Be target guides (C2PA watermark is rendered by `.aether-tobe-badge` without slider overlap)
  ctx.fillStyle = 'rgba(6, 78, 59, 0.88)';
  ctx.fillRect(padX, padY - 26, Math.min(boxW, 290), 24);
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`TO-BE 가이드 · ${equipmentLabel} 기준 보강`, padX + 8, padY - 10);

  const watermarkText = 'AI 개선 예시 · 실제 증빙 사용 불가 (C2PA)';

  return {
    kind: 'ai_simulation_only',
    imageUrl: canvas.toDataURL('image/png'),
    source: 'local_guide_overlay',
    watermarkText,
    summary: `${equipmentLabel} 기준 안전난간·아웃트리거 보강 예시`,
  };
};

export const requestNb3SpatialMaps = async (
  imageDataUrl: string,
  hint: string,
): Promise<AetherSpatialMaps | null> => {
  const local = await synthesizeLocalSpatialMaps(imageDataUrl);
  if (Date.now() < nb3QuotaCooldownUntil) {
    return local
      ? { ...local, quotaExhausted: true, statusReason: 'NB3 서버 할당량 대기 · 로컬 GPU 3D 엔진 활성' }
      : null;
  }
  const normalizedPayload = await normalizeImageForNb3Payload(imageDataUrl);
  if (!normalizedPayload) {
    return local
      ? { ...local, statusReason: '로컬 GPU 3D 엔진 활성' }
      : null;
  }
  try {
    const [dRes, nRes] = await Promise.all([
      fetch('/api/gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vision.nb3-spatial', mode: 'depth', imageDataUrl: normalizedPayload, promptHint: hint }),
      }),
      fetch('/api/gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vision.nb3-spatial', mode: 'normal', imageDataUrl: normalizedPayload, promptHint: hint }),
      }),
    ]);
    const dJson = (await dRes.json().catch(() => null)) as { ok?: boolean; imageDataUrl?: string; model?: string; code?: string } | null;
    const nJson = (await nRes.json().catch(() => null)) as { ok?: boolean; imageDataUrl?: string; model?: string; code?: string } | null;
    if (dRes.ok && nRes.ok && dJson?.ok && nJson?.ok && dJson.imageDataUrl && nJson.imageDataUrl) {
      return {
        depthUrl: dJson.imageDataUrl,
        normalUrl: nJson.imageDataUrl,
        source: 'gemini-nano-banana-3',
        modelUsed: dJson.model || 'gemini-nano-banana-3',
        statusReason: 'NB3 정밀 깊이·법선 스캔 완료',
      };
    }
    if (
      dRes.status === 429 ||
      nRes.status === 429 ||
      dJson?.code === 'NB3_QUOTA_EXCEEDED' ||
      nJson?.code === 'NB3_QUOTA_EXCEEDED'
    ) {
      nb3QuotaCooldownUntil = Date.now() + 60_000;
      return local
        ? { ...local, quotaExhausted: true, statusReason: 'NB3 서버 할당량 대기 · 로컬 GPU 3D 엔진 활성' }
        : null;
    }
  } catch {
    // Graceful offline / missing-key fallback
  }
  return local
    ? { ...local, statusReason: '로컬 GPU 3D 엔진 활성' }
    : null;
};

export const requestNb3ToBeSimulation = async (
  imageDataUrl: string,
  equipmentLabel: string,
  summary: string,
): Promise<AetherToBeSimulation | null> => {
  if (Date.now() < nb3QuotaCooldownUntil) {
    const local = await buildLocalToBeGuideOverlay(imageDataUrl, equipmentLabel);
    return local
      ? { ...local, quotaExhausted: true, statusReason: 'NB3 서버 할당량 대기 · 로컬 가이드 오버레이 표시' }
      : null;
  }
  const normalizedPayload = await normalizeImageForNb3Payload(imageDataUrl);
  if (normalizedPayload) {
    try {
      const res = await fetch('/api/gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'vision.nb3-spatial',
          mode: 'tobe',
          imageDataUrl: normalizedPayload,
          promptHint: `${equipmentLabel} - ${summary}`,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; imageDataUrl?: string; code?: string } | null;
      if (res.ok && json?.ok && json.imageDataUrl) {
        return {
          kind: 'ai_simulation_only',
          imageUrl: json.imageDataUrl,
          source: 'gemini-nano-banana-3',
          watermarkText: 'AI 개선 예시 · 실제 증빙 사용 불가 (C2PA / SynthID)',
          summary: `${equipmentLabel} NB3 정밀 마스크 시뮬레이션`,
          statusReason: 'NB3 정밀 마스크 예시 생성 완료',
        };
      }
      if (res.status === 429 || json?.code === 'NB3_QUOTA_EXCEEDED') {
        nb3QuotaCooldownUntil = Date.now() + 60_000;
        const local = await buildLocalToBeGuideOverlay(imageDataUrl, equipmentLabel);
        return local
          ? { ...local, quotaExhausted: true, statusReason: 'NB3 서버 할당량 대기 · 로컬 가이드 오버레이 표시' }
          : null;
      }
    } catch {
      // Fall back to deterministic non-destructive guide overlay
    }
  }
  const local = await buildLocalToBeGuideOverlay(imageDataUrl, equipmentLabel);
  return local ? { ...local, statusReason: '로컬 가이드 오버레이 표시' } : null;
};

/**
 * Sanitizes layered SVG output and hot-swaps editable `<text data-i18n-key="...">` nodes
 * across 14 worker languages with zero image re-generation API calls.
 */
export const sanitizeAndTranslateLayeredSvg = (
  svgMarkup: string,
  replacements: Readonly<Record<string, string>>,
): string => {
  let cleaned = String(svgMarkup || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/href\s*=\s*(['"])\s*javascript:[^'"]*\1/gi, 'href="#"');

  for (const [key, translated] of Object.entries(replacements)) {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const safeText = String(translated || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const textPattern = new RegExp(
      `(<text\\b[^>]*data-i18n-key=["']${escapedKey}["'][^>]*>)[\\s\\S]*?(<\\/text>)`,
      'gi',
    );
    cleaned = cleaned.replace(textPattern, `$1${safeText}$2`);
  }
  return cleaned;
};

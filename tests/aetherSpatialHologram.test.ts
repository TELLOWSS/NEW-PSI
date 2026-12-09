import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AETHER_NB3_HOLO_MATERIAL_PRESETS,
  buildLocalToBeGuideOverlay,
  hexToRgb01,
  normalizeImageForNb3Payload,
  sanitizeAndTranslateLayeredSvg,
  synthesizeLocalSpatialMaps,
} from '../utils/aetherSpatialHologram';

const readRepoFile = (rel: string): string =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('V10 Nano Banana 3 Spatial Hologram & Layered SVG Engine', () => {
  it('provides 10 complete structural node PBR/rim material presets', () => {
    expect(AETHER_NB3_HOLO_MATERIAL_PRESETS).toHaveLength(10);
    const indices = AETHER_NB3_HOLO_MATERIAL_PRESETS.map(p => p.nodeIndex);
    expect(indices).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
  });

  it('sanitizes layered SVG XSS vectors and localizes editable <text data-i18n-key> nodes without re-rendering', () => {
    const rawSvg = `<svg viewBox="0 0 800 500"><script>alert(1)</script><rect width="800" height="500" onclick="evil()" /><a href="javascript:void(0)"><text data-i18n-key="title">추락 위험 주의</text></a><text data-i18n-key="point1">안전난간 설치 확인</text></svg>`;
    const localized = sanitizeAndTranslateLayeredSvg(rawSvg, {
      title: 'Fall Hazard Alert <Important>',
      point1: 'Verify guardrail installation',
    });

    expect(localized).not.toContain('<script');
    expect(localized).not.toContain('onclick=');
    expect(localized).not.toContain('javascript:');
    expect(localized).toContain('Fall Hazard Alert &lt;Important&gt;');
    expect(localized).toContain('Verify guardrail installation');
  });

  it('converts #rrggbb material accents cleanly to WebGL 0..1 RGB triplets', () => {
    const [r, g, b] = hexToRgb01('#38d9f5');
    expect(r).toBeCloseTo(0x38 / 255, 3);
    expect(g).toBeCloseTo(0xd9 / 255, 3);
    expect(b).toBeCloseTo(0xf5 / 255, 3);
    expect(hexToRgb01('invalid')).toEqual([0.22, 0.85, 0.98]);
  });

  it('returns null gracefully for offscreen canvas helpers in non-DOM test runtime', async () => {
    expect(await synthesizeLocalSpatialMaps('data:image/png;base64,iVBOR')).toBeNull();
    expect(await buildLocalToBeGuideOverlay('data:image/png;base64,iVBOR', '타워크레인')).toBeNull();
    expect(await normalizeImageForNb3Payload('https://example.com/site.jpg')).toBeNull();
    expect(await normalizeImageForNb3Payload('data:image/png;base64,iVBOR')).toBe('data:image/png;base64,iVBOR');
  });

  it('wires multi-model NB3 fallback and gemini-2.5-flash SVG generation cleanly inside api/gateway.ts', () => {
    const gatewaySrc = readRepoFile('api/gateway.ts');
    expect(gatewaySrc).toContain("'vision.nb3-spatial'");
    expect(gatewaySrc).toContain("'education.nb3-svg'");
    expect(gatewaySrc).toContain('gemini-nano-banana-3');
    expect(gatewaySrc).toContain('gemini-nano-banana-2.1');
    expect(gatewaySrc).toContain('gemini-3.5-flash-lite');
    expect(gatewaySrc).toContain('gemini-2.5-flash');
    expect(gatewaySrc).toContain('local_aerospace_svg');
    expect(gatewaySrc).toContain('NB3_QUOTA_EXCEEDED');
    expect(gatewaySrc).toContain('local_sobel_gpu');
    expect(gatewaySrc).toContain('nb3_ai_simulation_not_evidence');
    expect(gatewaySrc).toContain('resolveFreeGeminiApiKey');
  });
});

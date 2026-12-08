import { describe, expect, it, vi } from 'vitest';
import {
  buildExecutiveBriefingScript,
  decodePcm16ToAudioBuffer,
  playExecutiveBriefingLine,
} from '../utils/aetherBriefingVoice';
import { composeAetherExecutiveSnapshot } from '../utils/aetherSnapshotExport';
import { computeAetherPhysicsTelemetry } from '../utils/aetherSafetyMath';
import { DEFAULT_NEXUS_SITE_SEEDS, type NexusManagedSite } from '../utils/nexusSiteRegistry';

const makeSites = (): NexusManagedSite[] =>
  DEFAULT_NEXUS_SITE_SEEDS.map((s, idx) => ({
    ...s,
    managerName: `매니저${idx + 1}`,
    registeredEquipment: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  }));

describe('V9 Studio AI Briefing Speech & Snapshot Utilities', () => {
  it('generates natural spoken Korean sentences without developer math symbols across all 5 acts', () => {
    const telemetry = computeAetherPhysicsTelemetry({
      managedSites: makeSites(),
      selectedSiteId: '',
      weatherBySiteId: {},
      equipmentReports: [],
      investigations: [],
      pipelineCases: [],
      orbitLayer: 'structural',
    });
    const scripts = buildExecutiveBriefingScript(telemetry, '10대 골조');
    for (const id of [0, 1, 2, 3, 4] as const) {
      const text = scripts[id].spokenText;
      expect(text.length).toBeGreaterThan(20);
      expect(text).not.toContain('->');
      expect(text).not.toContain('tanh');
      expect(text).not.toContain('rad/s');
      expect(text).not.toContain('≥');
      expect(text).not.toContain('#0');
      expect(text).not.toContain('m/s');
    }

    // Active VETO alert must also speak natural Korean ("초속 16.4미터") without "m/s" or "≥"
    const vetoTelemetry = computeAetherPhysicsTelemetry({
      managedSites: makeSites(),
      selectedSiteId: '',
      weatherBySiteId: {
        'SITE-02-GANGFORM': {
          regionCode: 'pyeongtaek-godeok',
          regionLabel: '경기 평택시 고덕동',
          regionShortLabel: '평택 고덕',
          observedAtIso: '2026-12-08T00:00:00Z',
          fetchedAtMs: 0,
          temperatureC: 6,
          apparentTempC: 4,
          precipitationMm: 0,
          snowfallCm: 0,
          windSpeedMs: 11,
          windGustMs: 16.4,
          weatherCode: 1,
          weatherIcon: '🌤️',
          weatherLabel: '강풍',
          source: 'open_meteo_live',
          risk: {
            level: 'stop_work',
            badgeText: '강풍 경보',
            headline: '강풍 주의',
            recommendedAction: '인양 중지',
            processAdvisories: [],
          },
        },
      },
      equipmentReports: [],
      investigations: [],
      pipelineCases: [],
      orbitLayer: 'structural',
    });
    const vetoScripts = buildExecutiveBriefingScript(vetoTelemetry, '10대 골조');
    expect(vetoScripts[0].spokenText).toContain('초속 16.4미터');
    expect(vetoScripts[0].spokenText).not.toContain('m/s');
    expect(vetoScripts[0].spokenText).not.toContain('≥');
  });

  it('decodes base64 24kHz signed 16-bit PCM correctly into Web AudioBuffer samples', async () => {
    const sampleData = new Int16Array([0, 16384, -16384, 32767]);
    const bytes = new Uint8Array(sampleData.buffer);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    const b64 = btoa(binary);

    const writtenChannel = new Float32Array(4);
    const fakeCtx = {
      createBuffer: vi.fn(() => ({
        getChannelData: () => writtenChannel,
      })),
    } as unknown as AudioContext;

    await decodePcm16ToAudioBuffer(fakeCtx, b64, 'audio/L16;codec=pcm;rate=24000');
    expect(writtenChannel[0]).toBeCloseTo(0, 4);
    expect(writtenChannel[1]).toBeCloseTo(0.5, 4);
    expect(writtenChannel[2]).toBeCloseTo(-0.5, 4);
    expect(writtenChannel[3]).toBeGreaterThan(0.99);
  });

  it('falls back cleanly to silent subtitle_only mode when audioEnabled is false and resets voiceEnergy', () => {
    vi.useFakeTimers();
    const modes: string[] = [];
    const energies: number[] = [];
    let doneCount = 0;

    const handle = playExecutiveBriefingLine({
      text: '안전 브리핑 테스트',
      voiceName: 'Charon',
      audioEnabled: false,
      durationFallbackMs: 2500,
      onMode: m => modes.push(m),
      onVoiceEnergy: e => energies.push(e),
      onDone: () => {
        doneCount += 1;
      },
    });

    expect(modes).toEqual(['subtitle_only']);
    expect(energies).toEqual([0]);
    vi.advanceTimersByTime(2500);
    expect(doneCount).toBe(1);
    handle.cancel();
    vi.useRealTimers();
  });

  it('safely returns null for composeAetherExecutiveSnapshot in non-DOM test runtime', async () => {
    const telemetry = computeAetherPhysicsTelemetry({
      managedSites: makeSites(),
      selectedSiteId: '',
      weatherBySiteId: {},
      equipmentReports: [],
      investigations: [],
      pipelineCases: [],
      orbitLayer: 'cycle',
    });
    const out = await composeAetherExecutiveSnapshot({
      webglDataUrl: null,
      telemetry,
      activeAct: 0,
      scopeTitle: '전사 통합 궤도',
      clockLabel: '09:00:00 KST',
    });
    expect(out === null || out.startsWith('data:image/png')).toBe(true);
  });
});

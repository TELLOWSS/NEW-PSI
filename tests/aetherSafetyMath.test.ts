import { describe, expect, it } from 'vitest';
import { buildOrbOperations, isCurrentWeather } from '../utils/aetherOperations';
import { buildExecutiveBriefingScript } from '../utils/aetherBriefingVoice';
import { WEATHER_CACHE_TTL_MS } from '../utils/siteWeatherService';
import {
  buildAetherReplayFrames,
  computeAetherPhysicsTelemetry,
  computeConcreteCureDeltaC,
  computeWindDynamicPressurePa,
  softTanhBarScale,
  type AetherMathInput,
} from '../utils/aetherSafetyMath';
import type { NexusEquipmentPhotoSubmission } from '../utils/nexusEquipmentPhotoReport';
import type { NexusAiInvestigationRecord } from '../utils/nexusHqCommandLoop';
import type { NexusPipelineCase } from '../utils/nexusQuickPipeline';
import { DEFAULT_NEXUS_SITE_SEEDS, type NexusManagedSite } from '../utils/nexusSiteRegistry';
import type { SiteWeatherSnapshot } from '../utils/siteWeatherService';

const makeSites = (): NexusManagedSite[] =>
  DEFAULT_NEXUS_SITE_SEEDS.map((s, idx) => ({
    ...s,
    managerName: `매니저${idx + 1}`,
    registeredEquipment: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  }));

const makeWeather = (gust: number, temp = 15, precip = 0): SiteWeatherSnapshot => ({
  regionCode: 'yongin-cheoin',
  regionLabel: '경기 용인시 처인구',
  regionShortLabel: '용인 처인구',
  observedAtIso: '2026-12-08T00:00:00Z',
  fetchedAtMs: 0,
  temperatureC: temp,
  apparentTempC: temp,
  precipitationMm: precip,
  snowfallCm: 0,
  windSpeedMs: gust * 0.75,
  windGustMs: gust,
  weatherCode: 0,
  weatherIcon: '🌤️',
  weatherLabel: '맑음',
  risk: {
    level: gust >= 15 ? 'stop_work' : gust >= 10 ? 'caution' : 'safe',
    badgeText: gust >= 15 ? '작업중지' : gust >= 10 ? '강풍주의' : '양호',
    headline: '기상 상태',
    recommendedAction: '점검',
    processAdvisories: [],
  },
  source: 'open_meteo_live',
});

const makePhoto = (
  id: string,
  status: NexusEquipmentPhotoSubmission['status'],
  nodeIdx = '09',
  createdAt = '2026-12-08T00:00:00Z',
): NexusEquipmentPhotoSubmission => ({
  submissionId: id,
  createdAt,
  updatedAt: createdAt,
  siteId: 'SITE-01-SUBRC',
  siteName: '제1현장 지하 2층 RC구간',
  equipmentType: 'tower_crane',
  equipmentLabel: '타워크레인',
  workActivity: '양중',
  inspectionPointSummary: '샤클 점검',
  photoName: 'test.jpg',
  photoDataUrl: 'data:image/png;base64,',
  uploadedBy: '최현장',
  structuralNodeIndex: nodeIdx,
  status,
});

const makeCase = (
  id: string,
  status: NexusPipelineCase['status'],
  stopWorkFlag = false,
): NexusPipelineCase => ({
  caseId: id,
  siteId: 'SITE-01-SUBRC',
  createdAt: '2026-12-08T00:00:00Z',
  updatedAt: '2026-12-08T00:00:00Z',
  locationLabel: '제1현장 B2',
  observationNote: '점검',
  zoneAxis: 'substructure_rc',
  processAxis: 'formwork_general',
  hazardEquipmentAxis: 'opening_edge',
  structuralNodeIndex: '09',
  moduleNodeIndex: '03',
  cycleNodeIndex: '01',
  matchedCaseCode: 'CASE-01',
  matchedCaseTitle: '합벽 점검',
  actionTitle: '조치',
  assignee: '김담당',
  dueDate: '2026-12-10',
  handoverShift: '주간',
  handoverNote: '인계',
  stopWorkFlag,
  status,
  source: 'safety-nexus-quick',
});

const makeInv = (
  id: string,
  status: NexusAiInvestigationRecord['status'],
): NexusAiInvestigationRecord => ({
  investigationId: id,
  siteId: 'SITE-02-GANGFORM',
  createdAt: '2026-12-08T00:00:00Z',
  updatedAt: '2026-12-08T00:00:00Z',
  siteName: '제2현장',
  incidentTitle: '아차사고',
  rawSummary: '요약',
  zoneAxis: 'superstructure_std',
  processAxis: 'gangform',
  hazardEquipmentAxis: 'tower_crane_rigging',
  structuralNodeIndex: '03',
  hazardMechanism: '추락',
  matchedReferenceCode: 'REF-1',
  sixW: { when: '', where: '', who: '', what: '', how: '', why: '' },
  timeline: [],
  directCause: '',
  contributingFactor: '',
  rootCause: '',
  preventiveMeasureDraft: '',
  authorLabel: '현장',
  status,
});

describe('Pure Orb operations', () => {
  it('keeps open, stopped and closed records separate, with oldest pending photo first', () => {
    const photos = [
      makePhoto('new', 'submitted_to_hq', '03', '2026-12-09T10:00:00Z'),
      makePhoto('old', 'submitted_to_hq'),
      makePhoto('done', 'hq_verified_for_ceo'),
    ];
    const cases = [
      makeCase('closed', 'closed', true), makeCase('stop', 'action_required', true),
      makeCase('handover', 'handover_pending'), makeCase('recheck', 'recheck_pending'),
    ];
    const ops = buildOrbOperations(photos, [makeInv('done', 'hq_approved_propagated'),
      makeInv('revise', 'revision_requested')], cases, makeSites(), {
      'SITE-02-GANGFORM': makeWeather(16), 'SITE-01-SUBRC': makeWeather(10),
    });
    expect(ops.stopped.map(c => c.caseId)).toEqual(['stop']);
    expect(ops.actions.map(c => c.caseId)).toEqual(['handover', 'recheck']);
    expect(ops.reviews.map(i => i.investigationId)).toEqual(['revise']);
    expect(ops.history).toHaveLength(1);
    expect(ops.closed.map(c => c.caseId)).toEqual(['closed']);
    expect(ops.working.map(c => c.caseId)).toEqual(['stop', 'handover']);
    expect(ops.recheck.map(c => c.caseId)).toEqual(['recheck']);
    expect(ops.verified.map(p => p.submissionId)).toEqual(['done']);
    expect(ops.pending.map(p => p.submissionId)).toEqual(['old', 'new']);
    expect(photos[0].submissionId).toBe('new');
    expect(ops.alerts[0].siteId).toBe('SITE-02-GANGFORM');
    expect(ops.missing).toHaveLength(1);
    expect(ops.priorities.map(p => p.filter || p.portal)).toEqual([
      'stopped', 'weather', 'investigations', 'actions', 'photo', 'weather',
    ]);
  });

  it('rejects expired and offline weather and avoids speaking a fabricated wind speed', () => {
    const w = makeWeather(0);
    expect(isCurrentWeather(w, WEATHER_CACHE_TTL_MS - 1)).toBe(true);
    expect(isCurrentWeather(w, WEATHER_CACHE_TTL_MS)).toBe(false);
    const offline = { ...w, source: 'offline_fallback' as const };
    expect(isCurrentWeather(offline, 1)).toBe(false);
    const math = computeAetherPhysicsTelemetry({
      managedSites: makeSites(), selectedSiteId: '', weatherBySiteId: { 'SITE-01-SUBRC': offline },
      equipmentReports: [], investigations: [], pipelineCases: [], orbitLayer: 'cycle',
    });
    expect(math.missingWeatherCount).toBe(3);
    expect(math.closureRatePct).toBeNull();
    expect(buildExecutiveBriefingScript(math)[4].spokenText).toContain('기록이 없습니다');
    expect(buildExecutiveBriefingScript(math)[3].spokenText).not.toContain('초속');
  });

  it('only applies simulations to the selected site, even with conflicting free text', () => {
    const managedSites = makeSites();
    const [first, second] = managedSites;
    const other = { ...makePhoto('other', 'submitted_to_hq'), siteId: second.siteId };
    const baseline: AetherMathInput = {
      managedSites, selectedSiteId: first.siteId, orbitLayer: 'cycle',
      weatherBySiteId: { [first.siteId]: makeWeather(7), [second.siteId]: makeWeather(9) },
      equipmentReports: [makePhoto('mine', 'submitted_to_hq'), other],
      investigations: [], pipelineCases: [{ ...makeCase('other', 'action_required', true), siteId: second.siteId }],
    };
    const live = computeAetherPhysicsTelemetry(baseline);
    expect(live.pendingPhotoCount).toBe(1);
    expect(live.vetoTriggered).toBe(false);
    const sim = computeAetherPhysicsTelemetry({
      ...baseline, whatIf: { approveAllPhotos: true, clearStopWork: true, windGustDeltaMs: 4 },
    });
    expect(sim.pendingPhotoCount).toBe(0);
    expect(sim.peakWindGustMs).toBe(11);
    expect(sim.rankedSites.find(s => s.siteId === second.siteId)).toEqual(
      live.rankedSites.find(s => s.siteId === second.siteId),
    );
    expect(computeAetherPhysicsTelemetry({ ...baseline, selectedSiteId: 'archived' }).pendingPhotoCount).toBe(0);
  });
});

describe('V7 Mathematical Aether Safety Physics Engine', () => {
  it('computes aerodynamic wind pressure quadratically (0.5 * rho * v^2) and concrete curing deltaT', () => {
    const q10 = computeWindDynamicPressurePa(10);
    const q14 = computeWindDynamicPressurePa(14);
    expect(q10).toBeCloseTo(61.25, 2);
    // 14^2 / 10^2 = 1.96x pressure amplification
    expect(q14 / q10).toBeCloseTo(1.96, 2);
    expect(computeWindDynamicPressurePa(-3)).toBe(0);

    expect(computeConcreteCureDeltaC(-2)).toBe(6);
    expect(computeConcreteCureDeltaC(18)).toBe(0);
    expect(computeConcreteCureDeltaC(35)).toBe(3);
  });

  it('reduces bar load, risk entropy, and increases safety index when pending equipment photos are approved', () => {
    const sites = makeSites();
    const nowMs = Date.parse('2026-12-08T10:00:00Z');
    const baseInput: AetherMathInput = {
      managedSites: sites,
      selectedSiteId: '',
      weatherBySiteId: {
        'SITE-01-SUBRC': makeWeather(6),
        'SITE-02-GANGFORM': makeWeather(12),
        'SITE-03-SHORING': makeWeather(5),
      },
      equipmentReports: [
        makePhoto('P1', 'submitted_to_hq', '09', '2026-12-08T00:00:00Z'),
        makePhoto('P2', 'submitted_to_hq', '09', '2026-12-08T02:00:00Z'),
      ],
      investigations: [],
      pipelineCases: [],
      orbitLayer: 'structural',
      nowMs,
    };

    const before = computeAetherPhysicsTelemetry(baseInput);
    const after = computeAetherPhysicsTelemetry({
      ...baseInput,
      equipmentReports: [
        makePhoto('P1', 'hq_verified_for_ceo', '09', '2026-12-08T00:00:00Z'),
        makePhoto('P2', 'hq_verified_for_ceo', '09', '2026-12-08T02:00:00Z'),
      ],
    });

    expect(before.pendingPhotoCount).toBe(2);
    expect(after.pendingPhotoCount).toBe(0);
    expect(after.totalPhotoLoadSum).toBeLessThan(before.totalPhotoLoadSum);
    expect(after.entropy).toBeLessThan(before.entropy);
    expect(after.safetyIndex).toBeGreaterThan(before.safetyIndex);
    expect(after.gpu.spinSpeed).toBeLessThan(before.gpu.spinSpeed);
  });

  it('adapts Act 2 spectrum channel count (5 / 6 / 10) and tightens spiral spread when cases close', () => {
    const sites = makeSites();
    const common: Omit<AetherMathInput, 'orbitLayer'> = {
      managedSites: sites,
      selectedSiteId: '',
      weatherBySiteId: { 'SITE-01-SUBRC': makeWeather(5) },
      equipmentReports: [],
      investigations: [makeInv('I1', 'ai_draft_pending_hq')],
      pipelineCases: [makeCase('C1', 'action_required', true), makeCase('C2', 'closed', false)],
      nowMs: Date.parse('2026-12-08T06:00:00Z'),
    };

    const mCycle = computeAetherPhysicsTelemetry({ ...common, orbitLayer: 'cycle' });
    const mModules = computeAetherPhysicsTelemetry({ ...common, orbitLayer: 'modules' });
    const mStruct = computeAetherPhysicsTelemetry({ ...common, orbitLayer: 'structural' });

    expect(mCycle.closureRatePct).toBe(50);
    expect(buildExecutiveBriefingScript(mCycle)[2].spokenText).toContain('작업중지 1건, 사고조사 1건');
    expect(mCycle.gpu.layerChannels).toBe(5);
    expect(mModules.gpu.layerChannels).toBe(6);
    expect(mStruct.gpu.layerChannels).toBe(10);
    expect(mStruct.spectrum8).toHaveLength(8);
    expect(mStruct.actReadouts[2].summary).toContain('SPECTRUM M=10');

    const resolved = computeAetherPhysicsTelemetry({
      ...common,
      orbitLayer: 'structural',
      investigations: [makeInv('I1', 'hq_approved_propagated')],
      pipelineCases: [makeCase('C1', 'closed', false), makeCase('C2', 'closed', false)],
    });

    expect(resolved.closureRatePct).toBe(100);
    expect(resolved.gpu.vortexSpread).toBeLessThan(mStruct.gpu.vortexSpread);
  });

  it('enforces V8 Legal Veto Ceiling (stopWork>=1 or gust>=15 => entropy>=0.52 & PSI<=48) and Bayesian photo smoothing', () => {
    const sites = makeSites();
    const calmZeroPhoto = computeAetherPhysicsTelemetry({
      managedSites: sites,
      selectedSiteId: '',
      weatherBySiteId: {
        'SITE-01-SUBRC': makeWeather(5),
        'SITE-02-GANGFORM': makeWeather(5),
        'SITE-03-SHORING': makeWeather(5),
      },
      equipmentReports: [],
      investigations: [],
      pipelineCases: [],
      orbitLayer: 'structural',
    });

    expect(calmZeroPhoto.vetoTriggered).toBe(false);
    expect(calmZeroPhoto.photoUnreported).toBe(true);
    expect(calmZeroPhoto.bayesianPhotoPendingRatio).toBe(0.35);

    const stopWorkVeto = computeAetherPhysicsTelemetry({
      managedSites: sites,
      selectedSiteId: '',
      weatherBySiteId: {
        'SITE-01-SUBRC': makeWeather(5),
        'SITE-02-GANGFORM': makeWeather(5),
        'SITE-03-SHORING': makeWeather(5),
      },
      equipmentReports: [],
      investigations: [],
      pipelineCases: [makeCase('C1', 'action_required', true)],
      orbitLayer: 'structural',
    });

    expect(stopWorkVeto.vetoTriggered).toBe(true);
    expect(stopWorkVeto.entropy).toBeGreaterThanOrEqual(0.52);
    expect(stopWorkVeto.safetyIndex).toBeLessThanOrEqual(48.0);
    expect(stopWorkVeto.urgentLock.active).toBe(true);
    expect(stopWorkVeto.urgentLock.reasonCode).toBe('STOP_WORK');
    expect(stopWorkVeto.urgentLock.recommendedAct).toBe(4);

    const windVeto = computeAetherPhysicsTelemetry({
      managedSites: sites,
      selectedSiteId: '',
      weatherBySiteId: {
        'SITE-01-SUBRC': makeWeather(16.2),
      },
      equipmentReports: [makePhoto('P1', 'hq_verified_for_ceo', '09', '2026-12-08T00:00:00Z')],
      investigations: [],
      pipelineCases: [],
      orbitLayer: 'structural',
    });
    expect(windVeto.vetoTriggered).toBe(true);
    expect(windVeto.safetyIndex).toBeLessThanOrEqual(48.0);
    expect(windVeto.urgentLock.recommendedAct).toBe(3);
  });

  it('keeps Soft-Tanh bar loads strictly below 0.96 under extreme multi-alert stress and supports non-destructive What-If & 24H Replay', () => {
    const sites = makeSites();
    const extremeReports = Array.from({ length: 12 }, (_, idx) =>
      makePhoto(`P${idx}`, 'submitted_to_hq', idx % 2 === 0 ? '09' : '10', '2026-12-07T00:00:00Z'),
    );
    const originalStopCases = [makeCase('STOP-1', 'action_required', true)];
    const baseInput: AetherMathInput = {
      managedSites: sites,
      selectedSiteId: '',
      weatherBySiteId: {
        'SITE-01-SUBRC': makeWeather(22, -4, 15),
        'SITE-02-GANGFORM': makeWeather(20, -3, 12),
      },
      equipmentReports: extremeReports,
      investigations: [makeInv('I1', 'ai_draft_pending_hq')],
      pipelineCases: originalStopCases,
      orbitLayer: 'structural',
      nowMs: Date.parse('2026-12-08T12:00:00Z'),
    };

    const extreme = computeAetherPhysicsTelemetry(baseInput);
    expect(extreme.barLoads.every(v => v >= 0.18 && v <= 0.96001)).toBe(true);
    expect(softTanhBarScale(999)).toBeLessThanOrEqual(0.96);

    const sim = computeAetherPhysicsTelemetry({
      ...baseInput,
      whatIf: { windGustDeltaMs: 4, approveAllPhotos: true, clearStopWork: true },
    });
    expect(sim.whatIfApplied).toBe(true);
    expect(sim.pendingPhotoCount).toBe(0);
    expect(originalStopCases[0].stopWorkFlag).toBe(true);
    expect(extremeReports[0].status).toBe('submitted_to_hq');

    const replay = buildAetherReplayFrames(baseInput);
    expect(replay).toHaveLength(6);
    expect(replay[5].telemetry.safetyIndex).toBe(extreme.safetyIndex);
  });

  it('holds all V8 physics and Legal Veto invariants across 10,000 randomized Monte Carlo trials', () => {
    const sites = makeSites();
    const nowMs = Date.parse('2026-12-08T10:00:00Z');
    const pendingPool = Array.from({ length: 8 }, (_, i) =>
      makePhoto(`MC-P-${i}`, 'submitted_to_hq', '09', '2026-12-08T08:00:00Z'),
    );
    const approvedPool = Array.from({ length: 8 }, (_, i) =>
      makePhoto(`MC-A-${i}`, 'hq_verified_for_ceo', '09', '2026-12-08T08:00:00Z'),
    );
    const invPool = [makeInv('I-MC', 'ai_draft_pending_hq')] as const;
    const stopPool = [makeCase('C-MC', 'action_required', true)] as const;
    const emptyInvs: ReturnType<typeof makeInv>[] = [];
    const emptyCases: ReturnType<typeof makeCase>[] = [];
    const w0 = makeWeather(0);
    const w1 = makeWeather(0);
    const weatherMap = { 'SITE-01-SUBRC': w0, 'SITE-02-GANGFORM': w1 };

    let seed = 424242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    let violations = 0;
    let firstViolation = '';

    for (let trial = 0; trial < 10_000; trial++) {
      const gust0 = rand() * 24;
      const gust1 = rand() * 20;
      w0.windGustMs = gust0;
      w0.temperatureC = 10 + rand() * 15;
      w0.precipitationMm = rand() * 8;
      w1.windGustMs = gust1;
      w1.temperatureC = 10 + rand() * 15;
      w1.precipitationMm = rand() * 8;

      const count = Math.floor(rand() * 8);
      const useApproved = rand() >= 0.7;
      const stopFlag = rand() < 0.25;
      const reports = count === 0 ? emptyInvs as never : (useApproved ? approvedPool : pendingPool).slice(0, count);

      const res = computeAetherPhysicsTelemetry({
        managedSites: sites,
        selectedSiteId: '',
        weatherBySiteId: weatherMap,
        equipmentReports: count === 0 ? [] : reports,
        investigations: rand() < 0.3 ? invPool : emptyInvs,
        pipelineCases: stopFlag ? stopPool : emptyCases,
        orbitLayer: trial % 3 === 0 ? 'cycle' : trial % 3 === 1 ? 'modules' : 'structural',
        nowMs,
      });

      if (res.safetyIndex < 0 || res.safetyIndex > 100 || res.entropy < 0 || res.entropy > 1) {
        violations++;
        if (!firstViolation) firstViolation = `bounds trial=${trial}: S=${res.safetyIndex}, R=${res.entropy}`;
      }
      for (let bIdx = 0; bIdx < res.barLoads.length; bIdx++) {
        const b = res.barLoads[bIdx];
        if (b < 0.18 || b > 0.96001) {
          violations++;
          if (!firstViolation) firstViolation = `bar trial=${trial}: b=${b}`;
        }
      }
      if (stopFlag || Math.max(gust0, gust1, 4.2) >= 15.0) {
        if (!res.vetoTriggered || res.safetyIndex > 48.0 || res.entropy < 0.52) {
          violations++;
          if (!firstViolation) firstViolation = `veto trial=${trial}: S=${res.safetyIndex}, R=${res.entropy}`;
        }
      }
    }

    expect(firstViolation).toBe('');
    expect(violations).toBe(0);
  }, 20_000);
});

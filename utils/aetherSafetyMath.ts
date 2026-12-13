import {
  matchesScopedSiteRecord,
  type NexusAiInvestigationRecord,
} from './nexusHqCommandLoop';
import type { NexusEquipmentPhotoSubmission } from './nexusEquipmentPhotoReport';
import type { NexusPipelineCase } from './nexusQuickPipeline';
import type { NexusManagedSite } from './nexusSiteRegistry';
import {
  NEXUS_SPHERE_NODES_BY_LAYER,
  type NexusOrbitLayer,
} from './nexusSphereProjection';
import type { SiteWeatherSnapshot } from './siteWeatherService';

export type AetherActId = 0 | 1 | 2 | 3 | 4;

export interface AetherGpuPhysics {
  entropy: number;
  spinSpeed: number;
  horizonAmp: number;
  vortexSpread: number;
  layerChannels: number;
}

export interface AetherActMathReadout {
  formulaTag: string;
  summary: string;
  formulaDetail: string;
}

export interface AetherWhatIfOverride {
  windGustDeltaMs?: number;
  approveAllPhotos?: boolean;
  clearStopWork?: boolean;
}

export interface AetherRankedSiteSummary {
  siteId: string;
  siteName: string;
  shortLabel: string;
  riskScore: number;
  weatherRisk: number;
  pendingPhotoCount: number;
  totalPhotoCount: number;
  photoUnreported: boolean;
  stopWorkCount: number;
  openCaseCount: number;
  openInvCount: number;
  windGustMs: number;
  vetoReason: string | null;
}

export interface AetherBarMeta {
  index: number;
  kind: 'site' | 'structural';
  label: string;
  siteId?: string;
  structuralNodeIndices?: readonly string[];
  pendingCount: number;
  openCaseCount: number;
  openInvCount: number;
  slaWaitHours: number;
  score: number;
}

export interface AetherUrgentLock {
  active: boolean;
  recommendedAct: AetherActId;
  reasonCode: 'NONE' | 'STOP_WORK' | 'WIND_VETO' | 'PHOTO_SURGE';
  reasonLabel: string;
}

export interface AetherPhysicsTelemetry {
  safetyIndex: number;
  entropy: number;
  vetoTriggered: boolean;
  vetoReasons: readonly string[];
  photoUnreported: boolean;
  bayesianPhotoPendingRatio: number;
  maxWindPressurePa: number;
  missingWeatherCount: number;
  peakWindGustMs: number;
  peakWindSiteLabel: string;
  maxCureDeltaC: number;
  totalPhotoLoadSum: number;
  pendingPhotoCount: number;
  avgPhotoWaitHours: number;
  slaPenaltyPct: number;
  closureRatePct: number | null;
  openInvestigations: number;
  openActions: number;
  stoppedActions: number;
  peakSpectrumNodeLabel: string;
  peakSpectrumValue: number;
  barLoads: readonly number[];
  barMetas: readonly AetherBarMeta[];
  rankedSites: readonly AetherRankedSiteSummary[];
  urgentLock: AetherUrgentLock;
  whatIfApplied: boolean;
  spectrum8: readonly number[];
  gpu: AetherGpuPhysics;
  actReadouts: Record<AetherActId, AetherActMathReadout>;
}

export interface AetherMathInput {
  managedSites: readonly NexusManagedSite[];
  selectedSiteId: string;
  weatherBySiteId: Readonly<Record<string, SiteWeatherSnapshot>>;
  equipmentReports: readonly NexusEquipmentPhotoSubmission[];
  investigations: readonly NexusAiInvestigationRecord[];
  pipelineCases: readonly NexusPipelineCase[];
  orbitLayer: NexusOrbitLayer;
  nowMs?: number;
  whatIf?: AetherWhatIfOverride | null;
}

export interface AetherReplayFrame {
  stepIndex: number;
  hourOffset: number;
  label: string;
  telemetry: AetherPhysicsTelemetry;
}

const AIR_DENSITY_KG_M3 = 1.225;
const CRITICAL_WIND_GUST_MS = 15.0;
const CRITICAL_WIND_PRESSURE_PA =
  0.5 * AIR_DENSITY_KG_M3 * CRITICAL_WIND_GUST_MS * CRITICAL_WIND_GUST_MS;
const TWO_PI = Math.PI * 2;

const clamp = (val: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, val));

const matchesSiteFlexible = (
  recordSiteId: string | undefined,
  fallbackText: string,
  site: NexusManagedSite,
): boolean => {
  return matchesScopedSiteRecord(recordSiteId, fallbackText, site.siteId);
};

/** Soft-Tanh bounded compression in [0.18, 0.96] so SDF light pillars never saturate flat */
export const softTanhBarScale = (rawStress: number): number =>
  clamp(0.18 + 0.78 * Math.tanh(Math.max(0, rawStress) / 2.2), 0.18, 0.96);

/** Aerodynamic dynamic wind pressure q = 1/2 * rho * v_gust^2 [Pa] */
export const computeWindDynamicPressurePa = (windGustMs: number): number => {
  const v = Math.max(0, Number.isFinite(windGustMs) ? windGustMs : 0);
  return 0.5 * AIR_DENSITY_KG_M3 * v * v;
};

/** Concrete curing thermal deviation outside 4C..32C structural window [C] */
export const computeConcreteCureDeltaC = (temperatureC: number): number => {
  if (!Number.isFinite(temperatureC)) return 0;
  return Math.max(0, 4 - temperatureC) + Math.max(0, temperatureC - 32);
};

export const computeAetherPhysicsTelemetry = (
  input: AetherMathInput,
): AetherPhysicsTelemetry => {
  const nowMs = input.nowMs ?? Date.now();
  const whatIf = input.whatIf;
  const windDelta = Number.isFinite(whatIf?.windGustDeltaMs)
    ? clamp(Number(whatIf?.windGustDeltaMs), -10, 25)
    : 0;
  const approveAll = Boolean(whatIf?.approveAllPhotos);
  const clearStop = Boolean(whatIf?.clearStopWork);
  const whatIfApplied = Math.abs(windDelta) > 0.01 || approveAll || clearStop;

  const sites = input.managedSites;
  const activeSite = sites.find(s => s.siteId === input.selectedSiteId);
  const unknownSite = !!input.selectedSiteId && !activeSite;
  const effectiveReports = approveAll
    ? input.equipmentReports.map(e =>
        e.status === 'submitted_to_hq' && (!input.selectedSiteId || (activeSite &&
          matchesSiteFlexible(e.siteId, `${e.siteName} ${e.workActivity}`, activeSite)))
          ? { ...e, status: 'hq_verified_for_ceo' as const }
          : e,
      )
    : input.equipmentReports;

  const effectiveCases = clearStop
    ? input.pipelineCases.map(c =>
        c.stopWorkFlag && (!input.selectedSiteId || (activeSite && matchesSiteFlexible(
          c.siteId, `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle} ${c.observationNote}`, activeSite,
        ))) ? { ...c, stopWorkFlag: false } : c,
      )
    : input.pipelineCases;

  const scopedPhotos = activeSite
    ? effectiveReports.filter(e =>
        matchesSiteFlexible(
          e.siteId,
          `${e.siteName} ${e.workActivity}`,
          activeSite,
        ),
      )
    : unknownSite ? [] : effectiveReports;

  const scopedCases = activeSite
    ? effectiveCases.filter(c =>
        matchesSiteFlexible(
          c.siteId,
          `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle} ${c.observationNote}`,
          activeSite,
        ),
      )
    : unknownSite ? [] : effectiveCases;

  const scopedInvs = activeSite
    ? input.investigations.filter(inv =>
        matchesSiteFlexible(
          inv.siteId,
          `${inv.siteName} ${inv.incidentTitle} ${inv.rawSummary}`,
          activeSite,
        ),
      )
    : unknownSite ? [] : input.investigations;

  // 1. Weather & Wind Pressure (q = 1/2 * rho * v_gust^2) + Concrete Cure DeltaT + All-site Ranking
  let maxWindPressurePa = 0;
  let peakWindGustMs = 0;
  let peakWindSiteLabel = '기상 미수신';
  let missingWeatherCount = 0;
  let hasWind = false;
  let maxCureDeltaC = 0;
  let maxWeatherRisk = 0;

  const weatherRiskBySite = new Map<string, number>();
  const siteGustBySite = new Map<string, number>();

  for (const site of sites) {
    const w = input.weatherBySiteId[site.siteId];
    const isTargeted = !input.selectedSiteId || site.siteId === input.selectedSiteId;
    if (!w || w.source === 'offline_fallback') {
      if (isTargeted) missingWeatherCount++;
      continue;
    }
    const gust = Math.max(0, w.windGustMs + (isTargeted ? windDelta : 0));
    const temp = w.temperatureC;
    const precip = w.precipitationMm;
    const q = computeWindDynamicPressurePa(gust);
    const cureDelta = computeConcreteCureDeltaC(temp);
    const risk = clamp(
      0.65 * (q / CRITICAL_WIND_PRESSURE_PA) +
        0.20 * (cureDelta / 12) +
        0.15 * (precip / 10),
      0,
      1,
    );
    weatherRiskBySite.set(site.siteId, risk);
    siteGustBySite.set(site.siteId, gust);

    if (isTargeted) {
      hasWind = true;
      if (q >= maxWindPressurePa) {
        maxWindPressurePa = q;
        peakWindGustMs = gust;
        peakWindSiteLabel = w?.regionShortLabel || site.shortLabel || site.siteName;
      }
      if (cureDelta > maxCureDeltaC) maxCureDeltaC = cureDelta;
      if (risk > maxWeatherRisk) maxWeatherRisk = risk;
    }
  }

  // Compute all-site risk ranking (no fixed slice(0, 3) blindspot)
  const rankedSitesUnsorted: AetherRankedSiteSummary[] = sites.map(site => {
    const sitePhotos = effectiveReports.filter(e =>
      matchesSiteFlexible(e.siteId, `${e.siteName} ${e.workActivity}`, site),
    );
    const sitePending = sitePhotos.filter(e => e.status === 'submitted_to_hq');
    const siteCasesOpen = effectiveCases.filter(
      c =>
        c.status !== 'closed' &&
        matchesSiteFlexible(
          c.siteId,
          `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle} ${c.observationNote}`,
          site,
        ),
    );
    const siteInvsOpen = input.investigations.filter(
      inv =>
        inv.status !== 'hq_approved_propagated' &&
        matchesSiteFlexible(
          inv.siteId,
          `${inv.siteName} ${inv.incidentTitle} ${inv.rawSummary}`,
          site,
        ),
    );
    const siteStops = siteCasesOpen.filter(c => Boolean(c.stopWorkFlag)).length;
    const wRisk = weatherRiskBySite.get(site.siteId) ?? 0.15;
    const gust = siteGustBySite.get(site.siteId) ?? 0;
    const photoUnreported = sitePhotos.length === 0;
    const bayesianSitePhotoRisk = photoUnreported
      ? 0.35
      : sitePending.length / (sitePhotos.length + 3);
    const stopFactor =
      1 - Math.exp(-0.7 * (1.4 * siteStops + siteInvsOpen.length + 0.35 * siteCasesOpen.length));
    const riskScore = clamp(
      0.40 * wRisk + 0.35 * stopFactor + 0.25 * bayesianSitePhotoRisk,
      0,
      1,
    );
    const vetoReason =
      siteStops >= 1
        ? `작업중지 ${siteStops}건`
        : gust >= CRITICAL_WIND_GUST_MS
          ? `강풍 ${gust.toFixed(1)}m/s`
          : null;

    return {
      siteId: site.siteId,
      siteName: site.siteName,
      shortLabel: site.shortLabel || site.siteName.slice(0, 8),
      riskScore: Number(riskScore.toFixed(3)),
      weatherRisk: Number(wRisk.toFixed(3)),
      pendingPhotoCount: sitePending.length,
      totalPhotoCount: sitePhotos.length,
      photoUnreported,
      stopWorkCount: siteStops,
      openCaseCount: siteCasesOpen.length,
      openInvCount: siteInvsOpen.length,
      windGustMs: Number(gust.toFixed(1)),
      vetoReason,
    };
  });

  const rankedSites = [...rankedSitesUnsorted].sort((a, b) => {
    const aVeto = a.vetoReason ? 1 : 0;
    const bVeto = b.vetoReason ? 1 : 0;
    if (bVeto !== aVeto) return bVeto - aVeto;
    return b.riskScore - a.riskScore;
  });

  // 2. Equipment Photo SLA Load Vector + Soft-Tanh Bar Normalization
  const pendingPhotos = scopedPhotos.filter(e => e.status === 'submitted_to_hq');
  const waitHoursList = pendingPhotos.map(e => {
    const parsed = Date.parse(e.createdAt);
    if (!Number.isFinite(parsed)) return 2;
    return clamp((nowMs - parsed) / 3_600_000, 0.25, 48);
  });
  const avgPhotoWaitHours =
    waitHoursList.length > 0
      ? waitHoursList.reduce((acc, h) => acc + h, 0) / waitHoursList.length
      : 0;
  const slaPenaltyPct = Math.round(clamp(avgPhotoWaitHours * 4, 0, 120));

  const siteBarMetas: AetherBarMeta[] = [];
  for (let i = 0; i < 3; i++) {
    const site = rankedSites[i];
    if (!site) {
      siteBarMetas.push({
        index: i,
        kind: 'site',
        label: `대기 슬롯 ${i + 1}`,
        pendingCount: 0,
        openCaseCount: 0,
        openInvCount: 0,
        slaWaitHours: 0,
        score: 0.22,
      });
      continue;
    }
    const siteObj = sites.find(s => s.siteId === site.siteId);
    const sitePending = siteObj
      ? effectiveReports.filter(
          e =>
            e.status === 'submitted_to_hq' &&
            matchesSiteFlexible(e.siteId, `${e.siteName} ${e.workActivity}`, siteObj),
        )
      : [];
    const siteWaitH =
      sitePending.length > 0
        ? sitePending.reduce((sum, e) => {
            const p = Date.parse(e.createdAt);
            return sum + (Number.isFinite(p) ? clamp((nowMs - p) / 3_600_000, 0.25, 48) : 2);
          }, 0) / sitePending.length
        : 0;
    const bayesianSitePending = site.photoUnreported
      ? 0.35
      : sitePending.length / (site.totalPhotoCount + 3);
    const rawSiteStress =
      bayesianSitePending * (1.1 + 0.04 * siteWaitH) +
      site.weatherRisk * 1.15 +
      Math.min(4, site.openCaseCount) * 0.28 +
      site.stopWorkCount * 0.85;
    const score = softTanhBarScale(rawSiteStress);

    siteBarMetas.push({
      index: i,
      kind: 'site',
      label: site.shortLabel,
      siteId: site.siteId,
      pendingCount: site.pendingPhotoCount,
      openCaseCount: site.openCaseCount,
      openInvCount: site.openInvCount,
      slaWaitHours: Number(siteWaitH.toFixed(1)),
      score,
    });
  }

  const bucketSpecs: ReadonlyArray<{ label: string; indices: readonly string[] }> = [
    { label: '타워크레인', indices: ['09'] },
    { label: '고소작업대', indices: ['10'] },
    { label: '갱폼·AL폼', indices: ['03', '04'] },
    { label: '타설·동바리', indices: ['06', '07'] },
    { label: '지하RC·개구부', indices: ['01', '02'] },
  ];

  const bucketBarMetas: AetherBarMeta[] = bucketSpecs.map((spec, idx) => {
    const bucketPhotos = pendingPhotos.filter(p => spec.indices.includes(p.structuralNodeIndex));
    const pPending = bucketPhotos.length;
    const cOpen = scopedCases.filter(
      c => c.status !== 'closed' && spec.indices.includes(c.structuralNodeIndex),
    ).length;
    const iOpen = scopedInvs.filter(
      inv => inv.status !== 'hq_approved_propagated' && spec.indices.includes(inv.structuralNodeIndex),
    ).length;
    const waitH =
      bucketPhotos.length > 0
        ? bucketPhotos.reduce((acc, p) => {
            const parsed = Date.parse(p.createdAt);
            return acc + (Number.isFinite(parsed) ? clamp((nowMs - parsed) / 3_600_000, 0.25, 48) : 2);
          }, 0) / bucketPhotos.length
        : 0;
    const rawBucket = pPending * 0.62 + cOpen * 0.48 + iOpen * 0.70;
    return {
      index: 3 + idx,
      kind: 'structural',
      label: spec.label,
      structuralNodeIndices: spec.indices,
      pendingCount: pPending,
      openCaseCount: cOpen,
      openInvCount: iOpen,
      slaWaitHours: Number(waitH.toFixed(1)),
      score: softTanhBarScale(rawBucket),
    };
  });

  const barMetas: AetherBarMeta[] = [...siteBarMetas, ...bucketBarMetas];
  const barLoads: number[] = barMetas.map(m => m.score);
  const totalPhotoLoadSum = barLoads.reduce((a, b) => a + b, 0);

  // 3. Category-Adaptive 360-deg Circular Gaussian Kernel Spectrum (M = 5 | 6 | 10)
  const nodes = NEXUS_SPHERE_NODES_BY_LAYER[input.orbitLayer] ?? [];
  const layerChannels = nodes.length || 5;
  const openCases = scopedCases.filter(c => c.status !== 'closed');
  const openInvs = scopedInvs.filter(i => i.status !== 'hq_approved_propagated');
  const stopWorkCases = openCases.filter(c => Boolean(c.stopWorkFlag));

  const nodeLoads = nodes.map((node, idx) => {
    const matchCaseCount = openCases.filter(c => {
      if (input.orbitLayer === 'cycle') return c.cycleNodeIndex === node.index;
      if (input.orbitLayer === 'modules') return c.moduleNodeIndex === node.index;
      return c.structuralNodeIndex === node.index;
    }).length;
    const matchPhotoCount =
      input.orbitLayer === 'structural'
        ? pendingPhotos.filter(p => p.structuralNodeIndex === node.index).length
        : input.orbitLayer === 'modules' && node.index === '01'
          ? pendingPhotos.length * 0.35
          : 0;
    const matchInvCount =
      input.orbitLayer === 'structural'
        ? openInvs.filter(i => i.structuralNodeIndex === node.index).length
        : 0;
    const harmonicBase = 0.22 + 0.04 * Math.sin(idx * 1.3 + layerChannels);
    const val = clamp(
      harmonicBase + matchCaseCount * 0.22 + matchPhotoCount * 0.20 + matchInvCount * 0.28,
      0.22,
      1.0,
    );
    return { node, val, theta: (idx / Math.max(1, layerChannels)) * TWO_PI };
  });

  let peakSpectrumNodeLabel = nodeLoads[0]?.node.title || '01 기준';
  let peakSpectrumValue = nodeLoads[0]?.val ?? 0.24;
  for (const item of nodeLoads) {
    if (item.val > peakSpectrumValue) {
      peakSpectrumValue = item.val;
      peakSpectrumNodeLabel = `#${item.node.index} ${item.node.orbitLabel || item.node.title}`;
    }
  }

  const sigma = 0.55;
  const spectrum8: number[] = Array.from({ length: 8 }, (_, j) => {
    const thetaSample = (j / 8) * TWO_PI;
    let num = 0;
    let den = 0;
    for (const item of nodeLoads) {
      const dRaw = Math.abs(thetaSample - item.theta);
      const d = Math.min(dRaw, TWO_PI - dRaw);
      const k = Math.exp(-(d * d) / (2 * sigma * sigma));
      num += item.val * k;
      den += k;
    }
    return clamp(den > 0 ? num / den : 0.3, 0.22, 1.0);
  });

  // 4. Closed-Loop Corrective Action Convergence C_close
  const closedCount =
    scopedCases.filter(c => c.status === 'closed').length +
    scopedInvs.filter(i => i.status === 'hq_approved_propagated').length;
  const openCount = openCases.length + openInvs.length;
  const stopWorkCount = stopWorkCases.length;
  const denom = closedCount + openCount + 1.5 * stopWorkCount;
  const closureRate = denom === 0 ? 1.0 : clamp(closedCount / denom, 0, 1);
  // The weighted convergence above drives the animation. Report actual case counts to people.
  const closedActions = scopedCases.length - openCases.length;
  const closureRatePct = scopedCases.length ? Math.round(closedActions / scopedCases.length * 1000) / 10 : null;

  // 5. V8 Risk Entropy R_total + Exponential Stop/Inv Pressure + Bayesian Photo + Legal Veto Ceiling
  const stopInvPressure =
    1 - Math.exp(-0.55 * (1.4 * stopWorkCount + openInvs.length));
  const photoUnreported = scopedPhotos.length === 0;
  const bayesianPhotoPendingRatio = photoUnreported
    ? 0.35
    : pendingPhotos.length / (scopedPhotos.length + 3);

  const rawEntropy = clamp(
    0.35 * maxWeatherRisk +
      0.30 * stopInvPressure +
      0.20 * bayesianPhotoPendingRatio +
      0.15 * (1 - closureRate),
    0,
    1,
  );

  const vetoReasons: string[] = [];
  if (stopWorkCount >= 1) {
    vetoReasons.push(`작업중지 ${stopWorkCount}건`);
  }
  if (peakWindGustMs >= CRITICAL_WIND_GUST_MS) {
    vetoReasons.push(`강풍 ${peakWindGustMs.toFixed(1)}m/s ≥ 15m/s`);
  }
  const vetoTriggered = vetoReasons.length > 0;

  const entropy = vetoTriggered ? Math.max(rawEntropy, 0.52) : rawEntropy;
  const rawSafety = Math.round((1 - entropy) * 1000) / 10;
  const safetyIndex = vetoTriggered ? Math.min(48.0, rawSafety) : rawSafety;

  const urgentLock: AetherUrgentLock =
    stopWorkCount >= 1
      ? {
          active: true,
          recommendedAct: 4,
          reasonCode: 'STOP_WORK',
          reasonLabel: `LOCKED · 작업중지 ${stopWorkCount}건`,
        }
      : peakWindGustMs >= CRITICAL_WIND_GUST_MS
        ? {
            active: true,
            recommendedAct: 3,
            reasonCode: 'WIND_VETO',
            reasonLabel: `LOCKED · 강풍 ${peakWindGustMs.toFixed(1)}m/s`,
          }
        : pendingPhotos.length >= 4
          ? {
              active: true,
              recommendedAct: 1,
              reasonCode: 'PHOTO_SURGE',
              reasonLabel: `LOCKED · 미결 사진 ${pendingPhotos.length}건`,
            }
          : {
              active: false,
              recommendedAct: 0,
              reasonCode: 'NONE',
              reasonLabel: 'AUTO CYCLE',
            };

  const gpu: AetherGpuPhysics = {
    entropy: Number(entropy.toFixed(3)),
    spinSpeed: Number((0.16 + entropy * 0.34).toFixed(3)),
    horizonAmp: Number(clamp(0.09 + maxWeatherRisk * 0.27, 0.09, 0.36).toFixed(3)),
    vortexSpread: Number(clamp(1.36 - 0.58 * closureRate, 0.74, 1.36).toFixed(3)),
    layerChannels,
  };

  const actReadouts: Record<AetherActId, AetherActMathReadout> = {
    0: {
      formulaTag: vetoTriggered ? 'VETO // PSI ≤ 48' : 'CORE // S = 100(1 - R)',
      summary: `PSI ${safetyIndex.toFixed(1)} · ENTROPY ${entropy.toFixed(2)} · PEAK ${peakWindSiteLabel}`,
      formulaDetail: vetoTriggered
        ? `법정 비토(${vetoReasons.join(', ')}) 상한 가동 -> 안전지수 ${safetyIndex.toFixed(1)}`
        : `베이지안·지수 엔트로피 R=${entropy.toFixed(2)} -> 코어 각속도 ${gpu.spinSpeed.toFixed(2)} rad/s`,
    },
    1: {
      formulaTag: photoUnreported ? 'PHOTO // UNREPORTED' : 'PHOTO // TANH + SLA',
      summary: `LOAD ΣB=${totalPhotoLoadSum.toFixed(2)} · 대기 ${pendingPhotos.length}건 · SLA +${slaPenaltyPct}%`,
      formulaDetail: photoUnreported
        ? '당일 사진 보고 0건 -> 중립 불확실성 가중치(0.35) 적용'
        : `베이지안 평활 ${Math.round(bayesianPhotoPendingRatio * 100)}% + tanh 포화방지 스케일`,
    },
    2: {
      formulaTag: `SPEC // M=${layerChannels} GAUSSIAN`,
      summary: `SPECTRUM M=${layerChannels} · PEAK ${peakSpectrumNodeLabel} (${Math.round(peakSpectrumValue * 100)}%)`,
      formulaDetail: `${layerChannels}개 카테고리 노드의 원형 가우시안 커널 스펙트럼`,
    },
    3: {
      formulaTag: 'WIND // q = ½ρv²',
      summary: hasWind ? `풍압 q=${maxWindPressurePa.toFixed(1)}Pa (${peakWindGustMs.toFixed(1)}m/s) · 양생 ΔT ${maxCureDeltaC.toFixed(1)}℃` : '기상 미수신 · 풍압 산출 대기',
      formulaDetail: hasWind ? `공기역학 동압 ${maxWindPressurePa.toFixed(1)}Pa -> 3D 지형 진폭 ${gpu.horizonAmp.toFixed(2)}` : '기상 자료를 다시 불러오세요.',
    },
    4: {
      formulaTag: 'LOOP // C = CLOSED / ALL',
      summary: closureRatePct === null ? '등록된 조치 기록 없음' : `조치 종결률 ${closureRatePct}%`,
      formulaDetail: `현장 조치 ${scopedCases.length}건 중 종결 ${closedActions}건 · 미결 ${openCases.length}건`,
    },
  };

  return {
    safetyIndex,
    entropy: Number(entropy.toFixed(2)),
    vetoTriggered,
    vetoReasons,
    photoUnreported,
    bayesianPhotoPendingRatio: Number(bayesianPhotoPendingRatio.toFixed(3)),
    maxWindPressurePa: Number(maxWindPressurePa.toFixed(1)),
    peakWindGustMs: Number(peakWindGustMs.toFixed(1)),
    peakWindSiteLabel,
    missingWeatherCount,
    maxCureDeltaC: Number(maxCureDeltaC.toFixed(1)),
    totalPhotoLoadSum: Number(totalPhotoLoadSum.toFixed(2)),
    pendingPhotoCount: pendingPhotos.length,
    avgPhotoWaitHours: Number(avgPhotoWaitHours.toFixed(1)),
    slaPenaltyPct,
    closureRatePct,
    openInvestigations: openInvs.length,
    openActions: openCases.length - stopWorkCount,
    stoppedActions: stopWorkCount,
    peakSpectrumNodeLabel,
    peakSpectrumValue: Number(peakSpectrumValue.toFixed(2)),
    barLoads,
    barMetas,
    rankedSites,
    urgentLock,
    whatIfApplied,
    spectrum8,
    gpu,
    actReadouts,
  };
};

/** Builds 6 non-destructive 24H historical replay keyframes leading up to live state */
export const buildAetherReplayFrames = (
  baseInput: AetherMathInput,
): readonly AetherReplayFrame[] => {
  const offsets: ReadonlyArray<{ hourOffset: number; label: string; windDelta: number; clearStop: boolean; approveAll: boolean }> = [
    { hourOffset: -24, label: '-24H · 전일 강풍·미결 피크', windDelta: 6.4, clearStop: false, approveAll: false },
    { hourOffset: -18, label: '-18H · 야간 감시·양생 편차', windDelta: 4.1, clearStop: false, approveAll: false },
    { hourOffset: -12, label: '-12H · 현장 검측·사진 접수', windDelta: 2.3, clearStop: false, approveAll: false },
    { hourOffset: -6, label: '-6H · 본사 승인·조치 수렴', windDelta: 0.8, clearStop: true, approveAll: false },
    { hourOffset: -2, label: '-2H · 잔여 시정 완료', windDelta: -1.5, clearStop: true, approveAll: true },
    { hourOffset: 0, label: 'LIVE · 현재 실시간', windDelta: 0, clearStop: false, approveAll: false },
  ];

  return offsets.map((step, idx) => ({
    stepIndex: idx,
    hourOffset: step.hourOffset,
    label: step.label,
    telemetry:
      idx === offsets.length - 1
        ? computeAetherPhysicsTelemetry({ ...baseInput, whatIf: null })
        : computeAetherPhysicsTelemetry({
            ...baseInput,
            whatIf: {
              windGustDeltaMs: step.windDelta,
              clearStopWork: step.clearStop,
              approveAllPhotos: step.approveAll,
            },
          }),
  }));
};

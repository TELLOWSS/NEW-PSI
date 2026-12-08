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

export interface AetherPhysicsTelemetry {
  safetyIndex: number;
  entropy: number;
  maxWindPressurePa: number;
  peakWindGustMs: number;
  peakWindSiteLabel: string;
  maxCureDeltaC: number;
  totalPhotoLoadSum: number;
  pendingPhotoCount: number;
  avgPhotoWaitHours: number;
  slaPenaltyPct: number;
  closureRatePct: number;
  peakSpectrumNodeLabel: string;
  peakSpectrumValue: number;
  barLoads: readonly number[];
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
}

const AIR_DENSITY_KG_M3 = 1.225;
const CRITICAL_WIND_GUST_MS = 15.0;
const CRITICAL_WIND_PRESSURE_PA =
  0.5 * AIR_DENSITY_KG_M3 * CRITICAL_WIND_GUST_MS * CRITICAL_WIND_GUST_MS;
const TWO_PI = Math.PI * 2;

const clamp = (val: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, val));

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
  const sites = input.managedSites;
  const activeSite = input.selectedSiteId
    ? sites.find(s => s.siteId === input.selectedSiteId) ?? null
    : null;
  const targetSites = activeSite ? [activeSite] : sites;

  const scopedPhotos = activeSite
    ? input.equipmentReports.filter(e =>
        matchesScopedSiteRecord(
          e.siteId,
          `${e.siteName} ${e.workActivity}`,
          activeSite.siteId,
        ),
      )
    : input.equipmentReports;

  const scopedCases = activeSite
    ? input.pipelineCases.filter(c =>
        matchesScopedSiteRecord(
          c.siteId,
          `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle} ${c.observationNote}`,
          activeSite.siteId,
        ),
      )
    : input.pipelineCases;

  const scopedInvs = activeSite
    ? input.investigations.filter(inv =>
        matchesScopedSiteRecord(
          inv.siteId,
          `${inv.siteName} ${inv.incidentTitle} ${inv.rawSummary}`,
          activeSite.siteId,
        ),
      )
    : input.investigations;

  // 1. Weather & Wind Pressure (q = 1/2 * rho * v_gust^2) + Concrete Cure DeltaT
  let maxWindPressurePa = 0;
  let peakWindGustMs = 0;
  let peakWindSiteLabel = activeSite?.shortLabel || '전사 현장';
  let maxCureDeltaC = 0;
  let maxWeatherRisk = 0;

  const weatherRiskBySite = new Map<string, number>();
  for (const site of targetSites) {
    const w = input.weatherBySiteId[site.siteId];
    const gust = w ? w.windGustMs : 4.2;
    const temp = w ? w.temperatureC : 15;
    const precip = w ? w.precipitationMm : 0;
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
    if (q >= maxWindPressurePa) {
      maxWindPressurePa = q;
      peakWindGustMs = gust;
      peakWindSiteLabel = w?.regionShortLabel || site.shortLabel || site.siteName;
    }
    if (cureDelta > maxCureDeltaC) maxCureDeltaC = cureDelta;
    if (risk > maxWeatherRisk) maxWeatherRisk = risk;
  }

  // 2. Equipment Photo SLA Load Vector (Bars 0..2 = top sites, Bars 3..7 = key structural buckets)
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

  const siteBarScores: number[] = [];
  for (let i = 0; i < 3; i++) {
    const site = sites[i];
    if (!site) {
      siteBarScores.push(0.24);
      continue;
    }
    const siteAllPhotos = input.equipmentReports.filter(e =>
      matchesScopedSiteRecord(e.siteId, `${e.siteName} ${e.workActivity}`, site.siteId),
    );
    const sitePending = siteAllPhotos.filter(e => e.status === 'submitted_to_hq');
    const siteWaitH =
      sitePending.length > 0
        ? sitePending.reduce((sum, e) => {
            const p = Date.parse(e.createdAt);
            return sum + (Number.isFinite(p) ? clamp((nowMs - p) / 3_600_000, 0.25, 48) : 2);
          }, 0) / sitePending.length
        : 0;
    const sitePendingRatio = sitePending.length / Math.max(1, siteAllPhotos.length);
    const siteOpenCases = input.pipelineCases.filter(
      c =>
        c.status !== 'closed' &&
        matchesScopedSiteRecord(
          c.siteId,
          `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle}`,
          site.siteId,
        ),
    ).length;
    const wRisk = weatherRiskBySite.get(site.siteId) ?? maxWeatherRisk * 0.6;
    const load = clamp(
      0.18 +
        sitePendingRatio * (0.48 + 0.02 * siteWaitH) +
        0.34 * wRisk +
        0.09 * Math.min(3, siteOpenCases),
      0.18,
      1.0,
    );
    siteBarScores.push(load);
  }

  const bucketNodes: readonly string[][] = [
    ['09'], // 타워크레인
    ['10'], // 고소작업대
    ['03', '04'], // 갱폼·AL폼
    ['06', '07'], // 타설·시스템동바리
    ['01', '02'], // 지하RC·개구부
  ];
  const bucketBarScores = bucketNodes.map(indices => {
    const pPending = pendingPhotos.filter(p => indices.includes(p.structuralNodeIndex)).length;
    const cOpen = scopedCases.filter(
      c => c.status !== 'closed' && indices.includes(c.structuralNodeIndex),
    ).length;
    const iOpen = scopedInvs.filter(
      inv => inv.status !== 'hq_approved_propagated' && indices.includes(inv.structuralNodeIndex),
    ).length;
    return clamp(0.20 + pPending * 0.24 + cOpen * 0.18 + iOpen * 0.26, 0.20, 1.0);
  });

  const barLoads: number[] = [...siteBarScores, ...bucketBarScores];
  const totalPhotoLoadSum = barLoads.reduce((a, b) => a + b, 0);

  // 3. Category-Adaptive 360-deg Circular Gaussian Kernel Spectrum (M = 5 | 6 | 10)
  const nodes = NEXUS_SPHERE_NODES_BY_LAYER[input.orbitLayer] ?? [];
  const layerChannels = nodes.length || 5;
  const openCases = scopedCases.filter(c => c.status !== 'closed');
  const openInvs = scopedInvs.filter(i => i.status !== 'hq_approved_propagated');
  const stopWorkCases = scopedCases.filter(c => Boolean(c.stopWorkFlag) && c.status !== 'closed');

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
  const closureRatePct = Math.round(closureRate * 1000) / 10;

  // 5. Unified Risk Entropy R_total & Safety Index S_psi
  const stopInvPressure = Math.min(
    1,
    (stopWorkCount + openInvs.length) / Math.max(1, targetSites.length),
  );
  const photoPendingRatio = pendingPhotos.length / Math.max(1, scopedPhotos.length);
  const entropy = clamp(
    0.35 * maxWeatherRisk +
      0.30 * stopInvPressure +
      0.20 * photoPendingRatio +
      0.15 * (1 - closureRate),
    0,
    1,
  );
  const safetyIndex = Math.round((1 - entropy) * 1000) / 10;

  const gpu: AetherGpuPhysics = {
    entropy: Number(entropy.toFixed(3)),
    spinSpeed: Number((0.16 + entropy * 0.34).toFixed(3)),
    horizonAmp: Number(clamp(0.09 + maxWeatherRisk * 0.27, 0.09, 0.36).toFixed(3)),
    vortexSpread: Number(clamp(1.36 - 0.58 * closureRate, 0.74, 1.36).toFixed(3)),
    layerChannels,
  };

  const actReadouts: Record<AetherActId, AetherActMathReadout> = {
    0: {
      formulaTag: 'CORE // S = 100(1 - R)',
      summary: `PSI ${safetyIndex.toFixed(1)} · ENTROPY ${entropy.toFixed(2)} · PEAK ${peakWindSiteLabel}`,
      formulaDetail: `가중 위험 엔트로피 R=${entropy.toFixed(2)} -> 코어 각속도 ${gpu.spinSpeed.toFixed(2)} rad/s`,
    },
    1: {
      formulaTag: 'PHOTO // ΣB(1 + SLA)',
      summary: `LOAD ΣB=${totalPhotoLoadSum.toFixed(2)} · 대기 ${pendingPhotos.length}건 · SLA +${slaPenaltyPct}%`,
      formulaDetail: `평균 대기 ${avgPhotoWaitHours.toFixed(1)}h 반영 8채널 3D 막대 부하 계산`,
    },
    2: {
      formulaTag: `SPEC // M=${layerChannels} GAUSSIAN`,
      summary: `SPECTRUM M=${layerChannels} · PEAK ${peakSpectrumNodeLabel} (${Math.round(peakSpectrumValue * 100)}%)`,
      formulaDetail: `${layerChannels}개 카테고리 노드의 원형 가우시안 커널 스펙트럼`,
    },
    3: {
      formulaTag: 'WIND // q = ½ρv²',
      summary: `풍압 q=${maxWindPressurePa.toFixed(1)}Pa (${peakWindGustMs.toFixed(1)}m/s²) · 양생 ΔT ${maxCureDeltaC.toFixed(1)}℃`,
      formulaDetail: `공기역학 동압 ${maxWindPressurePa.toFixed(1)}Pa -> 3D 지형 진폭 ${gpu.horizonAmp.toFixed(2)}`,
    },
    4: {
      formulaTag: 'LOOP // C = CLOSED / ALL',
      summary: `수렴률 C=${closureRatePct.toFixed(1)}% · ${closureRatePct >= 75 ? '안정 수렴' : '엔트로피 확산 감시'}`,
      formulaDetail: `종결 ${closedCount} / 미결 ${openCount} (중지 ${stopWorkCount}) -> 나선 확산 ${gpu.vortexSpread.toFixed(2)}`,
    },
  };

  return {
    safetyIndex,
    entropy: Number(entropy.toFixed(2)),
    maxWindPressurePa: Number(maxWindPressurePa.toFixed(1)),
    peakWindGustMs: Number(peakWindGustMs.toFixed(1)),
    peakWindSiteLabel,
    maxCureDeltaC: Number(maxCureDeltaC.toFixed(1)),
    totalPhotoLoadSum: Number(totalPhotoLoadSum.toFixed(2)),
    pendingPhotoCount: pendingPhotos.length,
    avgPhotoWaitHours: Number(avgPhotoWaitHours.toFixed(1)),
    slaPenaltyPct,
    closureRatePct,
    peakSpectrumNodeLabel,
    peakSpectrumValue: Number(peakSpectrumValue.toFixed(2)),
    barLoads,
    spectrum8,
    gpu,
    actReadouts,
  };
};

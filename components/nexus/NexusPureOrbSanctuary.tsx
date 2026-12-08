import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { setActiveBackdropSiteId } from '../../utils/backdropSkinUtils';
import {
  reviewEquipmentPhotoByHq,
  type NexusEquipmentPhotoSubmission,
} from '../../utils/nexusEquipmentPhotoReport';
import {
  approveAiInvestigationAndPropagate,
  matchesScopedSiteRecord,
  requestAiInvestigationRevision,
  type NexusAiInvestigationRecord,
} from '../../utils/nexusHqCommandLoop';
import {
  addHqDirectiveToPipelineCase,
  type NexusPipelineCase,
} from '../../utils/nexusQuickPipeline';
import type { NexusManagedSite } from '../../utils/nexusSiteRegistry';
import type { NexusOrbitLayer, NexusSphereNode } from '../../utils/nexusSphereProjection';
import type { NexusVoiceIntent, NexusVoiceSnapshot } from '../../utils/nexusVoiceCommander';
import {
  evaluateVoiceOrbAccess,
  readVoiceGovernancePolicy,
  NEXUS_VOICE_GOVERNANCE_STORAGE_KEY,
  NEXUS_VOICE_GOVERNANCE_UPDATED_EVENT,
} from '../../utils/nexusVoiceGovernance';
import { createSafetyNotice } from '../../utils/safetyNoticeStore';
import {
  fetchSiteWeather,
  getCachedSiteWeather,
  resolveSiteRegion,
  type SiteWeatherSnapshot,
} from '../../utils/siteWeatherService';
import { NexusVoiceOrbConsole } from './NexusVoiceOrbConsole';

export type SanctuaryPortalId = 'photo' | 'weather' | 'sites' | 'accident' | 'voice' | null;
export type OrbShockwaveTone = 'emerald' | 'amber' | 'crimson' | 'cyan';

export interface NexusPureOrbSanctuaryProps {
  open: boolean;
  onClose: () => void;
  defaultLaunchEnabled: boolean;
  onToggleDefaultLaunch: (enabled: boolean) => void;
  effectiveRole: 'hq' | 'field';
  managedSites: readonly NexusManagedSite[];
  selectedSiteId: string;
  onSelectSite: (siteId: string) => void;
  equipmentReports: readonly NexusEquipmentPhotoSubmission[];
  onEquipmentReportsChange: (next: NexusEquipmentPhotoSubmission[]) => void;
  investigations: readonly NexusAiInvestigationRecord[];
  onInvestigationsChange: (next: NexusAiInvestigationRecord[]) => void;
  pipelineCases: readonly NexusPipelineCase[];
  onPipelineCasesChange: (next: NexusPipelineCase[]) => void;
  onLoadSimulationData: () => void;
  orbitLayer: NexusOrbitLayer;
  onSwitchOrbitLayer: (layer: NexusOrbitLayer) => void;
  selectedNode: NexusSphereNode;
  constellationName: string;
  constellationLatin: string;
  paused: boolean;
  onTogglePaused: () => void;
  voiceSnapshot: NexusVoiceSnapshot;
  onExecuteVoiceIntent: (intent: NexusVoiceIntent) => { handledMessage?: string } | void;
  voiceOrbState: 'idle' | 'listening' | 'speaking';
  onVoiceStateChange: (state: 'idle' | 'listening' | 'speaking') => void;
  onShockwave: (tone: OrbShockwaveTone) => void;
  onFocusStructuralNode: (nodeIndexStr?: string) => void;
  renderOrbStage: (opts: {
    kineticEnergy: number;
    sanctuaryMode: boolean;
  }) => React.ReactNode;
}

const LAYER_PILLS: readonly { id: NexusOrbitLayer; label: string }[] = [
  { id: 'cycle', label: '5단계 순환' },
  { id: 'modules', label: '6대 핵심' },
  { id: 'structural', label: '10대 골조' },
];

export const NexusPureOrbSanctuary: React.FC<NexusPureOrbSanctuaryProps> = ({
  open,
  onClose,
  defaultLaunchEnabled,
  onToggleDefaultLaunch,
  effectiveRole,
  managedSites,
  selectedSiteId,
  onSelectSite,
  equipmentReports,
  onEquipmentReportsChange,
  investigations,
  onInvestigationsChange,
  pipelineCases,
  onPipelineCasesChange,
  onLoadSimulationData,
  orbitLayer,
  onSwitchOrbitLayer,
  selectedNode,
  constellationName,
  constellationLatin,
  paused,
  onTogglePaused,
  voiceSnapshot,
  onExecuteVoiceIntent,
  voiceOrbState,
  onVoiceStateChange,
  onShockwave,
  onFocusStructuralNode,
  renderOrbStage,
}) => {
  const [activePortal, setActivePortal] = useState<SanctuaryPortalId>(null);
  const [weatherBySiteId, setWeatherBySiteId] = useState<Record<string, SiteWeatherSnapshot>>(() => {
    const initial: Record<string, SiteWeatherSnapshot> = {};
    for (const site of managedSites) {
      const region = resolveSiteRegion(site.regionCode, site.siteName);
      const cached = getCachedSiteWeather(region.code);
      if (cached) initial[site.siteId] = cached;
    }
    return initial;
  });
  const [photoFilterPendingOnly, setPhotoFilterPendingOnly] = useState(true);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [photoReviewNote, setPhotoReviewNote] = useState('');
  const [accidentNote, setAccidentNote] = useState('');
  const [sanctuaryToast, setSanctuaryToast] = useState('');
  const [voicePolicy, setVoicePolicy] = useState(() => readVoiceGovernancePolicy());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setSanctuaryToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSanctuaryToast(''), 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const syncVoice = () => setVoicePolicy(readVoiceGovernancePolicy());
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === NEXUS_VOICE_GOVERNANCE_STORAGE_KEY) syncVoice();
    };
    window.addEventListener(NEXUS_VOICE_GOVERNANCE_UPDATED_EVENT, syncVoice);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(NEXUS_VOICE_GOVERNANCE_UPDATED_EVENT, syncVoice);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (activePortal !== null) {
        ev.stopPropagation();
        setActivePortal(null);
        return;
      }
      ev.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, activePortal, onClose]);

  useEffect(() => {
    if (!open || managedSites.length === 0) return;
    let cancelled = false;
    void Promise.all(
      managedSites.map(async site => {
        const region = resolveSiteRegion(site.regionCode, site.siteName);
        const snap = await fetchSiteWeather(region);
        return [site.siteId, snap] as const;
      }),
    ).then(entries => {
      if (cancelled) return;
      setWeatherBySiteId(prev => {
        const next = { ...prev };
        for (const [siteId, snap] of entries) next[siteId] = snap;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [open, managedSites]);

  const activeSiteMeta = useMemo(() => {
    if (selectedSiteId) {
      return managedSites.find(s => s.siteId === selectedSiteId) ?? managedSites[0] ?? null;
    }
    return managedSites[0] ?? null;
  }, [managedSites, selectedSiteId]);

  const activeWeather = useMemo(() => {
    if (!activeSiteMeta) return null;
    return weatherBySiteId[activeSiteMeta.siteId] ?? null;
  }, [activeSiteMeta, weatherBySiteId]);

  const scopedPhotos = useMemo(() => {
    const bySite =
      selectedSiteId && activeSiteMeta
        ? equipmentReports.filter(e =>
            matchesScopedSiteRecord(
              e.siteId,
              `${e.siteName} ${e.workActivity}`,
              activeSiteMeta.siteId,
            ),
          )
        : equipmentReports;
    if (!photoFilterPendingOnly) return [...bySite];
    const pending = bySite.filter(e => e.status === 'submitted_to_hq');
    return pending.length > 0 ? pending : [...bySite];
  }, [equipmentReports, selectedSiteId, activeSiteMeta, photoFilterPendingOnly]);

  const pendingPhotoCount = useMemo(
    () =>
      equipmentReports.filter(e => {
        if (e.status !== 'submitted_to_hq') return false;
        if (!selectedSiteId || !activeSiteMeta) return true;
        return matchesScopedSiteRecord(
          e.siteId,
          `${e.siteName} ${e.workActivity}`,
          activeSiteMeta.siteId,
        );
      }).length,
    [equipmentReports, selectedSiteId, activeSiteMeta],
  );

  const safePhotoIndex =
    scopedPhotos.length === 0 ? 0 : Math.min(activePhotoIndex, scopedPhotos.length - 1);
  const currentPhoto = scopedPhotos[safePhotoIndex] ?? null;

  const scopedInvestigations = useMemo(() => {
    if (!selectedSiteId || !activeSiteMeta) return [...investigations];
    return investigations.filter(inv =>
      matchesScopedSiteRecord(
        inv.siteId,
        `${inv.siteName} ${inv.incidentTitle} ${inv.rawSummary}`,
        activeSiteMeta.siteId,
      ),
    );
  }, [investigations, selectedSiteId, activeSiteMeta]);

  const scopedStopWorkCases = useMemo(() => {
    const active = pipelineCases.filter(
      c => c.stopWorkFlag || c.status === 'action_required' || c.status === 'recheck_pending',
    );
    if (!selectedSiteId || !activeSiteMeta) return active;
    return active.filter(c =>
      matchesScopedSiteRecord(
        c.siteId,
        `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle} ${c.observationNote}`,
        activeSiteMeta.siteId,
      ),
    );
  }, [pipelineCases, selectedSiteId, activeSiteMeta]);

  const accidentAlertCount =
    scopedInvestigations.filter(
      i => i.status === 'ai_draft_pending_hq' || i.status === 'revision_requested',
    ).length +
    scopedStopWorkCases.filter(c => Boolean(c.stopWorkFlag) || c.status === 'action_required')
      .length;

  const weatherAlertCount = useMemo(() => {
    let count = 0;
    for (const site of managedSites) {
      const w = weatherBySiteId[site.siteId];
      if (w && (w.risk.level === 'stop_work' || w.risk.level === 'caution')) count += 1;
    }
    return count;
  }, [managedSites, weatherBySiteId]);

  const voiceAccess = useMemo(
    () => evaluateVoiceOrbAccess(effectiveRole, voicePolicy),
    [effectiveRole, voicePolicy],
  );

  const kineticEnergy = useMemo(() => {
    let energy = 0.24;
    if (activePortal) energy += 0.34;
    if (voiceOrbState !== 'idle') energy += 0.36;
    if (activeWeather?.risk.level === 'stop_work') energy += 0.34;
    else if (activeWeather?.risk.level === 'caution') energy += 0.18;
    if (accidentAlertCount > 0 || pendingPhotoCount > 0) energy += 0.12;
    return Math.max(0.15, Math.min(1, Number(energy.toFixed(2))));
  }, [activePortal, voiceOrbState, activeWeather, accidentAlertCount, pendingPhotoCount]);

  if (!open) return null;

  const handleTogglePortal = (id: Exclude<SanctuaryPortalId, null>) => {
    setActivePortal(prev => (prev === id ? null : id));
  };

  const handlePhotoReview = (decision: 'hq_verified_for_ceo' | 'revision_requested_hq') => {
    if (!currentPhoto) return;
    try {
      const updated = reviewEquipmentPhotoByHq(currentPhoto.submissionId, {
        decision,
        reviewerLabel: '본사 안전총괄 (퓨어오브 결재)',
        reviewNote: photoReviewNote.trim() || undefined,
      });
      onEquipmentReportsChange(updated);
      setPhotoReviewNote('');
      onFocusStructuralNode(currentPhoto.structuralNodeIndex);
      if (decision === 'hq_verified_for_ceo') {
        onShockwave('emerald');
        showToast(
          `✅ ${currentPhoto.siteName} ${currentPhoto.equipmentLabel} 사진 적합 승인 완료 · 구체 안정 파동 전송`,
        );
      } else {
        onShockwave('amber');
        showToast(
          `🔁 ${currentPhoto.siteName} ${currentPhoto.equipmentLabel} 보완 재전송 요청 완료`,
        );
      }
      setActivePhotoIndex(prev => (scopedPhotos.length > 1 ? (prev + 1) % scopedPhotos.length : 0));
    } catch (err) {
      showToast(err instanceof Error ? err.message : '사진 승인 처리 중 오류가 발생했습니다.');
    }
  };

  const handleDispatchWeatherAlert = () => {
    const siteLabel = activeSiteMeta?.siteName || '전사 주요 현장';
    const w = activeWeather;
    const summaryText = w
      ? `${w.weatherLabel} ${w.temperatureC.toFixed(1)}℃ · 풍속 ${w.windSpeedMs.toFixed(1)}m/s (돌풍 ${w.windGustMs.toFixed(1)}m/s) · ${w.risk.badgeText}`
      : '실시간 기상 특보 확인 필요';
    const advisories = w
      ? w.risk.processAdvisories.map(p => `[${p.process}] ${p.note}`).join(' / ')
      : '타설·타워크레인·외부 고소작업 전 안전 기준 확인';
    createSafetyNotice({
      title: `[퓨어오브 기상 경보] ${siteLabel} — ${summaryText}`,
      body: `${w?.risk.recommendedAction || '강풍·강수 기준 초과 공종 작업 점검 실시'}\n세부 공정 권고: ${advisories}`,
      priority: w?.risk.level === 'stop_work' ? 'emergency' : 'priority',
      scope: 'all',
      siteName: siteLabel,
      authorName: effectiveRole === 'hq' ? '본사 안전총괄 (퓨어오브)' : '현장 안전관리자',
      pinned: true,
    });
    onShockwave(w?.risk.level === 'stop_work' ? 'crimson' : 'amber');
    showToast(`⚡ ${siteLabel} 실시간 기상 경보 공지를 전파했습니다.`);
  };

  const handleSelectSatelliteSite = (site: NexusManagedSite | null) => {
    const nextId = site?.siteId || '';
    onSelectSite(nextId);
    if (site) {
      setActiveBackdropSiteId(site.siteId);
      onSwitchOrbitLayer('structural');
      onFocusStructuralNode(site.focusNodeIndex);
      onShockwave('cyan');
      showToast(`🛰️ ${site.siteName} 위성 궤도로 구체를 동기화했습니다.`);
    } else {
      onShockwave('cyan');
      showToast('🛰️ 전사 통합 궤도로 전환했습니다.');
    }
  };

  const handleApproveInvestigation = (inv: NexusAiInvestigationRecord) => {
    try {
      const res = approveAiInvestigationAndPropagate(inv.investigationId, {
        approverLabel: '본사 CSO·안전보건실장 (퓨어오브)',
        approvalNote:
          accidentNote.trim() || '퓨어오브 지휘실 즉결 승인 → 3축 관제 및 전 현장 전파 완료',
      });
      onInvestigationsChange([...res.updatedInvestigations]);
      onPipelineCasesChange([
        res.promotedPipelineCase,
        ...pipelineCases.filter(c => c.caseId !== res.promotedPipelineCase.caseId),
      ]);
      setAccidentNote('');
      onShockwave('emerald');
      showToast(`✅ "${inv.incidentTitle}" 사고조사 최종 승인 및 전 현장 안전조치 전파 완료`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '사고조사 승인 처리 중 오류가 발생했습니다.');
    }
  };

  const handleReviseInvestigation = (inv: NexusAiInvestigationRecord) => {
    try {
      const updated = requestAiInvestigationRevision(inv.investigationId, {
        reviewerLabel: '본사 CSO·안전보건실장 (퓨어오브)',
        revisionNote:
          accidentNote.trim() ||
          '퓨어오브 긴급검토: 근본원인 및 재발방지 실효성 보완 후 재상신 바랍니다.',
      });
      onInvestigationsChange([...updated]);
      setAccidentNote('');
      onShockwave('amber');
      showToast(`🔁 "${inv.incidentTitle}" 현장 보완 재작성 지시를 전달했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '보완 지시 처리 중 오류가 발생했습니다.');
    }
  };

  const handleUrgentCaseDirective = (c: NexusPipelineCase) => {
    const updated = addHqDirectiveToPipelineCase(c.caseId, {
      actorLabel: '본사 안전총괄 (퓨어오브 긴급지휘)',
      note:
        accidentNote.trim() ||
        '작업 구역 즉시 출입통제 유지 · 조치 완료 및 보강 증빙 사진 업로드 전까지 재개 금지',
    });
    onPipelineCasesChange(updated);
    setAccidentNote('');
    onShockwave('crimson');
    showToast(
      `🚨 ${c.locationLabel} "${c.actionTitle || c.matchedCaseTitle}" 본사 긴급 통제 지시를 즉시 발령했습니다.`,
    );
  };

  const scopeTitle = selectedSiteId && activeSiteMeta ? activeSiteMeta.siteName : '전사 통합 궤도';

  return (
    <div
      className="safety-nexus nexus-pure-orb-sanctuary"
      data-nexus-theme="dark"
      data-nexus-sunlight="false"
      data-pure-orb-sanctuary="true"
      data-active-portal={activePortal || 'none'}
      role="dialog"
      aria-modal="true"
      aria-label="PSI 퓨어 오브 성역 지휘실"
    >
      {/* Dynamic Ambient Aura Backdrop */}
      <div
        className={`nexus-sanctuary-aura tone-${
          activeWeather?.risk.level === 'stop_work' || accidentAlertCount > 0
            ? 'alert'
            : activeWeather?.risk.level === 'caution'
              ? 'caution'
              : 'calm'
        }`}
        aria-hidden="true"
      />

      {/* Full-Canvas 3D Living Orb Stage */}
      <div className="nexus-sanctuary-stage-wrap">
        {renderOrbStage({ kineticEnergy, sanctuaryMode: true })}
      </div>

      {/* Whisper-Thin Floating Top Strip */}
      <header className="nexus-sanctuary-topbar">
        <div className="nexus-sanctuary-brand">
          <span className="nexus-sanctuary-dot" aria-hidden="true" />
          <strong className="is-desktop-only">PSI PURE ORB</strong>
          <button
            type="button"
            className="nexus-sanctuary-scope-chip"
            onClick={() => handleTogglePortal('sites')}
            title="현장 위성 궤도 전환"
          >
            <span aria-hidden="true">🛰️</span>
            <span className="chip-text">{scopeTitle}</span>
          </button>
          {activeWeather && (
            <button
              type="button"
              className={`nexus-sanctuary-weather-chip level-${activeWeather.risk.level}`}
              onClick={() => handleTogglePortal('weather')}
              title="현장 골조 기상 경보 열기"
            >
              <span aria-hidden="true">{activeWeather.weatherIcon}</span>
              <span className="is-desktop-only"> {activeWeather.regionShortLabel}</span>{' '}
              {activeWeather.source !== 'offline_fallback'
                ? `${activeWeather.temperatureC.toFixed(1)}℃`
                : '연결'}
              <span className="is-desktop-only">
                {activeWeather.source !== 'offline_fallback'
                  ? ` · 💨 ${activeWeather.windSpeedMs.toFixed(1)}m/s`
                  : ''}
              </span>
            </button>
          )}
          <span className="nexus-sanctuary-constellation-tag is-desktop-only">
            ✦ {selectedNode.index} {selectedNode.title} · {constellationName} ({constellationLatin})
          </span>
        </div>

        <div className="nexus-sanctuary-top-actions">
          <label className="nexus-sanctuary-default-toggle" title="앱 진입 시 바로 퓨어 오브로 시작">
            <input
              type="checkbox"
              checked={defaultLaunchEnabled}
              onChange={(e) => onToggleDefaultLaunch(e.target.checked)}
            />
            <span className="is-desktop-only">시작 화면 고정</span>
            <span className="is-mobile-only">고정</span>
          </label>
          <button
            type="button"
            className="nexus-sanctuary-icon-btn"
            onClick={onTogglePaused}
            aria-pressed={paused}
            aria-label={paused ? '모션 재개' : '모션 정지'}
          >
            <span>{paused ? '▶' : '⏸'}</span>
            <span className="is-desktop-only">{paused ? ' 모션 재개' : ' 정지'}</span>
          </button>
          <button
            type="button"
            data-pure-orb-exit="true"
            className="nexus-sanctuary-exit-btn"
            onClick={onClose}
            aria-label="상세 작업실로 돌아가기"
          >
            <span className="is-desktop-only">← 상세 작업실 (Esc)</span>
            <span className="is-mobile-only">✕ 닫기</span>
          </button>
        </div>
      </header>

      {/* Instant Feedback Toast inside Sanctuary */}
      {sanctuaryToast && (
        <div className="nexus-sanctuary-toast" role="status" aria-live="polite">
          {sanctuaryToast}
        </div>
      )}

      {/* Holographic In-Orb Quick-Resolve Sheet (only visible when a portal is invoked) */}
      {activePortal && (
        <section
          className="nexus-sanctuary-hologram"
          data-pure-orb-panel={activePortal}
          aria-label="구체 내 즉결 지휘 홀로그램 패널"
        >
          <div className="nexus-sanctuary-holo-head">
            <div>
              <small>
                {activePortal === 'photo' && 'IN-ORB QUICK VERIFICATION · 건설기계 사진 승인'}
                {activePortal === 'weather' && 'IN-ORB STRUCTURAL WEATHER · 현장 골조 기상 경보'}
                {activePortal === 'sites' && 'ORBITAL SITE SWITCHER · 현장 위성 궤도 전환'}
                {activePortal === 'accident' && 'IN-ORB INCIDENT TRIAGE · 사고·작업중지 즉결'}
                {activePortal === 'voice' && 'EXECUTIVE VOICE GOVERNANCE · 경영진 승인 음성 지휘'}
              </small>
              <h3>
                {activePortal === 'photo' && `건설기계 사용전 사진 즉결 (${scopedPhotos.length}건)`}
                {activePortal === 'weather' &&
                  `${activeSiteMeta?.siteName || '현장'} 실시간 골조 기상 판정`}
                {activePortal === 'sites' && `현장 위성 궤도 선택 (${managedSites.length}개 현장)`}
                {activePortal === 'accident' &&
                  `사고조사 결재 (${scopedInvestigations.length}) · 통제 (${scopedStopWorkCases.length})`}
                {activePortal === 'voice' && '본사·경영진 전용 구체 음성 지휘 코어'}
              </h3>
            </div>
            <button
              type="button"
              className="nexus-sanctuary-holo-close"
              onClick={() => setActivePortal(null)}
              aria-label="홀로그램 패널 접기 (구체만 보기)"
            >
              <span className="is-desktop-only">✕ 구체만 보기</span>
              <span className="is-mobile-only">✕ 접기</span>
            </button>
          </div>

          {/* 1. 📸 사진 승인 포털 */}
          {activePortal === 'photo' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="nexus-sanctuary-toolbar">
                <button
                  type="button"
                  aria-pressed={photoFilterPendingOnly}
                  onClick={() => {
                    setPhotoFilterPendingOnly(v => !v);
                    setActivePhotoIndex(0);
                  }}
                >
                  {photoFilterPendingOnly
                    ? `검토 대기 우선 (${pendingPhotoCount}건)`
                    : `전체 사진 (${scopedPhotos.length}건)`}
                </button>
                {scopedPhotos.length > 1 && (
                  <div className="nexus-sanctuary-nav-pair">
                    <button
                      type="button"
                      onClick={() =>
                        setActivePhotoIndex(
                          prev => (prev - 1 + scopedPhotos.length) % scopedPhotos.length,
                        )
                      }
                    >
                      ◀ 이전
                    </button>
                    <span>
                      {safePhotoIndex + 1} / {scopedPhotos.length}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePhotoIndex(prev => (prev + 1) % scopedPhotos.length)
                      }
                    >
                      다음 ▶
                    </button>
                  </div>
                )}
              </div>

              {currentPhoto ? (
                <div className="nexus-sanctuary-photo-card">
                  <img
                    src={currentPhoto.photoDataUrl}
                    alt={`${currentPhoto.siteName} ${currentPhoto.equipmentLabel} 점검 사진`}
                  />
                  <div className="nexus-sanctuary-photo-meta">
                    <div className="nexus-sanctuary-badges">
                      <span className="is-cyan">{currentPhoto.siteName}</span>
                      <span>{currentPhoto.equipmentLabel}</span>
                      <span>구체 #{currentPhoto.structuralNodeIndex}</span>
                      <span className={`is-status status-${currentPhoto.status}`}>
                        {currentPhoto.status === 'submitted_to_hq'
                          ? '검토 대기'
                          : currentPhoto.status === 'hq_verified_for_ceo'
                            ? '적합 승인됨'
                            : currentPhoto.status === 'revision_requested_hq'
                              ? '보완 요청됨'
                              : '경영진 보고완료'}
                      </span>
                    </div>
                    <h4>{currentPhoto.workActivity}</h4>
                    <p>{currentPhoto.inspectionPointSummary}</p>
                    <small>제출: {currentPhoto.uploadedBy}</small>

                    {effectiveRole === 'hq' && currentPhoto.status === 'submitted_to_hq' ? (
                      <div className="nexus-sanctuary-action-stack">
                        <input
                          type="text"
                          value={photoReviewNote}
                          onChange={e => setPhotoReviewNote(e.target.value)}
                          placeholder="본사 검토 의견 (선택 입력 · 미입력 시 표준 승인문구 적용)"
                          aria-label="사진 검토 의견 입력"
                        />
                        <div className="nexus-sanctuary-btn-row">
                          <button
                            type="button"
                            data-pure-orb-photo-approve="true"
                            className="is-approve"
                            onClick={() => handlePhotoReview('hq_verified_for_ceo')}
                          >
                            ✅ 적합 승인 후 다음 사진
                          </button>
                          <button
                            type="button"
                            data-pure-orb-photo-revise="true"
                            className="is-revise"
                            onClick={() => handlePhotoReview('revision_requested_hq')}
                          >
                            🔁 보완 재전송 요청
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="nexus-sanctuary-hint">
                        {effectiveRole === 'field'
                          ? '현장 권한에서는 열람만 가능합니다. 본사·대표이사 권한 전환 시 즉결 승인할 수 있습니다.'
                          : currentPhoto.hqReviewNote || '이미 처리된 점검 사진입니다.'}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="nexus-sanctuary-empty">
                  <p>현재 범위의 건설기계 점검 사진이 없습니다.</p>
                  <button type="button" onClick={onLoadSimulationData}>
                    ⚡ 다현장 모의 사진·사고 데이터 불러오기
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. 🌦️ 기상 경보 포털 */}
          {activePortal === 'weather' && (
            <div className="nexus-sanctuary-holo-body">
              {activeWeather && (
                <div className={`nexus-sanctuary-weather-hero level-${activeWeather.risk.level}`}>
                  <div className="nexus-sanctuary-weather-main">
                    <span className="nexus-sanctuary-weather-emoji" aria-hidden="true">
                      {activeWeather.weatherIcon}
                    </span>
                    <div>
                      <strong>
                        {activeWeather.regionLabel} ·{' '}
                        {activeWeather.source === 'offline_fallback'
                          ? activeWeather.weatherLabel
                          : `${activeWeather.weatherLabel} ${activeWeather.temperatureC.toFixed(1)}℃`}
                      </strong>
                      <p>{activeWeather.risk.headline}</p>
                      <small>
                        체감 {activeWeather.apparentTempC.toFixed(1)}℃ · 풍속{' '}
                        {activeWeather.windSpeedMs.toFixed(1)}m/s (순간돌풍{' '}
                        {activeWeather.windGustMs.toFixed(1)}m/s) · 강수{' '}
                        {activeWeather.precipitationMm.toFixed(1)}mm
                      </small>
                    </div>
                  </div>
                  <div className="nexus-sanctuary-weather-verdicts">
                    {activeWeather.risk.processAdvisories.map(adv => (
                      <div key={adv.process} className={`is-verdict status-${adv.status}`}>
                        <b>{adv.process}</b>
                        <span>{adv.note}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="nexus-sanctuary-site-weather-grid">
                {managedSites.map(site => {
                  const snap = weatherBySiteId[site.siteId];
                  const isCurrent = selectedSiteId === site.siteId;
                  return (
                    <button
                      key={site.siteId}
                      type="button"
                      className={`nexus-sanctuary-mini-site-card${isCurrent ? ' is-selected' : ''}`}
                      onClick={() => handleSelectSatelliteSite(site)}
                    >
                      <strong>{site.siteName}</strong>
                      <small>
                        {snap
                          ? `${snap.weatherIcon} ${snap.temperatureC.toFixed(1)}℃ · 💨 ${snap.windSpeedMs.toFixed(1)}m/s`
                          : '조회 중…'}
                      </small>
                    </button>
                  );
                })}
              </div>

              <div className="nexus-sanctuary-btn-row">
                <button
                  type="button"
                  data-pure-orb-weather-dispatch="true"
                  className="is-warn"
                  onClick={handleDispatchWeatherAlert}
                >
                  ⚡ 현장 기상 경보 공지 즉시 전파
                </button>
              </div>
            </div>
          )}

          {/* 3. 🛰️ 현장 위성 전환 포털 */}
          {activePortal === 'sites' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="nexus-sanctuary-sat-grid">
                {effectiveRole === 'hq' && (
                  <button
                    type="button"
                    data-pure-orb-site-card="all"
                    className={`nexus-sanctuary-sat-card${selectedSiteId === '' ? ' is-active' : ''}`}
                    onClick={() => handleSelectSatelliteSite(null)}
                  >
                    <strong>🌐 전사 통합 궤도</strong>
                    <span>모든 현장 미결 사진·사고·기상 한눈에 관제</span>
                  </button>
                )}
                {managedSites.map(site => {
                  const w = weatherBySiteId[site.siteId];
                  const sitePendingPhotos = equipmentReports.filter(
                    e =>
                      e.status === 'submitted_to_hq' &&
                      matchesScopedSiteRecord(
                        e.siteId,
                        `${e.siteName} ${e.workActivity}`,
                        site.siteId,
                      ),
                  ).length;
                  const siteAlerts = investigations.filter(
                    i =>
                      (i.status === 'ai_draft_pending_hq' || i.status === 'revision_requested') &&
                      matchesScopedSiteRecord(
                        i.siteId,
                        `${i.siteName} ${i.incidentTitle} ${i.rawSummary}`,
                        site.siteId,
                      ),
                  ).length;
                  const isActive = selectedSiteId === site.siteId;
                  return (
                    <button
                      key={site.siteId}
                      type="button"
                      data-pure-orb-site-card={site.siteId}
                      className={`nexus-sanctuary-sat-card${isActive ? ' is-active' : ''}`}
                      onClick={() => handleSelectSatelliteSite(site)}
                    >
                      <div className="nexus-sanctuary-sat-top">
                        <strong>🛰️ {site.siteName}</strong>
                        <em>#{site.focusNodeIndex}</em>
                      </div>
                      <span>
                        {site.regionLabel || '지역'} · {site.managerName}
                      </span>
                      <div className="nexus-sanctuary-badges">
                        {w && (
                          <span>
                            {w.weatherIcon} {w.temperatureC.toFixed(1)}℃ / 💨{' '}
                            {w.windSpeedMs.toFixed(1)}m/s
                          </span>
                        )}
                        {sitePendingPhotos > 0 && (
                          <span className="is-amber">사진 {sitePendingPhotos}건</span>
                        )}
                        {siteAlerts > 0 && <span className="is-red">사고 {siteAlerts}건</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. 🚨 사고 확인 포털 */}
          {activePortal === 'accident' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="nexus-sanctuary-action-stack">
                <input
                  type="text"
                  value={accidentNote}
                  onChange={e => setAccidentNote(e.target.value)}
                  placeholder="긴급 승인·보완·작업중지 지시 메모 입력 (선택)"
                  aria-label="사고조치 긴급 지시 메모"
                />
              </div>

              {scopedInvestigations.length === 0 && scopedStopWorkCases.length === 0 ? (
                <div className="nexus-sanctuary-empty">
                  <p>현재 결재 대기 중인 사고조사나 미해결 작업중지 건이 없습니다.</p>
                  <button type="button" onClick={onLoadSimulationData}>
                    ⚡ 다현장 모의 사진·사고 데이터 불러오기
                  </button>
                </div>
              ) : (
                <div className="nexus-sanctuary-incident-list">
                  {scopedInvestigations.slice(0, 4).map(inv => (
                    <article key={inv.investigationId} className="nexus-sanctuary-incident-card">
                      <div className="nexus-sanctuary-badges">
                        <span className="is-cyan">{inv.siteName}</span>
                        <span
                          className={
                            inv.status === 'hq_approved_propagated' ? 'is-green' : 'is-amber'
                          }
                        >
                          {inv.status === 'hq_approved_propagated'
                            ? '승인·전파 완료'
                            : inv.status === 'revision_requested'
                              ? '보완 요청됨'
                              : '본사 결재 대기'}
                        </span>
                      </div>
                      <h4>{inv.incidentTitle}</h4>
                      <p>{inv.rootCause || inv.sixW?.how || inv.rawSummary}</p>
                      {effectiveRole === 'hq' && inv.status !== 'hq_approved_propagated' && (
                        <div className="nexus-sanctuary-btn-row">
                          <button
                            type="button"
                            data-pure-orb-inv-approve="true"
                            className="is-approve"
                            onClick={() => handleApproveInvestigation(inv)}
                          >
                            ✅ 사고조사 승인·전 현장 전파
                          </button>
                          <button
                            type="button"
                            className="is-revise"
                            onClick={() => handleReviseInvestigation(inv)}
                          >
                            🔁 보완 지시
                          </button>
                        </div>
                      )}
                    </article>
                  ))}

                  {scopedStopWorkCases.slice(0, 4).map(c => (
                    <article key={c.caseId} className="nexus-sanctuary-incident-card is-stopwork">
                      <div className="nexus-sanctuary-badges">
                        <span className="is-red">
                          {c.stopWorkFlag ? '⛔ 작업중지 발동' : '⚠️ 시정 진행'}
                        </span>
                        <span>{c.locationLabel}</span>
                        <span>{c.matchedCaseCode}</span>
                      </div>
                      <h4>{c.actionTitle || c.matchedCaseTitle}</h4>
                      <p>{c.observationNote}</p>
                      <div className="nexus-sanctuary-btn-row">
                        <button
                          type="button"
                          data-pure-orb-case-directive="true"
                          className="is-danger"
                          onClick={() => handleUrgentCaseDirective(c)}
                        >
                          🚨 본사 긴급 통제 지시 전송
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. 🎙️ 경영진 결재·본사 전용 음성 지휘 코어 포털 */}
          {activePortal === 'voice' && (
            <div className="nexus-sanctuary-holo-body">
              <NexusVoiceOrbConsole
                compactSanctuary
                snapshot={voiceSnapshot}
                onExecuteIntent={(intent) => {
                  const res = onExecuteVoiceIntent(intent);
                  onShockwave('cyan');
                  return res;
                }}
                onVoiceStateChange={onVoiceStateChange}
              />
            </div>
          )}
        </section>
      )}

      {/* Minimal Glass Bottom Pill Dock (Zero Clutter) */}
      <nav className="nexus-sanctuary-dock" aria-label="퓨어 오브 즉결 지휘 독">
        <div className="nexus-sanctuary-orbit-pills" role="group" aria-label="구체 궤도 레이어">
          {LAYER_PILLS.map(pill => (
            <button
              key={pill.id}
              type="button"
              className={orbitLayer === pill.id ? 'is-active' : ''}
              onClick={() => {
                onSwitchOrbitLayer(pill.id);
                onShockwave('cyan');
              }}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="nexus-sanctuary-portal-pills">
          <button
            type="button"
            data-pure-orb-btn="photo"
            aria-pressed={activePortal === 'photo'}
            className={activePortal === 'photo' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('photo')}
          >
            <span className="portal-ico" aria-hidden="true">📸</span>
            <span className="is-desktop-only">사진 승인</span>
            <span className="is-mobile-only">사진</span>
            {pendingPhotoCount > 0 && <em>{pendingPhotoCount}</em>}
          </button>
          <button
            type="button"
            data-pure-orb-btn="weather"
            aria-pressed={activePortal === 'weather'}
            className={activePortal === 'weather' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('weather')}
          >
            <span className="portal-ico" aria-hidden="true">🌦️</span>
            <span className="is-desktop-only">기상 경보</span>
            <span className="is-mobile-only">기상</span>
            {weatherAlertCount > 0 && <em>{weatherAlertCount}</em>}
          </button>
          <button
            type="button"
            data-pure-orb-btn="sites"
            aria-pressed={activePortal === 'sites'}
            className={activePortal === 'sites' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('sites')}
          >
            <span className="portal-ico" aria-hidden="true">🛰️</span>
            <span className="is-desktop-only">현장 위성</span>
            <span className="is-mobile-only">위성</span>
          </button>
          <button
            type="button"
            data-pure-orb-btn="accident"
            aria-pressed={activePortal === 'accident'}
            className={activePortal === 'accident' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('accident')}
          >
            <span className="portal-ico" aria-hidden="true">🚨</span>
            <span className="is-desktop-only">사고 확인</span>
            <span className="is-mobile-only">사고</span>
            {accidentAlertCount > 0 && <em className="is-red">{accidentAlertCount}</em>}
          </button>
          <button
            type="button"
            data-pure-orb-btn="voice"
            aria-pressed={activePortal === 'voice'}
            className={`is-voice-pill${activePortal === 'voice' ? ' is-active' : ''}`}
            onClick={() => handleTogglePortal('voice')}
          >
            <span className="portal-ico" aria-hidden="true">🎙️</span>
            <span className="is-desktop-only">{voiceAccess.canUseVoice ? '음성 지휘' : '음성 결재'}</span>
            <span className="is-mobile-only">음성</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

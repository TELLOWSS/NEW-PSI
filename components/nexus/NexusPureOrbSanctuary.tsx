import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './NexusAetherSanctuary.css';
import { buildOrbOperations, isCurrentWeather, type OrbCaseFilter } from '../../utils/aetherOperations';
import { NEXUS_PIPELINE_STATUS_LABELS } from '../../utils/nexusQuickPipeline';
import { setActiveBackdropSiteId } from '../../utils/backdropSkinUtils';
import {
  playAetherAudioCue,
  triggerAetherHaptic,
} from '../../utils/aetherAudioHaptics';
import {
  buildExecutiveBriefingScript,
  playExecutiveBriefingLine,
  prefetchExecutiveBriefingLine,
  type AetherBriefingMode,
  type AetherBriefingVoicePersona,
} from '../../utils/aetherBriefingVoice';
import { subscribeAetherLivePulse } from '../../utils/aetherLivePulse';
import {
  composeAetherExecutiveSnapshot,
  downloadDataUrl,
} from '../../utils/aetherSnapshotExport';
import {
  buildAetherReplayFrames,
  computeAetherPhysicsTelemetry,
  type AetherActId,
  type AetherWhatIfOverride,
} from '../../utils/aetherSafetyMath';
import {
  readEquipmentPhotoSubmissions,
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
import {
  NEXUS_SPHERE_NODES_BY_LAYER,
  type NexusOrbitLayer,
  type NexusSphereNode,
} from '../../utils/nexusSphereProjection';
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
import {
  IconBolt,
  IconBriefing,
  IconCameraSnap,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconCrisisDiamond,
  IconHistory,
  IconMeteoVane,
  IconOrbitSatellite,
  IconPause,
  IconPhotoAperture,
  IconPin,
  IconPlay,
  IconRefresh,
  IconSliders,
  IconSoundOff,
  IconSoundOn,
  IconTelemetryDeck,
  IconVoiceWave,
  IconWallScreen,
} from './AetherIcons';
import {
  NexusAetherWebGLCore,
  type AetherChoreographyState,
  type AetherPickHandle,
  type AetherPickHit,
  type AetherPointerNdc,
  type AetherSatelliteNode,
} from './NexusAetherWebGLCore';
import { NexusSpatialPhotoViewer } from './NexusSpatialPhotoViewer';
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
  onFocusLayerNode: (index: number) => void;
  onFocusStructuralNode: (nodeIndexStr?: string) => void;
}

const LAYER_PILLS: readonly { id: NexusOrbitLayer; code: string; label: string }[] = [
  { id: 'cycle', code: '01', label: '5단계 순환' },
  { id: 'modules', code: '02', label: '6대 핵심' },
  { id: 'structural', code: '03', label: '10대 골조' },
];

const AETHER_ACTS: readonly {
  id: AetherActId;
  code: string;
  short: string;
  title: string;
  insight: string;
  originY: number;
}[] = [
  { id: 0, code: '01', short: '태양·락온', title: 'SOLAR // LOCK-ON', insight: '전사 위험 노드 레이저 조준', originY: 475 },
  { id: 1, code: '02', short: '3D 차트', title: '3D // HOLOGRAM BAR', insight: '풍속·사진대기 3D 입체 투사', originY: 310 },
  { id: 2, code: '03', short: '실린더 드럼', title: '360° // DATA DRUM', insight: '36채널 안전 스펙트럼 회전', originY: 475 },
  { id: 3, code: '04', short: '지평선·위성', title: 'HORIZON // SWARM', insight: '원근 지형 스캔 및 위성 궤도', originY: 390 },
  { id: 4, code: '05', short: '은하 소용돌이', title: 'VORTEX // SYNAPSE', insight: '전사 안전 데이터 광자 확산', originY: 475 },
];

const kstClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const formatKstClock = (date: Date) => kstClock.format(date) + ' KST';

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
  onFocusLayerNode,
  onFocusStructuralNode,
}) => {
  const [activePortal, setActivePortal] = useState<SanctuaryPortalId>(null);
  const [weatherRecords, setWeatherRecords] = useState<Record<string, SiteWeatherSnapshot>>(() => {
    const initial: Record<string, SiteWeatherSnapshot> = {};
    for (const site of managedSites) {
      const region = resolveSiteRegion(site.regionCode, site.siteName);
      const cached = getCachedSiteWeather(region.code);
      if (cached) initial[site.siteId] = cached;
    }
    return initial;
  });
  const [refreshId, setRefreshId] = useState(0);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherTime, setWeatherTime] = useState(Date.now);
  const [caseFilter, setCaseFilter] = useState<OrbCaseFilter>('open');
  const [priorityIndex, setPriorityIndex] = useState(0);
  const [photoFilterPendingOnly, setPhotoFilterPendingOnly] = useState(true);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [photoReviewNote, setPhotoReviewNote] = useState('');
  const [accidentNote, setAccidentNote] = useState('');
  const [sanctuaryToast, setSanctuaryToast] = useState('');
  const [voicePolicy, setVoicePolicy] = useState(() => readVoiceGovernancePolicy());
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [clockLabel, setClockLabel] = useState(() => formatKstClock(new Date()));
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 780px)').matches : false,
  );
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  // Dynamic WebGL VFX nonces, 5-Act autonomous morphing & interactive drag/magnetic pointer
  const [activeAct, setActiveAct] = useState<AetherActId>(0);
  const [autoActCycle, setAutoActCycle] = useState(true);
  const [manualActLocked, setManualActLocked] = useState(false);
  const [simMode, setSimMode] = useState<'live' | 'replay' | 'sim'>('live');
  const [replayStep, setReplayStep] = useState(0);
  const [replayHeld, setReplayHeld] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [whatIf, setWhatIf] = useState<AetherWhatIfOverride>({
    windGustDeltaMs: 0,
    approveAllPhotos: false,
    clearStopWork: false,
  });
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [briefingActive, setBriefingActive] = useState(false);
  const [briefingVoice, setBriefingVoice] = useState<AetherBriefingVoicePersona>('Charon');
  const [briefingMode, setBriefingMode] = useState<AetherBriefingMode>('subtitle_only');
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingEnergy, setBriefingEnergy] = useState(0);
  const [wallMode, setWallMode] = useState(false);
  const [wallIdle, setWallIdle] = useState(false);
  const [confirmedPlan, setConfirmedPlan] = useState<string | null>(null);
  const [floatingAnchors, setFloatingAnchors] = useState<
    Array<{ metaIdx: number; label: string; scorePct: number; x: number; y: number; opacity: number }>
  >([]);
  const [livePulseCount, setLivePulseCount] = useState(0);
  const [hoverPick, setHoverPick] = useState<{ hit: AetherPickHit; label: string; detail: string } | null>(null);
  const webglPickRef = useRef<AetherPickHandle | null>(null);
  const [pointerNdc, setPointerNdc] = useState<AetherPointerNdc>({ x: 0, y: 0, active: false });
  const [vortexNonce, setVortexNonce] = useState(0);
  const [absorbNonce, setAbsorbNonce] = useState(0);
  const [localShock, setLocalShock] = useState<{ nonce: number; tone: OrbShockwaveTone }>({
    nonce: 0,
    tone: 'cyan',
  });
  const [dragAngles, setDragAngles] = useState({ yaw: 0.18, pitch: 0.16 });
  const lastTapTimeRef = useRef(0);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseYaw: number; basePitch: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    baseYaw: 0.18,
    basePitch: 0.16,
    moved: false,
  });
  const toastTimerRef = useRef<number | null>(null);

  const triggerVortex = useCallback(() => setVortexNonce(n => n + 1), []);
  const triggerAbsorb = useCallback(() => setAbsorbNonce(n => n + 1), []);
  const fireShockwave = useCallback(
    (tone: OrbShockwaveTone) => {
      setLocalShock(prev => ({ nonce: prev.nonce + 1, tone }));
      onShockwave(tone);
    },
    [onShockwave],
  );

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
    if (typeof window === 'undefined') return;
    const mqMob = window.matchMedia('(max-width: 780px)');
    const mqRed = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMob = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    const onRed = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mqMob.addEventListener('change', onMob);
    mqRed.addEventListener('change', onRed);
    return () => {
      mqMob.removeEventListener('change', onMob);
      mqRed.removeEventListener('change', onRed);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setClockLabel(formatKstClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, [open]);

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
    if (!open) return;
    const previous = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (activePortal) {
      dialogRef.current?.querySelector<HTMLElement>('[data-pure-orb-panel]')?.focus({ preventScroll: true });
    }
    if (activePortal || isMobile) {
      setTelemetryOpen(false);
      setSimMode('live');
    }
  }, [activePortal, isMobile]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Tab' && dialogRef.current) {
        const targets = Array.from<HTMLElement>(dialogRef.current.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex="0"]',
        )).filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
        const first = targets[0], last = targets[targets.length - 1];
        const focused = document.activeElement;
        if (first && (!dialogRef.current.contains(focused) || (ev.shiftKey
          ? focused === first || focused === dialogRef.current : focused === last))) {
          ev.preventDefault();
          (ev.shiftKey ? last : first).focus();
        }
      }
      const targetTag = (ev.target as HTMLElement | null)?.tagName;
      if (
        !isMobile && !ev.ctrlKey && !ev.altKey && !ev.metaKey &&
        (ev.key === 'w' || ev.key === 'W') &&
        targetTag !== 'INPUT' &&
        targetTag !== 'TEXTAREA' &&
        targetTag !== 'SELECT'
      ) {
        ev.preventDefault();
        setWallMode(prev => !prev);
        setWallIdle(false);
        return;
      }
      if (ev.key !== 'Escape' || ev.isComposing) return;
      if (confirmedPlan) {
        ev.stopPropagation();
        setConfirmedPlan(null);
        return;
      }
      if (document.querySelector('[data-spatial-lightbox="true"]')) {
        return;
      }
      if (wallMode) {
        ev.stopPropagation();
        setWallMode(false);
        setWallIdle(false);
        return;
      }
      if (activePortal !== null) {
        ev.stopPropagation();
        setActivePortal(null);
        return;
      }
      if (telemetryOpen) {
        ev.stopPropagation();
        setTelemetryOpen(false);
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
  }, [open, activePortal, telemetryOpen, wallMode, isMobile, onClose, confirmedPlan]);

  useEffect(() => {
    if (!open || managedSites.length === 0) return;
    let cancelled = false;
    const requests = new Map<string, Promise<SiteWeatherSnapshot>>();
    setWeatherLoading(true);
    void Promise.all(managedSites.map(async site => {
      const region = resolveSiteRegion(site.regionCode, site.siteName);
      const request = requests.get(region.code) ?? fetchSiteWeather(region, { forceRefresh: refreshId > 0 });
      requests.set(region.code, request);
      return [site.siteId, await request] as const;
    })).then(entries => {
      if (!cancelled) setWeatherRecords(Object.fromEntries(entries));
    }).finally(() => {
      if (!cancelled) {
        setWeatherTime(Date.now());
        setWeatherLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [open, managedSites, refreshId]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setRefreshId(n => n + 1), 15 * 60_000);
    const tick = window.setInterval(() => setWeatherTime(Date.now()), 30_000);
    return () => { window.clearInterval(timer); window.clearInterval(tick); };
  }, [open]);

  const weatherBySiteId = useMemo(() => {
    const current: Record<string, SiteWeatherSnapshot> = {};
    for (const site of managedSites) {
      const w = weatherRecords[site.siteId];
      if (isCurrentWeather(w, weatherTime) && w.regionCode === resolveSiteRegion(site.regionCode, site.siteName).code) {
        current[site.siteId] = w;
      }
    }
    return current;
  }, [managedSites, weatherRecords, weatherTime]);

  const activeSiteMeta = managedSites.find(s => s.siteId === selectedSiteId);
  const allSites = effectiveRole === 'hq' && !selectedSiteId;
  const sitePhotos = useMemo(() => allSites ? equipmentReports : equipmentReports.filter(e =>
    activeSiteMeta && matchesScopedSiteRecord(e.siteId, e.siteName + ' ' + e.workActivity, activeSiteMeta.siteId)
  ), [allSites, activeSiteMeta, equipmentReports]);

  const operations = useMemo(() => buildOrbOperations(
    sitePhotos,
    allSites ? investigations : investigations.filter(i => activeSiteMeta &&
      matchesScopedSiteRecord(i.siteId, [i.siteName, i.incidentTitle, i.rawSummary].join(' '), activeSiteMeta.siteId)),
    allSites ? pipelineCases : pipelineCases.filter(c => activeSiteMeta &&
      matchesScopedSiteRecord(c.siteId, [c.locationLabel, c.actionTitle || c.matchedCaseTitle, c.observationNote].join(' '), activeSiteMeta.siteId)),
    allSites ? managedSites : activeSiteMeta ? [activeSiteMeta] : [],
    weatherBySiteId,
  ), [sitePhotos, allSites, activeSiteMeta, investigations, pipelineCases, managedSites, weatherBySiteId]);

  const { pending, reviews, history, stopped, actions, alerts, missing, priorities } = operations;
  const pendingPhotoCount = pending.length;
  const scopedPhotos = photoFilterPendingOnly ? pending : sitePhotos;
  const accidentAlertCount = reviews.length + stopped.length + actions.length;
  const weatherAlertCount = alerts.length;
  const weatherSite = activeSiteMeta ?? alerts[0] ?? (allSites ? managedSites
    .filter(s => weatherBySiteId[s.siteId])
    .sort((a, b) => weatherBySiteId[b.siteId].windGustMs - weatherBySiteId[a.siteId].windGustMs)[0] : undefined);
  const activeWeather = weatherSite ? weatherBySiteId[weatherSite.siteId] : undefined;
  const scopedInvestigations = caseFilter === 'history' ? history :
    caseFilter === 'open' || caseFilter === 'investigations' ? reviews : [];
  const scopedStopWorkCases = caseFilter === 'open' ? [...stopped, ...actions] :
    caseFilter === 'stopped' ? stopped : caseFilter === 'actions' ? actions : [];
  const priority = priorities[priorityIndex % priorities.length];

  const safePhotoIndex =
    scopedPhotos.length === 0 ? 0 : Math.min(activePhotoIndex, scopedPhotos.length - 1);
  const currentPhoto = scopedPhotos[safePhotoIndex] ?? null;
  const prevPhoto =
    scopedPhotos.length > 1
      ? scopedPhotos[(safePhotoIndex - 1 + scopedPhotos.length) % scopedPhotos.length]
      : null;
  const nextPhoto =
    scopedPhotos.length > 1 ? scopedPhotos[(safePhotoIndex + 1) % scopedPhotos.length] : null;

  useEffect(() => {
    setActivePhotoIndex(0);
    setPriorityIndex(0);
    setCaseFilter('open');
    setAccidentNote('');
  }, [selectedSiteId, effectiveRole]);

  useEffect(() => { setPhotoReviewNote(''); }, [currentPhoto?.submissionId]);
  useEffect(() => { setConfirmedPlan(null); }, [simMode, activePortal, selectedSiteId, effectiveRole, whatIf]);

  const totalAlertCount = pendingPhotoCount + weatherAlertCount + accidentAlertCount;

  const voiceAccess = useMemo(
    () => evaluateVoiceOrbAccess(effectiveRole, voicePolicy),
    [effectiveRole, voicePolicy],
  );

  const layerNodes = useMemo(() => NEXUS_SPHERE_NODES_BY_LAYER[orbitLayer] ?? [], [orbitLayer]);

  const satellites = useMemo<AetherSatelliteNode[]>(() => {
    return managedSites.slice(0, 12).map(site => {
      const w = weatherBySiteId[site.siteId];
      const hasInv = investigations.some(
        i =>
          (i.status === 'ai_draft_pending_hq' || i.status === 'revision_requested') &&
          matchesScopedSiteRecord(i.siteId, `${i.siteName} ${i.incidentTitle}`, site.siteId),
      );
      const hasPhoto = equipmentReports.some(
        e =>
          e.status === 'submitted_to_hq' &&
          matchesScopedSiteRecord(e.siteId, `${e.siteName} ${e.workActivity}`, site.siteId),
      );
      const hasStop = pipelineCases.some(c =>
        c.status !== 'closed' && c.stopWorkFlag &&
        matchesScopedSiteRecord(c.siteId, `${c.locationLabel} ${c.actionTitle || c.matchedCaseTitle} ${c.observationNote}`, site.siteId),
      );
      const status: AetherSatelliteNode['status'] =
        w?.risk.level === 'stop_work' || hasInv || hasStop
          ? 'alert'
          : w?.risk.level === 'caution' || hasPhoto
            ? 'caution'
            : 'calm';
      return {
        id: site.siteId,
        label: site.shortLabel || site.siteName,
        status,
        selected: selectedSiteId === site.siteId,
      };
    });
  }, [managedSites, weatherBySiteId, investigations, pipelineCases, equipmentReports, selectedSiteId]);

  const choreographyState: AetherChoreographyState = useMemo(() => {
    if (activePortal === 'photo') return 'crown_photo';
    if (activePortal === 'weather') return 'meteo_topo';
    if (activePortal === 'sites') return 'vortex_jump';
    if (activePortal === 'accident') return 'crisis_lockon';
    if (activePortal === 'voice') return 'acoustic_voice';
    return 'sovereign';
  }, [activePortal]);

  const accentTone: 'gold' | 'cyan' | 'crimson' | 'emerald' = useMemo(() => {
    if (activePortal === 'accident' || activeWeather?.risk.level === 'stop_work' || accidentAlertCount > 0) {
      return 'crimson';
    }
    if (activePortal === 'weather' || activePortal === 'sites') return 'cyan';
    if (activePortal === 'photo') return 'emerald';
    return 'gold';
  }, [activePortal, activeWeather, accidentAlertCount]);

  const voiceEnergy = voiceOrbState === 'speaking' ? 0.85 : voiceOrbState === 'listening' ? 0.62 : 0;

  const mathInput = useMemo(() => ({
    managedSites, selectedSiteId, weatherBySiteId, equipmentReports, investigations, pipelineCases, orbitLayer,
  }), [managedSites, selectedSiteId, weatherBySiteId, equipmentReports, investigations, pipelineCases, orbitLayer]);
  const liveMath = useMemo(() => computeAetherPhysicsTelemetry(mathInput), [mathInput]);
  const aetherMath = useMemo(() => simMode === 'sim'
    ? computeAetherPhysicsTelemetry({ ...mathInput, whatIf }) : liveMath,
  [simMode, mathInput, whatIf, liveMath]);
  const replayFrames = useMemo(() => simMode === 'replay' ? buildAetherReplayFrames(mathInput) : [],
    [simMode, mathInput]);

  const displayedMath =
    simMode === 'replay' && replayFrames[replayStep]
      ? replayFrames[replayStep].telemetry
      : aetherMath;

  // V6/V8 Autonomous 5-Act Morphing Sequencer (halts cleanly when manual/urgent lock or briefing active)
  useEffect(() => {
    if (
      !open ||
      paused ||
      reducedMotion ||
      activePortal !== null ||
      !autoActCycle ||
      manualActLocked ||
      briefingActive ||
      (displayedMath.urgentLock.active && !manualActLocked && simMode === 'live')
    ) {
      return;
    }
    const id = window.setTimeout(() => {
      setActiveAct(prev => ((prev + 1) % 5) as AetherActId);
    }, 7500);
    return () => window.clearTimeout(id);
  }, [
    open,
    paused,
    reducedMotion,
    activePortal,
    autoActCycle,
    activeAct,
    briefingActive,
    displayedMath.urgentLock.active,
    manualActLocked,
    simMode,
  ]);

  // V8 Risk-First Auto-Lock: snaps orb onto urgent root-cause act until user manually overrides
  useEffect(() => {
    if (!open || paused || simMode !== 'live' || briefingActive || manualActLocked || activePortal !== null) {
      return;
    }
    if (displayedMath.urgentLock.active && activeAct !== displayedMath.urgentLock.recommendedAct) {
      setActiveAct(displayedMath.urgentLock.recommendedAct);
    }
  }, [
    open,
    paused,
    simMode,
    briefingActive,
    manualActLocked,
    activePortal,
    displayedMath.urgentLock.active,
    displayedMath.urgentLock.recommendedAct,
    activeAct,
  ]);

  // V8 24H Non-Destructive Replay Stepper (6s full trajectory across 6 frames)
  useEffect(() => {
    if (!open || simMode !== 'replay') {
      setReplayStep(0);
      setReplayHeld(false);
      return;
    }
    if (paused || reducedMotion || replayHeld || activePortal || briefingActive) return;
    const timer = window.setInterval(() => {
      setReplayStep(prev => (prev + 1) % replayFrames.length);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, simMode, paused, reducedMotion, replayHeld, activePortal, briefingActive, replayFrames.length]);

  // V9 3-Tier Neural Studio AI Briefing + Lip-Sync & Subtitle Teleprompter
  const orbitLayerLabelForSpeech = LAYER_PILLS.find(p => p.id === orbitLayer)?.label ?? '골조';
  const briefingScripts = useMemo(
    () => buildExecutiveBriefingScript(displayedMath, orbitLayerLabelForSpeech),
    [displayedMath, orbitLayerLabelForSpeech],
  );

  useEffect(() => {
    if (!open || !briefingActive || activePortal !== null) {
      setBriefingEnergy(0);
      setBriefingLoading(false);
      return;
    }
    if (audioEnabled && activeAct < 4) {
      const nextActId = (activeAct + 1) as AetherActId;
      prefetchExecutiveBriefingLine(briefingScripts[nextActId].spokenText, briefingVoice);
    }
    const line = briefingScripts[activeAct];
    const ctrl = playExecutiveBriefingLine({
      text: line.spokenText,
      voiceName: briefingVoice,
      audioEnabled,
      durationFallbackMs: 6000,
      onMode: setBriefingMode,
      onLoading: setBriefingLoading,
      onVoiceEnergy: setBriefingEnergy,
      onDone: () => {
        if (activeAct < 4) {
          setActiveAct((activeAct + 1) as AetherActId);
        } else {
          setBriefingActive(false);
          setBriefingLoading(false);
          setBriefingEnergy(0);
          showToast('EXECUTIVE BRIEFING · 5막 브리핑 완료');
        }
      },
    });
    return () => {
      ctrl.cancel();
    };
  }, [open, briefingActive, activePortal, activeAct, audioEnabled, briefingVoice, briefingScripts, showToast]);

  // V9 Act 1 Top-2 3D Projected Floating Labels (rAF synchronized at ~50ms cadence)
  useEffect(() => {
    if (!open || isMobile || activeAct !== 1 || activePortal !== null) {
      setFloatingAnchors([]);
      return;
    }
    const top2Metas = [...displayedMath.barMetas]
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    const topIndices = top2Metas.map(m => m.index);
    const updateAnchors = () => {
      const pts = webglPickRef.current?.getProjectedBars(topIndices) || [];
      const next = pts.map(pt => {
        const meta = displayedMath.barMetas[pt.index];
        const compactLabel = (meta?.label || `채널 ${pt.index + 1}`).split('·')[0].trim();
        return {
          metaIdx: pt.index,
          label: compactLabel,
          scorePct: Math.round((meta?.score ?? 0.5) * 100),
          x: Math.round(pt.x),
          y: Math.round(Math.max(76, pt.y - 16)),
          opacity: pt.z < -0.45 ? 0.72 : 1,
        };
      });
      setFloatingAnchors(next);
    };
    updateAnchors();
    if (paused || reducedMotion) return;
    let rafId = 0;
    let lastTick = 0;
    const step = (now: number) => {
      if (now - lastTick >= 50) {
        lastTick = now;
        updateAnchors();
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, isMobile, activeAct, activePortal, displayedMath.barMetas, paused, reducedMotion]);

  // V9 Command Wall Ambient Idle Fade (20s)
  useEffect(() => {
    if (!open || !wallMode || activePortal !== null) {
      setWallIdle(false);
      return;
    }
    const id = window.setTimeout(() => setWallIdle(true), 20_000);
    return () => window.clearTimeout(id);
  }, [open, wallMode, activePortal, pointerNdc.x, pointerNdc.y, activeAct]);

  // V9 Live Pulse Real-Time Field Event Meteor Shockwave Subscription
  useEffect(() => {
    if (!open) return;
    return subscribeAetherLivePulse(ev => {
      if (effectiveRole === 'field' && (!selectedSiteId || ev.siteId !== selectedSiteId)) return;
      setLivePulseCount(n => n + 1);
      triggerVortex();
      fireShockwave(ev.tone);
      playAetherAudioCue('pulse', audioEnabled);
      showToast(ev.label);
    });
  }, [open, effectiveRole, selectedSiteId, audioEnabled, triggerVortex, fireShockwave, showToast]);

  if (!open) return null;

  const handleTogglePortal = (id: Exclude<SanctuaryPortalId, null>) => {
    if (id === 'sites' && activePortal !== id) triggerVortex();
    if (id === 'accident') setCaseFilter('open');
    setActivePortal(prev => prev === id ? null : id);
  };

  const cycleOrbitStep = (delta: -1 | 1) => {
    const idx = LAYER_PILLS.findIndex(p => p.id === orbitLayer);
    const next = LAYER_PILLS[(idx + delta + LAYER_PILLS.length) % LAYER_PILLS.length];
    onSwitchOrbitLayer(next.id);
    fireShockwave('cyan');
  };

  const handlePhotoReview = (decision: 'hq_verified_for_ceo' | 'revision_requested_hq') => {
    if (effectiveRole !== 'hq' || currentPhoto?.status !== 'submitted_to_hq') return;
    const reports = readEquipmentPhotoSubmissions();
    const latest = reports.find(p => p.submissionId === currentPhoto.submissionId);
    if (latest?.status !== 'submitted_to_hq' || latest.siteId !== currentPhoto.siteId || latest.updatedAt !== currentPhoto.updatedAt) {
      onEquipmentReportsChange(reports);
      showToast('사진 상태가 변경되었습니다. 다시 확인하세요.');
      return;
    }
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
        triggerAbsorb();
        triggerVortex();
        fireShockwave('emerald');
        playAetherAudioCue('approve', audioEnabled);
        triggerAetherHaptic([14, 24, 18], !reducedMotion);
        showToast(`${currentPhoto.siteName} · ${currentPhoto.equipmentLabel} 적합 승인 → 코어 흡수 완료`);
      } else {
        fireShockwave('amber');
        playAetherAudioCue('pulse', audioEnabled);
        triggerAetherHaptic(14, !reducedMotion);
        showToast(`${currentPhoto.siteName} · ${currentPhoto.equipmentLabel} 보완 재전송 요청 완료`);
      }
      // Removing a reviewed photo shifts its successor into the current slot.
      setActivePhotoIndex(photoFilterPendingOnly
        ? safePhotoIndex >= scopedPhotos.length - 1 ? 0 : safePhotoIndex
        : (safePhotoIndex + 1) % scopedPhotos.length);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '사진 승인 처리 중 오류가 발생했습니다.');
    }
  };

  const handleDispatchWeatherAlert = () => {
    if (effectiveRole !== 'hq' || !activeSiteMeta || !isCurrentWeather(activeWeather, Date.now())) return;
    const siteLabel = activeSiteMeta.siteName;
    if (!window.confirm(siteLabel + ' 기상 정보를 전 현장 공지로 등록할까요?')) return;
    const w = activeWeather;
    const summaryText = `${w.weatherLabel} ${w.temperatureC.toFixed(1)}℃ · 풍속 ${w.windSpeedMs.toFixed(1)}m/s (돌풍 ${w.windGustMs.toFixed(1)}m/s) · ${w.risk.badgeText}`;
    const advisories = w.risk.processAdvisories.map(p => `[${p.process}] ${p.note}`).join(' / ');
    createSafetyNotice({
      title: `[AETHER 기상 경보] ${siteLabel} — ${summaryText}`,
      body: `${w?.risk.recommendedAction || '강풍·강수 기준 초과 공종 작업 점검 실시'}\n세부 공정 권고: ${advisories}`,
      priority: w?.risk.level === 'stop_work' ? 'emergency' : 'priority',
      scope: 'all',
      siteName: siteLabel,
      authorName: '본사 안전총괄 (AETHER)',
      pinned: true,
    });
    fireShockwave(w?.risk.level === 'stop_work' ? 'crimson' : 'amber');
    playAetherAudioCue('alert', audioEnabled);
    triggerAetherHaptic([24, 30, 24], !reducedMotion);
    showToast(`${siteLabel} 기상 정보를 전 현장 공지로 등록했습니다.`);
  };

  const handleSelectSatelliteSite = (site: NexusManagedSite | null) => {
    if (effectiveRole !== 'hq') return;
    const nextId = site?.siteId || '';
    setConfirmedPlan(null);
    onSelectSite(nextId);
    triggerVortex();
    if (site) {
      setActiveBackdropSiteId(site.siteId);
      onSwitchOrbitLayer('structural');
      onFocusStructuralNode(site.focusNodeIndex);
      fireShockwave('cyan');
      playAetherAudioCue('pulse', audioEnabled);
      triggerAetherHaptic(12, !reducedMotion);
      showToast(`ORBIT JUMP · ${site.siteName} (#${site.focusNodeIndex}) 궤도 동기화`);
    } else {
      fireShockwave('cyan');
      playAetherAudioCue('pulse', audioEnabled);
      showToast('ORBIT JUMP · 전사 통합 궤도로 복귀했습니다.');
    }
  };

  const handleApproveInvestigation = (inv: NexusAiInvestigationRecord) => {
    try {
      const res = approveAiInvestigationAndPropagate(inv.investigationId, {
        approverLabel: '본사 CSO·안전보건실장 (퓨어오브)',
        approvalNote:
          accidentNote.trim() || '에테르 지휘실 즉결 승인 → 3축 관제 및 전 현장 전파 완료',
      });
      onInvestigationsChange([...res.updatedInvestigations]);
      onPipelineCasesChange([
        res.promotedPipelineCase,
        ...pipelineCases.filter(c => c.caseId !== res.promotedPipelineCase.caseId),
      ]);
      setAccidentNote('');
      triggerAbsorb();
      triggerVortex();
      fireShockwave('emerald');
      playAetherAudioCue('approve', audioEnabled);
      triggerAetherHaptic([14, 24, 18], !reducedMotion);
      showToast(`"${inv.incidentTitle}" 정화 승인 · 전 현장 안전조치 전파 완료`);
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
          '에테르 긴급검토: 근본원인 및 재발방지 실효성 보완 후 재상신 바랍니다.',
      });
      onInvestigationsChange([...updated]);
      setAccidentNote('');
      fireShockwave('amber');
      showToast(`"${inv.incidentTitle}" 현장 보완 재작성 지시 전달 완료`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '보완 지시 처리 중 오류가 발생했습니다.');
    }
  };

  const handleUrgentCaseDirective = (c: NexusPipelineCase) => {
    if (effectiveRole !== 'hq' || c.status === 'closed') return;
    const updated = addHqDirectiveToPipelineCase(c.caseId, {
      actorLabel: '본사 안전총괄 (AETHER 긴급지휘)',
      note:
        accidentNote.trim() ||
        '작업 구역 즉시 출입통제 유지 · 조치 완료 및 보강 증빙 사진 업로드 전까지 재개 금지',
    });
    onPipelineCasesChange(updated);
    setAccidentNote('');
    fireShockwave('crimson');
    playAetherAudioCue('alert', audioEnabled);
    triggerAetherHaptic([28, 30, 28], !reducedMotion);
    showToast(`${c.locationLabel} "${c.actionTitle || c.matchedCaseTitle}" 본사 긴급 통제 지시 발령`);
  };

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement).closest('button, input, section, nav, header, aside')) return;
    dragRef.current = {
      active: true,
      startX: ev.clientX,
      startY: ev.clientY,
      baseYaw: dragAngles.yaw,
      basePitch: dragAngles.pitch,
      moved: false,
    };
  };

  const handleCaptureSnapshot = async () => {
    const webglDataUrl = webglPickRef.current?.captureFrameDataUrl() || null;
    const pngUrl = await composeAetherExecutiveSnapshot({
      webglDataUrl,
      telemetry: displayedMath,
      activeAct,
      scopeTitle: simMode === 'live' ? scopeTitle : '[가상 시나리오] ' + scopeTitle,
      clockLabel,
    });
    if (!pngUrl) {
      showToast('브라우저 환경에서 스냅샷 이미지를 생성할 수 없습니다.');
      return;
    }
    downloadDataUrl(pngUrl, `psi-aether-snapshot-${Date.now()}.png`);
    playAetherAudioCue('approve', audioEnabled);
    showToast('EXECUTIVE SNAPSHOT · 브리핑 PNG 스냅샷 저장 완료');
  };

  const approveTargets = whatIf.approveAllPhotos ? pending : [];
  const includeNotice = (whatIf.windGustDeltaMs ?? 0) >= 6;
  const canApply = effectiveRole === 'hq' && simMode === 'sim' && (allSites || !!activeSiteMeta) &&
    (approveTargets.length > 0 || includeNotice);
  const planKey = canApply ? JSON.stringify([selectedSiteId, whatIf, approveTargets.map(p => [p.submissionId, p.updatedAt])]) : null;
  const simApplyConfirmOpen = canApply && confirmedPlan === planKey;

  const handleApplyWhatIfAction = () => {
    if (!simApplyConfirmOpen) return;
    let appliedActions = 0;
    let failed = 0;
    if (approveTargets.length) {
      let currentReports = readEquipmentPhotoSubmissions();
      const fresh = new Map(currentReports.map(p => [p.submissionId, p]));
      if (approveTargets.some(p => {
        const record = fresh.get(p.submissionId);
        return record?.status !== 'submitted_to_hq' || record.updatedAt !== p.updatedAt || record.siteId !== p.siteId;
      })) {
        setConfirmedPlan(null);
        onEquipmentReportsChange(currentReports);
        showToast('사진 목록이 변경되었습니다. 대상을 다시 확인하세요.');
        return;
      }
      for (const p of approveTargets) {
        try {
          currentReports = reviewEquipmentPhotoByHq(p.submissionId, {
            decision: 'hq_verified_for_ceo',
            reviewerLabel: '본사 안전총괄 (What-If 일괄 결재)',
            reviewNote: '퓨어 오브 What-If 시뮬레이션 검증 후 일괄 승인 확정',
          });
          appliedActions += 1;
        } catch {
          failed += 1;
        }
      }
      onEquipmentReportsChange(currentReports);
    }
    if (includeNotice) {
      createSafetyNotice({
        title: `[AETHER 시뮬 경보] ${scopeTitle} — 돌풍 +${(whatIf.windGustDeltaMs ?? 0).toFixed(1)}m/s 대비 사전 통제`,
        body: '강풍 상승 시나리오 기반 타워크레인·고소작업대 사전 풍속 점검 및 인양 통제 권고',
        priority: 'emergency',
        scope: 'all',
        siteName: scopeTitle,
        authorName: '본사 안전총괄 (What-If 즉결)',
        pinned: true,
      });
      appliedActions += 1;
    }
    setConfirmedPlan(null);
    setSimMode('live');
    setWhatIf({ windGustDeltaMs: 0, approveAllPhotos: false, clearStopWork: false });
    if (appliedActions > 0) triggerAbsorb();
    fireShockwave(failed ? 'amber' : 'emerald');
    showToast('실제 반영 ' + appliedActions + '건' + (failed ? ' · 사진 승인 실패 ' + failed + '건' : ''));
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (wallIdle) setWallIdle(false);
    if (typeof window !== 'undefined') {
      setPointerNdc({
        x: (ev.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
        y: 1 - (ev.clientY / Math.max(1, window.innerHeight)) * 2,
        active: true,
      });
    }
    if (!dragRef.current.active) {
      if (!isMobile && activePortal === null && webglPickRef.current) {
        const overButton = (ev.target as HTMLElement).closest('button, input, section, nav, header, aside');
        if (overButton) {
          if (hoverPick) setHoverPick(null);
        } else {
          const hit = webglPickRef.current.hitTest(ev.clientX, ev.clientY);
          if (hit?.kind === 'bar') {
            const meta = displayedMath.barMetas[hit.index];
            if (meta) {
              setHoverPick({
                hit,
                label: meta.label,
                detail:
                  meta.kind === 'site'
                    ? `미결 ${meta.pendingCount}건 · SLA ${meta.slaWaitHours}h · 오픈 ${meta.openCaseCount}건`
                    : `사진 대기 ${meta.pendingCount}건 · 점검/사고 ${meta.openCaseCount + meta.openInvCount}건`,
              });
            }
          } else if (hit?.kind === 'satellite' && hit.id) {
            const site = displayedMath.rankedSites.find(s => s.siteId === hit.id);
            if (site) {
              setHoverPick({
                hit,
                label: `${site.shortLabel} (${Math.round(site.riskScore * 100)}%)`,
                detail: site.vetoReason
                  ? `${site.vetoReason} · 대기 ${site.pendingPhotoCount}건`
                  : `풍속 ${site.windGustMs}m/s · 대기 ${site.pendingPhotoCount}건`,
              });
            }
          } else if (hit?.kind === 'spectrum') {
            setHoverPick({
              hit,
              label: `${currentLayerMeta.label} 스펙트럼 채널`,
              detail: `${displayedMath.peakSpectrumNodeLabel} · 클릭 시 집중 점검`,
            });
          } else if (hit?.kind === 'horizon') {
            setHoverPick({
              hit,
              label: `기상 동압 지평선 ${displayedMath.maxWindPressurePa.toFixed(1)}Pa`,
              detail: `${displayedMath.peakWindSiteLabel} ${displayedMath.peakWindGustMs.toFixed(1)}m/s · 클릭 시 기상 경보`,
            });
          } else if (hoverPick) {
            setHoverPick(null);
          }
        }
      }
      return;
    }
    const dx = ev.clientX - dragRef.current.startX;
    const dy = ev.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 8) dragRef.current.moved = true;
    setDragAngles({
      yaw: dragRef.current.baseYaw + dx * 0.0055,
      pitch: Math.max(-0.65, Math.min(0.65, dragRef.current.basePitch + dy * 0.004)),
    });
  };

  const handlePointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = ev.clientX - dragRef.current.startX;
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    // Mobile sovereign quick horizontal swipe switches orbit layer
    if (isMobile && activePortal === null && Math.abs(dx) > 64) {
      cycleOrbitStep(dx < 0 ? 1 : -1);
      return;
    }
    // V8 Direct 3D Raycast Pick on Act 1 Pillars -> Photo Portal, or Orbit Satellites -> Site Jump
    if (!moved && activePortal === null && webglPickRef.current) {
      const hit = webglPickRef.current.hitTest(ev.clientX, ev.clientY);
      if (hit?.kind === 'bar') {
        const meta = displayedMath.barMetas[hit.index];
        if (meta?.siteId) {
          const site = managedSites.find(s => s.siteId === meta.siteId);
          if (site) onSelectSite(site.siteId);
        } else if (meta?.structuralNodeIndices?.length) {
          onSwitchOrbitLayer('structural');
          onFocusStructuralNode(meta.structuralNodeIndices[0]);
          const idx = scopedPhotos.findIndex(p =>
            meta.structuralNodeIndices?.includes(p.structuralNodeIndex),
          );
          if (idx >= 0) setActivePhotoIndex(idx);
        }
        setActivePortal('photo');
        fireShockwave('cyan');
        playAetherAudioCue('pulse', audioEnabled);
        triggerAetherHaptic(14, !reducedMotion);
        showToast(`3D PICK · ${meta?.label || '채널'} 사진 검증 포털 직결`);
        return;
      }
      if (hit?.kind === 'satellite' && hit.id) {
        const targetSite = managedSites.find(s => s.siteId === hit.id) ?? null;
        if (targetSite) {
          handleSelectSatelliteSite(selectedSiteId === targetSite.siteId ? null : targetSite);
          return;
        }
      }
      if (hit?.kind === 'spectrum') {
        setActivePortal('accident');
        fireShockwave('cyan');
        playAetherAudioCue('pulse', audioEnabled);
        showToast('3D PICK · 스펙트럼 피크 공종 사고·점검 포털 직결');
        return;
      }
      if (hit?.kind === 'horizon') {
        setActivePortal('weather');
        fireShockwave('amber');
        playAetherAudioCue('pulse', audioEnabled);
        showToast('3D PICK · 기상 지평선 경보 포털 직결');
        return;
      }
    }
    // Interactive double-tap on empty stage triggers next 3D Morphing Act + radial shockwave
    if (!moved && activePortal === null) {
      const now = performance.now();
      if (now - lastTapTimeRef.current < 340) {
        lastTapTimeRef.current = 0;
        const nextAct = ((activeAct + 1) % 5) as AetherActId;
        setManualActLocked(true);
        setActiveAct(nextAct);
        fireShockwave('cyan');
        showToast(`SCENE MORPH · ${AETHER_ACTS[nextAct].short}`);
        return;
      }
      lastTapTimeRef.current = now;
    }
    // Tapping upper orb crown when a portal is open cleanly dismisses hologram back to sovereign
    if (!moved && activePortal !== null && ev.clientY < window.innerHeight * 0.36) {
      setActivePortal(null);
    }
  };

  const scopeTitle = allSites ? '전사 통합 궤도' : activeSiteMeta?.siteName || '현장 미지정';
  const shortScope = allSites ? '전사 궤도' : activeSiteMeta?.shortLabel || scopeTitle;
  const currentLayerMeta = LAYER_PILLS.find(p => p.id === orbitLayer) ?? LAYER_PILLS[0];
  const currentActMeta = AETHER_ACTS[activeAct];
  const currentMathReadout = displayedMath.actReadouts[activeAct];
  const activeGpuMetrics = activeAct === 2 ? displayedMath.spectrum8 : displayedMath.barLoads;
  const azDeg = ((Math.round((dragAngles.yaw * 180) / Math.PI) % 360) + 360) % 360;
  const elDeg = Math.round((dragAngles.pitch * 180) / Math.PI);

  return (
    <div
      className={`safety-nexus nexus-pure-orb-sanctuary aether-sanctuary${wallMode ? ' is-wall-mode' : ''}${wallMode && wallIdle ? ' is-wall-ambient' : ''}`}
      data-nexus-theme="dark"
      data-nexus-sunlight="false"
      data-pure-orb-sanctuary="true"
      data-aether-mode={simMode}
      data-aether-state={choreographyState}
      data-aether-act={activeAct}
      data-active-portal={activePortal || 'none'}
      data-paused={paused ? 'true' : 'false'}
      data-wall-mode={wallMode ? 'true' : 'false'}
      data-live-pulse-count={livePulseCount}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="PSI AETHER COMMAND 퓨어 오브 지휘실"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => { dragRef.current.active = false; }}
      onPointerLeave={() => setPointerNdc(prev => (prev.active ? { ...prev, active: false } : prev))}
    >
      {/* Precision Deep-Void Tactical Coordinate Grid & 4-Corner Crosshairs */}
      <div className="aether-tactical-grid" aria-hidden="true">
        <span className="aether-crosshair tl">+</span>
        <span className="aether-crosshair tr">+</span>
        <span className="aether-crosshair bl">+</span>
        <span className="aether-crosshair br">+</span>
      </div>

      {/* Full-Viewport 5-Act Morphing FBO-Bloom GPU WebGL Stage */}
      <div className="nexus-sanctuary-stage-wrap aether-stage-wrap">
        <NexusAetherWebGLCore
          choreographyState={choreographyState}
          orbitLayer={orbitLayer}
          accentTone={accentTone}
          vortexNonce={vortexNonce}
          absorbNonce={absorbNonce}
          shockwaveNonce={localShock.nonce}
          shockwaveTone={localShock.tone}
          voiceEnergy={Math.max(voiceEnergy, briefingEnergy)}
          satellites={satellites}
          yaw={dragAngles.yaw}
          pitch={dragAngles.pitch}
          paused={paused}
          reduced={reducedMotion}
          isMobile={isMobile}
          activeAct={activeAct}
          liveMetrics={activeGpuMetrics}
          pointerNdc={pointerNdc}
          physics={displayedMath.gpu}
          pickRef={webglPickRef}
        />

        {/* V9 Act 1 Top-2 3D Floating Anchors (PC Sovereign Stage) */}
        {!isMobile &&
          activeAct === 1 &&
          activePortal === null &&
          floatingAnchors.map(anchor => (
            <button
              key={`anchor-${anchor.metaIdx}`}
              type="button"
              className="aether-3d-anchor"
              data-aether-3d-anchor="true"
              style={{ left: `${anchor.x}px`, top: `${anchor.y}px`, opacity: anchor.opacity }}
              onClick={() => {
                const meta = displayedMath.barMetas[anchor.metaIdx];
                if (meta?.siteId) {
                  const s = managedSites.find(x => x.siteId === meta.siteId);
                  if (s) onSelectSite(s.siteId);
                } else if (meta?.structuralNodeIndices?.length) {
                  onSwitchOrbitLayer('structural');
                  onFocusStructuralNode(meta.structuralNodeIndices[0]);
                }
                setActivePortal('photo');
                fireShockwave('cyan');
                showToast(`3D ANCHOR · ${anchor.label} 사진 검증 직결`);
              }}
            >
              <strong>{anchor.label}</strong>
              <em className="mono-num">{anchor.scorePct}%</em>
            </button>
          ))}

        {/* V9 Studio Briefing Subtitle Teleprompter */}
        {briefingActive && activePortal === null && (
          <div className="aether-teleprompter" data-aether-teleprompter="true" role="status">
            <div className="aether-teleprompter-head">
              <span className="aether-teleprompter-mode">
                {briefingLoading && audioEnabled
                  ? 'AI 앵커 음성 생성중…'
                  : briefingMode === 'neural_studio'
                    ? `AI STUDIO · ${briefingVoice.toUpperCase()}`
                    : briefingMode === 'natural_browser'
                      ? 'NATURAL VOICE'
                      : 'SUBTITLE MODE'}
              </span>
              <strong>{briefingScripts[activeAct].headline}</strong>
              <div className="aether-teleprompter-actions">
                {!audioEnabled && (
                  <button
                    type="button"
                    data-aether-teleprompter-unmute="true"
                    onClick={() => setAudioEnabled(true)}
                  >
                    음성 켜기
                  </button>
                )}
                <button
                  type="button"
                  data-aether-voice-switch="true"
                  onClick={() => setBriefingVoice(v => (v === 'Charon' ? 'Kore' : 'Charon'))}
                >
                  {briefingVoice === 'Charon' ? '남성 앵커' : '여성 앵커'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBriefingActive(false);
                    setBriefingEnergy(0);
                  }}
                >
                  중단
                </button>
              </div>
            </div>
            <p className="aether-teleprompter-text">{briefingScripts[activeAct].spokenText}</p>
          </div>
        )}

        {/* V8 3D Raycast Hover Micro-Tooltip (Desktop Sovereign Stage) */}
        {!isMobile && hoverPick && activePortal === null && (
          <div
            className="aether-3d-tooltip"
            data-aether-3d-tooltip="true"
            style={{
              left: `${Math.round(hoverPick.hit.screenX)}px`,
              top: `${Math.round(Math.max(66, hoverPick.hit.screenY - 12))}px`,
            }}
          >
            <strong>{hoverPick.label}</strong>
            <span>{hoverPick.detail}</span>
          </div>
        )}

        {/* Sovereign Interactive HUD: PC Left/Right Tactical Wings + Math Telemetry + Mobile Open Orbit Bar */}
        {activePortal === null && (
          <>
            {!isMobile && (
              <div
                className="aether-math-hud"
                data-aether-math-hud="true"
                title={currentMathReadout.formulaDetail}
              >
                <span className="aether-math-score mono-num">
                  PSI {displayedMath.safetyIndex.toFixed(1)}
                </span>
                {displayedMath.vetoTriggered && (
                  <span className="aether-veto-badge" data-aether-veto="true">
                    VETO
                  </span>
                )}
                {displayedMath.urgentLock.active && !manualActLocked && simMode === 'live' && (
                  <span className="aether-lock-badge" data-aether-urgent-lock="true">
                    {displayedMath.urgentLock.reasonLabel}
                  </span>
                )}
                <span className="aether-math-tag mono-tag">
                  {simMode === 'replay' && replayFrames[replayStep]
                    ? '가상 · ' + replayFrames[replayStep].label
                    : currentMathReadout.formulaTag}
                </span>
                <span className="aether-math-summary mono-num">
                  {currentMathReadout.summary}
                </span>
                <div className="aether-mode-pills" role="group" aria-label="실시간·리플레이·시뮬레이션 모드">
                  <button
                    type="button"
                    data-aether-live-toggle="true"
                    className={`aether-mode-pill${simMode === 'live' ? ' is-selected' : ''}`}
                    onClick={() => setSimMode('live')}
                  >
                    LIVE
                  </button>
                  <button
                    type="button"
                    data-aether-replay-toggle="true"
                    className={`aether-mode-pill${simMode === 'replay' ? ' is-selected' : ''}`}
                    onClick={() => { setBriefingActive(false); setSimMode(m => (m === 'replay' ? 'live' : 'replay')); }}
                    title="현재 자료로 만든 24시간 가상 시나리오"
                  >
                    <IconHistory size={11} />
                    <span>가상 24H</span>
                  </button>
                  <button
                    type="button"
                    data-aether-sim-toggle="true"
                    className={`aether-mode-pill${simMode === 'sim' ? ' is-selected' : ''}`}
                    onClick={() => { setBriefingActive(false); setSimMode(m => (m === 'sim' ? 'live' : 'sim')); }}
                    title="원본 데이터 무변경 What-If 물리 시뮬레이터"
                  >
                    <IconSliders size={11} />
                    <span>SIM</span>
                  </button>
                </div>
              </div>
            )}

            {simMode === 'replay' && (
              <section className="aether-replay" aria-label="가상 24시간 시점 선택">
                <strong>가상 시나리오 · 실제 이력 아님</strong>
                <div>
                  {replayFrames.map((frame, index) => (
                    <button type="button" key={frame.hourOffset} aria-pressed={index === replayStep}
                      onClick={() => { setReplayHeld(true); setReplayStep(index); }}>
                      {frame.hourOffset === 0 ? '현재' : frame.hourOffset + 'h'}
                    </button>
                  ))}
                  {!paused && !reducedMotion && (
                    <button type="button" onClick={() => setReplayHeld(v => !v)}>
                      {replayHeld ? '재생' : '정지'}
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* V8 What-If Executive Non-Destructive Simulator Drawer */}
            {simMode === 'sim' && (
              <section
                className="aether-sim-drawer"
                data-aether-sim-drawer="true"
                aria-label="What-If 비파괴 물리 시뮬레이터"
              >
                <div className="aether-sim-head">
                  <span className="mono-tag">WHAT-IF SIMULATOR · NON-DESTRUCTIVE</span>
                  <button
                    type="button"
                    className="aether-sim-reset"
                    onClick={() =>
                      setWhatIf({
                        windGustDeltaMs: 0,
                        approveAllPhotos: false,
                        clearStopWork: false,
                      })
                    }
                  >
                    초기화
                  </button>
                </div>
                <div className="aether-sim-compare" aria-live="polite">
                  <strong>{scopeTitle} · 현재 → 가상</strong>
                  <span>PSI {liveMath.safetyIndex.toFixed(1)} → {displayedMath.safetyIndex.toFixed(1)}</span>
                  <span>미결 사진 {pendingPhotoCount} → {displayedMath.pendingPhotoCount}건</span>
                </div>
                <label className="aether-sim-row">
                  <span>돌풍 풍속 가상 증감</span>
                  <input
                    type="range"
                    data-aether-sim-wind="true"
                    min={-6}
                    max={15}
                    step={0.5}
                    value={whatIf.windGustDeltaMs ?? 0}
                    onChange={e =>
                      setWhatIf(prev => ({ ...prev, windGustDeltaMs: Number(e.target.value) }))
                    }
                  />
                  <em className="mono-num">
                    {(whatIf.windGustDeltaMs ?? 0) >= 0 ? '+' : ''}
                    {(whatIf.windGustDeltaMs ?? 0).toFixed(1)} m/s
                  </em>
                </label>
                <div className="aether-sim-checks">
                  <label>
                    <input
                      type="checkbox"
                      data-aether-sim-approve="true"
                      checked={Boolean(whatIf.approveAllPhotos)}
                      onChange={e =>
                        setWhatIf(prev => ({ ...prev, approveAllPhotos: e.target.checked }))
                      }
                    />
                    <span>미결 사진 가상 일괄 승인</span>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      data-aether-sim-clear-stop="true"
                      checked={Boolean(whatIf.clearStopWork)}
                      onChange={e =>
                        setWhatIf(prev => ({ ...prev, clearStopWork: e.target.checked }))
                      }
                    />
                    <span>작업중지 가상 해제 (시뮬 전용)</span>
                  </label>
                </div>
                {canApply ? <div className="aether-sim-apply-bar">
                  {!simApplyConfirmOpen ? (
                    <button
                      type="button"
                      data-aether-sim-apply="true"
                      className="aether-sim-apply-btn"
                      onClick={() => setConfirmedPlan(planKey)}
                    >
                      실제 반영 대상 검토
                    </button>
                  ) : (
                    <div className="aether-sim-confirm-row">
                      <span>
                        {[
                          whatIf.approveAllPhotos && pendingPhotoCount > 0
                            ? `사진 일괄승인 ${pendingPhotoCount}건 · ${scopeTitle}`
                            : null,
                          (whatIf.windGustDeltaMs ?? 0) >= 6 ? '전 현장 강풍 공지 1건' : null,
                          whatIf.clearStopWork ? '작업중지 해제는 사고 포털 개별 증빙 필수(미반영)' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '반영할 결재·경보 항목 없음'}
                      </span>
                      <button
                        type="button"
                        data-aether-sim-apply-confirm="true"
                        className="aether-sim-apply-confirm"
                        onClick={handleApplyWhatIfAction}
                      >
                        실행 확정
                      </button>
                      <button
                        type="button"
                        className="aether-sim-reset"
                        onClick={() => setConfirmedPlan(null)}
                      >
                        취소
                      </button>
                    </div>
                  )}
                </div> : <small>가상 비교 중 · 실제 기록은 변경되지 않습니다.</small>}
              </section>
            )}

            {/* PC (>= 1080px) Left Orbital Satellite Telemetry Wing — All Sites Ranked by Risk */}
            {!isMobile && (
              <aside className="aether-wing-left" aria-label="전사 위성 궤도 현황">
                <div className="aether-wing-head">
                  <span className="mono-tag">SYS // RISK RANKED ORBIT</span>
                  <span className="mono-num">{displayedMath.rankedSites.length} SITES</span>
                </div>
                <div className="aether-wing-site-list">
                  {displayedMath.rankedSites.map(ranked => {
                    const site = managedSites.find(s => s.siteId === ranked.siteId);
                    if (!site) return null;
                    const sat = satellites.find(s => s.id === site.siteId);
                    const statusClass = sat?.status ?? (ranked.vetoReason ? 'alert' : 'calm');
                    const isSel = selectedSiteId === site.siteId;
                    return (
                      <button
                        key={site.siteId}
                        type="button"
                        data-ranked-site-btn={site.siteId}
                        className={`aether-wing-site-btn${isSel ? ' is-selected' : ''}`}
                        onClick={() => handleSelectSatelliteSite(isSel ? null : site)}
                      >
                        <div className="aether-wing-site-row">
                          <span className={`aether-mini-dot status-${statusClass}`} aria-hidden="true" />
                          <strong>{ranked.shortLabel}</strong>
                          {ranked.photoUnreported ? (
                            <em className="aether-unreported-tag">UNREPORTED</em>
                          ) : (
                            <em className="mono-num">R {Math.round(ranked.riskScore * 100)}</em>
                          )}
                        </div>
                        <span className="aether-wing-site-sub mono-num">
                          {ranked.vetoReason || `대기 ${ranked.pendingPhotoCount}건`} · {weatherBySiteId[site.siteId]
                            ? `${ranked.windGustMs.toFixed(1)}m/s` : '기상 미수신'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="aether-wing-kpi-row">
                  <span>사진 대기 <strong className="mono-num">{pendingPhotoCount}</strong></span>
                  <span>기상 경보 <strong className="mono-num">{weatherAlertCount}</strong></span>
                  <span>사고 <strong className="mono-num">{accidentAlertCount}</strong></span>
                </div>
              </aside>
            )}

            {/* PC (>= 1080px) Right Radar Scope & Active Constellation Telemetry Wing */}
            {!isMobile && (
              <aside className="aether-wing-right" aria-label="방위 레이더 및 활성 노드 좌표">
                <div className="aether-wing-head">
                  <span className="mono-tag">RADAR // AZ {String(azDeg).padStart(3, '0')}°</span>
                  <span className="mono-num">EL {elDeg >= 0 ? `+${elDeg}` : elDeg}°</span>
                </div>
                <div className="aether-radar-box">
                  <svg className="aether-radar-svg" viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="44" className="radar-ring" />
                    <circle cx="50" cy="50" r="28" className="radar-ring" />
                    <circle cx="50" cy="50" r="12" className="radar-ring" />
                    <line x1="50" y1="4" x2="50" y2="96" className="radar-axis" />
                    <line x1="4" y1="50" x2="96" y2="50" className="radar-axis" />
                    <g className="aether-radar-sweep">
                      <path d="M50,50 L50,6 A44,44 0 0,1 88,28 Z" className="radar-wedge" />
                      <line x1="50" y1="50" x2="50" y2="6" className="radar-needle" />
                    </g>
                    <circle cx="50" cy="50" r="3" className="radar-center" />
                  </svg>
                  <div className="aether-radar-meta">
                    <span className="mono-tag">MAX WIND</span>
                    <strong className="mono-num">
                      {activeWeather ? `${displayedMath.peakWindGustMs.toFixed(1)} m/s` : '미수신'}
                    </strong>
                    <small>
                      {activeWeather ? `${displayedMath.peakWindSiteLabel} · ${displayedMath.maxWindPressurePa.toFixed(1)}Pa` : '기상 자료 확인 필요'}
                    </small>
                  </div>
                </div>
                <div className="aether-wing-node-brief">
                  <span className="mono-tag">{constellationName} · {selectedNode.categoryBadge}</span>
                  <p>{selectedNode.checkpoints[0] || selectedNode.detail}</p>
                </div>
              </aside>
            )}

            {/* PC (>= 1260px) 3D-Synced SVG Leader-Line Callout Overlay */}
            {!isMobile && (
              <div className="aether-callout-layer" aria-label="3D 구체 실시간 콜아웃">
                <svg
                  className="aether-callout-svg"
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="aetherGradCyan" gradientUnits="userSpaceOnUse" x1="575" y1="400" x2="728" y2="235">
                      <stop offset="0%" stopColor="#5be2fa" stopOpacity="0.88" />
                      <stop offset="100%" stopColor="#5be2fa" stopOpacity="0.18" />
                    </linearGradient>
                    <linearGradient id="aetherGradGold" gradientUnits="userSpaceOnUse" x1="425" y1="535" x2="272" y2="615">
                      <stop offset="0%" stopColor="#f4c16d" stopOpacity="0.88" />
                      <stop offset="100%" stopColor="#f4c16d" stopOpacity="0.18" />
                    </linearGradient>
                    <linearGradient id="aetherGradAlert" gradientUnits="userSpaceOnUse" x1="575" y1="543" x2="728" y2="635">
                      <stop offset="0%" stopColor="#fb923c" stopOpacity="0.88" />
                      <stop offset="100%" stopColor="#fb923c" stopOpacity="0.18" />
                    </linearGradient>
                  </defs>

                  {/* Target 1: Top-Right Photo Queue Optical Leader Beam */}
                  <polyline
                    points={`575,${currentActMeta.originY - 75} 645,235 728,235`}
                    stroke="url(#aetherGradCyan)"
                    vectorEffect="non-scaling-stroke"
                    className="aether-leader-line is-cyan"
                  />
                  <ellipse cx="575" cy={currentActMeta.originY - 75} rx="5.2" ry="8.4" className="aether-leader-ring is-cyan" />
                  <ellipse cx="575" cy={currentActMeta.originY - 75} rx="2.4" ry="3.8" className="aether-leader-anchor is-cyan" />

                  {/* Target 2: Lower-Left Meteo Optical Leader Beam */}
                  <polyline
                    points={`425,${currentActMeta.originY + 60} 348,615 272,615`}
                    stroke="url(#aetherGradGold)"
                    vectorEffect="non-scaling-stroke"
                    className="aether-leader-line is-gold"
                  />
                  <ellipse cx="425" cy={currentActMeta.originY + 60} rx="5.2" ry="8.4" className="aether-leader-ring is-gold" />
                  <ellipse cx="425" cy={currentActMeta.originY + 60} rx="2.4" ry="3.8" className="aether-leader-anchor is-gold" />

                  {/* Target 3: Lower-Right Active Act / Alert Optical Leader Beam */}
                  <polyline
                    points={`575,${currentActMeta.originY + 68} 652,635 728,635`}
                    stroke="url(#aetherGradAlert)"
                    vectorEffect="non-scaling-stroke"
                    className="aether-leader-line is-alert"
                  />
                  <ellipse cx="575" cy={currentActMeta.originY + 68} rx="5.2" ry="8.4" className="aether-leader-ring is-alert" />
                  <ellipse cx="575" cy={currentActMeta.originY + 68} rx="2.4" ry="3.8" className="aether-leader-anchor is-alert" />
                </svg>

                <button
                  type="button"
                  className="aether-callout-card is-top-right"
                  onClick={() => handleTogglePortal('photo')}
                >
                  <span className="mono-tag">LOCK // PHOTO VERIFY</span>
                  <strong>검토 대기 사진 {pendingPhotoCount}건</strong>
                </button>

                <button
                  type="button"
                  className="aether-callout-card is-bot-left"
                  onClick={() => handleTogglePortal('weather')}
                >
                  <span className="mono-tag">LOCK // METEO GUST</span>
                  <strong>
                    {activeWeather?.regionShortLabel || '기상'}{' '}
                    {activeWeather ? `${activeWeather.windGustMs.toFixed(1)}m/s` : '미수신'}
                  </strong>
                </button>

                <button
                  type="button"
                  className={`aether-callout-card is-bot-right${accidentAlertCount > 0 ? ' is-alert' : ''}`}
                  onClick={() => handleTogglePortal(accidentAlertCount > 0 ? 'accident' : 'sites')}
                >
                  <span className="mono-tag">{currentActMeta.title}</span>
                  <strong>
                    {accidentAlertCount > 0
                      ? `사고·조치 미결 ${accidentAlertCount}건`
                      : currentActMeta.insight}
                  </strong>
                </button>
              </div>
            )}

            {/* Mobile Top Corner Micro-Telemetry & Compact Act Morph Pill */}
            {isMobile && (
              <>
                <div className="aether-mob-corners" aria-hidden="true">
                  <div className="aether-mob-corner-left">
                    <span className="mono-tag">ORBIT // {managedSites.length} SITES</span>
                    <div className="aether-mob-dot-row">
                      {satellites.map(s => (
                        <span key={s.id} className={`aether-mini-dot status-${s.status}`} />
                      ))}
                    </div>
                  </div>
                  <div className="aether-mob-corner-right">
                    <svg className="aether-radar-svg is-mini" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r="42" className="radar-ring" />
                      <circle cx="50" cy="50" r="20" className="radar-ring" />
                      <g className="aether-radar-sweep">
                        <line x1="50" y1="50" x2="50" y2="8" className="radar-needle" />
                      </g>
                    </svg>
                    <span className="mono-num">
                      {activeWeather ? `${activeWeather.windSpeedMs.toFixed(1)}m/s` : '미수신'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="aether-mob-act-pill"
                  data-act-cycle-btn="true"
                  onClick={() => {
                    const nextAct = ((activeAct + 1) % 5) as AetherActId;
                    setManualActLocked(true);
                    setActiveAct(nextAct);
                    fireShockwave('cyan');
                    playAetherAudioCue('pulse', audioEnabled);
                  }}
                >
                  <span className="mono-code">ACT {currentActMeta.code}/05</span>
                  <strong>{currentActMeta.short}</strong>
                  <span className="mono-score" data-aether-math-hud="true">
                    S {displayedMath.safetyIndex.toFixed(0)}
                  </span>
                  <em aria-hidden="true">▸</em>
                </button>
              </>
            )}

            {simMode === 'live' && !briefingActive && !telemetryOpen && (
              <aside className="aether-priority" data-tone={priority.tone} aria-label="우선 확인 목록">
                <button type="button" className="aether-priority-open" data-orb-priority={priority.filter ?? priority.portal}
                  onClick={() => {
                    if (priority.portal === 'accident') setCaseFilter(priority.filter ?? 'open');
                    if (priority.portal === 'photo') {
                      setPhotoFilterPendingOnly(true);
                      setActivePhotoIndex(0);
                    }
                    setActivePortal(priority.portal);
                  }}>
                  <span className="aether-priority-icon" aria-hidden="true">
                    {priority.portal === 'photo' ? <IconPhotoAperture size={20} /> :
                      priority.portal === 'weather' ? <IconMeteoVane size={20} /> :
                      priority.portal === 'sites' ? <IconOrbitSatellite size={20} /> : <IconCrisisDiamond size={20} />}
                  </span>
                  <span className="aether-priority-copy">
                    <small>우선 확인 · {priorityIndex % priorities.length + 1} / {priorities.length}</small>
                    <strong>{priority.title}</strong>
                    <span>{priority.detail}</span>
                  </span>
                  <IconChevronRight size={16} />
                </button>
                {priorities.length > 1 && (
                  <button type="button" className="aether-priority-next" aria-label="다음 확인 항목"
                    onClick={() => setPriorityIndex(i => (i + 1) % priorities.length)}>
                    <IconRefresh size={15} />다음
                  </button>
                )}
              </aside>
            )}

            <div className="aether-sovereign-hud" aria-label="활성 궤도 및 현장 위성 좌표">
              {!isMobile ? (
                <>
                  <div className="aether-act-bar" role="group" aria-label="3D 자율 변신 시나리오 선택">
                    <span className="aether-act-readout">
                      <span className="mono-code">{orbitLayer.toUpperCase()} // {selectedNode.index}</span>
                      <strong>{selectedNode.title}</strong>
                    </span>
                    <div className="aether-act-pills">
                      {AETHER_ACTS.map(act => {
                        const isCur = activeAct === act.id;
                        return (
                          <button
                            key={act.id}
                            type="button"
                            aria-pressed={isCur}
                            data-act-btn={act.id}
                            className={`aether-act-pill${isCur ? ' is-selected' : ''}`}
                            onClick={() => {
                              setManualActLocked(true);
                              setActiveAct(act.id);
                              fireShockwave('cyan');
                              playAetherAudioCue('pulse', audioEnabled);
                            }}
                          >
                            <span className="mono-idx">{act.code}</span>
                            <span>{act.short}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className={`aether-act-pill is-auto${autoActCycle && !manualActLocked ? ' is-selected' : ''}`}
                        onClick={() => {
                          setManualActLocked(false);
                          setAutoActCycle(v => manualActLocked || !v);
                        }}
                        aria-pressed={autoActCycle && !manualActLocked}
                        title="7.5초 자율 변신 순환 및 긴급 자동 락온"
                      >
                        {autoActCycle && !manualActLocked ? 'AUTO' : 'LOCK'}
                      </button>
                    </div>
                  </div>

                  <div className="aether-orbit-node-strip" role="group" aria-label="현재 궤도 핵심 노드">
                    {layerNodes.map((node, idx) => {
                      const isSel = node.index === selectedNode.index;
                      return (
                        <button
                          key={`${orbitLayer}-${node.index}`}
                          type="button"
                          className={`aether-node-chip${isSel ? ' is-selected' : ''}`}
                          onClick={() => {
                            onFocusLayerNode(idx);
                            fireShockwave('cyan');
                          }}
                        >
                          <span className="mono-idx">{node.index}</span>
                          <span>{node.orbitLabel ?? node.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="aether-mob-orbit-bar" role="group" aria-label="모바일 궤도 전환">
                  <button type="button" onClick={() => cycleOrbitStep(-1)} aria-label="이전 궤도">
                    <IconChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className="aether-mob-orbit-center"
                    onClick={() => cycleOrbitStep(1)}
                    aria-label="다음 궤도로 순환"
                  >
                    <span className="mono-code">{currentLayerMeta.code}</span>
                    <strong>{currentLayerMeta.label}</strong>
                    <em>· {selectedNode.orbitLabel ?? selectedNode.title}</em>
                  </button>
                  <button type="button" onClick={() => cycleOrbitStep(1)} aria-label="다음 궤도">
                    <IconChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Ultra-Thin Aerospace Telemetry Topbar */}
      <header className="nexus-sanctuary-topbar aether-topbar">
        <div className="nexus-sanctuary-brand aether-top-left">
          <span className={`aether-status-dot tone-${accentTone}`} aria-hidden="true" />
          <strong className="is-desktop-only mono-brand">PSI // AETHER</strong>
          <button
            type="button"
            className="nexus-sanctuary-scope-chip aether-chip"
            onClick={() => handleTogglePortal('sites')}
            title="현장 위성 궤도 전환"
          >
            <IconOrbitSatellite size={13} />
            <span className="chip-text">{isMobile ? shortScope : scopeTitle}</span>
          </button>
          {activeWeather && (
            <button
              type="button"
              className={`nexus-sanctuary-weather-chip aether-chip level-${activeWeather.risk.level}`}
              onClick={() => handleTogglePortal('weather')}
              title="현장 골조 기상 경보"
            >
              <IconMeteoVane size={13} />
              <span className="is-desktop-only">{activeWeather.regionShortLabel}</span>
              <span className="mono-num">
                {activeWeather.source !== 'offline_fallback'
                  ? `${activeWeather.temperatureC.toFixed(1)}℃`
                  : '미수신'}
              </span>
              <span className="is-desktop-only mono-num">
                {activeWeather.source !== 'offline_fallback'
                  ? `· ${activeWeather.windSpeedMs.toFixed(1)}m/s`
                  : ''}
              </span>
            </button>
          )}
          <span
            className={`aether-health-pill is-desktop-only ${totalAlertCount > 0 || missing.length || !managedSites.length ? 'has-alerts' : 'all-clear'}`}
          >
            {totalAlertCount > 0 ? `${totalAlertCount} ALERTS` : missing.length ? '기상 미수신' : '대기 0건'}
          </span>
        </div>

        <div className="nexus-sanctuary-top-actions aether-top-right">
          <span className="aether-clock is-desktop-only mono-num">{clockLabel}</span>
          <button
            type="button"
            data-aether-wall-toggle="true"
            className={`nexus-sanctuary-icon-btn aether-top-btn is-desktop-only${wallMode ? ' is-active-brief' : ''}`}
            onClick={() => {
              setWallMode(w => !w);
              setWallIdle(false);
            }}
            aria-pressed={wallMode}
            title="상황실 TV 앰비언트 월 모드 (단축키 W)"
          >
            <IconWallScreen size={13} />
            <span>{wallMode ? 'WALL ON' : 'WALL'}</span>
          </button>
          <button
            type="button"
            data-aether-snapshot-btn="true"
            className="nexus-sanctuary-icon-btn aether-top-btn is-desktop-only"
            onClick={() => {
              void handleCaptureSnapshot();
            }}
            title="경영진 보고용 고해상도 스냅샷 PNG 저장"
          >
            <IconCameraSnap size={13} />
            <span>SNAP</span>
          </button>
          <button
            type="button"
            data-aether-briefing-toggle="true"
            className={`nexus-sanctuary-icon-btn aether-top-btn${briefingActive ? ' is-active-brief' : ''}`}
            onClick={() => {
              setBriefingActive(prev => {
                const next = !prev;
                if (next) {
                  setActivePortal(null);
                  setActiveAct(0);
                  setSimMode('live');
                  showToast('EXECUTIVE BRIEFING · 30초 5막 자동 브리핑 시작');
                }
                return next;
              });
            }}
            aria-pressed={briefingActive}
            title="경영진 30초 5막 자동 브리핑"
          >
            <IconBriefing size={13} />
            <span className="is-desktop-only">{briefingActive ? 'BRIEF ON' : '30s 브리핑'}</span>
          </button>
          <button
            type="button"
            data-aether-audio-toggle="true"
            className="nexus-sanctuary-icon-btn aether-top-btn"
            onClick={() =>
              setAudioEnabled(prev => {
                const next = !prev;
                if (next) playAetherAudioCue('approve', true);
                return next;
              })
            }
            aria-pressed={audioEnabled}
            aria-label={audioEnabled ? '사운드 끄기' : '사운드 켜기'}
            title={audioEnabled ? '에테르 사운드 켜짐' : '에테르 사운드 꺼짐 (기본 무음)'}
          >
            {audioEnabled ? <IconSoundOn size={13} /> : <IconSoundOff size={13} />}
            <span className="is-desktop-only">{audioEnabled ? 'SFX ON' : 'MUTE'}</span>
          </button>
          <label className="nexus-sanctuary-default-toggle aether-pin-toggle" title="앱 진입 시 바로 퓨어 오브로 시작">
            <input
              type="checkbox"
              checked={defaultLaunchEnabled}
              onChange={e => onToggleDefaultLaunch(e.target.checked)}
            />
            <IconPin size={12} />
            <span className="is-desktop-only">시작 고정</span>
            <span className="is-mobile-only">고정</span>
          </label>
          <button
            type="button"
            className="nexus-sanctuary-icon-btn aether-top-btn"
            onClick={onTogglePaused}
            aria-pressed={paused}
            aria-label={paused ? '모션 재개' : '모션 정지'}
          >
            {paused ? <IconPlay size={13} /> : <IconPause size={13} />}
            <span className="is-desktop-only">{paused ? 'RESUME' : 'PAUSE'}</span>
          </button>
          <button
            type="button"
            data-pure-orb-exit="true"
            className="nexus-sanctuary-exit-btn aether-top-btn is-exit"
            onClick={onClose}
            aria-label="상세 작업실로 돌아가기"
          >
            <IconClose size={13} />
            <span className="is-desktop-only">ESC 작업실</span>
            <span className="is-mobile-only">닫기</span>
          </button>
        </div>
      </header>

      {/* Instant Telemetry Toast */}
      {sanctuaryToast && (
        <div className="nexus-sanctuary-toast aether-toast" role="status" aria-live="polite">
          <span className="aether-toast-dot" aria-hidden="true" />
          <span>{sanctuaryToast}</span>
        </div>
      )}

      {/* Corner-Bracketed In-Orb Holographic Portal Sheet */}
      {activePortal && (
        <section
          className="nexus-sanctuary-hologram aether-hologram"
          tabIndex={-1}
          key={activePortal}
          data-pure-orb-panel={activePortal}
          aria-label="구체 내 즉결 지휘 홀로그램 패널"
        >
          <span className="aether-bracket tl" aria-hidden="true" />
          <span className="aether-bracket tr" aria-hidden="true" />
          <span className="aether-bracket bl" aria-hidden="true" />
          <span className="aether-bracket br" aria-hidden="true" />

          <div className="nexus-sanctuary-holo-head aether-holo-head">
            <div className="aether-holo-title-wrap">
              <small className="mono-tag">
                {activePortal === 'photo' && '01 // PHOTO VERIFICATION · 건설기계 사용전 점검'}
                {activePortal === 'weather' && '02 // STRUCTURAL METEO · 현장 골조 기상 경보'}
                {activePortal === 'sites' && '03 // ORBITAL SWITCH · 현장 위성 궤도 도약'}
                {activePortal === 'accident' && '04 // CRISIS LOCK-ON · 사고조사 · 작업중지 즉결'}
                {activePortal === 'voice' && '05 // ACOUSTIC CORE · 경영진 결재 음성 지휘'}
              </small>
              <h3>
                {activePortal === 'photo' && `장비 점검 사진 · ${scopeTitle}`}
                {activePortal === 'weather' &&
                  `${weatherSite?.siteName || scopeTitle} · 기상 현황`}
                {activePortal === 'sites' && `현장 위성 궤도 선택 (${managedSites.length}개 현장)`}
                {activePortal === 'accident' &&
                  `사고·조치 현황 · ${scopeTitle}`}
                {activePortal === 'voice' && '본사·경영진 전용 구체 음성 지휘 코어'}
              </h3>
            </div>
            <button
              type="button"
              className="nexus-sanctuary-holo-close aether-close-chip"
              onClick={() => setActivePortal(null)}
              aria-label="홀로그램 접고 구체만 보기"
            >
              <IconClose size={12} />
              <span>구체 복귀</span>
            </button>
          </div>

          {/* 01 // PHOTO VERIFICATION (3D Perspective Carousel + Absorb Vortex) */}
          {activePortal === 'photo' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="nexus-sanctuary-toolbar">
                <div className="aether-filters" role="group" aria-label="점검 사진 필터">
                  {[true, false].map(onlyPending => (
                    <button key={String(onlyPending)} type="button" aria-pressed={photoFilterPendingOnly === onlyPending}
                      onClick={() => { setPhotoFilterPendingOnly(onlyPending); setActivePhotoIndex(0); }}>
                      {onlyPending ? `검토 대기 ${pendingPhotoCount}` : `전체 ${sitePhotos.length}`}
                    </button>
                  ))}
                </div>
                {scopedPhotos.length > 1 && (
                  <div className="nexus-sanctuary-nav-pair">
                    <button
                      type="button"
                      onClick={() =>
                        setActivePhotoIndex((safePhotoIndex - 1 + scopedPhotos.length) % scopedPhotos.length)
                      }
                      aria-label="이전 사진"
                    >
                      <IconChevronLeft size={14} />
                      <span>이전</span>
                    </button>
                    <span className="mono-num">
                      {safePhotoIndex + 1} / {scopedPhotos.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePhotoIndex((safePhotoIndex + 1) % scopedPhotos.length)}
                      aria-label="다음 사진"
                    >
                      <span>다음</span>
                      <IconChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>

              {currentPhoto ? (
                <div className="aether-photo-carousel-stage">
                  {!isMobile && prevPhoto && (
                    <button
                      type="button"
                      className="aether-carousel-ghost is-left"
                      onClick={() =>
                        setActivePhotoIndex((safePhotoIndex - 1 + scopedPhotos.length) % scopedPhotos.length)
                      }
                      aria-label="이전 사진 선택"
                    >
                      <img src={prevPhoto.photoDataUrl} alt="" />
                      <span>{prevPhoto.siteName}</span>
                    </button>
                  )}

                  <div className="nexus-sanctuary-photo-card aether-photo-active">
                    <div className="aether-photo-frame">
                      <NexusSpatialPhotoViewer
                        key={currentPhoto.submissionId}
                        photoDataUrl={currentPhoto.photoDataUrl}
                        siteName={currentPhoto.siteName}
                        equipmentLabel={currentPhoto.equipmentLabel}
                        structuralNodeIndex={currentPhoto.structuralNodeIndex}
                        inspectionSummary={currentPhoto.inspectionPointSummary}
                        reducedMotion={reducedMotion}
                        isMobile={isMobile}
                      />
                      <span className="aether-scanline" aria-hidden="true" />
                    </div>
                    <div className="nexus-sanctuary-photo-meta">
                      <div className="nexus-sanctuary-badges">
                        <span className="is-cyan">{currentPhoto.siteName}</span>
                        <span>{currentPhoto.equipmentLabel}</span>
                        <span className="mono-num">NODE #{currentPhoto.structuralNodeIndex}</span>
                        <span className={`is-status status-${currentPhoto.status}`}>
                          {currentPhoto.status === 'submitted_to_hq'
                            ? '검토 대기'
                            : currentPhoto.status === 'hq_verified_for_ceo'
                              ? '적합 승인'
                              : currentPhoto.status === 'revision_requested_hq'
                                ? '보완 요청'
                                : '보고 완료'}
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
                              <IconCheck size={14} />
                              <span>적합 승인 후 다음 사진</span>
                            </button>
                            <button
                              type="button"
                              data-pure-orb-photo-revise="true"
                              className="is-revise"
                              onClick={() => handlePhotoReview('revision_requested_hq')}
                            >
                              <IconRefresh size={14} />
                              <span>보완 재전송 요청</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="nexus-sanctuary-hint">
                          {effectiveRole === 'field'
                            ? '현장 권한에서는 열람만 가능합니다. 본사·경영진 권한 전환 시 즉결 승인할 수 있습니다.'
                            : currentPhoto.hqReviewNote || '이미 결재 처리가 완료된 점검 사진입니다.'}
                        </p>
                      )}
                    </div>
                  </div>

                  {!isMobile && nextPhoto && scopedPhotos.length > 2 && (
                    <button
                      type="button"
                      className="aether-carousel-ghost is-right"
                      onClick={() => setActivePhotoIndex((safePhotoIndex + 1) % scopedPhotos.length)}
                      aria-label="다음 사진 선택"
                    >
                      <img src={nextPhoto.photoDataUrl} alt="" />
                      <span>{nextPhoto.siteName}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="nexus-sanctuary-empty">
                  <p>{sitePhotos.length ? '검토 대기 사진이 없습니다. 전체에서 처리 내역을 볼 수 있습니다.' : '접수된 장비 점검 사진이 없습니다.'}</p>
                  {effectiveRole === 'hq' && allSites && !sitePhotos.length && (
                    <button type="button" onClick={onLoadSimulationData}>
                      <IconBolt size={14} />다현장 모의 사진·사고 데이터 불러오기
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 02 // STRUCTURAL METEO (Self-Assembling 3D Wind Bar Chart + Process Matrix) */}
          {activePortal === 'weather' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="nexus-sanctuary-toolbar">
                <span role="status">
                  {weatherLoading ? '기상 자료 수신 중' : activeWeather
                    ? `${activeWeather.source === 'cache' ? '저장 자료' : '최근 수신'} · ${formatKstClock(new Date(activeWeather.fetchedAtMs))}`
                    : '최신 기상 자료 없음'}
                  {missing.length > 0 && !weatherLoading && ` · 미수신 ${missing.length}곳`}
                </span>
                <button type="button" disabled={weatherLoading} onClick={() => setRefreshId(n => n + 1)}>
                  <IconRefresh size={14} /> 다시 불러오기
                </button>
              </div>
              {activeWeather && (
                <div className={`nexus-sanctuary-weather-hero level-${activeWeather.risk.level}`}>
                  <div className="nexus-sanctuary-weather-main">
                    <div className="aether-meteo-dial">
                      <IconMeteoVane size={24} />
                      <strong className="mono-num">{activeWeather.temperatureC.toFixed(1)}℃</strong>
                    </div>
                    <div>
                      <strong>
                        {activeWeather.regionLabel} · {activeWeather.weatherLabel}
                      </strong>
                      <p>{activeWeather.risk.headline}</p>
                      <small className="mono-num">
                        체감 {activeWeather.apparentTempC.toFixed(1)}℃ · 풍속{' '}
                        {activeWeather.windSpeedMs.toFixed(1)}m/s (돌풍{' '}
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

              {/* Self-Assembling 3D Perspective Wind Telemetry Bars */}
              <div className="aether-meteo-bars" aria-label="현장별 풍속·돌풍 그래프">
                <div className="aether-meteo-bars-head">
                  <span className="mono-tag">풍속 / 돌풍 (m/s)</span>
                  <span className="mono-tag">현장을 선택해 상세 보기</span>
                </div>
                <div className="aether-meteo-bar-list">
                  {managedSites.map((site, idx) => {
                    const snap = weatherBySiteId[site.siteId];
                    const isCurrent = selectedSiteId === site.siteId;
                    const wind = snap?.windSpeedMs ?? 0;
                    const gust = snap?.windGustMs ?? 0;
                    const pct = Math.min(100, Math.round((gust / 18) * 100));
                    const level = snap?.risk.level ?? 'unknown';
                    return (
                      <button
                        key={site.siteId}
                        type="button"
                        style={{ animationDelay: `${idx * 75}ms` }}
                        className={`aether-meteo-bar-card level-${level}${isCurrent ? ' is-selected' : ''}`}
                        onClick={() => handleSelectSatelliteSite(site)}
                      >
                        <div className="aether-bar-top">
                          <strong>{site.shortLabel || site.siteName}</strong>
                          <span className="mono-num">
                            {snap ? `${wind.toFixed(1)} / ${gust.toFixed(1)} m/s` : weatherLoading ? '수신 중' : '미수신'}
                          </span>
                        </div>
                        <div className="aether-bar-track" aria-hidden="true">
                          <span className="aether-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {effectiveRole === 'hq' && (
                <div className="nexus-sanctuary-btn-row">
                  {activeSiteMeta && activeWeather ? (
                    <button type="button" data-pure-orb-weather-dispatch="true" className="is-warn"
                      disabled={weatherLoading} onClick={handleDispatchWeatherAlert}>
                      <IconBolt size={14} />이 현장 기상 정보를 전 현장에 공지
                    </button>
                  ) : <p>최신 기상 자료가 있는 현장을 선택한 뒤 공지할 수 있습니다.</p>}
                </div>
              )}
            </div>
          )}

          {/* 03 // ORBITAL SITE SWITCHER (Triggers 0.95s Spiral Vortex Jump) */}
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
                    <div className="nexus-sanctuary-sat-top">
                      <strong>전사 통합 궤도</strong>
                      <em className="mono-num">ALL</em>
                    </div>
                    <span>모든 현장 미결 사진·기상·사고 통합 관제</span>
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
                        <strong>{site.siteName}</strong>
                        <em className="mono-num">#{site.focusNodeIndex}</em>
                      </div>
                      <span>
                        {site.regionLabel || '지역'} · {site.managerName}
                      </span>
                      <div className="nexus-sanctuary-badges">
                        {w && (
                          <span className="mono-num">
                            {w.temperatureC.toFixed(1)}℃ / {w.windSpeedMs.toFixed(1)}m/s
                          </span>
                        )}
                        {sitePendingPhotos > 0 && (
                          <span className="is-amber">사진 {sitePendingPhotos}</span>
                        )}
                        {siteAlerts > 0 && <span className="is-red">사고 {siteAlerts}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 04 // CRISIS LOCK-ON (Incident Investigation & Stop-Work Triage) */}
          {activePortal === 'accident' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="aether-filters" role="group" aria-label="사고·조치 필터">
                {([
                  ['open', '미결 전체', accidentAlertCount],
                  ['stopped', '작업중지', stopped.length],
                  ['investigations', '사고조사', reviews.length],
                  ['actions', '후속 조치', actions.length],
                  ['history', '승인 내역', history.length],
                ] as const).map(([key, label, count]) => (
                  <button type="button" key={key} aria-pressed={caseFilter === key}
                    onClick={() => { setCaseFilter(key); setAccidentNote(''); }}>
                    {label} {count}
                  </button>
                ))}
              </div>
              {effectiveRole === 'hq' && caseFilter !== 'history' &&
                (scopedInvestigations.length > 0 || scopedStopWorkCases.length > 0) && (
                <div className="nexus-sanctuary-action-stack">
                  <input type="text" value={accidentNote} onChange={e => setAccidentNote(e.target.value)}
                    placeholder="선택할 건에 적용할 검토 메모 (선택)" aria-label="사고조치 긴급 지시 메모" />
                </div>
              )}

              {scopedInvestigations.length === 0 && scopedStopWorkCases.length === 0 ? (
                <div className="nexus-sanctuary-empty">
                  <p>현재 필터에 해당하는 기록이 없습니다.</p>
                  {effectiveRole === 'hq' && allSites && !accidentAlertCount && caseFilter === 'open' && (
                    <button type="button" onClick={onLoadSimulationData}>
                      <IconBolt size={14} />다현장 모의 사진·사고 데이터 불러오기
                    </button>
                  )}
                </div>
              ) : (
                <div className="nexus-sanctuary-incident-list">
                  {scopedInvestigations.map(inv => (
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
                            <IconCheck size={14} />
                            <span>사고조사 승인·전 현장 전파</span>
                          </button>
                          <button
                            type="button"
                            className="is-revise"
                            onClick={() => handleReviseInvestigation(inv)}
                          >
                            <IconRefresh size={14} />
                            <span>보완 지시</span>
                          </button>
                        </div>
                      )}
                    </article>
                  ))}

                  {scopedStopWorkCases.map(c => (
                    <article key={c.caseId} className="nexus-sanctuary-incident-card is-stopwork">
                      <div className="nexus-sanctuary-badges">
                        <span className="is-red">
                          {c.stopWorkFlag ? '작업중지 발동' : NEXUS_PIPELINE_STATUS_LABELS[c.status]}
                        </span>
                        <span>{c.locationLabel}</span>
                        <span className="mono-num">{c.matchedCaseCode}</span>
                      </div>
                      <h4>{c.actionTitle || c.matchedCaseTitle}</h4>
                      <p>{c.observationNote}</p>
                      {effectiveRole === 'hq' && <div className="nexus-sanctuary-btn-row">
                        <button
                          type="button"
                          data-pure-orb-case-directive="true"
                          className="is-danger"
                          onClick={() => handleUrgentCaseDirective(c)}
                        >
                          <IconCrisisDiamond size={14} />
                          <span>본사 긴급 통제 지시 전송</span>
                        </button>
                      </div>}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 05 // ACOUSTIC VOICE GOVERNANCE (Executive Gate + 2-Step Confirm) */}
          {activePortal === 'voice' && (
            <div className="nexus-sanctuary-holo-body">
              <NexusVoiceOrbConsole
                compactSanctuary
                snapshot={voiceSnapshot}
                onExecuteIntent={intent => {
                  const res = onExecuteVoiceIntent(intent);
                  fireShockwave('cyan');
                  return res;
                }}
                onVoiceStateChange={onVoiceStateChange}
              />
            </div>
          )}
        </section>
      )}

      {/* PC Only Collapsible 4-Column Live Tactical Mini Telemetry Strip */}
      {!isMobile && telemetryOpen && (
        <aside
          className="aether-telemetry-drawer"
          data-aether-telemetry-drawer="true"
          aria-label="PC 4컬럼 실시간 전술 계기판"
        >
          <div className="aether-telemetry-col">
            <small className="mono-tag">COL 01 // PHOTO QUEUE</small>
            <strong>미결 점검 사진 {pendingPhotoCount}건</strong>
            <span>{pending[0] ? `${pending[0].siteName} · ${pending[0].equipmentLabel}` : '검토 대기 없음'}</span>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">COL 02 // METEO GUST</small>
            <strong>기상 주의·중지 {weatherAlertCount}개소</strong>
            <span>
              {activeWeather
                ? `${activeWeather.regionShortLabel} ${activeWeather.temperatureC.toFixed(1)}℃ · 돌풍 ${activeWeather.windGustMs.toFixed(1)}m/s`
                : weatherLoading ? '기상 수신 중' : '기상 자료 미수신'}
            </span>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">COL 03 // SATELLITE ORBIT</small>
            <strong>활성 범위: {scopeTitle}</strong>
            <span>등록 현장 {managedSites.length}개 위성 궤도 연결됨</span>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">COL 04 // CRISIS & VOICE</small>
            <strong>사고·작업중지 {accidentAlertCount}건</strong>
            <span>음성 권한: {voiceAccess.badgeLabel}</span>
          </div>
        </aside>
      )}

      {/* Ultra-Slim Corner-Bracketed Command Dock */}
      <nav className="nexus-sanctuary-dock aether-dock" aria-label="에테르 오브 즉결 지휘 독">
        <div className="nexus-sanctuary-orbit-pills aether-orbit-group is-desktop-only" role="group" aria-label="구체 궤도 레이어">
          {LAYER_PILLS.map(pill => (
            <button
              key={pill.id}
              type="button"
              className={orbitLayer === pill.id ? 'is-active' : ''}
              onClick={() => {
                onSwitchOrbitLayer(pill.id);
                fireShockwave('cyan');
              }}
            >
              <span className="mono-code">{pill.code}</span>
              <span>{pill.label}</span>
            </button>
          ))}
        </div>

        <div className="nexus-sanctuary-portal-pills aether-portal-group">
          <button
            type="button"
            data-pure-orb-btn="photo"
            aria-pressed={activePortal === 'photo'}
            className={activePortal === 'photo' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('photo')}
          >
            <IconPhotoAperture size={16} />
            <span className="is-desktop-only">{effectiveRole === 'hq' ? '사진 승인' : '사진 확인'}</span>
            <span className="is-mobile-only">사진</span>
            {pendingPhotoCount > 0 && <em className="mono-num">{pendingPhotoCount}</em>}
          </button>

          <button
            type="button"
            data-pure-orb-btn="weather"
            aria-pressed={activePortal === 'weather'}
            className={activePortal === 'weather' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('weather')}
          >
            <IconMeteoVane size={16} />
            <span className="is-desktop-only">기상 경보</span>
            <span className="is-mobile-only">기상</span>
            {weatherAlertCount > 0 && <em className="mono-num">{weatherAlertCount}</em>}
          </button>

          <button
            type="button"
            data-pure-orb-btn="sites"
            aria-pressed={activePortal === 'sites'}
            className={activePortal === 'sites' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('sites')}
          >
            <IconOrbitSatellite size={16} />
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
            <IconCrisisDiamond size={16} />
            <span className="is-desktop-only">사고·조치</span>
            <span className="is-mobile-only">사고·조치</span>
            {accidentAlertCount > 0 && <em className="is-red mono-num">{accidentAlertCount}</em>}
          </button>

          <button
            type="button"
            data-pure-orb-btn="voice"
            aria-pressed={activePortal === 'voice'}
            className={`is-voice-pill${activePortal === 'voice' ? ' is-active' : ''}`}
            onClick={() => handleTogglePortal('voice')}
          >
            <IconVoiceWave size={16} />
            <span className="is-desktop-only">
              {voiceAccess.canUseVoice ? '음성 지휘' : '음성 결재'}
            </span>
            <span className="is-mobile-only">음성</span>
          </button>
        </div>

        {!isMobile && (
          <button
            type="button"
            data-aether-telemetry-toggle="true"
            className={`aether-telemetry-toggle${telemetryOpen ? ' is-active' : ''}`}
            aria-expanded={telemetryOpen}
            onClick={() => setTelemetryOpen(v => !v)}
          >
            <IconTelemetryDeck size={14} />
            <span>계기판 {telemetryOpen ? '▼' : '▲'}</span>
          </button>
        )}
      </nav>
    </div>
  );
};

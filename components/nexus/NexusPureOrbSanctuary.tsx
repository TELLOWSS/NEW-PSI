import { PsiBrandMark } from '../shared/BrandPhilosophyLogo';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './NexusAetherSanctuary.css';
import { EquipmentParts } from '../inspector/EquipmentCapture';
import { SensitiveDetails } from './SensitiveDetails';
import { OrbSceneReport, type PhotoView } from './OrbSceneReport';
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
  OrbGlyph,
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
  focus: import('./SiteFocus').SiteFocusControls;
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

const AETHER_ACTS = [
  { id: 0, short: '오브', icon: 'sphere' },
  { id: 1, short: '점검', icon: 'bars' },
  { id: 2, short: '분포', icon: 'drum' },
  { id: 3, short: '기상', icon: 'wave' },
  { id: 4, short: '조치', icon: 'spiral' },
] as const;

const HOME_VIEW = { yaw: 0.18, pitch: 0.16 };
const boundZoom = (value: number) => Math.max(0.7, Math.min(1.35, Math.round(value * 100) / 100));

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
  focus,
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
  const [photoView, setPhotoView] = useState<PhotoView>('pending');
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
  const [autoActCycle, setAutoActCycle] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [menu, setMenu] = useState<'layers' | 'options' | null>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const [dragging, setDragging] = useState(false);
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
  const [spatial, setSpatial] = useState(false);
  // During automatic playback, let the 3D geometry resolve before the figures appear.
  const [transitionAct, setTransitionAct] = useState<AetherActId | null>(null);
  const transitioning = autoActCycle && !paused && !reducedMotion && transitionAct === activeAct;
  const report = activeAct !== 0 && !transitioning && !spatial && simMode === 'live' && !wallMode && !briefingActive && !activePortal;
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
  const [dragAngles, setDragAngles] = useState(HOME_VIEW);
  const lastTapTimeRef = useRef(0);
  const changeZoom = (step: number) => setZoom(z => boundZoom(z + step));
  const resetView = () => { setZoom(1); setDragAngles(HOME_VIEW); };

  const toggleMenu = (id: 'layers' | 'options', trigger: HTMLButtonElement) => {
    menuTrigger.current = trigger;
    setTelemetryOpen(false);
    setMenu(current => current === id ? null : id);
  };

  useEffect(() => {
    if (!menu) return;
    const closeOutside = (e: Event) => {
      if (e.target instanceof Element && !e.target.closest('[data-orb-popup]')) setMenu(null);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [menu]);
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
    setMenu(null);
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
      if (document.querySelector('.sf-dialog[open]')) return;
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
      if (menu) {
        ev.stopPropagation();
        setMenu(null);
        menuTrigger.current?.focus();
        return;
      }
      if (confirmedPlan) {
        ev.stopPropagation();
        setConfirmedPlan(null);
        return;
      }
      if (document.querySelector('[data-spatial-lightbox="true"]')) {
        return;
      }
      if (wallMode && !activePortal) {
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
  }, [open, activePortal, telemetryOpen, wallMode, isMobile, onClose, confirmedPlan, menu]);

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
  const scopedPhotos = photoView === 'all' ? sitePhotos : operations[photoView];
  const accidentAlertCount = reviews.length + stopped.length + actions.length;
  const weatherAlertCount = alerts.length;
  const weatherSite = activeSiteMeta ?? alerts[0] ?? (allSites ? managedSites
    .filter(s => weatherBySiteId[s.siteId])
    .sort((a, b) => weatherBySiteId[b.siteId].windGustMs - weatherBySiteId[a.siteId].windGustMs)[0] : undefined);
  const activeWeather = weatherSite ? weatherBySiteId[weatherSite.siteId] : undefined;
  const scopedInvestigations = caseFilter === 'history' ? history :
    caseFilter === 'open' || caseFilter === 'investigations' ? reviews : [];
  const scopedStopWorkCases = caseFilter === 'open' ? [...stopped, ...actions] :
    caseFilter === 'stopped' ? stopped : caseFilter === 'actions' ? actions :
    caseFilter === 'closed' || caseFilter === 'working' || caseFilter === 'recheck' ? operations[caseFilter] : [];
  const flowFilter = caseFilter === 'working' || caseFilter === 'recheck' || caseFilter === 'closed';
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
      dragging ||
      briefingActive ||
      (displayedMath.urgentLock.active && simMode === 'live')
    ) {
      return;
    }
    const id = window.setTimeout(() => {
      const next = ((activeAct + 1) % 5) as AetherActId;
      setTransitionAct(next || null);
      setActiveAct(next);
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
    dragging,
    simMode,
  ]);

  useEffect(() => {
    if (!transitionAct) return;
    if (!transitioning || !open || activePortal || briefingActive || displayedMath.urgentLock.active ||
        spatial || simMode !== 'live' || wallMode) {
      setTransitionAct(null);
      return;
    }
    const id = window.setTimeout(() => setTransitionAct(null), 1900);
    return () => window.clearTimeout(id);
  }, [transitionAct, transitioning, open, activePortal, briefingActive, displayedMath.urgentLock.active, spatial, simMode, wallMode]);

  // V8 Risk-First Auto-Lock: snaps orb onto urgent root-cause act until user manually overrides
  useEffect(() => {
    if (!open || paused || reducedMotion || !autoActCycle || dragging || simMode !== 'live' || briefingActive || activePortal !== null) {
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
    autoActCycle, reducedMotion, dragging,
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
    if (!open || report || isMobile || activeAct !== 1 || activePortal !== null) {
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
  }, [open, report, isMobile, activeAct, activePortal, displayedMath.barMetas, paused, reducedMotion]);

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
    if (id === 'photo' && activePortal !== id) {
      setPhotoView('pending');
      setActivePhotoIndex(0);
    }
    setActivePortal(prev => prev === id ? null : id);
  };

  const chooseScene = (act: AetherActId) => {
    setBriefingActive(false);
    setAutoActCycle(false);
    setTelemetryOpen(false);
    setSpatial(false);
    setZoom(1);
    setActiveAct(act);
    fireShockwave('cyan');
    playAetherAudioCue('pulse', audioEnabled);
  };

  const handleStageKey = (ev: React.KeyboardEvent) => {
    if (ev.altKey || ev.metaKey || ev.ctrlKey || activePortal) return;
    if (ev.key === 'Home') resetView();
    else if (ev.key === '+' || ev.key === '=') changeZoom(0.1);
    else if (ev.key === '-') changeZoom(-0.1);
    else if (/^[1-5]$/.test(ev.key)) chooseScene((Number(ev.key) - 1) as AetherActId);
    else if (ev.key === ' ') onTogglePaused();
    else if (ev.key.startsWith('Arrow')) {
      const dx = Number(ev.key === 'ArrowRight') - Number(ev.key === 'ArrowLeft');
      const dy = Number(ev.key === 'ArrowDown') - Number(ev.key === 'ArrowUp');
      setDragAngles(a => ({ yaw: a.yaw + dx * 0.14, pitch: Math.max(-0.65, Math.min(0.65, a.pitch + dy * 0.1)) }));
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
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
      setActivePhotoIndex(photoView === 'pending'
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
    if (activePortal === 'sites') setActivePortal(null);
    triggerVortex();
    if (site) {
      setActiveBackdropSiteId(site.siteId);
      onSwitchOrbitLayer('structural');
      onFocusStructuralNode(site.focusNodeIndex);
      fireShockwave('cyan');
      playAetherAudioCue('pulse', audioEnabled);
      triggerAetherHaptic(12, !reducedMotion);
      showToast(`${site.siteName} 선택`);
    } else {
      fireShockwave('cyan');
      playAetherAudioCue('pulse', audioEnabled);
      showToast('전체 현장을 표시합니다.');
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
      showToast('사고조사를 승인하고 관련 현장에 반영했습니다.');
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
      showToast('사고조사 보완 요청을 기록했습니다.');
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
      showToast('본사 긴급 통제 지시를 기록했습니다.');
  };

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!ev.isPrimary || ev.button !== 0 || (ev.target as HTMLElement).closest('button, input, section, nav, header, aside, [data-orb-popup]')) return;
    if (menu || report) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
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
    if (!ev.isPrimary) return;
    if (wallIdle) setWallIdle(false);
    if (report) return;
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
    if (!dragRef.current.moved && Math.hypot(dx, dy) <= 6) return;
    if (!dragRef.current.moved) {
      dragRef.current.moved = true;
      setDragging(true);
      setHoverPick(null);
      lastTapTimeRef.current = 0;
    }
    setDragAngles({
      yaw: dragRef.current.baseYaw + dx * 0.0055,
      pitch: Math.max(-0.65, Math.min(0.65, dragRef.current.basePitch + dy * 0.004)),
    });
  };

  const handlePointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!ev.isPrimary || !dragRef.current.active) return;
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    setDragging(false);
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
      if (lastTapTimeRef.current && now - lastTapTimeRef.current < 340) {
        lastTapTimeRef.current = 0;
        const nextAct = ((activeAct + 1) % 5) as AetherActId;
        chooseScene(nextAct);
        return;
      }
      lastTapTimeRef.current = now;
    }
    // Tapping upper orb crown when a portal is open cleanly dismisses hologram back to sovereign
    if (!moved && activePortal !== null && ev.clientY < window.innerHeight * 0.36) {
      setActivePortal(null);
    }
  };

  const scopeTitle = allSites ? '전체 현장' : activeSiteMeta?.siteName || '현장 미지정';
  const shortScope = allSites ? '전체 현장' : activeSiteMeta?.shortLabel || scopeTitle;
  const currentLayerMeta = LAYER_PILLS.find(p => p.id === orbitLayer) ?? LAYER_PILLS[0];
  const currentActMeta = AETHER_ACTS[activeAct];
  const showPanels = !wallMode && !briefingActive;
  const siteFocused=!!focus.pins&&activeAct===0&&simMode==='live';
  const currentMathReadout = report && activeAct === 2 ? {
    summary: `미결 전체 ${accidentAlertCount}건`,
    formulaDetail: `작업중지 ${stopped.length}건 · 사고조사 ${reviews.length}건 · 후속 조치 ${actions.length}건`,
  } : displayedMath.actReadouts[activeAct];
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
      data-report={report}
      data-briefing={briefingActive}
      data-active-portal={activePortal || 'none'}
      data-paused={paused ? 'true' : 'false'}
      data-wall-mode={wallMode ? 'true' : 'false'}
      data-live-pulse-count={livePulseCount}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="PSI 퓨어오브"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => { dragRef.current.active = false; setDragging(false); }}
      onLostPointerCapture={() => { dragRef.current.active = false; setDragging(false); }}
      onPointerLeave={() => setPointerNdc(prev => (prev.active ? { ...prev, active: false } : prev))}
    >
      <div className="orb-sky" aria-hidden="true" />
      {focus.panel}
      {activeAct===0&&showPanels&&!activePortal&&!menu&&!telemetryOpen&&simMode==='live'&&
        <div className="sf-pure" data-configured={!!focus.pins}>{focus.tools}{focus.pins}</div>}

      {/* Full-Viewport 5-Act Morphing FBO-Bloom GPU WebGL Stage */}
      <div className="nexus-sanctuary-stage-wrap aether-stage-wrap">
        <div className="orb-viewport" tabIndex={activePortal ? -1 : 0}
          aria-label="구체 조작. 방향키 회전, 더하기와 빼기 확대 축소, Home 원위치, 숫자 1부터 5까지 장면 선택"
          role="group" onKeyDown={handleStageKey}
          onWheel={ev => { if (!ev.ctrlKey && !ev.metaKey && !activePortal && ev.deltaY) changeZoom(-Math.sign(ev.deltaY) * 0.05); }}>
        <NexusAetherWebGLCore
          zoom={zoom}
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
          paused={paused || report}
          reduced={reducedMotion}
          isMobile={isMobile}
          activeAct={activeAct}
          liveMetrics={activeGpuMetrics}
          workSignal={simMode !== 'live' ? 0 :
            stopped.length || reviews.length || weatherAlertCount ? 1 :
            pendingPhotoCount || operations.revise.length || actions.length ? 0.55 : 0}
          pointerNdc={pointerNdc}
          physics={displayedMath.gpu}
          pickRef={webglPickRef}
        />
        </div>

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
        {!report && !isMobile && hoverPick && activePortal === null && (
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
            {!isMobile && !briefingActive && (
              <div className="orb-modes" role="group" aria-label="데이터 보기">
                <button type="button" data-aether-live-toggle="true" aria-pressed={simMode === 'live'}
                  onClick={() => setSimMode('live')}><i />현재</button>
                <button type="button" data-aether-replay-toggle="true" aria-pressed={simMode === 'replay'}
                  onClick={() => setSimMode(m => m === 'replay' ? 'live' : 'replay')}>
                  <IconHistory size={16} />가상 24시간
                </button>
                <button type="button" data-aether-sim-toggle="true" aria-pressed={simMode === 'sim'}
                  onClick={() => setSimMode(m => m === 'sim' ? 'live' : 'sim')}>
                  <IconSliders size={16} />시뮬레이션
                </button>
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
                aria-label="가상 조건 시뮬레이션"
              >
                <div className="aether-sim-head">
                  <span className="mono-tag">가상 조건 설정</span>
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

            {report && activeAct !== 0 && (
              <OrbSceneReport scene={activeAct} zoom={zoom} operations={operations}
                weather={activeWeather} weatherSite={weatherSite?.shortLabel} loading={weatherLoading}
                onPhoto={view => { setPhotoView(view); setActivePhotoIndex(0); setActivePortal('photo'); }}
                onCases={filter => { setCaseFilter(filter); setAccidentNote(''); setActivePortal('accident'); }}
                onWeather={() => setActivePortal('weather')} />
            )}
            {showPanels && activeAct !== 0 && simMode === 'live' && (
              <button type="button" className="scene-switch" aria-pressed={spatial || transitioning}
                onClick={() => { setSpatial(!spatial && !transitioning); setAutoActCycle(false); setHoverPick(null); }}>
                <OrbGlyph name={spatial || transitioning ? 'bars' : 'sphere'} size={16} />{spatial || transitioning ? '수치 보기' : '3D 보기'}
              </button>
            )}
            {isMobile && showPanels && !report && !telemetryOpen && (siteFocused?
              <aside className="sf-pure-summary">{focus.summary}</aside>:
              <aside className="scene-mobile-summary" aria-label="현장 빠른 확인">
                <button type="button" onClick={() => chooseScene(1)}>
                  <span>사진 대기</span><strong>{pendingPhotoCount}<small>건</small></strong>
                </button>
                <button type="button" onClick={() => chooseScene(2)}>
                  <span>사고·조치 미결</span><strong>{accidentAlertCount}<small>건</small></strong>
                </button>
                <button type="button" onClick={() => chooseScene(3)}>
                  <span>{weatherAlertCount ? '기상 경보' : missing.length ? '기상 미수신' : '돌풍'}</span>
                  <strong>{weatherAlertCount || missing.length || activeWeather?.windGustMs.toFixed(1) || '—'}<small>{weatherAlertCount || missing.length ? '곳' : 'm/s'}</small></strong>
                </button>
              </aside>
            )}
            {showPanels && (
              <div className="aether-callout-layer orb-overview">
                <aside className="orb-sites" aria-label="현장별 현황">
                  <div className="orb-caption">
                    <span>현장 현황 <b>{managedSites.length}</b></span>
                    <button type="button" onClick={() => handleTogglePortal('sites')}>전체 보기 <IconChevronRight size={14} /></button>
                  </div>
                  <div className="orb-list">
                    {displayedMath.rankedSites.map((site, idx) => {
                      const meta = managedSites.find(s => s.siteId === site.siteId);
                      if (!meta) return null;
                      const selected = selectedSiteId === site.siteId;
                      const urgent = !!site.vetoReason || site.openInvCount > 0;
                      return (
                        <button key={site.siteId} type="button" data-ranked-site-btn={site.siteId}
                          aria-pressed={selected} data-urgent={urgent}
                          onClick={() => effectiveRole === 'field' ? handleTogglePortal('sites') : handleSelectSatelliteSite(selected ? null : meta)}>
                          <span className="orb-site-no">{String(idx + 1).padStart(2, '0')}</span>
                          <span className="orb-site-name">
                            <strong>{site.shortLabel}</strong>
                            <small>{site.vetoReason || (site.openInvCount ? `사고조사 ${site.openInvCount}건` :
                              site.photoUnreported ? '사진 미보고' : `사진 대기 ${site.pendingPhotoCount}건`)}
                              {' · '}{weatherBySiteId[site.siteId] ? `돌풍 ${site.windGustMs.toFixed(1)}m/s` : '기상 미수신'}
                            </small>
                          </span>
                          {selected ? <IconCheck size={16} /> : <IconChevronRight size={15} />}
                        </button>
                      );
                    })}
                    {managedSites.length === 0 && <p>연결된 현장이 없습니다.</p>}
                  </div>
                  {siteFocused?<div className="sf-pure-choice">{focus.summary}{focus.actions}</div>:
                  <button type="button" className="orb-node-summary" onClick={e => toggleMenu('layers', e.currentTarget)}
                    data-orb-popup="layers" aria-expanded={menu === 'layers'}>
                    <small>{currentLayerMeta.label} · {selectedNode.index}</small>
                    <strong>{selectedNode.title}</strong>
                    <span>{selectedNode.checkpoints[0] || selectedNode.detail}</span>
                  </button>}
                </aside>
                <aside className="orb-metrics" aria-label="선택 범위 요약">
                  <button type="button" className="orb-index" data-aether-math-hud="true"
                    title={currentMathReadout.formulaDetail} aria-expanded={telemetryOpen}
                    onClick={() => setTelemetryOpen(v => !v)}>
                    <span>{simMode === 'live' ? 'PSI 참고 지수' : '가상 PSI 지수'}</span>
                    <strong>{displayedMath.safetyIndex.toFixed(1)}</strong>
                    <svg width="70" height="36" viewBox="0 0 70 36" aria-hidden="true">
                      <path d="M4 35a31 31 0 0 1 62 0" fill="none" stroke="#233c51" strokeWidth="6" />
                      <path d="M4 35a31 31 0 0 1 62 0" fill="none" stroke="currentColor" strokeWidth="6"
                        pathLength="100" strokeDasharray={`${displayedMath.safetyIndex} 100`} />
                    </svg>
                    <small>{displayedMath.vetoTriggered ? displayedMath.vetoReasons.join(' · ') :
                      missing.length ? `기상 미수신 ${missing.length}곳` : '산출 근거 보기'}</small>
                  </button>
                  <div className="orb-metric-rows">
                    <button type="button" onClick={() => handleTogglePortal('accident')}>
                      <IconCrisisDiamond size={19} /><span>사고·조치 미결</span><strong>{accidentAlertCount}</strong>건
                    </button>
                    <button type="button" onClick={() => handleTogglePortal('photo')}>
                      <IconPhotoAperture size={19} /><span>사진 검토 대기</span><strong>{pendingPhotoCount}</strong>건
                    </button>
                    <button type="button" onClick={() => handleTogglePortal('weather')}>
                      <IconMeteoVane size={19} /><span>최대 돌풍</span><strong>{activeWeather ? displayedMath.peakWindGustMs.toFixed(1) : '—'}</strong>m/s
                    </button>
                  </div>
                </aside>
              </div>
            )}

            {simMode === 'live' && showPanels && !telemetryOpen && priority && (
              <aside className="aether-priority" data-tone={priority.tone} aria-label="우선 확인 목록">
                <button type="button" className="aether-priority-open" data-orb-priority={priority.filter ?? priority.portal}
                  onClick={() => {
                    if (priority.portal === 'accident') setCaseFilter(priority.filter ?? 'open');
                    if (priority.portal === 'photo') {
                      setPhotoView('pending');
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
                    <span>{priority.portal==='accident' ? '목록에서 상세 확인' : priority.detail}</span>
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

            {!briefingActive && (
              <div className="orb-scenes">
                {!report && <div className="orb-chapter">
                  <span>{currentActMeta.short}</span>
                  <span>{dragging ? `수평 ${azDeg}° · 수직 ${elDeg}°` : zoom !== 1 ? `확대율 ${Math.round(zoom * 100)}%` :
                    activeAct === 0 ? (isMobile ? '드래그하여 회전' : '드래그하여 회전 · 휠로 확대') :
                    activeAct === 1 ? '막대를 눌러 사진 확인' :
                    activeAct === 2 ? '분포를 눌러 사고·조치 확인' :
                    activeAct === 3 ? '지평선을 눌러 기상 확인' : '조치 흐름 · 수치 보기에서 기록 확인'}</span>
                </div>}
                <div role="group" aria-label="구체 장면 선택" className="orb-scene-strip">
                  {AETHER_ACTS.map(act => (
                    <button type="button" key={act.id} data-act-btn={act.id} aria-pressed={activeAct === act.id}
                      onClick={() => chooseScene(act.id)} aria-label={act.short + ' 장면'} title={act.short}>
                      <OrbGlyph name={act.icon} size={18} /><span>{act.short}</span>
                    </button>
                  ))}
                  <button type="button" data-act-cycle-btn="true" aria-pressed={autoActCycle && !reducedMotion && !paused}
                    onClick={() => {
                      if (reducedMotion) {
                        showToast('기기에서 동작 줄이기가 켜져 있어 장면을 직접 선택할 수 있습니다.');
                        return;
                      }
                      if (paused) onTogglePaused();
                      setAutoActCycle(!autoActCycle || paused);
                    }} aria-label="장면 자동 전환" title="7.5초마다 장면 전환 · 긴급 항목 발생 시 해당 장면 고정">
                    <OrbGlyph name="auto" /><span>자동</span>
                  </button>
                </div>
              </div>
            )}

          </>
        )}
      </div>

      <header className="orb-header">
        <div className="orb-brand">
          <PsiBrandMark variant="reverse" className="w-8 h-8" decorative />
          <strong>PSI</strong><span>PURE ORB</span>
        </div>
        <button type="button" className="orb-scope" onClick={() => handleTogglePortal('sites')} title={scopeTitle}
          aria-expanded={activePortal === 'sites'}>
          <IconOrbitSatellite size={17} /><span>{isMobile ? shortScope : scopeTitle}</span><OrbGlyph name="down" size={15} />
        </button>
        <div className="orb-actions">
          <time>{clockLabel}</time>
          <button type="button" className="orb-brief" data-aether-briefing-toggle="true" aria-pressed={briefingActive}
            aria-label={briefingActive ? '브리핑 중지' : '30초 브리핑 시작'}
            onClick={() => {
              if (!briefingActive) {
                setTelemetryOpen(false);
                setActivePortal(null);
                setSimMode('live');
                setActiveAct(0);
              }
              setBriefingActive(!briefingActive);
            }}>
            <IconBriefing size={18} /><span>{briefingActive ? '브리핑 중지' : '30초 브리핑'}</span>
          </button>
          <button type="button" aria-pressed={paused} onClick={onTogglePaused}
            title={paused ? '모션 재개' : '모션 정지'} aria-label={paused ? '모션 재개' : '모션 정지'}>
            {paused ? <IconPlay size={18} /> : <IconPause size={18} />}
          </button>
          <div className="orb-more" data-orb-popup="options">
            <button type="button" aria-label="화면 설정" title="화면 설정" aria-expanded={menu === 'options'}
              onClick={e => toggleMenu('options', e.currentTarget)}><IconSliders size={19} /></button>
            {menu === 'options' && (
              <div className="orb-popup orb-options" role="group" aria-label="화면 설정">
                <button type="button" onClick={()=>window.open('/saas/access?workspace=replies','_blank','noopener,noreferrer')}>기업 현장 회신함 ↗</button>
                <button type="button" data-aether-audio-toggle="true" aria-pressed={audioEnabled}
                  onClick={() => { if (!audioEnabled) playAetherAudioCue('approve', true); setAudioEnabled(!audioEnabled); }}>
                  {audioEnabled ? <IconSoundOn size={18} /> : <IconSoundOff size={18} />}소리와 음성 <b>{audioEnabled ? '켜짐' : '꺼짐'}</b>
                </button>
                <button type="button" aria-pressed={defaultLaunchEnabled} onClick={() => onToggleDefaultLaunch(!defaultLaunchEnabled)}>
                  <IconPin size={18} />시작 화면 고정 <b>{defaultLaunchEnabled ? '켜짐' : '꺼짐'}</b>
                </button>
                <button type="button" data-aether-wall-toggle="true" aria-pressed={wallMode}
                  onClick={() => { setWallMode(!wallMode); setWallIdle(false); setMenu(null); }}>
                  <IconWallScreen size={18} />집중 보기 <b>{wallMode ? '켜짐' : '꺼짐'}</b>
                </button>
                <button type="button" data-aether-snapshot-btn="true" onClick={() => { setMenu(null); void handleCaptureSnapshot(); }}>
                  <IconCameraSnap size={18} />{report ? '3D 요약 저장 (PNG)' : '화면 저장 (PNG)'}
                </button>
                {!activePortal && <button type="button" data-aether-telemetry-toggle="true" onClick={() => { setMenu(null); setTelemetryOpen(true); }}>
                  <IconTelemetryDeck size={18} />지수와 상세 현황
                </button>}
                <div className="orb-zoom">
                  <button type="button" aria-label="축소" onClick={() => changeZoom(-0.1)}><OrbGlyph name="minus" /></button>
                  <button type="button" onClick={resetView} aria-label="원위치"><OrbGlyph name="home" />{Math.round(zoom * 100)}%</button>
                  <button type="button" aria-label="확대" onClick={() => changeZoom(0.1)}><OrbGlyph name="plus" /></button>
                </div>
              </div>
            )}
          </div>
          <button type="button" data-pure-orb-exit="true" onClick={onClose} aria-label="상세 작업실로 돌아가기" title="작업실 복귀 (Esc)">
            <IconClose size={20} /><span>닫기</span>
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
          aria-label="업무 상세"
        >
          <span className="aether-bracket tl" aria-hidden="true" />
          <span className="aether-bracket tr" aria-hidden="true" />
          <span className="aether-bracket bl" aria-hidden="true" />
          <span className="aether-bracket br" aria-hidden="true" />

          <div className="nexus-sanctuary-holo-head aether-holo-head">
            <div className="aether-holo-title-wrap">
              <small className="mono-tag">
                {{photo:'사진 검토', weather:'기상 정보', sites:'현장 선택', accident:'사고·조치', voice:'음성 요청'}[activePortal]}
              </small>
              <h3>
                {activePortal === 'photo' && `장비 점검 사진 · ${scopeTitle}`}
                {activePortal === 'weather' &&
                  `${weatherSite?.siteName || scopeTitle} · 기상 현황`}
                {activePortal === 'sites' && `현장 선택 (${managedSites.length}개 현장)`}
                {activePortal === 'accident' &&
                  `사고·조치 현황 · ${scopeTitle}`}
                {activePortal === 'voice' && '본사·경영진 음성 요청'}
              </h3>
            </div>
            <button
              type="button"
              className="nexus-sanctuary-holo-close aether-close-chip"
              onClick={() => setActivePortal(null)}
              aria-label="업무 상세 닫기"
            >
              <IconClose size={18} />
              <span>닫기</span>
            </button>
          </div>

          {/* 01 // PHOTO VERIFICATION (3D Perspective Carousel + Absorb Vortex) */}
          {activePortal === 'photo' && (
            <div className="nexus-sanctuary-holo-body">
              <div className="nexus-sanctuary-toolbar">
                <div className="aether-filters" role="group" aria-label="점검 사진 필터">
                  {([['pending', '검토 대기', pending.length], ['revise', '보완 요청', operations.revise.length],
                    ['verified', '검토 완료', operations.verified.length], ['all', '전체', sitePhotos.length]] as const)
                    .map(([view, label, count]) => (
                      <button key={view} type="button" aria-pressed={photoView === view}
                        onClick={() => { setPhotoView(view); setActivePhotoIndex(0); }}>
                        {label} {count}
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
                      <EquipmentParts key={currentPhoto.submissionId} item={currentPhoto}/>
                      <small>제출: {currentPhoto.uploadedBy}</small>

                      {effectiveRole === 'hq' && currentPhoto.status === 'submitted_to_hq' ? (
                        <div className="nexus-sanctuary-action-stack">
                          <input
                            type="text"
                            value={photoReviewNote}
                            onChange={e => setPhotoReviewNote(e.target.value)}
                            placeholder="검토 의견 (선택)"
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
                  <p>{!sitePhotos.length ? '접수된 장비 점검 사진이 없습니다.' : photoView === 'revise' ? '보완 요청된 사진이 없습니다.' :
                    photoView === 'verified' ? '검토가 완료된 사진이 없습니다.' : '검토 대기 사진이 없습니다. 전체에서 처리 내역을 볼 수 있습니다.'}</p>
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
                      <strong>전체 현장</strong>
                      <em className="mono-num">ALL</em>
                    </div>
                    <span>모든 현장의 사진·기상·사고를 함께 봅니다.</span>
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
                      i.status !== 'hq_approved_propagated' &&
                      matchesScopedSiteRecord(
                        i.siteId,
                        `${i.siteName} ${i.incidentTitle} ${i.rawSummary}`,
                        site.siteId,
                      ),
                  ).length;
                  const siteOpen = pipelineCases.filter(c => c.status !== 'closed' &&
                    matchesScopedSiteRecord(c.siteId, [c.locationLabel, c.actionTitle || c.matchedCaseTitle, c.observationNote].join(' '), site.siteId));
                  const siteStops = siteOpen.filter(c => c.stopWorkFlag).length;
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
                        {isActive ? <IconCheck size={18} /> : <IconChevronRight size={16} />}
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
                        {!w && <span>기상 미수신</span>}
                        {siteAlerts + siteOpen.length > 0 && <span>미결 {siteAlerts + siteOpen.length}</span>}
                        {siteStops > 0 && <span className="is-red">작업중지 {siteStops}</span>}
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
              <div className="scene-case-tabs" role="group" aria-label="사고·조치 보기">
                <button type="button" aria-pressed={!flowFilter} onClick={() => { setCaseFilter('open'); setAccidentNote(''); }}>미결 분포</button>
                <button type="button" aria-pressed={flowFilter} onClick={() => { setCaseFilter('working'); setAccidentNote(''); }}>조치 단계</button>
              </div>
              <div className="aether-filters" role="group" aria-label="사고·조치 필터">
                {(flowFilter ? [
                  ['working', '조치 중', operations.working.length],
                  ['recheck', '재점검 대기', operations.recheck.length],
                  ['closed', '종결', operations.closed.length],
                ] as const : [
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
              {effectiveRole === 'hq' && caseFilter !== 'history' && caseFilter !== 'closed' &&
                (scopedInvestigations.length > 0 || scopedStopWorkCases.length > 0) && (
                <div className="nexus-sanctuary-action-stack">
                  <input type="text" value={accidentNote} onChange={e => setAccidentNote(e.target.value)}
                    placeholder="검토 메모 (선택)" aria-label="사고조치 긴급 지시 메모" />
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
                      <SensitiveDetails key={inv.updatedAt}>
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
                      </SensitiveDetails>
                    </article>
                  ))}

                  {scopedStopWorkCases.map(c => (
                    <article key={c.caseId} className={`nexus-sanctuary-incident-card${c.stopWorkFlag && c.status !== 'closed' ? ' is-stopwork' : ''}`}>
                      <div className="nexus-sanctuary-badges">
                        <span className={c.stopWorkFlag && c.status !== 'closed' ? 'is-red' : ''}>
                          {c.stopWorkFlag && c.status !== 'closed' ? '작업중지 발동' : NEXUS_PIPELINE_STATUS_LABELS[c.status]}
                        </span>
                        <span>기한 {c.dueDate}</span>
                        <span className="mono-num">{c.matchedCaseCode}</span>
                      </div>
                      <SensitiveDetails key={c.updatedAt} label="조치 상세">
                        <strong>{c.locationLabel}</strong>
                      <h4>{c.actionTitle || c.matchedCaseTitle}</h4>
                      <p>{c.observationNote}</p>
                      </SensitiveDetails>
                      {effectiveRole === 'hq' && c.status !== 'closed' && <div className="nexus-sanctuary-btn-row">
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

      {telemetryOpen && !activePortal && (
        <aside
          className="aether-telemetry-drawer"
          data-aether-telemetry-drawer="true"
          aria-label="지수와 상세 현황"
        >
          <div className="aether-telemetry-col">
            <button type="button" aria-label="상세 현황 닫기" onClick={() => setTelemetryOpen(false)}><IconClose size={18} /></button>
            <strong>{simMode === 'live' ? 'PSI 참고 지수' : '가상 PSI 지수'} · {displayedMath.safetyIndex.toFixed(1)}</strong>
            <span>{currentMathReadout.summary}</span>
            <span>{currentMathReadout.formulaDetail}</span>
            <small>현재 업무 현황</small>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">사진 검토</small>
            <strong>미결 점검 사진 {pendingPhotoCount}건</strong>
            <span>{pending[0] ? `${pending[0].siteName} · ${pending[0].equipmentLabel}` : '검토 대기 없음'}</span>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">현장 기상</small>
            <strong>기상 주의·중지 {weatherAlertCount}개소</strong>
            <span>
              {activeWeather
                ? `${activeWeather.regionShortLabel} ${activeWeather.temperatureC.toFixed(1)}℃ · 돌풍 ${activeWeather.windGustMs.toFixed(1)}m/s`
                : weatherLoading ? '기상 수신 중' : '기상 자료 미수신'}
            </span>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">현장 범위</small>
            <strong>활성 범위: {scopeTitle}</strong>
            <span>등록 현장 {managedSites.length}곳</span>
          </div>
          <div className="aether-telemetry-col">
            <small className="mono-tag">사고·음성 권한</small>
            <strong>사고·작업중지 {accidentAlertCount}건</strong>
            <span>음성 권한: {voiceAccess.badgeLabel}</span>
          </div>
        </aside>
      )}

      <nav className="orb-dock" aria-label="퓨어오브 업무">
        <div className="orb-layer-picker" data-orb-popup="layers">
          <button type="button" aria-expanded={menu === 'layers'} aria-label="업무 분류 선택"
            onClick={e => toggleMenu('layers', e.currentTarget)}>
            <OrbGlyph name="layers" /><span>{currentLayerMeta.label} · {selectedNode.orbitLabel || selectedNode.title}</span>
            <OrbGlyph name="down" size={15} />
          </button>
          {menu === 'layers' && (
            <div className="orb-popup orb-layers">
              <div role="group" aria-label="업무 분류">
                {LAYER_PILLS.map(pill => (
                  <button type="button" key={pill.id} aria-pressed={orbitLayer === pill.id}
                    onClick={() => onSwitchOrbitLayer(pill.id)}>{pill.label}</button>
                ))}
              </div>
              {layerNodes.map((node, idx) => (
                <button type="button" key={node.index} aria-pressed={selectedNode.index === node.index}
                  onClick={() => { onFocusLayerNode(idx); setMenu(null); fireShockwave('cyan'); }}>
                  <small>{node.index}</small>{node.title}
                  {selectedNode.index === node.index && <IconCheck size={16} />}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="orb-portals">
          <button
            type="button"
            data-pure-orb-btn="photo"
            aria-pressed={activePortal === 'photo'}
            className={activePortal === 'photo' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('photo')}
          >
            <IconPhotoAperture size={20} />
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
            <IconMeteoVane size={20} />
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
            <IconOrbitSatellite size={20} />
            <span className="is-desktop-only">현장 위성</span>
            <span className="is-mobile-only">현장</span>
          </button>

          <button
            type="button"
            data-pure-orb-btn="accident"
            aria-pressed={activePortal === 'accident'}
            className={activePortal === 'accident' ? 'is-active' : ''}
            onClick={() => handleTogglePortal('accident')}
          >
            <IconCrisisDiamond size={20} />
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
            <IconVoiceWave size={20} />
            <span className="is-desktop-only">
              {voiceAccess.canUseVoice ? '음성 지휘' : '음성 결재'}
            </span>
            <span className="is-mobile-only">음성</span>
          </button>
        </div>

        <div className="orb-zoom">
          <button type="button" aria-label="축소" onClick={() => changeZoom(-0.1)}><OrbGlyph name="minus" /></button>
          <button type="button" onClick={resetView} aria-label="원위치" title="회전과 확대율 초기화"><OrbGlyph name="home" />{Math.round(zoom * 100)}%</button>
          <button type="button" aria-label="확대" onClick={() => changeZoom(0.1)}><OrbGlyph name="plus" /></button>
          <button type="button" aria-label="집중 보기" title="집중 보기" aria-pressed={wallMode}
            onClick={() => { setWallMode(!wallMode); setWallIdle(false); }}><OrbGlyph name="expand" /></button>
        </div>
      </nav>
    </div>
  );
};

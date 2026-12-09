import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY,
  approveVoiceGovernancePolicy,
  describeVoiceIntentForConfirmation,
  evaluateVoiceOrbAccess,
  readVoiceGovernancePolicy,
  revokeVoiceGovernancePolicy,
  toggleVoiceTwoStepConfirm,
} from '../utils/nexusVoiceGovernance';

const readSource = (relPath: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('Executive Voice Orb Governance Policy', () => {
  beforeEach(() => {
    revokeVoiceGovernancePolicy();
    toggleVoiceTwoStepConfirm(true);
  });

  it('defaults to executive approval draft pending and blocks both HQ and field until approved', () => {
    const policy = readVoiceGovernancePolicy();
    expect(policy.status).toBe('draft_pending_executive');
    expect(policy.allowedRoles).toEqual(['hq']);
    expect(policy.requireTwoStepConfirm).toBe(true);

    const hqDraft = evaluateVoiceOrbAccess('hq', DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY);
    expect(hqDraft.canUseVoice).toBe(false);
    expect(hqDraft.canApprovePolicy).toBe(true);
    expect(hqDraft.badgeLabel).toContain('경영진 결재 대기');

    const fieldDraft = evaluateVoiceOrbAccess('field', DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY);
    expect(fieldDraft.canUseVoice).toBe(false);
    expect(fieldDraft.canApprovePolicy).toBe(false);
    expect(fieldDraft.badgeLabel).toContain('현장 격리');
  });

  it('unlocks voice exclusively for HQ/executive users once approved while keeping field strictly locked', () => {
    const approved = approveVoiceGovernancePolicy('대표이사 정O철');
    expect(approved.status).toBe('executive_approved');
    expect(approved.approverLabel).toBe('대표이사 정O철');
    expect(approved.approvedAt).toBeTruthy();

    const hqAccess = evaluateVoiceOrbAccess('hq', approved);
    expect(hqAccess.canUseVoice).toBe(true);
    expect(hqAccess.canApprovePolicy).toBe(true);
    expect(hqAccess.badgeLabel).toContain('경영진 승인 완료');

    // Field role remains strictly isolated even after executive approval
    const fieldAccess = evaluateVoiceOrbAccess('field', approved);
    expect(fieldAccess.canUseVoice).toBe(false);
    expect(fieldAccess.canApprovePolicy).toBe(false);

    const toggled = toggleVoiceTwoStepConfirm(false);
    expect(toggled.requireTwoStepConfirm).toBe(false);

    const revoked = revokeVoiceGovernancePolicy();
    expect(revoked.status).toBe('draft_pending_executive');
    expect(evaluateVoiceOrbAccess('hq', revoked).canUseVoice).toBe(false);
  });

  it('formats compound voice intents into readable 2-step confirmation prompts', () => {
    expect(
      describeVoiceIntentForConfirmation({
        kind: 'focus_node',
        layer: 'structural',
        nodeIndex: 8,
        label: '09 타워크레인',
        rawText: '타워크레인 보여줘',
      }),
    ).toContain('09 타워크레인');

    expect(
      describeVoiceIntentForConfirmation({
        kind: 'select_site',
        siteId: 'SITE-02',
        label: '제2현장',
        rawText: '제2현장 열어줘',
      }),
    ).toContain('제2현장');
  });
});

describe('Pure Orb Sanctuary & Dynamic WebGL Core Contracts', () => {
  it('upgrades WebGLNexusCore with kinetic, spherical shockwave, and sanctuary shader uniforms', () => {
    const coreSrc = readSource('pages/NexusWebGLCore.tsx');
    expect(coreSrc).toContain('uniform float u_kinetic;');
    expect(coreSrc).toContain('uniform float u_shock;');
    expect(coreSrc).toContain('uniform vec3 u_shockColor;');
    expect(coreSrc).toContain('uniform float u_sanctuary;');
    expect(coreSrc).toContain('paused || reduced ? 0');
  });

  it('wires Entry Method A trigger, shortcut F, and start-screen preference in SafetyNexus', () => {
    const nexusSrc = readSource('pages/SafetyNexus.tsx');
    expect(nexusSrc).toContain('NexusPureOrbSanctuary');
    expect(nexusSrc).toContain('data-nexus-pure-orb-trigger="true"');
    expect(nexusSrc).toContain('psi_nexus_pure_orb_default_v1');
    expect(nexusSrc).toContain('setPureOrbOpen');
  });

  it('implements all 4 priority in-orb portals plus executive voice core inside NexusPureOrbSanctuary', () => {
    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('data-pure-orb-panel={activePortal}');
    expect(sanctuarySrc).toContain('reviewEquipmentPhotoByHq');
    expect(sanctuarySrc).toContain('fetchSiteWeather');
    expect(sanctuarySrc).toContain('createSafetyNotice');
    expect(sanctuarySrc).toContain('approveAiInvestigationAndPropagate');
    expect(sanctuarySrc).toContain('addHqDirectiveToPipelineCase');
    expect(sanctuarySrc).toContain('data-pure-orb-btn="photo"');
    expect(sanctuarySrc).toContain('data-pure-orb-btn="weather"');
    expect(sanctuarySrc).toContain('data-pure-orb-btn="sites"');
    expect(sanctuarySrc).toContain('data-pure-orb-btn="accident"');
    expect(sanctuarySrc).toContain('data-pure-orb-btn="voice"');
  });

  it('enforces executive approval gate and 2-step confirmation inside NexusVoiceOrbConsole', () => {
    const voiceSrc = readSource('components/nexus/NexusVoiceOrbConsole.tsx');
    expect(voiceSrc).toContain('evaluateVoiceOrbAccess');
    expect(voiceSrc).toContain('data-nexus-voice-gate="field-locked"');
    expect(voiceSrc).toContain('data-nexus-voice-gate="pending-approval"');
    expect(voiceSrc).toContain('data-nexus-voice-approve-btn="true"');
    expect(voiceSrc).toContain('data-nexus-voice-confirm-bar="true"');
  });

  it('implements V5 Aether Command 5-Layer WebGL core, zero-emoji SVG icons, 5-state choreography, and 4-column telemetry drawer', () => {
    const aetherCore = readSource('components/nexus/NexusAetherWebGLCore.tsx');
    expect(aetherCore).toContain('uniform vec2 u_orbOffset;');
    expect(aetherCore).toContain('uniform float u_orbScale;');
    expect(aetherCore).toContain('uniform float u_vortex;');
    expect(aetherCore).toContain('uniform float u_beamAlpha;');
    expect(aetherCore).toContain('antialias: true');

    const iconsSrc = readSource('components/nexus/AetherIcons.tsx');
    expect(iconsSrc).toContain('IconPhotoAperture');
    expect(iconsSrc).toContain('IconMeteoVane');
    expect(iconsSrc).toContain('IconOrbitSatellite');
    expect(iconsSrc).toContain('IconCrisisDiamond');
    expect(iconsSrc).toContain('IconVoiceWave');

    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('NexusAetherWebGLCore');
    expect(sanctuarySrc).toContain('crown_photo');
    expect(sanctuarySrc).toContain('meteo_topo');
    expect(sanctuarySrc).toContain('vortex_jump');
    expect(sanctuarySrc).toContain('crisis_lockon');
    expect(sanctuarySrc).toContain('acoustic_voice');
    expect(sanctuarySrc).toContain('data-aether-telemetry-drawer="true"');
  });

  it('implements V6 Living Aether 5-Act autonomous morphing, FBO multi-pass bloom, and 3D callouts', () => {
    const aetherCore = readSource('components/nexus/NexusAetherWebGLCore.tsx');
    expect(aetherCore).toContain('u_actWeights0');
    expect(aetherCore).toContain('u_actWeight4');
    expect(aetherCore).toContain('u_metrics0');
    expect(aetherCore).toContain('u_pointer');
    expect(aetherCore).toContain('createFramebuffer');
    expect(aetherCore).toContain('BLUR_FS');
    expect(aetherCore).toContain('COMPOSITE_FS');
    expect(aetherCore).toContain('FLOOR_FS');
    expect(aetherCore).toContain('HOLO_MESH_FS');

    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('data-aether-act={activeAct}');
    expect(sanctuarySrc).toContain('aether-callout-layer');
    expect(sanctuarySrc).toContain('data-act-btn=');
    expect(sanctuarySrc).toContain('data-act-cycle-btn="true"');
  });

  it('connects V7 Mathematical Aether safety physics engine directly to GPU uniforms and live formula telemetry HUD', () => {
    const aetherCore = readSource('components/nexus/NexusAetherWebGLCore.tsx');
    expect(aetherCore).toContain('uniform vec4 u_physics;');
    expect(aetherCore).toContain('uniform float u_layerChannels;');

    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('computeAetherPhysicsTelemetry');
    expect(sanctuarySrc).toContain('data-aether-math-hud="true"');
    expect(sanctuarySrc).toContain('physics={displayedMath.gpu}');
  });

  it('implements V8 Sovereign Intelligence 12-satellite u_sats, 3D raycast picking, What-If SIM drawer, and muted-by-default audio/briefing', () => {
    const aetherCore = readSource('components/nexus/NexusAetherWebGLCore.tsx');
    expect(aetherCore).toContain('uniform vec4 u_sats[12];');
    expect(aetherCore).toContain('hitTest');
    expect(aetherCore).toContain('pickRef');

    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('buildAetherReplayFrames');
    expect(sanctuarySrc).toContain('data-aether-sim-drawer="true"');
    expect(sanctuarySrc).toContain('data-aether-replay-toggle="true"');
    expect(sanctuarySrc).toContain('data-aether-sim-toggle="true"');
    expect(sanctuarySrc).toContain('data-aether-briefing-toggle="true"');
    expect(sanctuarySrc).toContain('data-aether-audio-toggle="true"');
    expect(sanctuarySrc).toContain('useState(false)');
  });

  it('implements V9 Living Sovereign Neural AI Briefing proxy, 3D floating anchors, Command Wall, Live Pulse, and Snapshot/What-If apply', () => {
    const gatewaySrc = readSource('api/gateway.ts');
    expect(gatewaySrc).toContain("'briefing.tts'");
    expect(gatewaySrc).toContain('gemini-2.5-flash-preview-tts');

    const aetherCore = readSource('components/nexus/NexusAetherWebGLCore.tsx');
    expect(aetherCore).toContain('getProjectedBars');
    expect(aetherCore).toContain('captureFrameDataUrl');

    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('buildExecutiveBriefingScript');
    expect(sanctuarySrc).toContain('playExecutiveBriefingLine');
    expect(sanctuarySrc).toContain('subscribeAetherLivePulse');
    expect(sanctuarySrc).toContain('composeAetherExecutiveSnapshot');
    expect(sanctuarySrc).toContain('data-aether-teleprompter="true"');
    expect(sanctuarySrc).toContain('data-aether-wall-toggle="true"');
    expect(sanctuarySrc).toContain('data-aether-snapshot-btn="true"');
    expect(sanctuarySrc).toContain('data-aether-sim-apply="true"');
    expect(sanctuarySrc).toContain('data-aether-3d-anchor="true"');
  });

  it('integrates V10.5 Spatial Photo Viewer cover UVs, To-Be split handle, Lightbox, Voice prefetch & unified studio TTS', () => {
    const viewerSrc = readSource('components/nexus/NexusSpatialPhotoViewer.tsx');
    expect(viewerSrc).toContain('data-spatial-viewer="true"');
    expect(viewerSrc).toContain('data-spatial-mode-btn=');
    expect(viewerSrc).toContain('data-nb3-tobe-slider="true"');
    expect(viewerSrc).toContain('u_uvScale');
    expect(viewerSrc).toContain('u_accentCol');
    expect(viewerSrc).toContain('aether-tobe-divider');
    expect(viewerSrc).toContain('data-spatial-expand-btn="true"');
    expect(viewerSrc).toContain('data-spatial-lightbox="true"');
    expect(viewerSrc).toContain('AI 개선 예시');

    const voiceSrc = readSource('utils/aetherBriefingVoice.ts');
    expect(voiceSrc).toContain('prefetchExecutiveBriefingLine');

    const voiceConsoleSrc = readSource('components/nexus/NexusVoiceOrbConsole.tsx');
    expect(voiceConsoleSrc).toContain('playExecutiveBriefingLine');
    expect(voiceConsoleSrc).not.toContain('new SpeechSynthesisUtterance');

    const sanctuarySrc = readSource('components/nexus/NexusPureOrbSanctuary.tsx');
    expect(sanctuarySrc).toContain('NexusSpatialPhotoViewer');
    expect(sanctuarySrc).toContain('prefetchExecutiveBriefingLine');
  });
});

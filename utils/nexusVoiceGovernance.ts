import type { NexusVoiceIntent } from './nexusVoiceCommander';

export const NEXUS_VOICE_GOVERNANCE_STORAGE_KEY = 'psi_nexus_voice_governance_v1';
export const NEXUS_VOICE_GOVERNANCE_UPDATED_EVENT = 'psi-nexus-voice-governance-updated';

export type NexusVoiceApprovalStatus = 'draft_pending_executive' | 'executive_approved';

export interface NexusVoiceGovernancePolicy {
  status: NexusVoiceApprovalStatus;
  allowedRoles: readonly ('hq')[];
  requireTwoStepConfirm: boolean;
  approverLabel: string;
  approvedAt?: string;
  draftNote: string;
}

export const DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY: NexusVoiceGovernancePolicy = {
  status: 'draft_pending_executive',
  allowedRoles: ['hq'],
  requireTwoStepConfirm: true,
  approverLabel: '대표이사 · CSO 경영진',
  draftNote:
    '현장·골조 복합 전문용어(갱폼, 전이층 동바리, 과상승방지봉, 작업중지 등) 오인식을 방지하기 위해, 경영진 결재를 득한 뒤 경영진·본사 관리자 전용으로 단계적 개방합니다.',
};

let memoryPolicy: NexusVoiceGovernancePolicy = { ...DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY };

const emitPolicyUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NEXUS_VOICE_GOVERNANCE_UPDATED_EVENT));
  }
};

export const readVoiceGovernancePolicy = (): NexusVoiceGovernancePolicy => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...memoryPolicy };
  }
  try {
    const raw = window.localStorage.getItem(NEXUS_VOICE_GOVERNANCE_STORAGE_KEY);
    if (!raw) return { ...memoryPolicy };
    const parsed = JSON.parse(raw) as Partial<NexusVoiceGovernancePolicy>;
    const normalized: NexusVoiceGovernancePolicy = {
      status:
        parsed.status === 'executive_approved'
          ? 'executive_approved'
          : 'draft_pending_executive',
      allowedRoles: ['hq'],
      requireTwoStepConfirm:
        typeof parsed.requireTwoStepConfirm === 'boolean'
          ? parsed.requireTwoStepConfirm
          : true,
      approverLabel:
        String(parsed.approverLabel || '').trim() ||
        DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY.approverLabel,
      approvedAt: parsed.approvedAt ? String(parsed.approvedAt) : undefined,
      draftNote:
        String(parsed.draftNote || '').trim() ||
        DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY.draftNote,
    };
    memoryPolicy = normalized;
    return { ...normalized };
  } catch {
    return { ...memoryPolicy };
  }
};

export const writeVoiceGovernancePolicy = (
  policy: NexusVoiceGovernancePolicy,
): NexusVoiceGovernancePolicy => {
  const normalized: NexusVoiceGovernancePolicy = {
    ...policy,
    allowedRoles: ['hq'],
  };
  memoryPolicy = normalized;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        NEXUS_VOICE_GOVERNANCE_STORAGE_KEY,
        JSON.stringify(normalized),
      );
      emitPolicyUpdated();
    } catch {
      // Ignore storage errors in constrained contexts
    }
  }
  return { ...normalized };
};

export const approveVoiceGovernancePolicy = (
  approverLabel?: string,
  nowIso = new Date().toISOString(),
): NexusVoiceGovernancePolicy => {
  const current = readVoiceGovernancePolicy();
  const cleanApprover =
    String(approverLabel || '').trim() ||
    current.approverLabel ||
    DEFAULT_NEXUS_VOICE_GOVERNANCE_POLICY.approverLabel;
  return writeVoiceGovernancePolicy({
    ...current,
    status: 'executive_approved',
    allowedRoles: ['hq'],
    approverLabel: cleanApprover,
    approvedAt: nowIso,
  });
};

export const revokeVoiceGovernancePolicy = (): NexusVoiceGovernancePolicy => {
  const current = readVoiceGovernancePolicy();
  return writeVoiceGovernancePolicy({
    ...current,
    status: 'draft_pending_executive',
    approvedAt: undefined,
  });
};

export const toggleVoiceTwoStepConfirm = (enabled: boolean): NexusVoiceGovernancePolicy => {
  const current = readVoiceGovernancePolicy();
  return writeVoiceGovernancePolicy({
    ...current,
    requireTwoStepConfirm: Boolean(enabled),
  });
};

export const evaluateVoiceOrbAccess = (
  role: 'hq' | 'field',
  policy: NexusVoiceGovernancePolicy,
): {
  canUseVoice: boolean;
  canApprovePolicy: boolean;
  badgeLabel: string;
  reason: string;
} => {
  if (role !== 'hq') {
    return {
      canUseVoice: false,
      canApprovePolicy: false,
      badgeLabel: '본사·경영진 승인 전용 (현장 격리)',
      reason:
        '복합 안전용어 오인식을 예방하기 위해 음성 지휘 엔진은 경영진 결재를 완료한 경영진·본사 관리자 전용으로만 운영됩니다. 현장 모드에서는 화면 터치 원탭 조치를 이용해 주세요.',
    };
  }
  if (policy.status !== 'executive_approved') {
    return {
      canUseVoice: false,
      canApprovePolicy: true,
      badgeLabel: '경영진 결재 대기 (초안)',
      reason:
        '음성 제어는 복합어·현장 전문용어 혼선 방지를 위해 초안 상태로 잠겨 있습니다. 경영진 결재 승인 후 본사 관리자·경영진 계정에서만 활성화됩니다.',
    };
  }
  return {
    canUseVoice: true,
    canApprovePolicy: true,
    badgeLabel: '경영진 승인 완료 · 본사 전용',
    reason: `${policy.approverLabel} 결재 승인 완료${
      policy.approvedAt ? ` (${policy.approvedAt.slice(0, 10)})` : ''
    } · ${
      policy.requireTwoStepConfirm
        ? '복합 명령 2단계 확인 보호 가동 중'
        : '즉시 실행 모드'
    }`,
  };
};

export const describeVoiceIntentForConfirmation = (intent: NexusVoiceIntent): string => {
  switch (intent.kind) {
    case 'switch_layer':
      return `구체 궤도 전환 (${intent.layer})`;
    case 'focus_node':
      return `구체 노드 포커스 → ${intent.label}`;
    case 'step_node':
      return intent.delta > 0 ? '다음 구체 노드로 회전' : '이전 구체 노드로 회전';
    case 'zoom_sphere':
      return intent.mode === 'in' ? '구체 확대' : intent.mode === 'out' ? '구체 축소' : '구체 정면 초기화';
    case 'toggle_motion':
      return intent.paused ? '구체 회전 일시정지' : '구체 회전 재생';
    case 'toggle_immersive':
      return intent.enabled === false ? '전체 몰입 해제' : '전체 몰입 전환';
    case 'select_site':
      return `현장 범위 전환 → ${intent.label}`;
    case 'open_view':
      return `워크스페이스 이동 → ${intent.label}`;
    case 'navigate_page':
      return `메뉴 화면 이동 → ${intent.label}`;
    default:
      return intent.rawText;
  }
};

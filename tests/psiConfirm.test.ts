import { describe, expect, it, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PSI_CONFIRM_EVENT,
  requestPsiConfirm,
  type PsiConfirmRequestDetail,
} from '../utils/psiConfirm';

describe('requestPsiConfirm & native dialog elimination contract', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dispatches PSI_CONFIRM_EVENT and resolves true/false when handled by a listener', async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevCustomEvent = (globalThis as { CustomEvent?: unknown }).CustomEvent;

    class MockCustomEvent<T> {
      type: string;
      detail: T;
      constructor(type: string, init?: { detail: T }) {
        this.type = type;
        this.detail = init!.detail;
      }
    }

    let nextDecision = true;
    const received: PsiConfirmRequestDetail[] = [];
    const mockWindow = {
      dispatchEvent(event: MockCustomEvent<PsiConfirmRequestDetail>) {
        if (event.type === PSI_CONFIRM_EVENT) {
          event.detail.handled = true;
          received.push(event.detail);
          event.detail.resolve(nextDecision);
        }
        return true;
      },
      confirm: vi.fn(() => {
        throw new Error('window.confirm must not be called when host handles request');
      }),
    };

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true });
    Object.defineProperty(globalThis, 'CustomEvent', { value: MockCustomEvent, configurable: true });

    try {
      const first = await requestPsiConfirm({
        title: '테스트 확인',
        message: '진행하시겠습니까?',
        tone: 'warning',
      });
      expect(first).toBe(true);
      expect(received[0].options.confirmLabel).toBe('확인');
      expect(received[0].options.cancelLabel).toBe('취소');
      expect(received[0].options.tone).toBe('warning');

      nextDecision = false;
      const second = await requestPsiConfirm({
        title: '삭제 확인',
        message: '삭제하시겠습니까?',
        tone: 'danger',
        confirmLabel: '삭제',
      });
      expect(second).toBe(false);
      expect(received[1].options.confirmLabel).toBe('삭제');
      expect(mockWindow.confirm).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, 'CustomEvent', { value: prevCustomEvent, configurable: true });
    }
  });

  it('falls back safely when no host listener handles the event', async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevCustomEvent = (globalThis as { CustomEvent?: unknown }).CustomEvent;

    class MockCustomEvent<T> {
      type: string;
      detail: T;
      constructor(type: string, init?: { detail: T }) {
        this.type = type;
        this.detail = init!.detail;
      }
    }

    const confirmSpy = vi.fn(() => false);
    const mockWindow = {
      dispatchEvent: () => true,
      confirm: confirmSpy,
    };

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true });
    Object.defineProperty(globalThis, 'CustomEvent', { value: MockCustomEvent, configurable: true });

    try {
      const result = await requestPsiConfirm({
        title: '폴백 테스트',
        message: '호스트 미마운트 확인',
      });
      expect(result).toBe(false);
      expect(confirmSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, 'CustomEvent', { value: prevCustomEvent, configurable: true });
    }
  });

  it('keeps 11 core UI pages/modals free of browser-native alert/confirm/prompt', () => {
    const targets = [
      'pages/Settings.tsx',
      'pages/WorkerManagement.tsx',
      'pages/Reports.tsx',
      'components/modals/RecordDetailModal.tsx',
      'pages/IndividualReport.tsx',
      'pages/AdminTraining.tsx',
      'pages/FieldSafetyComplianceHub.tsx',
      'pages/SafetyBehaviorManagement.tsx',
      'pages/SiteIssueManagement.tsx',
      'pages/SafetyChecks.tsx',
      'pages/Feedback.tsx',
    ];
    for (const relPath of targets) {
      const source = readFileSync(resolve(process.cwd(), relPath), 'utf8');
      const matches = source.match(/\b(window\.)?(alert|confirm|prompt)\(/g) || [];
      expect(matches, `${relPath} still contains native dialog calls`).toEqual([]);
    }
  });
});

import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    clearPaperWorkspaceSession,
    getPaperWorkspaceSession,
    updatePaperWorkspaceSession,
} from '../utils/paperWorkspaceSession';

describe('paperWorkspaceSession', () => {
    it('preserves review decisions, corrections, and loaded workspace records across remounts until cleared', () => {
        clearPaperWorkspaceSession();
        expect(getPaperWorkspaceSession().workspaceRecords).toEqual([]);
        expect(getPaperWorkspaceSession().decisions.size).toBe(0);

        const rec = { id: 'ws-1', name: '테스트근로자' } as WorkerRecord;
        updatePaperWorkspaceSession({
            step: 'check',
            dirty: true,
            workspaceRecords: [rec],
            paperKeyByRecordId: { 'ws-1': 'hash-1' },
            decisions: new Map([['hash-1', 'ok']]),
            smartSort: false,
            reviewFilter: 'pending',
        });

        const snap = getPaperWorkspaceSession();
        expect(snap.step).toBe('check');
        expect(snap.dirty).toBe(true);
        expect(snap.workspaceRecords).toEqual([rec]);
        expect(snap.decisions.get('hash-1')).toBe('ok');
        expect(snap.smartSort).toBe(false);
        expect(snap.reviewFilter).toBe('pending');

        clearPaperWorkspaceSession();
        expect(getPaperWorkspaceSession().step).toBeUndefined();
        expect(getPaperWorkspaceSession().dirty).toBe(false);
        expect(getPaperWorkspaceSession().decisions.size).toBe(0);
    });
});

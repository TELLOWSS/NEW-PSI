import {describe, expect, it} from 'vitest';
import {resolveFieldFlowEntry} from '../config/psiFieldFlow';
import {nextNexusEntryView} from '../utils/nexusEntryView';
import type {NexusViewState} from '../pages/SafetyNexus';

describe('PSI field flow preserves route intent without extending access',()=>{
    it('accepts contextual tabs only on their matching route',()=>{
        expect(resolveFieldFlowEntry('safety-compliance-hub','inspection-ledger')).toBe('inspection-ledger');
        expect(resolveFieldFlowEntry('education-return','education-feedback')).toBe('education-feedback');
        expect(resolveFieldFlowEntry('reports','inspection-ledger')).toBeUndefined();
        expect(resolveFieldFlowEntry('education-return','inspection-ledger')).toBeUndefined();
        expect(resolveFieldFlowEntry('safety-compliance-hub')).toBeUndefined();
    });

    it('keeps in-session filters only when the selected trade still matches',()=>{
        const previous: NexusViewState={trade:'형틀',month:'2026-11',active:3,flat:true,question:2,priority:'overdue'};
        expect(nextNexusEntryView(previous,'형틀')).toBe(previous);
        expect(nextNexusEntryView(previous,'형틀','recheck')).toEqual({...previous,priority:'recheck-all'});
        expect(nextNexusEntryView(previous,'철근')).toBeNull();
        expect(nextNexusEntryView(previous,'철근','recheck')).toEqual({trade:'철근',month:'',active:0,flat:false,question:null,priority:'recheck-all'});
    });
});

import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import { buildRiskTopographyModel } from '../utils/riskTopographyMath';

const mk = (id: string, jobField: string, nationality: string, language: string, date: string, hazard: string, risk: '상' | '중' | '하', absent = false): WorkerRecord => ({
    id,
    name: `근로자-${id}`,
    jobField,
    nationality,
    language,
    date,
    selfAssessedRiskLevel: risk,
    psiBigDataMeta: {
        standardHazards: [hazard],
        needsHumanReview: true,
        isTemplateCopy: id === 'c1',
        rosterMatchStatus: absent ? 'not_submitted' : 'exact',
    },
    handwrittenAnswers: [],
} as unknown as WorkerRecord);

describe('riskTopographyMath', () => {
    it('returns safe empty model when no submitted records exist', () => {
        const model = buildRiskTopographyModel([mk('abs', '형틀', '한국', 'KO', '2026-10-28', 'fall', '상', true)]);
        expect(model.totalSubmitted).toBe(0);
        expect(model.notSubmittedCount).toBe(1);
        expect(model.peaks).toEqual([]);
        expect(model.surface.flat().every((v) => v === 0)).toBe(true);
    });

    it('computes normalized 2D KDE surface, dominant peak, shadow risk metrics, and supports all 3 axis modes', () => {
        const records = [
            mk('c1', '형틀', '베트남', 'VI', '2026-09-29', 'fall', '상'),
            mk('c2', '형틀', '베트남', 'VI', '2026-10-28', 'fall', '상'),
            mk('c3', '형틀', '베트남', 'VI', '2026-11-24', 'fall', '상'),
            mk('c4', '철근', '중국', 'ZH', '2026-10-28', 'falling-object', '중'),
            mk('c5', '장비·신호수', '한국', 'KO', '2026-11-24', 'collision', '중'),
            mk('c6', '형틀', '한국', 'KO', '2026-11-24', 'fall', '상', true),
        ];

        const hazardModel = buildRiskTopographyModel(records, 'trade-hazard');
        expect(hazardModel.totalSubmitted).toBe(5);
        expect(hazardModel.notSubmittedCount).toBe(1);
        expect(hazardModel.foreignCount).toBe(4);
        expect(hazardModel.foreignRate).toBe(80);
        expect(hazardModel.templateCopyCount).toBe(1);
        expect(hazardModel.peaks[0]).toMatchObject({ xLabel: '형틀', yLabel: '추락 위험', count: 3 });

        const flat = hazardModel.surface.flat();
        expect(Math.max(...flat)).toBeCloseTo(1, 5);
        expect(Math.min(...flat)).toBeGreaterThanOrEqual(0);

        const natModel = buildRiskTopographyModel(records, 'trade-nationality');
        expect(natModel.peaks[0]).toMatchObject({ xLabel: '형틀', yLabel: '베트남', count: 3 });

        const monthModel = buildRiskTopographyModel(records, 'trade-month');
        expect(monthModel.yLabels).toEqual(['2026-09', '2026-10', '2026-11']);
    });
});

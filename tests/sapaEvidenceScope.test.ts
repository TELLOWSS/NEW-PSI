import { afterEach, describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import { buildNexusComplianceBundle } from '../utils/nexusComplianceBundle';
import { readManagedNexusSites } from '../utils/nexusSiteRegistry';
import { seedMultiSiteOperationalSimulation } from '../utils/nexusHqCommandLoop';
import {
  hydrateSapaDefenseMatrix, readSapaDefenseRecords, resetSapaDefenseStore,
  seedSapaDefensePortfolio, summarizeSapaDefenseCards, upsertSapaDefenseCardRecord,
} from '../utils/sapaDefenseLedger';

const day = '2026-11-28';
const time = day + 'T09:00:00Z';
describe('operational evidence scope', () => {
  afterEach(() => resetSapaDefenseStore());

  it('does not infer a worker or signature site from small counts or text', () => {
    const sites = readManagedNexusSites().slice(0, 2);
    const one = sites[0].siteId;
    const workerRecords = [
      { id: 'w1', siteId: one }, { id: 'unassigned', jobField: sites[1].siteName },
    ] as WorkerRecord[];
    const simulation = seedMultiSiteOperationalSimulation(time);
    const campaign = simulation.campaigns[0]!;
    const a = { signatureId: 'a', workerName: 'Scope A', languageCode: 'ko-KR' as const,
      signedAt: time, signatureDataUrl: '', siteId: one };
    const { cards } = hydrateSapaDefenseMatrix({
      sites, asOfDate: day, workerRecords,
      trainingCampaigns: [{ ...campaign, workerSignatureReceipts: [a, { ...a, signatureId: 'u', siteId: undefined }] }],
    });
    expect(cards.find(c => c.siteId === one)?.autoEvidence).toMatchObject({ ocrRiskRecordCount: 1, trainingSignatureCount: 1 });
    expect(cards.find(c => c.siteId === sites[1].siteId)?.autoEvidence).toMatchObject({ ocrRiskRecordCount: 0, trainingSignatureCount: 0 });
    expect(summarizeSapaDefenseCards(cards.filter(c => c.siteId === one)).totalCells).toBe(9);
    expect(hydrateSapaDefenseMatrix({ sites: [], asOfDate: day }).summary.totalCells).toBe(0);
  });

  it('filters every ZIP evidence collection and nested signature before serialization', async () => {
    const simulation = seedMultiSiteOperationalSimulation(time);
    const sites = readManagedNexusSites();
    const [one, two] = sites.map(site => site.siteId);
    const signature = (id: string, siteId?: string) => ({ signatureId: id, workerName: id,
      languageCode: 'ko-KR' as const, signedAt: time, signatureDataUrl: '', siteId });
    const scopedCopies = <T extends object>(item: T) => [
      { ...item, siteId: one }, { ...item, siteId: two }, { ...item, siteId: undefined },
    ];
    const defenseCards = hydrateSapaDefenseMatrix({ sites, asOfDate: day }).cards;
    const bundle = await buildNexusComplianceBundle({
      asOfDate: day, siteScopeLabel: 'Scope A', allowedSiteIds: [one],
      pipelineCases: scopedCopies(simulation.cases[0]!),
      equipmentReports: scopedCopies(simulation.equipmentReports[0]!),
      visitPlans: scopedCopies(simulation.visits[0]!),
      investigations: scopedCopies(simulation.investigations[0]!),
      trainingCampaigns: [{ ...simulation.campaigns[0]!, workerSignatureReceipts: [
        signature('SCOPE-A', one), signature('EXCLUDE-SCOPE-B', two), signature('EXCLUDE-NO-SITE'),
      ] }],
      defenseCards,
    }, time);
    expect(bundle.manifest.counts).toMatchObject({
      pipelineCases: 1, equipmentPhotos: 1, visitPlans: 1, investigations: 1,
      trainingCampaigns: 1, handwrittenSignatures: 1,
    });
    const serialized = new TextDecoder().decode(bundle.zipBytes);
    expect(serialized).not.toContain('EXCLUDE-SCOPE-B');
    expect(serialized).not.toContain('EXCLUDE-NO-SITE');
    expect(bundle.manifest.files.some(f => f.name.includes('/' + two + '/'))).toBe(false);
  });

  it('does not overwrite existing records when fixtures are seeded again', async () => {
    const [first] = await seedSapaDefensePortfolio(day, time);
    upsertSapaDefenseCardRecord({ ...first, summaryMemo: 'Preserve this record' }, time);
    await seedSapaDefensePortfolio(day, time);
    expect(readSapaDefenseRecords().find(r => r.recordKey === first.recordKey)?.summaryMemo).toBe('Preserve this record');
  });
});

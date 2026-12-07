import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acknowledgeSafetyNotice,
  buildNoticeBroadcastText,
  createSafetyNotice,
  decodeSafetyNoticeShareParam,
  encodeSafetyNoticeShareUrl,
  getActiveSafetyNotices,
  getNoticeReadStats,
  readSafetyNotices,
} from '../utils/safetyNoticeStore';
import { shouldBypassAdminGuardForSafetyNotice } from '../utils/adminGuard';
import { buildNexusComplianceBundle } from '../utils/nexusComplianceBundle';

const createMemoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
};

describe('Field safety notice closed-loop system', () => {
  beforeEach(() => {
    const store = createMemoryStorage();
    vi.stubGlobal('window', {
      localStorage: store,
      location: { origin: 'https://new-psi.example' },
      dispatchEvent: vi.fn(),
    });
  });

  it('seeds initial notices, prioritizes emergency notices first, and calculates read stats', () => {
    const seeded = readSafetyNotices();
    expect(seeded.length).toBeGreaterThanOrEqual(2);

    const emergency = createSafetyNotice({
      title: '순간풍속 초과 타워크레인 작업 즉시 중지',
      body: '인양 작업을 멈추고 지상 대피하십시오.',
      priority: 'emergency',
      scope: 'trade',
      scopeLabel: '타워크레인',
      targetHeadcount: 10,
    });

    const active = getActiveSafetyNotices();
    expect(active[0].id).toBe(emergency.id);
    expect(active[0].pinned).toBe(true);

    acknowledgeSafetyNotice(emergency.id, {
      workerName: '김안전',
      teamName: '철근 1팀',
      tradeName: '철근',
      languageCode: 'ko',
      channel: 'qr_mobile',
    });
    // Duplicate same worker + team overwrites cleanly instead of inflating count
    const afterDup = acknowledgeSafetyNotice(emergency.id, {
      workerName: '김안전',
      teamName: '철근 1팀',
      tradeName: '철근',
      languageCode: 'ko',
      channel: 'qr_mobile',
    });
    expect(afterDup).not.toBeNull();
    const stats = getNoticeReadStats(afterDup!);
    expect(stats.ackCount).toBe(1);
    expect(stats.readRatePercent).toBe(10);
    expect(stats.unreadCount).toBe(9);
  });

  it('round-trips UTF-8 Korean notices into URL-safe QR share links and Kakao broadcast text', () => {
    const notice = createSafetyNotice({
      title: '비계 상부 작업 시 안전대 2중 체결',
      body: '하부 출입통제선 설치 후 작업 개시하십시오.',
      priority: 'priority',
      scope: 'all',
      siteName: 'A1 현장',
      targetHeadcount: 20,
    });

    const url = encodeSafetyNoticeShareUrl(notice, 'https://new-psi-eta.vercel.app');
    const parsedUrl = new URL(url);
    const param = parsedUrl.searchParams.get('safetyNotice') || '';
    const decoded = decodeSafetyNoticeShareParam(param);

    expect(decoded).not.toBeNull();
    expect(decoded?.title).toBe(notice.title);
    expect(decoded?.body).toBe(notice.body);
    expect(decoded?.siteName).toBe('A1 현장');

    const broadcast = buildNoticeBroadcastText(notice, url);
    expect(broadcast).toContain(notice.title);
    expect(broadcast).toContain('확인 링크:');

    expect(shouldBypassAdminGuardForSafetyNotice(`?safetyNotice=${param}`)).toBe(true);
    expect(shouldBypassAdminGuardForSafetyNotice('')).toBe(false);
  });

  it('embeds safety notice dissemination & acknowledgment CSV logs into SAPA compliance ZIP', async () => {
    const notice = createSafetyNotice({
      title: '고소작업 추락 방지 특별 공지',
      body: '안전대 체결 확인',
      priority: 'emergency',
      scope: 'all',
      targetHeadcount: 15,
    });
    const acked = acknowledgeSafetyNotice(notice.id, {
      workerName: '박근로',
      teamName: '형틀 2팀',
      tradeName: '형틀',
      languageCode: 'vi',
      channel: 'qr_mobile',
    })!;

    const bundle = await buildNexusComplianceBundle({
      asOfDate: '2026-12-07',
      pipelineCases: [],
      equipmentReports: [],
      trainingCampaigns: [],
      visitPlans: [],
      investigations: [],
      safetyNotices: [acked],
    });

    const fileNames = bundle.manifest.files.map(f => f.name);
    expect(fileNames).toContain('07_현장안전공지_전파_및_열람확인대장.csv');
    expect(fileNames).toContain('08_현장안전공지_근로자_개별확인로그.csv');
  });
});

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { nexusFeatureFlags } from '../../config/nexusFeatureFlags';
import { normalizeQuickFind, quickFindScore } from '../../config/psiQuickFind';
import type { FieldFlowEntry } from '../../config/psiFieldFlow';
import type { Page, WorkerRecord } from '../../types';

interface Task {
  key: string;
  page: Page;
  entry?: FieldFlowEntry;
  label: string;
  detail: string;
  aliases: string;
  pinned?: boolean;
}

const tasks: readonly Task[] = [
  { key: 'capture', page: 'ocr-analysis', entry: 'ocr-capture', label: '기록지 촬영 준비', detail: '새 기록의 카메라·파일 선택 화면을 엽니다.', aliases: '기록지 촬영|촬영 준비|새 기록|기록지 찍기|스캔' },
  { key:'months',page:'ocr-analysis',entry:'paper-stats',label:'기록지 월별 통계 분석',detail:'월 선택과 회차별 제출·미제출, 보충 작성을 확인합니다.',aliases:'통계|월별|통계 분석|분석|회차|보충|미제출|월 비교' },
  { key:'trade',page:'ocr-analysis',entry:'paper-trade',label:'알폼 공종 비교',detail:'알폼 공종을 선택하여 월별 작성 현황을 봅니다.',aliases:'알폼|AL폼' },
  { key:'paper',page:'ocr-analysis',entry:'paper-check',label:'기록지 원본 대조',detail:'원본과 판독문을 확인합니다.',aliases:'원문|원본|원본 확인' },
  { key:'requests',page:'ocr-analysis',entry:'paper-requests',label:'근로자 개선 건의 검토',detail:'접수한 의견과 회사 답변을 확인합니다.',aliases:'건의|개선 건의|건의사항|의견 청취' },
  { key: 'risk', page: 'ocr-analysis', label: '위험성평가 기록', detail: '기록지를 촬영하거나 이전 원문을 확인합니다.', aliases: 'OCR|위험평가|위평|수기|기록지|판독|위험성평가', pinned: true },
  { key:'offline',page:'safety-compliance-hub',entry:'inspection-photo',label:'오프라인 기기 점검',detail:'이 기기에 보관한 점검과 이어 쓸 기록을 확인합니다.',aliases:'오프라인|기기 보관함|기기 점검' },
  { key: 'photo', page: 'safety-compliance-hub', entry: 'inspection-photo', label: '현장 사진점검', detail: '오프라인 점검 또는 현장 사진을 선택하고 점검 내용을 기록합니다.', aliases: '사진점검|사진 촬영|카메라|건설기계|현장점검', pinned: true },
  { key: 'ledger', page: 'safety-compliance-hub', entry: 'inspection-ledger', label: '조치·개선대장', detail: '지적사항과 조치 기한, 재점검 기록을 확인합니다.', aliases: '개선대장|조치대장|지적조치|시정조치|재점검|SLA|등록', pinned: true },
  { key: 'qr', page: 'education-return', entry: 'education-qr', label: 'QR 전파교육', detail: '다국어 교육의 QR 전파 화면을 엽니다.', aliases: 'QR|TBM|교육 전파|교육 QR|다국어|작업자 교육', pinned: true },
  { key: 'signature', page: 'education-return', entry: 'education-feedback', label: '교육 서명 확인', detail: '교육 서명과 실천 환류를 확인합니다.', aliases: '서명|서명현황|환류|교육 이수|교육 결과', pinned: true },
  { key: 'workers', page: 'worker-management', label: '근로자 명부', detail: '근로자 목록과 개별 기록을 확인합니다.', aliases: '근로자|작업자|명단|이력|사원증|근로자 등록', pinned: true },
  { key: 'globe', page: 'safety-nexus', label: '위험관리 홈 · 3D 현황', detail: '위험관리 홈의 3D 관제와 오늘 확인할 일을 엽니다.', aliases: '구체|입체|3D|넥서스|위험관리 홈' },
  { key: 'board', page: 'dashboard', label: '현장 운영 현황판', detail: '위험 신호와 오늘 확인할 일을 봅니다.', aliases: '대시보드|홈|관제|안전지능' },
  { key: 'governance', page: 'sapa-defense-center', label: '안전보건 이행체계', detail: '안전보건 이행 점검과 증빙을 확인합니다.', aliases: '중대재해|SAPA|안전보건|법정|이행체계' },
  { key: 'cases', page: 'accident-bigdata', label: '동종재해·증빙 리포트', detail: '재해 사례, 계도 자료와 증빙을 찾습니다.', aliases: '사고|재해|사례|증빙|ZIP' },
  { key: 'settings', page: 'settings', label: '환경·권한 설정', detail: '테마, 승인 정책, ERP를 설정합니다.', aliases: '설정|백업|ERP|권한|08 · 환경 · ERP · 권한' },
  { key: 'a4', page: 'a4-education-material', label: '한 장 교육자료 만들기', detail: '현장에 전파할 A4 자료를 만듭니다.', aliases: 'A4|교육자료|포스터|한장|출력' },
  { key: 'issues', page: 'site-issue-management', label: '현장 위험 이슈 관리', detail: '현장 위험 이슈와 조치 상태를 확인합니다.', aliases: '이슈|지적사항|위험요인' },
  { key: 'report', page: 'reports', label: '종합 보고서', detail: '현장 안전 브리핑과 종합 보고서를 확인합니다.', aliases: '보고서|리포트|브리핑|PDF' },
  { key: 'guidance', page: 'monthly-guidance-report', label: '월간 계도 리포트', detail: '월별 취약 공종과 계도 내용을 확인합니다.', aliases: '월간|계도|보고서|추적' },
];

type Result = { id: string; label: string; detail: string; score: number; select: () => void };

interface PsiGlobalQuickJumpProps {
  open: boolean;
  onClose: () => void;
  currentPage: Page;
  workerRecords?: readonly WorkerRecord[];
  canOpenPage: (page: Page) => boolean;
  onNavigateToPage: (page: Page, entry?: FieldFlowEntry) => boolean | void;
  onOpenWorkerRecord?: (record: WorkerRecord) => void;
  onOpenInspector: () => void;
  onOpenNoticeDrawer?: (tab?: 'list' | 'compose' | 'kiosk') => void;
  onToggleSunlight: () => void;
  onToggleMotion: () => void;
  onToggleTheme: () => void;
}

export const PsiGlobalQuickJump: React.FC<PsiGlobalQuickJumpProps> = ({
  open, onClose, currentPage, workerRecords = [], canOpenPage, onNavigateToPage,
  onOpenWorkerRecord, onOpenInspector, onOpenNoticeDrawer, onToggleSunlight, onToggleMotion, onToggleTheme,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [notice, setNotice] = useState('');
  const [openLocal, setOpenLocal] = useState(false);
  useEffect(() => {
    if (!openLocal) return;
    if (open || currentPage !== 'safety-compliance-hub') {
      setOpenLocal(false);
      return;
    }
    // The inspector loads lazily. Do not remount an active draft to reveal its local section.
    const reveal = () => {
      const section = document.querySelector<HTMLDetailsElement>('[data-psi-hub="unified-inspection"] #si-local-inspection');
      if (!section) return;
      section.open = true;
      section.querySelector('summary')?.focus({preventScroll:true});
      section.scrollIntoView({block:'center'});
      setOpenLocal(false);
    };
    const observer = new MutationObserver(reveal);
    observer.observe(document.body, {childList:true, subtree:true});
    const frame = requestAnimationFrame(reveal);
    const timeout = window.setTimeout(() => setOpenLocal(false), 12000);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.clearTimeout(timeout); };
  }, [openLocal, currentPage, open]);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setActiveIndex(-1);
    setNotice('');
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const frame = requestAnimationFrame(() => {
      const target = matchMedia('(pointer: coarse)').matches ? dialog.querySelector('button') : inputRef.current;
      target?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      dialog.close();
      previous?.focus({ preventScroll: true });
    };
  }, [open]);

  const needle = normalizeQuickFind(query);
  const items = useMemo(() => {
    if (!open) return [];
    const pages: Result[] = tasks
      .filter(t => canOpenPage(t.page) && (t.page !== 'safety-nexus' || nexusFeatureFlags.uiEnabled))
      .filter(t => needle || t.pinned)
      .map(t => ({
        id: t.key, label: t.label + (currentPage === t.page && !t.entry ? ' (현재 화면)' : ''),
        detail: t.detail, score: quickFindScore(query, t.label, t.aliases, t.detail),
        select: () => {
          if (onNavigateToPage(t.page, t.entry) === false) {
            setNotice('이동하지 않았어요. 보던 화면은 그대로입니다.');
            return;
          }
          setOpenLocal(t.key === 'offline');
          onClose();
        },
      }));
    if (!needle) return pages;
    const actions = [
      { id: 'notice-list', label: '현장 안전 공지함 열기', detail: '활성 안전 공지, 열람률, 카톡·밴드 전파 문구를 확인합니다.', aliases: '공지|안전공지|열람률|알림', action: () => onOpenNoticeDrawer?.('list'), available: Boolean(onOpenNoticeDrawer) },
      { id: 'notice-compose', label: '긴급 안전 공지 작성·송출', detail: '작업중지·긴급 안전 공지를 즉시 작성해 전광판으로 송출합니다.', aliases: '신고|긴급공지|공지작성|전파|작업중지', action: () => onOpenNoticeDrawer?.('compose'), available: Boolean(onOpenNoticeDrawer) },
      { id: 'notice-kiosk', label: 'TBM 공지 전광판 · 다국어 QR', detail: '12개국어 현장 공지 전광판과 근로자 확인 QR을 엽니다.', aliases: '전광판|TBM공지|공지QR', action: () => onOpenNoticeDrawer?.('kiosk'), available: Boolean(onOpenNoticeDrawer) },
      { id: 'inbox', label: '현장 점검·결재함 열기', detail: '확인할 항목을 모아 봅니다. 자동 승인하지 않습니다.', aliases: '결재|보완|점검함', action: onOpenInspector, available: canOpenPage('safety-compliance-hub') },
      { id: 'sunlight', label: '야외 고대비 전환', detail: '햇빛 아래서 화면을 보기 쉽게 전환합니다.', aliases: '야외|햇빛|고대비', action: onToggleSunlight, available: true },
      { id: 'motion', label: '화면 움직임 전환', detail: '움직이는 효과를 켜거나 일시정지합니다.', aliases: '모션|애니메이션|정지', action: onToggleMotion, available: true },
      { id: 'theme', label: '밝은 화면·어두운 화면 전환', detail: '라이트, 다크, 시스템 테마를 순서대로 바꿉니다.', aliases: '밝기|라이트|다크|테마', action: onToggleTheme, available: true },
    ].filter(a => a.available).map(a => ({
      ...a, score: quickFindScore(query, a.label, a.aliases, a.detail),
      select: () => { onClose(); a.action(); },
    }));
    const records: Result[] = onOpenWorkerRecord && canOpenPage('worker-management') && needle.length >= 2
      ? workerRecords.flatMap(record => {
          const label = `${record.name || '미확인 근로자'} · ${record.jobField || '공종 미분류'}`;
          const score = quickFindScore(query, label, `${record.nationality || ''}|${record.teamLeader || ''}`, '');
          return score < 0 ? [] : [{
            id: 'record-' + record.id, label, detail: '근로자 상세 기록', score,
            select: () => { onClose(); onOpenWorkerRecord(record); },
          }];
        }).sort((a,b) => b.score - a.score).slice(0,8)
      : [];
    return [...pages, ...actions, ...records].filter(x => x.score >= 0).sort((a,b) => b.score - a.score);
  }, [open, currentPage, query, needle, workerRecords, canOpenPage, onNavigateToPage, onClose, onOpenWorkerRecord, onOpenInspector, onToggleSunlight, onToggleMotion, onToggleTheme]);

  if (!open) return null;

  const moveSelection = (index: number) => {
    setActiveIndex(index);
    document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  const keyboard = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Tab') {
      const targets = [...(dialogRef.current?.querySelectorAll<HTMLElement>('input,button') ?? [])];
      const index = targets.indexOf(document.activeElement as HTMLElement);
      if (index === -1 || (event.shiftKey ? index === 0 : index === targets.length - 1)) {
        event.preventDefault();
        (event.shiftKey ? targets.at(-1) : targets[0])?.focus();
      }
    } else if (event.target === inputRef.current && items.length) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        moveSelection(activeIndex < 0 ? (direction === 1 ? 0 : items.length - 1) : (activeIndex + direction + items.length) % items.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        (items[activeIndex] ?? items[0]).select();
      }
    }
  };

  return (
    <dialog ref={dialogRef} className="psi-quickjump-dialog" aria-label="빠른 찾기" aria-describedby={titleId}
      onCancel={e => { e.preventDefault(); onClose(); }} onKeyDown={keyboard}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose();
      }}>
        <div className="psi-quickjump-title">
          <div><span>PSI 능선</span><h2 id={titleId}>어떤 일을 하시나요?</h2></div>
          <button type="button" onClick={onClose}>닫기</button>
        </div>
        <div className="psi-quickjump-search">
          <input ref={inputRef} type="search" value={query}
            onChange={e => { setQuery(e.target.value); setActiveIndex(-1); setNotice(''); }}
            placeholder="예: 사진점검, 조치대장, 서명"
            aria-label="빠른 찾기 검색어 입력" aria-controls={listId} autoComplete="off" />
          {query && <button type="button" aria-label="검색어 지우기" onClick={() => { setQuery(''); setActiveIndex(-1); setNotice(''); inputRef.current?.focus(); }}>지우기</button>}
        </div>
        <p className="psi-qj-feedback" aria-live="polite">{notice || (needle ? `검색 결과 ${items.length}개` : '자주 쓰는 현장 업무')}</p>
        <ul id={listId} className="psi-quickjump-list" role="listbox" aria-label="검색 결과">
          {!items.length ? <li className="psi-quickjump-empty">{needle ? '찾는 업무가 없어요. ‘사진’, ‘QR’, ‘서명’처럼 짧게 입력해 보세요.' : '이 보기에서 바로 열 수 있는 업무가 없습니다.'}</li> : items.map((item, idx) => (
            <li role="presentation" key={item.id}>
              <button id={`${listId}-${idx}`} type="button" role="option" aria-selected={activeIndex === idx}
                className={activeIndex === idx ? 'is-selected' : ''} onClick={item.select}>
                <span className="psi-qj-main"><strong>{item.label}</strong><small>{item.detail}</small></span>
                <span className="psi-qj-go" aria-hidden="true">›</span>
              </button>
            </li>
          ))}
        </ul>
    </dialog>
  );
};

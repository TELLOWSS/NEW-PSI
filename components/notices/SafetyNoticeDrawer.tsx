import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  PSI_SAFETY_NOTICES_UPDATED_EVENT,
  SAFETY_NOTICE_LANGUAGES,
  SAFETY_NOTICE_PRIORITY_META,
  SAFETY_NOTICE_SCOPE_LABELS,
  SAFETY_NOTICE_TEMPLATES,
  acknowledgeSafetyNotice,
  archiveSafetyNotice,
  buildNoticeBroadcastText,
  createSafetyNotice,
  deleteSafetyNotice,
  encodeSafetyNoticeShareUrl,
  getNoticeReadStats,
  getSafetyNoticeLanguageOption,
  readSafetyNotices,
  togglePinSafetyNotice,
  type SafetyNotice,
  type SafetyNoticePriority,
  type SafetyNoticeScope,
} from '../../utils/safetyNoticeStore';
import { emitPsiToast } from '../../utils/psiToast';
import { AnimatedNumber } from '../shared/AnimatedNumber';

export type SafetyNoticeDrawerTab = 'list' | 'compose' | 'kiosk';

interface SafetyNoticeDrawerProps {
  open: boolean;
  initialTab?: SafetyNoticeDrawerTab;
  initialNoticeId?: string;
  onClose: () => void;
  defaultSiteName?: string;
}

export const SafetyNoticeDrawer: React.FC<SafetyNoticeDrawerProps> = ({
  open,
  initialTab = 'list',
  initialNoticeId,
  onClose,
  defaultSiteName = '전 현장',
}) => {
  const [tab, setTab] = useState<SafetyNoticeDrawerTab>(initialTab);
  const [notices, setNotices] = useState<SafetyNotice[]>(() => readSafetyNotices());
  const [priorityFilter, setPriorityFilter] = useState<SafetyNoticePriority | 'all'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedNoticeId, setSelectedNoticeId] = useState<string>(initialNoticeId || '');
  const [kioskLanguage, setKioskLanguage] = useState<string>('ko');
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Compose state
  const [draftPriority, setDraftPriority] = useState<SafetyNoticePriority>('priority');
  const [draftScope, setDraftScope] = useState<SafetyNoticeScope>('all');
  const [draftScopeLabel, setDraftScopeLabel] = useState('전 현장 근로자');
  const [draftSiteName, setDraftSiteName] = useState(defaultSiteName);
  const [draftHeadcount, setDraftHeadcount] = useState('40');
  const [draftExpiresAt, setDraftExpiresAt] = useState(() =>
    new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
  );
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');

  useEffect(() => {
    const sync = () => setNotices(readSafetyNotices());
    window.addEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
      return;
    }
    setTab(initialTab);
    if (initialNoticeId) setSelectedNoticeId(initialNoticeId);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, initialTab, initialNoticeId, onClose]);

  const filteredNotices = useMemo(() => {
    return notices.filter(item => {
      if (!showArchived && item.archived) return false;
      if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [notices, showArchived, priorityFilter]);

  const activeKioskNotice = useMemo(() => {
    return (
      notices.find(n => n.id === selectedNoticeId && !n.archived) ||
      notices.find(n => !n.archived) ||
      notices[0] ||
      null
    );
  }, [notices, selectedNoticeId]);

  const totalStats = useMemo(() => {
    const active = notices.filter(n => !n.archived);
    const totalAcks = active.reduce((sum, n) => sum + n.acks.length, 0);
    const totalTarget = active.reduce((sum, n) => sum + Math.max(1, n.targetHeadcount), 0);
    const rate = totalTarget > 0 ? Math.min(100, Math.round((totalAcks / totalTarget) * 100)) : 0;
    return { activeCount: active.length, totalAcks, rate };
  }, [notices]);

  const shareUrl = useMemo(() => {
    if (!activeKioskNotice) return '';
    return encodeSafetyNoticeShareUrl(activeKioskNotice);
  }, [activeKioskNotice]);

  if (!open) return null;

  const handleCopyBroadcast = async (notice: SafetyNotice) => {
    const url = encodeSafetyNoticeShareUrl(notice);
    const text = buildNoticeBroadcastText(notice, url);
    try {
      await navigator.clipboard.writeText(text);
      emitPsiToast({
        title: '카톡·밴드 전파 문구를 복사했습니다',
        detail: `확인 링크 포함 (${notice.title.slice(0, 22)}…)`,
        tone: 'success',
      });
    } catch {
      emitPsiToast({
        title: '브라우저 클립보드 접근을 허용해 주세요',
        tone: 'warning',
      });
    }
  };

  const handleQuickAdminAck = (notice: SafetyNotice) => {
    acknowledgeSafetyNotice(notice.id, {
      workerName: '현장 관리자 확인',
      teamName: '안전관리팀',
      tradeName: '관리',
      languageCode: 'ko',
      channel: 'admin_panel',
    });
    emitPsiToast({
      title: '관리자 확인 이력을 기록했습니다',
      detail: notice.title,
      tone: 'success',
    });
  };

  const handleCreateNotice = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draftTitle.trim() || !draftBody.trim()) {
      emitPsiToast({
        title: '공지 제목과 전달 내용을 모두 입력해 주세요',
        tone: 'warning',
      });
      return;
    }

    const created = createSafetyNotice({
      title: draftTitle,
      body: draftBody,
      priority: draftPriority,
      scope: draftScope,
      scopeLabel: draftScopeLabel,
      siteName: draftSiteName,
      expiresAt: draftExpiresAt,
      pinned: draftPinned,
      targetHeadcount: Number(draftHeadcount) || 40,
    });

    setSelectedNoticeId(created.id);
    setDraftTitle('');
    setDraftBody('');
    setTab('list');
    emitPsiToast({
      title: '현장 안전 공지를 즉시 등록·송출했습니다',
      detail: `${SAFETY_NOTICE_PRIORITY_META[created.priority].emoji} ${created.title}`,
      tone: created.priority === 'emergency' ? 'danger' : 'success',
    });
  };

  const handleApplyTemplate = (templateId: string) => {
    const found = SAFETY_NOTICE_TEMPLATES.find(t => t.id === templateId);
    if (!found) return;
    setDraftPriority(found.priority);
    setDraftScope(found.scope);
    setDraftScopeLabel(found.scopeLabel);
    setDraftTitle(found.title);
    setDraftBody(found.body);
    setDraftHeadcount(String(found.targetHeadcount));
    setDraftPinned(found.priority === 'emergency');
  };

  const handleSpeakKioskNotice = () => {
    if (!activeKioskNotice || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      emitPsiToast({
        title: '이 브라우저는 음성 안내를 지원하지 않습니다',
        tone: 'warning',
      });
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    const langOpt = getSafetyNoticeLanguageOption(kioskLanguage);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      `${langOpt.urgentBadge}. ${activeKioskNotice.title}. ${activeKioskNotice.body}`,
    );
    utterance.lang = langOpt.speechLang;
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div
      className="psi-universal-drawer-backdrop fixed inset-0 z-[80] flex justify-end bg-slate-950/45 backdrop-blur-sm no-print"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="현장 안전 공지센터"
        className="psi-universal-drawer flex h-full w-full max-w-[540px] flex-col border-l border-slate-200/80 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div>
            <p className="text-[11px] font-black tracking-wide text-indigo-600 dark:text-indigo-300">
              PSI FIELD NOTICE · 다국어 QR 전파 · 열람 증빙
            </p>
            <h2 className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">
              현장 안전 공지센터
            </h2>
            <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              활성 공지 <AnimatedNumber value={totalStats.activeCount} suffix="건" /> · 누적 확인{' '}
              <AnimatedNumber value={totalStats.totalAcks} suffix="명" /> (평균 열람률{' '}
              <AnimatedNumber value={totalStats.rate} suffix="%" />)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            닫기
          </button>
        </header>

        <nav className="grid grid-cols-3 gap-1.5 border-b border-slate-200/70 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-950/50">
          {[
            { id: 'list' as const, label: '활성 공지·열람률' },
            { id: 'compose' as const, label: '+ 새 공지 발송' },
            { id: 'kiosk' as const, label: 'TBM 전광판·QR' },
          ].map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-9 rounded-xl px-2 text-xs font-black transition-all ${
                tab === item.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'list' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', '전체'],
                      ['emergency', '🔴 긴급'],
                      ['priority', '🟠 중요'],
                      ['info', '🔵 일반'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPriorityFilter(key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                        priorityFilter === key
                          ? 'bg-slate-900 text-white dark:bg-indigo-500'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={e => setShowArchived(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  보관함 포함
                </label>
              </div>

              {filteredNotices.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-800/40">
                  <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
                    표시할 안전 공지가 없습니다.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('compose')}
                    className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
                  >
                    + 첫 현장 안전 공지 발송하기
                  </button>
                </div>
              ) : (
                filteredNotices.map(notice => {
                  const meta = SAFETY_NOTICE_PRIORITY_META[notice.priority];
                  const stats = getNoticeReadStats(notice);
                  return (
                    <article
                      key={notice.id}
                      className={`psi-specular-card rounded-2xl border p-4 shadow-sm ${
                        notice.priority === 'emergency'
                          ? 'border-rose-200 bg-rose-50/60 dark:border-rose-500/35 dark:bg-rose-950/25'
                          : 'border-slate-200/90 bg-white dark:border-slate-700/80 dark:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-black text-white dark:bg-slate-700">
                            {meta.emoji} {meta.label}
                          </span>
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                            {notice.scopeLabel}
                          </span>
                          {notice.pinned && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                              📌 상단 고정
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePinSafetyNotice(notice.id)}
                          className="text-[11px] font-bold text-slate-500 hover:text-indigo-600"
                        >
                          {notice.pinned ? '고정 해제' : '상단 고정'}
                        </button>
                      </div>

                      <h3 className="mt-2 text-sm font-black leading-snug text-slate-900 dark:text-white">
                        {notice.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {notice.body}
                      </p>

                      <div className="mt-3 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-900/70">
                        <div className="flex items-center justify-between text-[11px] font-extrabold">
                          <span className="text-slate-600 dark:text-slate-300">
                            근로자 열람·확인 현황 ({stats.ackCount}/{stats.targetHeadcount}명)
                          </span>
                          <span className="text-indigo-600 dark:text-indigo-300">
                            {stats.readRatePercent}% (미확인 {stats.unreadCount}명)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              stats.readRatePercent >= 80
                                ? 'bg-emerald-500'
                                : stats.readRatePercent >= 40
                                  ? 'bg-indigo-500'
                                  : 'bg-amber-500'
                            }`}
                            style={{ width: `${stats.readRatePercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedNoticeId(notice.id);
                            setTab('kiosk');
                          }}
                          className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-black text-white hover:bg-indigo-700"
                        >
                          📱 QR·전광판
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyBroadcast(notice)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          📋 카톡·밴드 복사
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAdminAck(notice)}
                          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                        >
                          ✓ 확인 체크
                        </button>
                        <button
                          type="button"
                          onClick={() => archiveSafetyNotice(notice.id)}
                          className="rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {notice.archived ? '복구' : '보관'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSafetyNotice(notice.id)}
                          className="rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          삭제
                        </button>
                      </div>

                      {notice.acks.length > 0 && (
                        <details className="psi-smooth-details mt-2.5 rounded-xl border border-slate-200/80 px-3 py-2 text-[11px] dark:border-slate-700">
                          <summary className="cursor-pointer font-extrabold text-slate-700 dark:text-slate-300">
                            확인자 서명·열람 이력 ({notice.acks.length}명)
                          </summary>
                          <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                            {notice.acks.slice(0, 12).map(ack => (
                              <li key={ack.id} className="flex items-center justify-between gap-2">
                                <span>
                                  <strong>{ack.workerName}</strong> · {ack.teamName} ({ack.languageCode.toUpperCase()})
                                </span>
                                <span className="tabular-nums text-[10px] text-slate-400">
                                  {ack.acknowledgedAt.slice(0, 16).replace('T', ' ')}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === 'compose' && (
            <form onSubmit={handleCreateNotice} className="space-y-3.5">
              <div>
                <p className="mb-1.5 text-[11px] font-black text-slate-500 dark:text-slate-400">
                  빠른 현장 공지 문구 채우기
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SAFETY_NOTICE_TEMPLATES.map(tpl => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl.id)}
                      className="rounded-full border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                    >
                      + {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['emergency', 'priority', 'info'] as const).map(level => {
                  const meta = SAFETY_NOTICE_PRIORITY_META[level];
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDraftPriority(level)}
                      className={`rounded-xl border px-2 py-2 text-xs font-black transition-all ${
                        draftPriority === level
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {meta.emoji} {meta.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  전파 대상 구분
                  <select
                    value={draftScope}
                    onChange={e => {
                      const nextScope = e.target.value as SafetyNoticeScope;
                      setDraftScope(nextScope);
                      setDraftScopeLabel(SAFETY_NOTICE_SCOPE_LABELS[nextScope]);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="all">전 현장 근로자</option>
                    <option value="trade">공종별 지정</option>
                    <option value="team">팀·반별 지정</option>
                    <option value="admin">현장 관리자 전용</option>
                  </select>
                </label>

                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  대상 공종 · 팀명
                  <input
                    type="text"
                    value={draftScopeLabel}
                    onChange={e => setDraftScopeLabel(e.target.value)}
                    placeholder="예: 철근·형틀 1팀"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  현장명
                  <input
                    type="text"
                    value={draftSiteName}
                    onChange={e => setDraftSiteName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  확인 목표 인원(명)
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={draftHeadcount}
                    onChange={e => setDraftHeadcount(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  게시 마감일
                  <input
                    type="date"
                    value={draftExpiresAt}
                    onChange={e => setDraftExpiresAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>

              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                공지 제목 (필수)
                <input
                  type="text"
                  value={draftTitle}
                  onChange={e => setDraftTitle(e.target.value)}
                  placeholder="핵심 안전 지시사항을 1줄로 입력하세요"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                />
              </label>

              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                현장 전달 본문 (필수)
                <textarea
                  rows={4}
                  value={draftBody}
                  onChange={e => setDraftBody(e.target.value)}
                  placeholder="작업 전 준수사항, 작업중지 조건, 대피/연락 절차를 구체적으로 입력하세요."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold leading-relaxed dark:border-slate-700 dark:bg-slate-800"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={draftPinned}
                  onChange={e => setDraftPinned(e.target.checked)}
                  className="rounded border-slate-300"
                />
                상단 공지 전광판에 최우선 고정
              </label>

              <button
                type="submit"
                className="w-full rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-black text-white shadow-lg transition-colors hover:bg-indigo-700"
              >
                현장 안전 공지 즉시 발송 · 전광판 송출
              </button>
            </form>
          )}

          {tab === 'kiosk' && (
            <div className="space-y-4">
              {!activeKioskNotice ? (
                <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                  전광판에 표시할 활성 공지가 없습니다. 새 공지를 먼저 등록해 주세요.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label="전광판 공지 선택"
                      value={activeKioskNotice.id}
                      onChange={e => setSelectedNoticeId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold dark:border-slate-700 dark:bg-slate-800"
                    >
                      {notices
                        .filter(n => !n.archived)
                        .map(n => (
                          <option key={n.id} value={n.id}>
                            {SAFETY_NOTICE_PRIORITY_META[n.priority].emoji} {n.title}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleSpeakKioskNotice}
                      className={`rounded-xl px-3 py-2 text-xs font-black transition-colors ${
                        isSpeaking
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-indigo-600'
                      }`}
                    >
                      {isSpeaking ? '⏹ 음성 정지' : '🔊 TBM 음성 안내'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {SAFETY_NOTICE_LANGUAGES.map(lang => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => setKioskLanguage(lang.code)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                          kioskLanguage === lang.code
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {lang.nativeLabel}
                      </button>
                    ))}
                  </div>

                  <div className="rounded-3xl border border-slate-800 bg-slate-950 p-5 text-white shadow-xl">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black text-slate-950">
                        {activeKioskNotice.priority === 'emergency'
                          ? getSafetyNoticeLanguageOption(kioskLanguage).urgentBadge
                          : activeKioskNotice.priority === 'priority'
                            ? getSafetyNoticeLanguageOption(kioskLanguage).priorityBadge
                            : getSafetyNoticeLanguageOption(kioskLanguage).infoBadge}
                      </span>
                      <span className="text-[11px] font-bold text-slate-300">
                        {activeKioskNotice.siteName} · {activeKioskNotice.scopeLabel}
                      </span>
                    </div>

                    <h3 className="mt-3 text-lg font-black leading-snug text-white">
                      {activeKioskNotice.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-200">
                      {activeKioskNotice.body}
                    </p>

                    <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl bg-white p-4 text-slate-900 sm:flex-row">
                      <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2">
                        <QRCodeCanvas value={shareUrl} size={136} />
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <p className="text-xs font-black text-indigo-700">
                          {getSafetyNoticeLanguageOption(kioskLanguage).screenTitle}
                        </p>
                        <p className="mt-1 text-[11px] font-semibold leading-5 text-slate-600">
                          근로자가 스마트폰 카메라로 QR을 스캔하면 로그인 없이 12개국어 안전 공지 확인 및 원탭 확인 서명이 즉시 기록됩니다.
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(shareUrl);
                                emitPsiToast({
                                  title: '근로자 확인 QR 링크를 복사했습니다',
                                  tone: 'success',
                                });
                              } catch {
                                emitPsiToast({ title: '복사에 실패했습니다', tone: 'warning' });
                              }
                            }}
                            className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-slate-800"
                          >
                            확인 링크 복사
                          </button>
                          <a
                            href={shareUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-black text-slate-800 hover:bg-slate-100"
                          >
                            모바일 화면 미리보기 ↗
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

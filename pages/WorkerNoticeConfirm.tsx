import React, { useMemo, useState } from 'react';
import {
  SAFETY_NOTICE_LANGUAGES,
  SAFETY_NOTICE_PRIORITY_META,
  acknowledgeSafetyNotice,
  decodeSafetyNoticeShareParam,
  getSafetyNoticeLanguageOption,
  type SafetyNotice,
} from '../utils/safetyNoticeStore';

interface WorkerNoticeConfirmProps {
  rawNoticeParam: string;
}

export const WorkerNoticeConfirm: React.FC<WorkerNoticeConfirmProps> = ({ rawNoticeParam }) => {
  const notice: SafetyNotice | null = useMemo(
    () => decodeSafetyNoticeShareParam(rawNoticeParam),
    [rawNoticeParam],
  );

  const [languageCode, setLanguageCode] = useState<string>('ko');
  const [workerName, setWorkerName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [receiptCode, setReceiptCode] = useState<string>('');
  const [acknowledgedAt, setAcknowledgedAt] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');

  const lang = getSafetyNoticeLanguageOption(languageCode);

  const handleToggleSpeech = () => {
    if (!notice || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(`${notice.title}. ${notice.body}`);
    utterance.lang = lang.speechLang;
    utterance.rate = 0.94;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleConfirm = (event: React.FormEvent) => {
    event.preventDefault();
    if (!notice) return;
    const trimmed = workerName.trim();
    if (!trimmed) {
      setErrorMsg(`${lang.nameLabel}`);
      return;
    }
    setErrorMsg('');

    const updated = acknowledgeSafetyNotice(notice.id, {
      workerName: trimmed,
      teamName: teamName.trim() || '현장 근로자',
      tradeName: teamName.trim() || '공통',
      languageCode,
      channel: 'qr_mobile',
      snapshotNotice: notice,
    });

    const timestamp = new Date().toISOString();
    const codeSuffix = (updated?.acks[0]?.id || Date.now().toString(36)).slice(-4).toUpperCase();
    setReceiptCode(`ACK-${codeSuffix}`);
    setAcknowledgedAt(timestamp);
  };

  if (!notice) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
          <h1 className="text-lg font-black text-slate-900">안전 공지 정보를 읽을 수 없습니다</h1>
          <p className="mt-2 text-xs font-semibold text-slate-600">
            현장 안전관리자에게 최신 QR 코드를 다시 요청해 주세요.
          </p>
        </div>
      </div>
    );
  }

  const priorityMeta = SAFETY_NOTICE_PRIORITY_META[notice.priority];
  const isEmergency = notice.priority === 'emergency';

  return (
    <div className="min-h-screen bg-slate-100 px-3 py-4 text-slate-900 sm:px-6 sm:py-8">
      <main className="mx-auto w-full max-w-lg space-y-4">
        <header className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black tracking-wide text-indigo-700">
              PSI FIELD SAFETY NOTICE
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700">
              12개국어 지원
            </span>
          </div>
          <h1 className="mt-1 text-xl font-black text-slate-900">{lang.screenTitle}</h1>

          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="언어 선택">
            {SAFETY_NOTICE_LANGUAGES.map(item => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLanguageCode(item.code)}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-extrabold transition-colors ${
                  languageCode === item.code
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {item.nativeLabel}
              </button>
            ))}
          </div>
        </header>

        <section
          className={`rounded-3xl border p-5 shadow-md ${
            isEmergency
              ? 'border-rose-300 bg-gradient-to-br from-rose-600 to-red-700 text-white'
              : 'border-amber-200 bg-white text-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-black ${
                isEmergency ? 'bg-white text-rose-700' : 'bg-amber-100 text-amber-900'
              }`}
            >
              {priorityMeta.emoji}{' '}
              {notice.priority === 'emergency'
                ? lang.urgentBadge
                : notice.priority === 'priority'
                  ? lang.priorityBadge
                  : lang.infoBadge}
            </span>
            <span className={`text-xs font-bold ${isEmergency ? 'text-rose-100' : 'text-slate-500'}`}>
              {lang.siteLabel}: {notice.siteName} · {lang.targetLabel}: {notice.scopeLabel}
            </span>
          </div>

          <h2 className="mt-3 text-lg font-black leading-snug">{notice.title}</h2>
          <p className={`mt-2 text-sm font-medium leading-relaxed ${isEmergency ? 'text-rose-50' : 'text-slate-700'}`}>
            {notice.body}
          </p>

          <button
            type="button"
            onClick={handleToggleSpeech}
            className={`mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-black transition-colors ${
              isEmergency
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <span aria-hidden="true">{isSpeaking ? '⏹' : '🔊'}</span>
            <span>{isSpeaking ? lang.stopSpeakLabel : lang.speakLabel}</span>
          </button>
        </section>

        {receiptCode ? (
          <section
            role="status"
            className="rounded-3xl border border-emerald-300 bg-emerald-50 p-6 text-center shadow-sm"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-2xl font-black text-white">
              ✓
            </div>
            <h2 className="mt-3 text-xl font-black text-emerald-950">{lang.confirmedHeading}</h2>
            <p className="mt-1.5 text-sm font-bold text-emerald-900">{lang.confirmedDetail}</p>
            <div className="mt-4 rounded-2xl bg-white p-3 text-xs font-extrabold text-slate-700">
              <p>
                {workerName} ({teamName || '현장 근로자'}) · {lang.nativeLabel}
              </p>
              <p className="mt-1 tabular-nums text-indigo-700">
                {lang.receiptCodeLabel}: {receiptCode} · {acknowledgedAt.slice(0, 16).replace('T', ' ')}
              </p>
            </div>
          </section>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <label className="block text-xs font-black text-slate-700">
              {lang.nameLabel}
              <input
                type="text"
                value={workerName}
                onChange={e => setWorkerName(e.target.value)}
                placeholder={lang.namePlaceholder}
                className="mt-1.5 min-h-12 w-full rounded-2xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>

            <label className="block text-xs font-black text-slate-700">
              {lang.teamLabel}
              <input
                type="text"
                value={teamName}
                onChange={e => setTeamName(e.target.value)}
                placeholder={lang.teamPlaceholder}
                className="mt-1.5 min-h-12 w-full rounded-2xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>

            {errorMsg && (
              <p role="alert" className="text-xs font-extrabold text-rose-600">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="min-h-14 w-full rounded-2xl bg-indigo-600 px-4 text-base font-black text-white shadow-lg transition-colors hover:bg-indigo-700"
            >
              ✓ {lang.confirmButton}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};

export default WorkerNoticeConfirm;

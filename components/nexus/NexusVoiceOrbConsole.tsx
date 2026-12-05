import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    NEXUS_VOICE_QUICK_CHIPS,
    buildNexusExternalAiBriefingPrompt,
    buildNexusVoiceBriefingSpeech,
    parseNexusVoiceCommand,
    type NexusVoiceIntent,
    type NexusVoiceSnapshot,
} from '../../utils/nexusVoiceCommander';

type SpeechRecognitionCtor = new () => {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    onresult: ((ev: {
        resultIndex?: number;
        results: ArrayLike<{ isFinal?: boolean } & ArrayLike<{ transcript: string }>>;
    }) => void) | null;
    onerror: ((ev: { error?: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
    abort?: () => void;
};

interface NexusVoiceOrbConsoleProps {
    snapshot: NexusVoiceSnapshot;
    onExecuteIntent: (intent: NexusVoiceIntent) => { handledMessage?: string } | void;
    onVoiceStateChange?: (state: 'idle' | 'listening' | 'speaking') => void;
}

const copyTextSafely = async (text: string): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // Fall through to execCommand fallback
        }
    }
    if (typeof document !== 'undefined') {
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', 'true');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(area);
            return ok;
        } catch {
            return false;
        }
    }
    return false;
};

export const NexusVoiceOrbConsole: React.FC<NexusVoiceOrbConsoleProps> = ({
    snapshot,
    onExecuteIntent,
    onVoiceStateChange,
}) => {
    const [listening, setListening] = useState(false);
    const [speaking, setSpeaking] = useState(false);
    const [continuousListen, setContinuousListen] = useState(false);
    const [ttsEnabled, setTtsEnabled] = useState(true);
    const [interimText, setInterimText] = useState('');
    const [commandInput, setCommandInput] = useState('');
    const [statusMessage, setStatusMessage] = useState(
        'API 비용 0원 · 마이크 버튼을 누르거나 아래 명령어·칩으로 구체를 제어하세요.',
    );
    const [lastPromptPreview, setLastPromptPreview] = useState<{
        targetLabel: string;
        targetUrl: string;
        promptText: string;
    } | null>(null);

    const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
    const continuousRef = useRef(continuousListen);
    continuousRef.current = continuousListen;

    useEffect(() => {
        onVoiceStateChange?.(listening ? 'listening' : speaking ? 'speaking' : 'idle');
    }, [listening, speaking, onVoiceStateChange]);

    const stopSpeaking = useCallback(() => {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignore synthesis cancel errors
            }
        }
        setSpeaking(false);
    }, []);

    const speakMessage = useCallback(
        (text: string, force = false) => {
            if (!force && !ttsEnabled) return;
            if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
            const trimmed = text.trim();
            if (!trimmed) return;
            try {
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(trimmed);
                utterance.lang = 'ko-KR';
                utterance.rate = 1.02;
                utterance.onstart = () => setSpeaking(true);
                utterance.onend = () => setSpeaking(false);
                utterance.onerror = () => setSpeaking(false);
                setSpeaking(true);
                window.speechSynthesis.speak(utterance);
            } catch {
                setSpeaking(false);
            }
        },
        [ttsEnabled],
    );

    const stopListening = useCallback(() => {
        try {
            recognitionRef.current?.stop();
        } catch {
            // Ignore stop errors
        }
        recognitionRef.current = null;
        setListening(false);
        setInterimText('');
    }, []);

    useEffect(() => {
        return () => {
            try {
                recognitionRef.current?.abort?.();
            } catch {
                // Ignore abort errors
            }
            recognitionRef.current = null;
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                try {
                    window.speechSynthesis.cancel();
                } catch {
                    // Ignore cleanup errors
                }
            }
        };
    }, []);

    const handleCopyExternalPrompt = useCallback(
        async (target: 'gemini' | 'chatgpt', spokenQuestion?: string) => {
            const built = buildNexusExternalAiBriefingPrompt(snapshot, target, spokenQuestion);
            setLastPromptPreview(built);
            const copied = await copyTextSafely(built.promptText);
            const notice = copied
                ? `[API 비용 0원] ${built.targetLabel}용 비식별 안전 브리핑 지시문을 클립보드에 복사했습니다. 아래 '열기'로 이동해 바로 붙여넣으세요.`
                : `${built.targetLabel}용 비식별 지시문을 아래 미리보기에 준비했습니다. 전체 선택 후 복사해 붙여넣으세요.`;
            setStatusMessage(notice);
            return notice;
        },
        [snapshot],
    );

    const runTextCommand = useCallback(
        (raw: string) => {
            const cleaned = raw.trim();
            if (!cleaned) return;
            const intent = parseNexusVoiceCommand(cleaned, snapshot.managedSites);

            if (intent.kind === 'stop_speaking') {
                stopSpeaking();
                setStatusMessage('음성 브리핑 재생을 중지했습니다.');
                return;
            }

            if (intent.kind === 'read_briefing') {
                const briefingText = buildNexusVoiceBriefingSpeech(snapshot);
                setStatusMessage(`브리핑 안내: ${briefingText}`);
                speakMessage(briefingText, true);
                return;
            }

            if (intent.kind === 'copy_ai_prompt') {
                void handleCopyExternalPrompt(intent.target, cleaned);
                if (ttsEnabled) {
                    speakMessage(
                        `${intent.target === 'gemini' ? '제미나이' : '챗지피티'} 유료 웹용 비식별 브리핑 지시문을 복사했습니다.`,
                    );
                }
                return;
            }

            if (intent.kind === 'unknown') {
                const msg = `"${cleaned}" 명령을 구체 기본 제어에서 찾지 못했습니다. '10대 골조 보기', '타워크레인', '오늘 브리핑 읽어줘'처럼 말하거나 아래 Gemini·ChatGPT 지시문 복사로 질의하세요.`;
                setStatusMessage(msg);
                return;
            }

            const result = onExecuteIntent(intent);
            const reply = result?.handledMessage || `"${cleaned}" 명령을 구체에 반영했습니다.`;
            setStatusMessage(reply);
            if (ttsEnabled) speakMessage(reply);
        },
        [handleCopyExternalPrompt, onExecuteIntent, snapshot, speakMessage, stopSpeaking, ttsEnabled],
    );

    const runTextCommandRef = useRef(runTextCommand);
    runTextCommandRef.current = runTextCommand;

    const startListening = useCallback(() => {
        if (typeof window === 'undefined') return;
        const win = window as unknown as {
            SpeechRecognition?: SpeechRecognitionCtor;
            webkitSpeechRecognition?: SpeechRecognitionCtor;
        };
        const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
        if (!SpeechRec) {
            setStatusMessage(
                '이 브라우저는 직접 음성 인식(SpeechRecognition)을 지원하지 않습니다. 아래 빠른 명령 칩 또는 텍스트 입력창을 사용해 주세요.',
            );
            return;
        }

        stopSpeaking();
        try {
            const recognition = new SpeechRec();
            recognition.lang = 'ko-KR';
            recognition.continuous = continuousRef.current;
            recognition.interimResults = true;
            recognition.maxAlternatives = 1;

            recognition.onresult = (event) => {
                let latestInterim = '';
                const finalizedParts: string[] = [];
                const startIdx = event.resultIndex ?? 0;
                for (let i = startIdx; i < event.results.length; i += 1) {
                    const res = event.results[i];
                    const transcript = String(res?.[0]?.transcript || '').trim();
                    if (!transcript) continue;
                    if (res.isFinal) finalizedParts.push(transcript);
                    else latestInterim = transcript;
                }
                setInterimText(latestInterim);
                if (finalizedParts.length > 0) {
                    const combined = finalizedParts.join(' ').trim();
                    setCommandInput(combined);
                    setInterimText('');
                    runTextCommandRef.current(combined);
                }
            };

            recognition.onerror = (event) => {
                const err = event?.error || '';
                if (err === 'not-allowed' || err === 'service-not-allowed') {
                    setStatusMessage('마이크 권한이 거부되었거나 정책으로 차단되었습니다. 브라우저 마이크 허용 상태를 확인해 주세요.');
                } else if (err === 'no-speech') {
                    setStatusMessage('음성이 감지되지 않았습니다. 마이크를 다시 눌러 말씀해 주세요.');
                } else if (err !== 'aborted') {
                    setStatusMessage('음성 인식 중 일시 오류가 발생했습니다. 다시 시도하거나 아래 텍스트 명령을 이용해 주세요.');
                }
                setListening(false);
                setInterimText('');
            };

            recognition.onend = () => {
                setListening(false);
                setInterimText('');
                recognitionRef.current = null;
            };

            recognitionRef.current = recognition;
            setListening(true);
            setStatusMessage('듣고 있습니다… 예: "10대 골조 보기", "타워크레인", "오늘 브리핑 읽어줘"');
            recognition.start();
        } catch {
            setListening(false);
            setStatusMessage('음성 인식을 시작하지 못했습니다. HTTPS 연결과 마이크 권한을 확인해 주세요.');
        }
    }, [stopSpeaking]);

    const promptPreviewData = useMemo(
        () =>
            lastPromptPreview ??
            buildNexusExternalAiBriefingPrompt(snapshot, 'gemini', commandInput.trim() || undefined),
        [commandInput, lastPromptPreview, snapshot],
    );

    return (
        <section
            data-nexus-voice-console="true"
            className="nexus-voice-console no-print"
            aria-label="원형 구체 음성 지휘 및 0원 유료 AI 연동 콘솔"
        >
            <div className="nexus-voice-head">
                <div className="nexus-voice-controls-main">
                    <button
                        type="button"
                        data-nexus-voice-mic="true"
                        aria-pressed={listening}
                        className={`nexus-voice-mic-btn ${listening ? 'is-listening' : ''}`}
                        onClick={() => (listening ? stopListening() : startListening())}
                    >
                        <span className="nexus-voice-mic-dot" aria-hidden="true" />
                        <span>{listening ? '음성 듣기 중지' : '🎙️ 음성 구체 지휘'}</span>
                    </button>

                    <div className={`nexus-voice-wave ${listening ? 'is-listening' : speaking ? 'is-speaking' : ''}`} aria-hidden="true">
                        <span /><span /><span /><span /><span />
                    </div>

                    <button
                        type="button"
                        aria-pressed={continuousListen}
                        className={`nexus-voice-mini-btn ${continuousListen ? 'is-active' : ''}`}
                        onClick={() => setContinuousListen(v => !v)}
                        title="여러 명령을 이어서 인식합니다"
                    >
                        연속 듣기
                    </button>

                    <button
                        type="button"
                        aria-pressed={ttsEnabled}
                        className={`nexus-voice-mini-btn ${ttsEnabled ? 'is-active' : ''}`}
                        onClick={() => setTtsEnabled(v => !v)}
                    >
                        {ttsEnabled ? '🔊 음성 응답 ON' : '🔇 응답 음소거'}
                    </button>

                    {speaking && (
                        <button
                            type="button"
                            className="nexus-voice-mini-btn is-stop"
                            onClick={stopSpeaking}
                        >
                            읽기 중지
                        </button>
                    )}
                </div>

                <span className="nexus-voice-cost-badge">API 비용 0원 · 브라우저 로컬 제어</span>
            </div>

            <p className="nexus-voice-status" role="status" aria-live="polite">
                {interimText ? `인식 중: "${interimText}"` : statusMessage}
            </p>

            <form
                className="nexus-voice-input-row"
                onSubmit={(event) => {
                    event.preventDefault();
                    runTextCommand(commandInput);
                }}
            >
                <input
                    type="text"
                    value={commandInput}
                    onChange={(event) => setCommandInput(event.target.value)}
                    data-nexus-voice-input="true"
                    aria-label="음성 또는 텍스트 구체 명령 입력"
                    placeholder='음성 인식 문장 또는 직접 입력 (예: "타워크레인 보여줘", "작업중지 현황")'
                />
                <button type="submit" data-nexus-voice-submit="true" className="nexus-voice-exec-btn">
                    명령 실행
                </button>
            </form>

            <div className="nexus-voice-chips" role="group" aria-label="빠른 음성 명령 예시">
                {NEXUS_VOICE_QUICK_CHIPS.map((chip) => (
                    <button
                        key={chip.command}
                        type="button"
                        data-nexus-voice-chip={chip.command}
                        className="nexus-voice-chip"
                        onClick={() => {
                            setCommandInput(chip.command);
                            runTextCommand(chip.command);
                        }}
                    >
                        {chip.label}
                    </button>
                ))}
            </div>

            <div className="nexus-voice-ai-bridge">
                <div className="nexus-voice-ai-buttons">
                    <span className="nexus-voice-ai-label">보유 유료 구독 AI 연동 (API 키 불필요):</span>
                    <button
                        type="button"
                        data-nexus-copy-prompt="gemini"
                        className="nexus-voice-ai-btn is-gemini"
                        onClick={() => void handleCopyExternalPrompt('gemini', commandInput)}
                    >
                        ✨ Gemini 지시문 복사
                    </button>
                    <a
                        href="https://gemini.google.com/app"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nexus-voice-ai-link"
                    >
                        Gemini 열기 ↗
                    </a>
                    <button
                        type="button"
                        data-nexus-copy-prompt="chatgpt"
                        className="nexus-voice-ai-btn is-gpt"
                        onClick={() => void handleCopyExternalPrompt('chatgpt', commandInput)}
                    >
                        💬 ChatGPT 지시문 복사
                    </button>
                    <a
                        href="https://chatgpt.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nexus-voice-ai-link"
                    >
                        ChatGPT 열기 ↗
                    </a>
                </div>

                <details className="nexus-voice-prompt-details">
                    <summary>생성된 비식별 브리핑 지시문 미리보기 (개인 성명·연락처 제외)</summary>
                    <pre className="nexus-voice-prompt-preview">{promptPreviewData.promptText}</pre>
                </details>
            </div>
        </section>
    );
};

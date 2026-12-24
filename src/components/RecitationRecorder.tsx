import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Loader2, Mic, RotateCcw, ShieldCheck, Square, X } from 'lucide-react';
import {
  useRecitationRecorder,
  type RecordedAudio,
  type RecorderErrorKind,
} from '../hooks/useRecitationRecorder';
import { toArabicDigits } from '../logic/manuscriptMap';
import {
  NO_SPEECH_MESSAGE_AR,
  RECITATION_SCOPE_NOTE_AR,
  WRONG_PASSAGE_MESSAGE_AR,
  type RecitationAssessment,
  type RecitationMode,
} from '../logic/recitationScoring';
import {
  assessRecitationAudio,
  fetchRecitationStatus,
  type RecitationAvailability,
  RecitationApiError,
  type RecitationTargetType,
} from '../utils/recitationApi';
import { playSoundEffect } from '../utils/sound';
import { isNativeApp } from '../platform';
import { stopVoicePlayback } from '../utils/voicePlayer';

export type RecitationFlowStatus = 'idle' | 'recording' | 'analysing';

interface RecitationRecorderProps {
  targetType: RecitationTargetType;
  targetId: string;
  mode: RecitationMode;
  soundEnabled: boolean;
  /** Lets the player mute ambience, stop TTS and pause keyboard shortcuts. */
  onStatusChange?: (status: RecitationFlowStatus) => void;
  /** Called only with a graded assessment; the player then reveals text + feedback. */
  onAssessed: (assessment: RecitationAssessment) => void;
  /** Fallback to the classic reveal + self-rating flow. */
  onFallbackReveal: () => void;
  /** True while the recorder shows its own message (no speech, wrong passage, offline, error). */
  onNoticeChange?: (hasNotice: boolean) => void;
}

const MIC_INTRO_STORAGE_KEY = 'hadithduo_mic_intro_seen_v1';

function readIntroSeen(): boolean {
  try {
    return window.localStorage.getItem(MIC_INTRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markIntroSeen() {
  try {
    window.localStorage.setItem(MIC_INTRO_STORAGE_KEY, '1');
  } catch {
    // Private mode / blocked storage: the intro will simply show again next time.
  }
}

const RECORDER_ERROR_MESSAGES: Record<RecorderErrorKind, string> = {
  denied: 'لم يُسمح بالوصول إلى الميكروفون. يمكنك إظهار النص والتقييم الذاتي كالمعتاد.',
  unsupported: 'متصفحك لا يدعم التسجيل الصوتي. يمكنك إظهار النص والتقييم الذاتي كالمعتاد.',
  no_device: 'لم نعثر على ميكروفون متصل بجهازك.',
  failed: 'تعذر التسجيل هذه المرة، حاول مجدداً أو أظهر النص.',
  interrupted: 'التسجيل توقف. يمكنك إعادة التسجيل أو إظهار النص والتقييم الذاتي.',
};

export const RECITATION_OFFLINE_MESSAGE = 'التسميع الصوتي يحتاج اتصالًا بالإنترنت';

function formatCountdown(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return toArabicDigits(`${min}:${String(sec).padStart(2, '0')}`);
}

/** Server availability; null while loading. Re-checked when the device comes back online. */
function useRecitationAvailability(): RecitationAvailability | null {
  const [available, setAvailable] = useState<RecitationAvailability | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () =>
      void fetchRecitationStatus().then((value) => {
        if (alive) setAvailable(value);
      });
    const goOffline = () => alive && setAvailable('offline');
    check();
    window.addEventListener('online', check);
    window.addEventListener('offline', goOffline);
    return () => {
      alive = false;
      window.removeEventListener('online', check);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  return available;
}

export const RecitationRecorder: React.FC<RecitationRecorderProps> = ({
  targetType,
  targetId,
  mode,
  soundEnabled,
  onStatusChange,
  onAssessed,
  onFallbackReveal,
  onNoticeChange,
}) => {
  const available = useRecitationAvailability();
  const [showIntro, setShowIntro] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const handleRecorded = useCallback(
    async (audio: RecordedAudio) => {
      setAnalysing(true);
      onStatusChangeRef.current?.('analysing');
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const result = await assessRecitationAudio({
          ...audio,
          targetType,
          targetId,
          mode,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (result.status === 'graded') {
          playSoundEffect('complete', soundEnabled);
          onAssessed(result);
        } else {
          playSoundEffect('wrong', soundEnabled);
          setMessage(result.status === 'no_speech' ? NO_SPEECH_MESSAGE_AR : WRONG_PASSAGE_MESSAGE_AR);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setMessage(
          err instanceof RecitationApiError
            ? `${err.message} يمكنك إظهار النص والتقييم الذاتي كالمعتاد.`
            : 'تعذر تحليل التسميع حالياً. يمكنك إظهار النص والتقييم الذاتي كالمعتاد.'
        );
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setAnalysing(false);
        onStatusChangeRef.current?.('idle');
      }
    },
    [mode, onAssessed, soundEnabled, targetId, targetType]
  );

  const recorder = useRecitationRecorder({ onRecorded: (audio) => void handleRecorded(audio) });
  const isRecording = recorder.state === 'recording' || recorder.state === 'finishing';

  useEffect(() => {
    if (recorder.state === 'recording') onStatusChangeRef.current?.('recording');
    if (recorder.state === 'error') onStatusChangeRef.current?.('idle');
  }, [recorder.state]);

  // Abort an in-flight analysis and notify the player when unmounting.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      onStatusChangeRef.current?.('idle');
    };
  }, []);

  const hasNotice =
    (available === 'offline' && recorder.isSupported) ||
    (available === 'available' && recorder.isSupported && !analysing && !isRecording &&
      Boolean((recorder.state === 'error' && recorder.errorKind) || message));
  const onNoticeChangeRef = useRef(onNoticeChange);
  onNoticeChangeRef.current = onNoticeChange;
  useEffect(() => {
    onNoticeChangeRef.current?.(hasNotice);
  }, [hasNotice]);
  useEffect(() => () => onNoticeChangeRef.current?.(false), []);

  const beginRecording = () => {
    stopVoicePlayback();
    setMessage(null);
    playSoundEffect('tap', soundEnabled);
    void recorder.start();
  };

  const handleStartClick = () => {
    if (!readIntroSeen()) {
      setShowIntro(true);
      return;
    }
    beginRecording();
  };

  const handleCancel = () => {
    if (analysing) {
      abortRef.current?.abort();
      setAnalysing(false);
    }
    recorder.cancel();
    onStatusChangeRef.current?.('idle');
  };

  if (available === 'offline' && recorder.isSupported) {
    return (
      <p
        data-testid="recitation-offline"
        className="rounded-xl border border-[#989ec2]/25 bg-[#121528]/80 px-4 py-3 text-sm text-[#cfd3ea] text-center"
      >
        {RECITATION_OFFLINE_MESSAGE}
      </p>
    );
  }
  if (available !== 'available' || !recorder.isSupported) return null;

  const errorText = recorder.state === 'error' && recorder.errorKind
    ? RECORDER_ERROR_MESSAGES[recorder.errorKind]
    : message;

  return (
    <section
      data-testid="recitation-recorder"
      data-recorder-state={analysing ? 'analysing' : recorder.state}
      aria-label="التسميع الصوتي"
      className="rounded-xl border border-[#f2b857]/25 bg-[#121528]/88 p-4 space-y-3"
    >
      {showIntro ? (
        <div data-testid="recitation-mic-intro" className="space-y-3 text-right">
          <div className="flex items-center gap-2 text-sm font-bold text-[#ffe496]">
            <ShieldCheck className="w-4 h-4 text-[#f2b857] shrink-0" />
            <span>قبل أن نطلب إذن الميكروفون</span>
          </div>
          <ul className="text-xs sm:text-sm text-[#cfd3ea] leading-relaxed list-disc pr-5 space-y-1">
            <li>
              {isNativeApp() ? 'سيطلب التطبيق' : 'سيطلب المتصفح'} إذن استخدام الميكروفون لتسجيل تلاوتك لهذا المقطع.
            </li>
            <li>يُرسَل التسجيل للتحليل ثم يُحذف فوراً، ولا نحفظه على أي خادم.</li>
            <li>{RECITATION_SCOPE_NOTE_AR}.</li>
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="recitation-intro-continue"
              onClick={() => {
                markIntroSeen();
                setShowIntro(false);
                beginRecording();
              }}
              className="tactile-gold rounded-xl px-4 py-2.5 text-sm font-bold cursor-pointer"
            >
              متابعة
            </button>
            <button
              type="button"
              onClick={() => setShowIntro(false)}
              className="rounded-xl border border-[#989ec2]/30 bg-[#1e223d] px-4 py-2.5 text-sm text-[#e4e7f5] cursor-pointer"
            >
              ليس الآن
            </button>
          </div>
        </div>
      ) : analysing ? (
        <div
          data-testid="recitation-analysing"
          role="status"
          className="flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#ffe496]">
            <Loader2 className="w-4 h-4 animate-spin text-[#f2b857]" />
            <span>جارٍ تحليل تلاوتك…</span>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="text-xs text-[#b4bad6] hover:text-[#faeccb] underline cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      ) : isRecording || recorder.state === 'requesting' ? (
        <div data-testid="recitation-recording" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#f6d6cf]">
              <span className="relative flex w-2.5 h-2.5">
                <span className="absolute inline-flex w-full h-full rounded-full bg-[#e46a5f] opacity-70 animate-ping" />
                <span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-[#e46a5f]" />
              </span>
              <span>{recorder.state === 'requesting' ? 'بانتظار إذن الميكروفون…' : 'جارٍ التسجيل… سمّع المقطع'}</span>
            </div>
            <span
              data-testid="recitation-countdown"
              aria-label="الوقت المتبقي"
              className="text-xs font-semibold text-[#b4bad6] tabular-nums"
            >
              {formatCountdown(recorder.remainingMs)}
            </span>
          </div>

          {/* Input level meter */}
          <div aria-hidden="true" className="flex items-end gap-1 h-6" dir="ltr">
            {Array.from({ length: 12 }, (_, i) => {
              const threshold = (i + 1) / 12;
              const lit = recorder.level >= threshold * 0.9;
              return (
                <span
                  key={i}
                  className={`flex-1 rounded-sm transition-colors duration-75 ${
                    lit ? 'bg-[#f2b857]' : 'bg-[#2a2f52]'
                  }`}
                  style={{ height: `${30 + i * 6}%` }}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-[1fr_auto_auto] gap-2">
            <button
              type="button"
              data-testid="recitation-stop-btn"
              disabled={recorder.state !== 'recording'}
              onClick={() => void recorder.stop()}
              className="tactile-gold rounded-xl px-4 py-3 text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>انتهيت · حلّل تلاوتي</span>
            </button>
            <button
              type="button"
              data-testid="recitation-rerecord-btn"
              aria-label="أعد التسجيل من البداية"
              disabled={recorder.state !== 'recording'}
              onClick={() => {
                recorder.cancel();
                void recorder.start();
              }}
              className="rounded-xl border border-[#989ec2]/30 bg-[#1e223d] px-3 text-[#e4e7f5] cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="recitation-cancel-btn"
              aria-label="إلغاء التسجيل"
              onClick={handleCancel}
              className="rounded-xl border border-[#989ec2]/30 bg-[#1e223d] px-3 text-[#e4e7f5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {errorText && (
            <div
              data-testid="recitation-message"
              role="alert"
              className="rounded-lg border border-[#c96a63]/45 bg-[#2d1a22]/90 px-3 py-2 text-xs sm:text-sm text-[#f6d6cf] space-y-2"
            >
              <p>{errorText}</p>
              <button
                type="button"
                onClick={() => {
                  setMessage(null);
                  recorder.reset();
                  onFallbackReveal();
                }}
                className="inline-flex items-center gap-1.5 font-bold text-[#ffe496] underline cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>أظهر النص</span>
              </button>
            </div>
          )}
          <button
            type="button"
            data-testid="recitation-start-btn"
            onClick={handleStartClick}
            className="w-full rounded-xl border border-[#f2b857]/45 bg-[#1b203a] hover:border-[#ffe496] hover:bg-[#222849] px-4 py-3 text-sm font-bold text-[#ffe496] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>{errorText ? 'حاول التسميع مرة أخرى' : 'سمّع بصوتك'}</span>
          </button>
          <p className="text-[11px] text-center text-[#989ec2]">{RECITATION_SCOPE_NOTE_AR}</p>
        </div>
      )}
    </section>
  );
};

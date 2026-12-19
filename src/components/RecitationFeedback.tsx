import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Mic, Square, Volume2 } from 'lucide-react';
import { toArabicDigits } from '../logic/manuscriptMap';
import {
  RECITATION_GRADE_LABELS_AR,
  RECITATION_SCOPE_NOTE_AR,
  type RecitationAssessment,
  type RecitationGrade,
  type RecitationInsertedWord,
  type RecitationWeakPoint,
  type RecitationWordResult,
  type RecitationWordStatus,
  type WeakPointKind,
} from '../logic/recitationScoring';
import type { VoiceId, VoiceSource } from '../logic/speechPrompt';
import { playArabicVoice, stopVoicePlayback, type VoicePlaybackState } from '../utils/voicePlayer';

interface RecitationFeedbackProps {
  assessment: RecitationAssessment;
  /** Applies the learner's tashkeel preference. */
  formatText: (raw: string) => string;
  soundEnabled: boolean;
  voiceName: VoiceId;
  voiceSource: VoiceSource;
  onRetry: () => void;
  onVoiceActivityChange?: (active: boolean) => void;
}

const GRADE_STYLES: Record<RecitationGrade, string> = {
  excellent: 'border-[#ffe496] bg-gradient-to-b from-[#f5c768] to-[#cf7b1c] text-[#151018]',
  very_good: 'border-emerald-300/70 bg-[#173129] text-emerald-100',
  good: 'border-[#9fb3ff]/60 bg-[#1d2547] text-[#dfe5ff]',
  mediocre: 'border-[#e0a35a]/70 bg-[#33240f] text-[#ffd9a3]',
  bad: 'border-[#c96a63]/70 bg-[#2d1a22] text-[#f6d6cf]',
};

/** Colour + a second, non-colour cue for every status (underline style, box, marker). */
const WORD_STYLES: Record<RecitationWordStatus, { className: string; marker?: string; label: string }> = {
  correct: { className: 'text-[#faeccb]', label: 'صحيحة' },
  minor: {
    className: 'text-[#ffd98a] underline decoration-dotted decoration-2 underline-offset-[10px]',
    label: 'قريبة (حرف أو همزة)',
  },
  self_corrected: {
    className: 'text-[#ffe9b8] underline decoration-dashed decoration-1 underline-offset-[10px]',
    marker: '↺',
    label: 'صحّحتها بنفسك',
  },
  order: {
    className: 'text-[#b9c6ff] underline decoration-double decoration-1 underline-offset-[10px]',
    marker: '⇄',
    label: 'ترتيب مختلف',
  },
  substituted: {
    className: 'text-[#ff9f94] underline decoration-wavy decoration-2 underline-offset-[10px]',
    marker: '✎',
    label: 'كلمة مختلفة',
  },
  missing: {
    className: 'text-[#e59d95]/80 outline-dashed outline-1 outline-offset-4 outline-[#e59d95]/70 rounded-sm',
    marker: '∅',
    label: 'ناقصة',
  },
  optional_skipped: { className: 'text-[#989ec2]', label: 'اختيارية' },
};

const KIND_LABELS: Record<WeakPointKind, string> = {
  minor: 'كلمة قريبة',
  self_corrected: 'تصحيح ذاتي',
  order: 'تقديم وتأخير',
  substituted: 'كلمة مختلفة',
  missing: 'نقص',
  inserted: 'زيادة',
};

export const RecitationFeedback: React.FC<RecitationFeedbackProps> = ({
  assessment,
  formatText,
  soundEnabled,
  voiceName,
  voiceSource,
  onRetry,
  onVoiceActivityChange,
}) => {
  const [openWordIndex, setOpenWordIndex] = useState<number | null>(null);
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });

  useEffect(() => {
    return () => {
      stopVoicePlayback();
      onVoiceActivityChange?.(false);
    };
  }, [onVoiceActivityChange]);

  const insertedByIndex = useMemo(() => {
    const map = new Map<number, RecitationInsertedWord[]>();
    for (const extra of assessment.inserted) {
      if (extra.optional) continue;
      map.set(extra.afterIndex, [...(map.get(extra.afterIndex) ?? []), extra]);
    }
    return map;
  }, [assessment.inserted]);

  const playSegment = useCallback(
    (key: string, text: string) => {
      if (!soundEnabled) return;
      if (voiceState.activeKey === key && voiceState.status === 'playing') {
        stopVoicePlayback();
        setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
        onVoiceActivityChange?.(false);
        return;
      }
      void playArabicVoice({
        text,
        keyId: key,
        styleMode: 'hadith',
        voiceName,
        voiceSource,
        onStateChange: (next) => {
          setVoiceState(next);
          onVoiceActivityChange?.(next.status === 'playing' || next.status === 'loading');
        },
        onEnded: () => {
          setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
          onVoiceActivityChange?.(false);
        },
      });
    },
    [soundEnabled, voiceName, voiceSource, voiceState, onVoiceActivityChange]
  );

  const grade = assessment.grade;
  const scoredWords = assessment.words.filter((w) => !w.optional);
  const correctCount = scoredWords.filter((w) => w.status === 'correct').length;
  const presentStatuses = new Set(assessment.words.map((w) => w.status));
  const hasInserted = insertedByIndex.size > 0;
  const passageText = assessment.words.map((w) => w.reference).join(' ');

  const renderInsertedMarkers = (afterIndex: number) =>
    (insertedByIndex.get(afterIndex) ?? []).map((extra, k) => (
      <React.Fragment key={`ins-${afterIndex}-${k}`}>
        {' '}
        <span
          data-testid="recitation-inserted-marker"
          title={`زيادة: ${extra.heard}`}
          className="inline-flex items-center align-middle text-[11px] font-sans font-bold leading-none px-1.5 py-1 rounded-md border border-[#e59d95]/60 bg-[#2d1a22] text-[#f6d6cf]"
        >
          + {extra.heard}
        </span>
      </React.Fragment>
    ));

  const renderWord = (w: RecitationWordResult) => {
    const style = WORD_STYLES[w.status];
    const text = formatText(w.reference);
    const isOpen = openWordIndex === w.index;
    const canExplain = Boolean(w.heard) && w.status !== 'correct';
    const content = (
      <>
        {text}
        {style.marker && (
          <sup aria-hidden="true" className="text-[10px] font-sans mr-0.5 opacity-90">
            {style.marker}
          </sup>
        )}
      </>
    );
    const common = `${style.className} ${w.optional ? 'opacity-70' : ''}`;
    if (!canExplain) {
      return (
        <span
          data-testid="recitation-word"
          data-status={w.status}
          className={common}
          aria-label={w.status === 'correct' ? undefined : `${text}: ${style.label}`}
        >
          {content}
        </span>
      );
    }
    return (
      <span className="relative inline-block">
        <button
          type="button"
          data-testid="recitation-word"
          data-status={w.status}
          aria-expanded={isOpen}
          aria-label={`${text}: ${style.label}، سُمِع: ${w.heard}`}
          title={`سُمِع: ${w.heard}`}
          onClick={() => setOpenWordIndex(isOpen ? null : w.index)}
          onMouseEnter={() => setOpenWordIndex(w.index)}
          onMouseLeave={() => setOpenWordIndex((curr) => (curr === w.index ? null : curr))}
          className={`${common} cursor-help bg-transparent p-0 [font:inherit]`}
        >
          {content}
        </button>
        {isOpen && (
          <span
            role="tooltip"
            className="absolute z-30 bottom-full right-1/2 translate-x-1/2 mb-1 whitespace-nowrap rounded-lg border border-[#f2b857]/40 bg-[#0f1222] px-2.5 py-1 text-xs font-sans text-[#ffe496] shadow-lg"
          >
            سُمِع: {w.heard}
          </span>
        )}
      </span>
    );
  };

  return (
    <div data-testid="recitation-feedback" className="space-y-4">
      {/* Grade + score */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {grade && (
            <span
              data-testid="recitation-grade"
              data-grade={grade}
              className={`px-3.5 py-1.5 rounded-xl border text-sm font-bold ${GRADE_STYLES[grade]}`}
            >
              {RECITATION_GRADE_LABELS_AR[grade]}
            </span>
          )}
          <span data-testid="recitation-score" className="text-lg font-bold text-[#ffe496] tabular-nums">
            {toArabicDigits(assessment.score)}٪
          </span>
        </div>
        <span className="text-xs text-[#b4bad6] tabular-nums">
          {toArabicDigits(correctCount)} / {toArabicDigits(scoredWords.length)} كلمة صحيحة
        </span>
      </div>

      {/* Canonical passage with every word styled by status */}
      <div className="rounded-xl border border-[#ffe496]/35 bg-[#161b34]/95 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#ffe496]">النص النبوي مع ملاحظات تلاوتك</span>
          <button
            type="button"
            disabled={!soundEnabled}
            onClick={() => playSegment('recitation-full', passageText)}
            className="px-3 py-1 rounded-full text-xs border border-[#f2b857]/25 bg-[#1e2340] text-[#faeccb] hover:border-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {voiceState.activeKey === 'recitation-full' && voiceState.status === 'playing' ? (
              <Square className="w-3 h-3 fill-current text-[#ffe496]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
            )}
            <span>استمع للمقطع</span>
          </button>
        </div>
        <p
          data-testid="recitation-annotated-text"
          className="font-hadith text-xl sm:text-2xl leading-[2.6] text-right"
        >
          {renderInsertedMarkers(-1)}
          {assessment.words.map((w, i) => (
            <React.Fragment key={w.index}>
              {i > 0 ? ' ' : ''}
              {renderWord(w)}
              {renderInsertedMarkers(w.index)}
            </React.Fragment>
          ))}
        </p>

        {/* Legend (only statuses that appear) */}
        {(presentStatuses.size > 1 || hasInserted) && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2 border-t border-[#f2b857]/12 text-[11px] text-[#b4bad6]">
            {(Object.keys(WORD_STYLES) as RecitationWordStatus[])
              .filter((s) => s !== 'correct' && presentStatuses.has(s))
              .map((s) => (
                <li key={s} className="inline-flex items-center gap-1.5">
                  <span className={`font-hadith text-sm ${WORD_STYLES[s].className}`}>
                    كلمة{WORD_STYLES[s].marker ? <sup className="text-[9px] font-sans">{WORD_STYLES[s].marker}</sup> : null}
                  </span>
                  <span>{WORD_STYLES[s].label}</span>
                </li>
              ))}
            {hasInserted && (
              <li className="inline-flex items-center gap-1.5">
                <span className="px-1 rounded border border-[#e59d95]/60 text-[#f6d6cf] font-bold">+</span>
                <span>كلمة زائدة</span>
              </li>
            )}
          </ul>
        )}
      </div>

      {/* Weak points */}
      {assessment.weakPoints.length > 0 && (
        <div data-testid="recitation-weak-points" className="space-y-2">
          <div className="text-xs font-semibold text-[#f2b857]">مواضع تحتاج إلى تثبيت</div>
          {assessment.weakPoints.map((wp: RecitationWeakPoint, i) => {
            const key = `wp-${wp.startIndex}-${wp.endIndex}`;
            const isPlaying = voiceState.activeKey === key && voiceState.status === 'playing';
            const isLoading = voiceState.activeKey === key && voiceState.status === 'loading';
            return (
              <div
                key={key}
                data-testid="recitation-weak-point"
                className="rounded-xl border border-[#c96a63]/35 bg-[#1d1828]/90 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#e59d95]">
                    {toArabicDigits(i + 1)} · {wp.kinds.map((k) => KIND_LABELS[k]).join('، ')}
                  </span>
                  <button
                    type="button"
                    disabled={!soundEnabled}
                    onClick={() => playSegment(key, wp.referenceText)}
                    className="px-2.5 py-1 rounded-full text-[11px] border border-[#f2b857]/30 bg-[#1e2340] text-[#faeccb] hover:border-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : isPlaying ? (
                      <Square className="w-3 h-3 fill-current text-[#ffe496]" />
                    ) : (
                      <Volume2 className="w-3 h-3 text-[#f2b857]" />
                    )}
                    <span>استمع لهذا الجزء</span>
                  </button>
                </div>
                <p className="font-hadith text-lg text-[#faeccb] leading-relaxed">{formatText(wp.referenceText)}</p>
                {wp.heardText && (
                  <p className="text-xs text-[#b4bad6]">
                    سُمِع: <span className="font-hadith text-sm text-[#ffb3a8]">{wp.heardText}</span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {voiceState.errorMessage && (
        <p className="text-xs text-[#f2c8b8] bg-[#2d1a22] border border-[#c96a63]/50 rounded-lg px-3 py-2">
          {voiceState.errorMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="recitation-retry-btn"
          onClick={() => {
            stopVoicePlayback();
            onVoiceActivityChange?.(false);
            onRetry();
          }}
          className="rounded-xl border border-[#f2b857]/40 bg-[#1b203a] hover:border-[#ffe496] px-4 py-2 text-xs sm:text-sm font-bold text-[#ffe496] inline-flex items-center gap-2 cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          <span>أعد التسميع</span>
        </button>
        <span className="text-[11px] text-[#989ec2]">{RECITATION_SCOPE_NOTE_AR}</span>
      </div>
    </div>
  );
};

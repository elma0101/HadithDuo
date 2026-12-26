import React from 'react';
import { Loader2, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { resolveWordIlluminationState } from '../../logic/wordTimestamps';
import { HadithPage } from './HadithPage';

interface ListenAudio {
  loading: boolean;
  playing: boolean;
  paused: boolean;
  finished: boolean;
  activeWord: number;
  reachedWord: number;
}

interface ListenControls {
  soundEnabled: boolean;
  errorMessage: string | null;
  /** Shown with an error of the paid voice. */
  onUseFreeVoice?: () => void;
  /** «أكمل بصوتك»: the voice stops after the first words, which stay the only ones shown. */
  oral: { enabled: boolean; revealed: boolean; shownWords: number };
  onToggleAudio: () => void;
  onToggleOral: () => void;
  onRevealOral: () => void;
}

interface ListenStepProps {
  words: string[];
  audio: ListenAudio;
  proseTestId?: string;
  /** Under the page. The typing challenge has its own, at the bottom of the screen. */
  controls?: ListenControls;
}

export const ListenAudioButton: React.FC<{ testId: string; audio: ListenAudio; disabled: boolean; onToggle: () => void }> = ({ testId, audio, disabled, onToggle }) => (
  <button type="button" data-testid={testId} data-sound="none" data-solid="" disabled={audio.loading || disabled} onClick={onToggle} className="pz-chip">
    {audio.loading ? (
      <Loader2 className="w-4 h-4 animate-spin" />
    ) : audio.playing ? (
      <Square className="w-3.5 h-3.5 fill-current" />
    ) : audio.finished ? (
      <RotateCcw className="w-4 h-4" />
    ) : (
      <Volume2 className="w-4 h-4" />
    )}
    <span>{audio.loading ? 'جاري التحميل...' : audio.playing ? 'إيقاف الصوت' : audio.finished ? 'أعد الاستماع' : 'استمع للمقطع'}</span>
  </button>
);

export const VoiceNote: React.FC<{ message: string; onUseFreeVoice?: () => void }> = ({ message, onUseFreeVoice }) => (
  <div className="pz-note" role="status" data-solid="">
    <span>{message}</span>
    {onUseFreeVoice && (
      <button type="button" className="pz-chip" onClick={onUseFreeVoice}>
        استخدم الصوت المجاني
      </button>
    )}
  </div>
);

/** The passage on the illuminated page; the word being heard lifts and turns to brown ink. */
export const ListenStep: React.FC<ListenStepProps> = ({ words, audio, proseTestId = 'tier1-hadith-prose', controls: p }) => {
  const hiding = Boolean(p?.oral.enabled && !p.oral.revealed);
  // Before any playback the passage is there to be read: full ink.
  const heard = audio.playing || audio.paused;
  return (
    <div data-testid="flashcard-step-listen">
      <HadithPage words={words.length}>
        <p className="pz-had" data-testid={proseTestId} data-reading-completed={audio.finished ? 'true' : 'false'}>
          {words.map((word, i) => {
            const state = resolveWordIlluminationState({
              wordIndex: i,
              isPlaying: audio.playing,
              activeWordIndex: audio.activeWord,
              maxReachedWordIndex: audio.reachedWord,
              isCompleted: audio.finished,
            });
            const masked = hiding && i >= p!.oral.shownWords;
            return (
              <React.Fragment key={i}>
                {i > 0 && ' '}
                <span
                  data-word-idx={i}
                  data-illumination={masked ? 'masked' : state}
                  data-on={(!masked && state === 'active') || undefined}
                  data-wait={(heard && !masked && state !== 'active' && state !== 'read') || undefined}
                  className="pz-w"
                >
                  {word}
                </span>
              </React.Fragment>
            );
          })}
        </p>
      </HadithPage>

      {p && hiding && (
        <div className="pz-note" data-testid="oral-pause-prompt" data-solid="">
          <span>{audio.paused ? 'دورك الآن: أكمل المقطع بصوتك من الذاكرة' : 'استمع لمطلع المقطع ثم أكمل الباقي بصوتك'}</span>
          <button type="button" data-testid="oral-reveal-resume-btn" data-sound="none" className="pz-chip" onClick={p.onRevealOral}>
            أظهر وأكمل التلاوة
          </button>
        </div>
      )}
      {p?.errorMessage && <VoiceNote message={p.errorMessage} onUseFreeVoice={p.onUseFreeVoice} />}

      {p && (
        <div className="pz-chips">
          <ListenAudioButton testId="flashcard-audio-btn" audio={audio} disabled={!p.soundEnabled} onToggle={p.onToggleAudio} />
          {p.soundEnabled && (
            <button
              type="button"
              data-testid="toggle-oral-bridge-btn" data-sound="none"
              data-solid=""
              aria-pressed={p.oral.enabled}
              onClick={p.onToggleOral}
              className="pz-chip"
            >
              <Mic className="w-4 h-4" />
              <span>أكمل بصوتك</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

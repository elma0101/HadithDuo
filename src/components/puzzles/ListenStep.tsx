import React from 'react';
import { Loader2, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { resolveWordIlluminationState } from '../../logic/wordTimestamps';
import { HadithPage } from './HadithPage';

interface ListenStepProps {
  words: string[];
  audio: { loading: boolean; playing: boolean; paused: boolean; finished: boolean; activeWord: number; reachedWord: number };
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

/** The passage on the illuminated page; the word being heard lifts and turns to brown ink. */
export const ListenStep: React.FC<ListenStepProps> = (p) => {
  const { audio, oral } = p;
  const hiding = oral.enabled && !oral.revealed;
  // Before any playback the passage is there to be read: full ink.
  const heard = audio.playing || audio.paused;
  return (
    <div data-testid="flashcard-step-listen">
      <HadithPage words={p.words.length}>
        <p className="pz-had" data-testid="tier1-hadith-prose" data-reading-completed={audio.finished ? 'true' : 'false'}>
          {p.words.map((word, i) => {
            const state = resolveWordIlluminationState({
              wordIndex: i,
              isPlaying: audio.playing,
              activeWordIndex: audio.activeWord,
              maxReachedWordIndex: audio.reachedWord,
              isCompleted: audio.finished,
            });
            const masked = hiding && i >= oral.shownWords;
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

      {hiding && (
        <div className="pz-note" data-testid="oral-pause-prompt" data-solid="">
          <span>{audio.paused ? 'دورك الآن: أكمل المقطع بصوتك من الذاكرة' : 'استمع لمطلع المقطع ثم أكمل الباقي بصوتك'}</span>
          <button type="button" data-testid="oral-reveal-resume-btn" data-sound="none" className="pz-chip" onClick={p.onRevealOral}>
            أظهر وأكمل التلاوة
          </button>
        </div>
      )}
      {p.errorMessage && (
        <div className="pz-note" role="status" data-solid="">
          <span>{p.errorMessage}</span>
          {p.onUseFreeVoice && (
            <button type="button" className="pz-chip" onClick={p.onUseFreeVoice}>
              استخدم الصوت المجاني
            </button>
          )}
        </div>
      )}

      <div className="pz-chips">
        <button
          type="button"
          data-testid="flashcard-audio-btn" data-sound="none"
          data-solid=""
          disabled={audio.loading || !p.soundEnabled}
          onClick={p.onToggleAudio}
          className="pz-chip"
        >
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
        {p.soundEnabled && (
          <button
            type="button"
            data-testid="toggle-oral-bridge-btn" data-sound="none"
            data-solid=""
            aria-pressed={oral.enabled}
            onClick={p.onToggleOral}
            className="pz-chip"
          >
            <Mic className="w-4 h-4" />
            <span>أكمل بصوتك</span>
          </button>
        )}
      </div>
    </div>
  );
};

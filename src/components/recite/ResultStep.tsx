/** The result: a scroll with the grade, the hadith on its page and nothing else, cards under it, and the lamps. */
import React, { useEffect, useRef, useState } from 'react';
import type { CharacterCue, CueMemory } from '../../logic/characterCues';
import { wordsNoun } from '../../logic/countedNouns';
import { RECITATION_GRADE_LABELS_AR, type RecitationAssessment } from '../../logic/recitationScoring';
import { heardLine, partAround, resultView, wordMark } from '../../logic/recitationView';
import type { VoiceId, VoiceSource } from '../../logic/speechPrompt';
import { playArabicVoice, stopVoicePlayback, type VoicePlaybackState } from '../../utils/voicePlayer';
import { useCueMemory } from '../CharacterRow';
import { PixelCharacter, usePrefersReducedMotion } from '../PixelCharacter';
import { HadithPage } from '../puzzles/HadithPage';
import { sparkAround, useLater } from '../puzzles/motion';
import { LampRating, type Lamp } from './LampRating';
import { ReciteStage, type StageFrame } from './ReciteStage';
import { formatNumber } from '../../logic/numbers';

interface ResultStepProps {
  frame: StageFrame;
  /** Null: the learner showed the text and rates alone. */
  assessment: RecitationAssessment | null;
  /** The passage, one entry per word. */
  words: string[];
  /** Applies the learner's tashkeel preference. */
  formatText: (raw: string) => string;
  /** Test ids of the page and its text when there is no recitation. */
  plainTestIds: { page: string; text?: string };
  /** The voice for the whole passage, owned by the player. */
  voice: {
    loading: boolean;
    playing: boolean;
    error: string | null;
    onToggle: () => void;
    onUseFreeVoice?: () => void;
    /** The word being heard, and those not heard yet. */
    reading?: (index: number) => 'on' | 'wait' | undefined;
  };
  part: { soundEnabled: boolean; voiceName: VoiceId; voiceSource: VoiceSource; onActivity?: (active: boolean) => void };
  onRetry: () => void;
  charactersEnabled: boolean;
  cueOf: (memory: CueMemory) => CharacterCue & { memory: CueMemory };
  lamps: Lamp[];
  plainPrompt: string;
  onPick: (id: string) => void;
}

const QUIET: VoicePlaybackState = { status: 'idle', activeKey: null, errorMessage: null };

export const ResultStep: React.FC<ResultStepProps> = (p) => {
  const { assessment, voice, part } = p;
  const cue = useCueMemory(p.cueOf);
  const reduced = usePrefersReducedMotion();
  const later = useLater(reduced);
  const scroll = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState<number | null>(null);
  const [partVoice, setPartVoice] = useState<VoicePlaybackState>(QUIET);
  const view = assessment && resultView(assessment);
  const excellent = assessment?.grade === 'excellent';

  useEffect(() => {
    later(260, () => setOpen(true));
    if (excellent) later(760, () => sparkAround(scroll.current, 14, reduced));
    // Once, when the result opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // On a small phone the card may open behind the board.
  useEffect(() => {
    if (word !== null) card.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [word, reduced]);

  const togglePart = (index: number) => {
    if (partVoice.status === 'playing') return stopVoicePlayback();
    void playArabicVoice({
      text: partAround(assessment!.words, index),
      keyId: `part-${index}`,
      styleMode: 'hadith',
      voiceName: part.voiceName,
      voiceSource: part.voiceSource,
      onStateChange: (next) => {
        setPartVoice(next);
        part.onActivity?.(next.status === 'playing' || next.status === 'loading');
      },
    });
  };

  const marked = assessment && word !== null ? assessment.words[word] : null;
  const error = voice.error ?? partVoice.errorMessage;

  return (
    <ReciteStage
      frame={p.frame}
      focusKey="result"
      board={
        <LampRating
          lamps={p.lamps}
          prompt={p.lamps.some((l) => l.suggested) ? 'السراج المضيء هو المقترح لك' : p.plainPrompt}
          groupLabel="تقييم استحضار المقطع"
          onPick={p.onPick}
        />
      }
    >
      <div data-testid={assessment ? 'recitation-feedback' : undefined}>
        <div className="rc-sit">
          <div ref={scroll} className={`pz-scroll rc-grade ${!assessment || excellent ? 'is-lit' : ''}`}>
            <i className="pz-roller" />
            <div className="pz-obj pz-paper" data-closed={!open || undefined}>
              <span>
                <h1 data-stage-title="" tabIndex={-1} data-testid={assessment ? 'recitation-grade' : undefined} data-grade={assessment?.grade ?? undefined}>
                  {assessment?.grade ? RECITATION_GRADE_LABELS_AR[assessment.grade] : 'قارن بالنص'}
                </h1>
                <small>{view ? `${formatNumber(view.right)} من ${formatNumber(view.scored)} ${wordsNoun(view.scored)}` : 'ما قلته من ذاكرتك'}</small>
              </span>
            </div>
            <i className="pz-roller" />
          </div>
          {p.charactersEnabled && (
            <div className="rc-sitter" aria-hidden="true" data-testid="session-character" data-character={cue.who} data-character-state={cue.state}>
              <PixelCharacter who={cue.who} state={cue.state} rest={cue.rest} playKey={cue.key} size={112} />
            </div>
          )}
        </div>

        <HadithPage words={p.words.length} lit={view?.perfect} className="rc-page" data-testid={assessment ? undefined : p.plainTestIds.page}>
          <p className="pz-had" data-testid={assessment ? 'recitation-annotated-text' : p.plainTestIds.text}>
            {(assessment?.words ?? p.words).map((entry, i) => {
              const text = typeof entry === 'string' ? entry : p.formatText(entry.reference);
              const mark = typeof entry === 'string' ? 'right' : wordMark(entry);
              const reading = voice.reading?.(i);
              return (
                <React.Fragment key={i}>
                  {i > 0 && ' '}
                  {typeof entry !== 'string' && mark !== 'right' ? (
                    <button
                      type="button"
                      className={`rc-mark is-${mark}`}
                      data-testid="recitation-word"
                      data-status={entry.status}
                      aria-expanded={word === i}
                      aria-label={`${text}: ${heardLine(entry)}`}
                      onClick={() => setWord(word === i ? null : i)}
                    >
                      {text}
                    </button>
                  ) : (
                    <span
                      className="pz-w"
                      data-testid={typeof entry === 'string' ? undefined : 'recitation-word'}
                      data-status={typeof entry === 'string' ? undefined : entry.status}
                      data-on={reading === 'on' || undefined}
                      data-wait={reading === 'wait' || undefined}
                    >
                      {text}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </p>
          <div className="rc-foot">
            <button type="button" className="rc-hear" data-sound="none" disabled={!part.soundEnabled || voice.loading} aria-pressed={voice.playing} onClick={voice.onToggle}>
              <i className={`rc-ic ${voice.playing ? 'is-stop' : 'is-speak'}`} />
              {voice.loading ? 'جاري التحميل...' : voice.playing ? 'إيقاف' : 'استمع للمقطع'}
            </button>
            {assessment && (
              <button type="button" className="rc-hear" data-testid="recitation-retry-btn" onClick={p.onRetry}>
                أعد التسميع
              </button>
            )}
          </div>
        </HadithPage>

        {view?.continued && (
          <div className="pz-obj rc-slip is-lit" data-testid="recitation-continued">
            <b>وأكملتَ من المقطع التالي أيضًا!</b>
          </div>
        )}
        <div aria-live="polite">
          {view?.hasMarks &&
            (marked && word !== null ? (
              <div ref={card} className="pz-obj rc-slip is-duo" data-testid="recitation-weak-point">
                <span>
                  <b>{p.formatText(marked.reference)}</b>
                  {heardLine(marked)}
                </span>
                <button type="button" className="rc-hear" data-sound="none" disabled={!part.soundEnabled} onClick={() => togglePart(word)}>
                  <i className={`rc-ic ${partVoice.status === 'playing' ? 'is-stop' : 'is-speak'}`} />
                  {partVoice.status === 'loading' ? '...' : partVoice.status === 'playing' ? 'إيقاف' : 'استمع'}
                </button>
              </div>
            ) : (
              <div className="pz-obj rc-slip" data-testid="recitation-weak-hint">
                <b>المس الكلمة المنقّطة لترى ما سمعناه</b>
              </div>
            ))}
        </div>
        {view && view.extra.length > 0 && (
          <div className="pz-obj rc-slip" data-testid="recitation-extra-words">
            <b>سمعنا كلامًا زائدًا على المقطع</b>
            {view.extra.join('، ')}
          </div>
        )}
        {error && (
          <div className="pz-note" role="status">
            <span>{error}</span>
            {voice.onUseFreeVoice && (
              <button type="button" className="pz-chip" onClick={voice.onUseFreeVoice}>
                استخدم الصوت المجاني
              </button>
            )}
          </div>
        )}
      </div>
    </ReciteStage>
  );
};

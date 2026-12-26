/**
 * The reader (docs/design/tabs): the whole hadith on one illuminated page. What was memorized
 * has a soft gold wash and a gold rosette. While it plays the words light up one by one and the
 * page follows; only the words that change are drawn again.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getHadith, JIBRIL_HADITH_ID } from '../content/registry';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import { formatHadithText, type UserProgress } from '../logic/lessonEngine';
import { buildWeightedWordTimings, findActiveWordIndex, splitArabicWords, type WordTiming } from '../logic/wordTimestamps';
import { playArabicVoice, stopVoicePlayback, type VoicePlaybackState } from '../utils/voicePlayer';
import { readerSections, type ReaderSection } from '../logic/readerSections';
import {
  litBlocks,
  loadReaderDisplay,
  READER_FONT_SIZES,
  saveReaderDisplay,
  sectionOfWord,
  type ReaderDisplay,
} from '../logic/readerDisplay';
import { PixelCharacter, usePrefersReducedMotion } from './PixelCharacter';
import { PixelIcon } from './ui/PixelIcon';
import { LanternSwitch } from './ui/LanternSwitch';
import { GoldButton } from './ui/GoldButton';
import { pushSheet } from './ui/sheetStack';
import { tapLight } from './ui/haptics';
import { formatNumber } from '../logic/numbers';

interface FullHadithViewProps {
  progress: UserProgress;
  onToggleTashkeel: () => void;
  onVoiceActivityChange?: (active: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onBackToPath: () => void;
  /** Hadith to read (default: Jibril). */
  hadithId?: string;
}

const FULL = 'full-hadith';
const BLOCKS = 24;
const IDLE: VoicePlaybackState = { status: 'idle', activeKey: null, errorMessage: null };
const FONT_LABELS = ['صغير', 'متوسط', 'كبير'];

type WordState = 'rest' | 'unread' | 'read' | 'active';

const Word = React.memo<{ text: string; idx: number; state: WordState }>(({ text, idx, state }) => (
  <span data-word-idx={idx} data-illumination={state} className="reader-word">
    {text}
  </span>
));

/** `reading`: every word the same, or the position (in this passage) of the word being read. */
const Passage = React.memo<{
  section: ReaderSection;
  tashkeel: boolean;
  reading: Exclude<WordState, 'active'> | number;
  onPlay: (id: string) => void;
}>(({ section, tashkeel, reading, onPlay }) => {
  const words = useMemo(() => splitArabicWords(formatHadithText(section.text, tashkeel)), [section.text, tashkeel]);
  const state = (i: number): WordState =>
    typeof reading !== 'number' ? reading : i === reading ? 'active' : i < reading ? 'read' : 'unread';
  const word = (i: number) => <Word text={words[i]} idx={section.firstWord + i} state={state(i)} />;
  const last = words.length - 1;
  return (
    // The rows under the page do the same for keyboards and screen readers.
    <span
      className="rd-passage"
      data-memorized={section.done || undefined}
      onClick={() => {
        if (window.getSelection()?.isCollapsed === false) return;
        onPlay(section.id);
      }}
    >
      {words.slice(0, last).map((_, i) => (
        <React.Fragment key={i}>{word(i)} </React.Fragment>
      ))}
      <span className="whitespace-nowrap">
        {word(last)}
        <i className="rd-mark" aria-hidden="true" />
      </span>
    </span>
  );
});

export const FullHadithView: React.FC<FullHadithViewProps> = ({
  progress,
  onToggleTashkeel,
  onVoiceActivityChange,
  onSwitchToFreeVoice,
  onBackToPath,
  hadithId = JIBRIL_HADITH_ID,
}) => {
  const hadith = getHadith(hadithId, CLIENT_CONTENT_OPTIONS) ?? getHadith(JIBRIL_HADITH_ID);
  const id = hadith?.id ?? JIBRIL_HADITH_ID;
  const tashkeel = progress.tashkeelEnabled;
  const { flashcardStates } = progress;
  const sections = useMemo(() => readerSections(id, { flashcardStates }, CLIENT_CONTENT_OPTIONS), [id, flashcardStates]);
  const totalWords = useMemo(() => {
    const last = sections[sections.length - 1];
    return last ? last.firstWord + splitArabicWords(last.text).length : 0;
  }, [sections]);

  const [display, setDisplay] = useState<ReaderDisplay>(loadReaderDisplay);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [voice, setVoice] = useState<VoicePlaybackState>(IDLE);
  /** Position in what is played: null until the sound starts, -1 before its first word. */
  const [word, setWord] = useState<number | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const scrollRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const displayRef = useRef<HTMLButtonElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const busy = voice.status === 'loading' || voice.status === 'playing';
  const playing = voice.status === 'playing' && word !== null;
  const loading = busy && !playing;

  // ---- sound -------------------------------------------------------------------------
  useEffect(() => onVoiceActivityChange?.(busy), [busy, onVoiceActivityChange]);
  useEffect(
    () => () => {
      onVoiceActivityChange?.(false);
      stopVoicePlayback();
    },
    [onVoiceActivityChange]
  );

  const stop = useCallback(() => {
    stopVoicePlayback();
    setVoice(IDLE);
    setWord(null);
  }, []);

  const play = (key: string) => {
    const text = key === FULL ? hadith?.text : sections.find((s) => s.id === key)?.text;
    if (!text) return;
    if (busy && voice.activeKey === key) {
      stop();
      return;
    }
    tapLight();
    setOptionsOpen(false);
    setWord(null);
    const words = splitArabicWords(text);
    let timings: WordTiming[] = [];
    let exact = false;
    let reached = -1;
    void playArabicVoice({
      text,
      voiceName: progress.voiceName,
      voiceSource: progress.voiceSource,
      styleMode: 'hadith',
      keyId: key,
      requestTimestamps: true,
      onStateChange: setVoice,
      onTimestampsReady: (t) => {
        if (t.length !== words.length) return;
        timings = t;
        exact = true;
      },
      onTimeUpdate: (time, duration) => {
        if (!exact && timings.length === 0 && duration > 0) timings = buildWeightedWordTimings(words, duration);
        // Never backwards, also when the exact timings replace the estimate.
        reached = Math.max(reached, findActiveWordIndex(timings, time));
        setWord(reached);
      },
    });
  };
  const playRef = useRef(play);
  playRef.current = play;
  const playPassage = useCallback((key: string) => playRef.current(key), []);

  // ---- where the reading is ----------------------------------------------------------
  const only = playing && voice.activeKey !== FULL ? sections.find((s) => s.id === voice.activeKey) : undefined;
  const from = only?.firstWord ?? 0;
  const count = only ? splitArabicWords(only.text).length : totalWords;
  const at = playing ? from + (word ?? -1) : -1;
  const current = playing ? (only ? sections.indexOf(only) : sectionOfWord(sections, at)) : -1;

  // The page follows the reading; a scroll by hand stops that until the next passage.
  const following = useRef(true);
  useEffect(() => {
    following.current = true;
  }, [current, voice.activeKey]);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || !playing || !following.current) return;
    const el = textRef.current?.querySelector(`[data-word-idx="${Math.max(from, at)}"]`);
    if (!el) return;
    const edge = box.getBoundingClientRect().top;
    const top = el.getBoundingClientRect().top - edge;
    const visible = (boardRef.current?.getBoundingClientRect().top ?? edge + box.clientHeight) - edge;
    if (top < 100 || top > visible - 100) {
      box.scrollTo({ top: box.scrollTop + top - visible * 0.32, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [playing, at, from, reducedMotion]);
  const letGo = () => {
    following.current = false;
  };

  // ---- display -----------------------------------------------------------------------
  // The first word in view stays at its height when the size or the tashkeel changes.
  const anchor = useRef<{ idx: string; top: number } | null>(null);
  const keepPlace = () => {
    const edge = (scrollRef.current?.getBoundingClientRect().top ?? 0) + 100;
    for (const el of textRef.current?.querySelectorAll<HTMLElement>('[data-word-idx]') ?? []) {
      const { top } = el.getBoundingClientRect();
      if (top < edge) continue;
      anchor.current = { idx: el.dataset.wordIdx ?? '0', top };
      return;
    }
  };
  useLayoutEffect(() => {
    const kept = anchor.current;
    anchor.current = null;
    const el = kept && textRef.current?.querySelector(`[data-word-idx="${kept.idx}"]`);
    if (el && scrollRef.current) scrollRef.current.scrollTop += el.getBoundingClientRect().top - kept.top;
  }, [display.fontSize, display.mark, tashkeel]);

  const changeDisplay = (change: Partial<ReaderDisplay>) => {
    keepPlace();
    const next = { ...display, ...change };
    setDisplay(next);
    saveReaderDisplay(next);
  };
  const closeOptions = useCallback(() => {
    setOptionsOpen(false);
    displayRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => (optionsOpen ? pushSheet(closeOptions) : undefined), [optionsOpen, closeOptions]);

  // The board changes its buttons: keep the keyboard focus on it.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (document.activeElement === document.body) primaryRef.current?.focus({ preventScroll: true });
  }, [playing]);

  const lantern = playing ? 'listen' : 'idle';
  const shownSection = sections[current];
  const lit = playing ? litBlocks(word ?? -1, count, BLOCKS) : 0;
  const readingOf = (i: number): Exclude<WordState, 'active'> | number =>
    !playing ? 'rest' : i < current ? 'read' : i > current ? 'unread' : at < sections[i].firstWord ? 'unread' : at - sections[i].firstWord;

  return (
    <main
      className="rd tb-px"
      data-playing={playing || undefined}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && optionsOpen) {
          e.stopPropagation();
          closeOptions();
        }
      }}
    >
      <div className="rd-top">
        <div className="ui-column">
          <button type="button" className="ui-icon-btn tb-board" aria-label="رجوع" data-testid="reader-back" data-sound="back" onClick={onBackToPath}>
            <PixelIcon name="i-back" />
          </button>
          <button
            ref={displayRef}
            type="button"
            className="ui-icon-btn tb-board"
            aria-label="خيارات العرض"
            aria-expanded={optionsOpen}
            data-testid="reader-display"
            data-sound={optionsOpen ? 'back' : 'open'}
            onClick={() => {
              if (optionsOpen) {
                closeOptions();
                return;
              }
              stop();
              setOptionsOpen(true);
            }}
          >
            <PixelIcon name="i-tune" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="rd-scroll"
        data-testid="reader-scroll"
        onWheel={letGo}
        onTouchMove={letGo}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) letGo(); // the scrollbar
        }}
        onKeyDown={(e) => {
          if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) letGo();
        }}
      >
        <div className="ui-column rd-in" data-board={optionsOpen ? 'options' : undefined}>
          <header className="rd-head tb-ink">
            <p>الحديث {formatNumber(hadith?.order ?? 0)}</p>
            <h1>{hadith?.title}</h1>
            {progress.charactersEnabled ? (
              <div className="rd-lantern" data-testid="reader-lantern" data-character-state={lantern}>
                <PixelCharacter who="lantern" state={lantern} size={112} />
              </div>
            ) : (
              <div className="rd-lantern is-lamp" aria-hidden="true" style={{ backgroundImage: 'url(/session/lamp-3.png)' }} />
            )}
          </header>

          <article className="pz-obj pz-page rd-page" data-mark={display.mark || undefined}>
            <div ref={textRef} data-testid="full-hadith-text" className="rd-text" style={{ fontSize: display.fontSize }}>
              {sections.map((section, i) => (
                <React.Fragment key={section.id}>
                  {i > 0 && ' '}
                  <Passage section={section} tashkeel={tashkeel} reading={readingOf(i)} onPlay={playPassage} />
                </React.Fragment>
              ))}
            </div>
          </article>

          <section aria-labelledby="reader-passages">
            <h2 id="reader-passages" className="tb-h2 tb-ink">مقاطع الحديث</h2>
            <div className="tb-board tb-rows">
              {sections.map((section) => {
                const on = busy && voice.activeKey === section.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    className="tb-row rd-row"
                    data-testid={`reader-passage-${section.order}`}
                    data-sound="none"
                    aria-pressed={on}
                    aria-label={`استمع إلى ${section.title}${section.done ? '، محفوظ' : ''}`}
                    onClick={() => play(section.id)}
                  >
                    <PixelIcon name={section.done ? 'mark-on' : 'mark-off'} />
                    <span className="tb-name">{section.title}</span>
                    <PixelIcon name="i-speak" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      <div ref={boardRef} className="rd-board" data-testid="reader-board">
        {optionsOpen ? (
          <div role="group" aria-label="خيارات العرض" data-testid="reader-options">
            <div className="ui-row" role="group" aria-label="حجم الخط">
              <span className="ui-row-label" aria-hidden="true">حجم الخط</span>
              {READER_FONT_SIZES.map((size, i) => (
                <button
                  key={size}
                  type="button"
                  className="rd-size"
                  style={{ fontSize: 18 + i * 6 }}
                  aria-label={FONT_LABELS[i]}
                  aria-pressed={display.fontSize === size}
                  data-testid={`reader-size-${size}`}
                  onClick={() => changeDisplay({ fontSize: size })}
                >
                  أ
                </button>
              ))}
            </div>
            <LanternSwitch
              label="التشكيل"
              checked={tashkeel}
              testId="reader-tashkeel"
              onChange={() => {
                keepPlace();
                onToggleTashkeel();
              }}
            />
            <LanternSwitch label="تمييز ما حفظته" checked={display.mark} testId="reader-mark" onChange={(mark) => changeDisplay({ mark })} />
            <GoldButton className="mt-2" data-testid="reader-options-done" onClick={closeOptions}>
              تم
            </GoldButton>
          </div>
        ) : playing && shownSection ? (
          <>
            <div className="rd-blocks" aria-hidden="true">
              {Array.from({ length: BLOCKS }, (_, i) => (
                <i key={i} data-on={i < lit || undefined} />
              ))}
            </div>
            <div className="rd-now">
              <p data-testid="reader-now">
                {shownSection.title}
                <small>
                  المقطع {formatNumber(current + 1)} من {formatNumber(sections.length)}
                </small>
              </p>
              <button ref={primaryRef} type="button" className="rd-stop" aria-label="إيقاف القراءة" data-testid="reader-stop" data-sound="none" onClick={stop}>
                <i className="rc-ic is-stop" aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <>
            {voice.status === 'error' && voice.errorMessage && (
              <p className="rd-note" role="status" data-testid="reader-voice-error">
                {voice.errorMessage}
                {voice.isRateLimit && progress.voiceSource === 'gemini' && (
                  <button
                    type="button"
                    className="rc-link"
                    onClick={() => {
                      setVoice(IDLE);
                      onSwitchToFreeVoice();
                    }}
                  >
                    استخدم الصوت المجاني
                  </button>
                )}
              </p>
            )}
            <GoldButton ref={primaryRef} data-testid="reader-listen" data-sound="none" aria-busy={loading} onClick={() => (loading ? stop() : play(FULL))}>
              {loading ? (
                'لحظة، يُجهَّز الصوت…'
              ) : (
                <>
                  <PixelIcon name="i-play-ink" className="-scale-x-100" />
                  استمع للحديث
                </>
              )}
            </GoldButton>
          </>
        )}
      </div>
    </main>
  );
};

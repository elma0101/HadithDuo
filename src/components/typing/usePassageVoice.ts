/** Reading one passage aloud, with the word being heard. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { VoiceId, VoiceSource } from '../../logic/speechPrompt';
import { buildWeightedWordTimings, findActiveWordIndex, type WordTiming } from '../../logic/wordTimestamps';
import { playArabicVoice, stopVoicePlayback, type VoicePlaybackState } from '../../utils/voicePlayer';

interface PassageVoiceOptions {
  id: string;
  text: string;
  /** The words as they are shown. */
  words: string[];
  voiceName: VoiceId;
  voiceSource: VoiceSource;
  /** Read once as soon as the page opens. */
  auto: boolean;
  onActivity?: (active: boolean) => void;
}

const IDLE: VoicePlaybackState = { status: 'idle', activeKey: null, errorMessage: null };

export function usePassageVoice({ id, text, words, voiceName, voiceSource, auto, onActivity }: PassageVoiceOptions) {
  const [voice, setVoice] = useState<VoicePlaybackState>(IDLE);
  const [time, setTime] = useState({ now: 0, total: 0 });
  const [exact, setExact] = useState<WordTiming[] | null>(null);
  const [finished, setFinished] = useState(false);
  const [reached, setReached] = useState(-1);

  const stop = useCallback(() => {
    stopVoicePlayback();
    setVoice(IDLE);
    setTime((t) => ({ ...t, now: 0 }));
  }, []);

  const play = useCallback(() => {
    setFinished(false);
    setReached(-1);
    setTime({ now: 0, total: 0 });
    playArabicVoice({
      text,
      voiceName,
      voiceSource,
      styleMode: 'hadith',
      keyId: `preview-${id}`,
      requestTimestamps: true,
      onStateChange: setVoice,
      onTimeUpdate: (now, total) => setTime((t) => ({ now, total: total > 0 ? total : t.total })),
      onTimestampsReady: setExact,
      onEnded: () => setFinished(true),
    });
  }, [id, text, voiceName, voiceSource]);

  // Once when the page opens, and again when the voice is changed for the free one.
  useEffect(() => {
    setExact(null);
    if (auto) play();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, voiceSource]);

  const loading = voice.status === 'loading';
  const playing = voice.status === 'playing';
  useEffect(() => {
    onActivity?.(loading || playing);
  }, [loading, playing, onActivity]);

  const timings = useMemo(
    () => (exact && exact.length === words.length ? exact : time.total > 0 ? buildWeightedWordTimings(words, time.total) : []),
    [exact, words, time.total]
  );
  const activeWord = playing ? findActiveWordIndex(timings, time.now) : -1;
  useEffect(() => {
    if (activeWord >= 0) setReached((r) => Math.max(r, activeWord));
  }, [activeWord]);

  return {
    audio: { loading, playing, paused: voice.status === 'paused', finished, activeWord, reachedWord: reached },
    error: voice.status === 'error' ? voice.errorMessage : null,
    isRateLimit: Boolean(voice.isRateLimit),
    toggle: () => (loading || playing ? stop() : play()),
  };
}

/**
 * One spoken recitation, from the microphone button to the graded result: availability, the
 * first explanation, recording, the server's answer and every problem. No display here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  NO_SPEECH_MESSAGE_AR,
  WRONG_PASSAGE_MESSAGE_AR,
  type RecitationAssessment,
  type RecitationMode,
} from '../logic/recitationScoring';
import {
  assessRecitationAudio,
  fetchRecitationStatus,
  wakeRecitationServer,
  recitationProblem,
  type RecitationAvailability,
  type RecitationProblem,
  type RecitationTargetType,
} from '../utils/recitationApi';
import { playSoundEffect } from '../utils/sound';
import { stopVoicePlayback } from '../utils/voicePlayer';
import { useRecitationRecorder, type RecordedAudio, type RecorderErrorKind } from './useRecitationRecorder';

/** `starting`: from the press until the microphone records (permission included). */
export type RecitationFlowStatus = 'idle' | 'starting' | 'recording' | 'analysing';

/** Nothing the microphone could pick up: no vibration, no ambience, no button sound. */
export const isMicrophoneOn = (status: RecitationFlowStatus): boolean => status === 'starting' || status === 'recording';

/** `checking`: the server has not answered yet. `unavailable`: no recitation here, see `reason`. */
export type RecitationPhase = 'checking' | 'unavailable' | 'intro' | 'idle' | 'requesting' | 'recording' | 'analysing';

export interface RecitationFlowOptions {
  targetType: RecitationTargetType;
  targetId: string;
  mode: RecitationMode;
  soundEnabled: boolean;
  /** Lets the player mute ambience, stop TTS and pause keyboard shortcuts. */
  onStatusChange?: (status: RecitationFlowStatus) => void;
  /** Called only with a graded assessment; the player then shows the result. */
  onAssessed: (assessment: RecitationAssessment) => void;
  /** True while a problem is shown (no speech, wrong passage, offline, error). */
  onNoticeChange?: (hasNotice: boolean) => void;
}

export interface RecitationFlow {
  phase: RecitationPhase;
  reason: { kind: 'offline' | 'unsupported' | 'no_server'; text: string } | null;
  problem: RecitationProblem | null;
  /** Microphone level 0..1, while recording. */
  level: number;
  remainingMs: number;
  start: () => void;
  acceptIntro: () => void;
  dismissIntro: () => void;
  stop: () => void;
  restart: () => void;
  cancel: () => void;
}

export const MIC_INTRO_STORAGE_KEY = 'hadithduo_mic_intro_seen_v1';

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

const RECORDER_PROBLEMS: Record<RecorderErrorKind, RecitationProblem> = {
  denied: { title: 'الميكروفون غير مسموح', text: 'لم يُسمح بالوصول إلى الميكروفون. يمكنك إظهار النص والتقييم الذاتي كالمعتاد.' },
  unsupported: { title: 'التسجيل غير متاح', text: 'متصفحك لا يدعم التسجيل الصوتي. يمكنك إظهار النص والتقييم الذاتي كالمعتاد.' },
  no_device: { title: 'لا يوجد ميكروفون', text: 'لم نعثر على ميكروفون متصل بجهازك.' },
  failed: { title: 'لم يكتمل التسجيل', text: 'تعذر التسجيل هذه المرة، حاول مجدداً أو أظهر النص.' },
  interrupted: { title: 'التسجيل توقف', text: 'يمكنك إعادة التسجيل أو إظهار النص والتقييم الذاتي.' },
};

const REASONS = {
  offline: 'التسميع الصوتي يحتاج اتصالًا بالإنترنت',
  unsupported: 'جهازك لا يدعم التسجيل الصوتي',
  no_server: 'التسميع الصوتي غير متاح الآن',
} as const;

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

export function useRecitationFlow(options: RecitationFlowOptions): RecitationFlow {
  const { targetType, targetId, mode, soundEnabled } = options;
  const available = useRecitationAvailability();
  const [showIntro, setShowIntro] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [problem, setProblem] = useState<RecitationProblem | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const callbacks = useRef(options);
  callbacks.current = options;

  const handleRecorded = useCallback(
    async (audio: RecordedAudio) => {
      setAnalysing(true);
      callbacks.current.onStatusChange?.('analysing');
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const result = await assessRecitationAudio({ ...audio, targetType, targetId, mode, signal: controller.signal });
        if (controller.signal.aborted) return;
        if (result.status === 'graded') {
          playSoundEffect('complete', soundEnabled);
          callbacks.current.onAssessed(result);
        } else {
          playSoundEffect('wrong', soundEnabled);
          setProblem({ title: result.status === 'no_speech' ? NO_SPEECH_MESSAGE_AR : WRONG_PASSAGE_MESSAGE_AR });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setProblem(recitationProblem(err));
      } finally {
        // A cancelled check may end after a new one has started: it must not touch it.
        if (abortRef.current === controller) {
          abortRef.current = null;
          setAnalysing(false);
          callbacks.current.onStatusChange?.('idle');
        }
      }
    },
    [mode, soundEnabled, targetId, targetType]
  );

  const recorder = useRecitationRecorder({ onRecorded: (audio) => void handleRecorded(audio) });

  useEffect(() => {
    if (recorder.state === 'recording') callbacks.current.onStatusChange?.('recording');
    if (recorder.state === 'error') callbacks.current.onStatusChange?.('idle');
  }, [recorder.state]);

  // Abort an in-flight check and notify the player when unmounting.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      callbacks.current.onStatusChange?.('idle');
      callbacks.current.onNoticeChange?.(false);
    },
    []
  );

  const busy = analysing || recorder.state === 'requesting' || recorder.state === 'recording' || recorder.state === 'finishing';
  const reasonKind = !recorder.isSupported ? 'unsupported' : available === 'offline' ? 'offline' : available === 'unavailable' ? 'no_server' : null;
  const phase: RecitationPhase = analysing || recorder.state === 'finishing'
    ? 'analysing'
    : recorder.state === 'recording'
    ? 'recording'
    : recorder.state === 'requesting'
    ? 'requesting'
    : reasonKind
    ? 'unavailable'
    : available === null
    ? 'checking'
    : showIntro
    ? 'intro'
    : 'idle';
  const shownProblem = busy ? null : recorder.state === 'error' && recorder.errorKind ? RECORDER_PROBLEMS[recorder.errorKind] : problem;

  const hasNotice = phase === 'unavailable' || (phase === 'idle' && shownProblem !== null);
  useEffect(() => {
    callbacks.current.onNoticeChange?.(hasNotice);
  }, [hasNotice]);

  const begin = () => {
    stopVoicePlayback();
    setProblem(null);
    setShowIntro(false);
    callbacks.current.onStatusChange?.('starting');
    void wakeRecitationServer(); // so it is ready by the end of the recording
    void recorder.start();
  };

  return {
    phase,
    reason: reasonKind && { kind: reasonKind, text: REASONS[reasonKind] },
    problem: shownProblem,
    level: recorder.level,
    remainingMs: recorder.remainingMs,
    start: () => (readIntroSeen() ? begin() : setShowIntro(true)),
    acceptIntro: () => {
      markIntroSeen();
      begin();
    },
    dismissIntro: () => setShowIntro(false),
    stop: () => void recorder.stop(),
    restart: () => {
      recorder.cancel();
      void recorder.start();
    },
    cancel: () => {
      abortRef.current?.abort();
      abortRef.current = null;
      setAnalysing(false);
      recorder.cancel();
      callbacks.current.onStatusChange?.('idle');
    },
  };
}

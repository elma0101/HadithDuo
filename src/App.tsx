import React, { useEffect, useRef, useState } from 'react';
import { fetchRecitationStatus } from './utils/recitationApi';
import { HADITH_STAGES, HadithStage } from './data/hadithJibril';
import {
  advanceDevDayOffset,
  getActiveStage,
  getDueScheduledExercises,
  LessonSessionState,
  type DailyNewCardsLimit,
  recordChainBossCompletion,
  recordFlashcardRating,
  recordDailySessionFinished,
  recordRepeatRating,
  type PassageRecalls,
  recordPassageTierCompletion,
  recordStageCompletion,
  UserProgress,
  getScheduleDay,
} from './logic/lessonEngine';
import {
  type DailySessionItem,
  type FlashcardRating,
  type FlashcardRecitationSummary,
  type SilentConfidenceTelemetry,
} from './logic/flashcardEngine';
import type { MnemonicTier, MnemonicTierEvaluation } from './logic/mnemonicEngine';
import { getLocalDateIso } from './logic/dates';
import { getDisplayedStreak } from './logic/streak';
import type { VoiceId, VoiceSource } from './logic/speechPrompt';
import { stopFajrAmbience, suspendFajrAmbience, syncFajrAmbience } from './utils/fajrAmbience';
import { suspendSoundEffects } from './utils/sound';
import { attachButtonSounds, type AppSoundState } from './utils/buttonSounds';
import { refreshDeviceSilent } from './utils/ringerMode';
import { interruptVoicePlayback, stopVoicePlayback } from './utils/voicePlayer';
import { requestDesktopFullscreen } from './utils/fullscreen';
import {
  getHashForView,
  parseAppViewFromHash,
  parseInitialAppView,
  parseReaderHadithId,
  isTabView,
  type AppView,
  type TabView,
} from './logic/viewRouting';
import { TabBar, tabPanelId } from './components/shell/TabBar';
import { PushPage, TABS_DAWN } from './components/shell/PushPage';
import { HadithsTab } from './components/shell/HadithsTab';
import { ProgressTab } from './components/shell/ProgressTab';
import { HadithSheet } from './components/shell/HadithSheet';
import { closeTopSheet, hasOpenSheet } from './components/ui/sheetStack';
import { setHapticsSuppressed, tapLight } from './components/ui/haptics';
import { DailyGoalOnboarding } from './components/DailyGoalOnboarding';
import { DEFAULT_REMINDER_TIME, type ReminderSettings } from './logic/reminders';
import {
  getReminderPermission,
  onReminderTap,
  openReminderSettings,
  requestReminderPermission,
  syncReminders,
  type ReminderPermission,
} from './utils/reminderNotifications';
import { Toast } from './components/Toast';
import { SettingsView } from './components/SettingsView';
import { SessionSky } from './components/puzzles/SessionSky';
import { PathScreen } from './components/path/PathScreen';
import { detectHadithMilestone, type HadithMilestone } from './logic/pathView';
import { FullHadithView } from './components/FullHadithView';
import { LessonPlayer } from './components/LessonPlayer';
import { TypingChallenge } from './components/typing/TypingChallenge';
import { FlashcardSessionPlayer } from './components/FlashcardSessionPlayer';
import { ChainBossPlayer } from './components/ChainBossPlayer';
import { IntroHadithSplash } from './components/IntroHadithSplash';
import {
  applyProgressionRules,
  buildHadithPathNodes,
  buildReinforcementDrillStage,
  computeHadithMasteryMetrics,
  createProgressionContext,
  getCurrentHadithRequirement,
  getDailySessionSummaryForProgress,
  getRepeatItemsForProgress,
  getWholeRecitationDue,
  type SessionContext,
} from './logic/manuscriptMap';
import { createFreshProgress, loadProgress, saveProgress } from './logic/progressStorage';
import type { ProgressSaver } from './logic/progressPersistence';
import { INTRO_SHOWN_KEY, loadOptions, webAdapter, type StartupState } from './appStorage';
import { backupFileName, createBackup, keepUndoCopy, readUndoCopy } from './logic/backup';
import { exportBackupFile } from './utils/backupFile';
import { isNativeApp, isTouchDevice } from './platform';
import { useNativeShell } from './hooks/useNativeShell';
import { resolveBackAction } from './logic/backNavigation';
import { emitAppBackground, emitAppForeground, onAppForeground } from './utils/appLifecycle';
import { circleProfile, flushCircle, sendToCircle } from './utils/circle';
import { eventsBetween, knownPassages } from './logic/circleOutbox';
import { CircleTab } from './components/circle/CircleTab';
import { CLIENT_CONTENT_OPTIONS } from './content/clientContent';
import { JIBRIL_HADITH_ID } from './content/registry';

/** Content of this build (drafts in dev only) and the learner's local "today". */
function sessionContext(): SessionContext {
  return { contentOptions: CLIENT_CONTENT_OPTIONS, todayIso: getLocalDateIso() };
}

/** Progress v5 (migrating v4 once if needed). Bad data never crashes the app. */
function loadSavedProgress(): UserProgress {
  const storage =
    typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : { getItem: () => null, setItem: () => {} };
  return loadProgress(storage, loadOptions()).progress;
}

interface AppProps {
  /** Progress loaded before the first render (main.tsx); falls back to localStorage. */
  initialProgress?: UserProgress;
  /** Durable, debounced saver (Preferences in the native app); falls back to localStorage. */
  saver?: ProgressSaver;
  startup?: StartupState;
}

export default function App({ initialProgress, saver, startup }: AppProps = {}) {
  const [progress, setProgress] = useState<UserProgress>(() => initialProgress ?? loadSavedProgress());
  /**
   * One-time toast on the first open after a streak freeze was used (Phase 4 §2). Not shown
   * if the streak has broken since (the notice is then marked as seen silently).
   */
  const [freezeToast, setFreezeToast] = useState<boolean>(
    () =>
      progress.streakFreezeUsedFor !== null &&
      progress.streakFreezeUsedFor !== progress.streakFreezeNoticeShownFor &&
      getDisplayedStreak(progress, getLocalDateIso()).status !== 'broken'
  );
  const [activeView, setActiveView] = useState<AppView>(() =>
    typeof window !== 'undefined'
      ? parseInitialAppView(window.location.hash, window.location.pathname)
      : 'stages'
  );
  /** The tab the reader was opened from (its back button returns there). */
  const [readerOrigin, setReaderOrigin] = useState<TabView>('stages');
  /** Hadith shown in the hadith sheet (null = closed). */
  const [sheetHadithId, setSheetHadithId] = useState<string | null>(null);
  const panelRefs = useRef<Partial<Record<TabView, HTMLDivElement | null>>>({});
  /** Progress when practice started (memory only): compared on return to find a finished hadith. */
  const practiceStartRef = useRef<UserProgress | null>(null);
  /** A hadith finished in the practice that just closed; the path plays it once. */
  const [milestone, setMilestone] = useState<HadithMilestone | null>(null);
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isRecitationRecording, setIsRecitationRecording] = useState(false);
  const [hasUserInteracted, setHasUserInteracted] = useState(false);
  const [activeFlashcardSession, setActiveFlashcardSession] = useState<{
    sessionKey: number;
    items: DailySessionItem[];
    isExtraPractice: boolean;
    /** Repeating one hadith: ratings leave the review schedule alone. */
    isRepeat?: boolean;
  } | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const saved = initialProgress ?? loadSavedProgress();
        const summary = getDailySessionSummaryForProgress(saved, false, sessionContext());
        return {
          sessionKey: 1,
          items: summary.items,
          isExtraPractice: false,
        };
      }
    }
    return null;
  });
  const [activeLesson, setActiveLesson] = useState<{
    stage: HadithStage;
    tier?: MnemonicTier;
    skipPreview: boolean;
    scheduledExercises: ReturnType<typeof getDueScheduledExercises>;
  } | null>(null);
  /** Hadith whose Chain Boss is being recited (null = none). */
  const [activeChainBoss, setActiveChainBoss] = useState<string | null>(null);
  /** Hadith shown by the reader (`#/reader/<id>`; null = Jibril). */
  const [readerHadithId, setReaderHadithId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseReaderHadithId(window.location.hash) : null
  );
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return false;
    }
    // The splash shows on every launch; the welcome hadith after it at most once a day.
    return true;
  });
  /** Native app: the welcome hadith follows the splash at most once a day. */
  const [introHadithDue] = useState<boolean>(() => !startup?.introShownToday);
  /** After the app went to the background: ambience stays off until the next tap. */
  const [lifecyclePaused, setLifecyclePaused] = useState(false);
  /** Native app: notification permission for the daily reminder (Settings shows a notice). */
  const [reminderPermission, setReminderPermission] = useState<ReminderPermission>('unavailable');
  /** Onboarding «متى نذكّرك؟» choice (native app only), saved on «ابدأ الحفظ». */
  const [onboardingReminder, setOnboardingReminder] = useState<ReminderSettings>({
    enabled: true,
    time: DEFAULT_REMINDER_TIME,
  });
  const progressRef = useRef(progress);
  progressRef.current = progress;

  // Saved on every change (debounced) and immediately when the app goes to the background.
  // Wakes a sleeping recitation server early, so it is ready by the first recitation.
  useEffect(() => void fetchRecitationStatus(), []);

  useEffect(() => {
    if (saver) {
      saver.schedule(progress);
    } else if (typeof window !== 'undefined' && window.localStorage) {
      saveProgress(window.localStorage, progress);
    }
  }, [progress, saver]);

  // Recalls made without a network reach the circle later (nothing is sent before joining it).
  useEffect(() => {
    const flush = () => void flushCircle();
    flush();
    window.addEventListener('online', flush);
    const offForeground = onAppForeground(flush);
    return () => {
      window.removeEventListener('online', flush);
      offForeground();
    };
  }, []);

  // Daily reminder (native app only, §4): reschedule the next 7 days on start and whenever
  // practice, the goal or the reminder settings change. Practising today drops today's.
  useEffect(() => {
    void syncReminders(progressRef.current, sessionContext());
  }, [
    progress.lastPracticedDate,
    progress.dailyNewCards,
    progress.reminder.enabled,
    progress.reminder.time,
    progress.onboardingCompletedAt,
  ]);

  useEffect(() => {
    void getReminderPermission().then(setReminderPermission);
  }, []);

  /** Learning events go through the unlock and mastered-badge rules. */
  const updateProgress = (update: (prev: UserProgress) => UserProgress) => {
    setProgress((prev) => applyProgressionRules(update(prev), sessionContext()));
  };

  // Keep view synced with browser Back/Forward hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const nextView = parseAppViewFromHash(window.location.hash);
      setReaderHadithId(parseReaderHadithId(window.location.hash));
      stopVoicePlayback();
      setIsVoiceActive(false);
      setActiveLesson(null);
      setActiveFlashcardSession(null);
      setActiveChainBoss(null);
      setActiveView(nextView);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // One listener gives every button its sound; on Android the phone's silent mode mutes them.
  const soundState = useRef<AppSoundState | null>(null);
  soundState.current = { soundEnabled: progress.soundEnabled, voiceActive: isVoiceActive, recording: isRecitationRecording };
  useEffect(() => attachButtonSounds(() => soundState.current!), []);
  useEffect(() => void refreshDeviceSilent(), []);

  // Native app: the welcome hadith was shown today.
  useEffect(() => {
    if (showIntro && introHadithDue && isNativeApp() && startup) {
      void startup.storage.set(INTRO_SHOWN_KEY, getLocalDateIso());
    }
  }, [showIntro, introHadithDue, startup]);

  // Safely attempt desktop fullscreen on the user's very first pointer click anywhere (never on touch devices)
  useEffect(() => {
    const onFirstClick = () => {
      setHasUserInteracted(true);
      if (!isTouchDevice()) requestDesktopFullscreen();
    };
    window.addEventListener('click', onFirstClick, { once: true, capture: true });
    return () => window.removeEventListener('click', onFirstClick, { capture: true });
  }, []);

  // Unlock Web Audio cleanly on first user interaction
  useEffect(() => {
    if (hasUserInteracted) return;
    const onInteract = () => {
      setHasUserInteracted(true);
    };
    window.addEventListener('pointerdown', onInteract, { once: true });
    window.addEventListener('keydown', onInteract, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('keydown', onInteract);
    };
  }, [hasUserInteracted]);

  // After backgrounding, the next tap lets ambience play again (nothing resumes by itself).
  useEffect(() => {
    if (!lifecyclePaused) return;
    const resume = () => setLifecyclePaused(false);
    window.addEventListener('pointerdown', resume, { once: true });
    return () => window.removeEventListener('pointerdown', resume);
  }, [lifecyclePaused]);

  // Keep Fajr study ambience synced with sound settings and voice ducking
  useEffect(() => {
    if (!hasUserInteracted) return;
    if (lifecyclePaused) {
      stopFajrAmbience();
      return;
    }
    syncFajrAmbience({
      soundEnabled: progress.soundEnabled,
      fajrAmbienceEnabled: progress.fajrAmbienceEnabled,
      isVoiceActive,
      isRecording: isRecitationRecording,
    });
  }, [
    hasUserInteracted,
    lifecyclePaused,
    progress.soundEnabled,
    progress.fajrAmbienceEnabled,
    isVoiceActive,
    isRecitationRecording,
  ]);

  useEffect(() => {
    return () => {
      stopFajrAmbience();
    };
  }, []);

  // No vibration while the microphone listens to a recitation.
  useEffect(() => setHapticsSuppressed(isRecitationRecording), [isRecitationRecording]);

  const activeStage = getActiveStage(progress.completedStageIds);

  const navigateToView = (view: AppView, readerId: string | null = null) => {
    setHasUserInteracted(true);
    // Back from practice: did a hadith become learned (or mastered)?
    const before = practiceStartRef.current;
    if (before) {
      practiceStartRef.current = null;
      const after = progressRef.current;
      setMilestone(detectHadithMilestone(before, after, buildHadithPathNodes(after, sessionContext())));
    }
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveLesson(null);
    setActiveFlashcardSession(null);
    setActiveChainBoss(null);
    setActiveView(view);
    if (typeof window !== 'undefined') {
      setReaderHadithId(view === 'reader' ? readerId : null);
      const targetHash = getHashForView(view, readerId);
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    }
  };

  /** The tab under the current page: settings sits over تقدّمي, the reader over its origin. */
  const activeTab: TabView = isTabView(activeView)
    ? activeView
    : activeView === 'settings'
    ? 'progress'
    : readerOrigin;

  const scrollTabHome = (tab: TabView) => {
    const panel = panelRefs.current[tab];
    if (!panel) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const current = tab === 'stages' ? panel.querySelector<HTMLElement>('[data-current-hadith="true"]') : null;
    if (current) {
      const top = current.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
      panel.scrollTo({ top: Math.max(0, top - panel.clientHeight / 3), behavior: smooth ? 'smooth' : 'auto' });
    } else {
      panel.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    }
  };

  /** Tab bar: another tab opens it (keeping its scroll); the open tab again goes back to its top. */
  const handleSelectTab = (tab: TabView) => {
    tapLight();
    if (tab === activeView) scrollTabHome(tab);
    else navigateToView(tab);
  };

  const openReader = (hadithId: string | null) => {
    setSheetHadithId(null);
    if (isTabView(activeView)) setReaderOrigin(activeView);
    navigateToView('reader', hadithId);
  };

  const splashVisible = showIntro && !activeLesson && !activeFlashcardSession && !activeChainBoss;

  // Phone shell: save on hide; native background stops sound and recording; Android back.
  useNativeShell({
    onSave: () => void saver?.flush(),
    onBackground: () => {
      interruptVoicePlayback();
      setIsVoiceActive(false);
      setLifecyclePaused(true);
      suspendFajrAmbience();
      suspendSoundEffects();
      emitAppBackground();
      void syncReminders(progress, sessionContext());
    },
    onResume: () => {
      emitAppForeground();
      void refreshDeviceSilent();
      // Back from the system settings, or another day / time zone: refresh both.
      void getReminderPermission().then(setReminderPermission);
      void syncReminders(progress, sessionContext());
    },
    onBack: () => {
      const action = resolveBackAction({
        introShown: Boolean(splashVisible),
        sheetOpen: hasOpenSheet(),
        playerOpen: Boolean(activeFlashcardSession || activeLesson || activeChainBoss),
        view: activeView,
      });
      if (action === 'exit') return 'exit';
      if (action === 'skip_intro') setShowIntro(false);
      else if (action === 'close_sheet') closeTopSheet();
      // A player closes like its ✕ button (rated cards are already saved).
      else if (action === 'close_player') navigateToView(isTabView(activeView) ? activeView : 'stages');
      else if (action === 'settings_to_progress') navigateToView('progress');
      else if (action === 'reader_back') navigateToView(readerOrigin);
      else navigateToView('stages');
      return 'handled';
    },
  });

  const openFlashcardSession = (session: { items: DailySessionItem[]; isExtraPractice: boolean; isRepeat?: boolean }) => {
    setHasUserInteracted(true);
    practiceStartRef.current ??= progress;
    setSheetHadithId(null);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveLesson(null);
    setActiveChainBoss(null);
    setActiveView('stages');
    if (typeof window !== 'undefined' && window.location.hash !== '#/stages') {
      window.history.replaceState(null, '', '#/stages');
    }
    setActiveFlashcardSession({ sessionKey: Date.now(), ...session });
  };

  const handleStartDailySession = (allowExtraPractice = false) => {
    const summary = getDailySessionSummaryForProgress(progress, allowExtraPractice, sessionContext());
    openFlashcardSession({
      items: summary.items,
      isExtraPractice: allowExtraPractice && summary.dueCount === 0 && summary.newCount === 0,
    });
  };

  /** «تابع الحفظ» never opens an empty session: today's work, else the whole recitation, else extra practice. */
  const handleContinue = () => {
    const workToday = getDailySessionSummaryForProgress(progress, false, sessionContext()).items.length > 0;
    const whole = workToday ? null : getWholeRecitationDue(progress, sessionContext());
    if (whole) handleStartChainBoss(whole);
    else handleStartDailySession(!workToday);
  };

  const handleRepeatHadith = (hadithId: string) => {
    openFlashcardSession({
      items: getRepeatItemsForProgress(progress, hadithId, sessionContext()),
      isExtraPractice: false,
      isRepeat: true,
    });
  };

  /** After joining the circle only: the recalls that this change of the progress gave points for. */
  const tellCircle = (record: (prev: UserProgress) => UserProgress, recalls: PassageRecalls) => {
    if (!circleProfile()) return;
    const before = progressRef.current;
    void sendToCircle(eventsBetween(before, record(before), recalls, Date.now()));
  };

  const handleRateFlashcard = (
    cardId: string,
    rating: FlashcardRating,
    telemetry?: SilentConfidenceTelemetry,
    recitation?: FlashcardRecitationSummary
  ) => {
    const todayIso = getLocalDateIso();
    const { isRepeat, isExtraPractice } = activeFlashcardSession ?? {};
    const record = (prev: UserProgress) =>
      isRepeat
        ? recordRepeatRating(prev, todayIso)
        : recordFlashcardRating(prev, cardId, rating, todayIso, telemetry, recitation, { givesPoints: !isExtraPractice });
    tellCircle(record, [{ cardId, rating, receipt: recitation?.receipt }]);
    updateProgress(record);
  };

  /** Only the session of the day gives points for finishing it. */
  const handleFlashcardSessionFinished = () => {
    if (activeFlashcardSession?.isRepeat || activeFlashcardSession?.isExtraPractice) return;
    const record = (prev: UserProgress) => recordDailySessionFinished(prev, getLocalDateIso());
    tellCircle(record, []);
    updateProgress(record);
  };

  const handleStartChainBoss = (hadithId: string = JIBRIL_HADITH_ID) => {
    setHasUserInteracted(true);
    practiceStartRef.current ??= progress;
    setSheetHadithId(null);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveLesson(null);
    setActiveFlashcardSession(null);
    setActiveChainBoss(hadithId);
    setActiveView('stages');
    if (typeof window !== 'undefined' && window.location.hash !== '#/stages') {
      window.history.replaceState(null, '', '#/stages');
    }
  };

  const handleChainBossComplete = (fluencyPct: number, recalls: PassageRecalls) => {
    const todayIso = getLocalDateIso();
    const hadithId = activeChainBoss ?? JIBRIL_HADITH_ID;
    const record = (prev: UserProgress) => recordChainBossCompletion(prev, fluencyPct, todayIso, hadithId, recalls);
    tellCircle(record, recalls);
    updateProgress(record);
  };

  const handleStartStage = (
    stage: HadithStage,
    skipPreview = false,
    tier: MnemonicTier = 1,
    progressOverride?: UserProgress
  ) => {
    setHasUserInteracted(true);
    practiceStartRef.current ??= progress;
    setSheetHadithId(null);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveFlashcardSession(null);
    setActiveView('stages');
    if (typeof window !== 'undefined' && window.location.hash !== '#/stages') {
      window.history.replaceState(null, '', '#/stages');
    }
    const sourceProgress = progressOverride ?? progress;
    setActiveLesson({
      stage,
      tier,
      skipPreview: skipPreview || tier > 1,
      scheduledExercises: getDueScheduledExercises(sourceProgress, stage),
    });
  };

  const handleStartReinforcement = () => {
    const drillStage = buildReinforcementDrillStage(progress, HADITH_STAGES);
    setHasUserInteracted(true);
    practiceStartRef.current ??= progress;
    setSheetHadithId(null);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveFlashcardSession(null);
    setActiveView('stages');
    if (typeof window !== 'undefined' && window.location.hash !== '#/stages') {
      window.history.replaceState(null, '', '#/stages');
    }
    setActiveLesson({
      stage: drillStage,
      skipPreview: true,
      scheduledExercises: [],
    });
  };

  const handleLessonComplete = (session: LessonSessionState) => {
    if (!activeLesson) return;
    const todayIso = getLocalDateIso();
    updateProgress((prev) =>
      recordStageCompletion(prev, activeLesson.stage, session, todayIso)
    );
  };

  const handleTierComplete = (evaluation: MnemonicTierEvaluation) => {
    if (!activeLesson) return;
    const todayIso = getLocalDateIso();
    updateProgress((prev) =>
      recordPassageTierCompletion(prev, activeLesson.stage, evaluation, todayIso)
    );
  };

  const handleToggleSound = () => {
    setHasUserInteracted(true);
    setProgress((prev) => {
      if (prev.soundEnabled) {
        stopVoicePlayback();
        setIsVoiceActive(false);
      }
      return { ...prev, soundEnabled: !prev.soundEnabled };
    });
  };

  const handleToggleAutoRead = () => {
    setHasUserInteracted(true);
    setProgress((prev) => ({ ...prev, autoReadVoice: !prev.autoReadVoice }));
  };

  const handleToggleFajrAmbience = () => {
    setHasUserInteracted(true);
    setProgress((prev) => ({
      ...prev,
      fajrAmbienceEnabled: !prev.fajrAmbienceEnabled,
    }));
  };

  const handleToggleTashkeel = () => {
    setProgress((prev) => ({
      ...prev,
      tashkeelEnabled: !prev.tashkeelEnabled,
    }));
  };

  const handleToggleCharacters = () => {
    setProgress((prev) => ({ ...prev, charactersEnabled: !prev.charactersEnabled }));
  };

  const handleToggleTypingChallenge = () => {
    setProgress((prev) => ({
      ...prev,
      typingChallengeEnabled: !prev.typingChallengeEnabled,
    }));
  };

  const handleAdvanceDay = () => {
    // Dev builds only (the button is hidden in production).
    updateProgress((prev) => advanceDevDayOffset(prev, 1));
  };

  const handleSelectDailyNewCards = (dailyNewCards: DailyNewCardsLimit) => {
    setProgress((prev) => ({ ...prev, dailyNewCards }));
  };

  const handleSelectVoice = (voiceName: VoiceId) => {
    setHasUserInteracted(true);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setProgress((prev) => ({ ...prev, voiceName }));
  };

  const handleSelectVoiceSource = (voiceSource: VoiceSource) => {
    setHasUserInteracted(true);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setProgress((prev) => ({ ...prev, voiceSource }));
  };

  const stopPractice = () => {
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveFlashcardSession(null);
    setActiveLesson(null);
    setActiveChainBoss(null);
  };

  /** An import happened since the app started: Settings offers to undo it. */
  const [canUndoImport, setCanUndoImport] = useState(false);
  const [backupStorage] = useState(() => startup?.storage ?? webAdapter());

  const handleExportBackup = async () => {
    const now = new Date();
    const result = await exportBackupFile(backupFileName(now), createBackup(progressRef.current, now));
    if (result === 'done') setProgress((prev) => ({ ...prev, lastBackupAt: getLocalDateIso(now) }));
    return result;
  };

  /** Replaces the progress, only once the current one is safely kept. */
  const handleImportBackup = async (imported: UserProgress) => {
    if (!(await keepUndoCopy(backupStorage, progressRef.current))) return false;
    stopPractice();
    setProgress(imported);
    setCanUndoImport(true);
    return true;
  };

  const handleUndoImport = (previous: UserProgress) => {
    stopPractice();
    setProgress(previous);
    setCanUndoImport(false);
  };

  const handleResetProgress = () => {
    stopPractice();
    setProgress((prev) =>
      createFreshProgress(loadOptions(), {
      soundEnabled: prev.soundEnabled,
      autoReadVoice: prev.autoReadVoice,
      voiceName: prev.voiceName,
      voiceSource: prev.voiceSource,
      fajrAmbienceEnabled: prev.fajrAmbienceEnabled,
      tashkeelEnabled: prev.tashkeelEnabled,
      charactersEnabled: prev.charactersEnabled,
      dailyNewCards: prev.dailyNewCards,
      onboardingCompletedAt: prev.onboardingCompletedAt,
      reminder: prev.reminder,
      lastBackupAt: prev.lastBackupAt,
    }));
  };

  useEffect(() => {
    setProgress((prev) =>
      prev.streakFreezeNoticeShownFor === prev.streakFreezeUsedFor
        ? prev
        : { ...prev, streakFreezeNoticeShownFor: prev.streakFreezeUsedFor }
    );
  }, []);

  const handleCompleteOnboarding = (dailyNewCards: DailyNewCardsLimit) => {
    setHasUserInteracted(true);
    const reminder = isNativeApp() ? onboardingReminder : progress.reminder;
    setProgress((prev) => ({
      ...prev,
      dailyNewCards,
      reminder,
      onboardingCompletedAt: getLocalDateIso(),
      goalNoticePending: false,
    }));
    navigateToView('stages');
    // The learner just picked a time: ask for notifications now (never on launch).
    if (reminder.enabled) void requestReminderPermission().then(afterPermissionRequest);
  };

  /** After a permission prompt: update Settings' notice and schedule if now allowed. */
  const afterPermissionRequest = (permission: ReminderPermission) => {
    setReminderPermission(permission);
    if (permission === 'granted') void syncReminders(progressRef.current, sessionContext());
  };

  const handleReminderChange = (next: ReminderSettings) => {
    setProgress((prev) => ({ ...prev, reminder: next }));
    if (next.enabled) void requestReminderPermission().then(afterPermissionRequest);
  };

  const handleFixReminderPermission = () => {
    if (reminderPermission === 'prompt') void requestReminderPermission().then(afterPermissionRequest);
    else void openReminderSettings();
  };

  // Tapping a reminder opens today's session, or the path when nothing is left (§4).
  const openFromReminderRef = useRef<() => void>(() => {});
  openFromReminderRef.current = () => {
    if (activeLesson || activeFlashcardSession || activeChainBoss) return; // already practising
    setShowIntro(false);
    const summary = getDailySessionSummaryForProgress(progress, false, sessionContext());
    if (summary.items.length > 0) handleStartDailySession(false);
    else navigateToView('stages');
  };
  useEffect(() => onReminderTap(() => openFromReminderRef.current()), []);

  const dismissGoalNotice = () => setProgress((prev) => ({ ...prev, goalNoticePending: false }));

  const toastOverlay =
    freezeToast && !splashVisible ? (
      <Toast
        testId="streak-freeze-toast"
        message="استُخدم يوم الحماية للحفاظ على سلسلتك"
        onClose={() => setFreezeToast(false)}
      />
    ) : null;

  const splashOverlay =
    showIntro && !activeLesson && !activeFlashcardSession && !activeChainBoss ? (
      <IntroHadithSplash
        soundEnabled={progress.soundEnabled}
        withHadith={introHadithDue}
        onUserInteraction={() => setHasUserInteracted(true)}
        onFinish={() => setShowIntro(false)}
      />
    ) : null;

  if (activeChainBoss) {
    return (
      <>
        <ChainBossPlayer
          progress={progress}
          hadithId={activeChainBoss}
          onComplete={handleChainBossComplete}
          onVoiceActivityChange={setIsVoiceActive}
          onRecitationRecordingChange={setIsRecitationRecording}
          onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
          onExit={() => navigateToView('stages')}
        />
        {splashOverlay}
        {toastOverlay}
      </>
    );
  }

  if (activeFlashcardSession) {
    const mastery = computeHadithMasteryMetrics(progress, HADITH_STAGES);
    return (
      <>
        <FlashcardSessionPlayer
          key={activeFlashcardSession.sessionKey}
          progress={progress}
          initialItems={activeFlashcardSession.items}
          isExtraPractice={activeFlashcardSession.isExtraPractice}
          isRepeat={activeFlashcardSession.isRepeat}
          onRateCard={handleRateFlashcard}
          onFinished={handleFlashcardSessionFinished}
          currentHadithRequirement={getCurrentHadithRequirement(progress, sessionContext())}
          onStartChainBoss={handleStartChainBoss}
          onVoiceActivityChange={setIsVoiceActive}
          onRecitationRecordingChange={setIsRecitationRecording}
          onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
          onOpenTypingChallenge={() =>
            handleStartStage(mastery.recommendedStage, mastery.recommendedTier > 1, mastery.recommendedTier)
          }
          onExit={() => navigateToView('stages')}
        />
        {splashOverlay}
        {toastOverlay}
      </>
    );
  }

  if (activeLesson) {
    const isReinforcement = activeLesson.stage.id.startsWith('reinforcement-');
    const nextStage = isReinforcement
      ? null
      : HADITH_STAGES.find((s) => s.order === activeLesson.stage.order + 1) ?? null;
    const hadithMastery = computeHadithMasteryMetrics(progress, HADITH_STAGES);

    return (
      <>
        {activeLesson.tier !== undefined ? (
          <TypingChallenge
            key={`${activeLesson.stage.id}-t${activeLesson.tier}`}
            stage={activeLesson.stage}
            nextStage={nextStage}
            tier={activeLesson.tier}
            soundEnabled={progress.soundEnabled}
            autoReadVoice={progress.autoReadVoice}
            tashkeelEnabled={progress.tashkeelEnabled}
            charactersEnabled={progress.charactersEnabled}
            voiceName={progress.voiceName}
            voiceSource={progress.voiceSource}
            onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
            onVoiceActivityChange={setIsVoiceActive}
            onCompleteTier={handleTierComplete}
            onLaunchTier={(tier) => handleStartStage(activeLesson.stage, tier > 1, tier)}
            onNextStage={() => (nextStage ? handleStartStage(nextStage, false, 1) : navigateToView('stages'))}
            onOpenReader={() => openReader(null)}
            onExit={() => navigateToView('stages')}
          />
        ) : (
          <LessonPlayer
            key={activeLesson.stage.id}
            stage={activeLesson.stage}
            nextStage={nextStage}
            skipPreview={activeLesson.skipPreview}
            scheduledExercises={activeLesson.scheduledExercises}
            hadithMastery={hadithMastery}
            soundEnabled={progress.soundEnabled}
            autoReadVoice={progress.autoReadVoice}
            fajrAmbienceEnabled={progress.fajrAmbienceEnabled}
            tashkeelEnabled={progress.tashkeelEnabled}
            voiceName={progress.voiceName}
            voiceSource={progress.voiceSource}
            onToggleAutoRead={handleToggleAutoRead}
            onToggleFajrAmbience={handleToggleFajrAmbience}
            onToggleTashkeel={handleToggleTashkeel}
            onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
            onVoiceActivityChange={setIsVoiceActive}
            onNextStage={() => {
              if (nextStage) {
                handleStartStage(nextStage, false, 1);
              } else {
                navigateToView('stages');
              }
            }}
            onStartReinforcement={handleStartReinforcement}
            onOpenStages={() => navigateToView('stages')}
            onOpenSettings={() => navigateToView('settings')}
            onOpenReader={() => openReader(null)}
            onComplete={handleLessonComplete}
            onExit={() => navigateToView('stages')}
          />
        )}
        {splashOverlay}
        {toastOverlay}
      </>
    );
  }

  // First launch (Phase 4 §1): the daily goal, once, after the intro splash.
  if (progress.onboardingCompletedAt === null && !showIntro && !activeLesson && !activeFlashcardSession) {
    return (
      <DailyGoalOnboarding
        initialGoal={progress.dailyNewCards}
        charactersEnabled={progress.charactersEnabled}
        reminder={isNativeApp() ? { value: onboardingReminder, onChange: setOnboardingReminder } : undefined}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  const ctx = sessionContext();
  const pathNodes = buildHadithPathNodes(progress, ctx);
  const sheetNode = sheetHadithId ? pathNodes.find((n) => n.hadith.id === sheetHadithId) ?? null : null;
  const pageOpen = activeView === 'settings' || activeView === 'reader';

  const tabPanel = (tab: TabView, content: React.ReactNode) => (
    <div
      ref={(el) => {
        panelRefs.current[tab] = el;
      }}
      id={tabPanelId(tab)}
      role="tabpanel"
      aria-labelledby={`tab-${tab}`}
      className={`ui-panel ${tab === 'stages' ? '' : 'tb-fade'}`}
      data-active={tab === activeTab}
      inert={tab !== activeTab || pageOpen}
    >
      {content}
    </div>
  );

  return (
    <div className="ui-shell" dir="rtl">
      <div className="ui-panels" data-testid="tab-panels">
        <div className="tb-sky" data-on={activeTab !== 'stages'} aria-hidden="true">
          <SessionSky dawn={TABS_DAWN} calm still={activeTab === 'stages' || pageOpen} />
        </div>
        {tabPanel(
          'stages',
          <PathScreen
            progress={progress}
            sessionContext={ctx}
            nodes={pathNodes}
            active={activeView === 'stages'}
            onStartDailySession={handleStartDailySession}
            onStartChainBoss={handleStartChainBoss}
            onOpenHadith={setSheetHadithId}
            onOpenProgress={() => navigateToView('progress')}
            milestone={milestone}
            onMilestoneSeen={() => setMilestone(null)}
            goalNotice={
              progress.goalNoticePending
                ? {
                    // Reminders exist only in the native app (Phase 4 §4).
                    text: isNativeApp() ? 'جديد: اختر هدفك اليومي وفعّل التذكير' : 'جديد: اختر هدفك اليومي',
                    onOpen: () => {
                      dismissGoalNotice();
                      navigateToView('settings');
                    },
                    onDismiss: dismissGoalNotice,
                  }
                : null
            }
          />
        )}
        {tabPanel('hadiths', <HadithsTab nodes={pathNodes} onOpenHadith={setSheetHadithId} />)}
        {tabPanel(
          'circle',
          <CircleTab
            active={activeView === 'circle' && !splashVisible}
            charactersEnabled={progress.charactersEnabled}
            known={() => knownPassages(progress, getScheduleDay(progress, getLocalDateIso()))}
            onStartSession={
              getDailySessionSummaryForProgress(progress, false, ctx).items.length > 0 || getWholeRecitationDue(progress, ctx)
                ? handleContinue
                : null
            }
          />
        )}
        {tabPanel(
          'progress',
          <ProgressTab
            active={activeView === 'progress'}
            progress={progress}
            nodes={pathNodes}
            sessionContext={ctx}
            onOpenSettings={() => navigateToView('settings')}
          />
        )}
      </div>

      <div inert={pageOpen}>
        <TabBar active={activeTab} onSelect={handleSelectTab} />
      </div>

      <PushPage
        open={activeView === 'settings'}
        label="الإعدادات"
        title="الإعدادات"
        testId="settings-page"
        onBack={() => navigateToView('progress')}
        returnFocusTo='[data-testid="open-settings"]'
      >
        <SettingsView
          progress={progress}
          onToggleSound={handleToggleSound}
          onToggleAutoRead={handleToggleAutoRead}
          onToggleFajrAmbience={handleToggleFajrAmbience}
          onToggleTashkeel={handleToggleTashkeel}
          onToggleCharacters={handleToggleCharacters}
          onToggleTypingChallenge={handleToggleTypingChallenge}
          onAdvanceDay={handleAdvanceDay}
          onSelectDailyNewCards={handleSelectDailyNewCards}
          onSelectVoice={handleSelectVoice}
          onSelectVoiceSource={handleSelectVoiceSource}
          onResetProgress={handleResetProgress}
          backup={{
            canUndo: canUndoImport,
            onExport: handleExportBackup,
            onImport: handleImportBackup,
            readUndoCopy: () => readUndoCopy(backupStorage, loadOptions()),
            onUndo: handleUndoImport,
          }}
          reminder={
            isNativeApp()
              ? {
                  permission: reminderPermission,
                  onChange: handleReminderChange,
                  onFixPermission: handleFixReminderPermission,
                }
              : null
          }
        />
      </PushPage>

      <PushPage open={activeView === 'reader'} label="نص الحديث" testId="reader-page">
        <FullHadithView
          progress={progress}
          onToggleTashkeel={handleToggleTashkeel}
          onVoiceActivityChange={setIsVoiceActive}
          onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
          onBackToPath={() => navigateToView(readerOrigin)}
          hadithId={readerHadithId ?? JIBRIL_HADITH_ID}
        />
      </PushPage>

      <HadithSheet
        node={sheetNode}
        progress={progress}
        sessionContext={ctx}
        onClose={() => setSheetHadithId(null)}
        onContinue={handleContinue}
        onRepeat={handleRepeatHadith}
        onOpenReader={(id) => openReader(id)}
        onStartChainBoss={handleStartChainBoss}
        onStartTypingChallenge={(stage, tier) => handleStartStage(stage, tier > 1, tier)}
      />

      {splashOverlay}
      {toastOverlay}
    </div>
  );
}

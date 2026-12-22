import { useEffect, useRef, useState } from 'react';
import { HADITH_STAGES, HadithStage } from './data/hadithJibril';
import {
  advanceDevDayOffset,
  getActiveStage,
  getDueScheduledExercises,
  LessonSessionState,
  type DailyNewCardsLimit,
  recordChainBossCompletion,
  recordFlashcardRating,
  recordPassageTierCompletion,
  recordStageCompletion,
  UserProgress,
} from './logic/lessonEngine';
import {
  type DailySessionItem,
  type FlashcardRating,
  type FlashcardRecitationSummary,
  type SilentConfidenceTelemetry,
} from './logic/flashcardEngine';
import type { MnemonicTier, MnemonicTierEvaluation } from './logic/mnemonicEngine';
import { getLocalDateIso } from './logic/dates';
import type { VoiceId, VoiceSource } from './logic/speechPrompt';
import { stopFajrAmbience, syncFajrAmbience } from './utils/fajrAmbience';
import { attachGlobalButtonHoverSounds } from './utils/hoverSoundListener';
import { stopVoicePlayback } from './utils/voicePlayer';
import { requestDesktopFullscreen } from './utils/fullscreen';
import {
  getHashForView,
  parseAppViewFromHash,
  parseInitialAppView,
  parseReaderHadithId,
  type AppView,
} from './logic/viewRouting';
import { TopBar } from './components/TopBar';
import { FullScreenHeroMenu } from './components/FullScreenHeroMenu';
import { SettingsView } from './components/SettingsView';
import { MemorizationPath } from './components/MemorizationPath';
import { FullHadithView } from './components/FullHadithView';
import { LessonPlayer } from './components/LessonPlayer';
import { FlashcardSessionPlayer } from './components/FlashcardSessionPlayer';
import { ChainBossPlayer } from './components/ChainBossPlayer';
import { IntroHadithSplash } from './components/IntroHadithSplash';
import { LearningCloudBackdrop } from './components/LearningCloudBackdrop';
import {
  applyProgressionRules,
  buildReinforcementDrillStage,
  computeHadithMasteryMetrics,
  createProgressionContext,
  getCurrentHadithRequirement,
  getDailySessionSummaryForProgress,
  toArabicDigits,
  type SessionContext,
} from './logic/manuscriptMap';
import { createFreshProgress, loadProgress, saveProgress, type LoadOptions } from './logic/progressStorage';
import { CLIENT_CONTENT_OPTIONS } from './content/clientContent';
import { JIBRIL_HADITH_ID } from './content/registry';

/** Content of this build (drafts in dev only) and the learner's local "today". */
function sessionContext(): SessionContext {
  return { contentOptions: CLIENT_CONTENT_OPTIONS, todayIso: getLocalDateIso() };
}

function loadOptions(): LoadOptions {
  const todayIso = getLocalDateIso();
  return {
    todayIso,
    // The "simulate next day" offset exists only in dev builds.
    allowDayOffset: Boolean(import.meta.env?.DEV),
    progression: createProgressionContext({ contentOptions: CLIENT_CONTENT_OPTIONS, todayIso }),
  };
}

/** Progress v5 (migrating v4 once if needed). Bad data never crashes the app. */
function loadSavedProgress(): UserProgress {
  const storage =
    typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : { getItem: () => null, setItem: () => {} };
  return loadProgress(storage, loadOptions()).progress;
}

export default function App() {
  const [progress, setProgress] = useState<UserProgress>(() => loadSavedProgress());
  const [activeView, setActiveView] = useState<AppView>(() =>
    typeof window !== 'undefined'
      ? parseInitialAppView(window.location.hash, window.location.pathname)
      : 'hero'
  );
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isRecitationRecording, setIsRecitationRecording] = useState(false);
  const [hasUserInteracted, setHasUserInteracted] = useState(false);
  const [activeFlashcardSession, setActiveFlashcardSession] = useState<{
    sessionKey: number;
    items: DailySessionItem[];
    isExtraPractice: boolean;
  } | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const saved = loadSavedProgress();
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
    return true;
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      saveProgress(window.localStorage, progress);
    }
  }, [progress]);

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

  const soundEnabledRef = useRef(progress.soundEnabled);
  soundEnabledRef.current = progress.soundEnabled;

  // Global tactile hover sound on all buttons (richer shimmer on Start buttons)
  useEffect(() => {
    return attachGlobalButtonHoverSounds(() => soundEnabledRef.current);
  }, []);

  // Safely attempt desktop fullscreen on the user's very first pointer click anywhere
  useEffect(() => {
    const onFirstClick = () => {
      setHasUserInteracted(true);
      requestDesktopFullscreen();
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

  // Keep Fajr study ambience synced with sound settings and voice ducking
  useEffect(() => {
    if (!hasUserInteracted) return;
    syncFajrAmbience({
      soundEnabled: progress.soundEnabled,
      fajrAmbienceEnabled: progress.fajrAmbienceEnabled,
      isVoiceActive,
      isRecording: isRecitationRecording,
    });
  }, [
    hasUserInteracted,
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

  const activeStage = getActiveStage(progress.completedStageIds);

  const navigateToView = (view: AppView, readerId: string | null = null) => {
    setHasUserInteracted(true);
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
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleStartDailySession = (allowExtraPractice = false) => {
    setHasUserInteracted(true);
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveLesson(null);
    setActiveChainBoss(null);
    setActiveView('stages');
    if (typeof window !== 'undefined' && window.location.hash !== '#/stages') {
      window.history.replaceState(null, '', '#/stages');
    }
    const summary = getDailySessionSummaryForProgress(progress, allowExtraPractice, sessionContext());
    setActiveFlashcardSession({
      sessionKey: Date.now(),
      items: summary.items,
      isExtraPractice: allowExtraPractice && summary.dueCount === 0 && summary.newCount === 0,
    });
  };

  const handleRateFlashcard = (
    cardId: string,
    rating: FlashcardRating,
    telemetry?: SilentConfidenceTelemetry,
    recitation?: FlashcardRecitationSummary
  ) => {
    const todayIso = getLocalDateIso();
    updateProgress((prev) =>
      recordFlashcardRating(prev, cardId, rating, todayIso, telemetry, recitation)
    );
  };

  const handleStartChainBoss = (hadithId: string = JIBRIL_HADITH_ID) => {
    setHasUserInteracted(true);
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

  const handleChainBossComplete = (fluencyPct: number) => {
    const todayIso = getLocalDateIso();
    const hadithId = activeChainBoss ?? JIBRIL_HADITH_ID;
    updateProgress((prev) => recordChainBossCompletion(prev, fluencyPct, todayIso, hadithId));
  };

  const handleStartStage = (
    stage: HadithStage,
    skipPreview = false,
    tier: MnemonicTier = 1,
    progressOverride?: UserProgress
  ) => {
    setHasUserInteracted(true);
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

  const handleResetProgress = () => {
    stopVoicePlayback();
    setIsVoiceActive(false);
    setActiveFlashcardSession(null);
    setActiveLesson(null);
    setActiveChainBoss(null);
    setProgress((prev) =>
      createFreshProgress(loadOptions(), {
      soundEnabled: prev.soundEnabled,
      autoReadVoice: prev.autoReadVoice,
      voiceName: prev.voiceName,
      voiceSource: prev.voiceSource,
      fajrAmbienceEnabled: prev.fajrAmbienceEnabled,
      tashkeelEnabled: prev.tashkeelEnabled,
      dailyNewCards: prev.dailyNewCards,
    }));
  };

  const splashOverlay =
    showIntro && !activeLesson && !activeFlashcardSession && !activeChainBoss ? (
      <IntroHadithSplash
        soundEnabled={progress.soundEnabled}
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
          onRateCard={handleRateFlashcard}
          currentHadithRequirement={getCurrentHadithRequirement(progress, sessionContext())}
          onVoiceActivityChange={setIsVoiceActive}
          onRecitationRecordingChange={setIsRecitationRecording}
          onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
          onOpenTypingChallenge={() =>
            handleStartStage(mastery.recommendedStage, mastery.recommendedTier > 1, mastery.recommendedTier)
          }
          onExit={() => navigateToView('stages')}
        />
        {splashOverlay}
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
        <LessonPlayer
          key={`${activeLesson.stage.id}-t${activeLesson.tier ?? 'legacy'}`}
          stage={activeLesson.stage}
          nextStage={nextStage}
          mnemonicTier={activeLesson.tier}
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
          onLaunchTier={(nextTier) => {
            handleStartStage(activeLesson.stage, nextTier > 1, nextTier);
          }}
          onStartReinforcement={handleStartReinforcement}
          onOpenStages={() => navigateToView('stages')}
          onOpenSettings={() => navigateToView('settings')}
          onOpenReader={() => navigateToView('reader')}
          onComplete={handleLessonComplete}
          onCompleteTier={handleTierComplete}
          onExit={() => navigateToView('stages')}
        />
        {splashOverlay}
      </>
    );
  }

  if (activeView === 'hero') {
    const hasStarted =
      Object.keys(progress.flashcardStates ?? {}).length > 0 ||
      progress.completedStageIds.length > 0;
    return (
      <>
        <FullScreenHeroMenu
          hasStarted={hasStarted}
          soundEnabled={progress.soundEnabled}
          onStartLearning={() => navigateToView('stages')}
        />
        {splashOverlay}
      </>
    );
  }

  const isWindingStages = activeView === 'stages';

  return (
    <div
      className={`relative bg-[#14172b] text-[#faeccb] flex flex-col ${
        isWindingStages
          ? 'min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden manuscript-scroll'
          : 'min-h-screen'
      }`}
    >
      <LearningCloudBackdrop />
      <TopBar
        activeView={activeView}
        progress={progress}
        onNavigate={navigateToView}
      />

      <div
        className={`relative z-10 flex-1 ${
          isWindingStages ? 'flex flex-col min-h-0' : ''
        }`}
      >
        {activeView === 'stages' ? (
          <MemorizationPath
            progress={progress}
            sessionContext={sessionContext()}
            activeStage={activeStage}
            onStartDailySession={handleStartDailySession}
            onStartChainBoss={handleStartChainBoss}
            onOpenReader={(hadithId) => navigateToView('reader', hadithId)}
            onStartTypingChallenge={(stage, tier) =>
              handleStartStage(stage, tier > 1, tier)
            }
          />
        ) : activeView === 'settings' ? (
          <SettingsView
            progress={progress}
            onBackToLearn={() => navigateToView('stages')}
            onToggleSound={handleToggleSound}
            onToggleAutoRead={handleToggleAutoRead}
            onToggleFajrAmbience={handleToggleFajrAmbience}
            onToggleTashkeel={handleToggleTashkeel}
            onToggleTypingChallenge={handleToggleTypingChallenge}
            onAdvanceDay={handleAdvanceDay}
            onSelectDailyNewCards={handleSelectDailyNewCards}
            onSelectVoice={handleSelectVoice}
            onSelectVoiceSource={handleSelectVoiceSource}
            onResetProgress={handleResetProgress}
          />
        ) : (
          <FullHadithView
            progress={progress}
            onToggleTashkeel={handleToggleTashkeel}
            onVoiceActivityChange={setIsVoiceActive}
            onSwitchToFreeVoice={() => handleSelectVoiceSource('neural')}
            onBackToPath={() => navigateToView('stages')}
            hadithId={readerHadithId ?? JIBRIL_HADITH_ID}
            onPracticeStage={() => handleStartDailySession(false)}
          />
        )}
      </div>

      {!isWindingStages && (
        <footer className="relative z-10 border-t border-[#f2b857]/15 bg-[#181b30]/88 backdrop-blur-md mt-12">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#989ec2]">
            <span>hadithduo · منصة لحفظ الحديث النبوي بإتقان</span>
            <span>
              الحديث المختار: حديث جبريل عليه السلام ({toArabicDigits(HADITH_STAGES.length)} مراحل تفاعلية)
            </span>
          </div>
        </footer>
      )}
      {splashOverlay}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import { getCard, getChainBossLinks, getHadith, JIBRIL_HADITH_ID } from '../content/registry';
import type { ChainBossLink } from '../content/types';
import { HADITH_STAGES } from '../data/hadithJibril';
import { formatHadithText, isChainBossPass, type PassageRecalls, UserProgress } from '../logic/lessonEngine';
import { chainBossCue, chainBossResultCue, linkDescribesPerson, type ChainBossSituation } from '../logic/characterCues';
import { passagesPhrase } from '../logic/countedNouns';
import { computeHadithMasteryMetrics } from '../logic/manuscriptMap';
import { playSoundEffect } from '../utils/sound';
import {
  playArabicVoice,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { splitArabicWords } from '../logic/wordTimestamps';
import { isMicrophoneOn, type RecitationFlowStatus } from '../hooks/useRecitationFlow';
import { StepPips } from './puzzles/StepPips';
import type { Lamp } from './recite/LampRating';
import { OpeningPage, ReciteStep } from './recite/ReciteStep';
import { TrailBar, type StageFrame } from './recite/ReciteStage';
import { ResultStep } from './recite/ResultStep';
import { SessionEnd } from './recite/SessionEnd';
import {
  isChainRatingAllowed,
  lowerRecitationGrade,
  recitationGradeToChainRating,
  type RecitationAssessment,
} from '../logic/recitationScoring';
import { formatNumber } from '../logic/numbers';

interface ChainBossPlayerProps {
  /** Review-screen preview only: links and title of unsaved content (instead of the registry's). */
  previewContent?: { links: ChainBossLink[]; title: string } | null;
  /** Hadith whose Chain Boss links are recited (default: Jibril). */
  hadithId?: string | null;
  progress: UserProgress;
  onComplete: (fluencyPct: number, recalls: PassageRecalls) => void;
  onVoiceActivityChange?: (active: boolean) => void;
  /** True while the microphone is recording (used to mute the Fajr ambience). */
  onRecitationRecordingChange?: (recording: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onExit: () => void;
}

/** More links than this do not fit as stars beside the close button. */
const MAX_PIPS = 6;

type LinkFluencyRating = 'forgot' | 'hard' | 'fluent';

export const ChainBossPlayer: React.FC<ChainBossPlayerProps> = ({
  hadithId: hadithIdProp,
  previewContent = null,
  progress,
  onComplete,
  onVoiceActivityChange,
  onRecitationRecordingChange,
  onSwitchToFreeVoice,
  onExit,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  // Optional voice recitation for the current link (strictest attempt caps the rating).
  const [recitation, setRecitation] = useState<RecitationAssessment | null>(null);
  const [recitationCap, setRecitationCap] = useState<RecitationAssessment | null>(null);
  const [recitationStatus, setRecitationStatus] = useState<RecitationFlowStatus>('idle');
  const [recitationAttempt, setRecitationAttempt] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [ratingsByIndex, setRatingsByIndex] = useState<Record<number, LinkFluencyRating>>({});
  const [phase, setPhase] = useState<'reciting' | 'celebrate'>('reciting');
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [recorderNotice, setRecorderNotice] = useState(false);
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });

  const completionDispatchedRef = useRef(false);
  /** Each link's recall, for the points of its passages. */
  const recallsRef = useRef<Record<number, PassageRecalls>>({});
  /** The total when the recitation began: what it has gained since is shown at the end. */
  const [startXp] = useState(progress.xp);

  const hadithId = hadithIdProp ?? JIBRIL_HADITH_ID;
  const links = useMemo(
    () => previewContent?.links ?? getChainBossLinks(hadithId, CLIENT_CONTENT_OPTIONS),
    [hadithId, previewContent]
  );
  const currentLink = links[activeIndex] ?? links[0];

  const formatText = useCallback(
    (raw: string) => formatHadithText(raw, progress.tashkeelEnabled),
    [progress.tashkeelEnabled]
  );

  const stopAudio = useCallback(() => {
    stopVoicePlayback();
    setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
    onVoiceActivityChange?.(false);
  }, [onVoiceActivityChange]);

  useEffect(() => {
    return () => {
      stopVoicePlayback();
      onVoiceActivityChange?.(false);
    };
  }, [onVoiceActivityChange]);

  const handlePlayLinkVoice = useCallback(async () => {
    if (!currentLink || !progress.soundEnabled) return;
    await playArabicVoice({
      text: currentLink.text,
      keyId: `boss-p${currentLink.passageOrder}`,
      styleMode: 'hadith',
      voiceName: progress.voiceName,
      voiceSource: progress.voiceSource,
      requestTimestamps: false,
      onStateChange: (next) => {
        setVoiceState(next);
        onVoiceActivityChange?.(next.status === 'playing' || next.status === 'loading');
      },
    });
  }, [
    currentLink,
    progress.soundEnabled,
    progress.voiceName,
    progress.voiceSource,
    onVoiceActivityChange,
  ]);

  const handleRevealLink = () => {
    setRevealed(true);
  };

  const resetRecitation = () => {
    setRecitation(null);
    setRecitationCap(null);
    setRecitationAttempt((n) => n + 1);
  };

  const handleRecitationStatus = useCallback(
    (status: RecitationFlowStatus) => {
      setRecitationStatus(status);
      onRecitationRecordingChange?.(isMicrophoneOn(status));
      if (status === 'recording') {
        stopVoicePlayback();
        setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
        onVoiceActivityChange?.(false);
      }
    },
    [onRecitationRecordingChange, onVoiceActivityChange]
  );

  const handleRecitationAssessed = useCallback((assessment: RecitationAssessment) => {
    setRecitation(assessment);
    setRecitationCap((prev) =>
      prev && lowerRecitationGrade(prev.grade, assessment.grade) === prev.grade ? prev : assessment
    );
    setRevealed(true);
  }, []);

  const ratingCap = recitationCap?.grade ? recitationGradeToChainRating(recitationCap.grade) : null;

  const handleRateLink = (rating: LinkFluencyRating) => {
    if (!isChainRatingAllowed(rating, ratingCap)) return;
    stopAudio();

    if (rating === 'forgot') {
      playSoundEffect('wrong', progress.soundEnabled);
      setRatingsByIndex((prev) => ({ ...prev, [activeIndex]: 'forgot' }));
      setRevealed(false);
      resetRecitation(); // a fresh attempt at the same link
      return;
    }

    if (rating === 'fluent') playSoundEffect('correct', progress.soundEnabled);
    const nextRatings: Record<number, LinkFluencyRating> = {
      ...ratingsByIndex,
      [activeIndex]:
        ratingsByIndex[activeIndex] === 'forgot' && rating === 'fluent'
          ? 'hard'
          : rating,
    };
    setRatingsByIndex(nextRatings);
    recallsRef.current[activeIndex] = currentLink.cardIds.map((cardId) => ({
      cardId,
      rating: rating === 'fluent' ? 'good' : 'hard',
      voiceScore: recitationCap?.grade ? recitationCap.score : undefined,
      receipt: recitationCap?.receipt,
      forgotten: ratingsByIndex[activeIndex] === 'forgot',
    }));

    if (activeIndex + 1 >= links.length) {
      const scoreSum = links.reduce((sum, _, idx) => {
        const r = nextRatings[idx];
        if (r === 'fluent') return sum + 100;
        if (r === 'hard') return sum + 78;
        return sum + 70;
      }, 0);
      const finalFluencyPct = Math.max(
        75,
        Math.round(scoreSum / links.length)
      );
      if (!completionDispatchedRef.current) {
        completionDispatchedRef.current = true;
        onComplete(finalFluencyPct, Object.values(recallsRef.current).flat());
      }
      setFinalScore(finalFluencyPct);
      playSoundEffect('complete', progress.soundEnabled);
      setPhase('celebrate');
      return;
    }

    setRevealed(false);
    resetRecitation();
    setActiveIndex((prev) => prev + 1);
  };

  const masteryAfter = useMemo(
    () =>
      computeHadithMasteryMetrics(progress, HADITH_STAGES, {
        hadithId,
        contentOptions: CLIENT_CONTENT_OPTIONS,
      }),
    [progress, hadithId]
  );
  const hadithTitle = previewContent?.title ?? getHadith(hadithId, CLIENT_CONTENT_OPTIONS)?.title ?? '';

  if (phase === 'celebrate') {
    return (
      <SessionEnd
        testId="chain-boss-celebration"
        title="أتممتَ التسميع المتصل!"
        stars={links.length}
        summary={`${hadithTitle}: ${passagesPhrase(links.length)}`}
        points={progress.xp - startXp}
        bars={[
          { label: 'الدقة', value: masteryAfter.accuracyPct },
          { label: 'الرسوخ', value: masteryAfter.retentionPct },
          { label: 'الإتقان', value: masteryAfter.masteryPct, testId: 'chain-boss-final-mastery' },
        ]}
        charactersEnabled={progress.charactersEnabled}
        lantern={chainBossResultCue(isChainBossPass(finalScore ?? 0))}
        lanternTestId="chain-boss-lantern"
        button={{ testId: 'chain-boss-finish-btn', onClick: onExit }}
      />
    );
  }

  const isVoicePlaying = voiceState.status === 'playing';
  const [position, total] = [formatNumber(activeIndex + 1), formatNumber(links.length)];
  const frame: StageFrame = {
    testId: 'chain-boss-view',
    dawn: 5 / 6,
    exit: {
      testId: 'chain-boss-exit-btn',
      label: 'إغلاق التسميع المتصل',
      onExit: () => {
        stopAudio();
        onExit();
      },
    },
    trail:
      links.length <= MAX_PIPS ? (
        <StepPips labels={links.map((link) => link.title)} done={activeIndex + (revealed ? 1 : 0)} current={activeIndex} />
      ) : (
        <TrailBar value={activeIndex + (revealed ? 1 : 0)} max={links.length} label="التقدّم في الحديث" />
      ),
    count: { text: `${position}/${total}`, label: `المقطع ${position} من ${total}` },
    data: { 'data-testid': 'chain-boss-active-card' },
  };
  const situation: ChainBossSituation = {
    hadithId,
    linkOrder: currentLink.passageOrder,
    describesPerson: linkDescribesPerson(currentLink.cardIds, (cardId) => getCard(cardId, CLIENT_CONTENT_OPTIONS)?.describesPerson),
    revealed,
    recorder: recitationStatus,
    recorderNotice,
    grade: revealed && recitation?.status === 'graded' ? recitation.grade : null,
    attempt: recitationAttempt,
  };
  const cueOf = (memory: Parameters<typeof chainBossCue>[1]) => chainBossCue(situation, memory);
  const words = splitArabicWords(formatText(currentLink.text));
  const visitKey = `${currentLink.passageOrder}-${recitationAttempt}`;

  if (revealed) {
    const lamp = (id: LinkFluencyRating, art: Lamp['art'], label: string, note: string): Lamp => ({
      id,
      art,
      label,
      note,
      testId: `chain-rate-${id}`,
      allowed: isChainRatingAllowed(id, ratingCap),
      suggested: ratingCap === id,
      answers: id !== 'hard' || activeIndex + 1 >= links.length,
    });
    return (
      <ResultStep
        key={`result-${visitKey}`}
        frame={frame}
        assessment={recitation}
        words={words}
        formatText={formatText}
        plainTestIds={{ page: 'chain-boss-revealed-panel' }}
        voice={{
          loading: voiceState.status === 'loading',
          playing: isVoicePlaying,
          error: voiceState.errorMessage,
          onToggle: () => (isVoicePlaying ? stopAudio() : void handlePlayLinkVoice()),
          onUseFreeVoice: progress.voiceSource === 'gemini' ? onSwitchToFreeVoice : undefined,
        }}
        part={{ soundEnabled: progress.soundEnabled, voiceName: progress.voiceName, voiceSource: progress.voiceSource, onActivity: onVoiceActivityChange }}
        onRetry={() => {
          stopAudio();
          setRecitation(null);
          setRevealed(false);
          setRecitationAttempt((n) => n + 1);
        }}
        charactersEnabled={progress.charactersEnabled}
        cueOf={cueOf}
        lamps={[
          lamp('forgot', 0, 'نسيته', 'أعد المقطع'),
          lamp('hard', 1, 'بصعوبة', 'واصل'),
          lamp('fluent', 3, 'متقن', activeIndex + 1 >= links.length ? 'أتمم الحديث' : 'المقطع التالي'),
        ]}
        plainPrompt="كيف كان وصلك لهذا المقطع بالحديث؟"
        onPick={(id) => handleRateLink(id as LinkFluencyRating)}
      />
    );
  }

  const opening = formatText(currentLink.anchorOpening);
  return (
    <ReciteStep
      key={visitKey}
      frame={frame}
      title="سمّع المقطع من ذاكرتك"
      subtitle={currentLink.title}
      charactersEnabled={progress.charactersEnabled}
      cueOf={cueOf}
      revealTestId="chain-boss-reveal-btn"
      onReveal={handleRevealLink}
      targetType="chainLink"
      targetId={`${hadithId}:${currentLink.passageOrder}`}
      mode="after_anchor"
      soundEnabled={progress.soundEnabled}
      onStatusChange={handleRecitationStatus}
      onAssessed={handleRecitationAssessed}
      onNoticeChange={setRecorderNotice}
    >
      <OpeningPage shown={opening} shownTestId="chain-boss-anchor-cue" total={words.length} hidden={Math.max(1, words.length - splitArabicWords(opening).length)} />
      <ol className="rc-links" data-testid="chain-boss-sequence" aria-label={`بدايات مقاطع الحديث (${total})`} data-solid="">
        {links.map((link, i) => (
          <li
            key={link.passageOrder}
            data-testid={`chain-link-${link.passageOrder}`}
            data-link-state={i === activeIndex ? 'current' : i < activeIndex ? 'done' : 'pending'}
            aria-current={i === activeIndex ? 'step' : undefined}
          >
            {formatText(link.anchorOpening)}
            {i < activeIndex && ' ✓'}
          </li>
        ))}
      </ol>
    </ReciteStep>
  );
};

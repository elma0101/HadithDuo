import { Exercise, HADITH_STAGES, HadithStage } from '../data/hadithJibril';
import {
  getChainBossLinks,
  getHadithCards,
  JIBRIL_HADITH_ID,
  listHadiths,
  type ContentOptions,
} from '../content/registry';
import {
  applyHadithProgression,
  getCurrentHadithId,
  getHadithRequirement,
  getHadithState,
  getReviewHadithIds,
  MASTERY_BADGE_THRESHOLD,
  type HadithRequirement,
  type ProgressionContext,
} from './hadithProgress';
import { splitDisplayWords } from './arabicText';
import { getLocalDateIso } from './dates';
import { arrange, planSession, unitsOf, type PlanHadith, type PlanItem, type PlanPassage, type SessionPlan } from './sessionPlan';
import { NAWAWI_FORTY_HADITHS, NAWAWI_THEMATIC_VOLUMES, NawawiHadithEntry } from '../data/nawawiForty';
import { formatHadithText, getScheduleDay, isStageUnlocked, UserProgress } from './lessonEngine';
import {
  buildRepeatQueue,
  type DailySessionItem,
  DailyQueueSummary,
  getFlashcardMasteryContribution,
} from './flashcardEngine';
import {
  getPassageObjectiveSummary,
  getPassagePracticeText,
  getPassageScrollColorTier,
  MnemonicTier,
  ScrollMasteryColor,
} from './mnemonicEngine';

/** 90% mastery only earns the «رُتبة الإتقان» badge; it never gates progress. */
export { MASTERY_BADGE_THRESHOLD };
export const CHAIN_BOSS_READY_PASSAGE_THRESHOLD = 70;

const ARABIC_NUMERALS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => ARABIC_NUMERALS[Number(d)] ?? d);
}

export type ChapterState = 'mastered' | 'active' | 'locked';

export interface ManuscriptChapterInfo {
  stage: HadithStage;
  state: ChapterState;
  unlocked: boolean;
  bestAccuracy: number | undefined;
  ctaLabel: string;
}

export interface LivingScrollPassageInfo {
  stage: HadithStage;
  order: number;
  title: string;
  subtitle: string;
  rawText: string;
  masteryPct: number;
  accuracyPct: number | null;
  maxTierPassed: 0 | 1 | 2 | 3 | 4;
  tier4CleanPassed: boolean;
  colorTier: ScrollMasteryColor;
  nextTier: MnemonicTier;
}

export function getChapterCtaLabel(
  state: ChapterState,
  hasCompletedAnyStage: boolean
): string {
  if (state === 'mastered') return 'مراجعة الفصل';
  if (state === 'active') {
    return hasCompletedAnyStage ? 'واصل الحفظ' : 'ابدأ المرحلة';
  }
  return 'فصل مقفل';
}

export function getStageOpeningExcerpt(
  rawText: string,
  tashkeelEnabled: boolean,
  maxChars = 112
): string {
  const formatted = formatHadithText(rawText, tashkeelEnabled).trim();
  if (formatted.length <= maxChars) return formatted;

  const slice = formatted.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const clipped = (lastSpace > 40 ? slice.slice(0, lastSpace) : slice).replace(
    /[،,:؛\s]+$/,
    ''
  );
  return `${clipped}...`;
}

export function buildManuscriptChapters(
  stages: HadithStage[],
  progress: UserProgress,
  activeStage: HadithStage
): ManuscriptChapterInfo[] {
  const hasCompletedAny = progress.completedStageIds.length > 0;
  return stages.map((stage) => {
    const isCompleted = progress.completedStageIds.includes(stage.id);
    const unlocked = isStageUnlocked(stage, progress.completedStageIds);
    const isCurrent = stage.id === activeStage.id && !isCompleted;
    const state: ChapterState = isCompleted
      ? 'mastered'
      : isCurrent || unlocked
      ? 'active'
      : 'locked';
    return {
      stage,
      state,
      unlocked,
      bestAccuracy: progress.bestAccuracyByStage[stage.id],
      ctaLabel: getChapterCtaLabel(state, hasCompletedAny),
    };
  });
}

export function buildLivingScrollPassages(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES
): LivingScrollPassageInfo[] {
  const passageMap = progress.passageProgressByStage ?? {};
  return stages.map((stage) => {
    const legacyDone = progress.completedStageIds.includes(stage.id);
    const summary = getPassageObjectiveSummary(passageMap[stage.id], legacyDone);
    return {
      stage,
      order: stage.order,
      title: stage.title,
      subtitle: stage.subtitle,
      rawText: getPassagePracticeText(stage),
      masteryPct: summary.masteryPct,
      accuracyPct: summary.accuracyPct,
      maxTierPassed: summary.maxTierPassed,
      tier4CleanPassed: summary.tier4CleanPassed,
      colorTier: summary.colorTier,
      nextTier: summary.nextTier,
    };
  });
}

export type MasteryCtaKind = 'start' | 'continue' | 'reinforce' | 'mastered_review';

export interface HadithMasteryMetrics {
  accuracyPct: number;
  retentionPct: number;
  masteryPct: number;
  badgeThreshold: number;
  completedCount: number;
  blindClearedCount: number;
  totalCount: number;
  flashcardsPracticedCount: number;
  flashcardsMasteredCount: number;
  flashcardsTotalCount: number;
  currentPassageOrder: number;
  recommendedStage: HadithStage;
  recommendedTier: MnemonicTier;
  isAllStagesCompleted: boolean;
  isAllBlindRecallPassed: boolean;
  isChainBossUnlocked: boolean;
  isChainBossPassed: boolean;
  chainBossReadyPassagesCount: number;
  /** Mastery reached the badge threshold (90%). A badge only, never a gate. */
  isMasteryBadgeEarned: boolean;
  isNeedsReinforcement: boolean;
  weakestStage: HadithStage;
  ctaKind: MasteryCtaKind;
  ctaLabel: string;
}

export interface ChainBossPassageStatus {
  passageOrder: number;
  title: string;
  anchorOpening: string;
  masteryPct: number;
  isReady: boolean;
}

export interface ChainBossEligibility {
  /** Can be recited: every passage was introduced (mastery is a badge, never a gate). */
  unlocked: boolean;
  /** Every link is at 70% or more: what the mastery badge asks for. */
  allReady: boolean;
  /** Links whose passages were all introduced. */
  introducedCount: number;
  passed: boolean;
  bestScore: number;
  readyCount: number;
  totalLinks: number;
  passages: ChainBossPassageStatus[];
}

export function computeChainBossEligibility(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES,
  hadithId: string = JIBRIL_HADITH_ID,
  contentOptions: ContentOptions = {}
): ChainBossEligibility {
  const fcMap = progress.flashcardStates ?? {};
  const passageMap = progress.passageProgressByStage ?? {};
  // Only Jibril has stage lessons; other hadiths are measured by flashcards alone.
  const stageList = hadithId === JIBRIL_HADITH_ID ? stages : [];

  const passages: ChainBossPassageStatus[] = getChainBossLinks(hadithId, contentOptions).map((link) => {
    const cardMasteries = link.cardIds.map(
      (cid) => getFlashcardMasteryContribution(fcMap[cid]).masteryPct
    );
    const fcAvg =
      cardMasteries.length === 0
        ? 0
        : Math.round(cardMasteries.reduce((a, b) => a + b, 0) / cardMasteries.length);

    const matchedStage = stageList.find((s) => s.order === link.passageOrder);
    const stageEntry = matchedStage ? passageMap[matchedStage.id] : undefined;
    const legacyDone = matchedStage
      ? progress.completedStageIds.includes(matchedStage.id)
      : false;
    const stageMastery = matchedStage
      ? getPassageObjectiveSummary(stageEntry, legacyDone).masteryPct
      : 0;

    const masteryPct = Math.max(fcAvg, stageMastery);
    return {
      passageOrder: link.passageOrder,
      title: link.title,
      anchorOpening: link.anchorOpening,
      masteryPct,
      isReady: masteryPct >= CHAIN_BOSS_READY_PASSAGE_THRESHOLD,
    };
  });

  const readyCount = passages.filter((p) => p.isReady).length;
  const allReady = passages.length > 0 && readyCount === passages.length;
  // The same rule as `getHadithRequirement`: when it asks for the Chain Boss, it is open.
  const introducedCount = getChainBossLinks(hadithId, contentOptions).filter((link) => link.cardIds.every((id) => Boolean(fcMap[id]))).length;

  return {
    unlocked: allReady || (passages.length > 0 && introducedCount === passages.length),
    allReady,
    introducedCount,
    passed: getHadithState(progress, hadithId).chainBossPassed,
    bestScore: getHadithState(progress, hadithId).chainBossBestScore,
    readyCount,
    totalLinks: passages.length,
    passages,
  };
}

const RETENTION_BY_TIER: Record<0 | 1 | 2 | 3 | 4, number> = {
  0: 0,
  1: 20,
  2: 45,
  3: 70,
  4: 96,
};

function computeFlashcardDeckMastery(
  progress: UserProgress,
  chainBossReady: boolean,
  hadithId: string,
  today: number,
  contentOptions: ContentOptions
): {
  hasFlashcardActivity: boolean;
  accuracyPct: number;
  retentionPct: number;
  masteryPct: number;
  practicedCount: number;
  tier3MasteredCount: number;
  totalCards: number;
} {
  const cards = getHadithCards(hadithId, contentOptions);
  const hadithState = getHadithState(progress, hadithId);
  const hasChainBoss = getChainBossLinks(hadithId, contentOptions).length > 0;
  const totalCards = cards.length;
  const stateMap = progress.flashcardStates ?? {};
  const practicedStates = cards
    .map((c) => stateMap[c.id])
    .filter((s): s is NonNullable<typeof s> => Boolean(s) && (s.reps > 0 || s.lapses > 0));

  if (practicedStates.length === 0 || totalCards === 0) {
    return {
      hasFlashcardActivity: false,
      accuracyPct: 0,
      retentionPct: 0,
      masteryPct: 0,
      practicedCount: 0,
      tier3MasteredCount: 0,
      totalCards,
    };
  }

  const totalReps = practicedStates.reduce((acc, s) => acc + s.reps, 0);
  const totalLapses = practicedStates.reduce((acc, s) => acc + s.lapses, 0);
  const totalAttempts = totalReps + totalLapses;
  const accuracyPct =
    totalAttempts === 0 ? 0 : Math.round((totalReps / totalAttempts) * 100);

  let retentionSum = 0;
  let masterySum = 0;
  let tier3MasteredCount = 0;
  let overdueCount = 0;

  for (const card of cards) {
    const st = stateMap[card.id];
    const contrib = getFlashcardMasteryContribution(st);
    retentionSum += contrib.retentionPct;
    masterySum += contrib.masteryPct;
    if (contrib.isTier3Mastered) {
      tier3MasteredCount += 1;
    }
    if (st && st.reps > 0 && st.dueDay < today) {
      overdueCount += 1;
    }
  }

  const overduePenalty = Math.min(18, overdueCount * 3);
  const baseRetentionPct = Math.max(
    0,
    Math.min(100, Math.round(retentionSum / totalCards) - overduePenalty)
  );
  const retentionPct = hadithState.chainBossPassed
    ? Math.max(baseRetentionPct, Math.min(100, Math.round(baseRetentionPct * 0.7 + 30)))
    : baseRetentionPct;

  const rawMasteryAvg = Math.round(masterySum / totalCards);
  // With a Chain Boss, flashcards alone stay below the badge until it is passed.
  // Hadiths without a Chain Boss are measured by their cards only.
  let masteryPct = hasChainBoss
    ? Math.min(MASTERY_BADGE_THRESHOLD - 2, Math.max(0, rawMasteryAvg))
    : Math.max(0, Math.min(100, rawMasteryAvg));
  if (hadithState.chainBossPassed && chainBossReady) {
    const bossScore = Math.max(70, hadithState.chainBossBestScore || 94);
    masteryPct = Math.max(
      92,
      Math.min(100, Math.round(rawMasteryAvg * 0.65 + bossScore * 0.35))
    );
  }

  return {
    hasFlashcardActivity: true,
    accuracyPct,
    retentionPct,
    masteryPct,
    practicedCount: practicedStates.filter((s) => s.reps > 0).length,
    tier3MasteredCount,
    totalCards,
  };
}

export interface MasteryOptions {
  /** Hadith to measure (default: Jibril). */
  hadithId?: string;
  /** Schedule day number for overdue reviews (default: today + dev offset). */
  today?: number;
  contentOptions?: ContentOptions;
}

/**
 * Accuracy, retention and mastery of ONE hadith. Jibril keeps its formula (the best of
 * flashcards and stage lessons); other hadiths are measured by flashcards only.
 */
export function computeHadithMasteryMetrics(
  progress: UserProgress,
  allStages: HadithStage[] = HADITH_STAGES,
  options: MasteryOptions = {}
): HadithMasteryMetrics {
  const hadithId = options.hadithId ?? JIBRIL_HADITH_ID;
  const today = options.today ?? getScheduleDay(progress);
  const contentOptions = options.contentOptions ?? {};
  const stages = hadithId === JIBRIL_HADITH_ID ? allStages : [];
  const totalCount = Math.max(1, stages.length);
  const passages = buildLivingScrollPassages(progress, stages);
  const passageMap = progress.passageProgressByStage ?? {};

  const practicedPassages = passages.filter(
    (p) => p.maxTierPassed > 0 || typeof progress.bestAccuracyByStage[p.stage.id] === 'number'
  );
  const completedCount = passages.filter((p) => p.maxTierPassed > 0).length;
  const blindClearedCount = passages.filter((p) => p.tier4CleanPassed).length;

  const isAllStagesCompleted = completedCount === stages.length && stages.length > 0;
  const isAllBlindRecallPassed = blindClearedCount === stages.length && stages.length > 0;

  const recordedAccuracies = practicedPassages.map((p) => {
    if (typeof p.accuracyPct === 'number') return p.accuracyPct;
    const legacy = progress.bestAccuracyByStage[p.stage.id];
    return typeof legacy === 'number' ? Math.max(0, Math.min(100, legacy)) : 100;
  });

  const legacyAccuracyPct =
    recordedAccuracies.length === 0
      ? 0
      : Math.round(
          recordedAccuracies.reduce((sum, val) => sum + val, 0) /
            recordedAccuracies.length
        );

  let legacyRetentionPct = 0;
  if (completedCount > 0) {
    const retentionSum = passages.reduce((sum, p) => {
      const entry = passageMap[p.stage.id];
      let base = RETENTION_BY_TIER[p.maxTierPassed];
      if (p.maxTierPassed === 4 && !p.tier4CleanPassed) {
        base = 80;
      } else if (
        p.tier4CleanPassed &&
        typeof entry?.coldRecallAccuracy === 'number'
      ) {
        base = Math.round(base * 0.65 + entry.coldRecallAccuracy * 0.35);
      }
      return sum + base;
    }, 0);
    const reviewPenalty = Math.min(20, (progress.scheduledReviews?.length ?? 0) * 6);
    legacyRetentionPct = Math.max(
      0,
      Math.min(100, Math.round(retentionSum / totalCount) - reviewPenalty)
    );
  }

  const rawLegacyMasteryAvg = Math.round(
    passages.reduce((sum, p) => sum + p.masteryPct, 0) / totalCount
  );
  const legacyMasteryPct = isAllBlindRecallPassed
    ? Math.max(0, Math.min(100, rawLegacyMasteryAvg))
    : Math.min(MASTERY_BADGE_THRESHOLD - 1, Math.max(0, rawLegacyMasteryAvg));

  // Chain Boss readiness (every link >= 70%) + Flashcard FSRS metrics
  const chainEligibility = computeChainBossEligibility(progress, stages, hadithId, contentOptions);
  const fc = computeFlashcardDeckMastery(progress, chainEligibility.allReady, hadithId, today, contentOptions);

  const accuracyPct = fc.hasFlashcardActivity ? fc.accuracyPct : legacyAccuracyPct;
  const retentionPct = Math.max(fc.retentionPct, legacyRetentionPct);
  const masteryPct = Math.max(fc.masteryPct, legacyMasteryPct);

  const firstUnstarted = passages.find((p) => p.maxTierPassed === 0);
  const lowestTierIncomplete = [...passages]
    .filter((p) => !p.tier4CleanPassed)
    .sort((a, b) => a.maxTierPassed - b.maxTierPassed || a.order - b.order)[0];

  const targetPassage = firstUnstarted ?? lowestTierIncomplete ?? passages[passages.length - 1];
  const recommendedStage = targetPassage?.stage ?? allStages[0];
  const recommendedTier: MnemonicTier = targetPassage?.nextTier ?? 4;
  const currentPassageOrder = recommendedStage.order;

  const weakestPassage =
    [...passages].sort(
      (a, b) => a.masteryPct - b.masteryPct || a.order - b.order
    )[0] ?? passages[0];
  const weakestStage = weakestPassage?.stage ?? allStages[0];

  const isMasteryBadgeEarned = masteryPct >= MASTERY_BADGE_THRESHOLD;
  const isNeedsReinforcement =
    (isAllStagesCompleted || (fc.totalCards > 0 && fc.practicedCount >= fc.totalCards)) &&
    !isMasteryBadgeEarned;

  let ctaKind: MasteryCtaKind = 'start';
  let ctaLabel = 'ابدأ جلسة اليوم';
  if (fc.practicedCount === 0 && completedCount === 0) {
    ctaKind = 'start';
    ctaLabel = 'ابدأ جلسة اليوم';
  } else if (!isMasteryBadgeEarned) {
    ctaKind = isNeedsReinforcement ? 'reinforce' : 'continue';
    ctaLabel = 'ابدأ جلسة اليوم';
  } else {
    ctaKind = 'mastered_review';
    ctaLabel = 'مراجعة التثبيت اليومية';
  }

  return {
    accuracyPct,
    retentionPct,
    masteryPct,
    badgeThreshold: MASTERY_BADGE_THRESHOLD,
    completedCount,
    blindClearedCount,
    totalCount: stages.length,
    flashcardsPracticedCount: fc.practicedCount,
    flashcardsMasteredCount: fc.tier3MasteredCount,
    flashcardsTotalCount: fc.totalCards,
    currentPassageOrder,
    recommendedStage,
    recommendedTier,
    isAllStagesCompleted,
    isAllBlindRecallPassed,
    isChainBossUnlocked: chainEligibility.unlocked,
    isChainBossPassed: chainEligibility.passed,
    chainBossReadyPassagesCount: chainEligibility.readyCount,
    isMasteryBadgeEarned,
    isNeedsReinforcement,
    weakestStage,
    ctaKind,
    ctaLabel,
  };
}

/** Node states of the learning path (mastered = learned + the «رُتبة الإتقان» badge). */
export type PathNodeState = 'locked' | 'learning' | 'learned' | 'mastered' | 'coming_soon';

export interface PathNode {
  hadith: NawawiHadithEntry;
  state: PathNodeState;
  /** The current hadith (new cards come from it). */
  isCurrent: boolean;
  /** Its content exists in this build (reviewed, or a draft in dev). */
  isAvailable: boolean;
  /** Learning or learned: can be selected in the focus card. */
  isSelectable: boolean;
  hasChainBoss: boolean;
  masteryPct: number;
  accuracyPct: number;
  retentionPct: number;
  colorTier: ScrollMasteryColor;
  glowIntensity: number;
}

export interface PathVolume {
  volume: number;
  title: string;
  rangeLabel: string;
  nodes: PathNode[];
}

/** The whole path in Nawawi order (#1 → #42), built from the registry and `hadithStates`. */
export function buildHadithPathNodes(progress: UserProgress, ctx: SessionContext = {}): PathNode[] {
  const contentOptions = ctx.contentOptions ?? {};
  const pathIds = getPathHadithIds(contentOptions);
  const available = new Set(pathIds);
  const currentId = getCurrentHadithId(progress, pathIds);
  const today = getScheduleDay(progress, ctx.todayIso);

  return NAWAWI_FORTY_HADITHS.map((hadith) => {
    const base = {
      hadith,
      isCurrent: hadith.id === currentId,
      masteryPct: 0,
      accuracyPct: 0,
      retentionPct: 0,
      glowIntensity: 0,
      colorTier: 'slate' as ScrollMasteryColor,
    };
    if (!available.has(hadith.id)) {
      return { ...base, state: 'coming_soon', isAvailable: false, isSelectable: false, hasChainBoss: false };
    }
    const status = getHadithState(progress, hadith.id);
    const state: PathNodeState =
      status.status === 'learned' ? (status.masteredAt ? 'mastered' : 'learned') : status.status;
    const hasChainBoss = getChainBossLinks(hadith.id, contentOptions).length > 0;
    if (state === 'locked') {
      return { ...base, state, isAvailable: true, isSelectable: false, hasChainBoss };
    }
    const metrics = computeHadithMasteryMetrics(progress, HADITH_STAGES, {
      hadithId: hadith.id,
      today,
      contentOptions,
    });
    return {
      ...base,
      state,
      isAvailable: true,
      isSelectable: true,
      hasChainBoss,
      masteryPct: metrics.masteryPct,
      accuracyPct: metrics.accuracyPct,
      retentionPct: metrics.retentionPct,
      colorTier: state === 'mastered' ? 'gold' : getPassageScrollColorTier(metrics.masteryPct, false),
      glowIntensity: Math.max(0.08, Math.min(1, metrics.masteryPct / 100)),
    };
  });
}

/** Path nodes grouped by the 4 thematic volumes. */
export function groupPathByVolume(nodes: PathNode[]): PathVolume[] {
  return NAWAWI_THEMATIC_VOLUMES.map((volume) => ({
    volume: volume.volume,
    title: volume.title,
    rangeLabel: volume.rangeLabel,
    nodes: nodes.filter((n) => n.hadith.volume === volume.volume),
  }));
}

export interface OverallProgressSummary {
  learnedCount: number;
  masteredCount: number;
  total: number;
  compactText: string;
  fullText: string;
}

/** Overall count for the top bar: learned and mastered out of 42. */
export function computeOverallProgress(progress: UserProgress): OverallProgressSummary {
  const states = NAWAWI_FORTY_HADITHS.map((h) => progress.hadithStates?.[h.id]);
  const learnedCount = states.filter((s) => s?.status === 'learned').length;
  const masteredCount = states.filter((s) => s?.status === 'learned' && s.masteredAt).length;
  const total = NAWAWI_FORTY_HADITHS.length;
  const totalAr = toArabicDigits(total);
  return {
    learnedCount,
    masteredCount,
    total,
    compactText: `${toArabicDigits(learnedCount)}/${totalAr} · ${toArabicDigits(masteredCount)}★`,
    fullText: `${toArabicDigits(learnedCount)}/${totalAr} محفوظ · ${toArabicDigits(masteredCount)} برُتبة الإتقان · ${toArabicDigits(progress.xp)} نقطة`,
  };
}

export interface SessionContext {
  /** Which hadiths exist in this build (drafts only in dev). */
  contentOptions?: ContentOptions;
  /** Learner's local date (default: today). */
  todayIso?: string;
}

/** Hadith ids available in this build, in path (Nawawi) order. */
export function getPathHadithIds(contentOptions: ContentOptions = {}): string[] {
  return listHadiths(contentOptions).map((h) => h.id);
}

/** Everything the unlock / badge rules need, bound to this build's content. */
export function createProgressionContext(ctx: SessionContext = {}): ProgressionContext {
  const contentOptions = ctx.contentOptions ?? {};
  const todayIso = ctx.todayIso ?? getLocalDateIso();
  return {
    pathIds: getPathHadithIds(contentOptions),
    getCardIds: (hadithId) => getHadithCards(hadithId, contentOptions).map((c) => c.id),
    hasChainBoss: (hadithId) => getChainBossLinks(hadithId, contentOptions).length > 0,
    masteryOf: (p, hadithId) =>
      computeHadithMasteryMetrics(p, HADITH_STAGES, {
        hadithId,
        today: getScheduleDay(p, todayIso),
        contentOptions,
      }).masteryPct,
    todayIso,
  };
}

/** Applies the unlock and badge rules for this build's content. */
export function applyProgressionRules(progress: UserProgress, ctx: SessionContext = {}): UserProgress {
  return applyHadithProgression(progress, createProgressionContext(ctx));
}

/** The cards to repeat for one hadith (empty when none was met yet or it is locked). */
export function getRepeatItemsForProgress(
  progress: UserProgress,
  hadithId: string,
  ctx: SessionContext = {}
): DailySessionItem[] {
  const contentOptions = ctx.contentOptions ?? {};
  const status = progress.hadithStates?.[hadithId]?.status;
  if (status !== 'learned' && status !== 'learning') return [];
  return buildRepeatQueue({
    hadithId,
    cards: getHadithCards(hadithId, contentOptions),
    flashcardStates: progress.flashcardStates ?? {},
    learned: status === 'learned',
  });
}

/** The player shows a whole hadith and a second recall from PR B of the spacing work on. */
const PLAYER_SHOWS_WHOLE_HADITHS = false;
const EXTRA_PRACTICE_ITEMS = 5;

/** Started hadiths as the planner sees them. */
function planHadiths(progress: UserProgress, contentOptions: ContentOptions, wholeHadiths: boolean): PlanHadith[] {
  const states = progress.flashcardStates ?? {};
  return getReviewHadithIds(progress, getPathHadithIds(contentOptions)).map((id) => ({
    id,
    // Without whole hadiths, a learned one keeps coming back passage by passage.
    learned: wholeHadiths && progress.hadithStates?.[id]?.status === 'learned',
    whole: wholeHadiths ? progress.hadithReviews?.[id] : undefined,
    passages: getHadithCards(id, contentOptions).map((card) => ({
      id: card.id,
      hadithId: id,
      order: card.order,
      words: splitDisplayWords(card.text).length,
      state: states[card.id],
    })),
  }));
}

/**
 * Review units already done on `today`. Passages introduced today are not reviews; a passage
 * has no introduction date, so they are the least practised ones of the day.
 */
function reviewUnitsDone(progress: UserProgress, hadiths: PlanHadith[], today: number): number {
  const states = progress.flashcardStates ?? {};
  const practice = (id: string) => states[id].reps + states[id].lapses;
  const introduced = progress.newCardsIntroducedDay === today ? progress.newCardsIntroducedCount ?? 0 : 0;
  return hadiths
    .flatMap((h) => h.passages)
    .filter((p) => p.state?.lastRatedDay === today)
    .sort((a, b) => practice(a.id) - practice(b.id))
    .slice(introduced)
    .reduce((sum, p) => sum + unitsOf(p.words), 0);
}

/** The plan of schedule day `today`: what to review, what is new, in which order. */
export function getSessionPlan(
  progress: UserProgress,
  today: number,
  ctx: SessionContext = {},
  { wholeHadiths = PLAYER_SHOWS_WHOLE_HADITHS } = {}
): SessionPlan {
  const contentOptions = ctx.contentOptions ?? {};
  const hadiths = planHadiths(progress, contentOptions, wholeHadiths);
  const usedNew = progress.newCardsIntroducedDay === today ? Math.max(0, progress.newCardsIntroducedCount ?? 0) : 0;
  return planSession({
    hadiths,
    currentHadithId: getCurrentHadithId(progress, getPathHadithIds(contentOptions)),
    today,
    dailyNew: progress.dailyNewCards,
    newLeftToday: Math.max(0, progress.dailyNewCards - usedNew),
    unitsDone: reviewUnitsDone(progress, hadiths, today),
  });
}

/** Extra practice: the passages closest to being due, one per hadith first, not yet seen today if possible. */
function extraPracticeItems(progress: UserProgress, today: number, contentOptions: ContentOptions): PlanItem[] {
  const seenToday = (p: PlanPassage) => (p.state!.lastRatedDay >= today ? 1 : 0);
  const closest = planHadiths(progress, contentOptions, false)
    .flatMap((h) => h.passages.filter((p) => p.state))
    .sort((a, b) => seenToday(a) - seenToday(b) || a.state!.dueDay - b.state!.dueDay);
  const firstOfHadith = closest.filter((p, i) => closest.findIndex((q) => q.hadithId === p.hadithId) === i);
  const chosen = [...firstOfHadith, ...closest.filter((p) => !firstOfHadith.includes(p))].slice(0, EXTRA_PRACTICE_ITEMS);
  return arrange(chosen.map((p) => ({ kind: 'review', id: p.id, hadithId: p.hadithId, order: p.order })), []);
}

/** Today's session for the player: the plan of the day, or extra practice when nothing is left and it is asked for. */
export function getDailySessionSummaryForProgress(
  progress: UserProgress,
  allowExtraPractice = false,
  ctx: SessionContext = {}
): DailyQueueSummary {
  return getSessionSummaryForDay(progress, getScheduleDay(progress, ctx.todayIso), allowExtraPractice, ctx);
}

/** The same for any schedule day (the reminders look ahead). */
export function getSessionSummaryForDay(
  progress: UserProgress,
  today: number,
  allowExtraPractice = false,
  ctx: SessionContext = {}
): DailyQueueSummary {
  const contentOptions = ctx.contentOptions ?? {};
  const states = progress.flashcardStates ?? {};
  const currentHadithId = getCurrentHadithId(progress, getPathHadithIds(contentOptions));
  const plan = getSessionPlan(progress, today, ctx);
  const toItem = (item: PlanItem, scheduled: boolean): DailySessionItem => ({
    card: getHadithCards(item.hadithId, contentOptions).find((c) => c.id === item.id)!,
    hadithId: item.hadithId,
    tier: states[item.id]?.tier ?? 1,
    isNew: item.kind === 'new',
    isDueReview: scheduled && item.kind === 'review',
    progressSnapshot: states[item.id] ?? null,
  });
  const shown = plan.items.filter((item) => item.kind === 'review' || item.kind === 'new');
  const items =
    shown.length === 0 && allowExtraPractice
      ? extraPracticeItems(progress, today, contentOptions).map((item) => toItem(item, false))
      : shown.map((item) => toItem(item, true));
  const unseen = currentHadithId ? getHadithCards(currentHadithId, contentOptions).filter((c) => !states[c.id]).length : 0;
  return {
    items,
    dueCount: items.filter((i) => i.isDueReview).length,
    newCount: items.filter((i) => i.isNew).length,
    totalRemainingNewCards: unseen,
    allCardsIntroduced: unseen === 0,
    currentHadithId,
    waiting: plan.waiting,
    newHeldBack: plan.newHeldBack,
  };
}

/**
 * What the current hadith still needs before the next one unlocks (shown in the session
 * summary when no new card is left). Null when there is no current hadith.
 */
export function getCurrentHadithRequirement(
  progress: UserProgress,
  ctx: SessionContext = {}
): HadithRequirement | null {
  const progression = createProgressionContext(ctx);
  const current = getCurrentHadithId(progress, progression.pathIds);
  return current ? getHadithRequirement(progress, current, progression) : null;
}

/** The current hadith, when reciting it whole is all it still needs. */
export function getWholeRecitationDue(progress: UserProgress, ctx: SessionContext = {}): string | null {
  const need = getCurrentHadithRequirement(progress, ctx);
  return need?.missing === 'chain_boss' ? need.hadithId : null;
}

export function buildReinforcementDrillStage(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES
): HadithStage {
  const metrics = computeHadithMasteryMetrics(progress, stages);
  const allExercises = stages.flatMap((s) => s.exercises);
  const selected: Exercise[] = [];
  const seenIds = new Set<string>();

  const pushExercise = (ex: Exercise | undefined) => {
    if (!ex || seenIds.has(ex.id) || selected.length >= 4) return;
    seenIds.add(ex.id);
    selected.push(ex);
  };

  for (const item of progress.scheduledReviews ?? []) {
    pushExercise(allExercises.find((e) => e.id === item.exerciseId));
  }

  const sortedByWeakness = [...stages].sort((a, b) => {
    const accA = progress.bestAccuracyByStage[a.id] ?? 100;
    const accB = progress.bestAccuracyByStage[b.id] ?? 100;
    return accA - accB || a.order - b.order;
  });

  for (const weakStage of sortedByWeakness) {
    pushExercise(weakStage.exercises.find((e) => e.cognitivePhase === 'recall'));
    pushExercise(weakStage.exercises.find((e) => e.cognitivePhase === 'reconstruction'));
  }

  for (const ex of metrics.weakestStage.exercises) {
    pushExercise(ex);
  }

  return {
    id: `reinforcement-${metrics.weakestStage.id}`,
    order: metrics.weakestStage.order,
    title: 'تدريب التثبيت للوصول إلى ٩٠٪',
    subtitle: `تركيز ذكي على: ${metrics.weakestStage.title}`,
    text: metrics.weakestStage.text,
    isMasterReview: true,
    xpReward: 35,
    exercises: selected,
  };
}


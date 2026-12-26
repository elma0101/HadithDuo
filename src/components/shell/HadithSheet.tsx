/**
 * The hadith sheet (mobile UI §4), from a star or a row in الأحاديث: title, number and state,
 * the cards learned, the numbers in one line, what the current hadith still needs and
 * «تابع الحفظ», repeating the cards already learned, then the reader and the Chain Boss. Locked and coming-soon hadiths only close.
 */
import React, { useId, useMemo, useRef } from 'react';
import { nounAfter } from '../../logic/countedNouns';
import { CheckCircle2, Keyboard, Link2, Lock, RotateCcw, ScrollText } from 'lucide-react';
import { HADITH_STAGES, type HadithStage } from '../../data/hadithJibril';
import { JIBRIL_HADITH_ID } from '../../content/registry';
import type { UserProgress } from '../../logic/lessonEngine';
import type { MnemonicTier } from '../../logic/mnemonicEngine';
import { getHadithRequirement } from '../../logic/hadithProgress';
import {
  computeChainBossEligibility,
  computeHadithMasteryMetrics,
  createProgressionContext,
  getRepeatItemsForProgress,
  type PathNode,
  type SessionContext,
} from '../../logic/manuscriptMap';
import { hadithRowStatus, hadithStateLine } from '../../logic/hadithList';
import { hadithRequirementLine, metricsLine } from '../../logic/pathView';
import { BottomSheet } from '../ui/BottomSheet';
import { GoldButton } from '../ui/GoldButton';
import { formatNumber } from '../../logic/numbers';

interface HadithSheetProps {
  node: PathNode | null;
  progress: UserProgress;
  sessionContext: SessionContext;
  onClose: () => void;
  onContinue: () => void;
  onRepeat: (hadithId: string) => void;
  onOpenReader: (hadithId: string) => void;
  onStartChainBoss: (hadithId: string) => void;
  onStartTypingChallenge: (stage: HadithStage, tier: MnemonicTier) => void;
}

export const HadithSheet: React.FC<HadithSheetProps> = ({
  node,
  progress,
  sessionContext,
  onClose,
  onContinue,
  onRepeat,
  onOpenReader,
  onStartChainBoss,
  onStartTypingChallenge,
}) => {
  const titleId = useId();
  // Keep the last hadith while the sheet slides out.
  const lastNode = useRef<PathNode | null>(node);
  if (node) lastNode.current = node;
  const shown = node ?? lastNode.current;
  const { contentOptions, todayIso } = sessionContext;

  const details = useMemo(() => {
    if (!shown || !shown.isSelectable) return null;
    const id = shown.hadith.id;
    return {
      metrics: computeHadithMasteryMetrics(progress, HADITH_STAGES, { hadithId: id, contentOptions }),
      chainBoss: shown.hasChainBoss ? computeChainBossEligibility(progress, HADITH_STAGES, id, contentOptions) : null,
      repeatCount: getRepeatItemsForProgress(progress, id, { contentOptions, todayIso }).length,
      requirement:
        shown.state === 'learning'
          ? getHadithRequirement(progress, id, createProgressionContext({ contentOptions, todayIso }))
          : null,
    };
  }, [shown, progress, contentOptions, todayIso]);

  /** Only the whole recitation is missing: it is the main button. */
  const reciteWhole = Boolean(shown?.isCurrent) && details?.requirement?.missing === 'chain_boss';
  const status = shown ? hadithRowStatus(shown) : 'locked';
  const order = shown ? formatNumber(shown.hadith.order) : '';

  return (
    <BottomSheet open={node !== null} onClose={onClose} labelledBy={titleId} testId="hadith-sheet">
      {shown && (
        <div data-hadith-id={shown.hadith.id} data-status={status}>
          <div data-sheet-top className="pb-3.5">
            <h2 id={titleId}>{shown.hadith.title}</h2>
            <p className="text-[var(--ui-soft)]" data-testid="hadith-sheet-state">
              {hadithStateLine(order, status)}
            </p>
            {details && (
              <>
                <p className="text-[var(--ui-soft)]" data-testid="hadith-sheet-cards">
                  {formatNumber(details.metrics.flashcardsPracticedCount)} من {formatNumber(details.metrics.flashcardsTotalCount)}{' '}
                  {nounAfter(details.metrics.flashcardsTotalCount, { few: 'مقاطع', many: 'مقطعًا' })} في الذاكرة
                </p>
                {details.metrics.flashcardsPracticedCount > 0 && (
                  <p className="text-[var(--ui-soft)] text-[14px] font-semibold" data-testid="hadith-sheet-metrics">
                    {metricsLine(details.metrics)}
                  </p>
                )}
              </>
            )}
          </div>

          {!details ? (
            <button type="button" className="ui-secondary w-full" data-testid="hadith-sheet-ok" onClick={onClose}>
              حسنًا
            </button>
          ) : (
            <>
              {details.requirement && hadithRequirementLine(details.requirement) && (
                <p className="text-[var(--ui-cream)] text-[14px] font-semibold mb-3" data-testid="focus-hadith-requirement">
                  {hadithRequirementLine(details.requirement)}
                </p>
              )}
              {shown.isCurrent &&
                (reciteWhole ? (
                  <GoldButton data-testid="launch-chain-boss-btn" data-hover-sound="start" onClick={() => onStartChainBoss(shown.hadith.id)}>
                    <Link2 aria-hidden="true" className="w-5 h-5 shrink-0" />
                    سمّع الحديث كاملًا
                  </GoldButton>
                ) : (
                  <GoldButton data-testid="hadith-sheet-continue" data-hover-sound="start" onClick={onContinue}>
                    تابع الحفظ
                  </GoldButton>
                ))}
              {details.repeatCount > 0 && (
                <div className={shown.isCurrent ? 'mt-3.5' : ''}>
                  {shown.isCurrent ? (
                    <button
                      type="button"
                      className="ui-secondary w-full"
                      data-testid="repeat-hadith-btn"
                      data-hover-sound="start"
                      onClick={() => onRepeat(shown.hadith.id)}
                    >
                      <RotateCcw aria-hidden="true" className="w-5 h-5 shrink-0 text-[var(--ui-gold)]" />
                      كرّر ما حفظته
                    </button>
                  ) : (
                    <GoldButton data-testid="repeat-hadith-btn" data-hover-sound="start" onClick={() => onRepeat(shown.hadith.id)}>
                      <RotateCcw aria-hidden="true" className="w-5 h-5 shrink-0" />
                      كرّر الحديث
                    </GoldButton>
                  )}
                  <p className="mt-2.5 text-center text-[14px] text-[var(--ui-soft)]">تمرين حرّ لا يغيّر مواعيد المراجعة</p>
                </div>
              )}
              <div className={`grid gap-[9px] mt-3.5 ${details.chainBoss && !reciteWhole ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  className="ui-secondary"
                  data-testid="open-hadith-reader-btn"
                  onClick={() => onOpenReader(shown.hadith.id)}
                >
                  <ScrollText aria-hidden="true" className="w-5 h-5 shrink-0 text-[var(--ui-gold)]" />
                  اقرأ الحديث كاملًا
                </button>
                {details.chainBoss && !reciteWhole &&
                  (details.chainBoss.unlocked ? (
                    <button
                      type="button"
                      className="ui-secondary"
                      data-testid="launch-chain-boss-btn"
                      data-hover-sound="start"
                      onClick={() => onStartChainBoss(shown.hadith.id)}
                    >
                      {details.chainBoss.passed ? (
                        <CheckCircle2 aria-label="مُنجز" className="w-5 h-5 shrink-0 text-[var(--ui-gold)]" />
                      ) : (
                        <Link2 aria-hidden="true" className="w-5 h-5 shrink-0 text-[var(--ui-gold)]" />
                      )}
                      التسميع المتصل
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ui-secondary whitespace-nowrap gap-1.5! px-2! text-[15px]!"
                      disabled
                      data-testid="chain-boss-lock-status"
                      aria-label={`التسميع المتصل، مقفل: تعلّمت ${formatNumber(details.chainBoss.introducedCount)} من ${formatNumber(details.chainBoss.totalLinks)} مقاطع`}
                    >
                      <Lock aria-hidden="true" className="w-4 h-4 shrink-0" />
                      التسميع المتصل
                      <small className="tabular-nums text-[13px]">
                        {formatNumber(details.chainBoss.introducedCount)}/{formatNumber(details.chainBoss.totalLinks)}
                      </small>
                    </button>
                  ))}
              </div>
              {shown.hadith.id === JIBRIL_HADITH_ID && progress.typingChallengeEnabled && (
                <button
                  type="button"
                  className="ui-secondary w-full mt-[9px]"
                  data-testid="launch-typing-challenge-btn"
                  onClick={() => onStartTypingChallenge(details.metrics.recommendedStage, details.metrics.recommendedTier)}
                >
                  <Keyboard aria-hidden="true" className="w-5 h-5 shrink-0 text-[var(--ui-gold)]" />
                  تحدي الكتابة للمتقنين
                </button>
              )}
            </>
          )}
        </div>
      )}
    </BottomSheet>
  );
};

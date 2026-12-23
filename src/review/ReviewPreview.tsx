/**
 * Learner preview of the content being reviewed, using the real players. The preview
 * progress lives in memory only: ratings and completions are ignored, nothing is saved.
 */
import React, { useMemo } from 'react';
import { ChainBossPlayer } from '../components/ChainBossPlayer';
import { FlashcardSessionPlayer } from '../components/FlashcardSessionPlayer';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import type { ChainBossLink, HadithFlashcard } from '../content/types';
import { getLocalDateIso } from '../logic/dates';
import type { DailySessionItem } from '../logic/flashcardEngine';
import { createProgressionContext } from '../logic/manuscriptMap';
import { createFreshProgress } from '../logic/progressStorage';

export type PreviewTarget = { kind: 'card'; card: HadithFlashcard; hadithId: string } | { kind: 'chain'; links: ChainBossLink[] };

const noop = () => {};

export const ReviewPreview: React.FC<{ target: PreviewTarget; title: string; onClose: () => void }> = ({ target, title, onClose }) => {
  // A brand-new in-memory learner, never written to storage.
  const progress = useMemo(() => {
    const todayIso = getLocalDateIso();
    return createFreshProgress({
      todayIso,
      allowDayOffset: false,
      progression: createProgressionContext({ contentOptions: CLIENT_CONTENT_OPTIONS, todayIso }),
    });
  }, []);
  const items = useMemo<DailySessionItem[]>(
    () =>
      target.kind === 'card'
        ? [{ card: target.card, hadithId: target.hadithId, tier: 1, isNew: true, isDueReview: false, progressSnapshot: null }]
        : [],
    [target]
  );
  const chainContent = useMemo(() => (target.kind === 'chain' ? { links: target.links, title } : null), [target, title]);

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-[#14172b]" data-testid="review-preview">
      <div className="sticky top-0 z-[70] bg-[#f2b857] text-[#151018] text-xs font-bold text-center py-1">
        معاينة كما يراها المتعلم · لا يُحفظ أي تقدّم
      </div>
      {target.kind === 'card' ? (
        <FlashcardSessionPlayer
          progress={progress}
          initialItems={items}
          onRateCard={noop}
          onSwitchToFreeVoice={noop}
          onExit={onClose}
        />
      ) : (
        <ChainBossPlayer previewContent={chainContent} progress={progress} onComplete={noop} onSwitchToFreeVoice={noop} onExit={onClose} />
      )}
    </div>
  );
};

/**
 * Step 1 of a finished hadith (mobile UI §4): the lantern celebrating (the star when the
 * characters are off), «أتممت الحديث!» or «نِلت رُتبة الإتقان», the title and «متابعة».
 */
import React, { useEffect, useId, useRef } from 'react';
import type { PathNode } from '../../logic/manuscriptMap';
import type { HadithMilestone } from '../../logic/pathView';
import { BottomSheet } from '../ui/BottomSheet';
import { GoldButton } from '../ui/GoldButton';
import { success } from '../ui/haptics';
import { PixelCharacter } from '../PixelCharacter';
import { StarIcon } from './StarIcon';

interface FinishedSheetProps {
  milestone: HadithMilestone | null;
  node: PathNode | null;
  charactersEnabled: boolean;
  onClose: () => void;
}

export const FinishedSheet: React.FC<FinishedSheetProps> = ({ milestone, node, charactersEnabled, onClose }) => {
  const titleId = useId();
  const last = useRef<{ milestone: HadithMilestone; node: PathNode } | null>(null);
  if (milestone && node) last.current = { milestone, node };
  const shown = last.current;
  const open = Boolean(milestone && node);

  useEffect(() => {
    if (open) success();
  }, [open]);

  return (
    <BottomSheet open={open} onClose={onClose} labelledBy={titleId} testId="finished-sheet">
      {shown && (
        <div className="text-center" data-kind={shown.milestone.kind}>
          <div data-sheet-top className="flex justify-center">
            {charactersEnabled ? (
              <PixelCharacter who="lantern" state="celebrate" rest="idle" playKey={`finished-${shown.milestone.hadithId}`} size={112} />
            ) : (
              <span className="block w-[88px] h-[88px]" data-testid="finished-star">
                <StarIcon state={shown.milestone.kind === 'mastered' ? 'mastered' : 'learned'} />
              </span>
            )}
          </div>
          <h2 id={titleId} className="mt-1">
            {shown.milestone.kind === 'mastered' ? 'نِلت رُتبة الإتقان' : 'أتممت الحديث!'}
          </h2>
          <p className="text-[var(--ui-soft)] mb-4">
            {shown.milestone.kind === 'mastered'
              ? `«${shown.node.hadith.title}»`
              : `«${shown.node.hadith.title}» أصبح في مسار المراجعة`}
          </p>
          <GoldButton data-testid="finished-continue" onClick={onClose}>
            متابعة
          </GoldButton>
        </div>
      )}
    </BottomSheet>
  );
};

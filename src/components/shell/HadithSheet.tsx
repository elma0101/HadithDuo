/**
 * The hadith sheet (mobile UI §3; filled in by §4): title and state, and what can be done
 * with the hadith. Locked and coming-soon hadiths only close.
 */
import React, { useId } from 'react';
import { ScrollText } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { toArabicDigits, type PathNode } from '../../logic/manuscriptMap';
import { hadithRowStatus, hadithStateLine } from '../../logic/hadithList';

interface HadithSheetProps {
  node: PathNode | null;
  onClose: () => void;
  onOpenReader: (hadithId: string) => void;
}

export const HadithSheet: React.FC<HadithSheetProps> = ({ node, onClose, onOpenReader }) => {
  const titleId = useId();
  // Keep the last hadith while the sheet slides out.
  const lastNode = React.useRef<PathNode | null>(node);
  if (node) lastNode.current = node;
  const shown = node ?? lastNode.current;

  return (
    <BottomSheet open={node !== null} onClose={onClose} labelledBy={titleId} testId="hadith-sheet">
      {shown && (
        <div data-hadith-id={shown.hadith.id}>
          <div data-sheet-top className="pb-3.5">
            <h2 id={titleId}>{shown.hadith.title}</h2>
            <p className="text-[var(--ui-soft)]" data-testid="hadith-sheet-state">
              {hadithStateLine(toArabicDigits(shown.hadith.order), hadithRowStatus(shown))}
            </p>
          </div>
          {shown.isSelectable ? (
            <button
              type="button"
              className="ui-secondary w-full"
              data-testid="hadith-sheet-reader"
              onClick={() => onOpenReader(shown.hadith.id)}
            >
              <ScrollText aria-hidden="true" className="w-5 h-5 text-[var(--ui-gold)]" />
              اقرأ الحديث كاملًا
            </button>
          ) : (
            <button type="button" className="ui-secondary w-full" data-testid="hadith-sheet-ok" onClick={onClose}>
              حسنًا
            </button>
          )}
        </div>
      )}
    </BottomSheet>
  );
};

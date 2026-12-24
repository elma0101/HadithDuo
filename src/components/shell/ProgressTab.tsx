/**
 * تقدّمي tab. PR A: the streak, the current hadith's numbers and the totals in a simple form;
 * the settings icon opens the settings page.
 */
import React, { useMemo } from 'react';
import { Flame, Snowflake, SlidersHorizontal } from 'lucide-react';
import { HADITH_STAGES } from '../../data/hadithJibril';
import type { UserProgress } from '../../logic/lessonEngine';
import { getDisplayedStreak } from '../../logic/streak';
import {
  computeHadithMasteryMetrics,
  computeOverallProgress,
  toArabicDigits,
  type PathNode,
  type SessionContext,
} from '../../logic/manuscriptMap';
import { ListGroup, ListRow } from '../ui/ListGroup';

interface ProgressTabProps {
  progress: UserProgress;
  nodes: PathNode[];
  sessionContext: SessionContext;
  onOpenSettings: () => void;
}

export const ProgressTab: React.FC<ProgressTabProps> = ({ progress, nodes, sessionContext, onOpenSettings }) => {
  const { contentOptions, todayIso } = sessionContext;
  const streak = getDisplayedStreak(progress, todayIso ?? '');
  const current = nodes.find((n) => n.isCurrent) ?? null;
  const metrics = useMemo(
    () =>
      current
        ? computeHadithMasteryMetrics(progress, HADITH_STAGES, { hadithId: current.hadith.id, contentOptions })
        : null,
    [progress, current, contentOptions]
  );
  const overall = computeOverallProgress(progress);
  const pct = (v: number) => `${toArabicDigits(v)}٪`;

  return (
    <div className="ui-column pb-6" data-testid="progress-tab">
      <header className="ui-safe-top flex items-center justify-between px-[18px] pt-[18px] pb-2.5">
        <h1 className="ui-title">تقدّمي</h1>
        <button type="button" className="ui-icon-btn" aria-label="الإعدادات" data-testid="open-settings" onClick={onOpenSettings}>
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </header>

      <ListGroup testId="progress-streak">
        <ListRow
          icon={<Flame aria-hidden="true" />}
          label="يومًا متتاليًا"
          value={<b className="text-[var(--ui-cream)] text-lg">{toArabicDigits(streak.days)}</b>}
        />
        {streak.status === 'protected' ? (
          <ListRow icon={<Snowflake aria-hidden="true" />} label="سلسلتك محمية اليوم" />
        ) : streak.freezeAvailable ? (
          <ListRow icon={<Snowflake aria-hidden="true" />} label="يوم حماية متاح" />
        ) : null}
      </ListGroup>

      {current && metrics && (
        <ListGroup title="الحديث الحالي" testId="progress-current">
          <ListRow label={current.hadith.title} />
          {metrics.flashcardsPracticedCount === 0 ? (
            <ListRow label="ابدأ أول جلسة لترى تقدّمك هنا" />
          ) : (
            <>
              <ListRow label="الدقة" value={pct(metrics.accuracyPct)} />
              <ListRow label="الرسوخ" value={pct(metrics.retentionPct)} />
              <ListRow label="الإتقان" value={pct(metrics.masteryPct)} />
            </>
          )}
        </ListGroup>
      )}

      <ListGroup title="المجموع" testId="progress-totals">
        <ListRow label="أحاديث حُفظت" value={toArabicDigits(overall.learnedCount)} />
        <ListRow label="أحاديث أُتقنت" value={toArabicDigits(overall.masteredCount)} />
        <ListRow label="النقاط" value={toArabicDigits(progress.xp)} />
      </ListGroup>
    </div>
  );
};

/**
 * تقدّمي (mobile UI §5): the streak card with the lantern and the last 7 days, the current
 * hadith's three bars, and the totals. The settings icon is at the top left.
 */
import React, { useMemo } from 'react';
import { Flame, Snowflake, SlidersHorizontal } from 'lucide-react';
import { HADITH_STAGES } from '../../data/hadithJibril';
import type { UserProgress } from '../../logic/lessonEngine';
import { streakDays, streakDaysPhrase } from '../../logic/countedNouns';
import { getDisplayedStreak } from '../../logic/streak';
import { streakLanternState } from '../../logic/characterCues';
import { streakWeek } from '../../logic/pathView';
import {
  computeHadithMasteryMetrics,
  computeOverallProgress,
  toArabicDigits,
  type PathNode,
  type SessionContext,
} from '../../logic/manuscriptMap';
import { ListGroup, ListRow } from '../ui/ListGroup';
import { PixelCharacter } from '../PixelCharacter';

interface ProgressTabProps {
  progress: UserProgress;
  nodes: PathNode[];
  sessionContext: SessionContext;
  onOpenSettings: () => void;
}

const SQUARE_LABEL = { practised: 'تدرّبت', protected: 'يوم حماية', empty: 'لا تدريب' } as const;

export const ProgressTab: React.FC<ProgressTabProps> = ({ progress, nodes, sessionContext, onOpenSettings }) => {
  const { contentOptions, todayIso } = sessionContext;
  const streak = getDisplayedStreak(progress, todayIso ?? '');
  const days = streakDays(streak.days);
  const week = streakWeek(progress, todayIso ?? '');
  const current = nodes.find((n) => n.isCurrent) ?? null;
  const metrics = useMemo(
    () =>
      current
        ? computeHadithMasteryMetrics(progress, HADITH_STAGES, { hadithId: current.hadith.id, contentOptions })
        : null,
    [progress, current, contentOptions]
  );
  const overall = computeOverallProgress(progress);
  const lantern = streakLanternState(streak.status, progress.lastPracticedDate);
  const freezeLine =
    streak.status === 'protected'
      ? 'سلسلتك محمية اليوم، تدرّب لتحافظ عليها'
      : streak.freezeAvailable
      ? 'يوم حماية متاح إن فاتك يوم'
      : 'لا يوجد يوم حماية متاح الآن';

  return (
    <div className="ui-column pb-6" data-testid="progress-tab">
      <header className="ui-safe-top flex items-center justify-between px-[18px] pb-2.5">
        <h1 className="ui-title">تقدّمي</h1>
        <button type="button" className="ui-icon-btn" aria-label="الإعدادات" data-testid="open-settings" onClick={onOpenSettings}>
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </header>

      <section className="ui-hero-card" data-testid="progress-streak" data-status={streak.status} aria-label="السلسلة">
        <div className="grid place-items-center w-[112px] h-[112px]">
          {progress.charactersEnabled ? (
            <span data-testid="progress-lantern" data-character-state={lantern}>
              <PixelCharacter who="lantern" state={lantern} size={112} />
            </span>
          ) : (
            <Flame aria-hidden="true" className={`w-16 h-16 ${streak.days > 0 ? 'text-[var(--ui-gold)]' : 'text-[var(--ui-mute)]'}`} />
          )}
        </div>
        <div>
          {days.number && (
            <b className="block text-[46px] leading-[1.1]" aria-hidden="true" data-testid="progress-streak-days">
              {days.number}
            </b>
          )}
          <span aria-hidden="true">{days.words}</span>
          <span className="sr-only">{streakDaysPhrase(streak.days)}</span>
        </div>
        <ol className="ui-week" data-testid="progress-week" aria-label="آخر سبعة أيام">
          {week.map((d) => (
            <li key={d.iso} data-square={d.square} aria-label={`${d.initial}: ${SQUARE_LABEL[d.square]}`}>
              <i aria-hidden="true">{d.square === 'protected' && <Snowflake className="w-4 h-4" />}</i>
              <span aria-hidden="true">{d.initial}</span>
            </li>
          ))}
        </ol>
        <p className="col-span-full inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--ui-soft)]" data-testid="progress-freeze">
          <Snowflake aria-hidden="true" className="w-4 h-4 shrink-0 text-[#9fd3f2]" />
          {freezeLine}
        </p>
      </section>

      {current && metrics && (
        <section data-testid="progress-current" aria-label="الحديث الحالي">
          <h2 className="ui-label">الحديث الحالي</h2>
          <div className="ui-group pt-3.5">
            <p className="px-4 pb-3 font-bold">{current.hadith.title}</p>
            {metrics.flashcardsPracticedCount === 0 ? (
              <p className="px-4 pb-4 text-[var(--ui-soft)] font-semibold" data-testid="progress-first-session">
                ابدأ أول جلسة لترى تقدّمك هنا
              </p>
            ) : (
              (
                [
                  ['الدقة', metrics.accuracyPct, 'accuracy'],
                  ['الرسوخ', metrics.retentionPct, 'retention'],
                  ['الإتقان', metrics.masteryPct, 'mastery'],
                ] as const
              ).map(([label, value, key]) => (
                <div key={key} className="ui-bar" data-testid={`progress-bar-${key}`}>
                  <p>
                    <span>{label}</span>
                    <span>{toArabicDigits(value)}٪</span>
                  </p>
                  <div role="presentation">
                    <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      <ListGroup title="المجموع" testId="progress-totals">
        <ListRow label="أحاديث حُفظت" value={toArabicDigits(overall.learnedCount)} />
        <ListRow label="أحاديث أُتقنت" value={toArabicDigits(overall.masteredCount)} />
        <ListRow label="النقاط" value={toArabicDigits(progress.xp)} />
      </ListGroup>
    </div>
  );
};

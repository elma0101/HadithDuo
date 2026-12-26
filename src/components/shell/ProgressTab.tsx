/**
 * تقدّمي (docs/design/tabs): the days in a row, the student and the lantern on their rug, the
 * week in seven small lamps, the current hadith on the illuminated page and the forty stars.
 */
import React, { useMemo, useState } from 'react';
import { HADITH_STAGES } from '../../data/hadithJibril';
import type { UserProgress } from '../../logic/lessonEngine';
import { fortySkyLines, memorizedPassagesLine, streakDays, streakDaysPhrase } from '../../logic/countedNouns';
import { HADITH_STAR_LABEL, hadithRowStatus } from '../../logic/hadithList';
import { getDisplayedStreak } from '../../logic/streak';
import { streakLanternState } from '../../logic/characterCues';
import { streakWeek } from '../../logic/pathView';
import {
  computeHadithMasteryMetrics,
  computeOverallProgress,
  type PathNode,
  type SessionContext,
} from '../../logic/manuscriptMap';
import { PixelCharacter } from '../PixelCharacter';
import { PixelIcon } from '../ui/PixelIcon';
import { formatNumber, percentText } from '../../logic/numbers';

interface ProgressTabProps {
  progress: UserProgress;
  nodes: PathNode[];
  sessionContext: SessionContext;
  /** The tab is on screen: the bars fill and the student greets. */
  active: boolean;
  onOpenSettings: () => void;
}

const DAY = {
  practised: { label: 'تدرّبت', icon: 'day-on' },
  protected: { label: 'يوم حماية', icon: 'day-safe' },
  empty: { label: 'لا تدريب', icon: 'day-off' },
} as const;

/** The 42 stars, 7 in a row; a tapped one writes its number, title and state on the board. */
const FortySky: React.FC<{ nodes: PathNode[]; progress: UserProgress }> = ({ nodes, progress }) => {
  const [picked, setPicked] = useState<string | null>(null);
  const overall = computeOverallProgress(progress);
  const lines = fortySkyLines(overall.learnedCount, overall.masteredCount, progress.xp, overall.total);
  const shown = nodes.find((n) => n.hadith.id === picked);
  return (
    <section aria-labelledby="forty-title" data-testid="progress-forty">
      <h2 id="forty-title" className="tb-h2 tb-ink">سماء الأربعين</h2>
      <div className="tb-forty">
        {nodes.map((node) => {
          const status = hadithRowStatus(node);
          const art = status === 'mastered' ? 'seal' : status === 'learned' ? 'pip-on' : 'pip-off';
          const size = status === 'mastered' ? 36 : 26;
          return (
            <button
              key={node.hadith.id}
              type="button"
              data-testid={`forty-star-${node.hadith.order}`}
              data-status={status}
              data-current={node.isCurrent || undefined}
              aria-pressed={picked === node.hadith.id}
              aria-label={`الحديث ${formatNumber(node.hadith.order)}: ${node.hadith.title}، ${HADITH_STAR_LABEL[status]}`}
              onClick={() => setPicked(picked === node.hadith.id ? null : node.hadith.id)}
            >
              <i aria-hidden="true" className="tb-ic" style={{ width: size, height: size, backgroundImage: `url(/session/${art}.png)` }} />
            </button>
          );
        })}
      </div>
      <div className="tb-board tb-caption" aria-live="polite" data-testid="progress-totals">
        {shown ? (
          <p>
            {formatNumber(shown.hadith.order)}. {shown.hadith.title}
            <small>{HADITH_STAR_LABEL[hadithRowStatus(shown)]}</small>
          </p>
        ) : (
          <p>
            {lines.lit}
            <small>{lines.totals}</small>
          </p>
        )}
      </div>
    </section>
  );
};

export const ProgressTab: React.FC<ProgressTabProps> = ({ progress, nodes, sessionContext, active, onOpenSettings }) => {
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
  // Without a streak the line under the week says that the lantern sleeps, so here it does.
  const lantern = streak.days === 0 ? 'sleep' : streakLanternState(streak.status, progress.lastPracticedDate);
  const practisedToday = week[week.length - 1]?.square === 'practised';
  const greets = active && practisedToday;
  const weekLine =
    streak.days === 0
      ? 'السراج نائم. جلسة قصيرة توقظه.'
      : streak.status === 'protected'
      ? 'سلسلتك محمية اليوم، تدرّب لتحافظ عليها'
      : streak.freezeAvailable
      ? 'يوم حماية متاح إن فاتك يوم'
      : 'لا يوجد يوم حماية متاح الآن';

  return (
    <div className="ui-column tb-px ui-safe-top pb-6" data-testid="progress-tab">
      <header className="tb-head">
        <h1 className="tb-h1 tb-ink">تقدّمي</h1>
        <button type="button" className="ui-icon-btn tb-board" aria-label="الإعدادات" data-testid="open-settings" data-sound="open" onClick={onOpenSettings}>
          <PixelIcon name="i-tune" />
        </button>
      </header>

      <section data-testid="progress-streak" data-status={streak.status} aria-label="السلسلة">
        <p className="tb-days tb-ink">
          {days.number && (
            <b aria-hidden="true" data-testid="progress-streak-days">
              {days.number}
            </b>
          )}
          <span aria-hidden="true">{days.words}</span>
          <span className="sr-only">{streakDaysPhrase(streak.days)}</span>
        </p>
        {progress.charactersEnabled ? (
          <div className="pz-cast tb-cast" aria-hidden="true">
            {lantern !== 'sleep' && (
              <div className="pz-glow" data-size={2}>
                <i />
              </div>
            )}
            <div className="pz-student">
              <PixelCharacter who="student" state={greets ? 'happy' : 'idle'} rest="idle" playKey={`progress-${greets}`} size={112} />
            </div>
            <div className="pz-lantern" data-testid="progress-lantern" data-character-state={lantern}>
              <PixelCharacter who="lantern" state={lantern} size={112} />
            </div>
            <div className="pz-rug" />
          </div>
        ) : (
          <div className="tb-lamp-only" aria-hidden="true" style={{ backgroundImage: `url(/session/lamp-${lantern === 'sleep' ? 0 : 3}.png)` }} />
        )}
        <div className="tb-board mx-4 px-3.5 py-3.5">
          <ol className="tb-week" data-testid="progress-week" aria-label="آخر سبعة أيام">
            {week.map((d, i) => {
              const today = i === week.length - 1;
              return (
                <li key={d.iso} data-square={d.square} data-today={today || undefined} aria-label={`${today ? 'اليوم' : d.initial}: ${DAY[d.square].label}`}>
                  <PixelIcon name={DAY[d.square].icon} />
                  <span aria-hidden="true">{today ? 'اليوم' : d.initial}</span>
                </li>
              );
            })}
          </ol>
          <p className="tb-safe" data-testid="progress-freeze">
            {streak.days > 0 && (streak.freezeAvailable || streak.status === 'protected') && <PixelIcon name="day-safe" />}
            {weekLine}
          </p>
        </div>
      </section>

      {current && metrics && (
        <section className="pz-obj pz-page tb-current" data-testid="progress-current" aria-label="الحديث الحالي">
          <h2>{current.hadith.title}</h2>
          {metrics.flashcardsPracticedCount === 0 ? (
            <p data-testid="progress-first-session">ابدأ أول جلسة لترى تقدّمك هنا</p>
          ) : (
            <>
              <p data-testid="progress-memorized">{memorizedPassagesLine(metrics.flashcardsPracticedCount, metrics.flashcardsTotalCount)}</p>
              <div className="rc-bars">
                {(
                  [
                    ['الدقة', metrics.accuracyPct, 'accuracy'],
                    ['الرسوخ', metrics.retentionPct, 'retention'],
                    ['الإتقان', metrics.masteryPct, 'mastery'],
                  ] as const
                ).map(([label, value, key]) => (
                  <div key={key} data-testid={`progress-bar-${key}`}>
                    <span>{label}</span>
                    <u aria-hidden="true">
                      <i style={{ width: active ? `${Math.max(0, Math.min(100, value))}%` : 0 }} />
                    </u>
                    <b>{percentText(value)}</b>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <FortySky nodes={nodes} progress={progress} />
    </div>
  );
};

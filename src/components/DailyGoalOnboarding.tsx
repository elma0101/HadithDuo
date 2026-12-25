/**
 * The first launch, shown once: the daily goal, then (native app only) the reminder.
 * The start button is always visible; the sky follows the reminder time.
 */
import React, { useEffect, useRef, useState } from 'react';
import { onboardingCue } from '../logic/characterCues';
import { DAILY_GOAL_OPTIONS, dailyGoalShort } from '../logic/dailyGoal';
import type { DailyNewCardsLimit } from '../logic/lessonEngine';
import { toArabicDigits } from '../logic/manuscriptMap';
import { reminderDawn } from '../logic/reminderChoice';
import type { ReminderSettings } from '../logic/reminders';
import { playSoundEffect } from '../utils/sound';
import { PixelGoldButton } from './puzzles/PixelGoldButton';
import { PuzzleCast } from './puzzles/PuzzleCast';
import { SessionSky } from './puzzles/SessionSky';
import { StepPips } from './puzzles/StepPips';
import { ReminderTimeStep } from './ReminderControls';
import { PixelIcon } from './ui/PixelIcon';
import { pushSheet } from './ui/sheetStack';

const STEP_LABELS = ['الهدف اليومي', 'التذكير'];
/** The gold button, under the characters. */
const ACTION_UP_PX = 58;

interface DailyGoalOnboardingProps {
  initialGoal: DailyNewCardsLimit;
  soundEnabled: boolean;
  charactersEnabled?: boolean;
  /** The second screen: the native app only, there are no reminders on the web. */
  reminder?: { value: ReminderSettings; onChange: (value: ReminderSettings) => void };
  onComplete: (dailyNewCards: DailyNewCardsLimit) => void;
}

export const DailyGoalOnboarding: React.FC<DailyGoalOnboardingProps> = ({
  initialGoal,
  soundEnabled,
  charactersEnabled = true,
  reminder,
  onComplete,
}) => {
  const [goal, setGoal] = useState<DailyNewCardsLimit>(initialGoal);
  const [picks, setPicks] = useState(0);
  const [onReminder, setOnReminder] = useState(false);
  const content = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const reminderStep = Boolean(reminder) && onReminder;
  const tap = () => playSoundEffect('tap', soundEnabled);

  // The Android back button returns to the goal, like the arrow.
  useEffect(() => (reminderStep ? pushSheet(() => setOnReminder(false)) : undefined), [reminderStep]);

  const firstRender = useRef(true);
  useEffect(() => {
    if (!firstRender.current) {
      window.scrollTo(0, 0);
      title.current?.focus({ preventScroll: true });
    }
    firstRender.current = false;
  }, [reminderStep]);

  const goalIndex = DAILY_GOAL_OPTIONS.findIndex((o) => o.cards === goal);
  return (
    <div className="pz-stage" data-testid="daily-goal-onboarding">
      <SessionSky calm dawn={reminderStep ? reminderDawn(reminder!.value) : 0} />
      <header className="pz-top">
        {reminderStep ? (
          <button type="button" className="fl-back" aria-label="رجوع إلى الهدف" data-testid="onboarding-back" onClick={() => setOnReminder(false)}>
            <PixelIcon name="i-back" />
          </button>
        ) : (
          <span className="w-11 h-11" />
        )}
        {reminder && <StepPips labels={STEP_LABELS} done={reminderStep ? 1 : 0} current={reminderStep ? 1 : 0} />}
        <span className="w-11 h-11" />
      </header>
      <main ref={content} className="pz-main fl-main">
        <div className="fl-head tb-ink" data-solid="">
          <h1 ref={title} tabIndex={-1}>
            {reminderStep ? 'متى نذكّرك؟' : 'ما هدفك اليومي؟'}
          </h1>
          <p>{reminderStep ? 'تذكير واحد في اليوم، بمراجعاتك ومقاطعك الجديدة.' : 'كم مقطعًا جديدًا كل يوم؟ يمكنك تغييره متى شئت.'}</p>
        </div>
        {reminderStep ? (
          <ReminderTimeStep value={reminder!.value} onChange={reminder!.onChange} onTap={tap} />
        ) : (
          <div role="radiogroup" aria-label="الهدف اليومي" className="fl-options" data-picked={picks > 0 || undefined} data-solid="">
            {DAILY_GOAL_OPTIONS.map((option, i) => (
              <button
                key={option.cards}
                type="button"
                role="radio"
                aria-checked={goal === option.cards}
                data-testid={`onboarding-goal-${option.cards}`}
                className="fl-option"
                onClick={() => {
                  setGoal(option.cards);
                  setPicks((n) => n + 1);
                  tap();
                }}
              >
                <i className="fl-lamp" aria-hidden="true" style={{ backgroundImage: `url(/session/lamp-${i + 1}.png)` }} />
                <span>
                  <b>{option.name}</b>
                  <small>{dailyGoalShort(option, toArabicDigits)}</small>
                </span>
                <i className="fl-seal" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </main>
      {charactersEnabled && (
        <PuzzleCast
          cue={onboardingCue()}
          streak={0}
          flares={picks}
          lantern={{ cue: { state: picks > 0 ? 'happy' : 'idle', rest: 'idle', key: `goal-${picks}` }, glow: goalIndex + 1 }}
          up={ACTION_UP_PX}
          content={content}
          studentAway={false}
        />
      )}
      <div className="pz-action">
        {reminder && !reminderStep ? (
          <PixelGoldButton key="next" data-testid="onboarding-next-btn" onClick={() => setOnReminder(true)}>
            التالي
          </PixelGoldButton>
        ) : (
          <PixelGoldButton key="start" data-testid="onboarding-start-btn" onClick={() => onComplete(goal)}>
            ابدأ الحفظ
          </PixelGoldButton>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { ArrowLeft, Target } from 'lucide-react';
import { LearningCloudBackdrop } from './LearningCloudBackdrop';
import { DAILY_GOAL_OPTIONS, dailyGoalDetail } from '../logic/dailyGoal';
import type { DailyNewCardsLimit } from '../logic/lessonEngine';
import { toArabicDigits } from '../logic/manuscriptMap';
import { playSoundEffect } from '../utils/sound';
import { onboardingCue } from '../logic/characterCues';
import { CharacterRow } from './CharacterRow';

const ONBOARDING_MAIN_BUTTONS = ['[data-testid="onboarding-start-btn"]'];

interface DailyGoalOnboardingProps {
  initialGoal: DailyNewCardsLimit;
  soundEnabled: boolean;
  /** Animated characters setting (the student greets the learner). */
  charactersEnabled?: boolean;
  /** Extra steps (the reminder time in the native app, PR B) render between goal and start. */
  children?: React.ReactNode;
  onComplete: (dailyNewCards: DailyNewCardsLimit) => void;
}

/** First-launch onboarding (Phase 4 §1): choose a daily goal, then open the path. Shown once. */
export const DailyGoalOnboarding: React.FC<DailyGoalOnboardingProps> = ({
  initialGoal,
  soundEnabled,
  charactersEnabled = true,
  children,
  onComplete,
}) => {
  const [goal, setGoal] = useState<DailyNewCardsLimit>(initialGoal);

  return (
    <div
      data-testid="daily-goal-onboarding"
      className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex flex-col"
    >
      <LearningCloudBackdrop />
      <main className="relative z-10 flex-1 w-full max-w-md mx-auto px-5 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] flex flex-col gap-6">
        <CharacterRow
          cue={onboardingCue()}
          enabled={charactersEnabled}
          fitKey={children ? 'onboarding-with-steps' : 'onboarding'}
          fitScope='[data-testid="daily-goal-onboarding"]'
          mainButtons={ONBOARDING_MAIN_BUTTONS}
          testId="onboarding-character"
          className="-mb-3"
        />
        <header className="text-center space-y-2">
          <Target className="w-8 h-8 mx-auto text-[#f2b857]" aria-hidden="true" />
          <h1 className="font-hadith text-3xl font-bold text-[#faeccb]">ما هدفك اليومي؟</h1>
          <p className="text-sm text-[#b4bad6] leading-relaxed">
            اختر عدد المقاطع الجديدة كل يوم. المراجعات تُضاف تلقائيًا، ويمكنك تغيير هدفك من الإعدادات متى شئت.
          </p>
        </header>

        <div role="radiogroup" aria-label="الهدف اليومي" className="space-y-3">
          {DAILY_GOAL_OPTIONS.map((option) => {
            const selected = goal === option.cards;
            return (
              <button
                key={option.cards}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`onboarding-goal-${option.cards}`}
                onClick={() => {
                  setGoal(option.cards);
                  playSoundEffect('tap', soundEnabled);
                }}
                className={`w-full text-right rounded-2xl px-5 py-4 border transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#f2b857] bg-[#f2b857]/14 shadow-[0_0_24px_rgba(242,184,87,0.18)]'
                    : 'border-[#f2b857]/25 bg-[#181b30]/88 hover:border-[#f2b857]/60'
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="text-lg font-bold text-[#faeccb]">{option.name}</span>
                  <span
                    aria-hidden="true"
                    className={`w-4 h-4 rounded-full border-2 shrink-0 ${
                      selected ? 'border-[#ffe496] bg-[#f2b857]' : 'border-[#f2b857]/45'
                    }`}
                  />
                </span>
                <span className="block mt-1 text-sm text-[#cfd3ea] tabular-nums">
                  {dailyGoalDetail(option, toArabicDigits)}
                </span>
              </button>
            );
          })}
        </div>

        {children}

        <button
          type="button"
          data-testid="onboarding-start-btn"
          onClick={() => onComplete(goal)}
          className="tactile-gold mt-auto w-full rounded-2xl py-4 text-lg font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          ابدأ الحفظ
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
      </main>
    </div>
  );
};

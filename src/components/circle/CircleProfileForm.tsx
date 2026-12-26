/** Name and emblem: two fixed lists, no free text. For joining, and later from the top of the tab. */
import React, { useState } from 'react';
import { CIRCLE_ADJECTIVES, CIRCLE_EMBLEMS, CIRCLE_NOUNS, circleNameText, type CircleProfile } from '../../logic/circleNames';
import { CIRCLE_PROBLEM_TEXT } from '../../logic/circleView';
import type { CircleResult } from '../../utils/circle';
import { GoldButton } from '../ui/GoldButton';
import { PixelIcon } from '../ui/PixelIcon';
import { tapLight } from '../ui/haptics';
import { Emblem } from './Ranking';

const EMBLEM_LABEL: Record<(typeof CIRCLE_EMBLEMS)[number], string> = {
  lantern: 'سراج', star: 'نجمة', moon: 'هلال', book: 'كتاب', pen: 'قلم', palm: 'نخلة',
  mountain: 'جبل', gate: 'بوابة', jug: 'إبريق', sun: 'شمس', boat: 'زورق', flower: 'زهرة',
};

const pick = (length: number) => Math.floor(Math.random() * length);
export const randomProfile = (): CircleProfile => ({
  noun: pick(CIRCLE_NOUNS.length),
  adjective: pick(CIRCLE_ADJECTIVES.length),
  emblem: pick(CIRCLE_EMBLEMS.length),
});

interface CircleProfileFormProps {
  initial: CircleProfile;
  joining: boolean;
  /** Already changed this week: shown, not changeable. */
  locked?: boolean;
  onBack: () => void;
  onSubmit: (profile: CircleProfile) => Promise<CircleResult<void>>;
  onDone: () => void;
}

export const CircleProfileForm: React.FC<CircleProfileFormProps> = ({ initial, joining, locked = false, onBack, onSubmit, onDone }) => {
  const [profile, setProfile] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = (part: Partial<CircleProfile>) => {
    setProblem(null);
    setProfile((p) => ({ ...p, ...part }));
  };
  const anotherName = () => {
    // Both words change, so the new name never looks like the old one.
    const other = (now: number, length: number) => (now + 1 + pick(length - 1)) % length;
    choose({ noun: other(profile.noun, CIRCLE_NOUNS.length), adjective: other(profile.adjective, CIRCLE_ADJECTIVES.length) });
  };
  const submit = async () => {
    const same = profile.noun === initial.noun && profile.adjective === initial.adjective && profile.emblem === initial.emblem;
    if (locked || (!joining && same)) return onDone();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const res = await onSubmit(profile);
    setBusy(false);
    if ('problem' in res) setProblem(`${CIRCLE_PROBLEM_TEXT[res.problem]}${res.problem === 'offline' ? ' لم يُحفظ شيء.' : ''}`);
    else onDone();
  };
  const onArrow = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: 1, ArrowDown: 4, ArrowRight: -1, ArrowUp: -4 }[e.key];
    if (!step || locked) return;
    e.preventDefault();
    const emblem = (profile.emblem + step + CIRCLE_EMBLEMS.length) % CIRCLE_EMBLEMS.length;
    choose({ emblem });
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[emblem]?.focus();
  };

  return (
    <div className="ui-column cr-screen" data-testid="circle-profile-form">
      <header className="cr-form-head">
        <button type="button" className="ui-icon-btn tb-board" aria-label="رجوع" data-testid="circle-profile-back" data-sound="back" onClick={onBack}>
          <PixelIcon name="i-back" />
        </button>
        <h1 className="tb-h1 tb-ink">اسمك في الحلقة</h1>
      </header>
      <div className="cr-name">
        <span aria-live="polite" data-testid="circle-name">
          {circleNameText(profile)}
        </span>
        {!locked && (
          <button type="button" data-testid="circle-other-name" onClick={anotherName}>
            <PixelIcon name="i-again" />
            اسم آخر
          </button>
        )}
      </div>
      <h2 className="cr-h2 tb-ink" id="circle-emblem-title">
        {locked ? 'رمزك' : 'اختر رمزك'}
      </h2>
      <div className="tb-board cr-emblems" role="radiogroup" aria-labelledby="circle-emblem-title" onKeyDown={onArrow}>
        {CIRCLE_EMBLEMS.map((id, emblem) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={profile.emblem === emblem}
            aria-label={EMBLEM_LABEL[id]}
            tabIndex={profile.emblem === emblem ? 0 : -1}
            disabled={locked && profile.emblem !== emblem}
            data-testid={`circle-emblem-${id}`}
            onClick={() => {
              if (locked) return;
              tapLight();
              choose({ emblem });
            }}
          >
            <Emblem emblem={emblem} />
          </button>
        ))}
      </div>
      <p className="cr-note tb-ink" role="status" data-testid="circle-profile-note">
        {problem ?? (locked ? CIRCLE_PROBLEM_TEXT.too_soon : 'يمكنك تغييرهما مرة كل أسبوع.')}
      </p>
      <div className="cr-cta">
        <GoldButton disabled={busy} data-testid="circle-profile-submit" onClick={() => void submit()}>
          {busy ? 'لحظة…' : joining ? 'ادخل الحلقة' : locked ? 'حسنًا' : 'احفظ'}
        </GoldButton>
      </div>
    </div>
  );
};

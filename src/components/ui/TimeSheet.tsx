/**
 * The time of the daily reminder: two wheels, morning or evening, and the sky of that hour.
 * Only «حفظ الوقت» changes the time; every other way out leaves it as it was.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { countedNoun } from '../../logic/countedNouns';
import { formatNumber } from '../../logic/numbers';
import { clockPhrase } from '../../logic/reminderChoice';
import { changeDraft, draftTime, HOURS, minuteChoices, openDraft, skyLight } from '../../logic/timeDraft';
import { usePrefersReducedMotion } from '../PixelCharacter';
import { PixelGoldButton } from '../puzzles/PixelGoldButton';
import { BottomSheet } from './BottomSheet';
import { playButtonSound } from '../../utils/buttonSounds';
import { tapLight } from './haptics';
import { PixelIcon } from './PixelIcon';

const ROW_PX = 48;
/** The list is repeated and brought back to its middle at rest, so a wheel never ends. */
const LOOPS = 25;
const REST_MS = 160;

const HOUR_WORDS = [
  'الواحدة', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة',
  'السابعة', 'الثامنة', 'التاسعة', 'العاشرة', 'الحادية عشرة', 'الثانية عشرة',
];
const hourText = (hour: number) => HOUR_WORDS[hour - 1];
const minuteText = (minute: number) =>
  minute === 0 ? 'تمام الساعة' : countedNoun(minute, { one: 'دقيقة واحدة', two: 'دقيقتان', few: 'دقائق', many: 'دقيقة' });

interface WheelProps {
  label: string;
  testId: string;
  values: number[];
  value: number;
  show: (value: number) => string;
  say: (value: number) => string;
  /** Takes the focus when the sheet opens. */
  first?: boolean;
  onChange: (value: number) => void;
}

const Wheel: React.FC<WheelProps> = ({ label, testId, values, value, show, say, first, onChange }) => {
  const reduced = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const count = values.length;
  const middle = Math.floor(LOOPS / 2) * count;
  const row = useRef(middle + values.indexOf(value));
  const touching = useRef(false);
  const rest = useRef(0);

  const mark = (next: number) => {
    const rows = box.current!.children;
    rows[row.current].removeAttribute('data-on');
    row.current = next;
    rows[next].setAttribute('data-on', '');
  };
  const scrollToRow = (next: number, smooth = false) =>
    box.current!.scrollTo({ top: (next - 1) * ROW_PX, behavior: smooth && !reduced ? 'smooth' : 'instant' });
  /** The same number in the middle copy of the list: nothing moves on the screen. */
  const recentre = () => {
    const home = middle + (row.current % count);
    if (home === row.current) return;
    const shift = (home - row.current) * ROW_PX;
    mark(home);
    box.current!.scrollTop += shift;
  };

  useLayoutEffect(() => {
    scrollToRow(row.current);
    mark(row.current);
    return () => window.clearTimeout(rest.current);
  }, []);

  const onScroll = () => {
    const el = box.current!;
    const next = Math.max(0, Math.min(el.children.length - 1, Math.round(el.scrollTop / ROW_PX) + 1));
    if (next !== row.current) {
      const changed = next % count !== row.current % count;
      mark(next);
      if (changed) {
        tapLight();
        playButtonSound('key', 0.5);
        onChange(values[next % count]);
      }
    }
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      if (!touching.current) recentre();
    }, REST_MS);
  };

  return (
    <div
      ref={box}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={values[0]}
      aria-valuemax={values[count - 1]}
      aria-valuenow={value}
      aria-valuetext={say(value)}
      data-testid={testId}
      data-sheet-still=""
      data-sheet-focus={first ? '' : undefined}
      className="ts-wheel"
      onScroll={onScroll}
      onTouchStart={() => {
        touching.current = true;
        recentre();
      }}
      onTouchEnd={() => (touching.current = false)}
      onTouchCancel={() => (touching.current = false)}
      onKeyDown={(e) => {
        const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        recentre();
        scrollToRow(row.current + step);
        onScroll();
      }}
      onClick={(e) => {
        const tapped = [...box.current!.children].indexOf(e.target as Element);
        if (tapped >= 0) scrollToRow(tapped, true);
      }}
    >
      {Array.from({ length: LOOPS * count }, (_, i) => (
        <div key={i} aria-hidden="true">
          {show(values[i % count])}
        </div>
      ))}
    </div>
  );
};

const TimeSheetBody: React.FC<{ time: string; onClose: () => void; onSave: (time: string) => void }> = ({ time, onClose, onSave }) => {
  const [draft, setDraft] = useState(() => openDraft(time));
  const [minutes] = useState(() => minuteChoices(draft.minute));
  const { sun, rise } = skyLight(draft);
  return (
    <div className="ts">
      <div className="ts-sky" aria-hidden="true" style={{ backgroundPositionX: `calc(50% + ${(24 - draft.sky) * 24}px)` }}>
        <i
          style={{
            backgroundImage: `url(/ui/${sun ? 'i-sun' : 'i-moon'}.png)`,
            transform: `translateY(${-2 * Math.round(4 + rise * 12)}px)`,
          }}
        />
      </div>
      <p className="ts-line" aria-live="polite" data-testid="time-sheet-line">
        كل يوم، <b>{clockPhrase(draftTime(draft))}</b>
      </p>
      <div className="ts-pick">
        <div className="ts-wheels" dir="ltr">
          <Wheel first label="الساعة" testId="time-sheet-hour" values={HOURS} value={draft.hour} show={formatNumber} say={hourText} onChange={(hour) => setDraft((d) => changeDraft(d, { hour }))} />
          <b aria-hidden="true">:</b>
          <Wheel label="الدقيقة" testId="time-sheet-minute" values={minutes} value={draft.minute} show={(m) => formatNumber(String(m).padStart(2, '0'))} say={minuteText} onChange={(minute) => setDraft((d) => changeDraft(d, { minute }))} />
        </div>
        <div className="ts-half" role="group" aria-label="صباحًا أو مساءً">
          {([['صباحًا', 'i-sun', false], ['مساءً', 'i-moon', true]] as const).map(([name, icon, evening]) => (
            <button
              key={icon}
              type="button"
              className="ts-key"
              aria-pressed={draft.evening === evening}
              data-testid={evening ? 'time-sheet-evening' : 'time-sheet-morning'}
              onClick={() => {
                tapLight();
                setDraft((d) => changeDraft(d, { evening }));
              }}
            >
              <PixelIcon name={icon} />
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="ts-end">
        <PixelGoldButton
          data-testid="time-sheet-save"
          onClick={() => {
            onSave(draftTime(draft));
            onClose();
          }}
        >
          حفظ الوقت
        </PixelGoldButton>
        <button type="button" className="ts-key" data-testid="time-sheet-cancel" data-sound="back" onClick={onClose}>
          إلغاء
        </button>
      </div>
    </div>
  );
};

/** `time` is the saved one (`HH:MM`, 24 h); `onSave` gets the new one in the same format. */
export const TimeSheet: React.FC<{ open: boolean; time: string; onClose: () => void; onSave: (time: string) => void }> = ({ open, onClose, ...body }) => (
  <BottomSheet open={open} onClose={onClose} label="وقت التذكير" testId="time-sheet">
    <TimeSheetBody onClose={onClose} {...body} />
  </BottomSheet>
);

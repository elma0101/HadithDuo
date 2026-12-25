import React, { useRef, useState } from 'react';
import { Bell, Clock } from 'lucide-react';
import { LanternSwitch } from './ui/LanternSwitch';
import { PixelIcon } from './ui/PixelIcon';
import { clockDigits, clockPhrase, FIRST_OTHER_TIME, REMINDER_PRESETS } from '../logic/reminderChoice';
import { DEFAULT_REMINDER_TIME, type ReminderSettings } from '../logic/reminders';
import type { ReminderPermission } from '../utils/reminderNotifications';

/** Native time picker (24 h value `HH:MM`); shown left-to-right like any clock. */
const TimeInput: React.FC<{
  value: string;
  disabled?: boolean;
  testId: string;
  onChange: (time: string) => void;
}> = ({ value, disabled, testId, onChange }) => (
  <input
    type="time"
    dir="ltr"
    required
    data-testid={testId}
    aria-label="وقت التذكير"
    value={value}
    disabled={disabled}
    onChange={(event) => {
      if (event.target.value) onChange(event.target.value);
    }}
    className="rm-time"
  />
);

/**
 * «التذكير معطّل من إعدادات الجهاز». The button asks again while the system still allows it
 * ('prompt'), otherwise opens the app's notification settings ('denied').
 */
export const ReminderBlockedNotice: React.FC<{ canAsk: boolean; onFix: () => void }> = ({ canAsk, onFix }) => (
  <div
    data-testid="reminder-blocked"
    role="status"
    className="tb-board rm-blocked"
  >
    <p>
      <PixelIcon name="i-bell-off" />
      <span>التذكير معطّل من إعدادات الجهاز. اسمح للتطبيق بإرسال الإشعارات ليصلك التذكير.</span>
    </p>
    <button type="button" data-testid="reminder-open-settings" onClick={onFix}>
      {canAsk ? 'السماح بالإشعارات' : 'فتح إعدادات الإشعارات'}
    </button>
  </div>
);

/**
 * First launch, «متى نذكّرك؟» (native app only): three ready times, «وقت آخر» with the
 * phone's own time picker, or no reminder.
 */
export const ReminderTimeStep: React.FC<{
  value: ReminderSettings;
  onChange: (value: ReminderSettings) => void;
  onTap: () => void;
}> = ({ value, onChange, onTap }) => {
  const picker = useRef<HTMLInputElement>(null);
  const isPreset = REMINDER_PRESETS.some((p) => p.time === value.time);
  // A time picked under «وقت آخر» stays there, even when it equals a ready one.
  const [other, setOther] = useState<string | null>(isPreset ? null : value.time);
  const [onOther, setOnOther] = useState(!isPreset);

  const choose = (next: ReminderSettings, isOther: boolean) => {
    setOnOther(isOther);
    onChange(next);
    onTap();
  };
  const openPicker = () => {
    const time = other ?? FIRST_OTHER_TIME;
    setOther(time);
    // Chosen at once: the picker sends nothing when its first time is accepted.
    choose({ enabled: true, time }, true);
    const input = picker.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
      input.click();
    }
  };

  const otherChosen = value.enabled && onOther;
  return (
    <div data-testid="onboarding-reminder-step" role="radiogroup" aria-label="التذكير اليومي" className="fl-options" data-solid="">
      <div className="fl-times">
        {REMINDER_PRESETS.map((preset) => (
          <button
            key={preset.time}
            type="button"
            role="radio"
            aria-checked={value.enabled && !onOther && value.time === preset.time}
            data-testid={`onboarding-reminder-${preset.time.slice(0, 2)}`}
            className="fl-option"
            onClick={() => choose({ enabled: true, time: preset.time }, false)}
          >
            <PixelIcon name={preset.icon} />
            <b>{preset.name}</b>
            <small>{clockDigits(preset.time)}</small>
          </button>
        ))}
      </div>
      <div className="fl-other">
        <input
          ref={picker}
          type="time"
          required
          tabIndex={-1}
          aria-hidden="true"
          data-testid="onboarding-reminder-time"
          value={other ?? FIRST_OTHER_TIME}
          onChange={(event) => {
            const time = event.target.value;
            if (!time) return;
            setOther(time);
            setOnOther(true);
            onChange({ enabled: true, time });
          }}
        />
        <button
          type="button"
          role="radio"
          aria-checked={otherChosen}
          data-testid="onboarding-reminder-other"
          className="fl-option is-low"
          onClick={openPicker}
        >
          <PixelIcon name="i-clock" />
          <span>
            <b>وقت آخر</b>
          </span>
          {otherChosen && <em>{clockPhrase(value.time)}</em>}
        </button>
      </div>
      <button
        type="button"
        role="radio"
        aria-checked={!value.enabled}
        data-testid="onboarding-reminder-off"
        className="fl-option is-low"
        onClick={() => choose({ ...value, enabled: false }, onOther)}
      >
        <PixelIcon name="i-bell-off" />
        <span>
          <b>بلا تذكير</b>
        </span>
      </button>
    </div>
  );
};

/**
 * Settings «التذكير اليومي» rows (native app only): the switch, the time as a second row
 * when on, and the blocked notice when the phone refuses notifications.
 */
export const ReminderRows: React.FC<{
  value: ReminderSettings;
  permission: ReminderPermission;
  onChange: (value: ReminderSettings) => void;
  /** Ask again ('prompt') or open the system settings ('denied'). */
  onFixPermission: () => void;
}> = ({ value, permission, onChange, onFixPermission }) => (
  <>
    <LanternSwitch
      testId="reminder-toggle"
      icon={<Bell aria-hidden="true" />}
      label="التذكير اليومي"
      checked={value.enabled}
      onChange={(enabled) => onChange({ ...value, enabled, time: value.time || DEFAULT_REMINDER_TIME })}
    />
    {value.enabled && (
      <label className="ui-row" data-testid="reminder-section">
        <Clock aria-hidden="true" />
        <span className="ui-row-label">وقت التذكير</span>
        <TimeInput testId="reminder-time" value={value.time} onChange={(time) => onChange({ enabled: true, time })} />
      </label>
    )}
    {value.enabled && (permission === 'denied' || permission === 'prompt') && (
      <div className="ui-row">
        <ReminderBlockedNotice canAsk={permission === 'prompt'} onFix={onFixPermission} />
      </div>
    )}
  </>
);

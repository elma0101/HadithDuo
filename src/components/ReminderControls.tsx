import React, { useState } from 'react';
import { Bell, Clock } from 'lucide-react';
import { LanternSwitch } from './ui/LanternSwitch';
import { PixelIcon } from './ui/PixelIcon';
import { TimeSheet } from './ui/TimeSheet';
import { clockDigits, clockPhrase, REMINDER_PRESETS } from '../logic/reminderChoice';
import { DEFAULT_REMINDER_TIME, type ReminderSettings } from '../logic/reminders';
import type { ReminderPermission } from '../utils/reminderNotifications';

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
 * time sheet, or no reminder.
 */
export const ReminderTimeStep: React.FC<{
  value: ReminderSettings;
  onChange: (value: ReminderSettings) => void;
  onTap: () => void;
}> = ({ value, onChange, onTap }) => {
  const [picking, setPicking] = useState(false);
  const otherChosen = value.enabled && !REMINDER_PRESETS.some((p) => p.time === value.time);

  const choose = (next: ReminderSettings) => {
    onChange(next);
    onTap();
  };

  return (
    <div data-testid="onboarding-reminder-step" role="radiogroup" aria-label="التذكير اليومي" className="fl-options" data-solid="">
      <div className="fl-times">
        {REMINDER_PRESETS.map((preset) => (
          <button
            key={preset.time}
            type="button"
            role="radio"
            aria-checked={value.enabled && value.time === preset.time}
            data-testid={`onboarding-reminder-${preset.time.slice(0, 2)}`}
            className="fl-option"
            onClick={() => choose({ enabled: true, time: preset.time })}
          >
            <PixelIcon name={preset.icon} />
            <b>{preset.name}</b>
            <small>{clockDigits(preset.time)}</small>
          </button>
        ))}
      </div>
      <button
        type="button"
        role="radio"
        aria-checked={otherChosen}
        aria-haspopup="dialog"
        data-testid="onboarding-reminder-time"
        className="fl-option is-low"
        onClick={() => {
          setPicking(true);
          onTap();
        }}
      >
        <PixelIcon name="i-clock" />
        <span>
          <b>وقت آخر</b>
        </span>
        {otherChosen && <em>{clockPhrase(value.time)}</em>}
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={!value.enabled}
        data-testid="onboarding-reminder-off"
        className="fl-option is-low"
        onClick={() => choose({ ...value, enabled: false })}
      >
        <PixelIcon name="i-bell-off" />
        <span>
          <b>بلا تذكير</b>
        </span>
      </button>
      <TimeSheet
        open={picking}
        time={value.enabled ? value.time : DEFAULT_REMINDER_TIME}
        onClose={() => setPicking(false)}
        onSave={(time) => onChange({ enabled: true, time })}
      />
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
}> = ({ value, permission, onChange, onFixPermission }) => {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <LanternSwitch
        testId="reminder-toggle"
        icon={<Bell aria-hidden="true" />}
        label="التذكير اليومي"
        checked={value.enabled}
        onChange={(enabled) => onChange({ ...value, enabled, time: value.time || DEFAULT_REMINDER_TIME })}
      />
      {value.enabled && (
        <button type="button" className="ui-row" aria-haspopup="dialog" data-testid="reminder-time" onClick={() => setPicking(true)}>
          <Clock aria-hidden="true" />
          <span className="ui-row-label">وقت التذكير</span>
          <span className="rm-time">{clockPhrase(value.time)}</span>
        </button>
      )}
      {value.enabled && (permission === 'denied' || permission === 'prompt') && (
        <div className="ui-row">
          <ReminderBlockedNotice canAsk={permission === 'prompt'} onFix={onFixPermission} />
        </div>
      )}
      <TimeSheet
        open={picking}
        time={value.time}
        onClose={() => setPicking(false)}
        onSave={(time) => onChange({ enabled: true, time })}
      />
    </>
  );
};

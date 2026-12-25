import React from 'react';
import { Bell, BellOff, Clock, Settings2 } from 'lucide-react';
import { LanternSwitch } from './ui/LanternSwitch';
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
    className="rounded-xl bg-[#202442] border border-[#f2b857]/35 px-3 py-1.5 text-lg font-bold text-[#faeccb] tabular-nums [color-scheme:dark] focus:outline-none focus:border-[#ffe496] disabled:opacity-45"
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
    className="w-full rounded-xl border border-[#e8826d]/40 bg-[#e8826d]/10 px-4 py-3 space-y-2"
  >
    <p className="text-sm text-[#faeccb] leading-relaxed flex items-start gap-2">
      <BellOff className="w-4 h-4 mt-0.5 text-[#e8826d] shrink-0" aria-hidden="true" />
      <span>
        التذكير معطّل من إعدادات الجهاز. اسمح للتطبيق بإرسال الإشعارات ليصلك التذكير.
      </span>
    </p>
    <button
      type="button"
      data-testid="reminder-open-settings"
      onClick={onFix}
      className="inline-flex items-center gap-2 rounded-lg border border-[#f2b857]/45 px-3 py-1.5 text-xs font-semibold text-[#faeccb] hover:border-[#ffe496] cursor-pointer"
    >
      <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
      {canAsk ? 'السماح بالإشعارات' : 'فتح إعدادات الإشعارات'}
    </button>
  </div>
);

/** Onboarding step «متى نذكّرك؟» (native app only): a time, or «لا أريد تذكيرًا». */
export const ReminderTimeStep: React.FC<{
  value: ReminderSettings;
  onChange: (value: ReminderSettings) => void;
}> = ({ value, onChange }) => {
  const choice = (enabled: boolean, selected: boolean) =>
    `w-full text-right rounded-2xl px-5 py-4 border transition-colors cursor-pointer ${
      selected === enabled
        ? 'border-[#f2b857] bg-[#f2b857]/14'
        : 'border-[#f2b857]/25 bg-[#181b30]/88 hover:border-[#f2b857]/60'
    }`;
  return (
    <section data-testid="onboarding-reminder-step" className="space-y-3">
      <h2 className="font-hadith text-2xl font-bold text-[#faeccb] text-center">متى نذكّرك؟</h2>
      <p className="text-sm text-[#b4bad6] text-center leading-relaxed">
        تذكير واحد في اليوم بمراجعاتك ومقاطعك الجديدة.
      </p>
      <div role="radiogroup" aria-label="التذكير اليومي" className="space-y-3">
        <div className={choice(true, value.enabled)}>
          <button
            type="button"
            role="radio"
            aria-checked={value.enabled}
            data-testid="onboarding-reminder-on"
            onClick={() => onChange({ ...value, enabled: true })}
            className="w-full flex items-center justify-between gap-3 text-right cursor-pointer"
          >
            <span className="flex items-center gap-2 text-lg font-bold text-[#faeccb]">
              <Bell className="w-5 h-5 text-[#f2b857]" aria-hidden="true" />
              ذكّرني كل يوم
            </span>
            <span
              aria-hidden="true"
              className={`w-4 h-4 rounded-full border-2 shrink-0 ${
                value.enabled ? 'border-[#ffe496] bg-[#f2b857]' : 'border-[#f2b857]/45'
              }`}
            />
          </button>
          {value.enabled && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-sm text-[#cfd3ea]">في الساعة</span>
              <TimeInput
                testId="onboarding-reminder-time"
                value={value.time}
                onChange={(time) => onChange({ enabled: true, time })}
              />
            </div>
          )}
        </div>
        <button
          type="button"
          role="radio"
          aria-checked={!value.enabled}
          data-testid="onboarding-reminder-off"
          onClick={() => onChange({ ...value, enabled: false })}
          className={`${choice(false, value.enabled)} flex items-center justify-between gap-3`}
        >
          <span className="flex items-center gap-2 text-base font-bold text-[#faeccb]">
            <BellOff className="w-5 h-5 text-[#989ec2]" aria-hidden="true" />
            لا أريد تذكيرًا
          </span>
          <span
            aria-hidden="true"
            className={`w-4 h-4 rounded-full border-2 shrink-0 ${
              !value.enabled ? 'border-[#ffe496] bg-[#f2b857]' : 'border-[#f2b857]/45'
            }`}
          />
        </button>
      </div>
    </section>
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

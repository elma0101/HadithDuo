import React from 'react';
import { Bell, BellOff, Settings2 } from 'lucide-react';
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
    className="rounded-xl bg-[#202442] border border-[#f2b857]/35 px-3 py-2 text-lg font-bold text-[#faeccb] tabular-nums [color-scheme:dark] focus:outline-none focus:border-[#ffe496] disabled:opacity-45"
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
    className="rounded-xl border border-[#e8826d]/40 bg-[#e8826d]/10 px-4 py-3 space-y-2"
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

/** Settings «التذكير اليومي» (native app only): on/off, time, and the blocked notice. */
export const ReminderSettingsSection: React.FC<{
  value: ReminderSettings;
  permission: ReminderPermission;
  onChange: (value: ReminderSettings) => void;
  /** Ask again ('prompt') or open the system settings ('denied'). */
  onFixPermission: () => void;
}> = ({ value, permission, onChange, onFixPermission }) => (
  <div data-testid="reminder-section" className="border-t border-[#f2b857]/15 pt-6 space-y-3">
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-base font-bold text-[#faeccb] flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#f2b857] shrink-0" />
          <span>التذكير اليومي</span>
        </div>
        <p className="text-xs text-[#989ec2] mt-1 leading-relaxed">
          إشعار واحد في اليوم بعدد مراجعاتك، ولا يصلك إن كنت قد تدرّبت قبله. يُجدول على جهازك فقط.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value.enabled}
        data-testid="reminder-toggle"
        onClick={() => onChange({ ...value, enabled: !value.enabled, time: value.time || DEFAULT_REMINDER_TIME })}
        className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          value.enabled
            ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#ffe496]'
            : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
        }`}
      >
        {value.enabled ? 'مفعّل' : 'مغلق'}
      </button>
    </div>
    {value.enabled && (
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-[#cfd3ea]">وقت التذكير</span>
        <TimeInput testId="reminder-time" value={value.time} onChange={(time) => onChange({ enabled: true, time })} />
      </div>
    )}
    {value.enabled && (permission === 'denied' || permission === 'prompt') && (
      <ReminderBlockedNotice canAsk={permission === 'prompt'} onFix={onFixPermission} />
    )}
  </div>
);

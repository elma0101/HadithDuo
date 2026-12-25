import assert from 'node:assert/strict';
import test from 'node:test';
import { clockDigits, clockPhrase, reminderDawn, REMINDER_PRESETS } from './reminderChoice';
import { DEFAULT_REMINDER_TIME } from './reminders';

test('the reminder time in Arabic, on a 12-hour clock', () => {
  assert.equal(clockPhrase('21:30'), '٩:٣٠ مساءً');
  assert.equal(clockPhrase('07:05'), '٧:٠٥ صباحًا');
  assert.equal(clockPhrase('00:00'), '١٢:٠٠ صباحًا');
  assert.equal(clockPhrase('12:15'), '١٢:١٥ مساءً');
  assert.deepEqual(REMINDER_PRESETS.map((p) => clockDigits(p.time)), ['٧:٠٠', '٥:٠٠', '٨:٠٠']);
});

test('the time chosen at first is one of the three ready ones', () => {
  assert.ok(REMINDER_PRESETS.some((p) => p.time === DEFAULT_REMINDER_TIME));
});

test('the sky follows the time: sunrise, dusk, night; night without a reminder', () => {
  const sky = (time: string, enabled = true) => reminderDawn({ enabled, time });
  assert.deepEqual(['07:00', '17:00', '20:00', '03:00'].map((t) => sky(t)), [1, 4 / 6, 0, 0]);
  assert.equal(sky('07:00', false), 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { clockDigits, clockPhrase, reminderDawn, REMINDER_PRESETS } from './reminderChoice';
import { DEFAULT_REMINDER_TIME } from './reminders';

test('the reminder time in Arabic, on a 12-hour clock', () => {
  assert.equal(clockPhrase('21:30'), '9:30 مساءً');
  assert.equal(clockPhrase('07:05'), '7:05 صباحًا');
  assert.equal(clockPhrase('00:00'), '12:00 صباحًا');
  assert.equal(clockPhrase('12:15'), '12:15 مساءً');
  assert.deepEqual(REMINDER_PRESETS.map((p) => clockDigits(p.time)), ['7:00', '5:00', '8:00']);
});

test('the time chosen at first is one of the three ready ones', () => {
  assert.ok(REMINDER_PRESETS.some((p) => p.time === DEFAULT_REMINDER_TIME));
});

test('the sky follows the time: sunrise, dusk, night; night without a reminder', () => {
  const sky = (time: string, enabled = true) => reminderDawn({ enabled, time });
  assert.deepEqual(['07:00', '17:00', '20:00', '03:00'].map((t) => sky(t)), [1, 4 / 6, 0, 0]);
  assert.equal(sky('07:00', false), 0);
});

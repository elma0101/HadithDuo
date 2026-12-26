import assert from 'node:assert/strict';
import test from 'node:test';
import { changeDraft, draftTime, minuteChoices, openDraft, skyLight } from './timeDraft';

test('12 in the morning is midnight, 12 in the evening is noon', () => {
  const draft = openDraft('20:00');
  assert.equal(draftTime(changeDraft(draft, { hour: 12, evening: false })), '00:00');
  assert.equal(draftTime(changeDraft(draft, { hour: 12, evening: true })), '12:00');
});

test('every minute of the day opens and saves unchanged', () => {
  for (let m = 0; m < 24 * 60; m++) {
    const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    assert.equal(draftTime(openDraft(time)), time);
  }
  assert.ok(minuteChoices(openDraft('20:07').minute).includes(7));
  assert.equal(minuteChoices(7).length, 13);
  assert.equal(minuteChoices(30).length, 12);
});

test('a change makes a new draft and leaves the opened one as it was', () => {
  const opened = Object.freeze(openDraft('20:07'));
  changeDraft(opened, { hour: 3, minute: 40, evening: false });
  assert.equal(draftTime(opened), '20:07');
});

test('the sky takes the shortest way, also past midnight', () => {
  const late = openDraft('23:00');
  assert.equal(changeDraft(late, { hour: 12, evening: false }).sky, 24);
  assert.equal(changeDraft(openDraft('01:00'), { hour: 11, evening: true }).sky, -1);
  assert.equal(changeDraft(openDraft('08:00'), { hour: 9 }).sky, 9);
});

test('the sun from 6:00 to 18:00, highest at noon; the moon highest at midnight', () => {
  assert.deepEqual(['05:59', '06:00', '17:59', '18:00'].map((t) => skyLight(openDraft(t)).sun), [false, true, true, false]);
  assert.equal(skyLight(openDraft('12:00')).rise, 1);
  assert.equal(skyLight(openDraft('00:00')).rise, 1);
});

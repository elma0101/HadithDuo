import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listHadiths } from '../content/registry';
import type { HadithContent } from '../content/types';
import { formatHadithText } from './lessonEngine';
import { dailyGoalName, settingsSample, voiceShortLabel } from './settingsView';

const ALL = listHadiths({ includeDrafts: true });

test('settings sample: a short quoted clause from reviewed content only', () => {
  const sample = settingsSample(ALL);
  assert.ok(sample);
  const reviewed = ALL.filter((h) => h.reviewStatus === 'reviewed');
  const card = reviewed.flatMap((h) => h.cards).find((c) => c.text === sample.cardText);
  assert.ok(card, 'the sample comes from a reviewed card');
  assert.ok(card.text.includes(sample.words), 'the words are copied, not rewritten');
  const count = sample.words.split(' ').length;
  assert.ok(count >= 4 && count <= 6, `4–6 words, got ${count}`);
  // The tashkeel switch visibly changes it.
  assert.notEqual(formatHadithText(sample.words, false), formatHadithText(sample.words, true));
});

test('settings sample: falls back to the first words, or nothing without reviewed content', () => {
  const card = (text: string) => ({ id: 'x-c1', text }) as HadithContent['cards'][number];
  const noQuote = { order: 5, reviewStatus: 'reviewed', cards: [card('كَلِمَةٌ أُولَى ثَانِيَةٌ ثَالِثَةٌ رَابِعَةٌ خَامِسَةٌ سَادِسَةٌ سَابِعَةٌ، ثُمَّ')] } as HadithContent;
  assert.deepEqual(settingsSample([noQuote]), {
    words: 'كَلِمَةٌ أُولَى ثَانِيَةٌ ثَالِثَةٌ رَابِعَةٌ خَامِسَةٌ',
    cardText: noQuote.cards[0].text,
  });
  assert.equal(settingsSample([{ ...noQuote, reviewStatus: 'draft' }]), null);
  assert.equal(settingsSample([]), null);
});

test('settings rows: daily goal and voice names', () => {
  assert.equal(dailyGoalName(3), 'خفيف');
  assert.equal(dailyGoalName(5), 'منتظم');
  assert.equal(dailyGoalName(8), 'مكثف');
  assert.equal(voiceShortLabel('Charon'), 'عميق وقور');
  assert.equal(voiceShortLabel('Puck'), 'دافئ هادئ');
});

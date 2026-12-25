import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReminderSchedule,
  parseReminderTime,
  predictDueCount,
  REMINDER_DAYS,
  reviewsPhrase,
  sanitizeReminderSettings,
  streakPhrase,
} from './reminders';
import { createFreshProgress } from './progressStorage';
import { createProgressionContext } from './manuscriptMap';
import type { FlashcardProgress } from './flashcardEngine';
import type { UserProgress } from './lessonEngine';
import { isoDateToDayNumber } from './dates';
import { getHadith, getHadithCards, JIBRIL_HADITH_ID } from '../content/registry';

const TODAY = '2026-12-23';
const TODAY_DAY = isoDateToDayNumber(TODAY) as number;
const ON = { enabled: true, time: '20:00' };
const morning = new Date(2026, 11, 23, 9, 0); // local 09:00 on TODAY
const JIBRIL_CARDS = getHadithCards(JIBRIL_HADITH_ID).map((c) => c.id);
const JIBRIL_TITLE = getHadith(JIBRIL_HADITH_ID)?.title as string;

function cardDueOn(cardId: string, dueDay: number): FlashcardProgress {
  return {
    cardId,
    tier: 2,
    stabilityDays: 2,
    intervalDays: 1,
    dueDay,
    reps: 1,
    lapses: 0,
    lastRatedDay: dueDay - 1,
    easeFactor: 2.25,
    lastRating: 'good',
    lastConfidence: 'steady',
  } as FlashcardProgress;
}

function learner(over: Partial<UserProgress> = {}, dueDays: number[] = []): UserProgress {
  const base = createFreshProgress({
    todayIso: TODAY,
    allowDayOffset: false,
    progression: createProgressionContext({ todayIso: TODAY }),
  });
  const flashcardStates = Object.fromEntries(
    dueDays.map((offset, i) => [JIBRIL_CARDS[i], cardDueOn(JIBRIL_CARDS[i], TODAY_DAY + offset)])
  );
  // The learner is on Jibril: every hadith before it in path order is already learned.
  const hadithStates = { ...base.hadithStates };
  for (const [id, state] of Object.entries(hadithStates)) {
    const order = getHadith(id)?.order ?? 0;
    if (order < 2) hadithStates[id] = { ...state, status: 'learned', learnedAt: TODAY };
  }
  hadithStates[JIBRIL_HADITH_ID] = { ...hadithStates[JIBRIL_HADITH_ID], status: 'learning', unlockedAt: TODAY };
  return { ...base, hadithStates, flashcardStates, newCardsIntroducedDay: TODAY_DAY, newCardsIntroducedCount: 0, ...over };
}

test('parseReminderTime accepts HH:MM only', () => {
  assert.equal(parseReminderTime('20:00'), 1200);
  assert.equal(parseReminderTime('07:05'), 425);
  assert.equal(parseReminderTime('24:00'), null);
  assert.equal(parseReminderTime('7:05'), null);
});

test('Arabic count wording', () => {
  assert.equal(reviewsPhrase(1), 'مراجعة واحدة');
  assert.equal(reviewsPhrase(2), 'مراجعتان');
  assert.equal(reviewsPhrase(4), '٤ مراجعات');
  assert.equal(reviewsPhrase(12), '١٢ مراجعة');
  assert.equal(streakPhrase(5), 'سلسلة ٥ أيام');
  assert.equal(streakPhrase(14), 'سلسلة ١٤ يومًا');
  assert.equal(streakPhrase(100), 'سلسلة ١٠٠ يوم');
});

test('predictDueCount: reviews accumulate when the learner does not practise', () => {
  const p = learner({}, [0, 2, 2, 5]);
  assert.equal(predictDueCount(p, TODAY_DAY).dueCount, 1);
  assert.equal(predictDueCount(p, TODAY_DAY + 2).dueCount, 3);
  assert.equal(predictDueCount(p, TODAY_DAY + 6).dueCount, 4);
  assert.equal(predictDueCount(p, TODAY_DAY).newAvailable, true); // 5 of 9 Jibril cards unseen
});

test('schedule: 7 days, one per local day, stable ids, at the chosen time', () => {
  const s = buildReminderSchedule(learner({}, [0]), ON, morning);
  assert.equal(s.length, REMINDER_DAYS);
  assert.deepEqual(
    s.map((e) => e.dateIso),
    ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']
  );
  assert.deepEqual(s.map((e) => e.id), s.map((_, i) => TODAY_DAY + i));
  for (const e of s) {
    assert.equal(e.at.getHours(), 20);
    assert.equal(e.at.getMinutes(), 0);
  }
  // Rebuilding gives the same ids (rescheduling replaces, never duplicates).
  assert.deepEqual(buildReminderSchedule(learner({}, [0]), ON, morning).map((e) => e.id), s.map((e) => e.id));
});

test('schedule: today is skipped once practised today', () => {
  const s = buildReminderSchedule(learner({ lastPracticedDate: TODAY, streakDays: 1 }, [0]), ON, morning);
  assert.equal(s[0].dateIso, '2026-12-24');
  assert.equal(s.length, REMINDER_DAYS - 1);
});

test('schedule: today is skipped once the reminder time has passed', () => {
  const evening = new Date(2026, 11, 23, 20, 30);
  const s = buildReminderSchedule(learner({}, [0]), ON, evening);
  assert.equal(s[0].dateIso, '2026-12-24');
  const exactly = new Date(2026, 11, 23, 20, 0);
  assert.equal(buildReminderSchedule(learner({}, [0]), ON, exactly)[0].dateIso, '2026-12-24');
});

test('schedule: counts grow over the week', () => {
  // Every Jibril card introduced (no new cards), reviews falling due on days 0, 2, 2, 4.
  const allSeen = Object.fromEntries(JIBRIL_CARDS.map((id) => [id, cardDueOn(id, TODAY_DAY + 30)]));
  const due = [0, 2, 2, 4];
  due.forEach((offset, i) => (allSeen[JIBRIL_CARDS[i]] = cardDueOn(JIBRIL_CARDS[i], TODAY_DAY + offset)));
  const p = learner({ flashcardStates: allSeen });
  const s = buildReminderSchedule(p, ON, morning);
  assert.deepEqual(
    s.map((e) => e.dueCount),
    [1, 1, 3, 3, 4, 4, 4]
  );
  assert.match(s[0].body, /لديك مراجعة واحدة اليوم|مراجعة واحدة بانتظارك/);
  assert.match(s[2].body, /٣ مراجعات/);
});

test('schedule: only new cards → the hadith title message', () => {
  const s = buildReminderSchedule(learner(), ON, morning);
  assert.equal(s.length, REMINDER_DAYS);
  assert.ok(s[0].body.includes(`«${JIBRIL_TITLE}»`), s[0].body);
  assert.match(s[0].body, /مقطع جديد/);
});

test('schedule: a day with nothing due and no new card is skipped', () => {
  const allSeen = Object.fromEntries(JIBRIL_CARDS.map((id) => [id, cardDueOn(id, TODAY_DAY + 3)]));
  // Nothing new left anywhere: make the current hadith's cards all seen, due in 3 days.
  const p = learner({ flashcardStates: allSeen });
  assert.equal(predictDueCount(p, TODAY_DAY).newAvailable, false); // Jibril stays current, all seen
  const s = buildReminderSchedule(p, ON, morning);
  assert.deepEqual(s.map((e) => e.dateIso), ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']);
});

test('schedule: reminders off or an invalid time → nothing', () => {
  assert.deepEqual(buildReminderSchedule(learner({}, [0]), { enabled: false, time: '20:00' }, morning), []);
  assert.deepEqual(buildReminderSchedule(learner({}, [0]), { enabled: true, time: 'soon' }, morning), []);
});

test('schedule: streak text from 3 days, only while the streak is alive', () => {
  // Practised yesterday with a 5-day streak: today and tomorrow (protected) mention it.
  const p = learner({ streakDays: 5, lastPracticedDate: '2026-12-22' }, [0]);
  const s = buildReminderSchedule(p, ON, morning);
  assert.ok(s[0].body.endsWith('· سلسلة ٥ أيام'), s[0].body);
  assert.ok(s[1].body.endsWith('· سلسلة ٥ أيام'), s[1].body); // protected by the freeze
  assert.ok(!s[2].body.includes('سلسلة'), s[2].body); // broken by then
  // A 2-day streak is not mentioned.
  const short = buildReminderSchedule(learner({ streakDays: 2, lastPracticedDate: '2026-12-22' }, [0]), ON, morning);
  assert.ok(!short[0].body.includes('سلسلة'));
});

test('schedule: messages vary by date but are deterministic', () => {
  const p = learner({}, [0, 0, 0]);
  const a = buildReminderSchedule(p, ON, morning);
  const b = buildReminderSchedule(p, ON, morning);
  assert.deepEqual(a.map((e) => [e.title, e.body]), b.map((e) => [e.title, e.body]));
  assert.ok(new Set(a.map((e) => e.title)).size > 1);
});

test('reminder settings: saved in progress v5, sanitized, off at 20:00 by default', () => {
  assert.deepEqual(learner().reminder, { enabled: false, time: '20:00' });
  assert.deepEqual(sanitizeReminderSettings({ enabled: true, time: '07:30' }), { enabled: true, time: '07:30' });
  assert.deepEqual(sanitizeReminderSettings({ enabled: 'yes', time: '7:30' }), { enabled: false, time: '20:00' });
  assert.deepEqual(sanitizeReminderSettings({ enabled: true, time: '24:00' }), { enabled: true, time: '20:00' });
  assert.deepEqual(sanitizeReminderSettings(null), { enabled: false, time: '20:00' });
  assert.deepEqual(sanitizeReminderSettings('20:00'), { enabled: false, time: '20:00' });
});

test('schedule: practising today drops today but keeps the next days (session completed)', () => {
  const before = buildReminderSchedule(learner({}, [0, 1, 2]), ON, morning);
  const after = buildReminderSchedule(learner({ lastPracticedDate: TODAY, streakDays: 1 }, [0, 1, 2]), ON, morning);
  assert.equal(before[0].dateIso, TODAY);
  assert.notEqual(after[0].dateIso, TODAY);
  assert.deepEqual(
    after.map((e) => e.id),
    before.filter((e) => e.dateIso !== TODAY).map((e) => e.id)
  );
});

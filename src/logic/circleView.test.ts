import test from 'node:test';
import assert from 'node:assert/strict';
import type { CircleRow } from './circleTypes';
import { beforeClimb, circlePointsPhrase, lastKnownText, readCircleMemory, timeLeftText, weekEndLine, weekResult } from './circleView';
import { weekEndMs } from './circleWeek';

const H = 3_600_000;
const row = (place: number, points: number, me?: true): CircleRow => ({ place, points, noun: place, adjective: 0, emblem: 0, ...(me ? { me } : {}) });

test('the time left agrees with its number', () => {
  const cases: [number, string][] = [
    [6.9 * 24, 'بقي 6 أيام'], [3 * 24, 'بقي 3 أيام'], [2.5 * 24, 'بقي يومان'], [24, 'بقي يوم واحد'],
    [23.9, 'بقيت 23 ساعة'], [10, 'بقيت 10 ساعات'], [2, 'بقيت ساعتان'], [1.5, 'بقيت ساعة واحدة'], [0.5, 'بقي أقل من ساعة'],
  ];
  for (const [hours, text] of cases) assert.equal(timeLeftText(hours * H), text);
  assert.deepEqual([1, 2, 3, 11, 100].map(circlePointsPhrase), ['نقطة واحدة', 'نقطتان', '3 نقاط', '11 نقطة', '100 نقطة']);
});

test('the end of the week is said in the learner’s own time', () => {
  const end = new Date(weekEndMs(2973));
  assert.ok(weekEndLine(end.getTime()).includes(`${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`));
});

test('the last ranking received tells its age', () => {
  const at = new Date(2027, 0, 5, 14, 5).getTime();
  assert.equal(lastKnownText(at, at + 2 * H), 'هذا ترتيب الساعة 14:05');
  assert.equal(lastKnownText(at, at + 12 * H), 'هذا ترتيب أمس الساعة 14:05');
  assert.equal(lastKnownText(at, at + 72 * H), 'هذا ترتيب يوم الثلاثاء');
  assert.equal(lastKnownText(at, at + 300 * H), 'هذا آخر ترتيب وصل');
  assert.equal(lastKnownText(at, at - 300 * H), 'هذا آخر ترتيب وصل', 'a phone whose clock went back');
});

test('the climb starts at the place of the old points and never goes down', () => {
  const rows = [row(1, 90), row(2, 70, true), row(3, 60), row(4, 50)];
  const at = (old: number) => beforeClimb(rows, old).map((r) => [r.place, r.points, r.me ?? false]);
  assert.deepEqual(at(55), [[1, 90, false], [2, 60, false], [3, 55, true], [4, 50, false]]);
  assert.deepEqual(at(10)[3], [4, 10, true]);
  assert.deepEqual(at(65)[1], [2, 65, true], 'no one passed: only the number changes');
  assert.deepEqual(beforeClimb([row(1, 5)], 3), [row(1, 5)]);
});

test('the end of the week: the place is large in the first half, otherwise the points', () => {
  const at = (place: number, size: number, best = false, week = 9) => weekResult({ week, place, size, points: 552, best }, 10);
  assert.deepEqual(at(4, 14, true), {
    title: 'انتهت حلقة الأسبوع الماضي', big: '4', small: 'من 14',
    lines: ['جمعتَ 552 نقطة، وهو أفضل أسابيعك.', 'حلقة جديدة بدأت، والجميع من الصفر.'],
  });
  assert.deepEqual([at(8, 14).big, at(8, 14).small, at(8, 14).lines[0]], ['552', 'نقطة', 'كنتَ في المركز 8 من 14.']);
  assert.deepEqual(at(1, 1).lines, ['حلقة جديدة بدأت، والجميع من الصفر.'], 'alone: no place');
  assert.ok(!JSON.stringify(at(4, 14)).includes('أفضل'), 'the best week only when it is');
  assert.equal(at(4, 14, false, 7).title, 'نتيجة آخر حلقة لك');
});

test('a damaged memory is forgotten, part by part', () => {
  for (const bad of [null, '', '{', '5', 'null', '{"mine":{"data":{"rows":[{"noun":999}]},"at":1}}']) assert.deepEqual(readCircleMemory(bad), {});
  const everyone = { data: { now: 1, week: 1, endsAt: 2, size: 1, top: [row(1, 5)], around: [] }, at: 3 };
  assert.deepEqual(readCircleMemory(JSON.stringify({ everyone, mine: 4, seen: { week: 1, points: 5 }, resultSeen: 'x' })), { everyone, seen: { week: 1, points: 5 } });
});

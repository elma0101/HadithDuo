import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getHashForView,
  isTabView,
  parseAppViewFromHash,
  parseInitialAppView,
  parseReaderHadithId,
} from './viewRouting';
import { HADITH_ROW_LABEL, hadithRowStatus, hadithStateLine, matchesHadithSearch } from './hadithList';
import { buildHadithPathNodes, createProgressionContext } from './manuscriptMap';
import { createFreshProgress } from './progressStorage';

const DEV = { includeDrafts: true };
function fresh(todayIso = '2026-12-01') {
  return createFreshProgress({
    todayIso,
    allowDayOffset: false,
    progression: createProgressionContext({ contentOptions: DEV, todayIso }),
  });
}

test('routes: tabs, pages, old links and unknown hashes', () => {
  for (const [hash, view] of [
    ['#/stages', 'stages'],
    ['#/hadiths', 'hadiths'],
    ['#/circle', 'circle'],
    ['#/progress', 'progress'],
    ['#/settings', 'settings'],
    ['#/reader', 'reader'],
    ['#/reader/nawawi-41', 'reader'],
    ['#/', 'stages'],
    ['', 'stages'],
    ['#/hero', 'stages'],
    ['#/nope', 'stages'],
    ['#/review', 'stages'],
    ['#stages', 'stages'],
    ['#/Progress?x=1', 'progress'],
  ] as const) {
    assert.equal(parseAppViewFromHash(hash), view, hash);
  }
  for (const view of ['stages', 'hadiths', 'circle', 'progress', 'settings', 'reader'] as const) {
    assert.equal(parseAppViewFromHash(getHashForView(view)), view);
  }
  assert.equal(getHashForView('reader', 'nawawi-10'), '#/reader/nawawi-10');
  assert.equal(parseReaderHadithId('#/reader/nawawi-10'), 'nawawi-10');
  assert.equal(parseInitialAppView('', '/hadiths'), 'hadiths');
  assert.equal(parseInitialAppView('', '/progress'), 'progress');
  assert.equal(parseInitialAppView('', '/anything'), 'stages');
  assert.equal(parseInitialAppView('#/settings', '/'), 'settings');
  assert.deepEqual(
    (['stages', 'hadiths', 'circle', 'progress', 'settings', 'reader'] as const).filter(isTabView),
    ['stages', 'hadiths', 'circle', 'progress']
  );
});

test('autostart links keep working: the query string never changes the view', () => {
  assert.equal(parseInitialAppView('', '/'), 'stages');
  assert.equal(parseAppViewFromHash('#/stages?autostart=1'), 'stages');
});

test('hadith search ignores tashkeel and letter variants, and matches both digit styles', () => {
  const h = { order: 10, title: 'إنَّ اللهَ طيِّبٌ لا يقبلُ إلا طيِّبًا' };
  assert.ok(matchesHadithSearch(h, 'ان الله طيب'));
  assert.ok(matchesHadithSearch(h, 'إِنَّ'));
  assert.ok(matchesHadithSearch(h, 'الا طيبا'));
  assert.ok(matchesHadithSearch(h, '10'));
  assert.ok(matchesHadithSearch(h, '10'));
  assert.ok(matchesHadithSearch(h, '  '));
  assert.ok(!matchesHadithSearch(h, '1'));
  assert.ok(!matchesHadithSearch(h, 'الصبر'));
  assert.ok(matchesHadithSearch({ order: 7, title: 'الدين النصيحة' }, 'النصيحه'));
  assert.ok(matchesHadithSearch({ order: 2, title: 'حديث جبريل عليه السلام' }, 'جبريل'));
  assert.ok(matchesHadithSearch({ order: 3, title: 'بُني الإسلام على خمس' }, 'علي خمس'));
});

test('hadith rows: one state per node, and every state has a sheet line', () => {
  const nodes = buildHadithPathNodes(fresh(), { contentOptions: DEV });
  const current = nodes.find((n) => n.isCurrent)!;
  assert.equal(hadithRowStatus(current), 'current');
  assert.equal(HADITH_ROW_LABEL.current, 'الحالي');
  assert.equal(hadithRowStatus({ state: 'learning', isCurrent: false }), 'learning');
  assert.equal(hadithRowStatus({ state: 'mastered', isCurrent: false }), 'mastered');
  assert.equal(HADITH_ROW_LABEL.locked, '');
  for (const s of ['mastered', 'learned', 'current', 'learning', 'locked', 'coming_soon'] as const) {
    assert.match(hadithStateLine('3', s), /^الحديث 3، /);
  }
});

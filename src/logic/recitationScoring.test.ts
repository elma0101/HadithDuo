import test from 'node:test';
import assert from 'node:assert/strict';
import { HADITH_JIBRIL_FLASHCARDS } from '../data/hadithFlashcards';
import {
  markOptionalHonorifics,
  normalizeArabicForTyping,
  normalizeArabicText,
  normalizedWordSimilarity,
  tokenizeNormalizedWords,
  toWesternDigits,
} from './arabicText';
import { normalizeArabicForTyping as mnemonicNormalize } from './mnemonicEngine';
import {
  alignRecitation,
  assessRecitation,
  extractWeakPoints,
  getWeakWordIndices,
  gradeFromScore,
  isChainRatingAllowed,
  isFlashcardRatingAllowed,
  lowerRecitationGrade,
  RECITATION_GRADE_THRESHOLDS,
  recitationGradeToChainRating,
  recitationGradeToFlashcardRating,
  scoreRecitation,
  type RecitationWordResult,
} from './recitationScoring';

// ---------------------------------------------------------------------------
// Helpers: build "spoken" transcripts from the real flashcard passages.
// ---------------------------------------------------------------------------

const card = (id: string) => {
  const found = HADITH_JIBRIL_FLASHCARDS.find((c) => c.id === id);
  assert.ok(found, `missing card ${id}`);
  return found;
};

/** What a blind transcriber would plausibly write: no tashkeel, no punctuation. */
const spoken = (text: string) =>
  text
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[«»،:.؟!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const spokenWords = (id: string) => spoken(card(id).text).split(' ');
const words = (id: string) => card(id).text.split(/\s+/);
const statusAt = (result: { words: RecitationWordResult[] }, index: number) =>
  result.words[index].status;

// Card 4 (Islam pillars) word indices used below:
// 0 وَقَالَ 1 يَا 2 مُحَمَّدُ 3 أَخْبِرْنِي 4 عَنِ 5 الْإِسْلَامِ؟ 6 فَقَالَ 7 رَسُولُ 8 اللَّهِ
// 9 صَلَّى 10 اللَّهُ 11 عَلَيْهِ 12 وَسَلَّمَ: ... 24 وَتُقِيمَ 25 الصَّلَاةَ، 26 وَتُؤْتِيَ 27 الزَّكَاةَ،
const C4 = 'jibril-c4';

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

test('normalization strips tashkeel/punctuation and unifies hamza, alef maqsura, ta marbuta', () => {
  assert.equal(normalizeArabicText('«الْإِسْلَامُ أَنْ تَشْهَدَ»'), 'الاسلام ان تشهد');
  assert.equal(normalizeArabicText('إِلَّا آمَنَ ٱللَّهِ'), 'الا امن الله');
  assert.equal(normalizeArabicText('عَلَى الصَّلَاةِ'), 'علي الصلاه');
  assert.equal(normalizeArabicText('الـــرحمن'), 'الرحمن');
});

test('normalization expands ﷺ to the four spoken words', () => {
  assert.deepEqual(tokenizeNormalizedWords('النبي ﷺ قال'), ['النبي', 'صلي', 'الله', 'عليه', 'وسلم', 'قال']);
});

test('normalization converts Arabic-Indic, Persian and Western digits consistently', () => {
  assert.equal(toWesternDigits('٤٠ ۴۰ 40'), '40 40 40');
  assert.equal(normalizeArabicText('الحديث ٢'), normalizeArabicText('الحديث 2'));
});

test('typing normalizer is shared with the mnemonic engine (re-export, same behavior)', () => {
  assert.equal(mnemonicNormalize, normalizeArabicForTyping);
  assert.equal(normalizeArabicForTyping('الْإِسْلَامِ؟'), 'الاسلام');
});

test('optional honorific phrases are detected as whole phrases only', () => {
  const tokens = tokenizeNormalizedWords('رسول الله صلى الله عليه وسلم لا يرى عليه اثر السفر عليه السلام');
  const mask = markOptionalHonorifics(tokens);
  assert.deepEqual(
    tokens.filter((_, i) => mask[i]),
    ['صلي', 'الله', 'عليه', 'وسلم', 'عليه', 'السلام']
  );
  // «رسول الله» and «لا يرى عليه» are NOT optional
  assert.equal(mask[1], false);
  assert.equal(mask[8], false);
});

test('word similarity: one hamza / one letter off stays at or above the minor threshold', () => {
  assert.ok(normalizedWordSimilarity('فاسند', 'فاسندت') >= 0.8);
  assert.ok(normalizedWordSimilarity('تؤمن', 'تومن') >= 0.75);
  assert.ok(normalizedWordSimilarity('الصلاه', 'الزكاه') < 0.8);
});

// ---------------------------------------------------------------------------
// Alignment statuses
// ---------------------------------------------------------------------------

test('exact recitation: every word correct, score 100, excellent', () => {
  const result = assessRecitation({ referenceText: card(C4).text, transcript: spoken(card(C4).text) });
  assert.equal(result.status, 'graded');
  assert.equal(result.score, 100);
  assert.equal(result.grade, 'excellent');
  assert.ok(result.words.every((w) => w.status === 'correct'));
  assert.deepEqual(result.inserted, []);
  assert.deepEqual(result.weakPoints, []);
});

test('minor: a word one letter / hamza off is minor and keeps what was heard', () => {
  const transcript = spokenWords('jibril-c3').map((w) => (w === 'فأسند' ? 'فأسندت' : w)).join(' ');
  const alignment = alignRecitation(words('jibril-c3'), transcript.split(' '));
  const target = alignment.words.find((w) => w.reference.startsWith('فَأَسْنَدَ'));
  assert.equal(target?.status, 'minor');
  assert.equal(target?.heard, 'فأسندت');
});

test('substituted: a replaced word is substituted (not missing + extra)', () => {
  const t = spokenWords(C4);
  t[24] = 'وتصلي';
  const result = alignRecitation(words(C4), t);
  assert.equal(statusAt(result, 24), 'substituted');
  assert.equal(result.words[24].heard, 'وتصلي');
  assert.deepEqual(result.inserted, []);
});

test('missing: a skipped word is missing and the rest stays correct', () => {
  const t = spokenWords(C4);
  t.splice(27, 1); // drop الزكاة
  const result = alignRecitation(words(C4), t);
  assert.equal(statusAt(result, 27), 'missing');
  assert.equal(result.words.filter((w) => w.status !== 'correct').length, 1);
});

test('order: an adjacent transposition marks both words as order', () => {
  const t = spokenWords(C4);
  [t[24], t[25]] = [t[25], t[24]];
  const result = alignRecitation(words(C4), t);
  assert.equal(statusAt(result, 24), 'order');
  assert.equal(statusAt(result, 25), 'order');
  assert.deepEqual(result.inserted, []);
});

test('self_corrected: a wrong word immediately followed by the right one', () => {
  const t = spokenWords(C4);
  t.splice(26, 0, 'وتصوم'); // says «وتصوم» too early, then corrects to «وتؤتي»
  const result = alignRecitation(words(C4), t);
  assert.equal(statusAt(result, 26), 'self_corrected');
  assert.equal(result.words[26].heard, 'وتصوم');
  assert.deepEqual(result.inserted, []);
});

test('repetition is an extra word, not a self-correction', () => {
  const t = spokenWords(C4);
  t.splice(25, 0, t[25]); // «الصلاة الصلاة»
  const result = alignRecitation(words(C4), t);
  assert.ok(result.words.every((w) => w.status === 'correct'));
  assert.equal(result.inserted.length, 1);
  assert.equal(result.inserted[0].optional, false);
});

test('inserted: extra words at the end are recorded at their position and penalized', () => {
  const ref = words('jibril-c7');
  const result = alignRecitation(ref, [...spokenWords('jibril-c7'), 'والله', 'أعلم']);
  assert.deepEqual(
    result.inserted.map((w) => [w.afterIndex, w.heard]),
    [
      [ref.length - 1, 'والله'],
      [ref.length - 1, 'أعلم'],
    ]
  );
  // 11 words, 2 extra × 0.25 → (11 − 0.5) / 11 = 95.45 → 95
  assert.equal(scoreRecitation(result), 95);
});

test('early stop: trailing words are missing and the score drops proportionally', () => {
  const ref = words(C4);
  const spokenHalf = spokenWords(C4).slice(0, 18);
  const result = assessRecitation({ referenceText: card(C4).text, transcript: spokenHalf.join(' ') });
  assert.equal(result.status, 'graded');
  for (let i = 18; i < ref.length; i++) assert.equal(result.words[i].status, 'missing');
  // 33 scored words (4 optional honorific words excluded), 14 correct
  assert.equal(result.score, Math.round((14 / 33) * 100));
  assert.equal(result.grade, 'bad');
  assert.equal(result.weakPoints[0].startIndex, 18);
  assert.equal(result.weakPoints[0].endIndex, ref.length - 1);
});

test('early stop right after an honorific: spoken honorific words are never recycled as later words', () => {
  // card 3 stopped after «… النبي صلى الله عليه وسلم»; «صلى»/«عليه» must not match «إلى»/«على» later
  const result = assessRecitation({
    referenceText: card('jibril-c3').text,
    transcript: 'حتى جلس إلى النبي صلى الله عليه وسلم',
  });
  for (let i = 8; i < result.words.length; i++) assert.equal(result.words[i].status, 'missing');
  assert.deepEqual(result.inserted, []);
});

// ---------------------------------------------------------------------------
// Optional honorifics
// ---------------------------------------------------------------------------

test('skipping an honorific is not penalized (optional_skipped, excluded from score)', () => {
  const t = spokenWords(C4).filter((_, i) => i < 9 || i > 12);
  const result = assessRecitation({ referenceText: card(C4).text, transcript: t.join(' ') });
  for (let i = 9; i <= 12; i++) {
    assert.equal(result.words[i].status, 'optional_skipped');
    assert.equal(result.words[i].optional, true);
  }
  assert.equal(result.score, 100);
  assert.equal(result.grade, 'excellent');
});

test('adding an honorific that is not in the text is not penalized', () => {
  // card 1 «عن عمر بن الخطاب رضي الله عنه» — learner adds ﷺ after «رسول الله»
  const t = spoken(card('jibril-c1').text).replace('رسول الله صلى الله عليه وسلم', 'رسول الله ﷺ');
  const withExtra = spoken(card('jibril-c2').text).replace('رجل', 'رجل رضي الله عنه');
  assert.equal(assessRecitation({ referenceText: card('jibril-c1').text, transcript: t }).score, 100);
  const result = assessRecitation({ referenceText: card('jibril-c2').text, transcript: withExtra });
  assert.equal(result.score, 100);
  assert.ok(result.inserted.every((w) => w.optional));
});

test('ﷺ in the transcript matches the spelled-out honorific in the reference', () => {
  const t = 'حتى جلس إلى النبي ﷺ فأسند ركبتيه إلى ركبتيه ووضع كفيه على فخذيه';
  const result = assessRecitation({ referenceText: card('jibril-c3').text, transcript: t });
  assert.ok(result.words.every((w) => w.status === 'correct'));
  assert.equal(result.grade, 'excellent');
});

// ---------------------------------------------------------------------------
// Tier 2 anchor mode
// ---------------------------------------------------------------------------

test('anchor mode: anchor words are not scored, whether repeated or not', () => {
  const ref = card('jibril-c6').text;
  const repeated = assessRecitation({ referenceText: ref, transcript: spoken(ref), anchorWordCount: 2 });
  const skipped = assessRecitation({
    referenceText: ref,
    transcript: spokenWords('jibril-c6').slice(2).join(' '),
    anchorWordCount: 2,
  });
  assert.equal(repeated.score, 100);
  assert.equal(skipped.score, 100);
  assert.equal(skipped.words[0].status, 'optional_skipped');
  assert.equal(skipped.words[0].optional, true);
  assert.equal(skipped.words[2].optional, false);
});

test('anchor mode: errors after the anchor are still detected', () => {
  const t = spokenWords('jibril-c6').slice(2);
  t.splice(8, 1); // drop a word after the anchor (reference index 10)
  const result = assessRecitation({
    referenceText: card('jibril-c6').text,
    transcript: t.join(' '),
    anchorWordCount: 2,
  });
  assert.equal(result.words[10].status, 'missing');
  assert.ok(result.score < 100);
  assert.deepEqual(result.weakPoints.map((w) => w.startIndex), [10]);
});

test('anchor mode: a garbled anchor repetition is not penalized', () => {
  const result = assessRecitation({
    referenceText: card('jibril-c6').text,
    transcript: `قال صدق ${spokenWords('jibril-c6').slice(2).join(' ')}`,
    anchorWordCount: 2,
  });
  assert.equal(result.score, 100);
});

// ---------------------------------------------------------------------------
// Special results
// ---------------------------------------------------------------------------

test('no_speech: empty, filler-only or single-word transcripts', () => {
  for (const transcript of ['', '   ', 'امم اه', 'وقال']) {
    const result = assessRecitation({ referenceText: card(C4).text, transcript });
    assert.equal(result.status, 'no_speech', `transcript «${transcript}»`);
    assert.equal(result.grade, null);
    assert.deepEqual(result.weakPoints, []);
  }
});

test('wrong_passage: reciting another passage is flagged, not graded', () => {
  const result = assessRecitation({
    referenceText: card(C4).text,
    transcript: spoken(card('jibril-c8').text),
  });
  assert.equal(result.status, 'wrong_passage');
  assert.equal(result.grade, null);
  const other = assessRecitation({
    referenceText: card('jibril-c5').text,
    transcript: spoken(card('jibril-c9').text),
  });
  assert.equal(other.status, 'wrong_passage');
});

test('a weak but genuine attempt at the right passage is graded, not wrong_passage', () => {
  const result = assessRecitation({
    referenceText: card(C4).text,
    transcript: spokenWords(C4).slice(0, 8).join(' '),
  });
  assert.equal(result.status, 'graded');
  assert.equal(result.grade, 'bad');
});

// ---------------------------------------------------------------------------
// Scoring & grades
// ---------------------------------------------------------------------------

const w = (index: number, status: RecitationWordResult['status'], optional = false): RecitationWordResult => ({
  index,
  reference: `w${index}`,
  status,
  optional,
});

test('score weights: correct 1, minor .75, self_corrected .85, order .5, substituted/missing 0', () => {
  const words = [w(0, 'correct'), w(1, 'minor'), w(2, 'self_corrected'), w(3, 'order'), w(4, 'substituted'), w(5, 'missing')];
  // (1 + .75 + .85 + .5) / 6 = 51.67
  assert.equal(scoreRecitation({ words, inserted: [] }), 52);
  // optional words are excluded from the denominator
  assert.equal(scoreRecitation({ words: [w(0, 'correct'), w(1, 'optional_skipped', true)], inserted: [] }), 100);
  // each non-optional inserted word costs 0.25, optional ones nothing; clamped at 0
  assert.equal(
    scoreRecitation({
      words: [w(0, 'correct'), w(1, 'correct')],
      inserted: [
        { afterIndex: 1, heard: 'x', optional: false },
        { afterIndex: 1, heard: 'y', optional: true },
      ],
    }),
    88
  );
  assert.equal(
    scoreRecitation({ words: [w(0, 'missing')], inserted: [{ afterIndex: 0, heard: 'x', optional: false }] }),
    0
  );
});

test('grade thresholds are exported and applied at their boundaries', () => {
  assert.deepEqual(RECITATION_GRADE_THRESHOLDS, { excellent: 95, very_good: 85, good: 70, mediocre: 50 });
  assert.equal(gradeFromScore(100), 'excellent');
  assert.equal(gradeFromScore(95), 'excellent');
  assert.equal(gradeFromScore(94), 'very_good');
  assert.equal(gradeFromScore(85), 'very_good');
  assert.equal(gradeFromScore(84), 'good');
  assert.equal(gradeFromScore(70), 'good');
  assert.equal(gradeFromScore(69), 'mediocre');
  assert.equal(gradeFromScore(50), 'mediocre');
  assert.equal(gradeFromScore(49), 'bad');
  assert.equal(gradeFromScore(0), 'bad');
});

// ---------------------------------------------------------------------------
// Weak points
// ---------------------------------------------------------------------------

test('weak points merge runs with a one-word correct gap but split on larger gaps', () => {
  const words = [
    w(0, 'correct'),
    w(1, 'missing'),
    w(2, 'correct'), // 1-word gap → merged
    w(3, 'substituted'),
    w(4, 'correct'),
    w(5, 'correct'), // 2-word gap → split
    w(6, 'minor'),
    w(7, 'correct'),
  ];
  const points = extractWeakPoints({ words, inserted: [] });
  assert.equal(points.length, 2);
  assert.deepEqual([points[0].startIndex, points[0].endIndex], [1, 3]);
  assert.deepEqual(points[0].kinds.sort(), ['missing', 'substituted']);
  assert.equal(points[0].referenceText, 'w1 w2 w3');
  assert.deepEqual([points[1].startIndex, points[1].endIndex], [6, 6]);
});

test('weak points are ranked by severity and capped at three', () => {
  const words = [
    w(0, 'minor'),
    w(1, 'correct'),
    w(2, 'correct'),
    w(3, 'missing'),
    w(4, 'correct'),
    w(5, 'correct'),
    w(6, 'order'),
    w(7, 'correct'),
    w(8, 'correct'),
    w(9, 'self_corrected'),
    w(10, 'correct'),
    w(11, 'correct'),
    w(12, 'substituted'),
    w(13, 'missing'),
  ];
  const points = extractWeakPoints({ words, inserted: [] });
  assert.equal(points.length, 3);
  assert.deepEqual(points.map((p) => p.startIndex), [12, 3, 6]);
});

test('weak points include extra words and skip optional words', () => {
  const words = [w(0, 'correct'), w(1, 'optional_skipped', true), w(2, 'correct')];
  const points = extractWeakPoints({
    words,
    inserted: [
      { afterIndex: 2, heard: 'زيادة', optional: false },
      { afterIndex: 0, heard: 'صلى', optional: true },
    ],
  });
  assert.equal(points.length, 1);
  assert.deepEqual(points[0].kinds, ['inserted']);
  assert.equal(points[0].heardText, 'w2 زيادة');
});

test('weak points on a real passage point at the injected error', () => {
  const t = spokenWords(C4);
  t[28] = 'وتصلي'; // replace «وتصوم»
  const result = assessRecitation({ referenceText: card(C4).text, transcript: t.join(' ') });
  assert.equal(result.weakPoints.length, 1);
  assert.equal(result.weakPoints[0].startIndex, 28);
  assert.equal(result.weakPoints[0].heardText, 'وتصلي');
  assert.deepEqual(getWeakWordIndices(result.words), [28]);
});

// ---------------------------------------------------------------------------
// Learning-engine integration
// ---------------------------------------------------------------------------

test('grade → flashcard rating cap: the learner may go lower, never higher', () => {
  assert.equal(recitationGradeToFlashcardRating('excellent'), 'easy');
  assert.equal(recitationGradeToFlashcardRating('very_good'), 'good');
  assert.equal(recitationGradeToFlashcardRating('good'), 'hard');
  assert.equal(recitationGradeToFlashcardRating('mediocre'), 'again');
  assert.equal(recitationGradeToFlashcardRating('bad'), 'again');
  assert.equal(isFlashcardRatingAllowed('hard', 'good'), true);
  assert.equal(isFlashcardRatingAllowed('easy', 'good'), false);
  assert.equal(isFlashcardRatingAllowed('easy', null), true);
});

test('grade → chain boss rating cap', () => {
  assert.equal(recitationGradeToChainRating('excellent'), 'fluent');
  assert.equal(recitationGradeToChainRating('very_good'), 'fluent');
  assert.equal(recitationGradeToChainRating('good'), 'hard');
  assert.equal(recitationGradeToChainRating('mediocre'), 'forgot');
  assert.equal(recitationGradeToChainRating('bad'), 'forgot');
  assert.equal(isChainRatingAllowed('fluent', 'hard'), false);
  assert.equal(isChainRatingAllowed('forgot', 'hard'), true);
});

test('re-recording keeps the stricter grade', () => {
  assert.equal(lowerRecitationGrade('excellent', 'good'), 'good');
  assert.equal(lowerRecitationGrade('bad', 'excellent'), 'bad');
  assert.equal(lowerRecitationGrade(null, 'good'), 'good');
});

// ---------------------------------------------------------------------------
// Persistence & ambience
// ---------------------------------------------------------------------------

test('sanitizeFlashcardStates keeps legacy states and validates the optional recitation fields', async () => {
  const { sanitizeFlashcardStates } = await import('./flashcardEngine');
  const legacy = {
    'jibril-c1': { cardId: 'jibril-c1', tier: 2, stabilityDays: 3, intervalDays: 3, dueDay: 4, reps: 2, lapses: 0, lastRatedDay: 1, easeFactor: 2.3 },
  };
  assert.deepEqual(sanitizeFlashcardStates(legacy), legacy);
  const withFields = sanitizeFlashcardStates({
    'jibril-c2': {
      ...legacy['jibril-c1'],
      cardId: 'jibril-c2',
      lastRecitationScore: 140.4,
      lastRecitationGrade: 'superb',
      weakWordIndices: [3, -1, 2.5, 'x', 7],
    },
    broken: 'not-an-object',
  });
  assert.equal(withFields['jibril-c2'].lastRecitationScore, 100);
  assert.equal(withFields['jibril-c2'].lastRecitationGrade, undefined);
  assert.deepEqual(withFields['jibril-c2'].weakWordIndices, [3, 7]);
  assert.equal(withFields.broken, undefined);
  assert.deepEqual(sanitizeFlashcardStates(null), {});
});

test('recordFlashcardRating persists recitation fields and keeps them on later plain ratings', async () => {
  const { INITIAL_USER_PROGRESS, recordFlashcardRating } = await import('./lessonEngine');
  const rated = recordFlashcardRating(INITIAL_USER_PROGRESS, 'jibril-c4', 'good', '2026-12-19', undefined, {
    score: 88,
    grade: 'very_good',
    weakWordIndices: [27],
  });
  const state = rated.flashcardStates['jibril-c4'];
  assert.equal(state.lastRecitationScore, 88);
  assert.equal(state.lastRecitationGrade, 'very_good');
  assert.deepEqual(state.weakWordIndices, [27]);
  assert.equal(state.tier, 2); // scheduling unchanged by the extra fields
  const later = recordFlashcardRating(rated, 'jibril-c4', 'hard', '2026-12-20');
  assert.equal(later.flashcardStates['jibril-c4'].lastRecitationGrade, 'very_good');
});

test('ambience is muted while recording and restored afterwards', async () => {
  const { computeAmbienceTarget, AMBIENCE_NORMAL_GAIN, AMBIENCE_RECORDING_GAIN } = await import('./ambienceControl');
  const base = { soundEnabled: true, fajrAmbienceEnabled: true, isVoiceActive: false };
  assert.equal(computeAmbienceTarget({ ...base, isRecording: true }).targetGain, AMBIENCE_RECORDING_GAIN);
  assert.equal(computeAmbienceTarget({ ...base, isRecording: false }).targetGain, AMBIENCE_NORMAL_GAIN);
  assert.equal(computeAmbienceTarget({ ...base, soundEnabled: false, isRecording: true }).active, false);
});

test('early stop on a repeated word: the spoken word matches its first occurrence', async () => {
  const { getCard } = await import('../content/registry');
  // #1 card 3 «فَمَنْ كَانَتْ هِجْرَتُهُ إلَى اللَّهِ وَرَسُولِهِ فَهِجْرَتُهُ إلَى اللَّهِ وَرَسُولِهِ،» has «إلى» twice.
  const c3 = getCard('nawawi-1-c3', { includeDrafts: true })!;
  const result = assessRecitation({ referenceText: c3.text, transcript: 'فمن كانت هجرته إلى' });
  assert.deepEqual(
    result.words.map((w) => w.status),
    ['correct', 'correct', 'correct', 'correct', 'missing', 'missing', 'missing', 'missing', 'missing', 'missing']
  );
});

test('stopping inside «رضي الله عنه» never credits that «الله» to a later word (affine gaps)', async () => {
  const { getCard } = await import('../content/registry');
  // #1 card 1: «عَنْ أَمِيرِ الْمُؤْمِنِينَ أَبِي حَفْصٍ عُمَرَ بْنِ الْخَطَّابِ رَضِيَ اللهُ عَنْهُ قَالَ: سَمِعْتُ رَسُولَ اللَّهِ …»
  const c1 = getCard('nawawi-1-c1', { includeDrafts: true })!;
  const result = assessRecitation({ referenceText: c1.text, transcript: 'عن أمير المؤمنين أبي حفص عمر بن الخطاب رضي الله' });
  const rasulAllah = result.words.findIndex((w, i) => i > 11 && w.reference.startsWith('اللَّهِ'));
  assert.equal(result.words[rasulAllah].status, 'missing', '«رسول الله» was not recited');
  for (const w of result.words.slice(11)) assert.ok(w.status === 'missing' || w.status === 'optional_skipped', w.reference);
  // 8 of the 13 scored words (honorifics excluded)
  assert.equal(result.score, Math.round((8 / 13) * 100));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import legacySnapshot from './__fixtures__/jibril-legacy-snapshot.json';
import {
  ALL_HADITH_CONTENT,
  getCard,
  getChainBossLinks,
  getHadith,
  getHadithCards,
  getHadithForCard,
  isHadithVisible,
  JIBRIL_HADITH_ID,
  listHadiths,
} from './registry';
import { validateAllHadiths, validateHadith, validateHadithDetailed } from './validate';
import type { HadithContent } from './types';
import { NAWAWI_FORTY_HADITHS } from '../data/nawawiForty';
import { CANONICAL_HADITH_TEXT } from '../data/hadithJibril';
import { getNewCardTrailSteps, getNextTrailStep } from '../logic/flashcardEngine';

const HADITHS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hadiths');

function readContentFiles(): { fileName: string; hadith: HadithContent }[] {
  return fs
    .readdirSync(HADITHS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((fileName) => ({
      fileName,
      hadith: JSON.parse(fs.readFileSync(path.join(HADITHS_DIR, fileName), 'utf8')) as HadithContent,
    }));
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const jibril = () => clone(getHadith(JIBRIL_HADITH_ID)!);

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

test('every JSON file in src/content/hadiths is imported by the registry', () => {
  const onDisk = readContentFiles().map((f) => f.hadith.id).sort();
  const registered = ALL_HADITH_CONTENT.map((h) => h.id).sort();
  assert.deepEqual(registered, onDisk, 'add the missing file to src/content/registry.ts');
});

test('the registry lists hadiths in Nawawi order and finds cards by id', () => {
  const orders = listHadiths({ includeDrafts: true }).map((h) => h.order);
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
  assert.equal(getCard('jibril-c4')?.hadithId, JIBRIL_HADITH_ID);
  assert.equal(getHadithForCard('jibril-c9')?.id, JIBRIL_HADITH_ID);
  assert.equal(getCard('nawawi-99-c1'), undefined);
  assert.equal(getHadith('nawawi-99'), undefined);
  assert.deepEqual(getHadithCards('nawawi-99'), []);
});

test('drafts are hidden unless the caller includes them', () => {
  const draft = { ...jibril(), id: 'nawawi-3', order: 3, reviewStatus: 'draft' as const, reviewedAt: null };
  assert.equal(isHadithVisible(draft), false);
  assert.equal(isHadithVisible(draft, { includeDrafts: false }), false);
  assert.equal(isHadithVisible(draft, { includeDrafts: true }), true);
  assert.equal(isHadithVisible(jibril()), true, 'reviewed content is always visible');
  for (const hadith of listHadiths()) assert.equal(hadith.reviewStatus, 'reviewed');
});

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

test('every content file passes the validator', () => {
  const errors = validateAllHadiths(readContentFiles());
  assert.deepEqual(errors, [], `\n${errors.join('\n')}`);
});

test('validator: a changed word in a card is reported with file, field and position', () => {
  const broken = jibril();
  broken.cards[3].text = broken.cards[3].text.replace('رَمَضَانَ', 'شَعْبَانَ');
  const errors = validateHadith(broken, 'nawawi-2.json');
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^nawawi-2\.json › cards\[\]\.text: joined card texts differ from "text" at word \d+/);
});

test('validator: lost or added words are reported', () => {
  const lost = jibril();
  lost.cards.pop();
  assert.ok(validateHadith(lost).some((e) => e.includes('cards[].text')));
  const added = jibril();
  added.cards[0].text += ' زيادة';
  assert.ok(validateHadith(added).some((e) => e.includes('cards[].text')));
});

test('validator: distractors must be 3 and distinct (after normalization) from each other and the answer', () => {
  const dup = jibril();
  dup.cards[0].comprehension.distractors[1] = dup.cards[0].comprehension.correct;
  assert.ok(validateHadith(dup).some((e) => e.includes('cards[0].comprehension.distractors')));
  const two = jibril();
  (two.cards[0].comprehension as { distractors: string[] }).distractors = ['أ ب', 'ج د'];
  assert.ok(validateHadith(two).some((e) => e.includes('must contain exactly 3 distractors')));
});

test('validator: card ids must start with the hadith id (Jibril legacy ids are the documented exception)', () => {
  assert.deepEqual(validateHadith(jibril()), []);
  const other = { ...jibril(), id: 'nawawi-3', order: 3 };
  assert.ok(validateHadith(other, 'nawawi-3.json').some((e) => e.includes('must start with "nawawi-3-"')));
});

test('validator: order, volume, file name and review fields are consistent', () => {
  const wrongVolume = { ...jibril(), volume: 2 as const };
  assert.ok(validateHadith(wrongVolume).some((e) => e.includes('volume')));
  assert.ok(validateHadith(jibril(), 'nawawi-5.json').some((e) => e.includes('file name')));
  const noDate = { ...jibril(), reviewedAt: null };
  assert.ok(validateHadith(noDate).some((e) => e.includes('reviewedAt')));
  const badOrder = { ...jibril(), order: 43 };
  assert.ok(validateHadith(badOrder).some((e) => e.includes('order')));
});

test('validator: a Chain Boss override must use every card once, in order', () => {
  const broken = jibril();
  broken.chainBossOverride![1].cardIds = ['jibril-c5'];
  assert.ok(validateHadith(broken).some((e) => e.includes('chainBossOverride[].cardIds')));
});

test('validator: cross-file duplicates are reported', () => {
  const a = { fileName: 'nawawi-2.json', hadith: jibril() };
  const b = { fileName: 'nawawi-2.json', hadith: jibril() };
  const errors = validateAllHadiths([a, b]);
  assert.ok(errors.some((e) => e.includes('already used')));
});

// ---------------------------------------------------------------------------
// Jibril migration: what learners see is identical
// ---------------------------------------------------------------------------

test('Jibril from JSON is identical to the old TypeScript data: every card and warm-up', () => {
  // `describesPerson` (characters) was added after the migration; everything else is unchanged.
  const cards = getHadithCards(JIBRIL_HADITH_ID).map(({ describesPerson: _d, ...card }) => card);
  assert.deepEqual(cards, legacySnapshot.cards);
});

test('Jibril cards say which ones describe a person (owner-confirmed values)', () => {
  assert.deepEqual(
    Object.fromEntries(getHadithCards(JIBRIL_HADITH_ID).map((c) => [c.id, c.describesPerson])),
    {
      'jibril-c1': true,
      'jibril-c2': true,
      'jibril-c3': true,
      'jibril-c4': false,
      'jibril-c5': false,
      'jibril-c6': false,
      'jibril-c7': false,
      'jibril-c8': false,
      'jibril-c9': true,
    }
  );
});

test('validator: describesPerson missing is a warning, a wrong type is an error', () => {
  assert.deepEqual(validateHadithDetailed(jibril()).warnings.filter((w) => w.includes('describesPerson')), []);
  const unmarked = jibril();
  delete unmarked.cards[1].describesPerson;
  delete unmarked.cards[4].describesPerson;
  const result = validateHadithDetailed(unmarked);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.warnings.filter((w) => w.includes('describesPerson')),
    ['nawawi-2.json › cards[1,4].describesPerson: not set on 2 card(s): the teacher character stays hidden there until the owner decides']
  );
  const wrongType = jibril();
  (wrongType.cards[0] as { describesPerson?: unknown }).describesPerson = 'yes';
  assert.ok(validateHadith(wrongType).some((e) => e.includes('cards[0].describesPerson: must be true or false')));
});

test('Jibril from JSON is identical to the old TypeScript data: every Chain Boss link', () => {
  assert.deepEqual(getChainBossLinks(JIBRIL_HADITH_ID), legacySnapshot.chainBossLinks);
});

test('Jibril JSON text equals the canonical text kept for the stage lessons', () => {
  assert.equal(getHadith(JIBRIL_HADITH_ID)?.text, CANONICAL_HADITH_TEXT);
});

// ---------------------------------------------------------------------------
// Library metadata
// ---------------------------------------------------------------------------

test('the Nawawi library lists all 42 hadiths, in order, in 4 volumes', () => {
  assert.equal(NAWAWI_FORTY_HADITHS.length, 42);
  assert.deepEqual(
    NAWAWI_FORTY_HADITHS.map((h) => h.order),
    Array.from({ length: 42 }, (_, i) => i + 1)
  );
  assert.deepEqual(
    NAWAWI_FORTY_HADITHS.map((h) => h.id),
    Array.from({ length: 42 }, (_, i) => `nawawi-${i + 1}`)
  );
  assert.equal(NAWAWI_FORTY_HADITHS.filter((h) => h.volume === 4).length, 12);
});

test('library metadata agrees with every hadith that has a JSON file', () => {
  for (const hadith of ALL_HADITH_CONTENT) {
    const entry = NAWAWI_FORTY_HADITHS.find((h) => h.id === hadith.id);
    assert.ok(entry, `${hadith.id} missing from nawawiForty.ts`);
    assert.equal(entry.order, hadith.order);
    assert.equal(entry.volume, hadith.volume);
    assert.equal(entry.title, hadith.title, `${hadith.id} title`);
    assert.equal(entry.narrator, hadith.narrator, `${hadith.id} narrator`);
  }
});

// ---------------------------------------------------------------------------
// Flashcard trail skips missing steps
// ---------------------------------------------------------------------------

test('the flashcard trail skips warm-up steps a card does not have', () => {
  const full = getCard('jibril-c1')!;
  assert.deepEqual(getNewCardTrailSteps(full), [
    'listen',
    'ex1_meaning',
    'ex2_fill_blank',
    'ex3_word_order',
    'ex4_spot_bridge',
    'ex5_mnemonic',
  ]);
  const { fillBlank: _f, spotBridge: _s, ...partial } = full;
  assert.deepEqual(getNewCardTrailSteps(partial), ['listen', 'ex1_meaning', 'ex3_word_order', 'ex5_mnemonic']);
  assert.equal(getNextTrailStep(partial, 'ex1_meaning'), 'ex3_word_order');
  assert.equal(getNextTrailStep(partial, 'ex3_word_order'), 'ex5_mnemonic');
  assert.equal(getNextTrailStep(full, 'ex1_meaning'), 'ex2_fill_blank');
});

test('production builds replace non-reviewed hadith files with null (strip-draft-hadiths)', async () => {
  const { stripDraftHadithSource } = await import('./stripDrafts');
  const file = (name: string) => path.join(HADITHS_DIR, name);
  const read = (name: string) => fs.readFileSync(file(name), 'utf8');
  const files = fs.readdirSync(HADITHS_DIR).filter((f) => f.endsWith('.json'));
  const status = (name: string) => (JSON.parse(read(name)) as { reviewStatus: string }).reviewStatus;
  for (const name of files) {
    const expected = status(name) === 'reviewed' ? null : 'null';
    assert.equal(stripDraftHadithSource(file(name), read(name)), expected, name);
    assert.equal(stripDraftHadithSource(`${file(name)}?import`, read(name)), expected, `${name}?import`);
  }
  assert.equal(stripDraftHadithSource(file('nawawi-2.json'), read('nawawi-2.json')), null, 'reviewed kept');
  const draft = { ...JSON.parse(read('nawawi-2.json')), reviewStatus: 'draft', reviewedAt: null };
  assert.equal(stripDraftHadithSource(file('nawawi-2.json'), JSON.stringify(draft)), 'null', 'a draft is stripped');
  assert.equal(stripDraftHadithSource('/app/src/content/distractorWords.json', '{"words":[]}'), null);
  assert.equal(stripDraftHadithSource(file('broken.json'), '{not json'), null);
});

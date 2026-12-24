import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHARACTER_LINES } from '../characters/lines';
import {
  characterCue,
  chooseLine,
  INITIAL_CUE_MEMORY,
  linkDescribesPerson,
  teacherAllowed,
  type CueMemory,
  type SessionSituation,
} from './characterCues';

const base: SessionSituation = {
  cardId: 'jibril-c4',
  visit: 0,
  step: 'listen',
  describesPerson: false,
  audioPlaying: false,
  revealed: false,
  feedback: null,
  partialNudge: false,
  recorder: 'idle',
  recorderNotice: false,
  grade: null,
  attempt: 0,
};

const cue = (patch: Partial<SessionSituation>) => characterCue({ ...base, ...patch });
const pick = (c: { who: string; state: string; rest: string }) => ({ who: c.who, state: c.state, rest: c.rest });

test('listen step: listen with its line while audio plays, idle without a line otherwise', () => {
  const playing = cue({ audioPlaying: true });
  assert.deepEqual(pick(playing), { who: 'student', state: 'listen', rest: 'listen' });
  assert.equal(playing.line, 'استمع معي بتركيز');
  const quiet = cue({});
  assert.deepEqual(pick(quiet), { who: 'student', state: 'idle', rest: 'idle' });
  assert.equal(quiet.line, null);
});

for (const step of ['ex1_meaning', 'ex2_fill_blank', 'ex3_word_order', 'ex4_spot_bridge'] as const) {
  test(`${step}: the student thinks, cheers and encourages`, () => {
    const open = cue({ step });
    assert.deepEqual(pick(open), { who: 'student', state: 'think', rest: 'think' });
    assert.equal(open.line, null);

    const right = cue({ step, feedback: 'correct' });
    assert.deepEqual(pick(right), { who: 'student', state: 'happy', rest: 'idle' });
    assert.ok((CHARACTER_LINES.correct as readonly string[]).includes(right.line ?? ''));

    const wrong = cue({ step, feedback: 'wrong' });
    assert.deepEqual(pick(wrong), { who: 'student', state: 'encourage', rest: 'idle' });
    assert.ok((CHARACTER_LINES.wrong as readonly string[]).includes(wrong.line ?? ''));
  });
}

test('word order partly right: encourage, then back to think', () => {
  const c = cue({ step: 'ex3_word_order', partialNudge: true });
  assert.deepEqual(pick(c), { who: 'student', state: 'encourage', rest: 'think' });
  assert.equal(c.line, 'بعضها في مكانه، أكمل الباقي');
});

for (const step of ['ex5_mnemonic', 'tier2_anchor', 'tier3_blind'] as const) {
  test(`${step}: the teacher follows the recorder and the grade`, () => {
    const rows: [Partial<SessionSituation>, string, string, string, string | null][] = [
      [{}, 'teacher', 'cover', 'cover', 'لن أنظر! سمّع من حفظك'],
      [{ recorder: 'recording' }, 'teacher', 'hear', 'hear', 'أنا أنصت إليك'],
      [{ recorder: 'analysing' }, 'teacher', 'think', 'think', 'لحظة من فضلك…'],
      [{ revealed: true }, 'teacher', 'idle', 'idle', 'قارن ما قلته بالنص'],
      [{ revealed: true, grade: 'excellent' }, 'lantern', 'celebrate', 'idle', 'ما شاء الله!'],
      [{ revealed: true, grade: 'very_good' }, 'teacher', 'happy', 'idle', 'أحسنت، واصل التثبيت'],
      [{ revealed: true, grade: 'good' }, 'teacher', 'happy', 'idle', 'أحسنت، واصل التثبيت'],
      [{ revealed: true, grade: 'mediocre' }, 'teacher', 'encourage', 'idle', 'راجع المواضع المعلّمة ثم أعد المحاولة'],
      [{ revealed: true, grade: 'bad' }, 'teacher', 'encourage', 'idle', 'راجع المواضع المعلّمة ثم أعد المحاولة'],
      [{ recorderNotice: true }, 'teacher', 'idle', 'idle', null],
    ];
    for (const [patch, who, state, rest, line] of rows) {
      const c = cue({ step, ...patch });
      assert.deepEqual(pick(c), { who, state, rest }, JSON.stringify(patch));
      assert.equal(c.line, line, JSON.stringify(patch));
    }
  });
}

test('the student replaces the teacher when describesPerson is true or missing', () => {
  for (const describesPerson of [true, undefined]) {
    for (const patch of [{}, { recorder: 'recording' as const }, { recorder: 'analysing' as const }, { revealed: true }, { revealed: true, grade: 'good' as const }, { revealed: true, grade: 'bad' as const }]) {
      const c = cue({ step: 'tier3_blind', describesPerson, ...patch });
      assert.equal(c.who, 'student', `${describesPerson} ${JSON.stringify(patch)}`);
    }
    // The lantern is not a person: it still celebrates an excellent grade.
    assert.equal(cue({ step: 'tier3_blind', describesPerson, revealed: true, grade: 'excellent' }).who, 'lantern');
  }
  assert.equal(teacherAllowed(false), true);
  assert.equal(teacherAllowed(true), false);
  assert.equal(teacherAllowed(undefined), false);
});

test('the teacher never appears outside the recitation steps', () => {
  for (const step of ['listen', 'ex1_meaning', 'ex2_fill_blank', 'ex3_word_order', 'ex4_spot_bridge'] as const) {
    for (const patch of [{}, { audioPlaying: true }, { feedback: 'correct' as const }, { feedback: 'wrong' as const }]) {
      assert.notEqual(cue({ step, ...patch }).who, 'teacher');
    }
  }
});

test('the same event keeps its line; a new event never repeats the last line', () => {
  let memory: CueMemory = INITIAL_CUE_MEMORY;
  const shown: string[] = [];
  const steps = ['ex1_meaning', 'ex2_fill_blank', 'ex3_word_order', 'ex4_spot_bridge'] as const;
  // Many cards answered right then wrong, re-rendered several times each.
  for (let card = 1; card <= 30; card++) {
    for (const step of steps) {
      for (const feedback of [null, 'correct', 'wrong'] as const) {
        let first: string | null | undefined;
        for (let render = 0; render < 3; render++) {
          const c = characterCue({ ...base, cardId: `nawawi-1-c${card}`, step, feedback }, memory);
          memory = c.memory;
          if (render === 0) first = c.line;
          else assert.equal(c.line, first, 're-rendering keeps the line');
        }
        if (first) shown.push(first);
      }
    }
  }
  for (let i = 1; i < shown.length; i++) assert.notEqual(shown[i], shown[i - 1], `line ${i} repeats`);
  assert.ok(new Set(shown).size >= 4, 'several lines are used');
});

test('a single-line kind shows no bubble rather than repeating itself', () => {
  let memory: CueMemory = INITIAL_CUE_MEMORY;
  const play = characterCue({ ...base, audioPlaying: true }, memory);
  memory = play.memory;
  memory = characterCue({ ...base, audioPlaying: false }, memory).memory;
  const again = characterCue({ ...base, audioPlaying: true, attempt: 1 }, memory);
  assert.equal(play.line, 'استمع معي بتركيز');
  assert.equal(again.line, null);
});

test('line choice is deterministic by card and step', () => {
  for (let i = 0; i < 20; i++) {
    const seed = `nawawi-3-c${i}|ex1_meaning`;
    assert.equal(chooseLine('correct', seed, null), chooseLine('correct', seed, null));
  }
  const seen = new Set(Array.from({ length: 20 }, (_, i) => chooseLine('correct', `nawawi-3-c${i}|ex1_meaning`, null)));
  assert.ok(seen.size > 1, 'different cards get different lines');
});

test('a retry is a new event: the grade reaction plays again', () => {
  const first = cue({ step: 'tier3_blind', revealed: true, grade: 'bad', attempt: 0 });
  const second = cue({ step: 'tier3_blind', revealed: true, grade: 'bad', attempt: 1 });
  assert.notEqual(first.key, second.key);
});

test('a Chain Boss link describes a person if any card it covers does', () => {
  const marks: Record<string, boolean | undefined> = { a: false, b: false, c: true, d: undefined };
  const of = (id: string) => marks[id];
  assert.equal(linkDescribesPerson(['a', 'b'], of), false);
  assert.equal(linkDescribesPerson(['a', 'b', 'c'], of), true);
  assert.equal(linkDescribesPerson(['a', 'd'], of), true);
  assert.equal(linkDescribesPerson([], of), true);
});

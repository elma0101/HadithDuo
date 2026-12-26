/**
 * The typing challenge, without its screen (pure): what a slot shows, when a try is checked, and
 * what is counted. What is typed lives in `typed` and never reaches the page: only a right word does.
 * The levels, the hidden words and the scores are in `mnemonicEngine.ts`.
 */
import type { HadithStage } from '../data/hadithJibril';
import { normalizeArabicForTyping } from './arabicText';
import { nounAfter } from './countedNouns';
import {
  buildTierMnemonicTokens,
  evaluateMnemonicTierRun,
  getColdRecallSpec,
  getPassagePracticeText,
  isTypedWordMatch,
  splitWordCoreAndPunctuation,
  stripArabicMarksForMnemonic,
  type MnemonicTier,
  type MnemonicTierEvaluation,
  type MnemonicToken,
} from './mnemonicEngine';
import { formatNumber } from './numbers';

/** The usual Arabic keyboard, each row from the left. */
export const LETTER_ROWS = ['ضصثقفغعهخحج', 'شسيبلاتنمكط', 'ئءؤرىةوزظدذ'].map((row) => [...row]);

export type TypingSection = 'cold' | 'main';

export interface TypingPageSpec {
  section: TypingSection;
  title: string;
  tokens: MnemonicToken[];
}

/** The pages of a level: at level 4 a few words of an earlier passage come first. */
export function typingPages(stage: HadithStage, tier: MnemonicTier, stages: HadithStage[]): TypingPageSpec[] {
  const cold = tier === 4 ? getColdRecallSpec(stage.order, stages) : null;
  return [
    ...(cold ? [{ section: 'cold' as const, title: `من المقطع السابق: ${cold.fromStageTitle}`, tokens: cold.tokens }] : []),
    {
      section: 'main',
      title: stage.title,
      tokens: buildTierMnemonicTokens(getPassagePracticeText(stage), tier, `${stage.id}-t${tier}`),
    },
  ];
}

const LETTER_WITH_MARKS = /[^\u064B-\u065F\u0670\u06D6-\u06ED\u0640][\u064B-\u065F\u0670\u06D6-\u06ED\u0640]*/g;
const JOINS_NEXT = /[بتثجحخسشصضطظعغفقكلمنهيئ]/;

/** Letters given before any help. After «ال» one letter more, but not in a word as short as «الله». */
export function givenCount(token: Pick<MnemonicToken, 'cueType' | 'normalizedExpected'>): number {
  if (token.cueType !== 'first_letter') return 0;
  return token.normalizedExpected.startsWith('ال') && token.normalizedExpected.length > 4 ? 3 : 1;
}

/** The first `count` letters of a word with their marks, still joined to what is missing («الْخَـ»). */
export function givenLetters(displayWord: string, count: number, tashkeel = true): string {
  const letters = splitWordCoreAndPunctuation(displayWord).coreBody.match(LETTER_WITH_MARKS) ?? [];
  const shown = letters.slice(0, count).join('');
  const text = tashkeel ? shown : stripArabicMarksForMnemonic(shown);
  const last = stripArabicMarksForMnemonic(letters[count - 1] ?? '');
  return count > 0 && count < letters.length && JOINS_NEXT.test(last) ? `${text}ـ` : text;
}

/** What a screen reader says in place of a hidden word. */
export function slotLabel(token: MnemonicToken, shown: number): string {
  const given = stripArabicMarksForMnemonic(givenLetters(token.displayWord, shown, false));
  return given ? `كلمة ناقصة: ${[...given].join(' ')}` : 'كلمة ناقصة';
}

export type TypingLine = 'left' | 'begun' | 'other' | 'cost' | 'latin';

export interface TypingRun {
  /** Position in the list of hidden words; equal to its length at the end. */
  at: number;
  typed: string;
  /** Letters shown in the active slot. */
  shown: number;
  /** Wrong tries on this word. */
  tries: number;
  mistakes: Record<TypingSection, number>;
  hints: Record<TypingSection, number>;
  line: TypingLine;
}

export interface HiddenWord {
  section: TypingSection;
  token: MnemonicToken;
}

export const hiddenWords = (pages: TypingPageSpec[]): HiddenWord[] =>
  pages.flatMap(({ section, tokens }) => tokens.filter((t) => t.isBlank).map((token) => ({ section, token })));

export function startRun(words: HiddenWord[]): TypingRun {
  return {
    at: 0,
    typed: '',
    shown: words[0] ? givenCount(words[0].token) : 0,
    tries: 0,
    mistakes: { cold: 0, main: 0 },
    hints: { cold: 0, main: 0 },
    line: 'left',
  };
}

/** The next letter ends the word: right or wrong, it will be checked. */
export function isLastLetter(run: TypingRun, words: HiddenWord[]): boolean {
  const word = words[run.at];
  return Boolean(word) && normalizeArabicForTyping(run.typed).length + 1 >= word.token.normalizedExpected.length;
}

/** The longest beginning of `typed` that is also a beginning of the word. */
export function rightBeginning(typed: string, expected: string): string {
  let kept = '';
  for (const ch of typed) {
    if (!expected.startsWith(normalizeArabicForTyping(kept + ch))) break;
    kept += ch;
  }
  return normalizeArabicForTyping(kept) ? kept : '';
}

export interface TypingStep {
  run: TypingRun;
  result: 'typing' | 'right' | 'wrong';
  /** After a wrong try: what stays on the strip once it has shaken. */
  keep: string;
}

/**
 * New text on the strip. It is checked when it has as many letters as the word, or with a space
 * or Enter (`submit`). Letters of another alphabet are left out and are not a mistake.
 */
export function typeText(run: TypingRun, words: HiddenWord[], raw: string, submit = false): TypingStep {
  const word = words[run.at];
  if (!word) return { run, result: 'typing', keep: '' };
  const typed = raw.replace(/[^\u0600-\u06FF]/g, '');
  const letters = normalizeArabicForTyping(typed);
  if (isTypedWordMatch(typed, word.token.displayWord)) {
    const at = run.at + 1;
    const next = words[at];
    return { run: { ...run, at, typed: '', shown: next ? givenCount(next.token) : 0, tries: 0, line: 'left' }, result: 'right', keep: '' };
  }
  const check = submit || /\s$/.test(raw) || letters.length >= word.token.normalizedExpected.length;
  if (!letters || !check) {
    const line: TypingLine = /\p{L}/u.test(raw.replace(/[\u0600-\u06FF]/g, '')) ? 'latin' : typed === run.typed ? run.line : 'left';
    return { run: { ...run, typed, line }, result: 'typing', keep: typed };
  }
  const keep = rightBeginning(typed, word.token.normalizedExpected);
  return {
    run: {
      ...run,
      typed,
      tries: run.tries + 1,
      mistakes: { ...run.mistakes, [word.section]: run.mistakes[word.section] + 1 },
      line: keep ? 'begun' : 'other',
    },
    result: 'wrong',
    keep,
  };
}

/** «أظهر حرفًا»: one more letter in the slot. Nothing is counted once the whole word is shown. */
export function showLetter(run: TypingRun, words: HiddenWord[]): TypingRun {
  const word = words[run.at];
  if (!word || run.shown >= word.token.normalizedExpected.length) return run;
  const first = run.hints.cold + run.hints.main === 0;
  return {
    ...run,
    shown: run.shown + 1,
    hints: { ...run.hints, [word.section]: run.hints[word.section] + 1 },
    line: first ? 'cost' : 'left',
  };
}

export function evaluateRun(tier: MnemonicTier, words: HiddenWord[], run: TypingRun): MnemonicTierEvaluation {
  const count = (section: TypingSection) => words.filter((w) => w.section === section).length;
  return evaluateMnemonicTierRun({
    tier,
    totalBlankCount: count('main'),
    mistakesCount: run.mistakes.main,
    hintsUsedCount: run.hints.main,
    coldRecallTotal: count('cold'),
    coldRecallMistakes: run.mistakes.cold,
    coldRecallHints: run.hints.cold,
  });
}

export function wordsLeftLine(left: number): string {
  if (left <= 0) return '';
  if (left === 1) return 'بقيت كلمة واحدة';
  if (left === 2) return 'بقيت كلمتان';
  return `بقيت ${formatNumber(left)} ${nounAfter(left, { few: 'كلمات', many: 'كلمة' })}`;
}

export function runLine(line: TypingLine, left: number): string {
  if (line === 'begun') return 'البداية صحيحة، أكملها';
  if (line === 'other') return 'جرّب كلمة أخرى';
  if (line === 'cost') return 'كل حرف تكشفه يقلّل الدقة قليلًا';
  if (line === 'latin') return 'اكتب بالحروف العربية';
  return wordsLeftLine(left);
}

const LEVEL_NAMES: Record<MnemonicTier, string> = { 1: 'المعنى ومفاتيح البداية', 2: 'الحرف الأول', 3: 'رؤوس الجمل', 4: 'من الذاكرة' };

/** Title and line at the end of a level. */
export function levelEndLines(evaluation: Pick<MnemonicTierEvaluation, 'tier' | 'tier4CleanPassed'>, words: number, hints: number): { title: string; line: string } {
  const { tier } = evaluation;
  if (tier < 4) {
    const wrote = words === 1 ? 'كلمة واحدة' : words === 2 ? 'كلمتين' : `${formatNumber(words)} ${nounAfter(words, { few: 'كلمات', many: 'كلمة' })}`;
    return { title: `أتممتَ المستوى ${formatNumber(tier)}`, line: `كتبتَ ${wrote} · التالي: ${LEVEL_NAMES[(tier + 1) as MnemonicTier]}` };
  }
  if (evaluation.tier4CleanPassed) return { title: 'كتبتَ المقطع من ذاكرتك!', line: 'أُضيء هذا المقطع كاملًا' };
  return {
    title: 'أتممتَ المقطع كله',
    line: hints > 2 ? 'أعده بتلميحين على الأكثر ليكتمل ضوؤه' : 'أعده بأخطاء أقل ليكتمل ضوؤه',
  };
}

/**
 * Checks run on the owner's source texts and on hadith JSON `text` (pure).
 * Errors block drafting; warnings are only shown to the owner. These checks NEVER
 * change the text: they point at positions for the owner to fix by hand.
 */
import { normalizeArabicForTyping } from '../logic/arabicText';

export type FindingSeverity = 'error' | 'warning';
export type HonorificStyle = 'vocalized' | 'plain' | 'ligature';

export interface TextFinding {
  severity: FindingSeverity;
  code:
    | 'empty_text'
    | 'latin_or_digit'
    | 'tatweel'
    | 'invisible_char'
    | 'unbalanced_bracket'
    | 'low_tashkeel'
    | 'mixed_honorific'
    | 'honorific_convention'
    | 'long_source'
    | 'repeated_word';
  /** Character range [start, end) in the checked string. */
  start: number;
  end: number;
  /** Short Arabic message for the owner. */
  message: string;
}

export interface TextCheckOptions {
  /** Project convention from `src/content/style.json` (null = not chosen yet). */
  honorificStyle?: HonorificStyle | null;
}

export const MIN_TASHKEEL_COVERAGE = 0.6;
export const MAX_SOURCE_LENGTH = 60;

const ARABIC_LETTER = /[ء-يٱ]/;
const ARABIC_MARK = /[ً-ٰٟ]/;
const INVISIBLE = /[­​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
const LIGATURE = 'ﷺ'; // ﷺ
const HONORIFIC_WORDS = ['صلي', 'الله', 'عليه', 'وسلم'];
const STYLE_LABEL: Record<HonorificStyle, string> = {
  vocalized: 'مشكولة',
  plain: 'غير مشكولة',
  ligature: 'بالرمز ﷺ',
};

export interface HonorificOccurrence {
  style: HonorificStyle;
  start: number;
  end: number;
}

/** Word tokens with their character ranges. */
function wordsWithRanges(text: string): { word: string; start: number; end: number }[] {
  const result: { word: string; start: number; end: number }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) result.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return result;
}

/** Every «صلى الله عليه وسلم» (spelled out, vocalized or not) and every ﷺ ligature. */
export function findHonorifics(text: string): HonorificOccurrence[] {
  const found: HonorificOccurrence[] = [];
  const words = wordsWithRanges(text);
  for (let i = 0; i + 3 < words.length; i++) {
    const norms = words.slice(i, i + 4).map((w) => normalizeArabicForTyping(w.word));
    if (norms.every((n, k) => n === HONORIFIC_WORDS[k])) {
      const span = text.slice(words[i].start, words[i + 3].end);
      found.push({
        style: ARABIC_MARK.test(span) ? 'vocalized' : 'plain',
        start: words[i].start,
        end: words[i + 3].end,
      });
      i += 3;
    }
  }
  for (let i = text.indexOf(LIGATURE); i >= 0; i = text.indexOf(LIGATURE, i + 1)) {
    found.push({ style: 'ligature', start: i, end: i + 1 });
  }
  return found.sort((a, b) => a.start - b.start);
}

/** Share of Arabic letters that carry at least one tashkeel mark (0..1). */
export function tashkeelCoverage(text: string): number {
  let letters = 0;
  let marked = 0;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    if (!ARABIC_LETTER.test(chars[i])) continue;
    letters += 1;
    if (i + 1 < chars.length && ARABIC_MARK.test(chars[i + 1])) marked += 1;
  }
  return letters === 0 ? 0 : marked / letters;
}

/** Checks a hadith text. Positions are UTF-16 indices into `text`. */
export function checkHadithText(text: string, options: TextCheckOptions = {}): TextFinding[] {
  const findings: TextFinding[] = [];
  const add = (f: TextFinding) => findings.push(f);

  if (!text || text.trim().length === 0) {
    add({ severity: 'error', code: 'empty_text', start: 0, end: 0, message: 'النص فارغ.' });
    return findings;
  }

  // Errors: characters that never belong in a copied, vocalized hadith text.
  for (const m of text.matchAll(/[A-Za-z0-9٠-٩۰-۹]+/g)) {
    add({
      severity: 'error',
      code: 'latin_or_digit',
      start: m.index!,
      end: m.index! + m[0].length,
      message: `حروف لاتينية أو أرقام «${m[0]}»: غالبًا بقايا من مصدر النسخ (رقم أو رابط).`,
    });
  }
  for (const m of text.matchAll(/ـ+/g)) {
    add({ severity: 'error', code: 'tatweel', start: m.index!, end: m.index! + m[0].length, message: 'حرف تطويل (ـ) داخل النص.' });
  }
  for (const m of text.matchAll(INVISIBLE)) {
    add({ severity: 'error', code: 'invisible_char', start: m.index!, end: m.index! + 1, message: 'حرف خفي غير مرئي (مسافة صفرية أو علامة اتجاه).' });
  }
  for (const [open, close, label] of [
    ['«', '»', 'علامات التنصيص « »'],
    ['(', ')', 'الأقواس ( )'],
  ] as const) {
    const stack: number[] = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === open) stack.push(i);
      else if (text[i] === close) {
        if (stack.length === 0) {
          add({ severity: 'error', code: 'unbalanced_bracket', start: i, end: i + 1, message: `${label} غير متوازنة: إغلاق بلا فتح.` });
        } else stack.pop();
      }
    }
    for (const i of stack) {
      add({ severity: 'error', code: 'unbalanced_bracket', start: i, end: i + 1, message: `${label} غير متوازنة: فتح بلا إغلاق.` });
    }
  }

  // Warnings.
  const coverage = tashkeelCoverage(text);
  if (coverage < MIN_TASHKEEL_COVERAGE) {
    add({
      severity: 'warning',
      code: 'low_tashkeel',
      start: 0,
      end: text.length,
      message: `التشكيل قليل (${Math.round(coverage * 100)}٪ من الحروف): قد تكون النسخة غير مشكولة.`,
    });
  }

  const honorifics = findHonorifics(text);
  const styles = new Set(honorifics.map((h) => h.style));
  if (styles.size > 1) {
    for (const h of honorifics) {
      add({
        severity: 'warning',
        code: 'mixed_honorific',
        start: h.start,
        end: h.end,
        message: `الصلاة على النبي ﷺ مكتوبة بأكثر من طريقة في هذا الحديث (هنا: ${STYLE_LABEL[h.style]}).`,
      });
    }
  }
  if (options.honorificStyle) {
    for (const h of honorifics) {
      if (h.style !== options.honorificStyle) {
        add({
          severity: 'warning',
          code: 'honorific_convention',
          start: h.start,
          end: h.end,
          message: `الصلاة على النبي ﷺ هنا ${STYLE_LABEL[h.style]}، واصطلاح المشروع: ${STYLE_LABEL[options.honorificStyle]}.`,
        });
      }
    }
  }

  const words = wordsWithRanges(text);
  for (let i = 1; i < words.length; i++) {
    const a = normalizeArabicForTyping(words[i - 1].word);
    if (a && a === normalizeArabicForTyping(words[i].word)) {
      add({
        severity: 'warning',
        code: 'repeated_word',
        start: words[i - 1].start,
        end: words[i].end,
        message: `كلمة مكررة مرتين متتاليتين «${words[i].word}»: تحقق من أنها ليست خطأ نسخ.`,
      });
    }
  }

  return findings.sort((a, b) => a.start - b.start || (a.severity === 'error' ? -1 : 1));
}

/** Checks the takhrij line of a source file / hadith JSON. */
export function checkSourceLine(source: string): TextFinding[] {
  if (source.length <= MAX_SOURCE_LENGTH) return [];
  return [
    {
      severity: 'warning',
      code: 'long_source',
      start: 0,
      end: source.length,
      message: `سطر التخريج طويل (${source.length} حرفًا، والحد المقترح ${MAX_SOURCE_LENGTH}).`,
    },
  ];
}

export function hasBlockingFindings(findings: TextFinding[]): boolean {
  return findings.some((f) => f.severity === 'error');
}

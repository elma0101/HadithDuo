/**
 * Everything the characters may say, in one place so the owner can edit it.
 *
 * Rules (characters prompt): a line never quotes, paraphrases or explains a hadith, never
 * answers for the learner, and never blames or pressures. `lines.test.ts` checks that no
 * line shares 3 or more consecutive words with any hadith text.
 *
 * Every bubble repeats or accompanies what the screen already says, so bubbles are hidden
 * from screen readers (the existing feedback panels keep their own announcements).
 */
export const CHARACTER_LINES = {
  /** Listen step, while the hadith audio plays. */
  listen: ['استمع معي بتركيز'],
  /** Exercise answered correctly. */
  correct: ['أحسنت!', 'إجابة صحيحة', 'ممتاز، تابع'],
  /** Exercise answered wrongly. */
  wrong: ['لا بأس، سنثبّتها معًا', 'اقتربت، تأمّل العبارة الصحيحة'],
  /** Word order partly right. */
  partial: ['بعضها في مكانه، أكمل الباقي'],
  /** Recitation step, text hidden, recorder idle. */
  cover: ['لن أنظر! سمّع من حفظك'],
  /** The learner is recording. */
  hear: ['أنا أنصت إليك'],
  /** The recitation is being analysed. */
  analysing: ['لحظة من فضلك…'],
  /** Text revealed without a recitation. */
  compare: ['قارن ما قلته بالنص'],
  /** Recitation graded excellent. */
  excellent: ['ما شاء الله!'],
  /** Recitation graded very good or good. */
  good: ['أحسنت، واصل التثبيت'],
  /** Recitation graded mediocre or bad. */
  retry: ['راجع المواضع المعلّمة ثم أعد المحاولة'],
  /** Daily-goal onboarding greeting. */
  welcome: ['أهلًا بك! لنبدأ بخطوة صغيرة كل يوم'],
} as const satisfies Record<string, readonly string[]>;

export type CharacterLineKind = keyof typeof CHARACTER_LINES;

export const ALL_CHARACTER_LINES: readonly string[] = Object.values(CHARACTER_LINES).flat();

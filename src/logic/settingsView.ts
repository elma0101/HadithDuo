import type { HadithContent } from '../content/types';
import { DAILY_GOAL_OPTIONS } from './dailyGoal';
import type { DailyNewCardsLimit } from './lessonEngine';
import { VOICE_OPTIONS, type VoiceId } from './speechPrompt';

export interface SettingsSample {
  /** A few words shown under «العرض» (vocalized; the caller applies the tashkeel setting). */
  words: string;
  /** The whole card the words come from: what the voice sheet plays. */
  cardText: string;
}

const CLAUSE_SPLIT = /[،,.؟?!؛:]/;
const MIN_WORDS = 4;
const MAX_WORDS = 6;

/**
 * The sample line of the settings page, read from reviewed content only: the opening clause of
 * the first quote («…») that has 4–6 words, in hadith and card order; otherwise the first words of the
 * first reviewed card. `null` when no hadith is reviewed.
 */
export function settingsSample(hadiths: readonly HadithContent[]): SettingsSample | null {
  const reviewed = hadiths.filter((h) => h.reviewStatus === 'reviewed').sort((a, b) => a.order - b.order);
  for (const hadith of reviewed) {
    for (const card of hadith.cards) {
      for (const quote of card.text.matchAll(/«([^»]+)»?/g)) {
        // The opening clause of the quote: it reads as a whole sentence on its own.
        const words = quote[1].split(CLAUSE_SPLIT)[0].trim().split(/\s+/).filter(Boolean);
        if (words.length >= MIN_WORDS && words.length <= MAX_WORDS) {
          return { words: words.join(' '), cardText: card.text };
        }
      }
    }
  }
  const first = reviewed[0]?.cards[0];
  if (!first) return null;
  const words = first.text.split(CLAUSE_SPLIT)[0].trim().split(/\s+/).slice(0, MAX_WORDS).join(' ');
  return { words, cardText: first.text };
}

/** «خفيف», «منتظم», «مكثف» for the daily goal row. */
export function dailyGoalName(cards: DailyNewCardsLimit): string {
  return DAILY_GOAL_OPTIONS.find((o) => o.cards === cards)?.name ?? DAILY_GOAL_OPTIONS[0].name;
}

/** «عميق وقور» for the voice row (the label without «صوت»). */
export function voiceShortLabel(voice: VoiceId): string {
  const label = VOICE_OPTIONS.find((v) => v.id === voice)?.label ?? VOICE_OPTIONS[0].label;
  return label.replace(/^صوت\s+/, '');
}

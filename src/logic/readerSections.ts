/** The reader's passages: the cards of the hadith in order, memorized once recalled in a session. */
import { getHadithCards } from '../content/registry';
import type { ContentOptions } from '../content/registry';
import type { UserProgress } from './lessonEngine';
import { splitArabicWords } from './wordTimestamps';

export interface ReaderSection {
  id: string;
  order: number;
  title: string;
  text: string;
  /** Position of its first word in the whole hadith. */
  firstWord: number;
  done: boolean;
}

export function readerSections(
  hadithId: string,
  progress: Pick<UserProgress, 'flashcardStates'>,
  options: ContentOptions = {}
): ReaderSection[] {
  let firstWord = 0;
  return getHadithCards(hadithId, options).map((card) => {
    const section = {
      id: card.id,
      order: card.order,
      title: card.topicCue,
      text: card.text,
      firstWord,
      done: (progress.flashcardStates?.[card.id]?.reps ?? 0) > 0,
    };
    firstWord += splitArabicWords(card.text).length;
    return section;
  });
}

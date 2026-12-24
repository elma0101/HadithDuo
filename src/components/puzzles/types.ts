import type { PuzzleCheck } from '../../logic/puzzleAttempts';

/** What every puzzle receives from the session player, which keeps the scoring. */
export interface PuzzleProps {
  /** Applies the learner's vowel-mark setting. */
  format: (text: string) => string;
  reduced: boolean;
  /** The exercise is over and its last movement is done: the board may open. */
  onDone: () => void;
  /** A tile snapped into place, or a card was lifted. */
  onTouch: () => void;
}

export interface ChoicePuzzleProps extends PuzzleProps {
  options: string[];
  /** Checks one answer. */
  onCheck: (option: string) => PuzzleCheck;
}

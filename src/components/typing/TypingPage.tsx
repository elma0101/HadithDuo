/**
 * The page of the typing challenge. A hidden word is not in the page at all: its slot has the
 * word's measured width and the given letters. It gets no typed text, so none can appear in it.
 */
import React from 'react';
import { formatHadithText } from '../../logic/lessonEngine';
import { givenCount, givenLetters, slotLabel, type TypingPageSpec } from '../../logic/typingRun';
import { HadithPage } from '../puzzles/HadithPage';

interface TypingPageProps {
  page: TypingPageSpec;
  /** Hidden words of this page already written. */
  solved: number;
  /** Letters shown in the active slot. */
  shown: number;
  /** Is a word being asked for on this page? */
  active: boolean;
  tashkeel: boolean;
  /** Level 4: the page starts empty and only the active slot is drawn. */
  growing: boolean;
  /** Width of each word in em, by index. */
  widths: readonly number[];
}

export const TypingPage: React.FC<TypingPageProps> = ({ page, solved, shown, active, tashkeel, growing, widths }) => {
  let blank = -1;
  return (
    <HadithPage words={page.tokens.length} data-testid={page.section === 'cold' ? 'cold-recall-section' : undefined}>
      <p className="pz-had" data-testid="mnemonic-passage-body" data-typing-page={page.section}>
        {page.tokens.map((token) => {
          if (token.isBlank) blank += 1;
          const done = !token.isBlank || blank < solved;
          const now = active && token.isBlank && blank === solved;
          if (growing && !done && !now) return null;
          const key = `${page.section}-${token.index}`;
          const width = growing || !widths[token.index] ? undefined : `${widths[token.index]}em`;
          return (
            <React.Fragment key={key}>
              {token.index > 0 && ' '}
              {done ? (
                <span
                  data-testid={`mnemonic-token-${key}`}
                  data-token-state={token.isBlank ? 'illuminated' : 'visible'}
                  className={token.isBlank ? 'ty-word' : undefined}
                  style={token.isBlank ? { width } : undefined}
                >
                  {formatHadithText(token.displayWord, tashkeel)}
                </span>
              ) : (
                <span
                  role="img"
                  aria-label={slotLabel(token, now ? shown : givenCount(token))}
                  aria-current={now || undefined}
                  data-testid={`mnemonic-token-${key}`}
                  data-token-state={now ? 'active' : 'pending'}
                  data-cue-type={token.cueType}
                  className="ty-slot"
                  style={{ width }}
                >
                  {givenLetters(token.displayWord, now ? shown : givenCount(token), tashkeel) || '\u200b'}
                </span>
              )}
            </React.Fragment>
          );
        })}
      </p>
    </HadithPage>
  );
};

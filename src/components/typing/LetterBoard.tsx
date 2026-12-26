/** The strip with what is typed and, under it, the Arabic letters. */
import React, { useRef } from 'react';
import { LETTER_ROWS } from '../../logic/typingRun';
import { PixelIcon } from '../ui/PixelIcon';

interface LetterBoardProps {
  input: React.RefObject<HTMLInputElement | null>;
  typed: string;
  /** After a try: lit for a right word, evening shade for a wrong one. */
  mood: 'good' | 'bad' | null;
  /** The phone's own keyboard instead of the letters. */
  phone: boolean;
  /** This key ends the word, so the answer is heard and not the key. */
  lastLetter: boolean;
  /** Two wrong tries: «أظهر حرفًا» moves gently. */
  callHint: boolean;
  onText: (raw: string) => void;
  onEnter: () => void;
  onLetter: (letter: string) => void;
  onErase: () => void;
  onHint: () => void;
  onTogglePhone: () => void;
}

/** Acts as soon as the finger is down; the keyboard and screen readers click instead. */
const Key: React.FC<{ onPress: () => void; silent?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ onPress, silent, className = '', ...rest }) => {
  const pressed = useRef(false);
  return (
    <button
      type="button"
      data-sound={silent ? 'none' : 'key'}
      className={`ty-key ${className}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        pressed.current = true;
        const el = e.currentTarget;
        el.dataset.down = '';
        window.setTimeout(() => delete el.dataset.down, 120);
        onPress();
      }}
      onClick={(e) => {
        const heard = pressed.current && e.detail !== 0;
        pressed.current = false;
        if (!heard) onPress();
      }}
      {...rest}
    />
  );
};

export const LetterBoard: React.FC<LetterBoardProps> = (p) => (
  // The strip keeps the keyboard while the keys are pressed.
  <div className="ty-board" data-phone={p.phone || undefined} onMouseDown={(e) => e.target !== p.input.current && e.preventDefault()}>
    <div className={`ty-strip ${p.mood ? `is-${p.mood}` : ''}`} data-testid="typing-strip" data-mood={p.mood ?? undefined}>
      <input
        ref={p.input}
        type="text"
        dir="rtl"
        lang="ar"
        data-testid="mnemonic-typing-input"
        aria-label="اكتب الكلمة المضاءة"
        aria-invalid={p.mood === 'bad' || undefined}
        placeholder="اكتب الكلمة المضاءة"
        inputMode={p.phone ? 'text' : 'none'}
        enterKeyHint="done"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={p.typed}
        onChange={(e) => p.onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          p.onEnter();
        }}
      />
    </div>
    {!p.phone &&
      LETTER_ROWS.map((row) => (
        <div key={row[0]} className="ty-row">
          {row.map((letter) => (
            <Key key={letter} lang="ar" silent={p.lastLetter} className={/[ضصسش]/.test(letter) ? 'is-wide' : ''} onPress={() => p.onLetter(letter)}>
              {letter}
            </Key>
          ))}
        </div>
      ))}
    <div className="ty-row is-tools">
      {!p.phone && (
        <Key className="is-night" aria-label="مسح" onPress={p.onErase}>
          <PixelIcon name="i-erase" />
        </Key>
      )}
      <button type="button" data-testid="reveal-letter-hint-btn" className="ty-key is-night is-hint" data-call={p.callHint || undefined} onClick={p.onHint}>
        <PixelIcon name="day-on" />
        <span>أظهر حرفًا</span>
      </button>
      <button
        type="button"
        data-testid="typing-phone-keyboard-btn"
        className="ty-key is-night"
        aria-label={p.phone ? undefined : 'لوحة مفاتيح الهاتف'}
        onClick={p.onTogglePhone}
      >
        {p.phone ? 'الحروف' : <PixelIcon name="i-phone" />}
      </button>
    </div>
  </div>
);

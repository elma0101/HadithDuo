export interface WordTiming {
  index: number;
  word: string;
  startSec: number;
  endSec: number;
}

export interface RawTranscribedWord {
  word: string;
  startSec: number;
  endSec: number;
}

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670]/g;

export function stripArabicDiacritics(text: string): string {
  return text.replace(ARABIC_DIACRITICS_REGEX, '');
}

/**
 * Splits Arabic text into whole space-separated tokens so cursive Arabic
 * joining/ligatures inside each word are never broken across <span> elements.
 */
export function splitArabicWords(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/);
}

export function normalizeWordForAlign(word: string): string {
  return stripArabicDiacritics(word)
    .replace(/[،.؟!:«»؛,\-—()[\]"']/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

function getWordWeight(word: string): number {
  const clean = stripArabicDiacritics(word);
  const baseLetters = clean.replace(/[\s،.؟!:«»؛,\-—()[\]"']/g, '').length;
  let pauseBonus = 0;
  if (/[.؟!:]/.test(clean)) {
    pauseBonus = 4.2;
  } else if (/[،؛]/.test(clean)) {
    pauseBonus = 2.4;
  }
  return Math.max(2.0, baseLetters + pauseBonus);
}

/**
 * Letter-and-punctuation-weighted duration fallback when exact word timestamps
 * are still loading or unavailable. Strips diacritics so weight tracks spoken syllables
 * and finishes cleanly right as the audio ends.
 */
export function buildWeightedWordTimings(
  words: string[],
  totalDurationSec: number
): WordTiming[] {
  if (words.length === 0) return [];
  const safeDuration = Math.max(
    0.25,
    Number.isFinite(totalDurationSec) ? totalDurationSec : words.length * 0.45
  );
  const leadIn = safeDuration > 1.2 ? Math.min(0.08, safeDuration * 0.015) : 0;
  const activeSpan = Math.max(0.2, safeDuration - leadIn);

  const weights = words.map(getWordWeight);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || words.length;

  let cursor = leadIn;
  return words.map((word, index) => {
    const slice = (weights[index] / totalWeight) * activeSpan;
    const startSec = cursor;
    const endSec = index === words.length - 1 ? safeDuration : cursor + slice;
    cursor = endSec;
    return { index, word, startSec, endSec };
  });
}

/**
 * Aligns variable-length transcribed word timestamps from gemini-3.5-transcribe
 * onto the exact display word array monotonically, interpolating any skipped words.
 */
export function alignTranscribedTimestamps(
  displayWords: string[],
  rawSegments: RawTranscribedWord[],
  totalDurationSec?: number
): WordTiming[] {
  if (displayWords.length === 0) return [];
  const validSegments = rawSegments
    .filter(
      (s) =>
        typeof s?.word === 'string' &&
        Number.isFinite(s.startSec) &&
        Number.isFinite(s.endSec) &&
        s.startSec >= 0 &&
        s.endSec >= s.startSec
    )
    .sort((a, b) => a.startSec - b.startSec);

  const lastRawEnd =
    validSegments.length > 0 ? validSegments[validSegments.length - 1].endSec : 0;
  const effectiveDuration = Math.max(
    lastRawEnd,
    Number.isFinite(totalDurationSec ?? NaN) ? (totalDurationSec as number) : 0,
    displayWords.length * 0.35
  );

  if (validSegments.length === 0) {
    return buildWeightedWordTimings(displayWords, effectiveDuration);
  }

  // Direct 1-to-1 fast path when counts match cleanly
  if (validSegments.length === displayWords.length) {
    let prevEnd = 0;
    return displayWords.map((word, index) => {
      const seg = validSegments[index];
      const startSec = Math.max(prevEnd, seg.startSec);
      const endSec = Math.max(startSec + 0.04, seg.endSec);
      prevEnd = endSec;
      return { index, word, startSec, endSec };
    });
  }

  // Greedy monotonic lookahead alignment across normalized Arabic roots
  const matched: Array<{ startSec: number; endSec: number } | null> = new Array(
    displayWords.length
  ).fill(null);

  let segCursor = 0;
  for (let i = 0; i < displayWords.length && segCursor < validSegments.length; i++) {
    const targetNorm = normalizeWordForAlign(displayWords[i]);
    if (!targetNorm) continue;

    const searchLimit = Math.min(validSegments.length, segCursor + 5);
    let foundIdx = -1;
    for (let j = segCursor; j < searchLimit; j++) {
      const segNorm = normalizeWordForAlign(validSegments[j].word);
      if (
        segNorm === targetNorm ||
        (segNorm.length >= 2 &&
          targetNorm.length >= 2 &&
          (segNorm.includes(targetNorm) || targetNorm.includes(segNorm)))
      ) {
        foundIdx = j;
        break;
      }
    }

    if (foundIdx !== -1) {
      matched[i] = {
        startSec: validSegments[foundIdx].startSec,
        endSec: Math.max(validSegments[foundIdx].startSec + 0.04, validSegments[foundIdx].endSec),
      };
      segCursor = foundIdx + 1;
    }
  }

  const matchedCount = matched.filter(Boolean).length;
  if (matchedCount < Math.max(1, Math.floor(displayWords.length * 0.25))) {
    return buildWeightedWordTimings(displayWords, effectiveDuration);
  }

  // Interpolate unmatched spans proportionally using word weights
  const result: WordTiming[] = new Array(displayWords.length);
  let idx = 0;
  let lastEndSec = 0;

  while (idx < displayWords.length) {
    if (matched[idx]) {
      const m = matched[idx]!;
      const startSec = Math.max(lastEndSec, m.startSec);
      const endSec = Math.max(startSec + 0.04, m.endSec);
      result[idx] = { index: idx, word: displayWords[idx], startSec, endSec };
      lastEndSec = endSec;
      idx++;
      continue;
    }

    // Find end of unmatched run
    let runEnd = idx;
    while (runEnd < displayWords.length && !matched[runEnd]) {
      runEnd++;
    }
    const nextStartSec =
      runEnd < displayWords.length
        ? Math.max(lastEndSec + 0.04 * (runEnd - idx), matched[runEnd]!.startSec)
        : Math.max(lastEndSec + 0.35 * (runEnd - idx), effectiveDuration);

    const runWords = displayWords.slice(idx, runEnd);
    const runTimings = buildWeightedWordTimings(
      runWords,
      Math.max(0.05 * runWords.length, nextStartSec - lastEndSec)
    );
    for (let k = 0; k < runWords.length; k++) {
      const t = runTimings[k];
      result[idx + k] = {
        index: idx + k,
        word: displayWords[idx + k],
        startSec: lastEndSec + t.startSec,
        endSec: lastEndSec + t.endSec,
      };
    }
    lastEndSec = result[runEnd - 1].endSec;
    idx = runEnd;
  }

  return result;
}

/**
 * Returns the 0-based index of the currently spoken word given audio.currentTime,
 * or -1 before speech begins or when timings are empty.
 */
export function findActiveWordIndex(
  timings: WordTiming[],
  currentTimeSec: number
): number {
  if (timings.length === 0 || !Number.isFinite(currentTimeSec) || currentTimeSec < 0) {
    return -1;
  }
  if (currentTimeSec < timings[0].startSec) {
    return -1;
  }

  let active = 0;
  for (let i = 0; i < timings.length; i++) {
    if (currentTimeSec >= timings[i].startSec) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export type WordIlluminationState = 'unread' | 'active' | 'read';

/**
 * Computes each word's visual illumination state so unread words begin calmly dimmed,
 * passed words stay rich lantern-gold, and completed passages remain golden until replay.
 */
export function resolveWordIlluminationState(params: {
  wordIndex: number;
  isPlaying: boolean;
  activeWordIndex: number;
  maxReachedWordIndex: number;
  isCompleted: boolean;
}): WordIlluminationState {
  const {
    wordIndex,
    isPlaying,
    activeWordIndex,
    maxReachedWordIndex,
    isCompleted,
  } = params;

  if (isCompleted) return 'read';

  if (isPlaying && activeWordIndex >= 0) {
    if (wordIndex === activeWordIndex) return 'active';
    if (wordIndex < activeWordIndex || wordIndex <= maxReachedWordIndex) {
      return 'read';
    }
    return 'unread';
  }

  if (maxReachedWordIndex >= 0 && wordIndex <= maxReachedWordIndex) {
    return 'read';
  }

  return 'unread';
}

/**
 * Computes how many opening words (~35–40%) belong to the Oral Pause-and-Complete
 * opening cue before pausing cleanly for the user to finish from memory.
 */
export function computeOralSliceCutoffWordCount(
  totalWords: number,
  ratio = 0.38
): number {
  if (totalWords <= 2) return Math.max(1, totalWords);
  const clampedRatio = Math.max(0.25, Math.min(0.45, ratio));
  return Math.max(2, Math.min(totalWords - 2, Math.round(totalWords * clampedRatio)));
}

/**
 * Parses streamed Edge Neural TTS Metadata JSON blocks containing WordBoundary offsets
 * (100-nanosecond ticks -> divide by 10_000_000 for exact seconds).
 */
export function parseEdgeWordBoundaries(rawMetadataChunks: string[]): RawTranscribedWord[] {
  const joined = rawMetadataChunks.join('');
  if (!joined.trim()) return [];

  const results: RawTranscribedWord[] = [];
  // Metadata stream emits concatenated JSON objects: {"Metadata":[...]}
  const jsonObjects: string[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let objStart = -1;

  for (let i = 0; i < joined.length; i++) {
    const ch = joined[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && objStart !== -1) {
          jsonObjects.push(joined.slice(objStart, i + 1));
          objStart = -1;
        }
      }
    }
  }

  for (const chunk of jsonObjects) {
    try {
      const parsed = JSON.parse(chunk) as {
        Metadata?: Array<{
          Type?: string;
          Data?: {
            Offset?: number;
            Duration?: number;
            text?: { Text?: string };
          };
        }>;
      };
      for (const item of parsed.Metadata ?? []) {
        if (item?.Type !== 'WordBoundary') continue;
        const word = item.Data?.text?.Text;
        const offsetTicks = item.Data?.Offset;
        const durationTicks = item.Data?.Duration ?? 0;
        if (
          typeof word === 'string' &&
          word.trim() &&
          typeof offsetTicks === 'number' &&
          Number.isFinite(offsetTicks)
        ) {
          const startSec = Math.max(0, offsetTicks / 10_000_000);
          const endSec = Math.max(startSec + 0.04, (offsetTicks + Math.max(0, durationTicks)) / 10_000_000);
          results.push({ word: word.trim(), startSec, endSec });
        }
      }
    } catch {
      // Ignore partial or malformed metadata JSON frames
    }
  }

  return results;
}


/** Minimum share of words that must match a TTS word boundary directly (strict alignment). */
export const STRICT_MIN_MATCHED_RATIO = 0.9;
/** Longest run of consecutive words allowed to be interpolated (strict alignment). */
export const STRICT_MAX_UNMATCHED_RUN = 3;

export type StrictAlignment =
  | { ok: true; timings: WordTiming[]; matchedRatio: number }
  | { ok: false; reason: string };

/**
 * Word timings for pre-rendered audio: one timing per display word, strictly increasing,
 * or a refusal. Unlike `alignTranscribedTimestamps`, never falls back to estimated
 * timings: most words must match a boundary, only short runs are interpolated.
 */
export function alignWordTimingsStrict(
  displayWords: string[],
  rawSegments: RawTranscribedWord[],
  totalDurationSec: number
): StrictAlignment {
  if (displayWords.length === 0) return { ok: false, reason: 'no words' };
  const segments = rawSegments
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec >= s.startSec)
    .sort((a, b) => a.startSec - b.startSec);
  if (segments.length === 0) return { ok: false, reason: 'the TTS returned no word boundaries' };

  const matched: ({ startSec: number; endSec: number } | null)[] = displayWords.map(() => null);
  let cursor = 0;
  displayWords.forEach((word, i) => {
    const target = normalizeWordForAlign(word);
    if (!target) return;
    for (let j = cursor; j < Math.min(segments.length, cursor + 5); j++) {
      const seg = normalizeWordForAlign(segments[j].word);
      if (seg === target || (seg.length >= 2 && target.length >= 2 && (seg.includes(target) || target.includes(seg)))) {
        matched[i] = { startSec: segments[j].startSec, endSec: segments[j].endSec };
        cursor = j + 1;
        return;
      }
    }
  });

  const countable = displayWords.filter((w) => normalizeWordForAlign(w)).length || 1;
  const matchedRatio = matched.filter(Boolean).length / countable;
  if (matchedRatio < STRICT_MIN_MATCHED_RATIO) {
    return { ok: false, reason: `only ${Math.round(matchedRatio * 100)}% of the words matched a TTS word boundary` };
  }
  let run = 0;
  for (let i = 0; i < matched.length; i++) {
    run = matched[i] ? 0 : run + 1;
    if (run > STRICT_MAX_UNMATCHED_RUN) {
      return { ok: false, reason: `${run} consecutive words without a boundary near word ${i + 1} («${displayWords[i]}»)` };
    }
  }

  // Interpolate the short unmatched runs between their matched neighbours.
  const timings: WordTiming[] = [];
  let i = 0;
  while (i < displayWords.length) {
    const m = matched[i];
    if (m) {
      timings.push({ index: i, word: displayWords[i], startSec: m.startSec, endSec: m.endSec });
      i++;
      continue;
    }
    let end = i;
    while (end < displayWords.length && !matched[end]) end++;
    const from = timings.length ? timings[timings.length - 1].endSec : 0;
    const to = end < displayWords.length ? matched[end]!.startSec : Math.max(from + 0.3 * (end - i), totalDurationSec);
    const step = Math.max(0.02, (to - from) / (end - i));
    for (let k = i; k < end; k++) {
      const startSec = from + step * (k - i);
      timings.push({ index: k, word: displayWords[k], startSec, endSec: startSec + step });
    }
    i = end;
  }

  // Strictly increasing, never overlapping.
  for (let k = 0; k < timings.length; k++) {
    const prev = timings[k - 1];
    if (prev && timings[k].startSec < prev.endSec) timings[k].startSec = prev.endSec;
    if (prev && timings[k].startSec <= prev.startSec) timings[k].startSec = prev.startSec + 0.01;
    if (timings[k].endSec <= timings[k].startSec) timings[k].endSec = timings[k].startSec + 0.02;
    timings[k].startSec = Math.round(timings[k].startSec * 1000) / 1000;
    timings[k].endSec = Math.round(timings[k].endSec * 1000) / 1000;
  }
  return { ok: true, timings, matchedRatio };
}

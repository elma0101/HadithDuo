/**
 * Deterministic recitation scoring.
 *
 * The speech-to-text model only produces a blind, verbatim transcript. Everything
 * below (alignment, scoring, grading, weak points) is pure TypeScript so it can be
 * tested and reasoned about. v1 checks WORDS and their order only: tashkeel and
 * tajwid are ignored because transcription cannot detect them reliably.
 */
import {
  markOptionalHonorifics,
  normalizeArabicForTyping,
  normalizeArabicText,
  normalizedWordSimilarity,
  splitDisplayWords,
} from './arabicText.ts';

// ---------------------------------------------------------------------------
// Public types & constants
// ---------------------------------------------------------------------------

export type RecitationGrade = 'excellent' | 'very_good' | 'good' | 'mediocre' | 'bad';
export type RecitationResultStatus = 'graded' | 'no_speech' | 'wrong_passage';
export type RecitationMode = 'full' | 'after_anchor';
export type RecitationWordStatus =
  | 'correct'
  | 'minor'
  | 'self_corrected'
  | 'substituted'
  | 'missing'
  | 'order'
  | 'optional_skipped';
export type WeakPointKind = Exclude<RecitationWordStatus, 'correct' | 'optional_skipped'> | 'inserted';

export const RECITATION_GRADE_THRESHOLDS = {
  excellent: 95,
  very_good: 85,
  good: 70,
  mediocre: 50,
} as const;

export const RECITATION_GRADE_LABELS_AR: Record<RecitationGrade, string> = {
  excellent: 'ممتاز',
  very_good: 'جيد جدًا',
  good: 'جيد',
  mediocre: 'متوسط',
  bad: 'ضعيف',
};

export const RECITATION_SCOPE_NOTE_AR = 'يقيّم التطبيق الكلمات وترتيبها، لا الحركات والتجويد بعد';
export const NO_SPEECH_MESSAGE_AR = 'لم نسمع تلاوة، حاول مرة أخرى';
export const WRONG_PASSAGE_MESSAGE_AR = 'يبدو أنك تلوت مقطعًا آخر';

/** Normalized similarity at or above which a word counts as `minor` (e.g. one hamza off). */
export const MINOR_SIMILARITY_THRESHOLD = 0.8;
export const RECITATION_STATUS_WEIGHTS: Record<
  Exclude<RecitationWordStatus, 'optional_skipped'>,
  number
> = {
  correct: 1,
  minor: 0.75,
  self_corrected: 0.85,
  order: 0.5,
  substituted: 0,
  missing: 0,
};
export const INSERTED_WORD_PENALTY = 0.25;
/** `wrong_passage` requires a score below this AND very low word overlap. */
export const WRONG_PASSAGE_MAX_SCORE = 20;
export const WRONG_PASSAGE_MAX_OVERLAP = 0.4;
export const MAX_WEAK_POINTS = 3;

export interface RecitationWordResult {
  /** Index of the word in the whitespace-split reference passage. */
  index: number;
  reference: string;
  status: RecitationWordStatus;
  /** What was heard instead (substituted / minor / order / self_corrected). */
  heard?: string;
  /** Optional words (honorifics, shown anchor words) never count for or against the score. */
  optional: boolean;
}

export interface RecitationInsertedWord {
  /** Reference index the extra word was spoken after (-1 = before the first word). */
  afterIndex: number;
  heard: string;
  /** Optional inserts (spoken honorifics, repeated anchor) are not penalized. */
  optional: boolean;
}

export interface RecitationAlignment {
  words: RecitationWordResult[];
  inserted: RecitationInsertedWord[];
  /** Number of meaningful spoken tokens (fillers, honorifics and anchor repeats excluded). */
  contentTokenCount: number;
  /** Share of content tokens that also occur in the reference passage (0..1). */
  transcriptOverlap: number;
}

export interface RecitationWeakPoint {
  startIndex: number;
  endIndex: number;
  referenceText: string;
  heardText: string;
  kinds: WeakPointKind[];
  severity: number;
}

export interface RecitationAssessment {
  status: RecitationResultStatus;
  grade: RecitationGrade | null;
  score: number;
  transcript: string;
  words: RecitationWordResult[];
  inserted: RecitationInsertedWord[];
  weakPoints: RecitationWeakPoint[];
  /** Words recited from the text before / after the passage: right, and not scored. Absent from an older server. */
  wordsBefore?: number;
  wordsAfter?: number;
  /** The server's signature of this result, for the circle. */
  receipt?: string;
}

export interface AlignRecitationOptions {
  /** Leading reference words already shown on screen (tier 2 anchor / chain link opening). */
  anchorWordCount?: number;
}

// ---------------------------------------------------------------------------
// Tokenization
// ---------------------------------------------------------------------------

interface ReferenceToken {
  index: number;
  display: string;
  normalized: string;
  optional: boolean;
}

interface TranscriptToken {
  display: string;
  normalized: string;
  optional: boolean;
}

/** Hesitation sounds that a verbatim transcript may contain; they are ignored. */
const FILLER_TOKENS = new Set([
  'اه',
  'اهه',
  'ااه',
  'امم',
  'اممم',
  'مم',
  'ممم',
  'اا',
  'ااا',
  'uh',
  'um',
  'hmm',
]);

function buildReferenceTokens(referenceWords: string[], anchorWordCount: number): ReferenceToken[] {
  const normalized = referenceWords.map((w) => normalizeArabicForTyping(w));
  const honorificMask = markOptionalHonorifics(normalized);
  return referenceWords.map((display, index) => ({
    index,
    display,
    normalized: normalized[index],
    optional: honorificMask[index] || index < anchorWordCount || normalized[index] === '',
  }));
}

/** Removes annotations such as «[غير واضح]» that a model may add despite instructions. */
function stripTranscriptAnnotations(transcript: string): string {
  return transcript.replace(/\[[^\]]*\]/g, ' ');
}

function buildTranscriptTokens(transcriptWords: string[]): TranscriptToken[] {
  const tokens: { display: string; normalized: string }[] = [];
  for (const chunk of transcriptWords) {
    const parts = normalizeArabicText(stripTranscriptAnnotations(chunk))
      .split(' ')
      .filter(Boolean);
    for (const part of parts) {
      if (FILLER_TOKENS.has(part.toLowerCase())) continue;
      tokens.push({ display: parts.length === 1 ? chunk : part, normalized: part });
    }
  }
  const honorificMask = markOptionalHonorifics(tokens.map((t) => t.normalized));
  return tokens.map((t, i) => ({ ...t, optional: honorificMask[i] }));
}

// ---------------------------------------------------------------------------
// Alignment (Needleman–Wunsch with adjacent transposition)
// ---------------------------------------------------------------------------

type AlignOp =
  | { kind: 'match'; r: ReferenceToken; t: TranscriptToken }
  | { kind: 'del'; r: ReferenceToken }
  | { kind: 'ins'; t: TranscriptToken }
  | { kind: 'swap'; r1: ReferenceToken; r2: ReferenceToken; t1: TranscriptToken; t2: TranscriptToken };

const EPS = 1e-9;
const OPTIONAL_GAP_COST = 0.1;
const GAP_COST = 1;
/**
 * Extra cost for OPENING a run of skipped (or extra) words (affine gaps, Gotoh). It makes
 * the aligner keep matches contiguous instead of splitting a gap to reuse a spoken word
 * further on — e.g. a recitation stopped after «رضي الله» must not have that «الله»
 * credited to a later «رسول الله». Must exceed GAP_COST − OPTIONAL_GAP_COST (0.9).
 */
const GAP_OPEN_COST = 1;
const SWAP_BASE_COST = 0.6;

function substitutionCost(r: ReferenceToken, t: TranscriptToken): number {
  const sim = normalizedWordSimilarity(r.normalized, t.normalized);
  if (sim >= 1 - EPS) return 0;
  // Optional tokens (honorifics, shown anchor words) are cheap to skip. A partial match
  // between an optional and a non-optional token must never beat skipping both, or a
  // spoken «صلى الله عليه وسلم» could be "recycled" as near-matches for later words.
  if (r.optional !== t.optional) return deletionCost(r) + insertionCost(t) + 0.01;
  // Dissimilar words cost 1.5 (< deletion + insertion = 2) so a replaced word is
  // reported as a substitution rather than a missing + extra pair.
  return 0.2 + 1.3 * (1 - sim);
}

function deletionCost(r: ReferenceToken): number {
  return r.optional ? OPTIONAL_GAP_COST : GAP_COST;
}

function insertionCost(t: TranscriptToken): number {
  return t.optional ? OPTIONAL_GAP_COST : GAP_COST;
}

function swapCost(
  rPrev: ReferenceToken,
  rCurr: ReferenceToken,
  tPrev: TranscriptToken,
  tCurr: TranscriptToken
): number | null {
  if (rPrev.normalized === rCurr.normalized) return null;
  const simA = normalizedWordSimilarity(rPrev.normalized, tCurr.normalized);
  const simB = normalizedWordSimilarity(rCurr.normalized, tPrev.normalized);
  if (simA < MINOR_SIMILARITY_THRESHOLD || simB < MINOR_SIMILARITY_THRESHOLD) return null;
  return SWAP_BASE_COST + 0.5 * (1 - simA) + 0.5 * (1 - simB);
}

/**
 * Global alignment with affine gaps (Gotoh): three DP layers for alignments that end in a
 * match/substitution/swap (M), a skipped reference word (D) or an extra spoken word (I).
 * On exact ties a skip is preferred, so a spoken word pairs with the EARLIEST equal
 * reference word (a learner who stops early on a repeated word).
 */
function alignTokens(ref: ReferenceToken[], hyp: TranscriptToken[]): AlignOp[] {
  const n = ref.length;
  const m = hyp.length;
  const INF = Number.POSITIVE_INFINITY;
  type Layer = 0 | 1 | 2; // 0 = M, 1 = D, 2 = I
  const grid = () => Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(INF));
  const cost: [number[][], number[][], number[][]] = [grid(), grid(), grid()];
  // Back-pointers: the layer we came from (and, for M, whether the step was a swap).
  const from: [number[][], number[][], number[][]] = [grid(), grid(), grid()];
  const swapStep: boolean[][] = Array.from({ length: n + 1 }, () => new Array<boolean>(m + 1).fill(false));

  /** Best layer at a cell, ties broken D → M → I. */
  const bestOf = (i: number, j: number, extra: [number, number, number] = [0, 0, 0]) => {
    let layer: Layer = 1;
    let value = cost[1][i][j] + extra[1];
    if (cost[0][i][j] + extra[0] < value - EPS) {
      layer = 0;
      value = cost[0][i][j] + extra[0];
    }
    if (cost[2][i][j] + extra[2] < value - EPS) {
      layer = 2;
      value = cost[2][i][j] + extra[2];
    }
    return { layer, value };
  };

  cost[0][0][0] = 0;
  for (let i = 1; i <= n; i++) {
    cost[1][i][0] = (i === 1 ? GAP_OPEN_COST : cost[1][i - 1][0]) + deletionCost(ref[i - 1]);
    from[1][i][0] = i === 1 ? 0 : 1;
  }
  for (let j = 1; j <= m; j++) {
    cost[2][0][j] = (j === 1 ? GAP_OPEN_COST : cost[2][0][j - 1]) + insertionCost(hyp[j - 1]);
    from[2][0][j] = j === 1 ? 0 : 2;
  }

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      // D: skip reference word i (opening a run costs GAP_OPEN_COST).
      const d = bestOf(i - 1, j, [GAP_OPEN_COST, 0, GAP_OPEN_COST]);
      cost[1][i][j] = d.value + deletionCost(ref[i - 1]);
      from[1][i][j] = d.layer;

      // I: extra spoken word j.
      const ins = bestOf(i, j - 1, [GAP_OPEN_COST, GAP_OPEN_COST, 0]);
      cost[2][i][j] = ins.value + insertionCost(hyp[j - 1]);
      from[2][i][j] = ins.layer;

      // M: match / substitution, or an adjacent transposition.
      const diag = bestOf(i - 1, j - 1);
      let best = diag.value + substitutionCost(ref[i - 1], hyp[j - 1]);
      let bestFrom: Layer = diag.layer;
      let isSwap = false;
      if (i >= 2 && j >= 2) {
        const sc = swapCost(ref[i - 2], ref[i - 1], hyp[j - 2], hyp[j - 1]);
        if (sc !== null) {
          const before = bestOf(i - 2, j - 2);
          if (before.value + sc < best - EPS) {
            best = before.value + sc;
            bestFrom = before.layer;
            isSwap = true;
          }
        }
      }
      cost[0][i][j] = best;
      from[0][i][j] = bestFrom;
      swapStep[i][j] = isSwap;
    }
  }

  const ops: AlignOp[] = [];
  let i = n;
  let j = m;
  let layer: Layer = bestOf(n, m).layer;
  while (i > 0 || j > 0) {
    if (i === 0) layer = 2;
    else if (j === 0) layer = 1;
    const prev = from[layer][i][j] as Layer;
    if (layer === 0) {
      if (swapStep[i][j]) {
        ops.push({ kind: 'swap', r1: ref[i - 2], r2: ref[i - 1], t1: hyp[j - 2], t2: hyp[j - 1] });
        i -= 2;
        j -= 2;
      } else {
        ops.push({ kind: 'match', r: ref[i - 1], t: hyp[j - 1] });
        i -= 1;
        j -= 1;
      }
    } else if (layer === 1) {
      ops.push({ kind: 'del', r: ref[i - 1] });
      i -= 1;
    } else {
      ops.push({ kind: 'ins', t: hyp[j - 1] });
      j -= 1;
    }
    layer = prev;
  }
  return ops.reverse();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Word-level alignment of a recitation transcript against the reference passage.
 * `referenceWords` / `transcriptWords` are whitespace-split display tokens.
 */
export function alignRecitation(
  referenceWords: string[],
  transcriptWords: string[],
  options: AlignRecitationOptions = {}
): RecitationAlignment {
  const anchorWordCount = Math.max(0, Math.min(referenceWords.length, options.anchorWordCount ?? 0));
  const allRef = buildReferenceTokens(referenceWords, anchorWordCount);
  const ref = allRef.filter((r) => r.normalized !== '');
  const hyp = buildTranscriptTokens(transcriptWords);
  const ops = alignTokens(ref, hyp);

  const results = new Map<number, RecitationWordResult>();
  for (const r of allRef) {
    if (r.normalized === '') {
      results.set(r.index, { index: r.index, reference: r.display, status: 'correct', optional: true });
    }
  }

  const inserted: (RecitationInsertedWord & { opIndex: number })[] = [];
  let lastRefIndex = -1;
  let contentTokenCount = 0;

  ops.forEach((op, opIndex) => {
    if (op.kind === 'match') {
      const sim = normalizedWordSimilarity(op.r.normalized, op.t.normalized);
      const status: RecitationWordStatus =
        sim >= 1 - EPS ? 'correct' : sim >= MINOR_SIMILARITY_THRESHOLD ? 'minor' : 'substituted';
      results.set(op.r.index, {
        index: op.r.index,
        reference: op.r.display,
        status,
        ...(status !== 'correct' ? { heard: op.t.display } : {}),
        optional: op.r.optional,
      });
      if (!op.r.optional && !op.t.optional) contentTokenCount += 1;
      lastRefIndex = op.r.index;
    } else if (op.kind === 'del') {
      results.set(op.r.index, {
        index: op.r.index,
        reference: op.r.display,
        status: op.r.optional ? 'optional_skipped' : 'missing',
        optional: op.r.optional,
      });
      lastRefIndex = op.r.index;
    } else if (op.kind === 'swap') {
      results.set(op.r1.index, {
        index: op.r1.index,
        reference: op.r1.display,
        status: 'order',
        heard: op.t1.display,
        optional: op.r1.optional,
      });
      results.set(op.r2.index, {
        index: op.r2.index,
        reference: op.r2.display,
        status: 'order',
        heard: op.t2.display,
        optional: op.r2.optional,
      });
      contentTokenCount += 2;
      lastRefIndex = op.r2.index;
    } else {
      const inAnchorRegion = anchorWordCount > 0 && lastRefIndex < anchorWordCount - 1;
      const optional = op.t.optional || inAnchorRegion;
      if (!optional) contentTokenCount += 1;
      inserted.push({ afterIndex: lastRefIndex, heard: op.t.display, optional, opIndex });
    }
  });

  // Self-correction: a wrong (non-repeated) extra word immediately followed by the right word.
  const consumedInsertOps = new Set<number>();
  ops.forEach((op, opIndex) => {
    if (op.kind !== 'match' || opIndex === 0) return;
    const prev = ops[opIndex - 1];
    if (prev.kind !== 'ins' || prev.t.optional) return;
    const result = results.get(op.r.index);
    if (!result || result.status !== 'correct' || result.optional) return;
    const previousRef = ref[ref.indexOf(op.r) - 1];
    const isRepetition =
      prev.t.normalized === op.r.normalized ||
      (previousRef !== undefined && prev.t.normalized === previousRef.normalized);
    if (isRepetition) return;
    const insertEntry = inserted.find((e) => e.opIndex === opIndex - 1);
    if (!insertEntry || insertEntry.optional) return;
    results.set(op.r.index, { ...result, status: 'self_corrected', heard: prev.t.display });
    consumedInsertOps.add(opIndex - 1);
  });

  const words = referenceWords.map(
    (display, index) =>
      results.get(index) ?? { index, reference: display, status: 'missing' as const, optional: false }
  );

  // Overlap: share of meaningful spoken words that exist somewhere in the reference passage.
  const contentHyp = hyp.filter((t) => !t.optional);
  const refNormalized = ref.map((r) => r.normalized);
  const overlapping = contentHyp.filter((t) =>
    refNormalized.some((rn) => normalizedWordSimilarity(rn, t.normalized) >= MINOR_SIMILARITY_THRESHOLD)
  ).length;

  return {
    words,
    inserted: inserted
      .filter((e) => !consumedInsertOps.has(e.opIndex))
      .map(({ afterIndex, heard, optional }) => ({ afterIndex, heard, optional })),
    contentTokenCount,
    transcriptOverlap: contentHyp.length === 0 ? 0 : overlapping / contentHyp.length,
  };
}

/** Score 0–100 from an alignment (optional words excluded, extra words penalized). */
export function scoreRecitation(alignment: Pick<RecitationAlignment, 'words' | 'inserted'>): number {
  const scored = alignment.words.filter((w) => !w.optional);
  if (scored.length === 0) return 0;
  const earned = scored.reduce(
    (sum, w) => sum + (w.status === 'optional_skipped' ? 0 : RECITATION_STATUS_WEIGHTS[w.status]),
    0
  );
  const penalty = alignment.inserted.filter((w) => !w.optional).length * INSERTED_WORD_PENALTY;
  const raw = ((earned - penalty) / scored.length) * 100;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function gradeFromScore(score: number): RecitationGrade {
  if (score >= RECITATION_GRADE_THRESHOLDS.excellent) return 'excellent';
  if (score >= RECITATION_GRADE_THRESHOLDS.very_good) return 'very_good';
  if (score >= RECITATION_GRADE_THRESHOLDS.good) return 'good';
  if (score >= RECITATION_GRADE_THRESHOLDS.mediocre) return 'mediocre';
  return 'bad';
}

const STATUS_SEVERITY: Record<RecitationWordStatus, number> = {
  correct: 0,
  optional_skipped: 0,
  self_corrected: 0.15,
  minor: 0.25,
  order: 0.5,
  substituted: 1,
  missing: 1,
};

/**
 * Groups non-correct words into segments (a single correct word between two problems
 * is absorbed) and returns the most severe ones first.
 */
export function extractWeakPoints(
  alignment: Pick<RecitationAlignment, 'words' | 'inserted'>,
  limit = MAX_WEAK_POINTS
): RecitationWeakPoint[] {
  const scoped = alignment.words.filter((w) => !w.optional);
  if (scoped.length === 0) return [];
  const scopePosition = new Map(scoped.map((w, pos) => [w.index, pos]));

  // Problems per scope position: word statuses plus extra (inserted) words.
  const problemSeverity = new Map<number, number>();
  const problemKinds = new Map<number, Set<WeakPointKind>>();
  const insertedHeardByIndex = new Map<number, string[]>();
  const addProblem = (pos: number, kind: WeakPointKind, severity: number) => {
    problemSeverity.set(pos, (problemSeverity.get(pos) ?? 0) + severity);
    const kinds = problemKinds.get(pos) ?? new Set<WeakPointKind>();
    kinds.add(kind);
    problemKinds.set(pos, kinds);
  };

  scoped.forEach((w, pos) => {
    if (w.status !== 'correct' && w.status !== 'optional_skipped') {
      addProblem(pos, w.status, STATUS_SEVERITY[w.status]);
    }
  });

  for (const extra of alignment.inserted) {
    if (extra.optional) continue;
    // Attach the extra word to the closest scored word at or before it.
    let anchorPos = 0;
    for (const w of scoped) {
      if (w.index <= extra.afterIndex) anchorPos = scopePosition.get(w.index) ?? anchorPos;
    }
    addProblem(anchorPos, 'inserted', INSERTED_WORD_PENALTY);
    const wordIndex = scoped[anchorPos].index;
    insertedHeardByIndex.set(wordIndex, [...(insertedHeardByIndex.get(wordIndex) ?? []), extra.heard]);
  }

  const problemPositions = [...problemSeverity.keys()].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const pos of problemPositions) {
    const current = groups[groups.length - 1];
    if (current && pos - current[current.length - 1] <= 2) {
      current.push(pos);
    } else {
      groups.push([pos]);
    }
  }

  const segments: RecitationWeakPoint[] = groups.map((group) => {
    const startIndex = scoped[group[0]].index;
    const endIndex = scoped[group[group.length - 1]].index;
    const span = alignment.words.filter((w) => w.index >= startIndex && w.index <= endIndex);
    const heardParts: string[] = [];
    for (const w of span) {
      if (w.status === 'correct' || (w.optional && w.status !== 'optional_skipped')) {
        heardParts.push(w.reference);
      } else if (w.heard) {
        heardParts.push(w.heard);
      }
      heardParts.push(...(insertedHeardByIndex.get(w.index) ?? []));
    }
    const kinds = new Set<WeakPointKind>();
    let severity = 0;
    for (const pos of group) {
      severity += problemSeverity.get(pos) ?? 0;
      problemKinds.get(pos)?.forEach((k) => kinds.add(k));
    }
    return {
      startIndex,
      endIndex,
      referenceText: span.map((w) => w.reference).join(' '),
      heardText: heardParts.join(' '),
      kinds: [...kinds],
      severity: Math.round(severity * 100) / 100,
    };
  });

  return segments
    .sort((a, b) => b.severity - a.severity || a.startIndex - b.startIndex)
    .slice(0, Math.max(0, limit));
}

/** Indices of clearly wrong words, persisted per flashcard for later targeted review. */
export function getWeakWordIndices(words: RecitationWordResult[]): number[] {
  return words
    .filter((w) => !w.optional && (w.status === 'missing' || w.status === 'substituted' || w.status === 'order'))
    .map((w) => w.index);
}

/** Full pipeline: align → special results → score → grade → weak points. */
export function assessRecitation(params: {
  referenceText: string;
  transcript: string;
  anchorWordCount?: number;
}): RecitationAssessment {
  const transcript = params.transcript.trim();
  const referenceWords = splitDisplayWords(params.referenceText);
  const alignment = alignRecitation(referenceWords, splitDisplayWords(transcript), {
    anchorWordCount: params.anchorWordCount,
  });
  const scoredCount = alignment.words.filter((w) => !w.optional).length;
  const score = scoreRecitation(alignment);

  const isNearEmpty =
    alignment.contentTokenCount === 0 || (alignment.contentTokenCount <= 1 && scoredCount >= 4);
  if (isNearEmpty) {
    return {
      status: 'no_speech',
      grade: null,
      score: 0,
      transcript,
      words: alignment.words,
      inserted: alignment.inserted,
      weakPoints: [],
    };
  }

  if (score < WRONG_PASSAGE_MAX_SCORE && alignment.transcriptOverlap < WRONG_PASSAGE_MAX_OVERLAP) {
    return {
      status: 'wrong_passage',
      grade: null,
      score,
      transcript,
      words: alignment.words,
      inserted: alignment.inserted,
      weakPoints: [],
    };
  }

  return {
    status: 'graded',
    grade: gradeFromScore(score),
    score,
    transcript,
    words: alignment.words,
    inserted: alignment.inserted,
    weakPoints: extractWeakPoints(alignment),
  };
}

// ---------------------------------------------------------------------------
// Integration with the learning engines (honest mastery: never rate above the grade)
// ---------------------------------------------------------------------------

export type RatingFromGrade = 'again' | 'hard' | 'good' | 'easy';
export type ChainRatingFromGrade = 'forgot' | 'hard' | 'fluent';

const FLASHCARD_RATING_ORDER: RatingFromGrade[] = ['again', 'hard', 'good', 'easy'];
const CHAIN_RATING_ORDER: ChainRatingFromGrade[] = ['forgot', 'hard', 'fluent'];
const GRADE_ORDER: RecitationGrade[] = ['bad', 'mediocre', 'good', 'very_good', 'excellent'];

export function recitationGradeToFlashcardRating(grade: RecitationGrade): RatingFromGrade {
  switch (grade) {
    case 'excellent':
      return 'easy';
    case 'very_good':
      return 'good';
    case 'good':
      return 'hard';
    default:
      return 'again';
  }
}

export function recitationGradeToChainRating(grade: RecitationGrade): ChainRatingFromGrade {
  switch (grade) {
    case 'excellent':
    case 'very_good':
      return 'fluent';
    case 'good':
      return 'hard';
    default:
      return 'forgot';
  }
}

/** True when `rating` is at or below the cap (no cap → everything allowed). */
export function isFlashcardRatingAllowed(rating: RatingFromGrade, cap: RatingFromGrade | null): boolean {
  if (!cap) return true;
  return FLASHCARD_RATING_ORDER.indexOf(rating) <= FLASHCARD_RATING_ORDER.indexOf(cap);
}

export function isChainRatingAllowed(rating: ChainRatingFromGrade, cap: ChainRatingFromGrade | null): boolean {
  if (!cap) return true;
  return CHAIN_RATING_ORDER.indexOf(rating) <= CHAIN_RATING_ORDER.indexOf(cap);
}

/** The stricter (lower) of two grades; used when the learner re-records. */
export function lowerRecitationGrade(a: RecitationGrade | null, b: RecitationGrade | null): RecitationGrade | null {
  if (!a) return b;
  if (!b) return a;
  return GRADE_ORDER.indexOf(a) <= GRADE_ORDER.indexOf(b) ? a : b;
}

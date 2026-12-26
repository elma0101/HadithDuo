/**
 * Which character appears, which animation it plays and which line it says (characters
 * prompt §3). Every decision lives here; components only describe the situation.
 *
 * Rules kept by this function:
 * - the teacher appears only on cards whose `describesPerson` is explicitly `false`;
 * - lines come only from `characters/lines.ts`, chosen deterministically per card and
 *   step, and the same line is never shown twice in a row;
 * - no-speech, wrong-passage, offline and recorder errors show no line: the app already
 *   shows its own message.
 */
import type { CharacterId, CharacterState } from '../characters/pixelRig';
import { STATES } from '../characters/pixelRig';
import { CHARACTER_LINES, type CharacterLineKind } from '../characters/lines';
import type { FlashcardCardStep } from './flashcardEngine';
import type { RecitationGrade } from './recitationScoring';

export type RecorderStatus = 'idle' | 'starting' | 'recording' | 'analysing';

/** What is happening in the daily session, as the session player sees it. */
export interface SessionSituation {
  cardId: string;
  /** Position of the card in the session queue: a card seen twice is two visits. */
  visit: number;
  step: FlashcardCardStep;
  /** The card's `describesPerson` field (missing = undefined, treated as true). */
  describesPerson: boolean | undefined;
  /** Hadith audio is playing. */
  audioPlaying: boolean;
  /** The card's text is shown for checking (after a reveal or a graded recitation). */
  revealed: boolean;
  /** The checked exercise answer, or null while no answer is checked. */
  feedback: 'correct' | 'wrong' | null;
  /** Word order partly right: the nudge is showing. */
  partialNudge: boolean;
  recorder: RecorderStatus;
  /** The recorder shows its own message (no speech, wrong passage, offline, error). */
  recorderNotice: boolean;
  /** Grade of the latest graded recitation shown with the text, or null. */
  grade: RecitationGrade | null;
  /** Recitation attempt number on this card step (a retry is a new event). */
  attempt: number;
}

export interface CharacterCue {
  who: CharacterId;
  /** The state to show now. A one-shot plays once, then `rest` applies. */
  state: CharacterState;
  /** The state after a one-shot ends (equal to `state` for a loop). */
  rest: CharacterState;
  /** Bubble text, or null for no bubble. */
  line: string | null;
  /** Identifies the event: a new key restarts a one-shot and picks a new line. */
  key: string;
}

/** What the caller keeps between calls, so a line never repeats twice in a row. */
export interface CueMemory {
  key: string | null;
  line: string | null;
  /** Last line shown before the current event. */
  previousLine: string | null;
}

export const INITIAL_CUE_MEMORY: CueMemory = { key: null, line: null, previousLine: null };

const RECITATION_STEPS: ReadonlySet<FlashcardCardStep> = new Set(['ex5_mnemonic', 'tier2_anchor', 'tier3_blind']);

export function isRecitationStep(step: FlashcardCardStep): boolean {
  return RECITATION_STEPS.has(step);
}

/** Safe by default: only an explicit `false` lets the teacher appear. */
export function teacherAllowed(describesPerson: boolean | undefined): boolean {
  return describesPerson === false;
}

/** A Chain Boss link describes a person if any card it covers does (or is unmarked). */
export function linkDescribesPerson(
  cardIds: readonly string[],
  describesPersonById: (cardId: string) => boolean | undefined
): boolean {
  return cardIds.length === 0 || cardIds.some((id) => !teacherAllowed(describesPersonById(id)));
}

interface Reaction {
  who: CharacterId;
  state: CharacterState;
  rest: CharacterState;
  kind: CharacterLineKind | null;
  /** Names the situation row; part of the event key. */
  row: string;
}

function react(who: CharacterId, state: CharacterState, kind: CharacterLineKind | null, row: string, rest?: CharacterState): Reaction {
  return { who, state, rest: rest ?? (STATES[state].loop ? state : 'idle'), kind, row };
}

function reactionFor(s: SessionSituation): Reaction {
  if (!isRecitationStep(s.step)) {
    if (s.step === 'listen' && !s.revealed) {
      return s.audioPlaying ? react('student', 'listen', 'listen', 'listen') : react('student', 'idle', null, 'listen-idle');
    }
    if (s.feedback === 'correct') return react('student', 'happy', 'correct', 'correct', 'idle');
    if (s.feedback === 'wrong') return react('student', 'encourage', 'wrong', 'wrong', 'idle');
    if (s.partialNudge) return react('student', 'encourage', 'partial', 'partial', 'think');
    return react('student', 'think', null, 'think');
  }

  return recitationReaction(teacherAllowed(s.describesPerson) ? 'teacher' : 'student', s);
}

/** Recitation rows of the §3 table, shared by the session and the Chain Boss. */
function recitationReaction(
  reciter: CharacterId,
  s: Pick<SessionSituation, 'revealed' | 'grade' | 'recorder' | 'recorderNotice'>
): Reaction {
  if (s.revealed) {
    if (s.grade === 'excellent') return react(reciter, 'happy', 'excellent', 'excellent', 'idle');
    if (s.grade === 'very_good' || s.grade === 'good') return react(reciter, 'happy', 'good', 'good', 'idle');
    if (s.grade === 'mediocre' || s.grade === 'bad') return react(reciter, 'encourage', 'retry', 'retry', 'idle');
    return react(reciter, 'idle', 'compare', 'compare');
  }
  if (s.recorder === 'recording') return react(reciter, 'hear', 'hear', 'hear');
  if (s.recorder === 'analysing') return react(reciter, 'think', 'analysing', 'analysing');
  if (s.recorderNotice) return react(reciter, 'idle', null, 'notice');
  return react(reciter, 'cover', 'cover', 'cover');
}

/** Small stable string hash (FNV-1a), for the deterministic line choice. */
function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Picks a line by card id and step. If it equals the line shown just before, the next
 * one is taken; a kind with a single line then shows no bubble instead of repeating.
 */
export function chooseLine(kind: CharacterLineKind | null, seed: string, previousLine: string | null): string | null {
  if (!kind) return null;
  const lines = CHARACTER_LINES[kind];
  const start = hashString(seed) % lines.length;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[(start + k) % lines.length];
    if (line !== previousLine) return line;
  }
  return null;
}

function withLine(
  r: Reaction,
  key: string,
  seed: string,
  memory: CueMemory
): CharacterCue & { memory: CueMemory } {
  if (memory.key === key) {
    return { who: r.who, state: r.state, rest: r.rest, line: memory.line, key, memory };
  }
  const previousLine = memory.line ?? memory.previousLine;
  const line = chooseLine(r.kind, seed, previousLine);
  return { who: r.who, state: r.state, rest: r.rest, line, key, memory: { key, line, previousLine } };
}

/**
 * The cue for a situation. Pass the memory returned by the previous call: the same event
 * (same key) keeps its line, a new event picks one that differs from the last line shown.
 */
export function characterCue(
  situation: SessionSituation,
  memory: CueMemory = INITIAL_CUE_MEMORY
): CharacterCue & { memory: CueMemory } {
  const r = reactionFor(situation);
  const key = [situation.visit, situation.cardId, situation.step, situation.attempt, r.row].join('|');
  return withLine(r, key, `${situation.cardId}|${situation.step}`, memory);
}

// ---------------------------------------------------------------------------
// Chain Boss, session summary, path and onboarding (characters prompt §6)
// ---------------------------------------------------------------------------

/** One Chain Boss link being recited. */
export interface ChainBossSituation {
  /** Hadith and link order: part of the event key. */
  hadithId: string;
  linkOrder: number;
  /** A link describes a person if any card it covers does (`linkDescribesPerson`). */
  describesPerson: boolean;
  revealed: boolean;
  recorder: RecorderStatus;
  recorderNotice: boolean;
  grade: RecitationGrade | null;
  attempt: number;
}

/** The teacher during Chain Boss recitation, with the same recorder states and grades as §3. */
export function chainBossCue(
  situation: ChainBossSituation,
  memory: CueMemory = INITIAL_CUE_MEMORY
): CharacterCue & { memory: CueMemory } {
  const r = recitationReaction(situation.describesPerson ? 'student' : 'teacher', situation);
  const key = ['boss', situation.hadithId, situation.linkOrder, situation.attempt, r.row].join('|');
  return withLine(r, key, `boss|${situation.hadithId}|${situation.linkOrder}`, memory);
}

/** Chain Boss final screen: the lantern celebrates a pass and encourages otherwise (no line). */
export function chainBossResultCue(passed: boolean): CharacterCue {
  return passed
    ? { who: 'lantern', state: 'celebrate', rest: 'idle', line: null, key: 'boss-result|passed' }
    : { who: 'lantern', state: 'encourage', rest: 'idle', line: null, key: 'boss-result|not-passed' };
}

/** Session summary: the lantern celebrates once a session is completed; idle when there was nothing to do. */
export function summaryLanternCue(hadItems: boolean): CharacterCue {
  return hadItems
    ? { who: 'lantern', state: 'celebrate', rest: 'idle', line: null, key: 'summary|completed' }
    : { who: 'lantern', state: 'idle', rest: 'idle', line: null, key: 'summary|empty' };
}

/**
 * The path's streak lantern: lit while the streak is active or protected; asleep only when
 * the streak has ended for a learner who has practised before; never asleep for a new learner.
 */
export function streakLanternState(
  status: 'active' | 'protected' | 'broken',
  lastPracticedDate: string | null
): 'idle' | 'sleep' {
  return status === 'broken' && lastPracticedDate ? 'sleep' : 'idle';
}

/** Daily-goal onboarding: the student greets the learner. */
export function onboardingCue(): CharacterCue {
  return { who: 'student', state: 'idle', rest: 'idle', line: CHARACTER_LINES.welcome[0], key: 'onboarding' };
}

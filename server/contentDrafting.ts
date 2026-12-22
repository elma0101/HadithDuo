/**
 * AI-assisted drafting of a hadith JSON file from the owner's source text.
 *
 * Non-negotiable: the model NEVER returns hadith text. It proposes card boundaries as
 * word indices; code slices the owner's text. It only writes short explanations (topic
 * cues, meanings, comprehension questions) for the owner to review.
 * Without a provider (no GEMINI_API_KEY) or after failed retries, the draft uses the
 * rule-based split and leaves the explanation fields empty.
 */
import { NAWAWI_FORTY_HADITHS } from '../src/data/nawawiForty.ts';
import { splitDisplayWords } from '../src/logic/arabicText.ts';
import {
  applyCardBoundaries,
  cardIdsFor,
  MAX_CARD_WORDS,
  MIN_CARD_WORDS,
  proposeCardBoundaries,
} from '../src/content/cardSplitter.ts';
import type { HadithSource } from '../src/content/sourceFile.ts';
import type { CardContent, HadithContent } from '../src/content/types.ts';
import { expectedVolume, validateHadithDetailed } from '../src/content/validate.ts';

// ---------------------------------------------------------------------------
// Provider interface (Gemini today; any other model can implement it)
// ---------------------------------------------------------------------------

export interface DraftingRequest {
  hadithId: string;
  title: string;
  narrator: string;
  /** Whitespace-split words of the owner's text (the model sees them numbered). */
  words: string[];
  /** Rule-based boundaries, as a suggestion. */
  suggestedBoundaries: number[];
  /** Errors of the previous attempt, sent back for a retry. */
  feedback?: string[];
}

export type RegenerableField = 'topicCue' | 'meaning' | 'comprehension';

export interface RegenerateRequest {
  hadithId: string;
  title: string;
  narrator: string;
  cardIndex: number;
  cardCount: number;
  /** Words of this card only (context for the explanation, never returned). */
  cardWords: string[];
  fields: RegenerableField[];
  current: DraftCardFields;
  feedback?: string[];
}

export interface DraftingProvider {
  readonly name: string;
  /** Returns the model's parsed JSON answer (checked by the caller). */
  draft(request: DraftingRequest): Promise<unknown>;
  /** Redrafts some explanation fields of one card (parsed JSON, checked by the caller). */
  regenerate?(request: RegenerateRequest): Promise<unknown>;
}

export interface DraftCardFields {
  topicCue: string;
  meaning: string;
  comprehension: { question: string; correct: string; distractors: [string, string, string] };
}

export interface DraftAnswer {
  boundaries: number[];
  cards: DraftCardFields[];
}

/**
 * Default drafting model (override with GEMINI_DRAFT_MODEL). Chosen by a live comparison
 * on #16: gemini-3.7-flash answered first time (~105 s), with meanings closest to the
 * classical commentaries; gemini-3.8-flash was slower (~175 s); gemini-3.5-flash was
 * overloaded (503) and shares a 5 requests/minute free-tier quota.
 */
export const DEFAULT_DRAFT_MODEL = 'gemini-3.7-flash';
export const MAX_TOPIC_CUE_WORDS = 6;
export const MAX_MEANING_WORDS = 20;

export const DRAFT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    boundaries: { type: 'ARRAY', items: { type: 'INTEGER' } },
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          topicCue: { type: 'STRING' },
          meaning: { type: 'STRING' },
          comprehension: {
            type: 'OBJECT',
            properties: {
              question: { type: 'STRING' },
              correct: { type: 'STRING' },
              distractors: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['question', 'correct', 'distractors'],
          },
        },
        required: ['topicCue', 'meaning', 'comprehension'],
      },
    },
  },
  required: ['boundaries', 'cards'],
} as const;

/** The model prompt. The hadith is given as numbered words; no other text is asked back. */
export function buildDraftingPrompt(request: DraftingRequest): string {
  const numbered = request.words.map((w, i) => `${i}:${w}`).join(' ');
  const lines = [
    'You help prepare memorization flashcards for one hadith of al-Arbaʿīn al-Nawawiyya.',
    `Hadith #${request.hadithId.replace('nawawi-', '')} — title: «${request.title}» — narrator: ${request.narrator}.`,
    `The hadith text, as numbered words (${request.words.length} words, indices 0..${request.words.length - 1}):`,
    numbered,
    '',
    'Task:',
    `1. "boundaries": the word indices where each card STARTS. Start at 0, strictly increasing, each card ${MIN_CARD_WORDS}–${MAX_CARD_WORDS} words (aim for 8–20), cut at natural clause boundaries, never inside «صلى الله عليه وسلم» or «رضي الله عنه».`,
    `   Suggested boundaries (rule-based): ${JSON.stringify(request.suggestedBoundaries)}. Keep them unless a clearly better clause boundary exists.`,
    '2. "cards": one entry per boundary, in order, each with:',
    `   - "topicCue": at most ${MAX_TOPIC_CUE_WORDS} words naming what the card is about, without quoting its words.`,
    `   - "meaning": one line, at most ${MAX_MEANING_WORDS} words, faithful to the well-known classical explanations of al-Arbaʿīn (e.g. Ibn Daqīq al-ʿĪd, Ibn Rajab). No rulings, no fatwas, no new interpretations.`,
    '   - "comprehension": a question testing the MEANING of the card (not memorization of its wording), the correct answer, and exactly 3 distractors: plausible to someone who did not understand, clearly wrong to someone who did.',
    '',
    'Writing rules:',
    '- Modern standard Arabic, in your own words.',
    '- NEVER write or quote hadith or Quran text. NEVER return the hadith words. NEVER attribute any saying to the Prophet ﷺ or to a Companion.',
    '- Distractors must not be phrased as hadith or Quran text and must not use quotation marks «».',
    'Return only the JSON object described by the response schema.',
  ];
  if (request.feedback && request.feedback.length > 0) {
    lines.push('', 'Your previous answer was rejected for these exact reasons; fix them:', ...request.feedback.map((f) => `- ${f}`));
  }
  return lines.join('\n');
}

/** Prompt to redraft some explanation fields of one card. */
export function buildRegeneratePrompt(request: RegenerateRequest): string {
  const lines = [
    'You help prepare memorization flashcards for one hadith of al-Arbaʿīn al-Nawawiyya.',
    `Hadith #${request.hadithId.replace('nawawi-', '')} — title: «${request.title}» — narrator: ${request.narrator}.`,
    `Card ${request.cardIndex + 1} of ${request.cardCount}, whose words are: ${request.cardWords.join(' ')}`,
    `Current explanations (to improve, not to copy): ${JSON.stringify(request.current)}`,
    '',
    `Write NEW values only for: ${request.fields.join(', ')}.`,
    `- "topicCue": at most ${MAX_TOPIC_CUE_WORDS} words naming what the card is about, without quoting its words.`,
    `- "meaning": one line, at most ${MAX_MEANING_WORDS} words, faithful to the well-known classical explanations of al-Arbaʿīn (e.g. Ibn Daqīq al-ʿĪd, Ibn Rajab). No rulings, no fatwas, no new interpretations.`,
    '- "comprehension": a question testing the MEANING of the card, the correct answer and exactly 3 distractors (plausible to someone who did not understand, clearly wrong to someone who did).',
    'Modern standard Arabic in your own words. NEVER write or quote hadith or Quran text, NEVER attribute a saying to the Prophet ﷺ or a Companion, no quotation marks «» in answers or distractors.',
    'Return only the JSON object described by the response schema.',
  ];
  if (request.feedback && request.feedback.length > 0) {
    lines.push('', 'Your previous answer was rejected for these exact reasons; fix them:', ...request.feedback.map((f) => `- ${f}`));
  }
  return lines.join('\n');
}

function regenerateSchema(fields: RegenerableField[]) {
  const card = DRAFT_RESPONSE_SCHEMA.properties.cards.items;
  return {
    type: 'OBJECT',
    properties: Object.fromEntries(fields.map((f) => [f, card.properties[f]])),
    required: fields,
  };
}

interface GeminiLikeClient {
  models: { generateContent(request: unknown): Promise<{ text?: string | null }> };
}

export function createGeminiDraftingProvider(params: {
  ai: GeminiLikeClient;
  enqueue: <T>(task: () => Promise<T>) => Promise<T>;
  retry?: <T>(call: () => Promise<T>) => Promise<T>;
  model?: string;
}): DraftingProvider {
  const { ai, enqueue, retry = (call) => call(), model = DEFAULT_DRAFT_MODEL } = params;
  return {
    name: `gemini:${model}`,
    draft: (request) =>
      enqueue(() =>
        retry(async () => {
          const response = await ai.models.generateContent({
            model,
            contents: buildDraftingPrompt(request),
            config: { responseMimeType: 'application/json', responseSchema: DRAFT_RESPONSE_SCHEMA, temperature: 0.4 },
          });
          return JSON.parse((response.text ?? '').trim() || '{}');
        })
      ),
    regenerate: (request) =>
      enqueue(() =>
        retry(async () => {
          const response = await ai.models.generateContent({
            model,
            contents: buildRegeneratePrompt(request),
            config: { responseMimeType: 'application/json', responseSchema: regenerateSchema(request.fields), temperature: 0.7 },
          });
          return JSON.parse((response.text ?? '').trim() || '{}');
        })
      ),
  };
}

// ---------------------------------------------------------------------------
// Checking the model's answer
// ---------------------------------------------------------------------------

const isString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
/** Signs that a distractor quotes or attributes a saying (rule 2). */
const ATTRIBUTION = /[«»"]|قال\s+(رسول\s+الله|النبي)|عن\s+النبي|صلى\s+الله\s+عليه|ﷺ/;
/** Quoting in explanations (cue, meaning, question): quotation marks or «قال رسول الله / النبي». */
const QUOTING = /[«»"]|قال\s+(رسول\s+الله|النبي)/;

/** Checks the explanation fields of one card (all fields, or only `fields`). */
export function checkCardFields(
  c: Partial<DraftCardFields> | undefined,
  at: string,
  fields: RegenerableField[] = ['topicCue', 'meaning', 'comprehension']
): string[] {
  const errors: string[] = [];
  if (fields.includes('topicCue')) {
    if (!isString(c?.topicCue)) errors.push(`${at}: "topicCue" is empty`);
    else if (wordCount(c.topicCue) > MAX_TOPIC_CUE_WORDS) errors.push(`${at}: "topicCue" has more than ${MAX_TOPIC_CUE_WORDS} words`);
    else if (QUOTING.test(c.topicCue)) errors.push(`${at}: "topicCue" must not quote text`);
  }
  if (fields.includes('meaning')) {
    if (!isString(c?.meaning)) errors.push(`${at}: "meaning" is empty`);
    else if (wordCount(c.meaning) > MAX_MEANING_WORDS) errors.push(`${at}: "meaning" has more than ${MAX_MEANING_WORDS} words`);
    else if (QUOTING.test(c.meaning)) errors.push(`${at}: "meaning" must be in your own words, without quoting text`);
  }
  if (fields.includes('comprehension')) {
    const comp = c?.comprehension;
    if (!comp || !isString(comp.question) || !isString(comp.correct)) errors.push(`${at}: comprehension needs a question and a correct answer`);
    else if (QUOTING.test(comp.question)) errors.push(`${at}: the question must not quote text`);
    else if (!Array.isArray(comp.distractors) || comp.distractors.length !== 3 || !comp.distractors.every(isString)) {
      errors.push(`${at}: comprehension needs exactly 3 non-empty distractors`);
    } else if ([comp.correct, ...comp.distractors].some((d) => ATTRIBUTION.test(d))) {
      errors.push(`${at}: answers and distractors must not quote text or attribute sayings to the Prophet ﷺ or a Companion`);
    }
  }
  return errors;
}

/** Structural checks of a model answer. Messages are sent back to the model on retry. */
export function checkDraftAnswer(raw: unknown, words: number): { ok: true; value: DraftAnswer } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const answer = raw as Partial<DraftAnswer> | null;
  if (!answer || typeof answer !== 'object') return { ok: false, errors: ['the answer is not a JSON object'] };
  const b = answer.boundaries;
  if (!Array.isArray(b) || b.length === 0) {
    errors.push('"boundaries" must be a non-empty array of word indices');
  } else {
    if (b[0] !== 0) errors.push('"boundaries" must start at 0');
    b.forEach((v, i) => {
      if (!Number.isInteger(v) || v < 0 || v >= words) errors.push(`boundary ${v} is out of range 0..${words - 1}`);
      else if (i > 0 && v <= b[i - 1]) errors.push(`boundaries must be strictly increasing (${b[i - 1]} then ${v})`);
    });
    b.forEach((start, i) => {
      const size = (b[i + 1] ?? words) - start;
      if (Number.isInteger(start) && (size < MIN_CARD_WORDS || size > MAX_CARD_WORDS) && !(b.length === 1 && words < MIN_CARD_WORDS)) {
        errors.push(`card ${i + 1} (starting at word ${start}) has ${size} words; each card needs ${MIN_CARD_WORDS}–${MAX_CARD_WORDS}`);
      }
    });
  }
  const cards = answer.cards;
  if (!Array.isArray(cards)) {
    errors.push('"cards" must be an array');
  } else {
    if (Array.isArray(b) && cards.length !== b.length) {
      errors.push(`there are ${b.length} boundaries but ${cards.length} cards; they must match`);
    }
    cards.forEach((c, i) => errors.push(...checkCardFields(c, `card ${i + 1}`)));
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: answer as DraftAnswer };
}

// ---------------------------------------------------------------------------
// Building the draft
// ---------------------------------------------------------------------------

const EMPTY_FIELDS: DraftCardFields = {
  topicCue: '',
  meaning: '',
  comprehension: { question: '', correct: '', distractors: ['', '', ''] },
};

/** Draft JSON from boundaries + fields. Card texts are slices of `source.text`. */
export function buildDraftHadith(source: HadithSource, boundaries: number[], fields: DraftCardFields[]): HadithContent {
  const meta = NAWAWI_FORTY_HADITHS.find((h) => h.id === source.id);
  if (!meta) throw new Error(`${source.id} is not one of the 42 Nawawi hadiths`);
  const texts = applyCardBoundaries(source.text, boundaries);
  const ids = cardIdsFor(source.id, texts.length);
  const cards: CardContent[] = texts.map((text, i) => {
    const f = fields[i] ?? EMPTY_FIELDS;
    return {
      id: ids[i],
      text,
      topicCue: f.topicCue.trim(),
      meaning: f.meaning.trim(),
      comprehension: {
        question: f.comprehension.question.trim(),
        correct: f.comprehension.correct.trim(),
        distractors: [
          f.comprehension.distractors[0].trim(),
          f.comprehension.distractors[1].trim(),
          f.comprehension.distractors[2].trim(),
        ],
      },
    };
  });
  return {
    id: source.id,
    order: meta.order,
    volume: expectedVolume(meta.order),
    title: meta.title,
    narrator: meta.narrator,
    source: source.source,
    ...(source.edition ? { edition: source.edition } : {}),
    text: source.text,
    reviewStatus: 'draft',
    reviewedAt: null,
    cards,
    chainBossOverride: null,
  };
}

export interface DraftResult {
  hadith: HadithContent;
  /** True when the explanation fields come from the AI. */
  usedAi: boolean;
  attempts: number;
  /** Why the AI answer was rejected (empty when accepted or not attempted). */
  rejectedBecause: string[];
}

export const MAX_DRAFT_RETRIES = 2;
/** Longest wait honoured when the API answers 429 with a retry delay. */
export const MAX_RATE_LIMIT_WAIT_MS = 60_000;

/** The retry delay a 429 answer asks for (ms), if any. */
export function rateLimitDelayMs(err: unknown): number | null {
  if ((err as { status?: number })?.status !== 429) return null;
  const message = String((err as Error)?.message ?? '');
  const match = /retry in ([\d.]+)s/i.exec(message) ?? /"retryDelay"\s*:\s*"(\d+)s"/.exec(message);
  return match ? Math.ceil(Number(match[1]) * 1000) + 1000 : 30_000;
}

/** Drafts a hadith: AI (checked, up to 2 retries with the exact errors), else rule-based. */
export async function draftHadith(
  source: HadithSource,
  provider: DraftingProvider | null,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<DraftResult> {
  const meta = NAWAWI_FORTY_HADITHS.find((h) => h.id === source.id);
  if (!meta) throw new Error(`${source.id} is not one of the 42 Nawawi hadiths`);
  const words = splitDisplayWords(source.text);
  const suggested = proposeCardBoundaries(source.text);
  const fallback = (attempts: number, rejectedBecause: string[]): DraftResult => ({
    hadith: buildDraftHadith(source, suggested, suggested.map(() => EMPTY_FIELDS)),
    usedAi: false,
    attempts,
    rejectedBecause,
  });
  if (!provider) return fallback(0, []);

  let feedback: string[] = [];
  for (let attempt = 1; attempt <= 1 + MAX_DRAFT_RETRIES; attempt++) {
    let raw: unknown;
    try {
      raw = await provider.draft({
        hadithId: source.id,
        title: meta.title,
        narrator: meta.narrator,
        words,
        suggestedBoundaries: suggested,
        feedback,
      });
    } catch (err) {
      feedback = [`the request failed: ${(err as Error).message}`];
      // Free-tier rate limit: wait as long as the API asks (capped) before retrying.
      const wait = rateLimitDelayMs(err);
      if (wait !== null && attempt <= MAX_DRAFT_RETRIES) await sleep(Math.min(wait, MAX_RATE_LIMIT_WAIT_MS));
      continue;
    }
    const checked = checkDraftAnswer(raw, words.length);
    if (!checked.ok) {
      feedback = checked.errors;
      continue;
    }
    const hadith = buildDraftHadith(source, checked.value.boundaries, checked.value.cards);
    const { errors } = validateHadithDetailed(hadith);
    if (errors.length > 0) {
      feedback = errors;
      continue;
    }
    return { hadith, usedAi: true, attempts: attempt, rejectedBecause: [] };
  }
  return fallback(1 + MAX_DRAFT_RETRIES, feedback);
}

/**
 * Redrafts the chosen explanation fields of ONE card with the AI (checked, up to 2 retries).
 * Everything else, including every text, is left exactly as it was.
 */
export async function regenerateCardFields(
  hadith: HadithContent,
  cardIndex: number,
  fields: RegenerableField[],
  provider: DraftingProvider,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<{ hadith: HadithContent; attempts: number } | { error: string[] }> {
  const card = hadith.cards[cardIndex];
  if (!card) return { error: [`no card at index ${cardIndex}`] };
  if (!provider.regenerate) return { error: ['this provider cannot regenerate fields'] };
  const meta = NAWAWI_FORTY_HADITHS.find((h) => h.id === hadith.id);
  let feedback: string[] = [];
  for (let attempt = 1; attempt <= 1 + MAX_DRAFT_RETRIES; attempt++) {
    let raw: unknown;
    try {
      raw = await provider.regenerate({
        hadithId: hadith.id,
        title: meta?.title ?? hadith.title,
        narrator: meta?.narrator ?? hadith.narrator,
        cardIndex,
        cardCount: hadith.cards.length,
        cardWords: splitDisplayWords(card.text),
        fields,
        current: { topicCue: card.topicCue, meaning: card.meaning, comprehension: card.comprehension },
        feedback,
      });
    } catch (err) {
      feedback = [`the request failed: ${(err as Error).message}`];
      const wait = rateLimitDelayMs(err);
      if (wait !== null && attempt <= MAX_DRAFT_RETRIES) await sleep(Math.min(wait, MAX_RATE_LIMIT_WAIT_MS));
      continue;
    }
    const errors = checkCardFields(raw as Partial<DraftCardFields>, `card ${cardIndex + 1}`, fields);
    if (errors.length > 0) {
      feedback = errors;
      continue;
    }
    const answer = raw as Partial<DraftCardFields>;
    const updated: CardContent = { ...card, approved: false };
    if (fields.includes('topicCue')) updated.topicCue = answer.topicCue!.trim();
    if (fields.includes('meaning')) updated.meaning = answer.meaning!.trim();
    if (fields.includes('comprehension')) {
      const comp = answer.comprehension!;
      updated.comprehension = {
        question: comp.question.trim(),
        correct: comp.correct.trim(),
        distractors: [comp.distractors[0].trim(), comp.distractors[1].trim(), comp.distractors[2].trim()],
      };
    }
    const cards = hadith.cards.map((c, i) => (i === cardIndex ? updated : c));
    return { hadith: { ...hadith, cards }, attempts: attempt };
  }
  return { error: feedback };
}

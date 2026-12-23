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

export interface DraftingProvider {
  readonly name: string;
  /** Returns the model's parsed JSON answer (checked by the caller). */
  draft(request: DraftingRequest): Promise<unknown>;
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
  };
}

// ---------------------------------------------------------------------------
// Checking the model's answer
// ---------------------------------------------------------------------------

const isString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
/** Signs that a distractor quotes or attributes a saying (rule 2). */
const ATTRIBUTION = /[«»"]|قال\s+(رسول\s+الله|النبي)|عن\s+النبي|صلى\s+الله\s+عليه|ﷺ/;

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
    cards.forEach((c, i) => {
      const at = `card ${i + 1}`;
      if (!isString(c?.topicCue)) errors.push(`${at}: "topicCue" is empty`);
      else if (wordCount(c.topicCue) > MAX_TOPIC_CUE_WORDS) errors.push(`${at}: "topicCue" has more than ${MAX_TOPIC_CUE_WORDS} words`);
      if (!isString(c?.meaning)) errors.push(`${at}: "meaning" is empty`);
      else if (wordCount(c.meaning) > MAX_MEANING_WORDS) errors.push(`${at}: "meaning" has more than ${MAX_MEANING_WORDS} words`);
      const comp = c?.comprehension;
      if (!comp || !isString(comp.question) || !isString(comp.correct)) errors.push(`${at}: comprehension needs a question and a correct answer`);
      else if (!Array.isArray(comp.distractors) || comp.distractors.length !== 3 || !comp.distractors.every(isString)) {
        errors.push(`${at}: comprehension needs exactly 3 non-empty distractors`);
      } else if ([comp.correct, ...comp.distractors].some((d) => ATTRIBUTION.test(d))) {
        errors.push(`${at}: answers and distractors must not quote text or attribute sayings to the Prophet ﷺ or a Companion`);
      }
    });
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

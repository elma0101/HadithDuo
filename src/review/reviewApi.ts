/** Client of the dev content API (`server/devContent.ts`). Dev builds only. */
import type { ContentStatusRow } from '../../server/contentPipeline';
import type { HadithSource } from '../content/sourceFile';
import type { TextFinding } from '../content/textChecks';
import type { HadithContent } from '../content/types';
import type { ValidationResult } from '../content/validate';

export type { ContentStatusRow };
export type RegenerableField = 'topicCue' | 'meaning' | 'comprehension';

export interface HadithDescription {
  id: string;
  hadith: HadithContent | null;
  source: HadithSource | null;
  sourceError: string | null;
  validation: ValidationResult | null;
  findings: TextFinding[];
  status: ContentStatusRow;
  aiAvailable: boolean;
  usedAi?: boolean;
  rejectedBecause?: string[];
}

export class DevApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: string[]
  ) {
    super(message);
  }
}

const BASE = '/api/dev/content';

async function call<T>(method: string, route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const details = [
      ...((json.reasons as string[]) ?? []),
      ...((json.details as string[]) ?? []),
      ...((json.findings as TextFinding[]) ?? []).filter((f) => f.severity === 'error').map((f) => f.message),
      ...(((json.validation as ValidationResult | undefined)?.errors) ?? []),
    ];
    throw new DevApiError(String(json.error ?? `HTTP ${res.status}`), res.status, details);
  }
  return json as T;
}

export const reviewApi = {
  list: () => call<{ rows: ContentStatusRow[]; aiAvailable: boolean }>('GET', '/'),
  get: (id: string) => call<HadithDescription>('GET', `/${id}`),
  draft: (id: string, body: { text?: string; source?: string; edition?: string; overwrite?: boolean } = {}) =>
    call<HadithDescription>('POST', `/${id}/draft`, body),
  save: (hadith: HadithContent) => call<HadithDescription>('PUT', `/${hadith.id}`, hadith),
  regenerate: (id: string, cardIndex: number, fields: RegenerableField[]) =>
    call<HadithDescription>('POST', `/${id}/regenerate`, { cardIndex, fields }),
  review: (id: string) => call<HadithDescription>('POST', `/${id}/review`),
  reopen: (id: string) => call<HadithDescription>('POST', `/${id}/reopen`),
};

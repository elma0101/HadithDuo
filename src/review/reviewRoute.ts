/** Dev review screen routes: `#/review` (list) and `#/review/<id>` (one hadith). */
export type ReviewRoute = { kind: 'list' } | { kind: 'hadith'; id: string };

export function parseReviewRoute(hash: string): ReviewRoute | null {
  const clean = hash.trim().split('?')[0];
  if (/^#\/review\/?$/i.test(clean)) return { kind: 'list' };
  const match = /^#\/review\/(nawawi-\d{1,2})$/i.exec(clean);
  return match ? { kind: 'hadith', id: match[1].toLowerCase() } : null;
}

export function reviewHash(id?: string | null): string {
  return id ? `#/review/${id}` : '#/review';
}

/** Arabic labels of the content statuses (`server/contentPipeline.ts`). */
export const STATUS_LABEL: Record<'no_source' | 'source_only' | 'draft' | 'reviewed', string> = {
  no_source: 'لا مصدر',
  source_only: 'مصدر فقط',
  draft: 'مسودة',
  reviewed: 'مراجَع',
};

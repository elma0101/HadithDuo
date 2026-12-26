/**
 * Receipts of voice recitations. The server signs what it graded, so that the circle can trust a
 * score that comes back through the phone. A receipt holds no audio, no words and no person.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { RecitationMode } from '../src/logic/recitationScoring.ts';

export interface Receipt {
  targetType: 'card' | 'chainLink';
  targetId: string;
  mode: RecitationMode;
  score: number;
  /** When it was graded, on the server's clock. */
  at: number;
  /** Random: makes each receipt unique, so that it counts once. */
  nonce: string;
}

export interface ReceiptSigner {
  sign(result: Omit<Receipt, 'at' | 'nonce'>): string;
  /** The receipt, or null when it was not signed here or was changed. */
  read(text: unknown): Receipt | null;
}

export const MIN_SECRET_LENGTH = 32;

/** Null without a long enough `POINTS_SECRET`: recitations then count as self-rating. */
export function createReceiptSigner(secret: string | undefined, now: () => number = Date.now): ReceiptSigner | null {
  const key = secret?.trim() ?? '';
  if (key.length < MIN_SECRET_LENGTH) return null;
  const signature = (body: string) => createHmac('sha256', key).update(body).digest();
  return {
    sign(result) {
      const receipt: Receipt = { ...result, at: now(), nonce: randomBytes(12).toString('base64url') };
      const body = Buffer.from(JSON.stringify(receipt)).toString('base64url');
      return `${body}.${signature(body).toString('base64url')}`;
    },
    read(text) {
      if (typeof text !== 'string' || text.length > 600) return null;
      const [body, sent, ...rest] = text.split('.');
      if (!body || !sent || rest.length > 0) return null;
      const given = Buffer.from(sent, 'base64url');
      const expected = signature(body);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
      return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Receipt;
    },
  };
}

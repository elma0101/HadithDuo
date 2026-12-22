/**
 * The owner's verified source texts: `content-sources/nawawi-<n>.md` (pure parse/serialize).
 *
 *   ---
 *   id: nawawi-3
 *   source: رواه البخاري ومسلم
 *   edition: <edition name, volume/page>
 *   ---
 *   <the full vocalized text, exactly as in the edition>
 *
 * The only change ever applied to the text is whitespace normalization.
 */
import { normalizeArabicSpacing } from '../logic/arabicText';

export interface HadithSource {
  id: string;
  source: string;
  edition: string;
  /** Whitespace-normalized text (no other change). */
  text: string;
}

export const SOURCE_ID = /^nawawi-(\d{1,2})$/;

export class SourceFileError extends Error {}

/** Parses a source file. Throws a SourceFileError with an Arabic + English message. */
export function parseSourceFile(content: string, expectedId?: string): HadithSource {
  const normalized = content.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
  if (!match) {
    throw new SourceFileError('رأس الملف (--- … ---) مفقود · missing front matter (--- … ---)');
  }
  const fields: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const kv = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/.exec(line);
    if (kv) fields[kv[1]] = kv[2];
  }
  const id = fields.id ?? '';
  if (!SOURCE_ID.test(id)) throw new SourceFileError(`معرّف غير صالح «${id}» · invalid id "${id}" (expected nawawi-<n>)`);
  if (expectedId && id !== expectedId) {
    throw new SourceFileError(`المعرّف «${id}» لا يطابق اسم الملف «${expectedId}» · id "${id}" does not match file "${expectedId}"`);
  }
  if (!fields.source) throw new SourceFileError('حقل التخريج (source) فارغ · "source" is empty');
  return {
    id,
    source: fields.source,
    edition: fields.edition ?? '',
    text: normalizeArabicSpacing(match[2]),
  };
}

export function serializeSourceFile(src: HadithSource): string {
  return `---\nid: ${src.id}\nsource: ${src.source}\nedition: ${src.edition}\n---\n${src.text}\n`;
}

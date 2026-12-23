/** `npm run content:status`: all 42 hadiths with their pipeline status. Exits 1 on validator errors. */
import { contentStatus, type ContentStatus } from '../server/contentPipeline.ts';

const LABEL: Record<ContentStatus, string> = {
  no_source: 'no source',
  source_only: 'source only',
  draft: 'draft',
  reviewed: 'reviewed',
};
const rows = contentStatus();
const pad = (s: string | number, n: number) => String(s).padEnd(n);
console.log(`${pad('id', 11)}${pad('status', 13)}${pad('cards', 7)}${pad('chain', 7)}${pad('errors', 8)}${pad('warnings', 10)}title`);
for (const r of rows) {
  console.log(
    `${pad(r.id, 11)}${pad(LABEL[r.status], 13)}${pad(r.cardCount || '-', 7)}${pad(r.status === 'draft' || r.status === 'reviewed' ? (r.hasChainBoss ? 'yes' : 'no') : '-', 7)}${pad(r.errors.length, 8)}${pad(r.warnings.length, 10)}${r.title}`
  );
}
const reviewed = rows.filter((r) => r.status === 'reviewed').length;
const drafts = rows.filter((r) => r.status === 'draft').length;
console.log(`\n${reviewed}/42 reviewed · ${drafts} draft(s) · ${rows.filter((r) => r.status === 'source_only').length} source(s) waiting`);
const withErrors = rows.filter((r) => r.errors.length > 0);
for (const r of withErrors) console.log(`\n${r.id} errors:\n  ${r.errors.join('\n  ')}`);
for (const r of rows.filter((x) => x.warnings.length > 0)) console.log(`\n${r.id} warnings:\n  ${r.warnings.join('\n  ')}`);
process.exit(withErrors.length > 0 ? 1 : 0);

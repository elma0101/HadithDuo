/**
 * `npm run content:draft -- nawawi-3 [nawawi-4 …] [--overwrite] [--all-sources]`
 * Drafts hadith JSON files from content-sources/<id>.md. Uses Gemini when GEMINI_API_KEY is
 * set (model: GEMINI_DRAFT_MODEL), otherwise rule-based splits with empty explanation fields.
 * Never overwrites a reviewed file; replaces a draft only with --overwrite.
 */
import 'dotenv/config';
import { enqueueGeminiTask, geminiClient, withGeminiRetries } from '../server/gemini.ts';
import { createGeminiDraftingProvider, DEFAULT_DRAFT_MODEL } from '../server/contentDrafting.ts';
import { draftFromSource, listSourceIds } from '../server/contentPipeline.ts';
import { readHadithFile } from '../src/content/writeHadithFile.ts';

const args = process.argv.slice(2);
const overwrite = args.includes('--overwrite');
const allSources = args.includes('--all-sources');
const ids = allSources
  ? listSourceIds().filter((id) => !readHadithFile(id))
  : args.filter((a) => !a.startsWith('--'));

if (ids.length === 0) {
  console.error(allSources ? 'Every source file already has a JSON file.' : 'Usage: npm run content:draft -- nawawi-3 [nawawi-4 …] [--overwrite] [--all-sources]');
  process.exit(allSources ? 0 : 2);
}

const model = process.env.GEMINI_DRAFT_MODEL?.trim() || DEFAULT_DRAFT_MODEL;
const provider = geminiClient
  ? createGeminiDraftingProvider({ ai: geminiClient, enqueue: enqueueGeminiTask, retry: withGeminiRetries, model })
  : null;
console.log(provider ? `Drafting with ${provider.name}` : 'No GEMINI_API_KEY: rule-based splits, explanation fields left empty.');

let failed = 0;
for (const id of ids) {
  const outcome = await draftFromSource(id, { provider, overwrite });
  for (const f of outcome.findings) console.log(`  ${id} ${f.severity === 'error' ? '✖' : '!'} @${f.start}: ${f.message}`);
  if (outcome.written) {
    const how = outcome.usedAi ? `AI (${outcome.attempts} attempt${outcome.attempts > 1 ? 's' : ''})` : 'rule-based';
    console.log(`✔ ${id}: draft written (${how}) → ${outcome.file}`);
    if (!outcome.usedAi && outcome.rejectedBecause.length > 0) {
      console.log(`  AI answer rejected, fell back to rule-based:\n    ${outcome.rejectedBecause.join('\n    ')}`);
    }
  } else {
    failed += 1;
    console.log(`✖ ${id}: not written — ${outcome.reason}`);
  }
}
process.exit(failed > 0 ? 1 : 0);

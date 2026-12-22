/**
 * CI guard: the production bundle (dist/) must not contain any draft hadith.
 * Run after `npm run build`: `npx tsx scripts/check-bundle-drafts.ts`.
 */
import fs from 'node:fs';
import path from 'node:path';

const hadithDir = path.join('src', 'content', 'hadiths');
const assetsDir = path.join('dist', 'assets');
const bundle = fs
  .readdirSync(assetsDir)
  .filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8'))
  .join('\n');

const leaks: string[] = [];
let drafts = 0;
for (const file of fs.readdirSync(hadithDir).filter((f) => f.endsWith('.json'))) {
  const hadith = JSON.parse(fs.readFileSync(path.join(hadithDir, file), 'utf8'));
  if (hadith.reviewStatus === 'reviewed') {
    if (!bundle.includes(hadith.cards[0].id)) leaks.push(`${file}: reviewed hadith missing from the bundle`);
    continue;
  }
  drafts += 1;
  for (const card of hadith.cards) {
    if (bundle.includes(card.id) || bundle.includes(card.text)) leaks.push(`${file}: draft card ${card.id} found in dist/`);
  }
}
if (leaks.length > 0) {
  console.error(leaks.join('\n'));
  process.exit(1);
}
console.log(`OK: ${drafts} draft hadith(s) kept out of the production bundle; reviewed hadiths present.`);

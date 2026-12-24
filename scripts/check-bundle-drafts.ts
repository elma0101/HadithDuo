/**
 * CI guard on the production bundle (dist/): no draft hadith, no dev review screen and no
 * dev content API. Run after `npm run build`: `npx tsx scripts/check-bundle-drafts.ts`.
 */
import fs from 'node:fs';
import path from 'node:path';

const hadithDir = path.join('src', 'content', 'hadiths');
const assetsDir = path.join('dist', 'assets');
const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
const bundle = jsFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');

const leaks: string[] = [];
let drafts = 0;
const files = fs.readdirSync(hadithDir).filter((f) => f.endsWith('.json'));
const hadiths = files.map((file) => ({ file, hadith: JSON.parse(fs.readFileSync(path.join(hadithDir, file), 'utf8')) }));
// Words that a reviewed hadith ships too (e.g. a shared narrator line «عَنْ أَبِي هُرَيْرَةَ…») prove nothing.
const reviewedTexts = hadiths.filter(({ hadith }) => hadith.reviewStatus === 'reviewed').map(({ hadith }) => hadith.text as string);
const sharedWithReviewed = (text: string) => reviewedTexts.some((t) => t.includes(text));
for (const { file, hadith } of hadiths) {
  if (hadith.reviewStatus === 'reviewed') {
    if (!bundle.includes(hadith.cards[0].id)) leaks.push(`${file}: reviewed hadith missing from the bundle`);
    continue;
  }
  drafts += 1;
  for (const card of hadith.cards) {
    if (bundle.includes(card.id) || (!sharedWithReviewed(card.text) && bundle.includes(card.text))) leaks.push(`${file}: draft card ${card.id} found in dist/`);
  }
}
// The review screen (#/review) and its API client exist in dev builds only.
const DEV_ONLY_MARKERS = [
  '/api/dev/content', // review API client
  'شاشة مراجعة المحتوى', // review screen banner
  'review-mark-reviewed', // review screen action
  'معاينة كما يراها المتعلم', // learner preview banner
];
for (const marker of DEV_ONLY_MARKERS) {
  if (bundle.includes(marker)) leaks.push(`dev-only review code found in dist/: «${marker}»`);
}
const reviewChunk = jsFiles.find((f) => /review/i.test(f));
if (reviewChunk) leaks.push(`dev-only review chunk in dist/: ${reviewChunk}`);

if (leaks.length > 0) {
  console.error(leaks.join('\n'));
  process.exit(1);
}
console.log(
  `OK: ${drafts} draft hadith(s) kept out of the production bundle; reviewed hadiths present; no review screen or dev API.`
);

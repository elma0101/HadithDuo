import assert from 'node:assert/strict';
import test from 'node:test';
import { getHadithCards, listHadiths } from '../content/registry.ts';
import { splitDisplayWords } from './arabicText.ts';
import { trimNeighbourText } from './recitationContinuation.ts';
import { alignRecitation, scoreRecitation } from './recitationScoring.ts';

const textOf = (list: { text: string }[]) => list.flatMap((c) => splitDisplayWords(c.text));
function grade(cards: { text: string }[], i: number, transcript: string) {
  const ref = splitDisplayWords(cards[i].text);
  const r = trimNeighbourText(ref, splitDisplayWords(transcript), {
    before: textOf(cards.slice(0, i)),
    after: textOf(cards.slice(i + 1)),
  });
  return { ...r, score: scoreRecitation(alignRecitation(ref, r.transcriptWords)) };
}
const cards = getHadithCards('nawawi-1');
const first = (text: string, n: number) => splitDisplayWords(text).slice(0, n).join(' ');

test('continuing into the next part costs nothing (was 85)', () => {
  const r = grade(cards, 0, `${cards[0].text} ${cards[1].text}`);
  assert.equal(r.score, 100);
  assert.equal(r.wordsAfter, splitDisplayWords(cards[1].text).length);
});
test('a slip in the next part costs nothing', () => {
  const next = splitDisplayWords(cards[1].text);
  next[3] = 'فإنما';
  assert.equal(grade(cards, 0, `${cards[0].text} ${next.join(' ')}`).score, 100);
});
test('unrelated extra words still count', () => {
  const r = grade(cards, 0, `${cards[0].text} كلام آخر ليس من الحديث`);
  assert.equal(r.wordsAfter, 0);
  assert.ok(r.score < 100);
});
test('mistakes inside the passage still count, with or without a continuation', () => {
  const w = splitDisplayWords(cards[0].text);
  w[5] = 'عثمان';
  const alone = grade(cards, 0, w.join(' ')).score;
  assert.ok(alone < 100);
  assert.equal(grade(cards, 0, `${w.join(' ')} ${cards[1].text}`).score, alone);
});
test('reciting only the next part does not count as this part', () => {
  assert.ok(grade(cards, 0, cards[1].text).score < 20);
});
test('every card of every hadith: alone, continued, half continued and started early = 100', () => {
  const low: string[] = [];
  for (const h of listHadiths()) {
    const all = getHadithCards(h.id);
    all.forEach((c, i) => {
      const next = all[i + 1]?.text ?? '';
      const tries = { alone: c.text, continued: `${c.text} ${next}`, half: `${c.text} ${first(next, 3)}`, toTheEnd: all.slice(i).map((x) => x.text).join(' '), early: `${all[i - 1]?.text ?? ''} ${c.text}`, whole: all.map((x) => x.text).join(' ') };
      for (const [name, said] of Object.entries(tries)) {
        const s = grade(all, i, said).score;
        if (s < 100) low.push(`${c.id} ${name}: ${s}`);
      }
    });
  }
  assert.deepEqual(low, []);
});

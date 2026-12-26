/**
 * For a learner who lost the phone and asks to be erased: prints the SQL to paste in Neon's SQL
 * editor. It connects to nothing and needs no key.
 *
 *   npm run circle:find -- "نجم ساطع" star
 */
import { CIRCLE_ADJECTIVES, CIRCLE_EMBLEMS, CIRCLE_NOUNS } from '../src/logic/circleNames';

const plain = (word: string) => word.replace(/[\u064b-\u0652]/g, '');
const indexIn = (list: readonly string[], word = '') => list.findIndex((w) => plain(w) === plain(word));

const [name = '', emblemId] = process.argv.slice(2);
const [noun, adjective] = name.trim().split(/\s+/);
const [n, a, e] = [indexIn(CIRCLE_NOUNS, noun), indexIn(CIRCLE_ADJECTIVES, adjective), indexIn(CIRCLE_EMBLEMS, emblemId)];
if (n < 0 || a < 0 || (emblemId && e < 0)) {
  console.error(`Usage: npm run circle:find -- "<noun> <adjective>" [emblem]
Nouns: ${CIRCLE_NOUNS.join('، ')}
Adjectives: ${CIRCLE_ADJECTIVES.join('، ')}
Emblems: ${CIRCLE_EMBLEMS.join(', ')}`);
  process.exit(1);
}

console.log(`-- 1. Find the learner. Compare the points and the last active day with the message.
select l.id, date '1970-01-01' + l.active_day as last_active, coalesce(sum(e.points), 0) as points_kept
from circle_learners l left join circle_events e on e.learner_id = l.id
where l.noun = ${n} and l.adjective = ${a}${emblemId ? ` and l.emblem = ${e}` : ''}
group by l.id order by last_active desc;

-- 2. Only when one line clearly matches: erase it, with its events and circles.
-- delete from circle_learners where id = 'PASTE-THE-ID-HERE';`);

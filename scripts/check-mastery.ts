// Checks the adaptive-practice model in lib/mastery.ts with a simulated student, plus its sync merge. Run: npm run test:math
import { MASTERED, cleanMastery, emptyMastery, mergeMastery, nextQuestion, overallMastery, recall, recordAnswer, resetMastery, skillMastery, topicMix, type Skill } from '../lib/mastery.ts';
import { apply, diff, hydrate, initialState, merge } from '../lib/state.ts';

let fails = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const DAY = 86_400_000;
let now = Date.UTC(2026, 10, 1);

const diffs = ['easy', 'medium', 'hard'];
const mk = (id: string, weight: number, n: number): Skill => ({ id, label: id, weight, keys: Array.from({ length: n }, (_, i) => `${id}/${i}`) });
const skills = [mk('strong', 6, 24), mk('weak', 7, 30), mk('tiny', 1, 5)];
const difficultyOf = (key: string) => diffs[Number(key.split('/')[1]) % 3];
const ability: Record<string, number> = { strong: 3, weak: -0.8, tiny: 0.5 };
const sig = (x: number) => 1 / (1 + Math.exp(-x));
const b = (d: string) => ({ easy: -1, medium: 0, hard: 1 }[d] ?? 0);
const answerAs = (key: string, skill: string) => rand() < sig(ability[skill] - b(difficultyOf(key)));

let st = emptyMastery(now);
ok(overallMastery(skills, st, now) === 0, 'starts at 0% mastery');
const first = new Set<string>();
for (let i = 0; i < 6; i++) { const nq = nextQuestion(skills, st, difficultyOf, rand, now)!; first.add(nq.skill.id); st = recordAnswer(st, nq.skill.id, nq.key, difficultyOf(nq.key), rand() < 0.5, now); now += 20_000; }
ok(first.size === 3, 'warm-up covers every topic in the first 6 questions');

const picks: Record<string, number> = { strong: 0, weak: 0, tiny: 0 };
let lastKey = '', repeats = 0, runs = 0, run = 0, lastSkill = '';
for (let i = 0; i < 300; i++) {
  const nq = nextQuestion(skills, st, difficultyOf, rand, now)!;
  if (nq.key === lastKey) repeats++;
  run = nq.skill.id === lastSkill ? run + 1 : 1;
  if (run >= 5) runs++;
  lastKey = nq.key; lastSkill = nq.skill.id;
  if (i < 120) picks[nq.skill.id]++;
  st = recordAnswer(st, nq.skill.id, nq.key, difficultyOf(nq.key), answerAs(nq.key, nq.skill.id), now);
  if (nq.skill.id === 'weak') ability.weak += 0.02; // practice helps
  now += 30_000;
}
ok(picks.weak > picks.strong * 1.5, `weak topic drawn far more often early on (weak ${picks.weak}, strong ${picks.strong})`);
ok(repeats === 0, 'never the same question twice in a row');
ok(runs < 5, `the same topic rarely runs 5+ times in a row (${runs})`);
ok(skillMastery(st.skills.strong, now) > MASTERED, `strong topic reaches mastery (${(skillMastery(st.skills.strong, now) * 100).toFixed(0)}%)`);
ok(skillMastery(st.skills.weak, now) > 0.45, `weak topic improves with practice (${(skillMastery(st.skills.weak, now) * 100).toFixed(0)}%)`);
const mix = topicMix(skills, st, now);
ok(Math.abs(Object.values(mix).reduce((a, x) => a + x, 0) - 1) < 1e-9, 'topic mix sums to 100%');
ok(mix.strong > 0.02 && mix.strong < 0.15, `a mastered topic still comes up, but rarely (${(mix.strong * 100).toFixed(1)}% of picks)`);

// a missed question comes back after a few others
{
  let s2 = st;
  const miss = 'weak/4';
  s2 = recordAnswer(s2, 'weak', miss, difficultyOf(miss), false, now);
  let back = -1;
  for (let i = 1; i <= 12 && back < 0; i++) {
    const only = [{ ...skills[1] }];
    const nq = nextQuestion(only, s2, difficultyOf, rand, now)!;
    if (nq.key === miss) back = i;
    s2 = recordAnswer(s2, 'weak', nq.key, difficultyOf(nq.key), true, now);
  }
  ok(back >= 3 && back <= 8, `a missed question comes back after a few others (after ${back})`);
}

// memory: time away fades mastery and makes the topic due; a review after a gap stretches the half-life
{
  const m0 = skillMastery(st.skills.strong, now);
  const later = now + 30 * DAY;
  const m30 = skillMastery(st.skills.strong, later);
  ok(m30 < m0 && m30 > m0 * 0.79, `30 days away fades mastery a little (${(m0 * 100).toFixed(0)}% → ${(m30 * 100).toFixed(0)}%)`);
  ok(recall(st.skills.strong, later) < 0.6, 'and makes the topic due for review');
  ok(topicMix(skills, st, later).strong > mix.strong, 'a fading topic is picked more often than a fresh one');
  const h0 = st.skills.strong.half;
  const now2 = now + 2 * h0 * DAY;
  const reviewed = recordAnswer(st, 'strong', 'strong/1', 'medium', true, now2).skills.strong.half;
  const crammed = recordAnswer(st, 'strong', 'strong/1', 'medium', true, now).skills.strong.half;
  ok(reviewed > crammed, `a right answer after a gap counts more than one straight away (half-life ×${(reviewed / h0).toFixed(2)} vs ×${(crammed / h0).toFixed(2)})`);
  ok(recordAnswer(st, 'strong', 'strong/1', 'medium', false, now).skills.strong.half < h0, 'a wrong answer shortens the half-life');
}

// two lucky answers can't look like mastery
let lucky = emptyMastery(now);
lucky = recordAnswer(lucky, 'strong', 'strong/2', 'hard', true, now);
lucky = recordAnswer(lucky, 'strong', 'strong/5', 'hard', true, now);
ok(skillMastery(lucky.skills.strong, now) < 0.4, `two right answers stay modest (${(skillMastery(lucky.skills.strong, now) * 100).toFixed(0)}%)`);

// storage and sync
{
  const v1 = { v: 1, skills: { weak: { theta: 0.8, n: 9, right: 6 } }, qs: { 'weak/1': { n: 2, wrong: true } }, recent: ['weak/1'], answered: 9, streak: 1 };
  const up = cleanMastery(v1, now)!;
  ok(!!up && up.v === 2 && up.skills.weak.n === 9 && up.epoch === 0, 'progress from the first (browser-only) version upgrades');
  ok(cleanMastery({ skills: 5 }) === null && cleanMastery('x') === null, 'junk is rejected');

  // phone and laptop practise different topics: the merge keeps both
  let phone = emptyMastery(now), laptop = emptyMastery(now);
  for (let i = 0; i < 6; i++) phone = recordAnswer(phone, 'weak', `weak/${i}`, 'medium', true, now + i);
  for (let i = 0; i < 4; i++) laptop = recordAnswer(laptop, 'strong', `strong/${i}`, 'easy', true, now + 100 + i);
  const both = mergeMastery(phone, laptop)!;
  ok(both.skills.weak?.n === 6 && both.skills.strong?.n === 4, 'phone and laptop progress add up topic by topic');
  ok(mergeMastery(resetMastery(now + 5000), both)!.answered === 0, 'a reset wins over older progress on another device');
  ok(mergeMastery(emptyMastery(now + 9999), phone)!.skills.weak.n === 6, 'a fresh, empty copy never wipes real progress');

  // through the real sync code: the phone uploads, the server merges, the laptop pulls
  const server0 = initialState();
  const phoneState = { ...server0, mastery: { ch7: phone } };
  const server1 = apply(server0, diff(server0, phoneState));
  ok(server1.mastery.ch7?.skills.weak.n === 6, 'sync carries Evaluate progress to the server');
  const laptopState = { ...server0, mastery: { ch7: laptop } };
  const server2 = apply(server1, diff(server0, laptopState));
  ok(server2.mastery.ch7?.skills.weak.n === 6 && server2.mastery.ch7?.skills.strong.n === 4, 'a second device merges instead of overwriting');
  ok(hydrate(JSON.parse(JSON.stringify(server2))).mastery.ch7?.answered === server2.mastery.ch7?.answered, 'it survives saving and loading');
  ok(merge(laptopState, phoneState).mastery.ch7?.skills.weak.n === 6, 'the no-base merge keeps it too');
}

if (fails) { console.error(`${fails} mastery check(s) failed`); process.exit(1); }
console.log('mastery model OK');

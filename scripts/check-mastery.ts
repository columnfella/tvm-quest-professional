// Checks the adaptive-practice model in lib/mastery.ts with a simulated student. Run: npm run test:math
import { emptyMastery, nextQuestion, overallMastery, recordAnswer, skillMastery, topicMix, type Skill } from '../lib/mastery.ts';

let fails = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

// deterministic random numbers
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const diffs = ['easy', 'medium', 'hard'];
const mk = (id: string, weight: number, n: number): Skill => ({ id, label: id, weight, keys: Array.from({ length: n }, (_, i) => `${id}/${i}`) });
const skills = [mk('strong', 6, 24), mk('weak', 7, 30), mk('tiny', 1, 5)];
const difficultyOf = (key: string) => diffs[Number(key.split('/')[1]) % 3];
// the student: very good at "strong", poor at "weak" (but learns a little every time)
const ability: Record<string, number> = { strong: 3, weak: -0.8, tiny: 0.5 };
const sig = (x: number) => 1 / (1 + Math.exp(-x));
const b = (d: string) => ({ easy: -1, medium: 0, hard: 1 }[d] ?? 0);

let st = emptyMastery();
ok(overallMastery(skills, st) === 0, 'starts at 0% mastery');
const first = new Set<string>();
for (let i = 0; i < 6; i++) { const nq = nextQuestion(skills, st, difficultyOf, rand)!; first.add(nq.skill.id); st = recordAnswer(st, nq.skill.id, nq.key, difficultyOf(nq.key), rand() < 0.5); }
ok(first.size === 3, 'warm-up covers every topic in the first 6 questions');

const picks: Record<string, number> = { strong: 0, weak: 0, tiny: 0 };
let lastKey = '';
let repeats = 0;
for (let i = 0; i < 300; i++) {
  const nq = nextQuestion(skills, st, difficultyOf, rand)!;
  if (nq.key === lastKey) repeats++;
  lastKey = nq.key;
  if (i < 120) picks[nq.skill.id]++;
  const right = rand() < sig(ability[nq.skill.id] - b(difficultyOf(nq.key)));
  st = recordAnswer(st, nq.skill.id, nq.key, difficultyOf(nq.key), right);
  if (nq.skill.id === 'weak') ability.weak += 0.02; // practice helps
}
ok(picks.weak > picks.strong * 1.5, `weak topic drawn far more often early on (weak ${picks.weak}, strong ${picks.strong})`);
ok(repeats === 0, 'never the same question twice in a row');
ok(skillMastery(st.skills.strong) > 0.8, `strong topic reaches mastery (${(skillMastery(st.skills.strong) * 100).toFixed(0)}%)`);
ok(skillMastery(st.skills.weak) > 0.5, `weak topic improves with practice (${(skillMastery(st.skills.weak) * 100).toFixed(0)}%)`);
const mix = topicMix(skills, st);
ok(Math.abs(Object.values(mix).reduce((a, x) => a + x, 0) - 1) < 1e-9, 'topic mix sums to 100%');
const o = overallMastery(skills, st);
ok(o > 0 && o < 1, `overall mastery is a weighted average (${(o * 100).toFixed(0)}%)`);
// two lucky answers can't look like mastery
let lucky = emptyMastery();
lucky = recordAnswer(lucky, 'strong', 'strong/2', 'hard', true);
lucky = recordAnswer(lucky, 'strong', 'strong/5', 'hard', true);
ok(skillMastery(lucky.skills.strong) < 0.4, `two right answers stay modest (${(skillMastery(lucky.skills.strong) * 100).toFixed(0)}%)`);

if (fails) { console.error(`${fails} mastery check(s) failed`); process.exit(1); }
console.log('mastery model OK');

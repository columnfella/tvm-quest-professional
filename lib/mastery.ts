// Adaptive practice ("Evaluate"): a small skill model per topic, pure functions only (no React, no storage).
//
// Model (an Elo / 1-parameter IRT update):
//   * every topic has a skill rating θ (starts at 0); every question has a difficulty b (easy −1, medium 0, hard +1)
//   * P(correct) = σ(θ − b). After an answer, θ += K·(result − P): beating a hard question moves you a lot,
//     missing an easy one costs a lot, the expected outcome barely moves you
//   * mastery = σ(θ − 1) · (1 − e^(−n/5)): the chance you'd get a HARD question right, scaled by how much evidence
//     there is (n answers), so two lucky answers can't show 80%
// Choosing the next question:
//   * warm-up: every topic gets 2 questions first, so the first picture covers everything
//   * then a topic is drawn with weight −ln(mastery) × importance: the weaker the topic, the more often it comes up
//     (a log curve: a topic at 10% is drawn ~4× as often as one at 60%), while mastered topics still appear now and then
//   * inside the topic, the question whose difficulty is closest to θ + 0.5 (a bit harder than your level), preferring
//     ones you missed before and avoiding the last few you saw

export type SkillState = { theta: number; n: number; right: number };
export type QuestionState = { n: number; wrong: boolean };
export type MasteryState = { v: 1; skills: Record<string, SkillState>; qs: Record<string, QuestionState>; recent: string[]; answered: number; streak: number };
export type Skill = { id: string; label: string; weight: number; keys: string[] };

export const MASTERED = 0.85;
const DIFF_B: Record<string, number> = { easy: -1, medium: 0, hard: 1 };
const sig = (x: number) => 1 / (1 + Math.exp(-x));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export const emptyMastery = (): MasteryState => ({ v: 1, skills: {}, qs: {}, recent: [], answered: 0, streak: 0 });
export const difficultyB = (difficulty: string) => DIFF_B[difficulty] ?? 0;

export function skillMastery(s: SkillState | undefined): number {
  if (!s || s.n === 0) return 0;
  return sig(s.theta - 1) * (1 - Math.exp(-s.n / 5));
}

/** Weighted average over topics, using each topic's importance (its share of the quiz). */
export function overallMastery(skills: Skill[], st: MasteryState): number {
  const total = skills.reduce((t, s) => t + s.weight, 0) || 1;
  return skills.reduce((t, s) => t + s.weight * skillMastery(st.skills[s.id]), 0) / total;
}

export function level(m: number): { label: string; tone: 'bad' | 'warn' | 'info' | 'good' } {
  if (m >= MASTERED) return { label: 'Mastered', tone: 'good' };
  if (m >= 0.6) return { label: 'Strong', tone: 'info' };
  if (m >= 0.3) return { label: 'Learning', tone: 'warn' };
  return { label: 'Weak', tone: 'bad' };
}

/** Records one answer and returns the new state (the input is not modified). */
export function recordAnswer(st: MasteryState, skillId: string, key: string, difficulty: string, correct: boolean): MasteryState {
  const s = st.skills[skillId] ?? { theta: 0, n: 0, right: 0 };
  const b = difficultyB(difficulty);
  const p = sig(s.theta - b);
  const k = Math.max(0.3, 0.7 - 0.012 * s.n); // big steps at first, steadier once there's evidence
  const theta = clamp(s.theta + k * ((correct ? 1 : 0) - p), -3, 5);
  const q = st.qs[key] ?? { n: 0, wrong: false };
  return {
    ...st,
    skills: { ...st.skills, [skillId]: { theta, n: s.n + 1, right: s.right + (correct ? 1 : 0) } },
    qs: { ...st.qs, [key]: { n: q.n + 1, wrong: !correct } },
    recent: [key, ...st.recent.filter((x) => x !== key)].slice(0, 12),
    answered: st.answered + 1,
    streak: correct ? st.streak + 1 : 0,
  };
}

/** How likely each topic is to be picked next (sums to 1). */
export function topicMix(skills: Skill[], st: MasteryState): Record<string, number> {
  const live = skills.filter((s) => s.keys.length);
  const warm = live.filter((s) => (st.skills[s.id]?.n ?? 0) < 2);
  const maxW = Math.max(...live.map((s) => s.weight), 1);
  const raw = (warm.length ? warm : live).map((s) => {
    const m = clamp(skillMastery(st.skills[s.id]), 0.03, 0.97);
    const importance = 0.55 + 0.45 * (s.weight / maxW);
    return [s.id, warm.length ? 1 : -Math.log(m) * importance + 0.04] as const;
  });
  const sum = raw.reduce((t, [, w]) => t + w, 0) || 1;
  return Object.fromEntries(live.map((s) => [s.id, (raw.find(([id]) => id === s.id)?.[1] ?? 0) / sum]));
}

/** Picks the next topic and question. `rand` is injectable for tests. */
export function nextQuestion(skills: Skill[], st: MasteryState, difficultyOf: (key: string) => string, rand: () => number = Math.random): { skill: Skill; key: string } | null {
  const mix = topicMix(skills, st);
  const live = skills.filter((s) => s.keys.length);
  if (!live.length) return null;
  let r = rand();
  let skill = live[live.length - 1];
  for (const s of live) { r -= mix[s.id] ?? 0; if (r <= 0) { skill = s; break; } }
  const theta = st.skills[skill.id]?.theta ?? 0;
  const target = clamp(theta + 0.5, -1, 1);
  let best = skill.keys[0], bestScore = Infinity;
  for (const key of skill.keys) {
    if (key === st.recent[0] && skill.keys.length > 1) continue; // never the same question twice in a row
    const q = st.qs[key];
    const recentIdx = st.recent.indexOf(key);
    const score =
      Math.abs(difficultyB(difficultyOf(key)) - target) +
      (recentIdx >= 0 ? 4 - recentIdx * 0.25 : 0) + // just seen: push back
      (q ? Math.min(q.n, 4) * 0.25 : 0) - // seen often: a little less likely
      (q?.wrong ? 0.6 : 0) + // missed last time: bring it back
      rand() * 0.5; // variety
    if (score < bestScore) { bestScore = score; best = key; }
  }
  return { skill, key: best };
}

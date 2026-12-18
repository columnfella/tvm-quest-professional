// Adaptive practice ("Evaluate"): a skill-and-memory model per topic. Pure functions only (no React, no storage):
// the state lives in GameState.mastery (lib/state.ts), so it syncs across devices with the rest of the progress.
//
// 1. Skill: a rating θ per topic with an uncertainty rd (an Elo / Glicko-style update).
//      every question has a difficulty b (easy −1, medium 0, hard +1); P(correct) = σ(θ − b)
//      after an answer θ += K·(result − P), with a bigger K while rd is high (little evidence yet)
//      rd shrinks with every answer and grows back slowly with time away (you may have changed)
// 2. Memory: a half-life h (days) per topic, as in spaced-repetition systems.
//      recall now = 2^(−days since last practice / h)
//      a right answer stretches h, more when recall had already dropped (the spacing effect); a wrong one shrinks it
// 3. Mastery shown = σ(θ − 1) · (1 − e^(−n/5)) · (0.8 + 0.2 · recall)
//      the chance you'd get a HARD question right, scaled by the evidence (n answers), and fading
//      when the topic hasn't been practised for a while (by up to 20%)
// Choosing the next question:
//   * warm-up: every topic gets 2 questions first
//   * then each topic gets a weight
//        importance × [(−ln(mastery) + 1.2 · (1 − recall) + 0.5 · rd) × 0.6^(times picked in the last 3) × ½ if mastered + a floor]
//     weak topics (−ln) and topics you're starting to forget (1 − recall) come up most, uncertain ones get explored
//     (rd), the same topic rarely comes up 3 times running, and a mastered topic keeps a small floor so it still
//     appears now and then for review
//   * inside the topic: a difficulty just above your level, missed questions brought back after a few others,
//     unseen ones preferred, never the same question twice in a row

export type SkillState = { theta: number; rd: number; n: number; right: number; last: number; half: number; lapses: number };
export type QuestionState = { n: number; wrong: boolean; due: number };
export type MasteryState = {
  v: 2;
  epoch: number; // when this progress started (a "Reset mastery" starts a new epoch, which wins any merge)
  updated: number; // last answer, ms
  answered: number;
  streak: number;
  skills: Record<string, SkillState>;
  qs: Record<string, QuestionState>; // due = the answer count at which a question may come back
  recent: string[]; // last question keys, newest first
  recentSkills: string[]; // last topic ids, newest first
};
export type Skill = { id: string; label: string; weight: number; keys: string[]; priority?: number };

export const MASTERED = 0.85;
const DAY = 86_400_000;
const DIFF_B: Record<string, number> = { easy: -1, medium: 0, hard: 1 };
const sig = (x: number) => 1 / (1 + Math.exp(-x));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Fresh progress. Epoch 0 merges with whatever another device has; only a reset (`resetMastery`) starts a new epoch. */
export const emptyMastery = (now = Date.now()): MasteryState => ({ v: 2, epoch: 0, updated: now, answered: 0, streak: 0, skills: {}, qs: {}, recent: [], recentSkills: [] });
/** "Reset mastery": a new epoch, so the reset wins over older progress on every device. */
export const resetMastery = (now = Date.now()): MasteryState => ({ ...emptyMastery(now), epoch: now });
export const difficultyB = (difficulty: string) => DIFF_B[difficulty] ?? 0;

const days = (s: SkillState, now: number) => Math.max(0, (now - s.last) / DAY);
/** Chance you still remember the topic now (1 right after practice, halving every `half` days). */
export const recall = (s: SkillState | undefined, now = Date.now()) => (s && s.n ? 2 ** (-days(s, now) / s.half) : 0);
/** Uncertainty about the skill rating: shrinks with answers, grows back slowly with time away. */
export const uncertainty = (s: SkillState | undefined, now = Date.now()) => (s ? Math.min(1, Math.sqrt(s.rd ** 2 + 0.02 * days(s, now))) : 1);

/** How well you know the topic right now (0–1). */
export function skillMastery(s: SkillState | undefined, now = Date.now()): number {
  if (!s || s.n === 0) return 0;
  return sig(s.theta - 1) * (1 - Math.exp(-s.n / 5)) * (0.8 + 0.2 * recall(s, now));
}

/** Weighted average over topics, using each topic's importance (its share of the quiz). */
export function overallMastery(skills: Skill[], st: MasteryState, now = Date.now()): number {
  const total = skills.reduce((t, s) => t + s.weight, 0) || 1;
  return skills.reduce((t, s) => t + s.weight * skillMastery(st.skills[s.id], now), 0) / total;
}

export function level(m: number): { label: string; tone: 'bad' | 'warn' | 'info' | 'good' } {
  if (m >= MASTERED) return { label: 'Mastered', tone: 'good' };
  if (m >= 0.6) return { label: 'Strong', tone: 'info' };
  if (m >= 0.3) return { label: 'Learning', tone: 'warn' };
  return { label: 'Weak', tone: 'bad' };
}

/** Records one answer and returns the new state (the input is not modified). */
export function recordAnswer(st: MasteryState, skillId: string, key: string, difficulty: string, correct: boolean, now = Date.now()): MasteryState {
  const prev = st.skills[skillId];
  const s: SkillState = prev ?? { theta: 0, rd: 1, n: 0, right: 0, last: now, half: 1, lapses: 0 };
  const rd0 = uncertainty(prev, now);
  const p = sig(s.theta - difficultyB(difficulty));
  const k = 0.3 + 0.5 * rd0; // big steps while uncertain, steadier with evidence
  const theta = clamp(s.theta + k * ((correct ? 1 : 0) - p), -3, 5);
  const r = prev ? recall(prev, now) : 0;
  const half = correct
    ? clamp(s.half * (1.03 + 2 * (1 - r)), 0.3, 90) // remembering after a gap counts most; cramming adds little (spacing effect)
    : clamp(s.half * 0.55, 0.3, 90);
  const q = st.qs[key];
  const due = st.answered + 1 + (correct ? (q?.wrong ? 12 : 25 + 10 * (q?.n ?? 0)) : 3); // a miss comes back after ~3 others
  return {
    ...st,
    updated: now,
    answered: st.answered + 1,
    streak: correct ? st.streak + 1 : 0,
    skills: { ...st.skills, [skillId]: { theta, rd: Math.max(0.15, rd0 * 0.9), n: s.n + 1, right: s.right + (correct ? 1 : 0), last: now, half, lapses: s.lapses + (correct ? 0 : 1) } },
    qs: { ...st.qs, [key]: { n: (q?.n ?? 0) + 1, wrong: !correct, due } },
    recent: [key, ...st.recent.filter((x) => x !== key)].slice(0, 12),
    recentSkills: [skillId, ...st.recentSkills].slice(0, 6),
  };
}

/** The ingredients of a topic's weight, for the panel and for tests. */
export function topicSignals(s: Skill, st: MasteryState, now = Date.now()) {
  const ss = st.skills[s.id];
  const m = skillMastery(ss, now);
  return { mastery: m, recall: recall(ss, now), rd: uncertainty(ss, now), due: !!ss && ss.n > 0 && recall(ss, now) < 0.6 };
}

/** How likely each topic is to be picked next (sums to 1). */
export function topicMix(skills: Skill[], st: MasteryState, now = Date.now()): Record<string, number> {
  const live = skills.filter((s) => s.keys.length);
  if (!live.length) return {};
  const warm = live.filter((s) => (st.skills[s.id]?.n ?? 0) < 2);
  const maxW = Math.max(...live.map((s) => s.weight), 1);
  const lastThree = st.recentSkills.slice(0, 3);
  const raw = live.map((s) => {
    if (warm.length) return warm.includes(s) ? 1 : 0;
    const { mastery, recall: r, rd } = topicSignals(s, st, now);
    const importance = (0.55 + 0.45 * (s.weight / maxW)) * (s.priority ?? 1); // priority: optional boost per topic
    const need = -Math.log(clamp(mastery, 0.03, 0.97)) + 1.2 * (1 - r) + 0.5 * rd;
    const damp = 0.6 ** lastThree.filter((id) => id === s.id).length;
    const mastered = mastery >= MASTERED;
    return importance * (need * damp * (mastered ? 0.5 : 1) + (mastered ? 0.05 : 0.1));
  });
  const sum = raw.reduce((t, w) => t + w, 0) || 1;
  return Object.fromEntries(live.map((s, i) => [s.id, raw[i] / sum]));
}

/** Picks the next topic and question. `rand` and `now` are injectable for tests. */
export function nextQuestion(skills: Skill[], st: MasteryState, difficultyOf: (key: string) => string, rand: () => number = Math.random, now = Date.now()): { skill: Skill; key: string } | null {
  const mix = topicMix(skills, st, now);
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
    const ri = st.recent.indexOf(key);
    const isDue = !q || q.due <= st.answered;
    const score =
      Math.abs(difficultyB(difficultyOf(key)) - target) +
      (ri >= 0 && ri < 3 ? 2.5 - ri * 0.6 : 0) + // seen a moment ago: push back (longer spacing comes from `due`)
      (isDue ? 0 : 1.2) + // not due yet: wait
      (q?.wrong && isDue ? -1.1 : 0) + // missed and due: bring it back
      (q ? Math.min(q.n, 4) * 0.2 : -0.3) + // unseen: a little preferred
      rand() * 0.5; // variety
    if (score < bestScore) { bestScore = score; best = key; }
  }
  return { skill, key: best };
}

// ---------- storage: validation, upgrades and merging (used by lib/state.ts for sync) ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const keys = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 200).slice(0, max) : []);

/** Turns a saved value (this version, the first browser-only version, or anything hostile) into a MasteryState. */
export function cleanMastery(v: unknown, now = Date.now()): MasteryState | null {
  if (!isObj(v) || !isObj(v.skills) || !isObj(v.qs)) return null;
  const v1 = v.v === 1; // first version: no time, uncertainty or memory yet
  const updated = num(v.updated, now, 0, now + DAY);
  const skills: Record<string, SkillState> = {};
  for (const [id, x] of Object.entries(v.skills).slice(0, 100)) {
    if (!isObj(x) || id.length > 200) continue;
    const n = Math.round(num(x.n, 0, 0, 1e6));
    skills[id] = {
      theta: num(x.theta, 0, -3, 5),
      rd: v1 ? Math.max(0.15, 0.9 ** n) : num(x.rd, 1, 0.15, 1),
      n,
      right: Math.round(num(x.right, 0, 0, n)),
      last: v1 ? updated : num(x.last, updated, 0, now + DAY),
      half: v1 ? clamp(1 + n / 10, 1, 4) : num(x.half, 1, 0.3, 90),
      lapses: Math.round(num(x.lapses, 0, 0, 1e6)),
    };
  }
  const answered = Math.round(num(v.answered, 0, 0, 1e7));
  const qs: Record<string, QuestionState> = {};
  for (const [k, x] of Object.entries(v.qs).slice(0, 3000)) {
    if (!isObj(x) || k.length > 200) continue;
    qs[k] = { n: Math.round(num(x.n, 0, 0, 1e6)), wrong: x.wrong === true, due: Math.round(num(x.due, answered, 0, 1e7)) };
  }
  return {
    v: 2,
    epoch: num(v.epoch, 0, 0, now + DAY),
    updated,
    answered,
    streak: Math.round(num(v.streak, 0, 0, 1e6)),
    skills,
    qs,
    recent: keys(v.recent, 12),
    recentSkills: keys(v.recentSkills, 6),
  };
}

/** A whole GameState.mastery map ({ chapterId: MasteryState }). */
export function cleanMasteryMap(v: unknown, now = Date.now()): Record<string, MasteryState> {
  const out: Record<string, MasteryState> = {};
  if (!isObj(v)) return out;
  for (const [ch, x] of Object.entries(v).slice(0, 100)) {
    const m = ch.length <= 200 ? cleanMastery(x, now) : null;
    if (m) out[ch] = m;
  }
  return out;
}

/**
 * Joins two copies of a chapter's mastery (two devices). A newer epoch (a reset) wins outright; otherwise every
 * topic and question keeps the copy with more practice, so work done on a phone and a laptop adds up topic by topic.
 */
export function mergeMastery(a: MasteryState | undefined, b: MasteryState | undefined): MasteryState | undefined {
  if (!a) return b;
  if (!b) return a;
  if (a.epoch !== b.epoch) return a.epoch > b.epoch ? a : b;
  const newer = b.updated >= a.updated ? b : a;
  const skills: Record<string, SkillState> = { ...a.skills };
  for (const [id, s] of Object.entries(b.skills)) {
    const o = skills[id];
    skills[id] = !o || s.n > o.n || (s.n === o.n && s.last > o.last) ? s : o;
  }
  const qs: Record<string, QuestionState> = { ...a.qs };
  for (const [k, q] of Object.entries(b.qs)) { const o = qs[k]; qs[k] = !o || q.n >= o.n ? q : o; }
  return { ...newer, answered: Math.max(a.answered, b.answered), skills, qs };
}

/** True when two copies hold the same progress (no need to sync). */
export const sameMastery = (a: MasteryState | undefined, b: MasteryState | undefined) =>
  !!a && !!b && a.epoch === b.epoch && a.updated === b.updated && a.answered === b.answered;

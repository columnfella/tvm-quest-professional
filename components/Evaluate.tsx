'use client';
// Evaluate: endless adaptive practice. Questions are drawn across every topic, then more and more from the topics you
// miss, at a difficulty just above your level, with a live mastery percentage per topic and overall (lib/mastery.ts).
import { BookOpen, Calculator, ChevronDown, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shuffle, useChapterQuestions, useCourse, type Chapter, type Question } from '@/lib/course';
import { MASTERED, emptyMastery, level, nextQuestion, overallMastery, recordAnswer, resetMastery, skillMastery, topicMix, topicSignals, type MasteryState, type Skill } from '@/lib/mastery';
import { completeDay, type Game } from '@/lib/store';
import { Bar, Btn, Modal, QText } from './ui';

const LETTERS = 'ABCDEFGHIJ'.split('');
const FIXED_ORDER = /(statements?\s+[a-e]|[a-e]\s+and\s+[a-e]|all of the|none of the|above|both\s+[a-e])/i;
const canShuffle = (q: Question) =>
  q.shuffle !== false && !(q.choices.length === 2 && q.choices.every((c) => /^(true|false)$/i.test(c))) && !q.choices.some((c) => FIXED_ORDER.test(c));
const pct = (x: number) => `${Math.round(x * 100)}%`;
const TONE_COLOR = { bad: 'var(--red)', warn: 'var(--orange)', info: 'var(--cyan)', good: 'var(--green)' } as const;

/** The topics Evaluate balances: the chapter's exam blueprint when it has one, otherwise its question sections. */
export function evaluateSkills(chapter: Chapter): Skill[] {
  if (chapter.exam) return chapter.exam.groups.map((g) => ({ id: g.label, label: g.label, weight: g.count, keys: g.keys }));
  return chapter.sections
    .filter((s) => s.lessons.some((l) => l.kind === 'quiz'))
    .map((s) => { const keys = s.lessons.flatMap((l) => l.questionKeys); return { id: s.id, label: s.name, weight: keys.length, keys }; });
}

export default function EvaluateLoader(props: { g: Game; chapter: Chapter; onExit: () => void; openCalc?: () => void }) {
  const { questions, error, retry } = useChapterQuestions(props.chapter.id);
  if (questions) return <Evaluate {...props} questions={questions} />;
  return (
    <div className="onboard">
      <div className="center-col">
        {error ? (
          <>
            <p>Couldn&apos;t load the questions. Check your connection.</p>
            <Btn variant="primary" onClick={retry}>Try again</Btn>
            <button className="link-btn" onClick={props.onExit}>Back</button>
          </>
        ) : (
          <p className="muted">Loading your mastery…</p>
        )}
      </div>
    </div>
  );
}

function Evaluate({ g, chapter, questions, onExit, openCalc }: { g: Game; chapter: Chapter; questions: Record<string, Question>; onExit: () => void; openCalc?: () => void }) {
  const course = useCourse();
  const skills = useMemo(() => evaluateSkills(chapter).map((s) => ({ ...s, keys: s.keys.filter((k) => questions[k]) })).filter((s) => s.keys.length), [chapter, questions]);
  // progress lives in the account (GameState.mastery), so it follows you to every signed-in device
  const st: MasteryState = g.state.mastery[chapter.id] ?? emptyMastery();
  const setSt = useCallback((m: MasteryState) => g.update((s) => ({ ...s, mastery: { ...s.mastery, [chapter.id]: m } })), [g, chapter.id]);
  const difficultyOf = useCallback((k: string) => questions[k]?.difficulty ?? 'medium', [questions]);
  const pickNext = useCallback((s: MasteryState) => {
    const nq = nextQuestion(skills, s, difficultyOf);
    if (!nq) return null;
    const q = questions[nq.key];
    const idx = q.choices.map((_, i) => i);
    return { ...nq, order: canShuffle(q) ? shuffle(idx) : idx };
  }, [skills, difficultyOf, questions]);
  const [cur, setCur] = useState(() => pickNext(st));
  const [sel, setSel] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [delta, setDelta] = useState<{ skill: number; overall: number; mastered: boolean } | null>(null);
  const [showSol, setShowSol] = useState(false);
  const [askReset, setAskReset] = useState(false);
  const acted = useRef('');

  const overall = overallMastery(skills, st);
  const mix = topicMix(skills, st);
  const q = cur ? questions[cur.key] : null;

  const check = useCallback(() => {
    if (!cur || !q || sel === null || status !== 'idle' || acted.current === `c${st.answered}`) return;
    acted.current = `c${st.answered}`;
    const ok = sel === q.answer;
    const before = skillMastery(st.skills[cur.skill.id]);
    const next = recordAnswer(st, cur.skill.id, cur.key, q.difficulty, ok);
    const after = skillMastery(next.skills[cur.skill.id]);
    setDelta({ skill: after - before, overall: overallMastery(skills, next) - overall, mastered: before < MASTERED && after >= MASTERED });
    setStatus(ok ? 'correct' : 'wrong');
    const xp = ok ? course.diff(q.difficulty).xp : 0;
    g.update((s) => completeDay({
      ...s,
      mastery: { ...s.mastery, [chapter.id]: next },
      xp: s.xp + xp,
      todayXp: s.todayXp + xp,
      missed: ok ? s.missed.filter((k) => k !== cur.key) : s.missed.includes(cur.key) ? s.missed : [...s.missed, cur.key],
      stats: { ...s.stats, correct: s.stats.correct + (ok ? 1 : 0), answered: s.stats.answered + 1 },
    }));
  }, [cur, q, sel, status, st, skills, overall, course, g, chapter.id]);

  const next = useCallback(() => {
    if (status === 'idle' || acted.current === `n${st.answered}`) return;
    acted.current = `n${st.answered}`;
    setCur(pickNext(st));
    setSel(null);
    setStatus('idle');
    setDelta(null);
    setShowSol(false);
    window.scrollTo({ top: 0 });
  }, [status, st, pickNext]);

  const reset = () => {
    const fresh = resetMastery();
    setSt(fresh);
    setCur(pickNext(fresh));
    setSel(null); setStatus('idle'); setDelta(null); setShowSol(false); setAskReset(false);
  };

  // keyboard: 1–9 choose, Enter check / next
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || askReset) return;
      const n = parseInt(e.key, 10);
      if (cur && status === 'idle' && n >= 1 && n <= cur.order.length) setSel(cur.order[n - 1]);
      if (e.key === 'Enter' && !e.repeat && tag !== 'BUTTON') { e.preventDefault(); if (status === 'idle') check(); else next(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cur, status, check, next, askReset]);

  if (!cur || !q) {
    return (
      <div className="onboard"><div className="center-col"><p>No questions to evaluate in this chapter yet.</p><Btn variant="primary" onClick={onExit}>Back</Btn></div></div>
    );
  }

  const sm = skillMastery(st.skills[cur.skill.id]);
  const weakest = [...skills].sort((a, b) => skillMastery(st.skills[a.id]) - skillMastery(st.skills[b.id]))[0];
  const warm = skills.some((s) => (st.skills[s.id]?.n ?? 0) < 2);
  const diff = course.diff(q.difficulty);

  return (
    <div className={`lesson eval ${status}`}>
      <div className="lesson-top">
        <button className="icon-btn" onClick={onExit} aria-label="Leave Evaluate"><X size={22} /></button>
        <div className="exam-title">
          <small>{chapter.title} · Evaluate</small>
          <Bar value={overall} color="var(--green)" />
        </div>
        <span className="eval-overall" title="Overall mastery">
          <b>{pct(overall)}</b>
          <small>mastery</small>
        </span>
      </div>

      <div className="eval-grid">
        <div className="eval-q">
          <div className="q-meta">
            <span className="pill" style={{ ['--c' as string]: diff.color }}>{diff.label}</span>
            <span className="pill ghost">{cur.skill.label}</span>
            {q.source && <span className="pill ghost">{q.source}</span>}
            <span className="pill ghost eval-why">{warm ? 'Warm-up: covering every topic' : cur.skill.id === weakest?.id ? 'Your weakest topic' : `${pct(mix[cur.skill.id] ?? 0)} of picks right now`}</span>
          </div>
          <div key={cur.key + st.answered}>
            <div className="q-stem"><QText text={q.question} /></div>
            <div className="options">
              {cur.order.map((i, d) => {
                const state = status === 'idle' ? (sel === i ? 'sel' : '') : i === q.answer ? 'right' : sel === i ? 'bad' : 'dim';
                return (
                  <button key={i} className={`opt ${state}`} disabled={status !== 'idle'} onClick={() => setSel(i)}>
                    <span className="opt-key">{LETTERS[d]}</span>
                    <span className="opt-text">{q.choices[i]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <aside className="eval-panel" aria-label="Mastery by topic">
          <div className="eval-panel-head">
            <b>Mastery by topic</b>
            <small>{st.answered} answered{st.streak >= 3 ? ` · ${st.streak} in a row` : ''}</small>
          </div>
          <ul className="eval-skills">
            {skills.map((s) => {
              const m = skillMastery(st.skills[s.id]);
              const lv = level(m);
              const ss = st.skills[s.id];
              const due = topicSignals(s, st).due;
              return (
                <li key={s.id} className={`eval-skill ${s.id === cur.skill.id ? 'cur' : ''}`}>
                  <div className="eval-skill-row">
                    <span className="eval-skill-name">{s.label}</span>
                    {due && <span className="eval-lv due" title="You haven’t practised this for a while: it will come up more until you review it">Review due</span>}
                    <span className={`eval-lv ${lv.tone}`}>{lv.label}</span>
                    <b>{pct(m)}</b>
                  </div>
                  <Bar value={m} color={TONE_COLOR[lv.tone]} height={6} />
                  <small>{ss ? `${ss.right}/${ss.n} right` : 'Not started'}</small>
                </li>
              );
            })}
          </ul>
          <div className="eval-mix">
            <small>Question mix right now</small>
            <div className="eval-mix-bar" role="img" aria-label={skills.map((s) => `${s.label} ${pct(mix[s.id] ?? 0)}`).join(', ')}>
              {skills.map((s, i) => (
                <span key={s.id} style={{ width: `${(mix[s.id] ?? 0) * 100}%`, background: `var(--mix-${i % 6})` }} title={`${s.label}: ${pct(mix[s.id] ?? 0)}`} />
              ))}
            </div>
            <div className="eval-mix-legend">
              {skills.map((s, i) => <span key={s.id}><i style={{ background: `var(--mix-${i % 6})` }} />{s.label} {pct(mix[s.id] ?? 0)}</span>)}
            </div>
          </div>
          <p className="eval-note">Weak topics and topics you&apos;re starting to forget come up more often, at a level just above yours; mastered ones still come back now and then for review. A topic counts as mastered at {pct(MASTERED)}: the chance you&apos;d get a hard question on it right.</p>
          <p className="eval-saved">Saved to your account: pick up where you left off on any device.</p>
          <button className="link-btn eval-reset" onClick={() => setAskReset(true)}><RotateCcw size={14} /> Reset mastery</button>
        </aside>
      </div>

      <footer className={`lesson-foot ${status}`}>
        <div className="foot-inner">
          {status === 'idle' ? (
            <>
              <div className="foot-tools">
                {course.calculator && chapter.calculator && openCalc && (
                  <Btn variant="secondary" onClick={openCalc} title="Basic and financial calculator"><Calculator size={16} /> Calculator</Btn>
                )}
              </div>
              <Btn variant="primary" disabled={sel === null} onClick={check} className="check-btn">Check</Btn>
            </>
          ) : (
            <div className="verdict">
              <div className="verdict-row">
                <div className="verdict-msg">
                  <div>
                    <h3>{delta?.mastered ? `${cur.skill.label} mastered!` : status === 'correct' ? 'Correct' : 'Not quite'}</h3>
                    {status === 'wrong' && <p>Correct answer: <b>{LETTERS[cur.order.indexOf(q.answer)]}. {q.choices[q.answer]}</b></p>}
                    {delta && (
                      <p className="eval-delta">
                        <span className={delta.skill >= 0 ? 'up' : 'down'}>{delta.skill >= 0 ? '▲' : '▼'} {Math.abs(Math.round(delta.skill * 100))}% {cur.skill.label}</span>
                        <span className={delta.overall >= 0 ? 'up' : 'down'}>{delta.overall >= 0 ? '▲' : '▼'} {Math.abs(Math.round(delta.overall * 1000) / 10)}% overall</span>
                        <span className="muted">now {pct(sm)}</span>
                      </p>
                    )}
                  </div>
                </div>
                <Btn variant={status === 'correct' ? 'primary' : 'danger'} onClick={next} className="check-btn">Next question</Btn>
              </div>
              {q.explanation && (
                <button className="sol-toggle" onClick={() => setShowSol((v) => !v)} aria-expanded={showSol}>
                  <BookOpen size={14} /> {showSol ? 'Hide' : 'Show'} the explanation <ChevronDown size={14} style={{ transform: showSol ? 'rotate(180deg)' : undefined }} />
                </button>
              )}
              {showSol && <pre className="solution">{q.explanation}</pre>}
            </div>
          )}
        </div>
      </footer>

      <Modal open={askReset} onClose={() => setAskReset(false)} title="Reset your mastery?">
        <div className="center-col">
          <p>This sets every topic back to 0% and starts a new warm-up. Your XP and badges stay.</p>
          <Btn variant="danger" block onClick={reset}>Reset mastery</Btn>
          <Btn variant="ghost" block onClick={() => setAskReset(false)}>Keep my progress</Btn>
        </div>
      </Modal>
    </div>
  );
}

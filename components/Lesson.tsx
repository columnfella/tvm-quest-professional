'use client';
import { AnimatePresence, m } from 'framer-motion';
import { BookOpen, Calculator, Check, ChevronDown, Lightbulb, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shuffle, useCourse, type Lesson as L, type Question } from '@/lib/course';
import type { Game } from '@/lib/store';
import { Bar, Btn, Modal, QText, Rich } from './ui';

type G = Game;
export type LessonResult = { correctFirst: number; total: number; ms: number; mistakes: number; kind: 'quiz' | 'match' };

const LETTERS = 'ABCDEFGHIJ'.split('');

/** Choices that reference other choices by letter ("Statements a and c", "All of the above") or True/False keep their order. */
const FIXED_ORDER = /(statements?\s+[a-e]\b|\b[a-e]\s+and\s+[a-e]\b|all of the|none of the|above|both\s+[a-e]\b)/i;
function canShuffle(q: Question) {
  if (q.shuffle === false) return false;
  if (q.choices.length === 2 && q.choices.every((c) => /^(true|false)$/i.test(c))) return false;
  return !q.choices.some((c) => FIXED_ORDER.test(c));
}

export default function Lesson({ g, lesson, questions, onExit, onFinish, openCalc }: { g: G; lesson: L; questions: Record<string, Question>; onExit: () => void; onFinish: (r: LessonResult) => void; openCalc: () => void }) {
  const course = useCourse();
  const [queue, setQueue] = useState<string[]>(() => [...lesson.questionKeys]);
  const [pos, setPos] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [missed, setMissed] = useState<Set<string>>(new Set());
  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [showSol, setShowSol] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [quitAsk, setQuitAsk] = useState(false);
  const t0 = useRef(Date.now());
  const acted = useRef(''); // guards against double-firing (Enter + click, fast double clicks)

  const qid = queue[pos];
  const q = questions[qid];
  const total = lesson.questionKeys.length;
  const progress = solved.size / total;
  const isRetry = pos >= total; // re-queued after a miss
  const hint = useMemo(() => course.hintFor(q), [q, course]);
  const diff = course.diff(q.difficulty);
  // display order of the choices (indices into q.choices), reshuffled each time a question is shown
  const order = useMemo(() => {
    const idx = q.choices.map((_, i) => i);
    return canShuffle(q) ? shuffle(idx) : idx;
  }, [q, pos]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = useCallback(() => {
    if (sel === null || status !== 'idle' || acted.current === `c${pos}`) return;
    acted.current = `c${pos}`;
    const ok = sel === q.answer;
    if (ok) {
      setStatus('correct');
      setSolved((s) => new Set(s).add(qid));
      g.update((s) => ({
        ...s,
        missed: isRetry ? s.missed : s.missed.filter((k) => k !== qid),
        stats: { ...s.stats, correct: s.stats.correct + 1, answered: s.stats.answered + 1 },
      }));
    } else {
      setStatus('wrong');
      setMissed((m) => new Set(m).add(qid));
      setQueue((qq) => [...qq, qid]);
      g.update((s) => ({
        ...s,
        missed: s.missed.includes(qid) ? s.missed : [...s.missed, qid],
        stats: { ...s.stats, answered: s.stats.answered + 1 },
      }));
    }
  }, [sel, status, q, isRetry, qid, g, pos]);

  const next = useCallback(() => {
    if (status === 'idle' || acted.current === `n${pos}`) return;
    acted.current = `n${pos}`;
    if (pos + 1 >= queue.length) {
      onFinish({ correctFirst: total - missed.size, total, ms: Date.now() - t0.current, mistakes: queue.length - total, kind: 'quiz' });
      return;
    }
    setPos(pos + 1);
    setSel(null);
    setStatus('idle');
    setShowSol(false);
    setHintOpen(false);
  }, [status, pos, queue.length, total, missed.size, onFinish]);

  // keyboard: 1–5 choose, Enter check/continue
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const n = parseInt(e.key, 10);
      if (status === 'idle' && n >= 1 && n <= order.length) setSel(order[n - 1]);
      if (e.key === 'Enter' && !e.repeat) {
        if (tag === 'BUTTON') return; // the focused button's own click handles it
        e.preventDefault();
        if (status === 'idle') check(); else next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, check, next, order]);

  return (
    <div className={`lesson ${status}`}>
      <div className="lesson-top">
        <button className="icon-btn" onClick={() => setQuitAsk(true)} aria-label="Exit"><X size={18} /></button>
        <div className="lesson-title">
          <small>{lesson.title}</small>
          <Bar value={progress} />
        </div>
        <span className="lesson-count" title="Questions answered correctly">{solved.size} / {total}</span>
      </div>

      <div className="lesson-body">
        <div className="q-meta">
          <span className="pill" style={{ ['--c' as string]: diff.color }}>{diff.label}</span>
          <span className="pill ghost">{q.topic}</span>
          {q.source && <span className="pill ghost">{q.source}</span>}
          {isRetry && <span className="pill ghost" title="You answered this one incorrectly earlier in the set">Retry · missed earlier</span>}
        </div>

        <div key={qid + pos}>
          <div className="q-stem">
            <QText text={q.question} />
          </div>

          <div className="options">
            {order.map((i, d) => {
              const o = q.choices[i];
              const state = status === 'idle' ? (sel === i ? 'sel' : '') : i === q.answer ? 'right' : sel === i ? 'bad' : 'dim';
              return (
                <button key={i} className={`opt ${state}`} disabled={status !== 'idle'} onClick={() => setSel(i)}>
                  <span className="opt-key">{LETTERS[d]}</span>
                  <span className="opt-text">{o}</span>
                </button>
              );
            })}
          </div>
        </div>

        {hintOpen && hint && (
          <div className="hint-card">
            <Lightbulb size={18} />
            <div>
              <b>{hint.title}</b>
              {hint.lines.map((l, i) => <div key={i} className="formula"><Rich text={l} /></div>)}
            </div>
          </div>
        )}
      </div>

      <footer className={`lesson-foot ${status}`}>
        <div className="foot-inner">
          {status === 'idle' ? (
            <>
              <div className="foot-tools">
                {hint && (
                  <Btn variant="secondary" onClick={() => setHintOpen((o) => !o)} aria-expanded={hintOpen}>
                    <Lightbulb size={16} /> {hintOpen ? 'Hide formula' : 'Show formula'}
                  </Btn>
                )}
                {course.calculator && (
                  <Btn variant="secondary" onClick={openCalc} title="Basic and financial calculator"><Calculator size={16} /> Calculator</Btn>
                )}
              </div>
              <Btn variant="primary" disabled={sel === null} onClick={check} className="check-btn">Check answer</Btn>
            </>
          ) : (
            <div className="verdict">
              <div className="verdict-row">
                <div className="verdict-msg">
                  <span className={`verdict-icon ${status}`}>{status === 'correct' ? <Check size={18} strokeWidth={3} /> : <X size={18} strokeWidth={3} />}</span>
                  <div>
                    <h3>{status === 'correct' ? 'Correct' : 'Incorrect'}</h3>
                    {status === 'wrong' && (
                      <p>Correct answer: <b>{LETTERS[order.indexOf(q.answer)]}. {q.choices[q.answer]}</b>. This question will be repeated at the end.</p>
                    )}
                  </div>
                </div>
                <Btn variant="primary" onClick={next} className="check-btn">Continue</Btn>
              </div>
              {q.explanation && (
                <button className="sol-toggle" onClick={() => setShowSol((v) => !v)} aria-expanded={showSol}>
                  <BookOpen size={14} /> {showSol ? 'Hide' : 'Show'} explanation <ChevronDown size={14} style={{ transform: showSol ? 'rotate(180deg)' : undefined }} />
                </button>
              )}
              <AnimatePresence>
                {showSol && (
                  <m.pre className="solution" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                    {q.explanation}
                  </m.pre>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </footer>

      <Modal open={quitAsk} onClose={() => setQuitAsk(false)} title="Exit this set?">
        <div className="stack">
          <p>Your answers so far count toward your statistics, but the set won&apos;t be marked as complete.</p>
          <div className="btn-row">
            <Btn variant="ghost" onClick={onExit}>Exit</Btn>
            <Btn variant="primary" onClick={() => setQuitAsk(false)}>Continue working</Btn>
          </div>
        </div>
      </Modal>
    </div>
  );
}

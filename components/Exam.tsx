'use client';
// Exam mode: a random paper drawn from the chapter's exam blueprint (`exam.groups` in the chapter file), answered
// with no feedback, then marked all at once with a per-topic breakdown and a full answer review.
import { BookOpen, Calculator, ChevronDown, ChevronLeft, ChevronRight, Clock, Flag, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shuffle, useChapterQuestions, useCourse, type Chapter, type Question } from '@/lib/course';
import { completeDay, type Game } from '@/lib/store';
import { Bar, Btn, Modal, QText } from './ui';

const LETTERS = 'ABCDEFGHIJ'.split('');
/** Choices that refer to other choices by letter, or True/False, keep their order (same rule as lessons). */
const FIXED_ORDER = /(statements?\s+[a-e]|[a-e]\s+and\s+[a-e]|all of the|none of the|above|both\s+[a-e])/i;
const canShuffle = (q: Question) =>
  q.shuffle !== false && !(q.choices.length === 2 && q.choices.every((c) => /^(true|false)$/i.test(c))) && !q.choices.some((c) => FIXED_ORDER.test(c));

type Item = { key: string; group: string; order: number[] };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

/** One random paper: `count` questions from each group, groups in blueprint order, no question twice. */
function drawPaper(chapter: Chapter, questions: Record<string, Question>): Item[] {
  const used = new Set<string>();
  return (chapter.exam?.groups ?? []).flatMap((g) => {
    const picks = shuffle(g.keys.filter((k) => questions[k] && !used.has(k))).slice(0, g.count);
    picks.forEach((k) => used.add(k));
    return picks.map((key) => {
      const q = questions[key];
      const idx = q.choices.map((_, i) => i);
      return { key, group: g.label, order: canShuffle(q) ? shuffle(idx) : idx };
    });
  });
}

export default function ExamLoader(props: { g: Game; chapter: Chapter; onExit: () => void; openCalc?: () => void }) {
  const { questions, error, retry } = useChapterQuestions(props.chapter.id);
  const [round, setRound] = useState(0);
  if (questions) return <Exam key={round} {...props} questions={questions} onRestart={() => { setRound((r) => r + 1); window.scrollTo({ top: 0 }); }} />;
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
          <p className="muted">Building your exam…</p>
        )}
      </div>
    </div>
  );
}

function Exam({ g, chapter, questions, onExit, onRestart, openCalc }: { g: Game; chapter: Chapter; questions: Record<string, Question>; onExit: () => void; onRestart: () => void; openCalc?: () => void }) {
  const course = useCourse();
  const exam = chapter.exam!;
  const [items] = useState(() => drawPaper(chapter, questions));
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flags, setFlags] = useState<Set<string>>(new Set());
  const [pos, setPos] = useState(0);
  const [done, setDone] = useState(false);
  const [ask, setAsk] = useState<null | 'submit' | 'quit'>(null);
  const [now, setNow] = useState(() => Date.now());
  const t0 = useRef(Date.now());
  const tEnd = useRef<number | null>(null);
  const limit = exam.minutes * 60;

  const elapsed = Math.floor(((tEnd.current ?? now) - t0.current) / 1000);
  const answered = items.filter((it) => answers[it.key] !== undefined).length;

  const submit = useCallback(() => {
    if (tEnd.current !== null) return;
    tEnd.current = Date.now();
    setAsk(null);
    setDone(true);
    window.scrollTo({ top: 0 });
    const right = items.filter((it) => answers[it.key] === questions[it.key].answer).map((it) => it.key);
    const wrong = items.filter((it) => !right.includes(it.key)).map((it) => it.key);
    const xp = right.reduce((sum, k) => sum + course.diff(questions[k].difficulty).xp, 0);
    g.update((s) => completeDay({
      ...s,
      xp: s.xp + xp,
      todayXp: s.todayXp + xp,
      missed: [...s.missed.filter((k) => !right.includes(k)), ...wrong.filter((k) => !s.missed.includes(k))],
      stats: { ...s.stats, correct: s.stats.correct + right.length, answered: s.stats.answered + items.length },
    }));
  }, [items, answers, questions, course, g]);

  // the clock: counts up, or down to an automatic submit when the exam has a time limit
  useEffect(() => {
    if (done) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [done]);
  useEffect(() => { if (!done && limit > 0 && elapsed >= limit) submit(); }, [done, limit, elapsed, submit]);

  const it = items[pos];
  const q = it ? questions[it.key] : null;
  const choose = useCallback((i: number) => { if (it) setAnswers((a) => ({ ...a, [it.key]: i })); }, [it]);
  const goTo = useCallback((i: number) => { setPos(Math.max(0, Math.min(items.length - 1, i))); }, [items.length]);

  // keyboard: 1–9 pick a choice, ←/→ move between questions
  useEffect(() => {
    if (done || ask) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const n = parseInt(e.key, 10);
      if (it && n >= 1 && n <= it.order.length) choose(it.order[n - 1]);
      if (e.key === 'ArrowRight') goTo(pos + 1);
      if (e.key === 'ArrowLeft') goTo(pos - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done, ask, it, pos, choose, goTo]);

  if (!items.length || !q || !it) {
    return (
      <div className="onboard">
        <div className="center-col">
          <p>This chapter has no exam questions yet.</p>
          <Btn variant="primary" onClick={onExit}>Back</Btn>
        </div>
      </div>
    );
  }

  if (done) return <Review items={items} answers={answers} questions={questions} chapter={chapter} secs={elapsed} onExit={onExit} onRestart={onRestart} />;

  const left = limit > 0 ? limit - elapsed : null;
  const last = pos === items.length - 1;
  const flagged = flags.has(it.key);

  return (
    <div className="lesson exam">
      <div className="lesson-top">
        <button className="icon-btn" onClick={() => setAsk('quit')} aria-label="Leave the exam"><X size={22} /></button>
        <div className="exam-title">
          <small>{chapter.title} · {exam.title}</small>
          <Bar value={answered / items.length} />
        </div>
        <span className={`exam-clock ${left !== null && left <= 60 ? 'low' : ''}`} title={left !== null ? 'Time left' : 'Time elapsed'}>
          <Clock size={16} /> {clock(left ?? elapsed)}
        </span>
      </div>

      <div className="lesson-body">
        <nav className="exam-nav" aria-label="Questions">
          {items.map((x, i) => (
            <button
              key={x.key}
              className={`exam-dot ${i === pos ? 'cur' : ''} ${answers[x.key] !== undefined ? 'done' : ''} ${flags.has(x.key) ? 'flag' : ''}`}
              onClick={() => goTo(i)}
              aria-label={`Question ${i + 1}${answers[x.key] !== undefined ? ', answered' : ''}${flags.has(x.key) ? ', flagged' : ''}`}
              aria-current={i === pos}
            >
              {i + 1}
            </button>
          ))}
        </nav>

        <div className="q-meta">
          <span className="pill ghost">Question {pos + 1} of {items.length}</span>
          <span className="pill ghost">{it.group}</span>
          {q.source && <span className="pill ghost">{q.source}</span>}
        </div>

        <div key={it.key}>
          <div className="q-stem">
            <QText text={q.question} />
          </div>
          <div className="options">
            {it.order.map((i, d) => (
              <button key={i} className={`opt ${answers[it.key] === i ? 'sel' : ''}`} onClick={() => choose(i)} aria-pressed={answers[it.key] === i}>
                <span className="opt-key">{LETTERS[d]}</span>
                <span className="opt-text">{q.choices[i]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <footer className="lesson-foot">
        <div className="foot-inner">
          <div className="foot-tools">
            <Btn variant="secondary" onClick={() => goTo(pos - 1)} disabled={pos === 0} aria-label="Previous question"><ChevronLeft size={18} /></Btn>
            <Btn variant="secondary" onClick={() => setFlags((f) => { const n = new Set(f); if (n.has(it.key)) n.delete(it.key); else n.add(it.key); return n; })} aria-pressed={flagged} title="Mark this question to come back to it">
              <Flag size={16} /> {flagged ? 'Flagged' : 'Flag'}
            </Btn>
            {course.calculator && chapter.calculator && openCalc && (
              <Btn variant="secondary" onClick={openCalc} title="Basic and financial calculator"><Calculator size={16} /> Calculator</Btn>
            )}
          </div>
          {last ? (
            <Btn variant="primary" className="check-btn" onClick={() => setAsk('submit')}>Submit exam</Btn>
          ) : (
            <Btn variant="primary" className="check-btn" onClick={() => goTo(pos + 1)}>Next <ChevronRight size={18} /></Btn>
          )}
        </div>
      </footer>

      <Modal open={ask === 'submit'} onClose={() => setAsk(null)} title="Submit the exam?">
        <div className="center-col">
          <p>
            You answered <b>{answered} of {items.length}</b> questions.
            {answered < items.length && ' Unanswered questions count as wrong.'}
            {flags.size > 0 && ` ${flags.size} ${flags.size === 1 ? 'question is' : 'questions are'} still flagged.`}
          </p>
          <Btn variant="primary" block onClick={submit}>Submit and see my score</Btn>
          <Btn variant="ghost" block onClick={() => setAsk(null)}>Keep working</Btn>
        </div>
      </Modal>
      <Modal open={ask === 'quit'} onClose={() => setAsk(null)} title="Leave the exam?">
        <div className="center-col">
          <p>Your answers won&apos;t be saved or marked.</p>
          <Btn variant="primary" block onClick={() => setAsk(null)}>Keep going</Btn>
          <Btn variant="ghost" block onClick={onExit}>Leave</Btn>
        </div>
      </Modal>
    </div>
  );
}

function Review({ items, answers, questions, chapter, secs, onExit, onRestart }: { items: Item[]; answers: Record<string, number>; questions: Record<string, Question>; chapter: Chapter; secs: number; onExit: () => void; onRestart: () => void }) {
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const ok = (it: Item) => answers[it.key] === questions[it.key].answer;
  const score = items.filter(ok).length;
  const pct = Math.round((score / items.length) * 100);
  const groups = useMemo(() => {
    const m = new Map<string, { right: number; total: number }>();
    for (const it of items) {
      const g = m.get(it.group) ?? { right: 0, total: 0 };
      g.total++;
      if (ok(it)) g.right++;
      m.set(it.group, g);
    }
    return [...m];
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="exam-review">
      <section className="exam-score">
        <small>{chapter.title} · {chapter.exam?.title}</small>
        <h1>{score} / {items.length}</h1>
        <p className={`exam-pct ${pct >= 70 ? 'good' : 'bad'}`}>{pct}%</p>
        <p className="muted">Time: {clock(secs)} · Wrong answers were added to Review mistakes.</p>
        <div className="exam-groups">
          {groups.map(([label, g]) => (
            <div key={label} className="exam-group">
              <span>{label}</span>
              <Bar value={g.right / g.total} color={g.right === g.total ? 'var(--ex-good)' : g.right === 0 ? 'var(--ex-bad)' : undefined} />
              <b>{g.right}/{g.total}</b>
            </div>
          ))}
        </div>
        <div className="exam-actions">
          <Btn variant="primary" onClick={onRestart}><RotateCcw size={16} /> New exam</Btn>
          <Btn variant="secondary" onClick={onExit}>Back to the chapter</Btn>
        </div>
      </section>

      <div className="exam-review-head">
        <h2>Answers</h2>
        <label className="exam-toggle">
          <input type="checkbox" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} /> Only show the ones I missed
        </label>
      </div>

      {items.map((it, n) => {
        const q = questions[it.key];
        const mine = answers[it.key];
        const right = ok(it);
        if (onlyWrong && right) return null;
        const show = open.has(it.key);
        return (
          <article key={it.key} className={`exam-item ${right ? 'good' : 'bad'}`}>
            <div className="q-meta">
              <span className={`pill exam-mark ${right ? 'good' : 'bad'}`}>{n + 1} · {right ? 'Correct' : mine === undefined ? 'Not answered' : 'Wrong'}</span>
              <span className="pill ghost">{it.group}</span>
              {q.source && <span className="pill ghost">{q.source}</span>}
            </div>
            <div className="q-stem"><QText text={q.question} /></div>
            <div className="options">
              {it.order.map((i, d) => (
                <div key={i} className={`opt ${i === q.answer ? 'right' : i === mine ? 'bad' : 'dim'}`}>
                  <span className="opt-key">{LETTERS[d]}</span>
                  <span className="opt-text">{q.choices[i]}{i === mine && <em className="exam-yours"> · your answer</em>}</span>
                </div>
              ))}
            </div>
            {q.explanation && (
              <>
                <button className="sol-toggle" onClick={() => setOpen((o) => { const s = new Set(o); if (s.has(it.key)) s.delete(it.key); else s.add(it.key); return s; })} aria-expanded={show}>
                  <BookOpen size={14} /> {show ? 'Hide' : 'Show'} the explanation <ChevronDown size={14} style={{ transform: show ? 'rotate(180deg)' : undefined }} />
                </button>
                {show && <pre className="solution">{q.explanation}</pre>}
              </>
            )}
          </article>
        );
      })}
      {onlyWrong && score === items.length && <p className="muted exam-empty">Nothing missed. Perfect score!</p>}

      <div className="exam-actions">
        <Btn variant="primary" onClick={onRestart}><RotateCcw size={16} /> New exam</Btn>
        <Btn variant="secondary" onClick={onExit}>Back to the chapter</Btn>
      </div>
    </main>
  );
}

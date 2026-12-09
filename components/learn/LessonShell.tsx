'use client';
// The reusable Interactive Lesson Template: Concept → Explore → Formula (+ optional derivation) → Practice → Complete.
// It owns navigation, progress and the completion screen; the lesson file supplies every bit of content.
import { AnimatePresence, m } from 'framer-motion';
import { ArrowLeft, ArrowRight, Calculator, NotebookPen, Check, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Chapter } from '@/lib/course';
import type { LearnLesson, LessonContent } from '@/lib/learn';
import { recordLesson, type Game } from '@/lib/store';
import { chapterProgress } from '../Home';
import { Bar, Btn, Spinner } from '../ui';
import Notebook from '../Notes';
import Assessment, { type CheckResult } from './Assessment';
import { Expand } from './kit';

type StageId = 'intro' | 'explore' | 'formula' | 'practice' | 'done';
const LABELS: Record<StageId, string> = { intro: 'Concept', explore: 'Explore', formula: 'Formula', practice: 'Practice', done: 'Done' };
const NEXT_LABEL: Partial<Record<StageId, string>> = { intro: 'Explore it', explore: 'See the maths', formula: 'Practice' };

type Outcome = { firstTry: number; total: number };

/** Loads a lesson's code on demand, then shows it in the template. */
export default function LearnScreen(props: { g: Game; chapter: Chapter; lesson: LearnLesson; lessons: LearnLesson[]; onExit: () => void; onOpen: (l: LearnLesson) => void; openCalc?: () => void }) {
  const [content, setContent] = useState<LessonContent | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setContent(null);
    setError(false);
    props.lesson.load().then((mod) => alive && setContent(mod.default)).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [props.lesson, attempt]);
  if (content) return <LessonShell key={props.lesson.id} {...props} content={content} />;
  return (
    <div className="onboard">
      <div className="center-col">
        {error ? (
          <>
            <p className="loading-text">Couldn&apos;t load this lesson. Check your connection.</p>
            <Btn variant="primary" onClick={() => setAttempt((a) => a + 1)}>Try again</Btn>
            <button className="link-btn" onClick={props.onExit}>Back</button>
          </>
        ) : <Spinner label="Loading lesson" />}
      </div>
    </div>
  );
}

export function LessonShell({ g, chapter, lesson, lessons, content, onExit, onOpen, openCalc }: {
  g: Game; chapter: Chapter; lesson: LearnLesson; lessons: LearnLesson[]; content: LessonContent; onExit: () => void; onOpen: (l: LearnLesson) => void; openCalc?: () => void;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  const stages: StageId[] = ['intro', 'explore', 'formula', ...(content.checks.length ? (['practice'] as const) : []), 'done'];
  const [at, setAt] = useState(0);
  const [reached, setReached] = useState(0);
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const stage = stages[at];
  const idx = lessons.findIndex((l) => l.id === lesson.id);
  const next = lessons[idx + 1] ?? null;
  const solved = content.checks.filter((c) => results[c.id]?.solved).length;
  const allSolved = solved === content.checks.length;
  const topRef = useRef<HTMLDivElement>(null);

  const goTo = useCallback((i: number) => {
    setAt(i);
    setReached((r) => Math.max(r, i));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const onResult = (id: string, r: CheckResult) => {
    const prev = results[id];
    setResults((rs) => ({ ...rs, [id]: r }));
    // first attempts count toward the global accuracy stats, like exercise questions
    if (!prev?.attempts && r.attempts === 1) {
      g.update((s) => ({ ...s, stats: { ...s.stats, answered: s.stats.answered + 1, correct: s.stats.correct + (r.firstTry ? 1 : 0) } }));
    }
  };

  const finish = () => {
    const total = content.checks.length;
    const firstTry = content.checks.filter((c) => results[c.id]?.firstTry).length;
    const acc = total ? firstTry / total : 1;
    g.update((s) => recordLesson(s, lesson.id, acc));
    setOutcome({ firstTry, total });
    goTo(stages.length - 1);
  };

  const retake = () => { setResults({}); setOutcome(null); goTo(stages.indexOf('practice')); };
  const forward = () => {
    if (stage === 'practice' || (stage === 'formula' && !content.checks.length)) finish();
    else goTo(at + 1);
  };

  return (
    <div className="learn" style={{ ['--c' as string]: chapter.color }} ref={topRef}>
      <header className="learn-top">
        <button className="icon-btn" onClick={onExit} aria-label="Back to the chapter" title="Back to the chapter"><X size={18} /></button>
        <div className="learn-title">
          <small>{chapter.number !== null ? `Chapter ${chapter.number}` : chapter.title} · Lesson {idx + 1} of {lessons.length}</small>
          <h1>{lesson.title}</h1>
        </div>
      </header>

      <nav className="stepper" aria-label="Lesson steps">
        {stages.filter((s) => s !== 'done').map((s, i) => (
          <button key={s} className={`step ${i === at ? 'cur' : ''} ${i < reached || stage === 'done' ? 'seen' : ''}`} disabled={i > reached} onClick={() => goTo(i)} aria-current={i === at ? 'step' : undefined}>
            <span className="step-n">{i < reached || stage === 'done' ? <Check size={14} strokeWidth={4} /> : i + 1}</span>
            <span className="step-l">{LABELS[s]}</span>
          </button>
        ))}
      </nav>

      <main className="learn-body">
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={stage} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
            {stage === 'intro' && <div className="stage">{content.intro}</div>}
            {stage === 'explore' && <div className="stage">{content.explore}</div>}
            {stage === 'formula' && (
              <div className="stage">
                {content.formula}
                {content.derivation && (
                  <Expand title={content.derivation.title}>
                    {content.derivation.body}
                  </Expand>
                )}
              </div>
            )}
            {stage === 'practice' && (
              <div className="stage">
                <p className="stage-lead">Apply what you just covered. Incorrect answers come with feedback, and you can retry as often as needed. Your score counts first attempts.</p>
                <Assessment checks={content.checks} results={results} onResult={onResult} />
              </div>
            )}
            {stage === 'done' && outcome && (
              <Completion g={g} chapter={chapter} lesson={lesson} outcome={outcome} takeaways={content.takeaways} next={next} onOpen={onOpen} onExit={onExit} onReview={() => goTo(0)} onRetake={content.checks.length ? retake : null} />
            )}
          </m.div>
        </AnimatePresence>
      </main>

      {stage !== 'done' && (
        <footer className="learn-foot">
          <div className="learn-foot-in">
            <Btn variant="ghost" onClick={() => (at === 0 ? onExit() : goTo(at - 1))}><ArrowLeft size={18} /> {at === 0 ? 'Chapter' : 'Back'}</Btn>
            {stage === 'practice' && !allSolved && <span className="foot-note">{solved}/{content.checks.length} solved</span>}
            <Btn variant="secondary" className="foot-calc" onClick={() => setNotesOpen(true)} title="Your notes for this lesson (saved on this device)" aria-label="Notes">
              <NotebookPen size={18} /> <span>Notes</span>
            </Btn>
            <Notebook open={notesOpen} onClose={() => setNotesOpen(false)} folder={`${chapter.id}/${lesson.slug}`} folderLabel={`${chapter.title} › ${lesson.title}`} />
            {openCalc && (
              <Btn variant="secondary" className="foot-calc" onClick={openCalc} title="Basic and financial calculator" aria-label="Calculator">
                <Calculator size={18} /> <span>Calculator</span>
              </Btn>
            )}
            <Btn variant="primary" onClick={forward} disabled={stage === 'practice' && !allSolved}>
              {stage === 'practice' || (stage === 'formula' && !content.checks.length) ? 'Finish lesson' : NEXT_LABEL[stage]} <ArrowRight size={18} />
            </Btn>
          </div>
        </footer>
      )}
    </div>
  );
}

function Completion({ g, chapter, lesson, outcome, takeaways, next, onOpen, onExit, onReview, onRetake }: {
  g: Game; chapter: Chapter; lesson: LearnLesson; outcome: Outcome; takeaways?: string[]; next: LearnLesson | null;
  onOpen: (l: LearnLesson) => void; onExit: () => void; onReview: () => void; onRetake: (() => void) | null;
}) {
  const p = chapterProgress(g, chapter);
  const best = g.state.lessons[lesson.id]?.bestAcc;
  const pct = outcome.total ? Math.round((outcome.firstTry / outcome.total) * 100) : 100;
  return (
    <div className="learn-done">
      <div className="card results-card">
        <small className="eyebrow">Lesson complete</small>
        <h1>{lesson.title}</h1>
        {outcome.total > 0 && (
          <div className="score">
            <span className="score-value">{pct}%</span>
            <span className="muted">{outcome.firstTry} of {outcome.total} correct on first attempt</span>
          </div>
        )}
        <dl className="kv">
          {best !== undefined && <div><dt>Best score</dt><dd>{Math.round(best * 100)}%</dd></div>}
          <div><dt>{chapter.title}</dt><dd>{p.done} / {p.total} complete</dd></div>
        </dl>
        <Bar value={p.total ? p.done / p.total : 0} />
      </div>

      {takeaways && takeaways.length > 0 && (
        <div className="card takeaways">
          <h3 className="card-title">Key takeaways</h3>
          <ul>{takeaways.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}

      <div className="btn-row center">
        {onRetake && <Btn variant="secondary" onClick={onRetake}><RotateCcw size={16} /> Retake questions</Btn>}
        {next ? <Btn variant="primary" onClick={() => onOpen(next)}>Next: {next.title} <ArrowRight size={16} /></Btn> : <Btn variant="primary" onClick={onExit}>Back to chapter</Btn>}
      </div>
      <div className="done-links">
        <button className="link-btn" onClick={onReview}>Review the lesson</button>
        {next && <button className="link-btn" onClick={onExit}>Back to chapter</button>}
      </div>
    </div>
  );
}

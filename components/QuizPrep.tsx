'use client';
// Quiz guide (the chapter file's "quiz"): what the next quiz covers, which homework goes with which topic, and a
// step-by-step review checklist whose steps open the matching lesson, practice set, sheet or exam.
import { Check, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Chapter, QuizAction, QuizStep } from '@/lib/course';
import type { Game } from '@/lib/store';
import { learnLessons } from '@/lessons';
import { Bar, Btn, Modal, RichText } from './ui';

const ACTION_LABEL: Record<QuizAction['kind'], string> = {
  learn: 'Open lesson',
  section: 'Practice',
  exam: 'Start exam',
  review: 'Review mistakes',
  sheet: 'Open sheet',
  concepts: 'Open',
};

/** What's on the quiz, what isn't, and which homework exercises go with each topic. */
export function QuizCoverage({ chapter, open, onClose, onChecklist }: { chapter: Chapter; open: boolean; onClose: () => void; onChecklist: () => void }) {
  const quiz = chapter.quiz;
  if (!quiz) return null;
  return (
    <Modal open={open} onClose={onClose} title={`${quiz.title}: what it covers`} wide>
      <div className="quiz-cover">
        {quiz.format && <p className="quiz-format"><RichText text={quiz.format} /></p>}

        <h3 className="quiz-h on">On the quiz</h3>
        <ul className="quiz-list on">{quiz.covers.map((s, i) => <li key={i}><RichText text={s} /></li>)}</ul>

        {quiz.lowPriority.length > 0 && (
          <>
            <h3 className="quiz-h low">Covered in class, but not on the mock quiz</h3>
            <ul className="quiz-list low">{quiz.lowPriority.map((s, i) => <li key={i}><RichText text={s} /></li>)}</ul>
          </>
        )}

        {quiz.skip.length > 0 && (
          <>
            <h3 className="quiz-h off">Not on the quiz</h3>
            <ul className="quiz-list off">{quiz.skip.map((s, i) => <li key={i}><RichText text={s} /></li>)}</ul>
          </>
        )}

        {quiz.homework.length > 0 && (
          <>
            <h3 className="quiz-h">What the homework covers</h3>
            <table className="sheet-table quiz-hw">
              <thead><tr><th>Topic</th><th>Required</th><th>Optional</th></tr></thead>
              <tbody>
                {quiz.homework.map((h, i) => (
                  <tr key={i}><td>{h.topic}</td><td><b>{h.required || '—'}</b></td><td>{h.optional || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {quiz.steps.length > 0 && (
          <Btn variant="primary" block onClick={() => { onClose(); onChecklist(); }}>Review for the quiz <ChevronRight size={18} /></Btn>
        )}
      </div>
    </Modal>
  );
}

/** The step-by-step review plan. Steps tick themselves when their lesson or practice set is finished, or by hand. */
export function QuizChecklist({ chapter, g, open, onClose, onAction }: { chapter: Chapter; g: Game; open: boolean; onClose: () => void; onAction: (a: QuizAction) => void }) {
  const quiz = chapter.quiz;
  const storeKey = `quest-quizprep-${chapter.id}`;
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    try { setTicked(new Set(JSON.parse(localStorage.getItem(storeKey) ?? '[]') as string[])); } catch { /* noop */ }
  }, [storeKey]);
  if (!quiz) return null;

  const learn = learnLessons(chapter.id);
  const auto = (s: QuizStep) => {
    const a = s.action;
    if (a?.kind === 'learn') { const l = learn.find((x) => x.slug === a.target); return !!(l && g.state.lessons[l.id]?.done); }
    if (a?.kind === 'section') { const sec = chapter.sections.find((x) => x.name === a.target); return !!sec?.lessons.length && sec.lessons.every((l) => g.state.lessons[l.id]?.done); }
    return false;
  };
  const isDone = (s: QuizStep) => ticked.has(s.id) || auto(s);
  const toggle = (s: QuizStep) => {
    const next = new Set(ticked);
    if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
    setTicked(next);
    try { localStorage.setItem(storeKey, JSON.stringify([...next])); } catch { /* noop */ }
  };
  const done = quiz.steps.filter(isDone).length;
  const nextUp = quiz.steps.find((s) => !isDone(s));
  const missed = chapter.questionKeys.filter((k) => g.state.missed.includes(k)).length;

  return (
    <Modal open={open} onClose={onClose} title={`Review for the ${quiz.title.toLowerCase()}`} wide>
      <div className="quiz-progress">
        <span>{done} of {quiz.steps.length} steps done</span>
        <Bar value={done / quiz.steps.length} />
      </div>
      <ol className="quiz-steps">
        {quiz.steps.map((s, i) => {
          const d = isDone(s);
          const a = s.action;
          const blocked = a?.kind === 'review' && missed === 0;
          return (
            <li key={s.id} className={`quiz-step ${d ? 'done' : ''} ${s === nextUp ? 'next' : ''}`}>
              <button className="quiz-tick" onClick={() => toggle(s)} aria-pressed={d} aria-label={d ? `Mark step ${i + 1} as not done` : `Mark step ${i + 1} as done`} disabled={auto(s)} title={auto(s) ? 'Done: you finished it' : undefined}>
                {d ? <Check size={16} strokeWidth={3} /> : i + 1}
              </button>
              <div className="quiz-step-body">
                <b>{s.title}</b>
                {s.detail && <span><RichText text={s.detail} /></span>}
              </div>
              {a && (
                <Btn variant={s === nextUp ? 'primary' : 'secondary'} className="quiz-go" disabled={blocked} title={blocked ? 'No mistakes to review yet' : undefined} onClick={() => { onClose(); onAction(a); }}>
                  {a.kind === 'review' && missed ? `${ACTION_LABEL.review} (${missed})` : ACTION_LABEL[a.kind]}
                </Btn>
              )}
            </li>
          );
        })}
      </ol>
      <p className="muted small">Lessons and practice sets tick themselves once you finish them. Tick the other steps yourself.</p>
    </Modal>
  );
}
